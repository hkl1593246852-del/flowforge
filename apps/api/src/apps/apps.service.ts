import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { hasErrors, validateGraph } from '@wf/graph-validator';
import type {
  AppInputField,
  AppInputSchema,
  AppRecord,
  CreateAppDto,
  WorkflowGraph,
} from '@wf/shared';
import { EventBusService } from '../execution/event-bus.service';
import { ExecutionService } from '../execution/execution.service';
import { NodeRegistryService } from '../nodes/node-registry.service';
import { STORE, type Store } from '../store/store.types';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

@Injectable()
export class AppsService {
  constructor(
    @Inject(STORE) private readonly store: Store,
    private readonly registry: NodeRegistryService,
    private readonly execution: ExecutionService,
    private readonly events: EventBusService,
  ) {}

  private extractInputSchema(graph: WorkflowGraph): AppInputSchema {
    const fields: AppInputField[] = [];
    for (const node of graph.nodes) {
      const def = this.registry.find(node.definitionId);
      if (!def || def.category !== 'input') continue;
      const valueParam = def.params.find((p) => p.key === 'value');
      const label = node.label || def.title;
      const type: AppInputField['type'] =
        def.id === 'input.image' || (valueParam && valueParam.type === 'string' && def.id !== 'input.text')
          ? 'url'
          : 'textarea';
      const defaultValue = typeof node.params?.value === 'string' ? node.params.value : '';
      fields.push({
        key: node.id,
        label,
        type,
        ...(defaultValue ? { default: defaultValue } : {}),
        required: true,
        placeholder: def.description,
      });
    }
    return { fields };
  }

  private async uniqueSlug(desired: string): Promise<string> {
    let candidate = desired;
    for (let i = 0; i < 5; i++) {
      const existing = await this.store.getAppBySlug(candidate);
      if (!existing) return candidate;
      candidate = `${desired}-${randomBytes(2).toString('hex')}`;
    }
    return `${desired}-${randomBytes(4).toString('hex')}`;
  }

  async create(ownerId: string, dto: CreateAppDto): Promise<AppRecord> {
    if (!dto?.workflowId) {
      throw new BadRequestException({ code: 'INVALID_APP', message: '缺少 workflowId' });
    }
    const workflow = await this.store.getWorkflow(dto.workflowId);
    if (!workflow) {
      throw new NotFoundException({ code: 'WORKFLOW_NOT_FOUND', message: '工作流不存在' });
    }
    if (workflow.ownerId !== ownerId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: '无权发布该工作流' });
    }
    const issues = validateGraph(workflow.graph, this.registry.list());
    if (hasErrors(issues) || workflow.graph.nodes.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_WORKFLOW',
        message: hasErrors(issues) ? '工作流校验未通过，无法发布为应用' : '工作流为空，无法发布为应用',
        issues,
      });
    }
    const title = (dto.title ?? '').trim() || workflow.title || '未命名应用';
    let slug: string;
    if (dto.slug && dto.slug.trim()) {
      const provided = slugify(dto.slug);
      if (!provided) {
        throw new BadRequestException({
          code: 'INVALID_SLUG',
          message: 'slug 只能包含字母、数字和连字符',
        });
      }
      const existing = await this.store.getAppBySlug(provided);
      if (existing) {
        throw new BadRequestException({ code: 'SLUG_TAKEN', message: `slug 已被占用：${provided}` });
      }
      slug = provided;
    } else {
      slug = await this.uniqueSlug(slugify(title) || `app-${randomBytes(3).toString('hex')}`);
    }

    const inputSchema = this.extractInputSchema(workflow.graph);
    const version = await this.store.createWorkflowVersion({
      workflowId: workflow.id,
      graph: workflow.graph,
      appConfig: { inputSchema },
      createdBy: ownerId,
    });
    return this.store.createApp({
      ownerId,
      workflowId: workflow.id,
      versionId: version.id,
      slug,
      title,
      description: dto.description ?? workflow.description ?? null,
      category: dto.category ?? null,
      tags: Array.isArray(dto.tags) ? dto.tags.filter((t) => typeof t === 'string') : [],
      inputSchema,
      outputMapping: { results: true },
      status: 'draft',
    });
  }

  async listMine(ownerId: string): Promise<AppRecord[]> {
    return this.store.listApps({ ownerId });
  }

  async listPublic(filter: { query?: string; category?: string }): Promise<AppRecord[]> {
    return this.store.listApps({
      status: 'published',
      query: filter.query,
      category: filter.category,
    });
  }

  private async getOwnedApp(id: string, ownerId: string): Promise<AppRecord> {
    const app = await this.store.getAppById(id);
    if (!app) throw new NotFoundException({ code: 'APP_NOT_FOUND', message: '应用不存在' });
    if (app.ownerId !== ownerId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: '无权操作该应用' });
    }
    return app;
  }

  async getAccessibleBySlug(slug: string, userId: string): Promise<AppRecord> {
    const app = await this.store.getAppBySlug(slug);
    if (!app) throw new NotFoundException({ code: 'APP_NOT_FOUND', message: '应用不存在' });
    if (app.ownerId !== userId && app.status !== 'published') {
      throw new NotFoundException({ code: 'APP_NOT_FOUND', message: '应用不存在或未发布' });
    }
    return app;
  }

  async update(id: string, ownerId: string, patch: any): Promise<AppRecord> {
    await this.getOwnedApp(id, ownerId);
    const allowed: Record<string, unknown> = {};
    if (typeof patch?.title === 'string' && patch.title.trim()) allowed.title = patch.title.trim();
    if (typeof patch?.description === 'string' || patch?.description === null)
      allowed.description = patch.description;
    if (typeof patch?.category === 'string' || patch?.category === null)
      allowed.category = patch.category;
    if (Array.isArray(patch?.tags)) allowed.tags = patch.tags.filter((t: unknown) => typeof t === 'string');
    if (typeof patch?.coverUrl === 'string' || patch?.coverUrl === null)
      allowed.coverUrl = patch.coverUrl;
    const updated = await this.store.updateApp(id, allowed);
    if (!updated) throw new NotFoundException({ code: 'APP_NOT_FOUND', message: '应用不存在' });
    return updated;
  }

  async publish(id: string, ownerId: string): Promise<AppRecord> {
    await this.getOwnedApp(id, ownerId);
    const updated = await this.store.updateApp(id, { status: 'published' });
    if (!updated) throw new NotFoundException({ code: 'APP_NOT_FOUND', message: '应用不存在' });
    return updated;
  }

  async unpublish(id: string, ownerId: string): Promise<AppRecord> {
    await this.getOwnedApp(id, ownerId);
    const updated = await this.store.updateApp(id, { status: 'unlisted' });
    if (!updated) throw new NotFoundException({ code: 'APP_NOT_FOUND', message: '应用不存在' });
    return updated;
  }

  private async appGraph(app: AppRecord): Promise<WorkflowGraph> {
    if (app.versionId) {
      const version = await this.store.getWorkflowVersion(app.versionId);
      if (version) return version.graph;
    }
    const workflow = await this.store.getWorkflow(app.workflowId);
    if (!workflow) {
      throw new NotFoundException({ code: 'WORKFLOW_NOT_FOUND', message: '应用关联的工作流不存在' });
    }
    return workflow.graph;
  }

  async runApp(slug: string, userId: string, inputsRaw: Record<string, unknown>) {
    const app = await this.getAccessibleBySlug(slug, userId);
    const inputs = inputsRaw && typeof inputsRaw === 'object' ? inputsRaw : {};
    const fields = app.inputSchema?.fields ?? [];
    for (const field of fields) {
      if (!field.required) continue;
      const value = inputs[field.key];
      if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
        throw new BadRequestException({
          code: 'MISSING_APP_INPUT',
          message: `请填写「${field.label}」`,
          field: field.key,
        });
      }
    }
    const cleanInputs: Record<string, unknown> = {};
    for (const field of fields) {
      if (inputs[field.key] !== undefined) cleanInputs[field.key] = inputs[field.key];
    }
    // Also allow passing inputs for input nodes not present in schema (defensive)
    if (fields.length === 0) {
      for (const [k, v] of Object.entries(inputs)) cleanInputs[k] = v;
    }

    const graph = await this.appGraph(app);
    const run = await this.store.createRun({
      workflowId: app.workflowId,
      appId: app.id,
      initiatedBy: userId,
      trigger: 'app',
      inputs: cleanInputs,
    });
    const appRun = await this.store.createAppRun({
      appId: app.id,
      workflowRunId: run.id,
      userId,
      inputs: cleanInputs,
    });
    await this.store.incrementAppRunCount(app.id);

    let unsubscribe: (() => void) | null = null;
    let finished = false;
    const handler = (event: any) => {
      if (!this.execution.isTerminalEvent(event.type)) return;
      finished = true;
      if (unsubscribe) unsubscribe();
      const status =
        event.type === 'run.succeeded'
          ? 'succeeded'
          : event.type === 'run.canceled'
            ? 'canceled'
            : 'failed';
      const outputs = (event.data?.outputs as Record<string, unknown> | undefined) ?? null;
      void this.store.updateAppRun(appRun.id, { status, outputs }).catch(() => undefined);
    };
    unsubscribe = this.events.subscribe(run.id, handler);
    if (finished && unsubscribe) unsubscribe();

    this.execution.startRun(run, graph, cleanInputs, {});
    return { app, appRun, run };
  }

  async listRuns(slug: string, userId: string) {
    const app = await this.getAccessibleBySlug(slug, userId);
    return this.store.listAppRuns({ appId: app.id, userId });
  }

  async remix(slug: string, userId: string) {
    const app = await this.getAccessibleBySlug(slug, userId);
    const graph = await this.appGraph(app);
    const workflow = await this.store.createWorkflow({
      ownerId: userId,
      title: `${app.title}（副本）`,
      description: app.description ?? null,
      graph,
    });
    return workflow;
  }
}
