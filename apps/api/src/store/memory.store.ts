import { randomUUID } from 'node:crypto';
import type {
  AgentSession,
  AppRecord,
  AppRun,
  NodeDefinition,
  NodeExecution,
  NodePackage,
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

function now(): string {
  return new Date().toISOString();
}

export class MemoryStore implements Store {
  private profiles = new Map<string, Profile>();
  private workflows = new Map<string, Workflow>();
  private workflowVersions = new Map<string, WorkflowVersion>();
  private runs = new Map<string, WorkflowRun>();
  private nodeExecutions = new Map<string, NodeExecution>();
  private nodePackages = new Map<string, NodePackage>();
  private nodeDefinitions = new Map<string, NodeDefinition>();
  private apps = new Map<string, AppRecord>();
  private appRuns = new Map<string, AppRun>();
  private agentSessions = new Map<string, AgentSession>();

  async ensureProfile(input: EnsureProfileInput): Promise<Profile> {
    const existing = this.profiles.get(input.id);
    if (existing) return { ...existing };
    const email = input.email ?? null;
    const base = (email?.split('@')[0] ?? `user_${input.id.slice(0, 6)}`).slice(0, 30);
    const profile: Profile = {
      id: input.id,
      email,
      username: input.username ?? base,
      displayName: input.displayName ?? base,
      avatarUrl: input.avatarUrl ?? null,
      role: 'user',
      createdAt: now(),
    };
    this.profiles.set(profile.id, profile);
    return { ...profile };
  }

  async getProfile(id: string): Promise<Profile | null> {
    const p = this.profiles.get(id);
    return p ? { ...p } : null;
  }

  async updateProfile(
    id: string,
    patch: { displayName?: string; username?: string; avatarUrl?: string },
  ): Promise<Profile> {
    const p = await this.ensureProfile({ id });
    const updated: Profile = {
      ...p,
      ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
      ...(patch.username !== undefined ? { username: patch.username } : {}),
      ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}),
    };
    this.profiles.set(id, updated);
    return { ...updated };
  }

  async listWorkflows(ownerId: string): Promise<Workflow[]> {
    return [...this.workflows.values()]
      .filter((w) => w.ownerId === ownerId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((w) => structuredClone(w));
  }

  async createWorkflow(input: CreateWorkflowInput): Promise<Workflow> {
    const ts = now();
    const workflow: Workflow = {
      id: randomUUID(),
      ownerId: input.ownerId,
      title: input.title,
      description: input.description ?? null,
      graph: structuredClone(input.graph),
      visibility: 'private',
      createdAt: ts,
      updatedAt: ts,
    };
    this.workflows.set(workflow.id, workflow);
    return structuredClone(workflow);
  }

  async getWorkflow(id: string): Promise<Workflow | null> {
    const w = this.workflows.get(id);
    return w ? structuredClone(w) : null;
  }

  async updateWorkflow(id: string, patch: UpdateWorkflowPatch): Promise<Workflow | null> {
    const w = this.workflows.get(id);
    if (!w) return null;
    const updated: Workflow = {
      ...w,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.graph !== undefined ? { graph: structuredClone(patch.graph) } : {}),
      ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
      updatedAt: now(),
    };
    this.workflows.set(id, updated);
    return structuredClone(updated);
  }

  async deleteWorkflow(id: string): Promise<boolean> {
    return this.workflows.delete(id);
  }

  async createWorkflowVersion(input: CreateWorkflowVersionInput): Promise<WorkflowVersion> {
    const existing = (
      await Promise.all(
        [...this.workflowVersions.values()].filter((v) => v.workflowId === input.workflowId),
      )
    ).map((v) => v.version);
    const version = existing.length ? Math.max(...existing) + 1 : 1;
    const record: WorkflowVersion = {
      id: randomUUID(),
      workflowId: input.workflowId,
      version,
      graph: structuredClone(input.graph),
      appConfig: input.appConfig ?? null,
      createdBy: input.createdBy ?? null,
      createdAt: now(),
    };
    this.workflowVersions.set(record.id, record);
    return structuredClone(record);
  }

  async getWorkflowVersion(id: string): Promise<WorkflowVersion | null> {
    const v = this.workflowVersions.get(id);
    return v ? structuredClone(v) : null;
  }

  async createRun(input: CreateRunInput): Promise<WorkflowRun> {
    const run: WorkflowRun = {
      id: randomUUID(),
      workflowId: input.workflowId,
      ...(input.appId ? { appId: input.appId } : {}),
      initiatedBy: input.initiatedBy,
      trigger: input.trigger,
      status: 'queued',
      inputs: structuredClone(input.inputs),
      createdAt: now(),
    };
    this.runs.set(run.id, run);
    return structuredClone(run);
  }

  async getRun(id: string): Promise<WorkflowRun | null> {
    const r = this.runs.get(id);
    return r ? structuredClone(r) : null;
  }

  async updateRun(id: string, patch: UpdateRunPatch): Promise<WorkflowRun | null> {
    const r = this.runs.get(id);
    if (!r) return null;
    const updated: WorkflowRun = {
      ...r,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.outputs !== undefined ? { outputs: patch.outputs ?? undefined } : {}),
      ...(patch.error !== undefined ? { error: patch.error ?? undefined } : {}),
      ...(patch.startedAt !== undefined ? { startedAt: patch.startedAt ?? undefined } : {}),
      ...(patch.finishedAt !== undefined ? { finishedAt: patch.finishedAt ?? undefined } : {}),
    };
    this.runs.set(id, updated);
    return structuredClone(updated);
  }

  async listRuns(workflowId: string, limit = 20): Promise<WorkflowRun[]> {
    return [...this.runs.values()]
      .filter((r) => r.workflowId === workflowId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }

  async createNodeExecution(input: CreateNodeExecutionInput): Promise<NodeExecution> {
    const exec: NodeExecution = {
      id: randomUUID(),
      runId: input.runId,
      nodeId: input.nodeId,
      nodeDefinitionId: input.nodeDefinitionId,
      status: input.status ?? 'pending',
      attempt: 1,
    };
    this.nodeExecutions.set(exec.id, exec);
    return structuredClone(exec);
  }

  async updateNodeExecution(
    id: string,
    patch: UpdateNodeExecutionPatch,
  ): Promise<NodeExecution | null> {
    const e = this.nodeExecutions.get(id);
    if (!e) return null;
    const updated: NodeExecution = {
      ...e,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.inputs !== undefined ? { inputs: patch.inputs ?? undefined } : {}),
      ...(patch.outputs !== undefined ? { outputs: patch.outputs ?? undefined } : {}),
      ...(patch.error !== undefined ? { error: patch.error ?? undefined } : {}),
      ...(patch.attempt !== undefined ? { attempt: patch.attempt } : {}),
      ...(patch.durationMs !== undefined ? { durationMs: patch.durationMs ?? undefined } : {}),
      ...(patch.startedAt !== undefined ? { startedAt: patch.startedAt ?? undefined } : {}),
      ...(patch.finishedAt !== undefined ? { finishedAt: patch.finishedAt ?? undefined } : {}),
    };
    this.nodeExecutions.set(id, updated);
    return structuredClone(updated);
  }

  async listNodeExecutions(runId: string): Promise<NodeExecution[]> {
    return [...this.nodeExecutions.values()]
      .filter((e) => e.runId === runId)
      .map((e) => structuredClone(e));
  }

  // ============ Custom node packages ============

  async createNodePackage(input: CreateNodePackageInput): Promise<NodePackage> {
    const ts = now();
    const pkg: NodePackage = {
      id: randomUUID(),
      ownerId: input.ownerId,
      name: input.name,
      version: input.version,
      description: input.description ?? null,
      status: input.status ?? 'draft',
      manifest: input.manifest ?? {},
      createdAt: ts,
      updatedAt: ts,
    };
    this.nodePackages.set(pkg.id, pkg);
    return structuredClone(pkg);
  }

  async listNodePackages(ownerId: string): Promise<NodePackage[]> {
    return [...this.nodePackages.values()]
      .filter((p) => p.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => structuredClone(p));
  }

  async getNodePackage(id: string): Promise<NodePackage | null> {
    const p = this.nodePackages.get(id);
    return p ? structuredClone(p) : null;
  }

  async updateNodePackageStatus(id: string, status: NodePackage['status']): Promise<NodePackage | null> {
    const p = this.nodePackages.get(id);
    if (!p) return null;
    const updated: NodePackage = { ...p, status, updatedAt: now() };
    this.nodePackages.set(id, updated);
    return structuredClone(updated);
  }

  async deleteNodePackage(id: string): Promise<boolean> {
    for (const [defId, def] of this.nodeDefinitions) {
      if (def.packageId === id) this.nodeDefinitions.delete(defId);
    }
    return this.nodePackages.delete(id);
  }

  async createNodeDefinitions(
    packageId: string,
    definitions: NodeDefinition[],
  ): Promise<NodeDefinition[]> {
    const created = definitions.map((d) => ({ ...structuredClone(d), packageId }));
    for (const def of created) this.nodeDefinitions.set(def.id, def);
    return created.map((d) => structuredClone(d));
  }

  async listNodeDefinitionsByPackage(packageId: string): Promise<NodeDefinition[]> {
    return [...this.nodeDefinitions.values()]
      .filter((d) => d.packageId === packageId)
      .map((d) => structuredClone(d));
  }

  async listPublishedCustomNodeDefinitions(): Promise<NodeDefinition[]> {
    const publishedPkgIds = new Set(
      [...this.nodePackages.values()].filter((p) => p.status === 'published').map((p) => p.id),
    );
    return [...this.nodeDefinitions.values()]
      .filter((d) => d.packageId && publishedPkgIds.has(d.packageId))
      .map((d) => structuredClone(d));
  }

  // ============ Apps ============

  async createApp(input: CreateAppInput): Promise<AppRecord> {
    const ts = now();
    const app: AppRecord = {
      id: randomUUID(),
      ownerId: input.ownerId,
      workflowId: input.workflowId,
      versionId: input.versionId,
      slug: input.slug,
      title: input.title,
      description: input.description ?? null,
      coverUrl: input.coverUrl ?? null,
      category: input.category ?? null,
      tags: input.tags ?? [],
      inputSchema: structuredClone(input.inputSchema),
      outputMapping: structuredClone(input.outputMapping),
      status: input.status ?? 'draft',
      runCount: 0,
      createdAt: ts,
      updatedAt: ts,
    };
    this.apps.set(app.id, app);
    return structuredClone(app);
  }

  async getAppById(id: string): Promise<AppRecord | null> {
    const app = this.apps.get(id);
    return app ? structuredClone(app) : null;
  }

  async getAppBySlug(slug: string): Promise<AppRecord | null> {
    const app = [...this.apps.values()].find((a) => a.slug === slug);
    return app ? structuredClone(app) : null;
  }

  async listApps(filter: ListAppsFilter): Promise<AppRecord[]> {
    const query = filter.query?.trim().toLowerCase();
    return [...this.apps.values()]
      .filter((a) => (filter.status ? a.status === filter.status : true))
      .filter((a) => (filter.ownerId ? a.ownerId === filter.ownerId : true))
      .filter((a) => (filter.category ? a.category === filter.category : true))
      .filter((a) =>
        query
          ? a.title.toLowerCase().includes(query) ||
            (a.description ?? '').toLowerCase().includes(query)
          : true,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((a) => structuredClone(a));
  }

  async updateApp(id: string, patch: UpdateAppPatch): Promise<AppRecord | null> {
    const app = this.apps.get(id);
    if (!app) return null;
    const updated: AppRecord = {
      ...app,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.coverUrl !== undefined ? { coverUrl: patch.coverUrl } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
      ...(patch.inputSchema !== undefined ? { inputSchema: patch.inputSchema } : {}),
      ...(patch.outputMapping !== undefined ? { outputMapping: patch.outputMapping } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      updatedAt: now(),
    };
    this.apps.set(id, updated);
    return structuredClone(updated);
  }

  async incrementAppRunCount(id: string): Promise<void> {
    const app = this.apps.get(id);
    if (app) app.runCount += 1;
  }

  async createAppRun(input: CreateAppRunInput): Promise<AppRun> {
    const run: AppRun = {
      id: randomUUID(),
      appId: input.appId,
      workflowRunId: input.workflowRunId,
      userId: input.userId,
      inputs: structuredClone(input.inputs),
      outputs: null,
      status: 'queued',
      createdAt: now(),
    };
    this.appRuns.set(run.id, run);
    return structuredClone(run);
  }

  async updateAppRun(id: string, patch: UpdateAppRunPatch): Promise<AppRun | null> {
    const run = this.appRuns.get(id);
    if (!run) return null;
    const updated: AppRun = {
      ...run,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.outputs !== undefined ? { outputs: patch.outputs } : {}),
    };
    this.appRuns.set(id, updated);
    return structuredClone(updated);
  }

  async listAppRuns(filter: { appId?: string; userId?: string; limit?: number }): Promise<AppRun[]> {
    return [...this.appRuns.values()]
      .filter((r) => (filter.appId ? r.appId === filter.appId : true))
      .filter((r) => (filter.userId ? r.userId === filter.userId : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, filter.limit ?? 20)
      .map((r) => structuredClone(r));
  }

  // ============ Agent sessions ============

  async createAgentSession(input: CreateAgentSessionInput): Promise<AgentSession> {
    const ts = now();
    const session: AgentSession = {
      id: randomUUID(),
      userId: input.userId,
      workflowId: input.workflowId ?? null,
      title: input.title ?? null,
      messages: [],
      lastPlan: null,
      createdAt: ts,
      updatedAt: ts,
    };
    this.agentSessions.set(session.id, session);
    return structuredClone(session);
  }

  async getAgentSession(id: string): Promise<AgentSession | null> {
    const s = this.agentSessions.get(id);
    return s ? structuredClone(s) : null;
  }

  async updateAgentSession(id: string, patch: UpdateAgentSessionPatch): Promise<AgentSession | null> {
    const s = this.agentSessions.get(id);
    if (!s) return null;
    const updated: AgentSession = {
      ...s,
      ...(patch.messages !== undefined ? { messages: structuredClone(patch.messages) } : {}),
      ...(patch.lastPlan !== undefined ? { lastPlan: patch.lastPlan ? structuredClone(patch.lastPlan) : null } : {}),
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      updatedAt: now(),
    };
    this.agentSessions.set(id, updated);
    return structuredClone(updated);
  }
}
