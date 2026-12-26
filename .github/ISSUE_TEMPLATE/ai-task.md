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

<!-- Does this touch real evidence, synthetic scale-test events, or AI prompts? Remember: synthetic events are load-test data only, never proof. -->

## Acceptance checks

- [ ] `python3 tools/validate_dataset.py` passes
- [ ] `node --check app/app.js` passes
- [ ] UI still keeps 20 real events separate from 9,980 synthetic scale-test events (if UI changed)
