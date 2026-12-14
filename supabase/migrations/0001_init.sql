-- =====================================================================
-- AI Workflow Node Platform - initial schema
-- M0 / M1 foundation (auth profiles, workflows, runs, node executions,
-- and forward-looking tables for custom nodes / apps / agent / billing)
-- =====================================================================

create extension if not exists "pgcrypto";

-- ============ 用户资料 ============
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text,
  email text,
  avatar_url text,
  role text not null default 'user' check (role in ('user','developer','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ 节点定义（内置 + 自定义） ============
create table if not exists public.node_packages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  name text not null,
  version text not null,
  description text,
  manifest jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','pending_review','published','disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, name, version)
);

create table if not exists public.node_definitions (
  id text primary key,
  package_id uuid references public.node_packages(id) on delete cascade,
  kind text not null check (kind in ('builtin','custom_http','custom_script','subgraph')),
  category text not null,
  title text not null,
  description text,
  icon text,
  input_schema jsonb not null default '{}'::jsonb,
  output_schema jsonb not null default '{}'::jsonb,
  ui_schema jsonb not null default '{}'::jsonb,
  runtime jsonb not null default '{}'::jsonb,
  version text not null default '1.0.0',
  is_latest boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============ 工作流 ============
create table if not exists public.workflows (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default '未命名工作流',
  description text,
  graph jsonb not null default '{"nodes":[],"edges":[]}'::jsonb,
  thumbnail_url text,
  visibility text not null default 'private' check (visibility in ('private','unlisted','public')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists workflows_owner_updated_idx on public.workflows(owner_id, updated_at desc);

create table if not exists public.workflow_versions (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.workflows(id) on delete cascade,
  version int not null,
  graph jsonb not null,
  app_config jsonb,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique(workflow_id, version)
);

-- ============ 应用层 ============
create table if not exists public.apps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  workflow_id uuid not null references public.workflows(id) on delete cascade,
  version_id uuid references public.workflow_versions(id) on delete set null,
  slug text unique not null,
  title text not null,
  description text,
  cover_url text,
  category text,
  tags text[] not null default '{}',
  input_schema jsonb not null default '{}'::jsonb,
  output_mapping jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','published','unlisted','archived')),
  run_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists apps_status_created_idx on public.apps(status, created_at desc);

-- ============ 运行记录 ============
create table if not exists public.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.workflows(id) on delete cascade,
  version_id uuid references public.workflow_versions(id),
  app_id uuid references public.apps(id),
  initiated_by uuid references public.profiles(id) on delete set null,
  trigger text not null default 'editor' check (trigger in ('editor','app','api','agent')),
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','canceled')),
  inputs jsonb not null default '{}'::jsonb,
  outputs jsonb,
  error jsonb,
  total_cost numeric(12,6) not null default 0,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists workflow_runs_workflow_created_idx on public.workflow_runs(workflow_id, created_at desc);
create index if not exists workflow_runs_initiated_idx on public.workflow_runs(initiated_by, created_at desc);

create table if not exists public.node_executions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.workflow_runs(id) on delete cascade,
  node_id text not null,
  node_definition_id text,
  status text not null default 'pending' check (status in ('pending','running','succeeded','failed','skipped','canceled')),
  inputs jsonb,
  outputs jsonb,
  error jsonb,
  attempt int not null default 1,
  cost numeric(12,6) not null default 0,
  duration_ms int,
  started_at timestamptz,
  finished_at timestamptz
);
create index if not exists node_executions_run_idx on public.node_executions(run_id);

-- ============ 资产 ============
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  run_id uuid references public.workflow_runs(id) on delete set null,
  type text not null check (type in ('image','video','audio','text','json','file')),
  mime_type text,
  storage_path text not null,
  url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.app_runs (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  workflow_run_id uuid references public.workflow_runs(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  inputs jsonb not null default '{}'::jsonb,
  outputs jsonb,
  status text not null default 'queued',
  created_at timestamptz not null default now()
);

-- ============ 凭据 / 配额 ============
create table if not exists public.api_credentials (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null,
  label text,
  encrypted_key text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  delta numeric(12,6) not null,
  reason text not null,
  run_id uuid references public.workflow_runs(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ============ Agent 会话 ============
create table if not exists public.agent_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  workflow_id uuid references public.workflows(id) on delete cascade,
  title text,
  messages jsonb not null default '[]'::jsonb,
  last_plan jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ updated_at 触发器 ============
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['profiles','node_packages','workflows','apps','agent_sessions'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;

-- ============ 新用户自动建档 ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, display_name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(coalesce(new.email, new.id::text), '@', 1) || '_' || substr(new.id::text, 1, 6)),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(coalesce(new.email, new.id::text), '@', 1)),
    new.email,
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ============ RLS ============
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','node_packages','node_definitions','workflows','workflow_versions',
    'workflow_runs','node_executions','assets','apps','app_runs','api_credentials',
    'credit_ledger','agent_sessions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- profiles: anyone authenticated can read basic profiles; owner can update own
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);
create policy "profiles_update_self" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "profiles_insert_self" on public.profiles
  for insert to authenticated with check (auth.uid() = id);

-- workflows: owner full access
create policy "workflows_owner_all" on public.workflows
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "workflows_public_select" on public.workflows
  for select to authenticated using (visibility = 'public');

-- workflow_versions: through workflow ownership / public workflow
create policy "workflow_versions_owner_all" on public.workflow_versions
  for all to authenticated
  using (exists (select 1 from public.workflows w where w.id = workflow_id and w.owner_id = auth.uid()))
  with check (exists (select 1 from public.workflows w where w.id = workflow_id and w.owner_id = auth.uid()));
create policy "workflow_versions_public_select" on public.workflow_versions
  for select to authenticated
  using (exists (select 1 from public.workflows w where w.id = workflow_id and w.visibility = 'public'));

-- runs / node executions / assets: owner read
create policy "workflow_runs_owner_select" on public.workflow_runs
  for select to authenticated using (initiated_by = auth.uid());
create policy "node_executions_owner_select" on public.node_executions
  for select to authenticated
  using (exists (select 1 from public.workflow_runs r where r.id = run_id and r.initiated_by = auth.uid()));
create policy "assets_owner_select" on public.assets
  for select to authenticated using (owner_id = auth.uid());

-- node packages / definitions: published readable by all, owner manages
create policy "node_packages_select_published" on public.node_packages
  for select to authenticated using (status = 'published' or owner_id = auth.uid());
create policy "node_packages_owner_all" on public.node_packages
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "node_definitions_select_published" on public.node_definitions
  for select to authenticated
  using (
    package_id is null
    or exists (select 1 from public.node_packages p where p.id = package_id and (p.status = 'published' or p.owner_id = auth.uid()))
  );
create policy "node_definitions_owner_all" on public.node_definitions
  for all to authenticated
  using (exists (select 1 from public.node_packages p where p.id = package_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.node_packages p where p.id = package_id and p.owner_id = auth.uid()));

-- apps: published public; owner all
create policy "apps_select_published" on public.apps
  for select to authenticated using (status in ('published','unlisted') or owner_id = auth.uid());
create policy "apps_owner_all" on public.apps
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- app_runs: user reads own app runs
create policy "app_runs_owner_select" on public.app_runs
  for select to authenticated using (user_id = auth.uid());

-- credentials / credits / agent sessions: strictly owner
create policy "api_credentials_owner_all" on public.api_credentials
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "credit_ledger_owner_select" on public.credit_ledger
  for select to authenticated using (user_id = auth.uid());
create policy "agent_sessions_owner_all" on public.agent_sessions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
