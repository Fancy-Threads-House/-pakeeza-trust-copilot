# Research alignment — Pakeeza Trust Copilot in the agentic-systems literature

Snapshot date: **27 Dec 2026**. Sources:

1. The public [`tmgthb/Autonomous-Agents`](https://github.com/tmgthb/Autonomous-Agents)
   README (`README.md`), which listed **456 papers** dated 16–23 June 2026 at the
   time of extraction.
2. The **OpenAIRE publication record** for DOI
   [`10.47363/JMCA/2024(3)204`](https://explore.openaire.eu/search/publication?pid=10.47363%2Fjmca%2F2024(3)204),
   synced on 27 Dec 2026. OpenAIRE's explore page and API endpoints did not
   return automated responses from the build environment, so its metadata was
   cross-checked against the DOI landing page, Crossref and OpenAlex.

This page is a **curated extract of 15 papers from the list plus one synced
OpenAIRE/DOI publication** whose themes match the current Pakeeza Trust Copilot
state. Titles, links and source summaries are taken from those sources and
lightly paraphrased; the works themselves were not independently validated or
read in full here. External papers are **context and possible future work — not
dependencies, endorsements, or claims that Pakeeza implements them.**

## What the current state actually is

| Pakeeza surface | What is implemented today | Honest boundary |
|---|---|---|
| Evidence pack | 20 real recorded events + 9,980 clearly tagged synthetic load-test events | Synthetic rows are never evidence and never create access conflicts |
| Cryptographic trust | Ed25519 policy bundle v2, 2 ledger entries, gateway receipt, per-action signature fields, recorded mTLS logs | Recorded logs are labelled `trust_anchor: false`; no MDM, TPM/HSM custody, or mainnet anchor |
| Evidence chain | Derived SHA-256 chain over the 20 real events (`data/evidence-chain.json`), local verifier CLI, `/api/verify`, MCP tool, UI panel | Local tamper-evidence, **not** a blockchain, consensus system, or succinct proof |
| Access Check | Deterministic device → route simulation from policy scopes + route map, with the 21 Dec log flagged as predating policy v2 | It simulates a decision and reports historical conflict; it does not enforce a live gateway |
| AI layer | Gemini → OpenAI-compatible → deterministic offline federation; strict grounded system prompt; MCP evidence server | AI is an explainer only; it never issues the deterministic access verdict |

## 1. Evidence provenance, temporal state and tamper-evidence

### Securing LLM-Agent Long-Term Memory Against Poisoning: Non-Malleable, Origin-Bound Authority with Machine-Checked Guarantees (TMA-NM)
- **Date / link:** 23 Jun 2026 · <http://arxiv.org/abs/2606.24322>
- **Source summary:** binds memory authority to its origin at write time, using a monitor for non-malleable information-flow control so untrusted memory cannot trigger consequential actions without independent corroboration.
- **Pakeeza mapping:** matches the separation between signed anchors / verified fields and recorded or context-only data; chrome context and DePIN warnings are explicitly not trust anchors.
- **Boundary:** TMA-NM is a memory-poisoning defense with machine-checked guarantees; Pakeeza does not implement it or claim formal non-malleability proofs.

### Governed Shared Memory for Multi-Agent LLM Systems (MemClaw)
- **Date / link:** 23 Jun 2026 · <http://arxiv.org/abs/2606.24535>
- **Source summary:** treats scoped access, temporal correctness, provenance and policy-controlled propagation as core fleet-memory problems; names four failure modes — unauthorized leakage, stale propagation, contradiction persistence and provenance collapse.
- **Pakeeza mapping:** the Access Check surfaces exactly a temporal contradiction: a verified-looking 21 Dec log for `saddar-device-01 → GET /fleet/summary` predates signed policy v2 and does not change today's `DENIED` verdict. Synthetic events are excluded from conflict detection.
- **Boundary:** no governed shared-memory service or multi-agent propagation is implemented.

### ESAA-Conversational: An Event-Sourced Memory Layer for Continuity, Handoff, and Curation Across Heterogeneous LLM Coding Agents
- **Date / link:** 22 Jun 2026 · <http://arxiv.org/abs/2606.23752>
- **Source summary:** normalizes agent logs into a shared append-only event log and deterministically projects read models for context.
- **Pakeeza mapping:** the evidence chain links the 20 real events oldest-first into a deterministic dataset projection that the offline verifier can recompute.
- **Boundary:** Pakeeza's chain is single-repo SHA-256 tamper-evidence, not a shared event-sourced memory system.

### Cryptographic certificates of validity for trustworthy AI
- **Date / link:** 22 Jun 2026 · <http://arxiv.org/abs/2606.23768>
- **Source summary:** compiles formal correctness predicates into polynomial constraints checked with succinct cryptographic proofs, so an untrusted agent can show independently checkable policy compliance.
- **Pakeeza mapping:** shares the goal of independently checkable evidence for policy compliance; policy v2 and the ledger anchor are the root of the derived evidence chain.
- **Boundary:** Pakeeza does not compile predicates to circuit constraints or produce succinct/zero-knowledge proofs. Its chain proves local consistency of the recorded bundle, not that an agent obeyed policy.

## 2. Deterministic gates and fail-closed verification

### LedgerAgent: Structured State for Policy-Adherent Tool-Calling Agents
- **Date / link:** 18 Jun 2026 · <http://arxiv.org/abs/2606.20529>
- **Source summary:** keeps a schema-anchored ledger of observed task state and runs a deterministic policy gate on proposed environment-changing calls before execution.
- **Pakeeza mapping:** same design instinct in the Access Check — deterministic scope evaluation over structured policy state, separated from LLM prose. The signed policy ledger also provides the anchor for the evidence chain.
- **Boundary:** Pakeeza's gate is a read-only simulator in the app/CLI/MCP, not a pre-execution enforcement point in front of a live gateway.

### GroundEval: A Deterministic Replacement for LLM-as-Judge in Stateful Agent Evaluation
- **Date / link:** 22 Jun 2026 · <http://arxiv.org/abs/2606.22737>
- **Source summary:** verifies agent evidence paths against machine-readable contracts (event log, artifact corpus, access policy, evaluation config) and detects temporal leakage, permission violations and ungrounded claims without an LLM judge.
- **Pakeeza mapping:** closest analogue to the 24-check offline verifier and the scope-conflict/temporal check; the verifier is deterministic and produces a machine-readable `--json` report.
- **Boundary:** GroundEval is an evaluation framework across stateful agent trajectories; Pakeeza verifies one evidence pack, not general agent trajectories.

### Harness-MU: A Safe, Governed, and Effective Harness for Multi-User LLM Agents
- **Date / link:** 20 Jun 2026 · <http://arxiv.org/abs/2606.21856>
- **Source summary:** moves safety and authority orchestration outside the LLM into deterministic admission, mediation and compliance-checked output projection.
- **Pakeeza mapping:** the AI federation can only explain; the deterministic Access Check decides `ALLOWED`/`DENIED`, the offline analyst is the fallback when no provider answers, and the system prompt keeps the not-claimed limits explicit.
- **Boundary:** no multi-principal admission runtime, worker isolation or fail-closed user request path is claimed.

### Grounded Scaling: Why Agentic AI Needs Deterministic Environments
- **Date / link:** 21 Jun 2026 · <http://arxiv.org/abs/2606.22495>
- **Source summary:** argues environmental determinism is a binding constraint for agent scaling and sketches a verifier service, determinism maturity model and determinism telemetry.
- **Pakeeza mapping:** the deterministic simulator, deterministic synthetic replay generator and offline verifier form a small verifiable substrate around the evidence pack.
- **Boundary:** Pakeeza is a read-only evidence copilot, not a deterministic environment for autonomous agents and not a maturity benchmark.

### The Gate Is Only as Honest as Its Contracts: ContractGuard for the Contract Layer of Risk-Aware Causal Gating
- **Date / link:** 17 Jun 2026 · <http://arxiv.org/abs/2606.18550>
- **Source summary:** secures tool contracts with signed provenance, typed attestation and runtime effect verification to resist indirect prompt injection and contract forgery.
- **Pakeeza mapping:** distinguishes signed/attested artifacts (policy bundle, anchors, gateway receipt) from mere logs and labels which claims are verified vs not claimed.
- **Boundary:** Pakeeza does not verify runtime effects of tool calls or enforce a live contract registry.

## 3. Authorization, least privilege and intent

### Sovereign Execution Brokers: Enforcing Certificate-Bound Authority in Agentic Control Planes (SEB)
- **Date / link:** 18 Jun 2026 · <http://arxiv.org/abs/2606.20520>
- **Source summary:** converts certified agent proposals into short-lived, revocable, auditable capabilities while separating proposal, admission and execution and checking revocation epochs and replay nonces.
- **Pakeeza mapping:** the evidence and simulator reflect certificate/scope-bound authority and revocation state (`policy.revocations`) on a per-device, per-route basis.
- **Boundary:** Pakeeza does not mint credentials, run an admission broker, or mutate infrastructure.

### Intent-Governed Tool Authorization for AI Agents (IGAC)
- **Date / link:** 22 Jun 2026 · <http://arxiv.org/abs/2606.22916>
- **Source summary:** server-side authorization binds tool use to the user's expressed intent via intent certificates and session policy, explicitly treating LLM planners as untrusted advisors.
- **Pakeeza mapping:** the strongest match to the project's core stance — the LLM explains and translates, while a deterministic policy check owns the verdict; the MCP server likewise exposes deterministic tools.
- **Boundary:** no intent certificates, session policy or effect-control substrate are implemented.

## 4. Grounded AI, untrusted context and governance under compaction

### ProvenanceGuard: Source-Aware Factuality Verification for MCP-Based LLM Agents
- **Date / link:** 16 Jun 2026 · <http://arxiv.org/abs/2606.18037>
- **Source summary:** decomposes answers into atomic claims, routes them to evidence sources and runs a fail-closed support/attribution gate, with a repair loop.
- **Pakeeza mapping:** the MCP evidence server, strict grounded system prompt and deterministic offline analyst serve the same goal — answers tied to concrete evidence instead of plausible prose.
- **Boundary:** Pakeeza's grounding is prompt + evidence-packing + deterministic fallback, not a calibrated claim-level NLI verifier with a fail-closed answer gate.

### PARSE: Provenance-Aware Retrieval Sanitization for Professional Domain LLM Agents
- **Date / link:** 16 Jun 2026 · <http://arxiv.org/abs/2606.17467>
- **Source summary:** classifies injection likelihood in retrieved documents, sanitizes them while preserving facts and checks consistency.
- **Pakeeza mapping:** evidence is treated as structured data with explicit trust classes (verified, recorded, context, synthetic), and the app does not let evidence text trigger actions.
- **Boundary:** no retrieval-sanitization pipeline or prompt-injection classifier is implemented; hosted static hosting has no live LLM endpoint.

### Poisoned Playbooks: Demystifying Knowledge Poisoning Effects on AI Security Agents
- **Date / link:** 23 Jun 2026 · <http://arxiv.org/abs/2606.24402>
- **Source summary:** shows that crafted write-ups in public knowledge sources can steer RAG security agents, and that verification prompting and multi-source retrieval help but do not fully protect sparse-evidence cases.
- **Pakeeza mapping:** motivates keeping a clear verification boundary: only the signed/anchor events are called verified; logs/context/synthetic rows are labelled so a plausible narrative cannot be promoted to proof.
- **Boundary:** this is a study of AI security agents, not a claim that Pakeeza resists knowledge poisoning in general.

### Governance Decay: How Context Compaction Silently Erases Safety Constraints in Long-Horizon LLM Agents
- **Date / link:** 21 Jun 2026 · <http://arxiv.org/abs/2606.22528>
- **Source summary:** observes that in-context safety constraints can be erased by context compaction and proposes constraint pinning to re-inject them.
- **Pakeeza mapping:** the AI prompt keeps policy facts and not-claimed limits in the system prompt, while `/api/explain` caps context to the focus event plus a bounded set of relevant events rather than truncating arbitrarily.
- **Boundary:** Pakeeza is single-turn Q&A, not a long-horizon agent susceptible to the studied compaction loop; no ConstraintRot benchmark was run.

## Synced OpenAIRE publication (identity, ledger and security hardening)

### Metaverse Security: Decentralized Identity with DIDComm and Hyperledger Indy for Asset Tokenization
- **Author / venue:** Sandhya Guduru · *Journal of Mathematical & Computer Applications*, Vol. 3, No. 6 (2024), pp. 1–5
- **Published / DOI:** 25 Nov 2024 · [10.47363/JMCA/2024(3)204](https://doi.org/10.47363/JMCA/2024(3)204)
- **OpenAIRE record:** <https://explore.openaire.eu/search/publication?pid=10.47363%2Fjmca%2F2024(3)204>
- **Source summary (from the abstract):** examines decentralized identity (DID) protocols, particularly Hyperledger Indy and Aries, for verifiable avatar identity; explores ERC-1155 asset tokenization and associated vulnerabilities; and addresses WebGL/Unity SDK cross-site scripting (XSS) gaps while calling for standardized identity protocols and consistent security practices.
- **Pakeeza mapping:**
  - **Verifiable identity:** Pakeeza anchors device identity in mTLS client-certificate fingerprints and an Ed25519-signed policy bundle v2. It does **not** implement DID, DIDComm, Hyperledger Indy/Aries, avatars or user wallets.
  - **Anchored records:** Pakeeza's `data/evidence-chain.json` is a local SHA-256 tamper-evidence chain over 20 real events, rooted in the signed policy hash and policy-ledger tip. It is **not** a distributed ledger, consensus network or tokenization platform; Hyperledger Indy in this paper is an independent design reference only.
  - **Security surface:** Pakeeza's static PWA escapes rendered HTML and serves `nosniff`, frame-deny, referrer and permissions security headers. It has no WebGL or Unity SDK surface, so this paper's XSS findings do not map to tested Pakeeza code.
  - **Asset tokenization:** not applicable — Pakeeza holds no assets, wallets or ERC-1155 contracts.
- **Boundary:** this is an applied metaverse identity/tokenization security paper, not an agentic-AI or access-policy verification paper. It does not validate Pakeeza's evidence chain as a blockchain or mainnet anchor.

## Extracted takeaways for the current repo state

1. **The design stance is externally legible.** Treating the LLM as an untrusted
   advisor and keeping authorization/verification deterministic matches IGAC,
   Harness-MU, LedgerAgent and GroundEval.
2. **Temporal provenance is a first-class feature, not a bug.** The 21 Dec
   `saddar-device-01` log conflict is exactly the stale-propagation /
   temporal-leakage failure mode named by MemClaw and GroundEval, and the app
   already surfaces it without letting it flip the current verdict.
3. **What not to claim.** None of these papers makes Pakeeza a ZK policy-proof
   system, a live enforcement broker, a claim-level verifier, or a blockchain
   anchor. The existing limits sections stay correct.
4. **Optional future work (not implemented):** claim-level answer attribution
   gate for the federation's live routes; sanitization of untrusted retrieved
   context; ephemeral scoped credentials in a real gateway; a richer
   machine-readable contract in the verifier. These are ideas only — the repo
   should not advertise them until built and tested.
