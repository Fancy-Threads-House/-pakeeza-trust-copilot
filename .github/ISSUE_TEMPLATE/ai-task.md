---
name: AI-ready task or bug
about: Describe a change or issue so Copilot / AI triage can pick it up
title: ""
labels: ""
assignees: ""
---

## What should change?

<!-- One or two sentences. Mention the tab/file if you know it (Trust Timeline, Access Check, Evidence & Limits, data/, mcp/). -->

## Evidence / honesty notes

<!-- Does this touch real evidence, the real-only counts, or AI prompts? Remember: never fabricate/pad events; synthetic rows are load-test data only, never proof. -->

## Acceptance checks

- [ ] `python3 tools/validate_dataset.py` passes
- [ ] `node --check app/app.js` passes
- [ ] UI still reflects the real-only pack (36 real events, 0 synthetic; 22 verified / 1 denied / 13 warnings; 13 trust anchors) if UI changed
