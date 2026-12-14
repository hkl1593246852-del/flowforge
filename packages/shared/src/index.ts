// ============ Node system ============

export type PortType = 'text' | 'image' | 'video' | 'json' | 'number' | 'any';

export interface PortDef {
  name: string;
  type: PortType;
  title?: string;
  required?: boolean;
  description?: string;
}

export type ParamType = 'string' | 'textarea' | 'number' | 'integer' | 'boolean' | 'enum';

export interface ParamDef {
  key: string;
  label: string;
  type: ParamType;
  options?: string[];
  default?: unknown;
  required?: boolean;
  description?: string;
}

export type NodeCategory = 'input' | 'llm' | 'image' | 'video' | 'transform' | 'output';
export type NodeKind = 'builtin' | 'custom_http' | 'custom_script' | 'subgraph';

export interface HttpNodeRuntime {
  type: 'http';
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH';
  headers?: Record<string, string>;
  bodyTemplate?: unknown;
  responseMap?: Record<string, string>;
  timeoutMs?: number;
}

export interface NodeDefinition {
  id: string;
  kind: NodeKind;
  category: NodeCategory;
  title: string;
  description?: string;
  icon?: string;
  version: string;
  inputs: PortDef[];
  outputs: PortDef[];
  params: ParamDef[];
  runtime?: HttpNodeRuntime;
  packageId?: string | null;
}

export type NodePackageStatus = 'draft' | 'pending_review' | 'published' | 'disabled';

export interface NodePackage {
  id: string;
  ownerId: string;
  name: string;
  version: string;
  description?: string | null;
  status: NodePackageStatus;
  manifest?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface CreateNodePackageDto {
  name: string;
  version?: string;
  description?: string;
  nodes: Array<{
    id: string;
    title: string;
    description?: string;
    category: NodeCategory;
    inputs: PortDef[];
    outputs: PortDef[];
    params?: ParamDef[];
    runtime: HttpNodeRuntime;
  }>;
}

// ============ Workflow graph ============

export interface GraphNode {
  id: string;
  definitionId: string;
  position: { x: number; y: number };
  params: Record<string, unknown>;
  label?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

export interface WorkflowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  viewport?: { x: number; y: number; zoom: number };
}

// ============ Runs & execution ============

export type RunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled';
export type NodeExecutionStatus =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'canceled';

export interface NodeExecution {
  id: string;
  runId: string;
  nodeId: string;
  nodeDefinitionId: string;
  status: NodeExecutionStatus;
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  error?: { message: string; code?: string };
  attempt: number;
  durationMs?: number;
  startedAt?: string;
  finishedAt?: string;
}

export interface WorkflowRun {
  id: string;
  workflowId: string;
  appId?: string;
  initiatedBy: string;
  trigger: 'editor' | 'app' | 'api' | 'agent';
  status: RunStatus;
  inputs: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  error?: { message: string; code?: string; nodeId?: string };
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
}

export type RunEventType =
  | 'run.queued'
  | 'run.started'
  | 'run.succeeded'
  | 'run.failed'
  | 'run.canceled'
  | 'node.started'
  | 'node.progress'
  | 'node.succeeded'
  | 'node.failed'
  | 'node.skipped'
  | 'asset.created';

export interface RunEvent {
  runId: string;
  seq: number;
  type: RunEventType;
  nodeId?: string;
  data?: Record<string, unknown>;
  timestamp: string;
}

// ============ User / workflow entities ============

export interface Profile {
  id: string;
  username?: string | null;
  displayName?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  role: 'user' | 'developer' | 'admin';
  createdAt: string;
}

export interface Workflow {
  id: string;
  ownerId: string;
  title: string;
  description?: string | null;
  graph: WorkflowGraph;
  visibility: 'private' | 'unlisted' | 'public';
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowRunDetail extends WorkflowRun {
  nodeExecutions: NodeExecution[];
}

export interface WorkflowVersion {
  id: string;
  workflowId: string;
  version: number;
  graph: WorkflowGraph;
  appConfig?: Record<string, unknown> | null;
  createdBy?: string | null;
  createdAt: string;
}

// ============ Apps (M4) ============

export interface AppInputField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'url';
  default?: string;
  required?: boolean;
  placeholder?: string;
}

export interface AppInputSchema {
  fields: AppInputField[];
}

export interface AppRecord {
  id: string;
  ownerId: string;
  workflowId: string;
  versionId: string | null;
  slug: string;
  title: string;
  description?: string | null;
  coverUrl?: string | null;
  category?: string | null;
  tags: string[];
  inputSchema: AppInputSchema;
  outputMapping: Record<string, unknown>;
  status: 'draft' | 'published' | 'unlisted' | 'archived';
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AppRun {
  id: string;
  appId: string;
  workflowRunId?: string | null;
  userId?: string | null;
  inputs: Record<string, unknown>;
  outputs?: Record<string, unknown> | null;
  status: string;
  createdAt: string;
}

export interface CreateAppDto {
  workflowId: string;
  title?: string;
  description?: string;
  category?: string;
  slug?: string;
  tags?: string[];
}

// ============ Agent sessions (M3) ============

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
  graph?: WorkflowGraph;
  createdAt: string;
}

export interface AgentSession {
  id: string;
  userId: string;
  workflowId?: string | null;
  title?: string | null;
  messages: AgentMessage[];
  lastPlan?: WorkflowGraph | null;
  createdAt: string;
  updatedAt: string;
}

// ============ API DTOs ============

export interface CreateWorkflowDto {
  title?: string;
  description?: string;
  graph?: WorkflowGraph;
}

export interface UpdateWorkflowDto {
  title?: string;
  description?: string;
  graph?: WorkflowGraph;
  visibility?: Workflow['visibility'];
}

export interface RunWorkflowDto {
  inputs?: Record<string, unknown>;
  overrides?: Record<string, Record<string, unknown>>;
}

export const EMPTY_GRAPH: WorkflowGraph = { nodes: [], edges: [] };
