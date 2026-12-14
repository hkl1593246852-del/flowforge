import type {
  AgentSession,
  AppRecord,
  AppRun,
  CreateNodePackageDto,
  NodeDefinition,
  NodePackage,
  Profile,
  RunEvent,
  RunWorkflowDto,
  Workflow,
  WorkflowGraph,
  WorkflowRun,
  WorkflowRunDetail,
} from '@wf/shared';
import type { ValidationIssue } from '@wf/graph-validator';
import { getAuthHeaders } from './auth';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api').replace(
  /\/$/,
  '',
);

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly issues?: ValidationIssue[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const headers: Record<string, string> = {
    ...authHeaders,
    ...((options.headers as Record<string, string> | undefined) ?? {}),
  };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    throw new ApiError('无法连接 API 服务，请确认 NestJS 服务已启动（端口 3000）', 0, 'NETWORK');
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    const message =
      (typeof data?.message === 'string' && data.message) ||
      (Array.isArray(data?.message) ? data.message.join('; ') : '') ||
      `请求失败（${res.status}）`;
    throw new ApiError(message, res.status, data?.code, data?.issues);
  }
  return data as T;
}

export interface HealthInfo {
  ok: boolean;
  authMode: string;
  storeMode: string;
  openrouterConfigured: boolean;
}

export const api = {
  health: () => request<HealthInfo>('/health'),
  getMe: () => request<{ profile: Profile }>('/me'),
  updateMe: (patch: { displayName?: string; username?: string }) =>
    request<{ profile: Profile }>('/me', { method: 'PATCH', body: JSON.stringify(patch) }),
  listNodes: () => request<{ nodes: NodeDefinition[] }>('/nodes'),
  listWorkflows: () => request<{ workflows: Workflow[] }>('/workflows'),
  createWorkflow: (title?: string) =>
    request<Workflow>('/workflows', {
      method: 'POST',
      body: JSON.stringify({ title: title ?? '未命名工作流' }),
    }),
  getWorkflow: (id: string) => request<Workflow>(`/workflows/${id}`),
  updateWorkflow: (
    id: string,
    patch: { title?: string; description?: string; graph?: WorkflowGraph },
  ) => request<Workflow>(`/workflows/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteWorkflow: (id: string) => request<{ ok: true }>(`/workflows/${id}`, { method: 'DELETE' }),
  validateWorkflow: (id: string) =>
    request<{ valid: boolean; issues: ValidationIssue[] }>(`/workflows/${id}/validate`, {
      method: 'POST',
    }),
  createRun: (workflowId: string, dto: RunWorkflowDto = {}) =>
    request<WorkflowRun>(`/workflows/${workflowId}/runs`, {
      method: 'POST',
      body: JSON.stringify(dto),
    }),
  getRun: (runId: string) => request<WorkflowRunDetail>(`/runs/${runId}`),
  cancelRun: (runId: string) =>
    request<{ ok: boolean }>(`/runs/${runId}/cancel`, { method: 'POST' }),

  // ============ Custom node packages ============
  listNodePackages: () => request<{ packages: NodePackage[] }>('/node-packages/mine'),
  createNodePackage: (dto: CreateNodePackageDto) =>
    request<{ package: NodePackage; definitions: NodeDefinition[] }>('/node-packages', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),
  publishNodePackage: (id: string) =>
    request<NodePackage>(`/node-packages/${id}/publish`, { method: 'POST' }),
  disableNodePackage: (id: string) =>
    request<NodePackage>(`/node-packages/${id}/disable`, { method: 'POST' }),
  deleteNodePackage: (id: string) =>
    request<{ ok: true }>(`/node-packages/${id}`, { method: 'DELETE' }),

  // ============ Agent ============
  createAgentSession: (body: { workflowId?: string; title?: string } = {}) =>
    request<{ session: AgentSession }>('/agent/sessions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  sendAgentMessage: (
    sessionId: string,
    body: { content: string; currentGraph?: WorkflowGraph; workflowId?: string },
  ) =>
    request<{
      session: AgentSession;
      reply: string;
      graph: WorkflowGraph | null;
      issues: ValidationIssue[];
      valid: boolean;
    }>(`/agent/sessions/${sessionId}/messages`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // ============ Apps ============
  listApps: (params: { q?: string; category?: string } = {}) => {
    const usp = new URLSearchParams();
    if (params.q) usp.set('q', params.q);
    if (params.category) usp.set('category', params.category);
    const qs = usp.toString();
    return request<{ apps: AppRecord[] }>(`/apps${qs ? `?${qs}` : ''}`);
  },
  listMyApps: () => request<{ apps: AppRecord[] }>('/apps/mine'),
  createApp: (body: {
    workflowId: string;
    title?: string;
    description?: string;
    category?: string;
    slug?: string;
    tags?: string[];
  }) =>
    request<AppRecord>('/apps', { method: 'POST', body: JSON.stringify(body) }),
  getApp: (slug: string) => request<AppRecord>(`/apps/${slug}`),
  publishApp: (id: string) => request<AppRecord>(`/apps/${id}/publish`, { method: 'POST' }),
  unpublishApp: (id: string) => request<AppRecord>(`/apps/${id}/unpublish`, { method: 'POST' }),
  runApp: (slug: string, inputs: Record<string, unknown>) =>
    request<{ app: AppRecord; appRun: AppRun; run: WorkflowRun }>(`/apps/${slug}/runs`, {
      method: 'POST',
      body: JSON.stringify({ inputs }),
    }),
  listAppRuns: (slug: string) => request<{ runs: AppRun[] }>(`/apps/${slug}/runs`),
  remixApp: (slug: string) =>
    request<Workflow>(`/apps/${slug}/remix`, { method: 'POST' }),
};

export async function streamRunEvents(
  runId: string,
  onEvent: (event: RunEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/runs/${runId}/events`, {
    headers: { ...authHeaders, Accept: 'text/event-stream' },
    signal,
  });
  if (!res.ok || !res.body) {
    throw new ApiError(`订阅运行事件失败（${res.status}）`, res.status);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIndex: number;
    while ((sepIndex = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      const dataLines = chunk
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim());
      if (dataLines.length === 0) continue;
      try {
        const event = JSON.parse(dataLines.join('\n')) as RunEvent;
        onEvent(event);
      } catch {
        // ignore malformed event
      }
    }
  }
}
