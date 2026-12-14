import { create } from 'zustand';
import type {
  NodeDefinition,
  NodeExecutionStatus,
  RunEvent,
  RunStatus,
  WorkflowGraph,
} from '@wf/shared';
import type { ValidationIssue } from '@wf/graph-validator';

export interface RunResultItem {
  nodeId: string;
  label: string;
  definitionId: string;
  value: unknown;
}

export interface EditorState {
  definitions: NodeDefinition[];
  selectedNodeId: string | null;
  issues: ValidationIssue[];
  runId: string | null;
  runStatus: RunStatus | null;
  runError: string | null;
  nodeStatus: Record<string, NodeExecutionStatus>;
  nodeOutputs: Record<string, Record<string, unknown>>;
  nodeErrors: Record<string, string>;
  nodeProgress: Record<string, { percent: number; message?: string }>;
  events: RunEvent[];
  results: RunResultItem[];

  setDefinitions: (defs: NodeDefinition[]) => void;
  selectNode: (id: string | null) => void;
  setIssues: (issues: ValidationIssue[]) => void;
  clearRun: () => void;
  beginRun: (runId: string) => void;
  applyEvent: (event: RunEvent) => void;
  setRunError: (error: string | null) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  definitions: [],
  selectedNodeId: null,
  issues: [],
  runId: null,
  runStatus: null,
  runError: null,
  nodeStatus: {},
  nodeOutputs: {},
  nodeErrors: {},
  nodeProgress: {},
  events: [],
  results: [],

  setDefinitions: (definitions) => set({ definitions }),
  selectNode: (selectedNodeId) => set({ selectedNodeId }),
  setIssues: (issues) => set({ issues }),
  clearRun: () =>
    set({
      runId: null,
      runStatus: null,
      runError: null,
      nodeStatus: {},
      nodeOutputs: {},
      nodeErrors: {},
      nodeProgress: {},
      events: [],
      results: [],
    }),
  beginRun: (runId) =>
    set({
      runId,
      runStatus: 'queued',
      runError: null,
      nodeStatus: {},
      nodeOutputs: {},
      nodeErrors: {},
      nodeProgress: {},
      events: [],
      results: [],
    }),
  applyEvent: (event) =>
    set((state) => {
      const patch: Partial<EditorState> = {
        events: [...state.events.slice(-199), event],
      };
      switch (event.type) {
        case 'run.queued':
          patch.runStatus = 'queued';
          break;
        case 'run.started':
          patch.runStatus = 'running';
          break;
        case 'run.succeeded': {
          patch.runStatus = 'succeeded';
          const results = (event.data?.outputs as { results?: RunResultItem[] } | undefined)
            ?.results;
          if (Array.isArray(results)) patch.results = results;
          break;
        }
        case 'run.failed': {
          patch.runStatus = 'failed';
          const error = event.data?.error as { message?: string } | undefined;
          patch.runError = error?.message ?? '运行失败';
          break;
        }
        case 'run.canceled':
          patch.runStatus = 'canceled';
          break;
        case 'node.started':
          if (event.nodeId) patch.nodeStatus = { ...state.nodeStatus, [event.nodeId]: 'running' };
          break;
        case 'node.progress':
          if (event.nodeId) {
            patch.nodeProgress = {
              ...state.nodeProgress,
              [event.nodeId]: {
                percent: Number(event.data?.percent ?? 0),
                message: event.data?.message as string | undefined,
              },
            };
          }
          break;
        case 'node.succeeded':
          if (event.nodeId) {
            patch.nodeStatus = { ...state.nodeStatus, [event.nodeId]: 'succeeded' };
            patch.nodeOutputs = {
              ...state.nodeOutputs,
              [event.nodeId]: (event.data?.outputs as Record<string, unknown>) ?? {},
            };
          }
          break;
        case 'node.failed':
          if (event.nodeId) {
            const error = event.data?.error as { message?: string } | undefined;
            patch.nodeStatus = {
              ...state.nodeStatus,
              [event.nodeId]: event.data?.canceled ? 'canceled' : 'failed',
            };
            patch.nodeErrors = {
              ...state.nodeErrors,
              [event.nodeId]: error?.message ?? '节点执行失败',
            };
          }
          break;
        case 'node.skipped':
          if (event.nodeId) {
            patch.nodeStatus = {
              ...state.nodeStatus,
              [event.nodeId]: event.data?.canceled ? 'canceled' : 'skipped',
            };
          }
          break;
      }
      return patch;
    }),
  setRunError: (runError) => set({ runError }),
}));

export function graphToRunPayload(graph: WorkflowGraph) {
  return graph;
}
