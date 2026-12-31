@AGENTS.md

## Quick notes for Claude Code

- The `pakeeza-evidence` MCP server is configured in `.mcp.json`; prefer its
  tools for questions about events, counts, access checks or honesty limits.
- Grounded CLI without a key: `node tools/ai/ask.mjs --offline "<question>"`.
- The evidence pack is real-only (36 real events, 0 synthetic). Never
  fabricate or pad events; if a defensive `synthetic: true` row ever appears it
  is load-test data only, never evidence. Never over-claim MDM / TPM / HSM /
  mainnet.
