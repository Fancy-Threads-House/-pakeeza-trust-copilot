#!/usr/bin/env node
/**
 * Pakeeza info-org / Google Cloud organization authority sync (zero deps).
 *
 * Collects READ-ONLY organization governance metadata for Google Cloud
 * organization `info-org` (organizations/125155450397):
 *   - the organization identity + lifecycle state
 *   - the human principals holding roles/resourcemanager.organizationAdmin
 *     (Organization Administrator) at the organization level, and whether each
 *     expected principal really has the key org-admin permissions (checked with
 *     Cloud Resource Manager organizations.testIamPermissions, which is a
 *     read-only permission probe and changes nothing)
 *   - the folder tree and folder IAM (deploy-666)
 *   - projects directly under the organization and the-lord-sea metadata
 *   - organization policies (Cloud Resource Manager / Org Policy v2 reads)
 *   - the org-governance-manager service account and its key types
 *   - visible billing accounts (currently none)
 *
 *   node tools/org_authority.mjs                    # print local summary
 *   node tools/org_authority.mjs --check [--json]   # offline CI check
 *   node tools/org_authority.mjs --live [--json]    # + read-only gcloud / REST refresh
 *   node tools/org_authority.mjs --live --write     # regenerate the status snapshot
 *   node tools/org_authority.mjs --live --write --account=info@fancythreadshouse.com
 *
 * Honesty / safety:
 *   - The snapshot is collected with gcloud user OAuth tokens kept in memory;
 *     tokens are never printed, written to the repo, or stored in the status.
 *   - The live sync is read-only: it does not modify IAM policies, org policies,
 *     projects, folders, billing or service accounts. It only reads.
 *   - During setup the Org Policy API (orgpolicy.googleapis.com) was enabled on
 *     project the-lord-sea so `gcloud org-policies list --organization=...`
 *     works; that was a one-time setup action, not part of the snapshot sync.
 *   - Organization Administrator does NOT grant Google Workspace / Chrome Admin
 *     console access, Tag Manager / Adagio permissions, a billing account, or
 *     KMS/HSM custody. Those remain separate blockers.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");
export const CONFIG_PATH = path.join(REPO_ROOT, "data", "governance", "info-org.json");
export const STATUS_PATH = path.join(REPO_ROOT, "data", "governance", "info-org-status.json");
export const SCHEMA = "pakeeza.info-org-status/v1";
export const CONFIG_SCHEMA = "pakeeza.info-org-config/v1";
export const ORG_ADMIN_ROLE = "roles/resourcemanager.organizationAdmin";
export const ORG_POLICY_ADMIN_ROLE = "roles/orgpolicy.policyAdmin";
export const ORG_POLICY_API = "orgpolicy.googleapis.com";

const LIMITS = [
  "The snapshot is a read-only metadata view collected with gcloud user OAuth. It is not a security audit or a guarantee that every IAM permission is granted.",
  "Organization Administrator was verified with Cloud Resource Manager organizations.testIamPermissions for 14 org-level permissions (including organizations.setIamPolicy, folders.create, projects.create, projects.move, projects.setIamPolicy and orgpolicy.policies.list). testIamPermissions is a read-only probe; no IAM binding or org policy was changed.",
  "Organization Administrator does not grant Google Workspace Admin console, Chrome Browser Management, Google Tag Manager or Adagio dashboard permissions — those are separate products and consoles.",
  "No billing account is visible to the org admins (gcloud billing accounts list returns 0), and project the-lord-sea has billing disabled. Org admin cannot invent a payment method; billing-dependent services (Cloud Functions / Cloud Run / Vertex AI server endpoints) stay off.",
  "No service-account user-managed key exists for org-governance-manager (org policy iam.disableServiceAccountKeyCreation is reset to default at org level and iam.disableServiceAccountKeyUpload is enforced; the SA only has SYSTEM_MANAGED keys).",
  "The organization policy list shows policy configuration only; 'reset to default' does not mean a specific allow/deny value is asserted here. Project-level overrides were not collected.",
  "The live sync is read-only. The only setup write was enabling orgpolicy.googleapis.com on project the-lord-sea so the gcloud org-policies CLI works; no IAM policy, org policy, folder, project or billing setting was modified by the sync.",
  "IAM member emails appear in the local status snapshot and repo docs (they are already public in this repo's evidence pack); no OAuth token, service-account key, private key or client secret is stored.",
];

const BLOCKERS = [
  "Billing remains disabled / no billing account is open for the org, so billing-dependent Google Cloud services cannot be used.",
  "Google Tag Manager container management and Adagio dashboard work remain blocked — organization admin authority does not grant those product permissions.",
  "Mainnet Web3 anchoring remains blocked (no funded controllable mainnet signer; mainnet NOT deployed and NOT claimed).",
  "Google Workspace / Chrome Admin console policies are outside Cloud IAM organization admin authority.",
  "Only the organization's 8 real projects and 1 folder were inspected; no new projects/folders were created.",
];

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sameJson(a, b) {
  return stableStringify(a) === stableStringify(b);
}

function gcloud(args, account) {
  const full = [];
  if (account) full.push(`--account=${account}`);
  full.push("--quiet", "--format=json", ...args);
  try {
    return execFileSync("gcloud", full, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
      timeout: 120000,
    });
  } catch (err) {
    const stderr = String(err?.stderr || err?.message || err)
      .split(/\r?\n/)
      .filter((line) => line.trim() && !/your active configuration|credentialed accounts|^To use this account/i.test(line))
      .slice(0, 3)
      .join(" ")
      .slice(0, 400);
    throw new Error(`gcloud ${args.slice(0, 3).join(" ")} failed: ${stderr}`);
  }
}

function gcloudJson(args, account) {
  const out = gcloud(args, account).trim();
  return out ? JSON.parse(out) : [];
}

function getActiveAccount() {
  const out = execFileSync("gcloud", ["config", "get-value", "account"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30000,
  }).trim();
  if (!out) throw new Error("no active gcloud account; set GCLOUD_ACCOUNT or pass --account=");
  return out;
}

function getAccessToken(account) {
  const args = [];
  if (account) args.push(`--account=${account}`);
  args.push("auth", "print-access-token");
  const token = execFileSync("gcloud", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 60000,
  }).trim();
  if (!token) throw new Error(`gcloud auth print-access-token returned no token for ${account || "active account"}`);
  return token;
}

async function fetchJson(url, { token, method = "GET", body, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const resp = await fetch(url, {
      method,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await resp.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { status: resp.status, data, text };
  } finally {
    clearTimeout(timer);
  }
}

function mapOrgPolicy(p) {
  const constraint = String(p.name || "").split("/policies/").pop();
  const spec = p.spec || {};
  const rules = Array.isArray(spec.rules) ? spec.rules : null;
  if (spec.reset === true || (rules && rules.some((r) => r.reset === true))) {
    return {
      constraint,
      mode: "reset",
      state: "reset_to_default",
      enforced: null,
      rules: null,
      update_time: spec.updateTime || null,
      etag: p.etag || spec.etag || null,
    };
  }
  if (!rules || rules.length === 0) {
    return {
      constraint,
      mode: "unspecified",
      state: "unspecified",
      enforced: null,
      rules: null,
      update_time: spec.updateTime || null,
      etag: p.etag || spec.etag || null,
    };
  }
  const hasEnforce = rules.some((r) => typeof r.enforce === "boolean");
  const hasValues = rules.some((r) => r.values && typeof r.values === "object");
  const mode = hasValues && !hasEnforce ? "list" : hasEnforce && !hasValues ? "boolean" : "mixed";
  const enforceRule = rules.find((r) => typeof r.enforce === "boolean");
  const enforced = enforceRule ? enforceRule.enforce : hasValues ? true : null;
  return {
    constraint,
    mode,
    state: enforced === true ? "enforced" : enforced === false ? "not_enforced" : "rules",
    enforced,
    rules,
    update_time: spec.updateTime || null,
    etag: p.etag || spec.etag || null,
  };
}

function roleBindings(policy) {
  const map = {};
  for (const b of policy?.bindings || []) {
    map[b.role] = [...(b.members || [])].sort();
  }
  return map;
}

function selectedRoles(bindings, roles) {
  const out = {};
  for (const role of [...new Set(roles)].sort()) {
    if (bindings[role]?.length) out[role] = bindings[role];
  }
  return out;
}

export async function loadConfig() {
  const config = JSON.parse(await readFile(CONFIG_PATH, "utf8"));
  if (config.schema !== CONFIG_SCHEMA) throw new Error(`unexpected config schema: ${config.schema}`);
  return config;
}

export async function collectLive(config, { account } = {}) {
  const orgId = config.organization.id;
  const projectId = config.project.project_id;
  const collectedAs = account || process.env.GCLOUD_ACCOUNT || getActiveAccount();
  const checked_at = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  const org = gcloudJson(["organizations", "describe", orgId], collectedAs);
  const orgIam = gcloudJson(["organizations", "get-iam-policy", orgId], collectedAs);
  const orgBindings = roleBindings(orgIam);
  const foldersRaw = gcloudJson(["resource-manager", "folders", "list", `--organization=${orgId}`], collectedAs);
  const folders = [];
  for (const f of [...foldersRaw].sort((a, b) => String(a.displayName || "").localeCompare(String(b.displayName || "")))) {
    const folderId = String(f.name || "").split("/").pop();
    const iam = gcloudJson(["resource-manager", "folders", "get-iam-policy", folderId], collectedAs);
    const childProjects = gcloudJson(["projects", "list", `--filter=parent.id=${folderId}`], collectedAs);
    folders.push({
      id: folderId,
      resource_name: f.name,
      display_name: f.displayName || "",
      parent: f.parent || `organizations/${orgId}`,
      lifecycle_state: f.lifecycleState || "",
      created_at: f.createTime || null,
      projects_count: Array.isArray(childProjects) ? childProjects.length : 0,
      iam_bindings: (iam.bindings || [])
        .map((b) => ({ role: b.role, members: [...(b.members || [])].sort() }))
        .sort((a, b) => a.role.localeCompare(b.role)),
    });
  }

  const projectsRaw = gcloudJson(["projects", "list", `--filter=parent.id=${orgId}`], collectedAs);
  const projects = (Array.isArray(projectsRaw) ? projectsRaw : [])
    .filter((p) => p.parent?.id === orgId && p.parent?.type === "organization")
    .map((p) => ({
      project_id: p.projectId,
      project_number: String(p.projectNumber || ""),
      name: p.name || "",
      lifecycle_state: p.lifecycleState || "",
      parent_id: p.parent?.id || orgId,
      parent_type: p.parent?.type || "organization",
      created_at: p.createTime || null,
    }))
    .sort((a, b) => a.project_id.localeCompare(b.project_id));

  const projectIam = gcloudJson(["projects", "get-iam-policy", projectId], collectedAs);
  const projectBindings = roleBindings(projectIam);

  const accounts = gcloudJson(
    ["iam", "service-accounts", "list", `--project=${projectId}`, `--filter=email:${config.governance_service_account.email}`],
    collectedAs
  );
  const saRaw = (Array.isArray(accounts) ? accounts : []).find((a) => a.email === config.governance_service_account.email) || null;
  let keys = [];
  if (saRaw) {
    keys = gcloudJson(
      ["iam", "service-accounts", "keys", "list", `--iam-account=${saRaw.email}`, `--project=${projectId}`],
      collectedAs
    );
  }
  const userManagedKeys = (Array.isArray(keys) ? keys : []).filter((k) => k.keyType === "USER_MANAGED").length;
  const systemManagedKeys = (Array.isArray(keys) ? keys : []).filter((k) => k.keyType === "SYSTEM_MANAGED").length;
  const saOrgRoles = Object.entries(orgBindings)
    .filter(([, members]) => members.includes(`serviceAccount:${config.governance_service_account.email}`))
    .map(([role]) => role)
    .sort();
  const saProjectRoles = Object.entries(projectBindings)
    .filter(([, members]) => members.includes(`serviceAccount:${config.governance_service_account.email}`))
    .map(([role]) => role)
    .sort();

  const roleDoc = gcloudJson(["iam", "roles", "describe", ORG_ADMIN_ROLE], collectedAs);

  const servicesRaw = gcloudJson(["services", "list", "--enabled", `--project=${projectId}`], collectedAs);
  const enabledServiceNames = (Array.isArray(servicesRaw) ? servicesRaw : [])
    .map((s) => s.config?.name || "")
    .filter(Boolean);
  const orgPolicyApiEnabled = enabledServiceNames.includes(ORG_POLICY_API);

  let billingRaw = [];
  let billingError = null;
  try {
    billingRaw = gcloudJson(["billing", "accounts", "list"], collectedAs);
  } catch (err) {
    billingError = String(err?.message || err).slice(0, 300);
  }
  const billingAccounts = Array.isArray(billingRaw) ? billingRaw : [];

  // Org Policy v2 REST read (full rules/timestamps; gcloud list omits rule values).
  const token = getAccessToken(collectedAs);
  let policiesRaw = [];
  let policyRest = { http_status: null, error: null };
  try {
    const resp = await fetchJson(
      `https://orgpolicy.googleapis.com/v2/organizations/${orgId}/policies?pageSize=100`,
      { token }
    );
    policyRest.http_status = resp.status;
    if (resp.status !== 200) {
      policyRest.error = String(resp.data?.error?.message || resp.text || "").slice(0, 300);
    } else {
      policiesRaw = resp.data?.policies || [];
    }
  } catch (err) {
    policyRest.error = String(err?.message || err).slice(0, 300);
  }
  const policies = policiesRaw.map(mapOrgPolicy).sort((a, b) => a.constraint.localeCompare(b.constraint));

  // Read-only permission probes for each expected org-admin principal, using
  // that principal's own gcloud OAuth token. The token stays in memory.
  const permissionList = config.expected_org_admin_permissions;
  const principals = [];
  for (const expected of config.expected_org_admins) {
    const rolesAtOrg = Object.entries(orgBindings)
      .filter(([, members]) => members.includes(expected.principal))
      .map(([role]) => role)
      .sort();
    const folderRoles = {};
    for (const f of folders) {
      const hrs = f.iam_bindings
        .filter((b) => b.members.includes(expected.principal))
        .map((b) => b.role);
      if (hrs.length) folderRoles[f.display_name] = hrs.sort();
    }
    const entry = {
      principal: expected.principal,
      email: expected.email,
      label: expected.label,
      expected_role: expected.role,
      roles_at_org: rolesAtOrg,
      role_count_at_org: rolesAtOrg.length,
      is_org_admin: rolesAtOrg.includes(expected.role),
      folder_roles: folderRoles,
      permission_test: null,
    };
    if (expected.principal.startsWith("user:") && expected.email) {
      try {
        const userToken = getAccessToken(expected.email);
        const resp = await fetchJson(
          `https://cloudresourcemanager.googleapis.com/v1/organizations/${orgId}:testIamPermissions`,
          {
            token: userToken,
            method: "POST",
            body: { permissions: permissionList },
            headers: { "x-goog-user-project": projectId },
          }
        );
        const granted = [...(resp.data?.permissions || [])].sort();
        const missing = permissionList.filter((p) => !granted.includes(p)).sort();
        entry.permission_test = {
          method: "organizations.testIamPermissions (read-only; no IAM changed)",
          http_status: resp.status,
          requested_count: permissionList.length,
          granted_count: granted.length,
          granted,
          missing,
          ok: resp.status === 200 && missing.length === 0,
          error: resp.status === 200 ? null : String(resp.data?.error?.message || resp.text || "").slice(0, 300),
        };
      } catch (err) {
        entry.permission_test = {
          method: "organizations.testIamPermissions (read-only; no IAM changed)",
          http_status: null,
          requested_count: permissionList.length,
          granted_count: 0,
          granted: [],
          missing: [...permissionList].sort(),
          ok: false,
          error: String(err?.message || err).slice(0, 300),
        };
      }
    }
    principals.push(entry);
  }

  const orgAdmins = orgBindings[ORG_ADMIN_ROLE] || [];
  const orgPolicyAdmins = orgBindings[ORG_POLICY_ADMIN_ROLE] || [];
  const keyOrgRoles = selectedRoles(orgBindings, [
    ORG_ADMIN_ROLE,
    ORG_POLICY_ADMIN_ROLE,
    "roles/iam.organizationRoleAdmin",
    "roles/resourcemanager.folderAdmin",
    "roles/resourcemanager.projectCreator",
    "roles/resourcemanager.projectMover",
    "roles/resourcemanager.organizationViewer",
    "roles/orgpolicy.policyAdmin",
    "roles/billing.admin",
    "roles/iam.workforcePoolAdmin",
    "roles/securitycenter.admin",
  ]);

  const enforced = policies.filter((p) => p.state === "enforced");
  const resetPolicies = policies.filter((p) => p.state === "reset_to_default");
  const theLordSea = projects.find((p) => p.project_id === projectId) || null;
  const gsaEmail = config.governance_service_account.email;
  const gsa = saRaw
    ? {
        email: saRaw.email,
        display_name: saRaw.displayName || "",
        description: saRaw.description || "",
        disabled: saRaw.disabled === true,
        project_id: projectId,
        org_roles: saOrgRoles,
        project_roles: saProjectRoles,
        keys: {
          total: Array.isArray(keys) ? keys.length : 0,
          system_managed: systemManagedKeys,
          user_managed: userManagedKeys,
          key_types: [...new Set((Array.isArray(keys) ? keys : []).map((k) => k.keyType).filter(Boolean))].sort(),
          created: (Array.isArray(keys) ? keys : [])
            .map((k) => ({ key_type: k.keyType, valid_after: k.validAfterTime || null }))
            .sort((a, b) => String(a.valid_after).localeCompare(String(b.valid_after))),
        },
      }
    : null;

  const allPermissionTestsOk =
    principals.length > 0 && principals.every((p) => p.permission_test?.ok === true);
  const expectedAdminsMatch =
    sameJson([...orgAdmins].sort(), config.expected_org_admins.map((e) => e.principal).sort());

  const status = {
    schema: SCHEMA,
    checked_at,
    collected_as: collectedAs,
    collection_mode:
      "read-only gcloud + Cloud Resource Manager / Org Policy REST reads; no IAM, org policy, folder, project or billing mutation",
    organization: {
      id: orgId,
      resource_name: org.name || `organizations/${orgId}`,
      display_name: org.displayName || "",
      lifecycle_state: org.lifecycleState || "",
      created_at: org.creationTime || org.createTime || null,
    },
    administrator_authority: {
      role: ORG_ADMIN_ROLE,
      role_title: roleDoc?.title || "Organization Administrator",
      role_stage: roleDoc?.stage || "GA",
      role_included_permissions_count: Array.isArray(roleDoc?.includedPermissions)
        ? roleDoc.includedPermissions.length
        : 0,
      role_key_permissions: [
        "resourcemanager.organizations.get",
        "resourcemanager.organizations.getIamPolicy",
        "resourcemanager.organizations.setIamPolicy",
        "resourcemanager.folders.getIamPolicy",
        "resourcemanager.folders.setIamPolicy",
        "resourcemanager.projects.getIamPolicy",
        "resourcemanager.projects.setIamPolicy",
        "orgpolicy.policies.list",
      ].filter((p) => (roleDoc?.includedPermissions || []).includes(p)),
      permission_probe: "organizations.testIamPermissions (read-only; no IAM changed)",
      permissions_tested: permissionList,
      organization_admin_principals: [...orgAdmins].sort(),
      expected_organization_admin_principals: config.expected_org_admins.map((e) => e.principal).sort(),
      org_admin_bindings_match_expected: expectedAdminsMatch,
      org_admin_principal_count: orgAdmins.length,
      principals,
      all_permission_probes_passed: allPermissionTestsOk,
      org_policy_admin_role: ORG_POLICY_ADMIN_ROLE,
      org_policy_admins: [...orgPolicyAdmins].sort(),
      key_org_role_bindings: keyOrgRoles,
    },
    iam_summary: {
      org_bindings_total: (orgIam.bindings || []).length,
      human_principals: [...new Set(
        (orgIam.bindings || [])
          .flatMap((b) => b.members || [])
          .filter((m) => m.startsWith("user:") || m.startsWith("group:") || m.startsWith("domain:"))
      )].sort(),
      org_admin_principal_count: orgAdmins.length,
    },
    folders,
    projects,
    project_summary: {
      total: projects.length,
      active: projects.filter((p) => p.lifecycle_state === "ACTIVE").length,
      the_lord_sea_present: !!theLordSea,
      the_lord_sea: theLordSea,
      the_lord_sea_iam_bindings: (projectIam.bindings || []).length,
      the_lord_sea_org_policy_api_enabled: orgPolicyApiEnabled,
    },
    org_policies: {
      api: ORG_POLICY_API,
      api_enabled_on_the_lord_sea: orgPolicyApiEnabled,
      rest_read: policyRest,
      total: policies.length,
      enforced_count: enforced.length,
      reset_to_default_count: resetPolicies.length,
      enforced_constraints: enforced.map((p) => p.constraint).sort(),
      reset_to_default_constraints: resetPolicies.map((p) => p.constraint).sort(),
      policies,
    },
    governance_service_account: gsa,
    billing: {
      visible_accounts: billingAccounts.length,
      open_accounts: billingAccounts.filter((b) => b.open === true).length,
      account_names: billingAccounts.map((b) => b.displayName || b.name || "").filter(Boolean),
      error: billingError,
      note:
        billingAccounts.length === 0
          ? "gcloud billing accounts list returned 0 accounts for this identity; project the-lord-sea has billing disabled."
          : "Billing accounts listed at check time; see count.",
    },
    implementation: {
      read_only_snapshot: true,
      iam_modified_by_sync: false,
      org_policies_modified_by_sync: false,
      folders_or_projects_modified_by_sync: false,
      api_enabled_with_org_authority: orgPolicyApiEnabled ? [ORG_POLICY_API] : [],
      api_enable_note:
        "orgpolicy.googleapis.com was enabled once on project the-lord-sea during setup so `gcloud org-policies list --organization=...` works; the live sync itself only reads.",
      test_iam_permissions_is_read_only: true,
      secrets_stored: false,
      status:
        `Organization Administrator verified for ${principals.filter((p) => p.is_org_admin).length}/${principals.length} expected principals ` +
        `(${permissionList.length}/${permissionList.length} permissions tested per principal); ` +
        `${folders.length} folder, ${projects.length} projects, ${policies.length} org policies ` +
        `(${enforced.length} enforced, ${resetPolicies.length} reset to default); ` +
        `billing accounts visible: ${billingAccounts.length}; snapshot is read-only.`,
    },
    summary: {
      organization_id: orgId,
      display_name: org.displayName || "",
      org_admin_role: ORG_ADMIN_ROLE,
      org_admin_principals: orgAdmins.length,
      org_admin_expected_principals: config.expected_org_admins.length,
      org_admin_bindings_match_expected: expectedAdminsMatch,
      permission_probes_passed: principals.filter((p) => p.permission_test?.ok === true).length,
      permissions_per_probe: permissionList.length,
      organization_admin_verified: allPermissionTestsOk && expectedAdminsMatch,
      folders: folders.length,
      projects: projects.length,
      org_policies: policies.length,
      org_policies_enforced: enforced.length,
      org_policies_reset_to_default: resetPolicies.length,
      org_policy_api_enabled: orgPolicyApiEnabled,
      governance_service_account: gsaEmail,
      governance_service_account_org_policy_admin: saOrgRoles.includes(ORG_POLICY_ADMIN_ROLE),
      governance_service_account_user_managed_keys: userManagedKeys,
      billing_accounts_visible: billingAccounts.length,
      read_only_snapshot: true,
      iam_modified_by_sync: false,
      org_policies_modified_by_sync: false,
      no_secrets: true,
    },
    limits: LIMITS,
    blockers: BLOCKERS,
  };
  return status;
}

export async function offlineCheck() {
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });
  let config = null;
  let status = null;
  try {
    config = await loadConfig();
  } catch (err) {
    add("config.file_present", false, `missing/unreadable data/governance/info-org.json: ${err?.message || err}`);
  }
  if (config) {
    add("config.file_present", true, "data/governance/info-org.json");
    add(
      "config.identity",
      config.schema === CONFIG_SCHEMA &&
        config.organization?.id === "125155450397" &&
        config.organization?.display_name === "info-org",
      `schema ${config.schema}; org ${config.organization?.id} ${config.organization?.display_name}`
    );
  }
  try {
    status = JSON.parse(await readFile(STATUS_PATH, "utf8"));
  } catch (err) {
    add("status.file_present", false, `missing/unreadable data/governance/info-org-status.json: ${err?.message || err}`);
  }
  if (!config || !status) return { ok: false, checks, status: null };

  const org = status.organization || {};
  const admin = status.administrator_authority || {};
  const summary = status.summary || {};
  const impl = status.implementation || {};
  const policies = status.org_policies?.policies || [];

  add("status.file_present", true, "data/governance/info-org-status.json");
  add("status.schema", status.schema === SCHEMA, String(status.schema));
  add(
    "status.organization_identity",
    org.id === config.organization.id &&
      org.resource_name === config.organization.resource_name &&
      org.display_name === config.organization.display_name,
    `${org.display_name} · ${org.resource_name}`
  );
  add(
    "status.organization_active",
    org.lifecycle_state === "ACTIVE" && !!org.created_at,
    `${org.lifecycle_state} since ${org.created_at}`
  );

  const principals = admin.principals || [];
  const expectedPrincipals = config.expected_org_admins.map((e) => e.principal);
  add(
    "admins.expected_principals_have_org_admin",
    expectedPrincipals.every((principal) => {
      const p = principals.find((x) => x.principal === principal);
      return p && p.is_org_admin === true && (p.roles_at_org || []).includes(ORG_ADMIN_ROLE);
    }) && principals.length === expectedPrincipals.length,
    principals.map((p) => `${p.email}: org_admin=${p.is_org_admin} roles=${(p.roles_at_org || []).length}`).join("; ")
  );
  add(
    "admins.org_admin_bindings_match_expected",
    admin.org_admin_bindings_match_expected === true &&
      sameJson([...(admin.organization_admin_principals || [])].sort(), [...expectedPrincipals].sort()),
    `${(admin.organization_admin_principals || []).join(", ")}`
  );
  const permissionList = config.expected_org_admin_permissions;
  const probesOk =
    principals.length === expectedPrincipals.length &&
    principals.every((p) => p.permission_test?.ok === true) &&
    principals.every((p) => p.permission_test?.http_status === 200) &&
    principals.every((p) => sameJson([...(p.permission_test?.granted || [])].sort(), [...permissionList].sort())) &&
    principals.every((p) => (p.permission_test?.missing || []).length === 0);
  add(
    "admins.test_iam_permissions_passed",
    probesOk,
    `${principals.filter((p) => p.permission_test?.ok).length}/${principals.length} principals · ${permissionList.length} permissions each (read-only testIamPermissions)`
  );
  add(
    "admins.test_iam_permissions_read_only",
    admin.permission_probe === "organizations.testIamPermissions (read-only; no IAM changed)" &&
      principals.every((p) => /read-only; no IAM changed/.test(p.permission_test?.method || "")),
    "permission probe is documented as read-only; snapshot records iam_modified_by_sync=false"
  );
  add(
    "admins.role_definition",
    admin.role === ORG_ADMIN_ROLE &&
      Number(admin.role_included_permissions_count) >= 36 &&
      [
        "resourcemanager.organizations.get",
        "resourcemanager.organizations.getIamPolicy",
        "resourcemanager.organizations.setIamPolicy",
        "resourcemanager.folders.setIamPolicy",
        "resourcemanager.projects.setIamPolicy",
        "orgpolicy.policies.list",
      ].every((p) => (admin.role_key_permissions || []).includes(p)),
    `${admin.role_title} · ${admin.role_included_permissions_count} included permissions · effective combined org authority verified by testIamPermissions`
  );
  add(
    "admins.org_policy_admins",
    config.expected_org_policy_admins.every((p) => (admin.org_policy_admins || []).includes(p)),
    (admin.org_policy_admins || []).join(", ")
  );

  const folder = (status.folders || []).find((f) => f.id === config.folder.id);
  add(
    "folders.deploy_666",
    !!folder &&
      folder.display_name === config.folder.display_name &&
      folder.lifecycle_state === "ACTIVE" &&
      folder.projects_count === 0 &&
      config.folder.expected_info_account_roles.every((role) =>
        (folder.iam_bindings || []).some(
          (b) => b.role === role && (b.members || []).includes("user:info@fancythreadshouse.com")
        )
      ),
    folder ? `${folder.display_name} (${folder.id}) · projects ${folder.projects_count} · info@ folderAdmin/folderEditor` : "folder not found"
  );

  const projects = status.projects || [];
  add(
    "projects.all_under_org",
    projects.length === 8 &&
      projects.every((p) => p.parent_id === config.organization.id && p.parent_type === "organization"),
    `${projects.length} projects directly under organizations/${config.organization.id}`
  );
  const tls = projects.find((p) => p.project_id === config.project.project_id);
  add(
    "projects.the_lord_sea",
    !!tls &&
      tls.project_number === config.project.project_number &&
      tls.lifecycle_state === "ACTIVE" &&
      status.project_summary?.the_lord_sea_present === true,
    tls ? `${tls.project_id} · #${tls.project_number} · ${tls.lifecycle_state}` : "the-lord-sea not found"
  );
  add(
    "projects.org_policy_api_enabled",
    status.org_policies?.api === ORG_POLICY_API &&
      status.org_policies?.api_enabled_on_the_lord_sea === true &&
      (impl.api_enabled_with_org_authority || []).includes(ORG_POLICY_API),
    `${ORG_POLICY_API} enabled on ${config.project.project_id} (needed for gcloud org-policies CLI)`
  );

  const constraints = policies.map((p) => p.constraint).sort();
  add(
    "policies.all_expected_constraints",
    sameJson(constraints, [...config.expected_org_policy_constraints].sort()),
    `${policies.length} org policies recorded`
  );
  const enforcedConstraints = policies.filter((p) => p.state === "enforced").map((p) => p.constraint).sort();
  add(
    "policies.expected_enforced",
    sameJson(enforcedConstraints, [...config.expected_enforced_org_policy_constraints].sort()),
    `${enforcedConstraints.length} enforced: ${enforcedConstraints.join(", ")}`
  );
  const resetConstraints = policies.filter((p) => p.state === "reset_to_default").map((p) => p.constraint).sort();
  add(
    "policies.expected_reset",
    sameJson(resetConstraints, [...config.expected_reset_org_policy_constraints].sort()),
    `${resetConstraints.length} reset to default: ${resetConstraints.join(", ")}`
  );
  const detailOk = policies.every((p) => {
    if (p.state === "reset_to_default") return p.mode === "reset" && p.rules === null;
    if (p.state === "enforced") {
      if (p.mode === "boolean") return Array.isArray(p.rules) && p.rules.some((r) => r.enforce === true);
      if (p.mode === "list") return Array.isArray(p.rules) && p.rules.some((r) => r.values && Object.keys(r.values).length > 0);
    }
    return false;
  });
  add("policies.rule_details_present", detailOk, "enforced rules include enforce=true or list values; reset policy has no rules");

  const gsa = status.governance_service_account || {};
  add(
    "service_account.governance_manager",
    gsa.email === config.governance_service_account.email &&
      gsa.disabled === false &&
      (gsa.org_roles || []).includes(config.governance_service_account.expected_org_role) &&
      config.governance_service_account.expected_project_roles.every((r) => (gsa.project_roles || []).includes(r)) &&
      gsa.keys?.user_managed === 0 &&
      gsa.keys?.system_managed >= 1,
    gsa.email ? `${gsa.email} · org roles ${JSON.stringify(gsa.org_roles)} · user-managed keys ${gsa.keys?.user_managed}` : "not found"
  );
  add(
    "billing.no_open_account",
    status.billing?.visible_accounts === 0 && status.billing?.open_accounts === 0,
    `visible_accounts=${status.billing?.visible_accounts} open_accounts=${status.billing?.open_accounts}`
  );
  add(
    "integration.read_only_honesty",
    impl.read_only_snapshot === true &&
      impl.iam_modified_by_sync === false &&
      impl.org_policies_modified_by_sync === false &&
      impl.folders_or_projects_modified_by_sync === false &&
      impl.test_iam_permissions_is_read_only === true &&
      impl.secrets_stored === false &&
      summary.read_only_snapshot === true &&
      summary.iam_modified_by_sync === false &&
      summary.org_policies_modified_by_sync === false &&
      summary.organization_admin_verified === true,
    "read-only snapshot; no IAM / org policy / folder / project mutation; org admin verified"
  );
  const serialized = JSON.stringify(status);
  add(
    "integration.no_secrets",
    !/PRIVATE KEY-----/.test(serialized) &&
      !/"(private_key|client_secret|refresh_token|access_token|api[_-]?key|bearer)"\s*:/i.test(serialized) &&
      !/Bearer\s+[A-Za-z0-9._-]{16,}/.test(serialized) &&
      !/ya29\.[A-Za-z0-9._-]{10,}/.test(serialized),
    "no OAuth token, service-account key, private key or client secret in status file"
  );

  const summaryOk =
    summary.organization_id === config.organization.id &&
    summary.display_name === config.organization.display_name &&
    summary.org_admin_principals === 2 &&
    summary.organization_admin_verified === true &&
    summary.permission_probes_passed === 2 &&
    summary.permissions_per_probe === 14 &&
    summary.folders === 1 &&
    summary.projects === 8 &&
    summary.org_policies === 8 &&
    summary.org_policies_enforced === 7 &&
    summary.org_policies_reset_to_default === 1 &&
    summary.org_policy_api_enabled === true &&
    summary.governance_service_account_org_policy_admin === true &&
    summary.governance_service_account_user_managed_keys === 0 &&
    summary.billing_accounts_visible === 0 &&
    summary.no_secrets === true;
  add("status.summary_consistent", summaryOk, "summary matches expected org admin, folder, project, policy, SA, billing and honesty values");
  add(
    "status.config_in_sync",
    !!status.collected_as &&
      config.expected_org_admins.map((e) => e.email).includes(status.collected_as) &&
      sameJson(status.administrator_authority?.expected_organization_admin_principals, [...expectedPrincipals].sort()) &&
      sameJson(status.administrator_authority?.permissions_tested, permissionList),
    `collected_as=${status.collected_as}; checked_at=${status.checked_at}; expected admins + permissions match config`
  );

  return {
    ok: checks.every((c) => c.ok),
    checks,
    checked_at: status.checked_at,
    organization: status.organization,
    administrator_authority: status.administrator_authority,
    org_policies_summary: {
      total: status.org_policies?.total,
      enforced_count: status.org_policies?.enforced_count,
      reset_to_default_count: status.org_policies?.reset_to_default_count,
      enforced_constraints: status.org_policies?.enforced_constraints,
      reset_to_default_constraints: status.org_policies?.reset_to_default_constraints,
    },
    folders: status.folders,
    project_summary: status.project_summary,
    governance_service_account: status.governance_service_account,
    billing: status.billing,
    implementation: status.implementation,
    summary: status.summary,
    status,
  };
}

function printHuman(status) {
  const s = status.summary;
  const org = status.organization;
  console.log(`Pakeeza info-org authority — organizations/${org.id} (${org.display_name}) · ${org.lifecycle_state}`);
  console.log(
    `  admins: ${s.org_admin_principals}/${s.org_admin_expected_principals} Organization Administrator · ` +
      `permission probes ${s.permission_probes_passed}/${s.org_admin_expected_principals} (${s.permissions_per_probe} permissions each, testIamPermissions read-only)`
  );
  for (const p of status.administrator_authority.principals) {
    const t = p.permission_test || {};
    console.log(
      `    - ${p.email}: org_admin=${p.is_org_admin} roles=${p.role_count_at_org} permission_probe=${t.http_status ?? "n/a"} ${t.granted_count ?? 0}/${t.requested_count ?? "—"} ok=${t.ok === true}`
    );
  }
  console.log(`  folder: ${status.folders.map((f) => `${f.display_name} (${f.projects_count} projects)`).join(", ") || "none"}`);
  console.log(`  projects: ${status.projects.length} under org; the-lord-sea present=${status.project_summary.the_lord_sea_present}`);
  console.log(
    `  org policies: ${status.org_policies.total} (${status.org_policies.enforced_count} enforced, ${status.org_policies.reset_to_default_count} reset to default); ${ORG_POLICY_API} enabled=${status.org_policies.api_enabled_on_the_lord_sea}`
  );
  console.log(
    `  governance SA: ${status.governance_service_account?.email} · org roles ${JSON.stringify(status.governance_service_account?.org_roles)} · user-managed keys ${status.governance_service_account?.keys?.user_managed}`
  );
  console.log(`  billing: visible accounts ${status.billing.visible_accounts} / open ${status.billing.open_accounts}`);
  console.log(`  status: ${status.implementation.status}`);
}

async function main() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  if (args.has("--help") || args.has("-h")) {
    console.log(
      "usage: node tools/org_authority.mjs [--check] [--live] [--write] [--json] [--account=EMAIL]\n" +
        "  --check          offline validation of data/governance/info-org-status.json against config (CI)\n" +
        "  --live           read-only gcloud / REST collection (adds no writes)\n" +
        "  --write          write data/governance/info-org-status.json\n" +
        "  --account=EMAIL  gcloud account to use (default: active account or GCLOUD_ACCOUNT)"
    );
    return;
  }
  const accountArg = argv.find((a) => a.startsWith("--account="));
  const account = accountArg ? accountArg.slice("--account=".length) : process.env.GCLOUD_ACCOUNT || null;

  if (args.has("--check")) {
    const result = await offlineCheck();
    if (args.has("--json")) {
      const { status, ...rest } = result;
      console.log(JSON.stringify(rest, null, 2));
    } else {
      for (const c of result.checks) console.log(`  ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`);
    }
    if (!result.ok) process.exit(1);
    return;
  }

  if (args.has("--live")) {
    const config = await loadConfig();
    const status = await collectLive(config, { account });
    if (args.has("--write")) {
      await mkdir(path.dirname(STATUS_PATH), { recursive: true });
      await writeFile(STATUS_PATH, JSON.stringify(status, null, 2) + "\n", "utf8");
    }
    if (args.has("--json")) console.log(JSON.stringify(status, null, 2));
    else printHuman(status);
    return;
  }

  // Local summary from the committed status file.
  let status;
  try {
    status = JSON.parse(await readFile(STATUS_PATH, "utf8"));
  } catch (err) {
    console.error(
      "org_authority: data/governance/info-org-status.json is missing; run node tools/org_authority.mjs --live --write"
    );
    process.exit(1);
  }
  if (args.has("--json")) console.log(JSON.stringify(status, null, 2));
  else printHuman(status);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error("org_authority:", err?.stack || err);
    process.exit(1);
  });
}
