import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  GraphEdge,
  GraphNode,
  NodeExecution,
  WorkflowGraph,
  WorkflowRun,
} from '@wf/shared';
import { NodeRegistryService } from '../nodes/node-registry.service';
import { STORE, type Store } from '../store/store.types';
import { EventBusService } from './event-bus.service';

const MAX_CONCURRENCY = 4;
const TERMINAL_EVENTS = new Set(['run.succeeded', 'run.failed', 'run.canceled']);

function errorInfo(err: any): { message: string; code?: string } {
  return {
    message: typeof err?.message === 'string' ? err.message : String(err),
    code: typeof err?.code === 'string' ? err.code : undefined,
  };
}

@Injectable()
export class ExecutionService {
  private readonly logger = new Logger(ExecutionService.name);
  private active = new Map<string, AbortController>();

  constructor(
    @Inject(STORE) private readonly store: Store,
    private readonly registry: NodeRegistryService,
    private readonly events: EventBusService,
  ) {}

  startRun(
    run: WorkflowRun,
    graph: WorkflowGraph,
    inputs: Record<string, unknown> = {},
    overrides: Record<string, Record<string, unknown>> = {},
  ): void {
    void this.execute(run, graph, inputs, overrides).catch((err) => {
      this.logger.error(`Run ${run.id} crashed: ${err?.stack ?? err}`);
    });
  }

  cancelRun(runId: string): boolean {
    const controller = this.active.get(runId);
    if (!controller) return false;
    controller.abort();
    return true;
  }

  isTerminalEvent(type: string): boolean {
    return TERMINAL_EVENTS.has(type);
  }

  private resolveNodeInputs(
    node: GraphNode,
    def: ReturnType<NodeRegistryService['get']>,
    incomingEdges: GraphEdge[],
    results: Map<string, Record<string, unknown>>,
    params: Record<string, unknown>,
  ): Record<string, unknown> {
    const inputs: Record<string, unknown> = {};
    for (const port of def.inputs) {
      const edge = incomingEdges.find((e) => e.targetHandle === port.name);
      if (edge) {
        const upstream = results.get(edge.source);
        inputs[port.name] = upstream ? upstream[edge.sourceHandle] : undefined;
      } else if (port.name in params) {
        inputs[port.name] = params[port.name];
      } else {
        inputs[port.name] = undefined;
      }
      if (port.required && (inputs[port.name] === undefined || inputs[port.name] === null)) {
        throw Object.assign(
          new Error(
            `节点「${def.title}」的必填输入端口 ${port.title ?? port.name} 没有可用值（请连接上游节点或提供参数）`,
          ),
          { code: 'MISSING_INPUT' },
        );
      }
    }
    return inputs;
  }

  private async execute(
    run: WorkflowRun,
    graph: WorkflowGraph,
    inputs: Record<string, unknown>,
    overrides: Record<string, Record<string, unknown>>,
  ): Promise<void> {
    const runId = run.id;
    const controller = new AbortController();
    this.active.set(runId, controller);
    const signal = controller.signal;

    const startedAt = new Date().toISOString();
    await this.store.updateRun(runId, { status: 'running', startedAt });
    this.events.publish(runId, 'run.started');

    const nodesById = new Map<string, GraphNode>();
    for (const node of graph.nodes) nodesById.set(node.id, node);

    // Create execution rows up front
    const execByNode = new Map<string, NodeExecution>();
    for (const node of graph.nodes) {
      const exec = await this.store.createNodeExecution({
        runId,
        nodeId: node.id,
        nodeDefinitionId: node.definitionId,
        status: 'pending',
      });
      execByNode.set(node.id, exec);
    }

    // Build dependency graph
    const incomingByNode = new Map<string, GraphEdge[]>();
    const outgoingByNode = new Map<string, string[]>();
    const remainingDeps = new Map<string, Set<string>>();
    for (const node of graph.nodes) {
      incomingByNode.set(node.id, []);
      outgoingByNode.set(node.id, []);
      remainingDeps.set(node.id, new Set());
    }
    for (const edge of graph.edges) {
      if (!nodesById.has(edge.source) || !nodesById.has(edge.target)) continue;
      incomingByNode.get(edge.target)!.push(edge);
      outgoingByNode.get(edge.source)!.push(edge.target);
      remainingDeps.get(edge.target)!.add(edge.source);
    }

    const results = new Map<string, Record<string, unknown>>();
    const pending = new Set<string>(graph.nodes.map((n) => n.id));
    const skipped = new Set<string>();
    const activeTasks = new Set<Promise<void>>();
    let failedNodeId: string | undefined;
    let failedError: { message: string; code?: string } | undefined;
    let canceled = false;

    const markSkipped = async (nodeId: string) => {
      if (!pending.has(nodeId) || skipped.has(nodeId)) return;
      skipped.add(nodeId);
      pending.delete(nodeId);
      const exec = execByNode.get(nodeId);
      if (exec) {
        await this.store.updateNodeExecution(exec.id, { status: 'skipped' });
      }
      this.events.publish(runId, 'node.skipped', { nodeId });
    };

    const skipDownstream = async (fromNodeId: string) => {
      const queue = [...(outgoingByNode.get(fromNodeId) ?? [])];
      const seen = new Set<string>();
      while (queue.length) {
        const id = queue.shift()!;
        if (seen.has(id)) continue;
        seen.add(id);
        await markSkipped(id);
        for (const next of outgoingByNode.get(id) ?? []) queue.push(next);
      }
    };

    const releaseDependents = (nodeId: string) => {
      for (const dep of outgoingByNode.get(nodeId) ?? []) {
        remainingDeps.get(dep)?.delete(nodeId);
      }
    };

    const runNode = async (node: GraphNode): Promise<void> => {
      const def = this.registry.find(node.definitionId);
      const exec = execByNode.get(node.id)!;
      const nodeStarted = Date.now();
      const mergedParams: Record<string, unknown> = {
        ...Object.fromEntries(
          (def?.params ?? []).map((p) => [p.key, p.default]).filter(([, v]) => v !== undefined),
        ),
        ...node.params,
        ...(overrides[node.id] ?? {}),
      };
      // Run-level inputs can populate input nodes by node id or by param key
      for (const inputNodeId of [node.id]) {
        if (inputNodeId in inputs) {
          const val = inputs[inputNodeId];
          if (def?.category === 'input') mergedParams.value = val;
        }
      }
      if (def?.category === 'input' && def.inputs.length === 0) {
        for (const p of def.params) {
          if (p.key in inputs && !(node.id in inputs)) mergedParams[p.key] = inputs[p.key];
        }
      }

      try {
        if (!def) {
          throw Object.assign(new Error(`节点 ${node.id} 的定义不存在：${node.definitionId}`), {
            code: 'NODE_NOT_FOUND',
          });
        }
        const executor = this.registry.getExecutor(node.definitionId);
        if (!executor) {
          throw Object.assign(new Error(`节点 ${node.definitionId} 没有执行器`), {
            code: 'EXECUTOR_NOT_FOUND',
          });
        }
        const resolvedInputs = this.resolveNodeInputs(
          node,
          def,
          incomingByNode.get(node.id) ?? [],
          results,
          mergedParams,
        );

        await this.store.updateNodeExecution(exec.id, {
          status: 'running',
          inputs: resolvedInputs,
          startedAt: new Date().toISOString(),
          attempt: 1,
        });
        this.events.publish(runId, 'node.started', { nodeId: node.id, data: { definitionId: def.id } });

        const outputs = await executor.execute({
          nodeId: node.id,
          runId,
          definition: def,
          inputs: resolvedInputs,
          params: mergedParams,
          signal,
          log: (message) => this.logger.log(`[run ${runId}][node ${node.id}] ${message}`),
          progress: (percent, message) =>
            this.events.publish(runId, 'node.progress', {
              nodeId: node.id,
              data: { percent, ...(message ? { message } : {}) },
            }),
        });

        const finishedAt = new Date().toISOString();
        results.set(node.id, outputs ?? {});
        await this.store.updateNodeExecution(exec.id, {
          status: 'succeeded',
          outputs: outputs ?? {},
          durationMs: Date.now() - nodeStarted,
          finishedAt,
        });
        this.events.publish(runId, 'node.succeeded', {
          nodeId: node.id,
          data: { outputs: outputs ?? {}, durationMs: Date.now() - nodeStarted },
        });
      } catch (err: any) {
        const info = errorInfo(err);
        const isCanceled = signal.aborted || info.code === 'CANCELED';
        const finishedAt = new Date().toISOString();
        await this.store.updateNodeExecution(exec.id, {
          status: isCanceled ? 'canceled' : 'failed',
          error: info,
          durationMs: Date.now() - nodeStarted,
          finishedAt,
        });
        if (isCanceled) {
          canceled = true;
          this.events.publish(runId, 'node.failed', {
            nodeId: node.id,
            data: { error: info, canceled: true },
          });
        } else {
          if (!failedNodeId) {
            failedNodeId = node.id;
            failedError = info;
          }
          this.events.publish(runId, 'node.failed', { nodeId: node.id, data: { error: info } });
          await skipDownstream(node.id);
        }
      }
    };

    while (pending.size > 0 || activeTasks.size > 0) {
      if (signal.aborted && !canceled) {
        canceled = true;
        for (const id of [...pending]) {
          pending.delete(id);
          const exec = execByNode.get(id);
          if (exec) await this.store.updateNodeExecution(exec.id, { status: 'canceled' });
          this.events.publish(runId, 'node.skipped', { nodeId: id, data: { canceled: true } });
        }
      }

      let launchedAny = false;
      for (const id of [...pending]) {
        if (activeTasks.size >= MAX_CONCURRENCY) break;
        if ((remainingDeps.get(id)?.size ?? 0) > 0) continue;
        pending.delete(id);
        const node = nodesById.get(id)!;
        const task = runNode(node).then(() => {
          releaseDependents(id);
          activeTasks.delete(task);
        });
        activeTasks.add(task);
        launchedAny = true;
      }

      if (activeTasks.size > 0) {
        await Promise.race(activeTasks);
        continue;
      }
      if (pending.size > 0 && !launchedAny) {
        // Should only happen on invalid graph (cycle)
        failedError = { message: '工作流存在无法调度的节点（可能存在循环依赖）', code: 'SCHEDULE_ERROR' };
        failedNodeId = [...pending][0];
        for (const id of [...pending]) await markSkipped(id);
        break;
      }
    }

    const finishedAt = new Date().toISOString();
    if (canceled) {
      await this.store.updateRun(runId, {
        status: 'canceled',
        error: { message: '运行已取消', code: 'CANCELED' },
        finishedAt,
      });
      this.events.publish(runId, 'run.canceled');
    } else if (failedError) {
      await this.store.updateRun(runId, {
        status: 'failed',
        error: { ...failedError, nodeId: failedNodeId },
        finishedAt,
      });
      this.events.publish(runId, 'run.failed', {
        data: { error: { ...failedError, nodeId: failedNodeId } },
      });
    } else {
      const outputNodes = graph.nodes
        .map((node) => ({ node, def: this.registry.find(node.definitionId) }))
        .filter(({ def, node }) => def?.category === 'output' && results.has(node.id));
      const outputResults = outputNodes.map(({ node, def }) => {
        const merged = { ...node.params, ...(overrides[node.id] ?? {}) };
        return {
          nodeId: node.id,
          label:
            (typeof merged.label === 'string' && merged.label) || def?.title || '结果',
          definitionId: node.definitionId,
          value: results.get(node.id)?.value ?? null,
        };
      });
      const outputs = { results: outputResults };
      await this.store.updateRun(runId, { status: 'succeeded', outputs, finishedAt });
      this.events.publish(runId, 'run.succeeded', { data: { outputs } });
    }

    this.active.delete(runId);
  }
}
