#!/usr/bin/env node
/**
 * Grounded CLI assistant for the Pakeeza evidence pack.
 *
 * Usage:
 *   node tools/ai/ask.mjs "Was saddar-device-01 authorized for GET /fleet/summary?"
 *   node tools/ai/ask.mjs --offline "Why was penguin-test-client denied?"
 *
 * Uses the AI federation (tools/ai/federation.mjs), first available live provider:
 *   GEMINI_API_KEY (+ optional GEMINI_MODEL, default gemini-2.5-flash)
 *   OPENAI_API_KEY / AI_API_KEY (+ AI_BASE_URL or OPENAI_BASE_URL, AI_MODEL)
 * then falls back to the deterministic offline analyst grounded in data/trust-events.json.
 */
import {
  buildAskContext,
  loadDataset,
  offlineAnswer,
} from "./evidence.mjs";
import { createFederation } from "./federation.mjs";

function parseArgs(argv) {
  const args = { offline: false, json: false, question: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--offline") args.offline = true;
    else if (a === "--json") args.json = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else args.question.push(a);
  }
  args.question = args.question.join(" ").trim();
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.question) {
  console.log(`Usage: node tools/ai/ask.mjs [--offline] [--json] "question"

Environment:
  GEMINI_API_KEY   Gemini API key (model via GEMINI_MODEL, default gemini-2.5-flash)
  OPENAI_API_KEY   Optional OpenAI-compatible key (+ AI_BASE_URL / AI_MODEL)
  AI_API_KEY       Generic OpenAI-compatible key

Without a key (or with --offline) answers come from the deterministic local analyst.
AI federation tries live providers in order with timeout/retry/circuit-breaker and
falls back to the offline analyst.`);
  process.exit(args.help ? 0 : 2);
}

const dataset = await loadDataset();
let result;
if (args.offline) {
  result = {
    answer: offlineAnswer(dataset, args.question),
    mode: "local-fallback",
    model: "pakeeza-offline-analyst",
    route: "offline-deterministic",
    provider_model: null,
    attempts: [],
  };
} else {
  const federation = createFederation({ env: process.env });
  result = await federation.answer({
    question: args.question,
    context: buildAskContext(dataset),
    dataset,
    allowOffline: true,
  });
}

const failedAttempts = (result.attempts || []).filter((a) => a.error);
if (args.json) {
  console.log(
    JSON.stringify(
      {
        mode: result.mode,
        provider: result.route,
        model: result.mode === "federation" ? result.provider_model : "deterministic",
        route: result.route,
        failed_attempts: failedAttempts,
        question: args.question,
        answer: result.answer,
      },
      null,
      2
    )
  );
} else {
  if (failedAttempts.length) {
    console.error(
      `[ask] live provider attempt(s) failed (${failedAttempts.map((a) => `${a.provider}: ${a.error}`).join("; ")}); using offline local analyst.`
    );
  }
  console.log(result.answer);
  const label = result.mode === "federation" ? `${result.route}: ${result.provider_model}` : "offline deterministic analyst";
  console.error(`\n— ${result.mode} (${label})`);
}
