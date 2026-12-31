# Google Cloud organization authority — `info-org` (`125155450397`)

This page records the read-only governance snapshot of the Google Cloud
organization `info-org` that owns project `the-lord-sea`, what Organization
Administrator authority was verified, and what it still does **not** unlock.
The snapshot is metadata, not a security audit.

Sources of truth in this repo:

- `data/governance/info-org.json` — expected organization identity, expected
  Organization Administrator principals, expected permission probes, folder
  `deploy-666`, project `the-lord-sea`, the governance service account, and
  the expected org-policy constraints.
- `data/governance/info-org-status.json` — generated read-only snapshot from
  `tools/org_authority.mjs`: org IAM admin bindings, per-principal
  `organizations.testIamPermissions` results, folders, projects, org policies
  (rules + timestamps), governance service-account roles/keys, billing
  visibility, limits and blockers. No OAuth token, service-account key,
  private key or client secret is stored in it.

## Organization

| Field | Value | Source |
| --- | --- | --- |
| Organization | `info-org` · `organizations/125155450397` | `gcloud organizations describe` / Cloud Resource Manager REST |
| Lifecycle | `ACTIVE` since `2026-08-06T11:19:25Z` | same |
| Parent of project | `the-lord-sea` (`274550704572`) | project `parent` |
| Org IAM bindings | 45 | `gcloud organizations get-iam-policy` |
| Snapshot collected as | `faysaljahangir666@gmail.com` (active `gcloud` account) | snapshot metadata |
| Last snapshot | `2026-12-28T12:36:58Z` | `node tools/org_authority.mjs --live --write` |

## Organization Administrator authority (verified)

Both identities **already held** `roles/resourcemanager.organizationAdmin`
before this work — no IAM grant or policy change was needed.

| Principal | Org-level role bindings | `roles/resourcemanager.organizationAdmin` | `testIamPermissions` | Folder roles |
| --- | ---: | --- | --- | --- |
| `user:info@fancythreadshouse.com` | 35 | yes | HTTP 200 · 14/14 granted · 0 missing | `deploy-666`: `roles/apphub.viewer`, `roles/resourcemanager.folderAdmin`, `roles/resourcemanager.folderEditor` |
| `user:faysaljahangir666@gmail.com` | 28 | yes | HTTP 200 · 14/14 granted · 0 missing | — |

- **Role definition:** `roles/resourcemanager.organizationAdmin` (*Organization
  Administrator*, GA) includes 36 permissions. Key permissions confirmed in the
  role definition: `resourcemanager.organizations.get`,
  `resourcemanager.organizations.getIamPolicy`,
  `resourcemanager.organizations.setIamPolicy`,
  `resourcemanager.folders.getIamPolicy`,
  `resourcemanager.folders.setIamPolicy`,
  `resourcemanager.projects.getIamPolicy`,
  `resourcemanager.projects.setIamPolicy`, `orgpolicy.policies.list`.
- **Effective authority probe:** for each principal, with that principal's own
  `gcloud` OAuth token, `POST https://cloudresourcemanager.googleapis.com/v1/organizations/125155450397:testIamPermissions`
  (with `x-goog-user-project: the-lord-sea`) requested 14 org-level
  permissions and returned **all 14 granted** for both principals, missing
  none:
  - `resourcemanager.organizations.get`
  - `resourcemanager.organizations.getIamPolicy`
  - `resourcemanager.organizations.setIamPolicy`
  - `resourcemanager.folders.list`
  - `resourcemanager.folders.create`
  - `resourcemanager.folders.setIamPolicy`
  - `resourcemanager.projects.list`
  - `resourcemanager.projects.get`
  - `resourcemanager.projects.create`
  - `resourcemanager.projects.move`
  - `resourcemanager.projects.setIamPolicy`
  - `orgpolicy.constraints.list`
  - `orgpolicy.policies.list`
  - `orgpolicy.policy.get`
- **`testIamPermissions` is read-only.** It checks whether the caller would be
  allowed to perform those actions; it does not perform them and changed no
  IAM binding, org policy, folder or project.
- **Other org-level roles** held by both users include `roles/iam.organizationRoleAdmin`,
  `roles/resourcemanager.folderAdmin`, `roles/resourcemanager.projectCreator`,
  `roles/orgpolicy.policyAdmin`, `roles/billing.admin`,
  `roles/securitycenter.admin`. `roles/resourcemanager.projectMover` is held
  by `info@fancythreadshouse.com` only (the 14-permission probe still returned
  `resourcemanager.projects.move` for the owner account through effective
  policy). `info@fancythreadshouse.com` also has `roles/iam.workforcePoolAdmin`.
- **Org Policy administrators** (`roles/orgpolicy.policyAdmin`):
  `user:info@fancythreadshouse.com`, `user:faysaljahangir666@gmail.com` and
  `serviceAccount:org-governance-manager@the-lord-sea.iam.gserviceaccount.com`.

## Folders and projects

- **Folder `deploy-666`** (`109816005425`, parent `organizations/125155450397`,
  `ACTIVE`): 0 projects. IAM: `info@fancythreadshouse.com` with
  `roles/apphub.viewer`, `roles/resourcemanager.folderAdmin`,
  `roles/resourcemanager.folderEditor` only.
- **8 projects directly under the organization** (all `ACTIVE`):

  | Project ID | Name |
  | --- | --- |
  | `apt-decorator-507406-b3` | apt-decorator-507406-b3 |
  | `awesome-highway-505810-p3` | awesome-highway-505810-p3 |
  | `project-364e8fd1-2fc0-4c8d-b6a` | project-364e8fd1-2fc0-4c8d-b6a |
  | `project-9008a7db-8d66-4691-a5d` | project-9008a7db-8d66-4691-a5d |
  | `project-c01dc73c-41e2-4a25-933` | project-c01dc73c-41e2-4a25-933 |
  | `project-fe7e935f-d71f-44ad-807` | project-fe7e935f-d71f-44ad-807 |
  | `studious-lore-507406-r0` | studious-lore-507406-r0 |
  | `the-lord-sea` | The Lord Sea (`#274550704572`) |

- **Project `the-lord-sea` IAM** has 118 bindings (the org-level policy has 45); the active account
  `faysaljahangir666@gmail.com` is the project owner. `gcloud projects
  test-iam-permissions` for `info@fancythreadshouse.com` on the project
  returned get / move / setIamPolicy / update (not delete).

## Organization policies (8)

Read with the Org Policy v2 REST API
(`GET https://orgpolicy.googleapis.com/v2/organizations/125155450397/policies`)
using both admin tokens; full `spec.rules` are stored in the snapshot.

| Constraint | State | Rule |
| --- | --- | --- |
| `storage.uniformBucketLevelAccess` | enforced | `enforce: true` |
| `gcp.restrictTLSVersion` | enforced | deny `TLS_VERSION_1`, `TLS_VERSION_1_1` |
| `compute.restrictProtocolForwardingCreationForTypes` | enforced | allow `INTERNAL` only |
| `storage.publicAccessPrevention` | enforced | `enforce: true` |
| `iam.disableServiceAccountKeyUpload` | enforced | `enforce: true` |
| `iam.automaticIamGrantsForDefaultServiceAccounts` | enforced | `enforce: true` |
| `compute.setNewProjectDefaultToZonalDNSOnly` | enforced | `enforce: true` |
| `iam.disableServiceAccountKeyCreation` | reset to default | reset (no rules) |

`orgpolicy.googleapis.com` was enabled once on project `the-lord-sea` during
setup so `gcloud org-policies list --organization=125155450397` works; the
REST read works with both admin tokens. The live sync itself is read-only.

## Governance service account

`org-governance-manager@the-lord-sea.iam.gserviceaccount.com` (active, project
`the-lord-sea`):

- Org role: `roles/orgpolicy.policyAdmin`.
- Project roles: `roles/iam.accessPolicyAdmin`, `roles/iam.serviceAccountAdmin`.
- Keys: 2 total, both `SYSTEM_MANAGED` (Google-provided RSA-2048, valid
  2026-08-08 and 2026-11-14); **0 user-managed keys**.

## Billing

`gcloud billing accounts list` returned **0 accounts** for both admins, and
project `the-lord-sea` has billing disabled. Organization Administrator does
not create a payment method or a billing account; billing-dependent Google
Cloud services (Cloud Functions, Cloud Run, Vertex AI server endpoints, Secret
Manager, Cloud KMS keys, etc.) remain unavailable until billing is opened.

## What was changed (and what was not)

- **No IAM policy, org policy, folder, project or billing mutation** was made
  by this integration. The snapshot tool is read-only.
- **One setup write:** `orgpolicy.googleapis.com` was enabled on
  `the-lord-sea` with `gcloud services enable` so the org-policy reads work.
  It is recorded in the snapshot as `api_enabled_with_org_authority`.
- **No secrets:** OAuth tokens are held in memory only and never printed,
  written to the repo or stored in the status; no service-account key, private
  key or client secret is stored.
- **No new projects/folders/users** were created.

## Honors and limits

- **Organization Administrator is a Cloud IAM role, not Workspace/Chrome
  admin.** It does **not** grant Google Workspace Admin console, Chrome Browser
  Management/Chrome Reporting, Google Tag Manager (blocked separately: the
  delegation service account has no GTM permissions), Adagio dashboard access,
  Play Console or Android Enterprise, or a billing account.
- **Not a security audit.** The snapshot records IAM bindings, org policies,
  `testIamPermissions` probes and service-account metadata at one timestamp.
  It does not enumerate effective permissions for every principal/resource,
  inherited/deleted roles, VPC Service Controls, Access Context Manager or
  data-plane access, and it did not collect project-level org-policy overrides.
- **`reset to default`** for `iam.disableServiceAccountKeyCreation` records
  that the constraint is reset at the org level, not a specific allow/deny
  value.
- **No KMS/HSM custody, no independent audit** and no mainnet access are
  implied by org admin. Mainnet Web3 remains **not deployed and not claimed**
  (no funded controllable signer); Adagio/PWA remains **no ad tags / no
  revenue claimed**.
- **Not verified live:** the 7 non-`the-lord-sea` projects were counted from
  `gcloud projects list`; their services, IAM or contents were not inspected.

## Surfaces

- **PWA (Evidence & Limits tab):** "Google Cloud organization authority —
  info-org (125155450397)" panel (read-only) with the two org-admin principals
  and their 14/14 `testIamPermissions` results, folder/projects, policy list,
  governance service account, billing and limits; plus snapshot rows in the
  Firebase & Google Cloud panel.
- **Static data:** `/data/governance/info-org-status.json` and
  `/data/governance/info-org.json` (copied to Firebase Hosting by
  `tools/build_hosting.py`; served by `server.mjs` locally).
- **Node server:** `/api/health` includes an `organization` summary.
- **MCP:** tool `pakeeza_info_org_status` (9 tools total).
- **CLI / offline analyst:** `node tools/ai/ask.mjs --offline "What is the info-org administrator authority and organization admin status?"`.
- **Firestore snapshot:** `tools/firebase_sync.py` adds `org_*` fields to
  `pakeeza_copilot/public_status` (no IAM email) and refuses to publish if the
  snapshot is not read-only, if IAM/org policies were flagged modified, or if
  the verified org-admin / folder / project / policy counts do not match.

## Endpoint & Ops (managed host context only)

The **Endpoint & Ops** tab exposes host-level context that is deliberately
separated from Pakeeza authorization evidence:

- **ChromeOS host endpoint telemetry** — `data/governance/endpoint-telemetry-5CD227324Z.json`:
  host `5CD227324Z` (`drawman`), ChromeOS `16868.42.0`, Chrome `158.0.8127.138`,
  genuinely enrolled to `info@fancythreadshouse.com`, affiliation ID `C01perzk8`,
  disk encryption/screen-lock/Safe Browsing flags. `used_as_trust_anchor: false`.
- **Cryptohome/TPM readiness** — `data/governance/cryptohome-tpm-5CD227324Z.txt`:
  IsMounted/TpmIsReady/TpmIsEnabled/TpmIsOwned/Pkcs11IsTpmTokenReady/
  HasResetLockPermissions/IsTPMReady all true; recovery active. Host telemetry
  only — Pakeeza receipts keep `hardware_backed_claim: false`, and this is not
  Pakeeza key custody.
- **Offline infrastructure supervisor** — `data/infra-supervisor-report.json`
  from `node tools/ai/infra-supervisor.mjs --write`. It runs offline checks
  (dataset, chain, Web3/ZK, Adagio, org authority, Supabase mirror, endpoint
  telemetry, TPM readiness) and reports live Jira/Firebase checks as
  `skipped` (`ok: null`). The PWA renders skipped rows as **SKIP / not
  checked**, never PASS. The report is repo health, not an independent audit.

Boundary: the **ChromeOS host is managed**, but the separate **Linux Google
Chrome inside Crostini is the unmanaged layer** and does not inherit ChromeOS
policy or Chrome Reporting. Host enrollment, Chrome Reporting, Google CA
connector metadata and TPM readiness do not make Pakeeza a Google management
authority or a TPM-backed/hardware-custody system, and none of them is a
Pakeeza trust anchor. Live Admin console/Chrome Policy API queries from this
environment return `403 ACCESS_TOKEN_SCOPE_INSUFFICIENT`; no live management
authority is claimed.

## Refresh & verify

```bash
# offline CI check: config + status snapshot invariants
node tools/org_authority.mjs --check        # or: npm run org:check

# re-run read-only gcloud + REST collection and update the snapshot
node tools/org_authority.mjs --live --write # or: npm run org:status
node tools/org_authority.mjs --live --write --account=info@fancythreadshouse.com

# local summary from the committed snapshot
node tools/org_authority.mjs                # or: npm run org:local
```

`tools/org_authority.mjs --check` performs 26 offline checks covering config
identity, both expected Organization Administrator principals, the 14/14
read-only permission probes, the role definition, Org Policy admins, folder
`deploy-666`, the 8 projects, `the-lord-sea`, `orgpolicy.googleapis.com`
enablement, the 8 org policies (7 enforced, 1 reset), rule details, the
governance service account (0 user-managed keys), billing visibility, the
read-only/no-secrets invariants and summary consistency. CI runs these checks
and the MCP smoke test asserts the same summary values.
