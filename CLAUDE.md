@AGENTS.md

## Quick notes for Claude Code

- The `pakeeza-evidence` MCP server is configured in `.mcp.json`; prefer its
  tools for questions about events, counts, access checks or honesty limits.
- Grounded CLI without a key: `node tools/ai/ask.mjs --offline "<question>"`.
- Never present synthetic scale-test events (`synthetic: true`) as real
  evidence, and never over-claim MDM / TPM / HSM / mainnet.
