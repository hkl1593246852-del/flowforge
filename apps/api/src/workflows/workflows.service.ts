import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hasErrors, validateGraph } from '@wf/graph-validator';
import type {
  CreateWorkflowDto,
  RunWorkflowDto,
  UpdateWorkflowDto,
  Workflow,
  WorkflowGraph,
  WorkflowRunDetail,
} from '@wf/shared';
import { ExecutionService } from '../execution/execution.service';
import { NodeRegistryService } from '../nodes/node-registry.service';
import { STORE, type Store } from '../store/store.types';

function assertGraphShape(graph: unknown): asserts graph is WorkflowGraph {
  const g = graph as WorkflowGraph;
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges)) {
    throw new BadRequestException({
      code: 'INVALID_GRAPH',
      message: 'graph 必须包含 nodes 与 edges 数组',
    });
  }
}

@Injectable()
export class WorkflowsService {
  constructor(
    @Inject(STORE) private readonly store: Store,
    private readonly registry: NodeRegistryService,
    private readonly execution: ExecutionService,
  ) {}

  async list(ownerId: string): Promise<Workflow[]> {
    return this.store.listWorkflows(ownerId);
  }

  async create(ownerId: string, dto: CreateWorkflowDto): Promise<Workflow> {
    const graph: WorkflowGraph = dto?.graph ?? { nodes: [], edges: [] };
    assertGraphShape(graph);
    return this.store.createWorkflow({
      ownerId,
      title: (dto?.title ?? '').trim() || '未命名工作流',
      description: dto?.description ?? null,
      graph,
    });
  }

  async getOwned(id: string, ownerId: string): Promise<Workflow> {
    const workflow = await this.store.getWorkflow(id);
    if (!workflow) {
      throw new NotFoundException({ code: 'WORKFLOW_NOT_FOUND', message: '工作流不存在' });
    }
    if (workflow.ownerId !== ownerId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: '无权访问该工作流' });
    }
    return workflow;
  }

  async update(id: string, ownerId: string, dto: UpdateWorkflowDto): Promise<Workflow> {
    await this.getOwned(id, ownerId);
    if (dto?.graph !== undefined) assertGraphShape(dto.graph);
    const updated = await this.store.updateWorkflow(id, {
      ...(dto?.title !== undefined ? { title: dto.title.trim() || '未命名工作流' } : {}),
      ...(dto?.description !== undefined ? { description: dto.description } : {}),
      ...(dto?.graph !== undefined ? { graph: dto.graph } : {}),
      ...(dto?.visibility !== undefined ? { visibility: dto.visibility } : {}),
    });
    if (!updated) {
      throw new NotFoundException({ code: 'WORKFLOW_NOT_FOUND', message: '工作流不存在' });
    }
    return updated;
  }

  async delete(id: string, ownerId: string): Promise<{ ok: true }> {
    await this.getOwned(id, ownerId);
    await this.store.deleteWorkflow(id);
    return { ok: true };
  }

  async validate(id: string, ownerId: string) {
    const workflow = await this.getOwned(id, ownerId);
    const issues = validateGraph(workflow.graph, this.registry.list());
    return { valid: !hasErrors(issues), issues };
  }

  async createRun(id: string, ownerId: string, dto: RunWorkflowDto) {
    const workflow = await this.getOwned(id, ownerId);
    const issues = validateGraph(workflow.graph, this.registry.list());
    if (hasErrors(issues)) {
      throw new BadRequestException({
        code: 'INVALID_WORKFLOW',
        message: '工作流校验未通过，无法运行',
        issues,
      });
    }
    if (workflow.graph.nodes.length === 0) {
      throw new BadRequestException({
        code: 'EMPTY_WORKFLOW',
        message: '工作流为空，请先添加节点并连线',
      });
    }
    const inputs =
      dto?.inputs && typeof dto.inputs === 'object' ? dto.inputs : {};
    const overrides =
      dto?.overrides && typeof dto.overrides === 'object' ? dto.overrides : {};
    const run = await this.store.createRun({
      workflowId: workflow.id,
      initiatedBy: ownerId,
      trigger: 'editor',
      inputs,
    });
    this.execution.startRun(run, workflow.graph, inputs, overrides);
    return run;
  }

  async listRuns(workflowId: string, ownerId: string) {
    await this.getOwned(workflowId, ownerId);
    return this.store.listRuns(workflowId);
  }

  async getOwnedRun(runId: string, ownerId: string) {
    const run = await this.store.getRun(runId);
    if (!run) {
      throw new NotFoundException({ code: 'RUN_NOT_FOUND', message: '运行记录不存在' });
    }
    if (run.initiatedBy !== ownerId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: '无权访问该运行记录' });
    }
    return run;
  }

  async getRunDetail(runId: string, ownerId: string): Promise<WorkflowRunDetail> {
    const run = await this.getOwnedRun(runId, ownerId);
    const nodeExecutions = await this.store.listNodeExecutions(runId);
    return { ...run, nodeExecutions };
  }

  async cancelRun(runId: string, ownerId: string) {
    const run = await this.getOwnedRun(runId, ownerId);
    if (['succeeded', 'failed', 'canceled'].includes(run.status)) {
      throw new BadRequestException({ code: 'RUN_FINISHED', message: '运行已结束，无法取消' });
    }
    const ok = this.execution.cancelRun(runId);
    return { ok, runId };
  }
}
