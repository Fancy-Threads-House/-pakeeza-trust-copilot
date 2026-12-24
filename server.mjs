#!/usr/bin/env node
/**
 * Pakeeza Trust Copilot — local / deployable Node server.
 * Serves the static prototype and proxies explanation requests to Gemini
 * using a server-side GEMINI_API_KEY (never exposed to the browser).
 *
 * Run:
 *   GEMINI_API_KEY=... node server.mjs
 *   PORT=8080 node server.mjs
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const API_KEY = process.env.GEMINI_API_KEY || "";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8",
};

const systemPromptCache = { text: null };
async function getSystemPrompt() {
  if (systemPromptCache.text) return systemPromptCache.text;
  try {
    systemPromptCache.text = await readFile(
      path.join(__dirname, "prompts", "system-prompt.md"),
      "utf8"
    );
  } catch {
    systemPromptCache.text =
      "You are Trust Copilot. Answer only from the supplied evidence JSON. Never invent facts; distinguish verified cryptographic checks from logs and telemetry.";
  }
  return systemPromptCache.text;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readBody(req, limit = 1_000_000) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("request body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function callGemini(question, context) {
  if (!API_KEY) {
    throw Object.assign(new Error("GEMINI_API_KEY is not set on the server"), {
      code: "NO_KEY",
    });
  }
  const system = await getSystemPrompt();
  const userText = [
    "You are given an evidence pack (JSON) and a question.",
    "EVIDENCE PACK:",
    "```json",
    JSON.stringify(context),
    "```",
    "",
    "QUESTION:",
    question,
  ].join("\n");

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    MODEL
  )}:generateContent`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": API_KEY,
    },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: userText }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 900 },
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const message =
      data?.error?.message || `Gemini request failed with HTTP ${resp.status}`;
    throw Object.assign(new Error(message), { code: "UPSTREAM" });
  }
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p.text || "").join("").trim();
  if (!text) throw Object.assign(new Error("Gemini returned an empty answer"), { code: "UPSTREAM" });
  return text;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    if (req.method === "POST" && url.pathname === "/api/explain") {
      const raw = await readBody(req);
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return sendJson(res, 400, { error: "invalid JSON" });
      }
      const question = String(parsed.question || "").slice(0, 4000);
      if (!question.trim()) return sendJson(res, 400, { error: "question is required" });
      try {
        const answer = await callGemini(question, parsed.context ?? {});
        return sendJson(res, 200, { answer, model: MODEL, mode: "gemini" });
      } catch (err) {
        return sendJson(res, err.code === "NO_KEY" ? 503 : 502, {
          error: err.message || "Gemini call failed",
          mode: "unavailable",
        });
      }
    }

    if (req.method === "GET" && url.pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        mode: API_KEY ? "gemini" : "local-fallback",
        model: MODEL,
      });
    }

    // Static files (repo root)
    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "method not allowed" });
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/prototype/index.html";
    else if (rel.endsWith("/")) rel += "index.html";
    const filePath = path.normalize(path.join(__dirname, rel));
    if (!filePath.startsWith(__dirname)) return sendJson(res, 403, { error: "forbidden" });
    let data;
    try {
      data = await readFile(filePath);
    } catch {
      return sendJson(res, 404, { error: "not found" });
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-cache",
    });
    res.end(data);
  } catch (err) {
    sendJson(res, 500, { error: err?.message || "internal error" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(
    `Pakeeza Trust Copilot on http://localhost:${PORT}/prototype/ (${API_KEY ? `Gemini: ${MODEL}` : "local fallback: GEMINI_API_KEY not set"})`
  );
});
