import type { NodeDefinition } from '@wf/shared';

export interface ExecuteContext {
  nodeId: string;
  runId: string;
  definition: NodeDefinition;
  inputs: Record<string, unknown>;
  params: Record<string, unknown>;
  signal: AbortSignal;
  log: (message: string) => void;
  progress: (percent: number, message?: string) => void;
}

export interface NodeExecutor {
  execute(ctx: ExecuteContext): Promise<Record<string, unknown>>;
}
