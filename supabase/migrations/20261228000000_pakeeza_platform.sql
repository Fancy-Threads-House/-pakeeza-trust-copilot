-- Pakeeza Trust Copilot — Supabase / Postgres platform schema
--
-- Scope:
--   Public, read-only mirror of the verified Pakeeza evidence pack and the
--   read-only status snapshots (evidence chain, Web3/ZK Sepolia testnet,
--   Adagio partner sync, Google Cloud info-org governance).
--
-- Safety model:
--   * RLS is enabled on every table.
--   * anon + authenticated get SELECT only (public read policies).
--   * There are ZERO insert/update/delete/truncate policies for anon or
--     authenticated. Writes are only possible with the server-side
--     service_role key (used by tools/supabase_sync.mjs --push), which is
--     never placed in the client, repo, status snapshot or Firestore.
--   * The evidence pack is real-only: every evidence event has synthetic=false,
--     evidence_class='real_evidence' (0 synthetic rows). The legacy
--     synthetic_scale_events view is kept for schema compatibility and returns
--     0 rows. Real evidence is exposed through real_evidence_events.
--
-- This migration is idempotent (create if not exists / create or replace /
-- drop policy if exists) and contains no secrets.

-- ---------------------------------------------------------------------------
-- 1. Evidence pack
-- ---------------------------------------------------------------------------
create table if not exists public.evidence_events (
  id text primary key,
  ts timestamptz not null,
  source text not null,
  type text not null,
  actor text not null,
  role text,
  action text not null,
  decision text not null check (decision in ('verified', 'denied', 'warning', 'info')),
  summary text not null,
  evidence jsonb not null default '{}'::jsonb,
  trust_anchor boolean not null default false,
  evidence_class text not null check (evidence_class in ('real_evidence', 'synthetic_scale_test')),
  synthetic boolean not null default false,
  predates_policy_bundle_v2 boolean not null default false,
  constraint evidence_events_class_matches_synthetic check (
    (synthetic and evidence_class = 'synthetic_scale_test')
    or ((not synthetic) and evidence_class = 'real_evidence')
  ),
  constraint evidence_events_synthetic_not_trust_anchor check ((not synthetic) or (trust_anchor = false))
);

create index if not exists evidence_events_synthetic_decision_idx
  on public.evidence_events (synthetic, decision);
create index if not exists evidence_events_ts_idx
  on public.evidence_events (ts desc);
create index if not exists evidence_events_type_idx
  on public.evidence_events (type);
create index if not exists evidence_events_actor_idx
  on public.evidence_events (actor);

create table if not exists public.policy_ledger (
  entry_sequence integer primary key,
  entry_hash text not null unique check (entry_hash ~ '^[0-9a-f]{64}$'),
  prev_hash text not null check (prev_hash ~ '^[0-9a-f]{64}$'),
  policy_hash text not null check (policy_hash ~ '^[0-9a-f]{64}$'),
  policy_sequence integer not null,
  key_id text not null,
  anchored_at timestamptz not null,
  type text not null,
  schema text not null,
  raw jsonb not null default '{}'::jsonb
);

create table if not exists public.devices (
  cn text primary key,
  role text,
  scopes text[] not null default '{}'::text[],
  policy_known boolean not null default true,
  in_device_registry boolean not null default false,
  revoked boolean not null default false,
  revoked_reason text,
  certificate jsonb,
  raw jsonb not null default '{}'::jsonb
);

create table if not exists public.access_matrix (
  route text primary key,
  required_scope text,
  required_action text,
  raw jsonb not null default '{}'::jsonb
);

create table if not exists public.access_simulations (
  device_cn text not null references public.devices (cn) on delete cascade,
  route text not null references public.access_matrix (route) on delete cascade,
  verdict text not null check (verdict in ('ALLOWED', 'DENIED')),
  missing_or_gate text not null,
  reasons jsonb not null default '[]'::jsonb,
  legacy_conflict boolean not null default false,
  primary key (device_cn, route)
);

-- ---------------------------------------------------------------------------
-- 2. Read-only subsystem snapshots
-- ---------------------------------------------------------------------------
create table if not exists public.web3_artifacts (
  name text primary key,
  bytes bigint not null check (bytes >= 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  kind text not null,
  note text
);

create table if not exists public.adagio_partners (
  seat_id integer primary key,
  bidder_key text not null unique,
  partner text not null,
  shared boolean not null default false,
  ads_txt_status text not null check (ads_txt_status in (
    'active_ads_txt_line',
    'pending_bidder_whitelisting',
    'not_listed_in_ads_txt'
  )),
  ads_txt_domains text[] not null default '{}'::text[],
  ads_txt_lines jsonb not null default '[]'::jsonb
);

create table if not exists public.org_projects (
  project_id text primary key,
  project_number text not null unique,
  name text,
  lifecycle_state text,
  parent_id text not null,
  parent_type text not null default 'organization',
  created_at timestamptz
);

-- Organization policies only (no IAM member emails, no service-account keys).
create table if not exists public.org_policies (
  constraint_name text primary key,
  mode text not null,
  state text not null,
  enforced boolean,
  rules jsonb,
  update_time timestamptz,
  raw jsonb not null default '{}'::jsonb
);

create table if not exists public.platform_snapshots (
  id text primary key,
  schema text not null,
  checked_at timestamptz not null,
  payload jsonb not null,
  no_secrets boolean not null default true check (no_secrets)
);

-- ---------------------------------------------------------------------------
-- 3. Views
-- ---------------------------------------------------------------------------
create or replace view public.real_evidence_events
with (security_invoker = true) as
select
  id, ts, source, type, actor, role, action, decision, summary,
  evidence, trust_anchor, evidence_class, predates_policy_bundle_v2
from public.evidence_events
where synthetic = false;

create or replace view public.synthetic_scale_events
with (security_invoker = true) as
select
  id, ts, source, type, actor, role, action, decision, summary,
  evidence, trust_anchor, evidence_class, predates_policy_bundle_v2
from public.evidence_events
where synthetic = true;

create or replace view public.platform_counts
with (security_invoker = true) as
select
  (select count(*)::integer from public.evidence_events) as evidence_events_total,
  (select count(*)::integer from public.evidence_events where synthetic = false) as real_events,
  (select count(*)::integer from public.evidence_events where synthetic = true) as synthetic_events,
  (select count(*)::integer from public.evidence_events where synthetic = false and decision = 'verified') as real_verified,
  (select count(*)::integer from public.evidence_events where synthetic = false and decision = 'denied') as real_denied,
  (select count(*)::integer from public.evidence_events where synthetic = false and decision = 'warning') as real_warning,
  (select count(*)::integer from public.evidence_events where synthetic = true and decision = 'verified') as synthetic_verified,
  (select count(*)::integer from public.evidence_events where synthetic = true and decision = 'denied') as synthetic_denied,
  (select count(*)::integer from public.evidence_events where synthetic = false and trust_anchor = true) as real_trust_anchors,
  (select count(*)::integer from public.evidence_events where synthetic = true and trust_anchor = true) as synthetic_trust_anchors,
  (select count(*)::integer from public.evidence_events where synthetic = false and type = 'mtls_handshake') as real_mtls_logs,
  (select count(*)::integer from public.evidence_events where synthetic = false and predates_policy_bundle_v2 = true) as legacy_mtls_predating_policy_v2,
  (select count(*)::integer from public.devices) as devices_total,
  (select count(*)::integer from public.access_matrix) as routes_total,
  (select count(*)::integer from public.access_simulations) as access_simulations_total,
  (select count(*)::integer from public.access_simulations where verdict = 'ALLOWED') as access_allowed,
  (select count(*)::integer from public.access_simulations where verdict = 'DENIED') as access_denied,
  (select count(*)::integer from public.policy_ledger) as policy_ledger_entries,
  (select coalesce(max(policy_sequence), 0)::integer from public.policy_ledger) as policy_sequence,
  (select count(*)::integer from public.web3_artifacts) as web3_artifacts_total,
  (select count(*)::integer from public.adagio_partners) as adagio_partners_total,
  (select count(*)::integer from public.adagio_partners where ads_txt_status = 'active_ads_txt_line') as adagio_partners_active_ads_txt,
  (select count(*)::integer from public.adagio_partners where ads_txt_status = 'pending_bidder_whitelisting') as adagio_partners_pending_whitelisting,
  (select count(*)::integer from public.adagio_partners where ads_txt_status = 'not_listed_in_ads_txt') as adagio_partners_not_listed,
  (select count(*)::integer from public.org_projects) as org_projects_total,
  (select count(*)::integer from public.org_policies) as org_policies_total,
  (select count(*)::integer from public.org_policies where state = 'enforced') as org_policies_enforced,
  (select count(*)::integer from public.org_policies where state = 'reset_to_default') as org_policies_reset_to_default,
  (select count(*)::integer from public.platform_snapshots) as platform_snapshots_total;

-- ---------------------------------------------------------------------------
-- 4. Row Level Security — public read-only, service_role writes only
-- ---------------------------------------------------------------------------
alter table public.evidence_events enable row level security;
alter table public.policy_ledger enable row level security;
alter table public.devices enable row level security;
alter table public.access_matrix enable row level security;
alter table public.access_simulations enable row level security;
alter table public.web3_artifacts enable row level security;
alter table public.adagio_partners enable row level security;
alter table public.org_projects enable row level security;
alter table public.org_policies enable row level security;
alter table public.platform_snapshots enable row level security;

-- Every public table gets exactly one SELECT policy for anon + authenticated.
-- No INSERT / UPDATE / DELETE / ALL policy exists for those roles.
drop policy if exists "public read evidence_events" on public.evidence_events;
create policy "public read evidence_events" on public.evidence_events
  for select to anon, authenticated using (true);

drop policy if exists "public read policy_ledger" on public.policy_ledger;
create policy "public read policy_ledger" on public.policy_ledger
  for select to anon, authenticated using (true);

drop policy if exists "public read devices" on public.devices;
create policy "public read devices" on public.devices
  for select to anon, authenticated using (true);

drop policy if exists "public read access_matrix" on public.access_matrix;
create policy "public read access_matrix" on public.access_matrix
  for select to anon, authenticated using (true);

drop policy if exists "public read access_simulations" on public.access_simulations;
create policy "public read access_simulations" on public.access_simulations
  for select to anon, authenticated using (true);

drop policy if exists "public read web3_artifacts" on public.web3_artifacts;
create policy "public read web3_artifacts" on public.web3_artifacts
  for select to anon, authenticated using (true);

drop policy if exists "public read adagio_partners" on public.adagio_partners;
create policy "public read adagio_partners" on public.adagio_partners
  for select to anon, authenticated using (true);

drop policy if exists "public read org_projects" on public.org_projects;
create policy "public read org_projects" on public.org_projects
  for select to anon, authenticated using (true);

drop policy if exists "public read org_policies" on public.org_policies;
create policy "public read org_policies" on public.org_policies
  for select to anon, authenticated using (true);

drop policy if exists "public read platform_snapshots" on public.platform_snapshots;
create policy "public read platform_snapshots" on public.platform_snapshots
  for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- 5. Privileges
-- ---------------------------------------------------------------------------
revoke all on table
  public.evidence_events,
  public.policy_ledger,
  public.devices,
  public.access_matrix,
  public.access_simulations,
  public.web3_artifacts,
  public.adagio_partners,
  public.org_projects,
  public.org_policies,
  public.platform_snapshots
from public, anon, authenticated;

grant select on table
  public.evidence_events,
  public.policy_ledger,
  public.devices,
  public.access_matrix,
  public.access_simulations,
  public.web3_artifacts,
  public.adagio_partners,
  public.org_projects,
  public.org_policies,
  public.platform_snapshots
to anon, authenticated;

revoke all on table
  public.real_evidence_events,
  public.synthetic_scale_events,
  public.platform_counts
from public, anon, authenticated;

grant select on table
  public.real_evidence_events,
  public.synthetic_scale_events,
  public.platform_counts
to anon, authenticated;

grant select, insert, update, delete on table
  public.evidence_events,
  public.policy_ledger,
  public.devices,
  public.access_matrix,
  public.access_simulations,
  public.web3_artifacts,
  public.adagio_partners,
  public.org_projects,
  public.org_policies,
  public.platform_snapshots,
  public.real_evidence_events,
  public.synthetic_scale_events,
  public.platform_counts
to service_role;

-- ---------------------------------------------------------------------------
-- 6. Documentation comments
-- ---------------------------------------------------------------------------
comment on table public.evidence_events is
  'Pakeeza evidence pack: 36 real recorded/cryptographically checked evidence events; 0 synthetic load-test events (real-only pack).';
comment on table public.policy_ledger is
  'SHA-256 hash-chained policy-ledger entries (policy bundle anchors).';
comment on table public.access_simulations is
  'Deterministic scope simulation for every device x route pair (not a live TLS handshake).';
comment on table public.web3_artifacts is
  'Ethereum Sepolia testnet Web3/ZK artifact manifest (chainId 11155111). Mainnet is NOT deployed and NOT claimed.';
comment on table public.adagio_partners is
  'Adagio org 1959 connected bidding partners + ads.txt lines from the Darogha UI export. No ad tag is installed in the PWA and no revenue is claimed.';
comment on table public.org_projects is
  'Google Cloud organization info-org (125155450397) projects (read-only snapshot).';
comment on table public.org_policies is
  'Google Cloud organization info-org Org Policy v2 state (read-only; no IAM member emails).';
comment on table public.platform_snapshots is
  'Combined read-only snapshot payloads (evidence chain, Web3/ZK, Adagio, info-org summary, platform analysis). No secrets.';
comment on view public.real_evidence_events is
  'Real evidence events only (synthetic = false).';
comment on view public.synthetic_scale_events is
  'Legacy synthetic load-test view: currently 0 rows because the evidence pack is real-only.';
comment on view public.platform_counts is
  'Single-row aggregate counts for public dashboards and sync verification.';
