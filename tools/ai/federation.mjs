/**
 * Pakeeza AI federation — one provider-agnostic inference surface.
 *
 * The browser, MCP clients and CLI never need to know which model provider is
 * active. The federation tries configured live providers in order (Gemini,
 * then any OpenAI-compatible endpoint), with per-call timeouts, bounded retries
 * and a simple circuit breaker, and finally falls back to the deterministic
 * offline analyst grounded in data/trust-events.json.
 *
 * Honesty rules:
 *   - API keys stay server-side and are redacted from all errors.
 *   - Offline answers are always labelled local-fallback, never as an AI model.
 *   - No provider is called unless its key is present in the environment.
 */
import {
  callGemini,
  callOpenAICompatible,
  offlineAnswer,
  loadDataset,
  loadSystemPrompt,
} from "./evidence.mjs";

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_COOLDOWN_MS = 60_000;
const FAILURE_THRESHOLD = 3;

export function federationProviders(env = process.env) {
  const providers = [];
  if (env.GEMINI_API_KEY) {
    providers.push({
      id: "gemini",
      model: env.GEMINI_MODEL || "gemini-2.5-flash",
      call: (system, user, opts) =>
        callGemini({
          apiKey: env.GEMINI_API_KEY,
          model: opts.model || env.GEMINI_MODEL || "gemini-2.5-flash",
          system,
          user,
          maxOutputTokens: opts.maxTokens,
          temperature: opts.temperature,
          signal: opts.signal,
        }),
    });
  }
  const compatKey = env.OPENAI_API_KEY || env.AI_API_KEY;
  if (compatKey && (env.OPENAI_API_KEY || env.AI_API_KEY || env.AI_BASE_URL || env.OPENAI_BASE_URL)) {
    const baseUrl = env.AI_BASE_URL || env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    const model = env.AI_MODEL || env.OPENAI_MODEL || "gpt-4o-mini";
    providers.push({
      id: "openai-compatible",
      model,
      call: (system, user, opts) =>
        callOpenAICompatible({
          apiKey: compatKey,
          baseUrl,
          model: opts.model || model,
          system,
          user,
          maxTokens: opts.maxTokens,
          temperature: opts.temperature,
          signal: opts.signal,
        }),
    });
  }
  return providers;
}

function redactSecrets(text, env) {
  let out = String(text || "");
  for (const secret of [env.GEMINI_API_KEY, env.OPENAI_API_KEY, env.AI_API_KEY, env.GITHUB_TOKEN]) {
    if (secret && secret.length >= 6) out = out.split(secret).join("[redacted]");
  }
  return out;
}

function buildUserText(question, context) {
  return [
    "You are given a Pakeeza Trust Copilot evidence pack (JSON) and a question.",
    "Rules: answer ONLY from the evidence; cite ids/hashes/scopes; distinguish VERIFIED real cryptographic checks from RECORDED logs, CONTEXT telemetry and SYNTHETIC load-test events. Never invent facts. Never claim MDM, TPM/HSM or mainnet anchoring.",
    "EVIDENCE PACK:",
    "```json",
    JSON.stringify(context ?? {}),
    "```",
    "",
    "QUESTION:",
    question,
  ].join("\n");
}

export function createFederation({
  env = process.env,
  timeoutMs = Number(env.AI_TIMEOUT_MS || DEFAULT_TIMEOUT_MS),
  maxAttempts = Number(env.AI_MAX_ATTEMPTS || DEFAULT_MAX_ATTEMPTS),
  cooldownMs = Number(env.AI_COOLDOWN_MS || DEFAULT_COOLDOWN_MS),
} = {}) {
  const providers = federationProviders(env);
  const health = new Map(
    providers.map((p) => [p.id, { failures: 0, openUntil: 0, lastError: null }])
  );

  async function callProvider(provider, { system, user, maxTokens = 900, temperature = 0.2 }) {
    const h = health.get(provider.id);
    if (h.openUntil > Date.now()) {
      const err = new Error(`provider ${provider.id} circuit open for ${Math.ceil((h.openUntil - Date.now()) / 1000)}s`);
      err.code = "CIRCUIT_OPEN";
      throw err;
    }
    let lastErr = null;
    for (let attempt = 1; attempt <= Math.max(1, maxAttempts); attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
      try {
        const text = await provider.call(system, user, {
          model: provider.model,
          maxTokens,
          temperature,
          signal: controller.signal,
        });
        h.failures = 0;
        h.lastError = null;
        return { text, provider: provider.id, model: provider.model, attempts: attempt };
      } catch (err) {
        lastErr = err;
        if (attempt < maxAttempts) await new Promise((r) => setTimeout(r, 150 * attempt));
      } finally {
        clearTimeout(timer);
      }
    }
    h.failures += 1;
    h.lastError = redactSecrets(lastErr?.message || String(lastErr), env);
    if (h.failures >= FAILURE_THRESHOLD) {
      h.openUntil = Date.now() + cooldownMs;
      h.failures = 0;
    }
    const err = new Error(`${provider.id} failed: ${h.lastError}`);
    err.code = "PROVIDER_FAILED";
    throw err;
  }

  /** Try live providers only; throws if none succeed. */
  async function complete({ system, user, maxTokens = 900, temperature = 0.2 }) {
    if (!providers.length) {
      const err = new Error("no live AI provider configured");
      err.code = "NO_PROVIDER";
      throw err;
    }
    const errors = [];
    for (const provider of providers) {
      try {
        const res = await callProvider(provider, { system, user, maxTokens, temperature });
        return { ...res, attempts: [...errors, { provider: provider.id, ok: true }] };
      } catch (err) {
        errors.push({ provider: provider.id, error: redactSecrets(err?.message || String(err), env) });
      }
    }
    const err = new Error(errors.map((e) => e.error).join("; ") || "all AI providers failed");
    err.code = "ALL_PROVIDERS_FAILED";
    err.providerErrors = errors;
    throw err;
  }

  /** Full federation answer with optional deterministic offline fallback. */
  async function answer({
    question,
    context,
    system,
    dataset,
    allowOffline = true,
    maxTokens = 900,
  }) {
    const sys = system || (await loadSystemPrompt());
    const errors = [];
    if (providers.length) {
      try {
        const res = await complete({
          system: sys,
          user: buildUserText(question, context),
          maxTokens,
        });
        return {
          answer: res.text,
          mode: "federation",
          model: "pakeeza-ai-federation",
          route: res.provider,
          provider_model: res.model,
          attempts: res.attempts,
        };
      } catch (err) {
        errors.push(...(err.providerErrors || [{ provider: "federation", error: err.message }]));
      }
    }
    if (!allowOffline) {
      const err = new Error(errors.map((e) => e.error).join("; ") || "no live AI provider configured");
      err.code = "NO_PROVIDER";
      err.providerErrors = errors;
      throw err;
    }
    const ds = dataset || (await loadDataset());
    return {
      answer: offlineAnswer(ds, question),
      mode: "local-fallback",
      model: "pakeeza-offline-analyst",
      route: "offline-deterministic",
      provider_model: null,
      attempts: errors,
    };
  }

  function status() {
    return {
      live: providers.length > 0,
      providers: providers.map((p) => ({ id: p.id, model: p.model, circuit_open: health.get(p.id).openUntil > Date.now() })),
      offline_fallback: true,
    };
  }

  return { providers: providers.map((p) => ({ id: p.id, model: p.model })), live: providers.length > 0, complete, answer, status };
}

export async function federatedAnswer({ question, context, env = process.env, allowOffline = true }) {
  const federation = createFederation({ env });
  return federation.answer({ question, context, allowOffline });
}
