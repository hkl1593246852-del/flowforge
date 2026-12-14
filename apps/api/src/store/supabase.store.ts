import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AgentSession,
  AppRecord,
  AppRun,
  NodeDefinition,
  NodePackage,
  NodeExecution,
  Profile,
  Workflow,
  WorkflowRun,
  WorkflowVersion,
} from '@wf/shared';
import type {
  CreateAgentSessionInput,
  CreateAppInput,
  CreateAppRunInput,
  CreateNodeExecutionInput,
  CreateNodePackageInput,
  CreateRunInput,
  CreateWorkflowInput,
  CreateWorkflowVersionInput,
  EnsureProfileInput,
  ListAppsFilter,
  Store,
  UpdateAgentSessionPatch,
  UpdateAppPatch,
  UpdateAppRunPatch,
  UpdateNodeExecutionPatch,
  UpdateRunPatch,
  UpdateWorkflowPatch,
} from './store.types';

function mapProfile(row: any): Profile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    avatarUrl: row.avatar_url,
    role: row.role ?? 'user',
    createdAt: row.created_at,
  };
}

function mapWorkflow(row: any): Workflow {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description,
    graph: row.graph,
    visibility: row.visibility,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRun(row: any): WorkflowRun {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    ...(row.app_id ? { appId: row.app_id } : {}),
    initiatedBy: row.initiated_by,
    trigger: row.trigger,
    status: row.status,
    inputs: row.inputs ?? {},
    outputs: row.outputs ?? undefined,
    error: row.error ?? undefined,
    startedAt: row.started_at ?? undefined,
    finishedAt: row.finished_at ?? undefined,
    createdAt: row.created_at,
  };
}

function mapWorkflowVersion(row: any): WorkflowVersion {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    version: row.version,
    graph: row.graph,
    appConfig: row.app_config ?? null,
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
  };
}

function mapNodePackage(row: any): NodePackage {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    version: row.version,
    description: row.description ?? null,
    status: row.status,
    manifest: row.manifest ?? {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNodeDefinition(row: any): NodeDefinition {
  const inputSchema = row.input_schema ?? {};
  const outputSchema = row.output_schema ?? {};
  return {
    id: row.id,
    kind: row.kind,
    category: row.category,
    title: row.title,
    description: row.description ?? undefined,
    icon: row.icon ?? undefined,
    version: row.version ?? '1.0.0',
    inputs: inputSchema.inputs ?? [],
    outputs: outputSchema.outputs ?? [],
    params: inputSchema.params ?? [],
    runtime: row.runtime && row.runtime.type === 'http' ? row.runtime : undefined,
    packageId: row.package_id ?? null,
  };
}

function mapApp(row: any): AppRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workflowId: row.workflow_id,
    versionId: row.version_id ?? null,
    slug: row.slug,
    title: row.title,
    description: row.description ?? null,
    coverUrl: row.cover_url ?? null,
    category: row.category ?? null,
    tags: row.tags ?? [],
    inputSchema: row.input_schema ?? { fields: [] },
    outputMapping: row.output_mapping ?? {},
    status: row.status,
    runCount: row.run_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAppRun(row: any): AppRun {
  return {
    id: row.id,
    appId: row.app_id,
    workflowRunId: row.workflow_run_id ?? null,
    userId: row.user_id ?? null,
    inputs: row.inputs ?? {},
    outputs: row.outputs ?? null,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapAgentSession(row: any): AgentSession {
  return {
    id: row.id,
    userId: row.user_id,
    workflowId: row.workflow_id ?? null,
    title: row.title ?? null,
    messages: row.messages ?? [],
    lastPlan: row.last_plan ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNodeExecution(row: any): NodeExecution {
  return {
    id: row.id,
    runId: row.run_id,
    nodeId: row.node_id,
    nodeDefinitionId: row.node_definition_id,
    status: row.status,
    inputs: row.inputs ?? undefined,
    outputs: row.outputs ?? undefined,
    error: row.error ?? undefined,
    attempt: row.attempt ?? 1,
    durationMs: row.duration_ms ?? undefined,
    startedAt: row.started_at ?? undefined,
    finishedAt: row.finished_at ?? undefined,
  };
}

function unwrap<T>(res: { data: T | null; error: any }, context: string): T {
  if (res.error) {
    throw new Error(`${context} failed: ${res.error.message}`);
  }
  return res.data as T;
}

export class SupabaseStore implements Store {
  private client: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    if (!url || !serviceRoleKey) {
      throw new Error('STORE=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
    }
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async ensureProfile(input: EnsureProfileInput): Promise<Profile> {
    const existing = await this.client.from('profiles').select('*').eq('id', input.id).maybeSingle();
    if (existing.data) return mapProfile(existing.data);
    if (existing.error) throw new Error(`ensureProfile select failed: ${existing.error.message}`);

    const email = input.email ?? null;
    const base = (email?.split('@')[0] ?? `user_${input.id.slice(0, 6)}`).slice(0, 24);
    const username = input.username ?? `${base}_${input.id.slice(0, 6)}`;
    const inserted = await this.client
      .from('profiles')
      .upsert(
        {
          id: input.id,
          email,
          username,
          display_name: input.displayName ?? base,
          avatar_url: input.avatarUrl ?? null,
        },
        { onConflict: 'id' },
      )
      .select('*')
      .single();
    return mapProfile(unwrap(inserted, 'ensureProfile upsert'));
  }

  async getProfile(id: string): Promise<Profile | null> {
    const res = await this.client.from('profiles').select('*').eq('id', id).maybeSingle();
    if (res.error) throw new Error(`getProfile failed: ${res.error.message}`);
    return res.data ? mapProfile(res.data) : null;
  }

  async updateProfile(
    id: string,
    patch: { displayName?: string; username?: string; avatarUrl?: string },
  ): Promise<Profile> {
    await this.ensureProfile({ id });
    const dbPatch: Record<string, unknown> = {};
    if (patch.displayName !== undefined) dbPatch.display_name = patch.displayName;
    if (patch.username !== undefined) dbPatch.username = patch.username;
    if (patch.avatarUrl !== undefined) dbPatch.avatar_url = patch.avatarUrl;
    const res = await this.client
      .from('profiles')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .single();
    return mapProfile(unwrap(res, 'updateProfile'));
  }

  async listWorkflows(ownerId: string): Promise<Workflow[]> {
    const res = await this.client
      .from('workflows')
      .select('*')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: false });
    return unwrap<any[]>(res, 'listWorkflows').map(mapWorkflow);
  }

  async createWorkflow(input: CreateWorkflowInput): Promise<Workflow> {
    const res = await this.client
      .from('workflows')
      .insert({
        owner_id: input.ownerId,
        title: input.title,
        description: input.description ?? null,
        graph: input.graph,
      })
      .select('*')
      .single();
    return mapWorkflow(unwrap(res, 'createWorkflow'));
  }

  async getWorkflow(id: string): Promise<Workflow | null> {
    const res = await this.client.from('workflows').select('*').eq('id', id).maybeSingle();
    if (res.error) throw new Error(`getWorkflow failed: ${res.error.message}`);
    return res.data ? mapWorkflow(res.data) : null;
  }

  async updateWorkflow(id: string, patch: UpdateWorkflowPatch): Promise<Workflow | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.graph !== undefined) dbPatch.graph = patch.graph;
    if (patch.visibility !== undefined) dbPatch.visibility = patch.visibility;
    const res = await this.client
      .from('workflows')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (res.error) throw new Error(`updateWorkflow failed: ${res.error.message}`);
    return res.data ? mapWorkflow(res.data) : null;
  }

  async deleteWorkflow(id: string): Promise<boolean> {
    const res = await this.client.from('workflows').delete().eq('id', id).select('id');
    if (res.error) throw new Error(`deleteWorkflow failed: ${res.error.message}`);
    return (res.data?.length ?? 0) > 0;
  }

  async createWorkflowVersion(input: CreateWorkflowVersionInput): Promise<WorkflowVersion> {
    const latest = await this.client
      .from('workflow_versions')
      .select('version')
      .eq('workflow_id', input.workflowId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest.error) throw new Error(`createWorkflowVersion latest failed: ${latest.error.message}`);
    const nextVersion = (latest.data?.version ?? 0) + 1;
    const res = await this.client
      .from('workflow_versions')
      .insert({
        workflow_id: input.workflowId,
        version: nextVersion,
        graph: input.graph,
        app_config: input.appConfig ?? null,
        created_by: input.createdBy ?? null,
      })
      .select('*')
      .single();
    return mapWorkflowVersion(unwrap(res, 'createWorkflowVersion'));
  }

  async getWorkflowVersion(id: string): Promise<WorkflowVersion | null> {
    const res = await this.client
      .from('workflow_versions')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (res.error) throw new Error(`getWorkflowVersion failed: ${res.error.message}`);
    return res.data ? mapWorkflowVersion(res.data) : null;
  }

  async createRun(input: CreateRunInput): Promise<WorkflowRun> {
    const res = await this.client
      .from('workflow_runs')
      .insert({
        workflow_id: input.workflowId,
        app_id: input.appId ?? null,
        initiated_by: input.initiatedBy,
        trigger: input.trigger,
        status: 'queued',
        inputs: input.inputs,
      })
      .select('*')
      .single();
    return mapRun(unwrap(res, 'createRun'));
  }

  async getRun(id: string): Promise<WorkflowRun | null> {
    const res = await this.client.from('workflow_runs').select('*').eq('id', id).maybeSingle();
    if (res.error) throw new Error(`getRun failed: ${res.error.message}`);
    return res.data ? mapRun(res.data) : null;
  }

  async updateRun(id: string, patch: UpdateRunPatch): Promise<WorkflowRun | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.outputs !== undefined) dbPatch.outputs = patch.outputs;
    if (patch.error !== undefined) dbPatch.error = patch.error;
    if (patch.startedAt !== undefined) dbPatch.started_at = patch.startedAt;
    if (patch.finishedAt !== undefined) dbPatch.finished_at = patch.finishedAt;
    const res = await this.client
      .from('workflow_runs')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (res.error) throw new Error(`updateRun failed: ${res.error.message}`);
    return res.data ? mapRun(res.data) : null;
  }

  async listRuns(workflowId: string, limit = 20): Promise<WorkflowRun[]> {
    const res = await this.client
      .from('workflow_runs')
      .select('*')
      .eq('workflow_id', workflowId)
      .order('created_at', { ascending: false })
      .limit(limit);
    return unwrap<any[]>(res, 'listRuns').map(mapRun);
  }

  async createNodeExecution(input: CreateNodeExecutionInput): Promise<NodeExecution> {
    const res = await this.client
      .from('node_executions')
      .insert({
        run_id: input.runId,
        node_id: input.nodeId,
        node_definition_id: input.nodeDefinitionId,
        status: input.status ?? 'pending',
      })
      .select('*')
      .single();
    return mapNodeExecution(unwrap(res, 'createNodeExecution'));
  }

  async updateNodeExecution(
    id: string,
    patch: UpdateNodeExecutionPatch,
  ): Promise<NodeExecution | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.inputs !== undefined) dbPatch.inputs = patch.inputs;
    if (patch.outputs !== undefined) dbPatch.outputs = patch.outputs;
    if (patch.error !== undefined) dbPatch.error = patch.error;
    if (patch.attempt !== undefined) dbPatch.attempt = patch.attempt;
    if (patch.durationMs !== undefined) dbPatch.duration_ms = patch.durationMs;
    if (patch.startedAt !== undefined) dbPatch.started_at = patch.startedAt;
    if (patch.finishedAt !== undefined) dbPatch.finished_at = patch.finishedAt;
    const res = await this.client
      .from('node_executions')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (res.error) throw new Error(`updateNodeExecution failed: ${res.error.message}`);
    return res.data ? mapNodeExecution(res.data) : null;
  }

  async listNodeExecutions(runId: string): Promise<NodeExecution[]> {
    const res = await this.client.from('node_executions').select('*').eq('run_id', runId);
    return unwrap<any[]>(res, 'listNodeExecutions').map(mapNodeExecution);
  }

  // ============ Custom node packages ============

  async createNodePackage(input: CreateNodePackageInput): Promise<NodePackage> {
    const res = await this.client
      .from('node_packages')
      .insert({
        owner_id: input.ownerId,
        name: input.name,
        version: input.version,
        description: input.description ?? null,
        status: input.status ?? 'draft',
        manifest: input.manifest ?? {},
      })
      .select('*')
      .single();
    return mapNodePackage(unwrap(res, 'createNodePackage'));
  }

  async listNodePackages(ownerId: string): Promise<NodePackage[]> {
    const res = await this.client
      .from('node_packages')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false });
    return unwrap<any[]>(res, 'listNodePackages').map(mapNodePackage);
  }

  async getNodePackage(id: string): Promise<NodePackage | null> {
    const res = await this.client.from('node_packages').select('*').eq('id', id).maybeSingle();
    if (res.error) throw new Error(`getNodePackage failed: ${res.error.message}`);
    return res.data ? mapNodePackage(res.data) : null;
  }

  async updateNodePackageStatus(id: string, status: NodePackage['status']): Promise<NodePackage | null> {
    const res = await this.client
      .from('node_packages')
      .update({ status })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (res.error) throw new Error(`updateNodePackageStatus failed: ${res.error.message}`);
    return res.data ? mapNodePackage(res.data) : null;
  }

  async deleteNodePackage(id: string): Promise<boolean> {
    const res = await this.client.from('node_packages').delete().eq('id', id).select('id');
    if (res.error) throw new Error(`deleteNodePackage failed: ${res.error.message}`);
    return (res.data?.length ?? 0) > 0;
  }

  async createNodeDefinitions(packageId: string, definitions: NodeDefinition[]): Promise<NodeDefinition[]> {
    const rows = definitions.map((def) => ({
      id: def.id,
      package_id: packageId,
      kind: def.kind,
      category: def.category,
      title: def.title,
      description: def.description ?? null,
      icon: def.icon ?? null,
      input_schema: { inputs: def.inputs, params: def.params },
      output_schema: { outputs: def.outputs },
      ui_schema: {},
      runtime: def.runtime ?? {},
      version: def.version,
    }));
    const res = await this.client.from('node_definitions').insert(rows).select('*');
    return unwrap<any[]>(res, 'createNodeDefinitions').map(mapNodeDefinition);
  }

  async listNodeDefinitionsByPackage(packageId: string): Promise<NodeDefinition[]> {
    const res = await this.client.from('node_definitions').select('*').eq('package_id', packageId);
    return unwrap<any[]>(res, 'listNodeDefinitionsByPackage').map(mapNodeDefinition);
  }

  async listPublishedCustomNodeDefinitions(): Promise<NodeDefinition[]> {
    const packages = await this.client.from('node_packages').select('id').eq('status', 'published');
    const ids = unwrap<any[]>(packages, 'listPublishedCustomNodeDefinitions packages').map((p) => p.id);
    if (ids.length === 0) return [];
    const res = await this.client.from('node_definitions').select('*').in('package_id', ids);
    return unwrap<any[]>(res, 'listPublishedCustomNodeDefinitions').map(mapNodeDefinition);
  }

  // ============ Apps ============

  async createApp(input: CreateAppInput): Promise<AppRecord> {
    const res = await this.client
      .from('apps')
      .insert({
        owner_id: input.ownerId,
        workflow_id: input.workflowId,
        version_id: input.versionId,
        slug: input.slug,
        title: input.title,
        description: input.description ?? null,
        cover_url: input.coverUrl ?? null,
        category: input.category ?? null,
        tags: input.tags ?? [],
        input_schema: input.inputSchema,
        output_mapping: input.outputMapping,
        status: input.status ?? 'draft',
      })
      .select('*')
      .single();
    return mapApp(unwrap(res, 'createApp'));
  }

  async getAppById(id: string): Promise<AppRecord | null> {
    const res = await this.client.from('apps').select('*').eq('id', id).maybeSingle();
    if (res.error) throw new Error(`getAppById failed: ${res.error.message}`);
    return res.data ? mapApp(res.data) : null;
  }

  async getAppBySlug(slug: string): Promise<AppRecord | null> {
    const res = await this.client.from('apps').select('*').eq('slug', slug).maybeSingle();
    if (res.error) throw new Error(`getAppBySlug failed: ${res.error.message}`);
    return res.data ? mapApp(res.data) : null;
  }

  async listApps(filter: ListAppsFilter): Promise<AppRecord[]> {
    let q = this.client.from('apps').select('*').order('created_at', { ascending: false });
    if (filter.status) q = q.eq('status', filter.status);
    if (filter.ownerId) q = q.eq('owner_id', filter.ownerId);
    if (filter.category) q = q.eq('category', filter.category);
    if (filter.query) q = q.ilike('title', `%${filter.query}%`);
    const res = await q;
    return unwrap<any[]>(res, 'listApps').map(mapApp);
  }

  async updateApp(id: string, patch: UpdateAppPatch): Promise<AppRecord | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.coverUrl !== undefined) dbPatch.cover_url = patch.coverUrl;
    if (patch.category !== undefined) dbPatch.category = patch.category;
    if (patch.tags !== undefined) dbPatch.tags = patch.tags;
    if (patch.inputSchema !== undefined) dbPatch.input_schema = patch.inputSchema;
    if (patch.outputMapping !== undefined) dbPatch.output_mapping = patch.outputMapping;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    const res = await this.client.from('apps').update(dbPatch).eq('id', id).select('*').maybeSingle();
    if (res.error) throw new Error(`updateApp failed: ${res.error.message}`);
    return res.data ? mapApp(res.data) : null;
  }

  async incrementAppRunCount(id: string): Promise<void> {
    const current = await this.getAppById(id);
    if (!current) return;
    const res = await this.client
      .from('apps')
      .update({ run_count: current.runCount + 1 })
      .eq('id', id);
    if (res.error) throw new Error(`incrementAppRunCount failed: ${res.error.message}`);
  }

  async createAppRun(input: CreateAppRunInput): Promise<AppRun> {
    const res = await this.client
      .from('app_runs')
      .insert({
        app_id: input.appId,
        workflow_run_id: input.workflowRunId,
        user_id: input.userId,
        inputs: input.inputs,
        status: 'queued',
      })
      .select('*')
      .single();
    return mapAppRun(unwrap(res, 'createAppRun'));
  }

  async updateAppRun(id: string, patch: UpdateAppRunPatch): Promise<AppRun | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.outputs !== undefined) dbPatch.outputs = patch.outputs;
    const res = await this.client.from('app_runs').update(dbPatch).eq('id', id).select('*').maybeSingle();
    if (res.error) throw new Error(`updateAppRun failed: ${res.error.message}`);
    return res.data ? mapAppRun(res.data) : null;
  }

  async listAppRuns(filter: { appId?: string; userId?: string; limit?: number }): Promise<AppRun[]> {
    let q = this.client
      .from('app_runs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(filter.limit ?? 20);
    if (filter.appId) q = q.eq('app_id', filter.appId);
    if (filter.userId) q = q.eq('user_id', filter.userId);
    const res = await q;
    return unwrap<any[]>(res, 'listAppRuns').map(mapAppRun);
  }

  // ============ Agent sessions ============

  async createAgentSession(input: CreateAgentSessionInput): Promise<AgentSession> {
    const res = await this.client
      .from('agent_sessions')
      .insert({
        user_id: input.userId,
        workflow_id: input.workflowId ?? null,
        title: input.title ?? null,
        messages: [],
      })
      .select('*')
      .single();
    return mapAgentSession(unwrap(res, 'createAgentSession'));
  }

  async getAgentSession(id: string): Promise<AgentSession | null> {
    const res = await this.client.from('agent_sessions').select('*').eq('id', id).maybeSingle();
    if (res.error) throw new Error(`getAgentSession failed: ${res.error.message}`);
    return res.data ? mapAgentSession(res.data) : null;
  }

  async updateAgentSession(id: string, patch: UpdateAgentSessionPatch): Promise<AgentSession | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.messages !== undefined) dbPatch.messages = patch.messages;
    if (patch.lastPlan !== undefined) dbPatch.last_plan = patch.lastPlan;
    if (patch.title !== undefined) dbPatch.title = patch.title;
    const res = await this.client
      .from('agent_sessions')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (res.error) throw new Error(`updateAgentSession failed: ${res.error.message}`);
    return res.data ? mapAgentSession(res.data) : null;
  }
}
