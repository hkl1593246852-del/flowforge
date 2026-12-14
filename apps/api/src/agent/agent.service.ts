import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hasErrors, validateGraph } from '@wf/graph-validator';
import type { AgentMessage, AgentSession, NodeDefinition, WorkflowGraph } from '@wf/shared';
import { NodeRegistryService } from '../nodes/node-registry.service';
import { OpenRouterClient } from '../providers/openrouter.client';
import { STORE, type Store } from '../store/store.types';

export interface AgentChatResult {
  session: AgentSession;
  reply: string;
  graph: WorkflowGraph | null;
  issues: ReturnType<typeof validateGraph>;
  valid: boolean;
}

function catalogSummary(defs: NodeDefinition[]) {
  return defs.map((d) => ({
    id: d.id,
    title: d.title,
    category: d.category,
    description: d.description,
    inputs: d.inputs.map((p) => ({
      name: p.name,
      type: p.type,
      required: Boolean(p.required),
      ...(p.title ? { title: p.title } : {}),
    })),
    outputs: d.outputs.map((p) => ({ name: p.name, type: p.type, ...(p.title ? { title: p.title } : {}) })),
    params: d.params.map((p) => ({
      key: p.key,
      label: p.label,
      type: p.type,
      ...(p.required ? { required: true } : {}),
      ...(p.default !== undefined ? { default: p.default } : {}),
      ...(p.options ? { options: p.options } : {}),
    })),
  }));
}

function extractJson(text: string): any | null {
  let cleaned = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fenced) cleaned = fenced[1].trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // try substring from first { to last }
  }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeGraph(raw: any): WorkflowGraph | null {
  if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) return null;
  const nodes = raw.nodes
    .filter((n: any) => n && typeof n.id === 'string' && typeof n.definitionId === 'string')
    .map((n: any, idx: number) => ({
      id: n.id,
      definitionId: n.definitionId,
      position:
        n.position && typeof n.position.x === 'number' && typeof n.position.y === 'number'
          ? { x: n.position.x, y: n.position.y }
          : { x: 80 + (idx % 4) * 280, y: 100 + Math.floor(idx / 4) * 180 },
      params: n.params && typeof n.params === 'object' ? n.params : {},
      ...(typeof n.label === 'string' && n.label ? { label: n.label } : {}),
    }));
  const edges = raw.edges
    .filter(
      (e: any) =>
        e &&
        typeof e.source === 'string' &&
        typeof e.target === 'string' &&
        typeof e.sourceHandle === 'string' &&
        typeof e.targetHandle === 'string',
    )
    .map((e: any, idx: number) => ({
      id: typeof e.id === 'string' && e.id ? e.id : `e${idx + 1}`,
      source: e.source,
      sourceHandle: e.sourceHandle,
      target: e.target,
      targetHandle: e.targetHandle,
    }));
  return { nodes, edges };
}

@Injectable()
export class AgentService {
  constructor(
    @Inject(STORE) private readonly store: Store,
    private readonly openrouter: OpenRouterClient,
    private readonly registry: NodeRegistryService,
  ) {}

  async createSession(userId: string, body: { workflowId?: string; title?: string }) {
    return this.store.createAgentSession({
      userId,
      workflowId: body?.workflowId ?? null,
      title: body?.title ?? null,
    });
  }

  async getOwnedSession(id: string, userId: string): Promise<AgentSession> {
    const session = await this.store.getAgentSession(id);
    if (!session) {
      throw new NotFoundException({ code: 'AGENT_SESSION_NOT_FOUND', message: 'Agent 会话不存在' });
    }
    if (session.userId !== userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: '无权访问该 Agent 会话' });
    }
    return session;
  }

  private buildSystemPrompt(): string {
    const catalog = JSON.stringify(catalogSummary(this.registry.list()), null, 2);
    return [
      '你是 FlowForge 的工作流编排 Agent，负责把用户的自然语言需求转换成可运行的节点工作流。',
      '',
      '可用节点目录（只能使用其中列出的 definitionId）：',
      catalog,
      '',
      '输出要求：',
      '1. 只输出一个合法的 JSON 对象，不要包含 Markdown 代码块或任何额外解释。',
      '2. JSON 结构：{"reply": string, "graph": {"nodes": [...], "edges": [...]}}。',
      '3. nodes 元素：{"id": string, "definitionId": string, "position": {"x": number, "y": number}, "params": {...}, "label"?: string}。',
      '4. edges 元素：{"id": string, "source": 节点id, "sourceHandle": 输出端口名, "target": 节点id, "targetHandle": 输入端口名}。',
      '5. 必须使用节点目录中真实存在的 definitionId、端口名与参数 key；必填输入端口必须连接上游节点，或提供同名参数。',
      '6. 图必须是 DAG（不能有环），每个输入端口最多一条入边，端口类型必须一致（any 兼容任意类型）。',
      '7. 至少包含一个输出类节点（output.show）来展示结果；输入类节点（input.text / input.image）的参数默认值应贴合用户需求。',
      '8. reply 用简洁中文说明你搭建的工作流。',
      '9. 如果用户要求修改现有工作流，请基于提供的工作流图进行修改并输出完整的新图。',
    ].join('\n');
  }

  async sendMessage(
    sessionId: string,
    userId: string,
    body: { content?: string; currentGraph?: WorkflowGraph; workflowId?: string | null },
  ): Promise<AgentChatResult> {
    if (!body?.content || typeof body.content !== 'string' || !body.content.trim()) {
      throw new BadRequestException({ code: 'EMPTY_MESSAGE', message: '请输入你的需求' });
    }
    const session = await this.getOwnedSession(sessionId, userId);
    const defs = this.registry.list();
    const userContent = body.content.trim();

    const history = session.messages.slice(-8).map((m: AgentMessage) => ({
      role: m.role,
      content: m.content,
    }));

    const userPromptParts = [`用户需求：${userContent}`];
    if (body.currentGraph) {
      userPromptParts.push(
        `\n当前工作流图（如需修改请基于它输出完整新图）：\n${JSON.stringify(body.currentGraph)}`,
      );
    }
    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: this.buildSystemPrompt() },
      ...history,
      { role: 'user', content: userPromptParts.join('\n') },
    ];

    let finalGraph: WorkflowGraph | null = null;
    let finalReply = '';
    let finalIssues: ReturnType<typeof validateGraph> = [];
    let valid = false;

    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let text: string;
      try {
        let res;
        try {
          res = await this.openrouter.chat({
            messages,
            temperature: 0.2,
            responseFormat: 'json',
          });
        } catch (innerErr: any) {
          // 部分 OpenRouter 模型不支持 response_format=json_object，降级重试一次
          if (innerErr?.status === 400) {
            res = await this.openrouter.chat({ messages, temperature: 0.2 });
          } else {
            throw innerErr;
          }
        }
        text = res.text;
      } catch (err: any) {
        // Return a helpful failure instead of crashing the session
        finalReply = `调用模型失败：${err?.message ?? '未知错误'}`;
        break;
      }

      const parsed = extractJson(text);
      if (!parsed || !parsed.graph) {
        messages.push({ role: 'assistant', content: text });
        messages.push({
          role: 'user',
          content: '上一条输出不是合法 JSON 或缺少 graph 字段。请只输出包含 reply 与 graph 的 JSON 对象。',
        });
        finalReply = '模型返回了无法解析的内容，请重试。';
        continue;
      }
      const graph = normalizeGraph(parsed.graph);
      if (!graph) {
        messages.push({ role: 'assistant', content: text });
        messages.push({
          role: 'user',
          content: 'graph 必须包含 nodes 与 edges 数组，请修正后重新输出完整 JSON。',
        });
        continue;
      }
      const issues = validateGraph(graph, defs);
      const reply = typeof parsed.reply === 'string' ? parsed.reply : '';
      if (!hasErrors(issues)) {
        finalGraph = graph;
        finalReply = reply || '已为你生成工作流。';
        finalIssues = issues;
        valid = true;
        break;
      }
      finalGraph = graph;
      finalReply = reply;
      finalIssues = issues;
      if (attempt < maxAttempts) {
        messages.push({ role: 'assistant', content: text });
        messages.push({
          role: 'user',
          content: `工作流校验未通过，请修复以下问题并重新输出完整 JSON：\n${issues
            .filter((i) => i.severity === 'error')
            .map((i) => `- [${i.code}] ${i.message}${i.nodeId ? `（节点 ${i.nodeId}）` : ''}`)
            .join('\n')}`,
        });
      }
    }

    const ts = new Date().toISOString();
    const newMessages: AgentMessage[] = [
      ...session.messages,
      { role: 'user', content: userContent, createdAt: ts },
      {
        role: 'assistant',
        content: finalReply,
        ...(finalGraph ? { graph: finalGraph } : {}),
        createdAt: new Date().toISOString(),
      },
    ];
    const updated = await this.store.updateAgentSession(sessionId, {
      messages: newMessages,
      ...(valid && finalGraph ? { lastPlan: finalGraph } : {}),
      ...(session.title ? {} : { title: userContent.slice(0, 40) }),
    });

    return {
      session: updated ?? session,
      reply: finalReply,
      graph: finalGraph,
      issues: finalIssues,
      valid,
    };
  }
}
