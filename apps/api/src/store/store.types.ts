import type {
  AgentMessage,
  AgentSession,
  AppRecord,
  AppRun,
  NodeDefinition,
  NodeExecution,
  NodeExecutionStatus,
  NodePackage,
  NodePackageStatus,
  Profile,
  RunStatus,
  Workflow,
  WorkflowGraph,
  WorkflowRun,
  WorkflowVersion,
} from '@wf/shared';

export const STORE = Symbol('STORE');

export interface EnsureProfileInput {
  id: string;
  email?: string | null;
  displayName?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
}

export interface CreateWorkflowInput {
  ownerId: string;
  title: string;
  description?: string | null;
  graph: WorkflowGraph;
}

export interface UpdateWorkflowPatch {
  title?: string;
  description?: string | null;
  graph?: WorkflowGraph;
  visibility?: Workflow['visibility'];
}

export interface CreateRunInput {
  workflowId: string;
  appId?: string | null;
  initiatedBy: string;
  trigger: WorkflowRun['trigger'];
  inputs: Record<string, unknown>;
}

export interface UpdateRunPatch {
  status?: RunStatus;
  outputs?: Record<string, unknown> | null;
  error?: WorkflowRun['error'] | null;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export interface CreateNodeExecutionInput {
  runId: string;
  nodeId: string;
  nodeDefinitionId: string;
  status?: NodeExecutionStatus;
}

export interface UpdateNodeExecutionPatch {
  status?: NodeExecutionStatus;
  inputs?: Record<string, unknown> | null;
  outputs?: Record<string, unknown> | null;
  error?: NodeExecution['error'] | null;
  attempt?: number;
  durationMs?: number | null;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export interface CreateWorkflowVersionInput {
  workflowId: string;
  graph: WorkflowGraph;
  appConfig?: Record<string, unknown> | null;
  createdBy?: string | null;
}

export interface CreateNodePackageInput {
  ownerId: string;
  name: string;
  version: string;
  description?: string | null;
  status?: NodePackageStatus;
  manifest?: Record<string, unknown>;
}

export interface CreateAppInput {
  ownerId: string;
  workflowId: string;
  versionId: string | null;
  slug: string;
  title: string;
  description?: string | null;
  coverUrl?: string | null;
  category?: string | null;
  tags?: string[];
  inputSchema: AppRecord['inputSchema'];
  outputMapping: Record<string, unknown>;
  status?: AppRecord['status'];
}

export interface UpdateAppPatch {
  title?: string;
  description?: string | null;
  coverUrl?: string | null;
  category?: string | null;
  tags?: string[];
  inputSchema?: AppRecord['inputSchema'];
  outputMapping?: Record<string, unknown>;
  status?: AppRecord['status'];
}

export interface ListAppsFilter {
  status?: AppRecord['status'];
  ownerId?: string;
  query?: string;
  category?: string;
}

export interface CreateAppRunInput {
  appId: string;
  workflowRunId: string | null;
  userId: string | null;
  inputs: Record<string, unknown>;
}

export interface UpdateAppRunPatch {
  status?: string;
  outputs?: Record<string, unknown> | null;
}

export interface CreateAgentSessionInput {
  userId: string;
  workflowId?: string | null;
  title?: string | null;
}

export interface UpdateAgentSessionPatch {
  messages?: AgentMessage[];
  lastPlan?: WorkflowGraph | null;
  title?: string | null;
}

export interface Store {
  ensureProfile(input: EnsureProfileInput): Promise<Profile>;
  getProfile(id: string): Promise<Profile | null>;
  updateProfile(
    id: string,
    patch: { displayName?: string; username?: string; avatarUrl?: string },
  ): Promise<Profile>;

  listWorkflows(ownerId: string): Promise<Workflow[]>;
  createWorkflow(input: CreateWorkflowInput): Promise<Workflow>;
  getWorkflow(id: string): Promise<Workflow | null>;
  updateWorkflow(id: string, patch: UpdateWorkflowPatch): Promise<Workflow | null>;
  deleteWorkflow(id: string): Promise<boolean>;

  createWorkflowVersion(input: CreateWorkflowVersionInput): Promise<WorkflowVersion>;
  getWorkflowVersion(id: string): Promise<WorkflowVersion | null>;

  createRun(input: CreateRunInput): Promise<WorkflowRun>;
  getRun(id: string): Promise<WorkflowRun | null>;
  updateRun(id: string, patch: UpdateRunPatch): Promise<WorkflowRun | null>;
  listRuns(workflowId: string, limit?: number): Promise<WorkflowRun[]>;

  createNodeExecution(input: CreateNodeExecutionInput): Promise<NodeExecution>;
  updateNodeExecution(id: string, patch: UpdateNodeExecutionPatch): Promise<NodeExecution | null>;
  listNodeExecutions(runId: string): Promise<NodeExecution[]>;

  createNodePackage(input: CreateNodePackageInput): Promise<NodePackage>;
  listNodePackages(ownerId: string): Promise<NodePackage[]>;
  getNodePackage(id: string): Promise<NodePackage | null>;
  updateNodePackageStatus(id: string, status: NodePackageStatus): Promise<NodePackage | null>;
  deleteNodePackage(id: string): Promise<boolean>;
  createNodeDefinitions(
    packageId: string,
    definitions: NodeDefinition[],
  ): Promise<NodeDefinition[]>;
  listNodeDefinitionsByPackage(packageId: string): Promise<NodeDefinition[]>;
  listPublishedCustomNodeDefinitions(): Promise<NodeDefinition[]>;

  createApp(input: CreateAppInput): Promise<AppRecord>;
  getAppById(id: string): Promise<AppRecord | null>;
  getAppBySlug(slug: string): Promise<AppRecord | null>;
  listApps(filter: ListAppsFilter): Promise<AppRecord[]>;
  updateApp(id: string, patch: UpdateAppPatch): Promise<AppRecord | null>;
  incrementAppRunCount(id: string): Promise<void>;
  createAppRun(input: CreateAppRunInput): Promise<AppRun>;
  updateAppRun(id: string, patch: UpdateAppRunPatch): Promise<AppRun | null>;
  listAppRuns(filter: { appId?: string; userId?: string; limit?: number }): Promise<AppRun[]>;

  createAgentSession(input: CreateAgentSessionInput): Promise<AgentSession>;
  getAgentSession(id: string): Promise<AgentSession | null>;
  updateAgentSession(id: string, patch: UpdateAgentSessionPatch): Promise<AgentSession | null>;
}
