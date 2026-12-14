import { Inject, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import type { NodeDefinition } from '@wf/shared';
import { APP_CONFIG, type AppConfig } from '../config';
import { ProviderError, OpenRouterClient } from '../providers/openrouter.client';
import { assertSafeHttpUrl, renderTemplate, resolvePath } from '../providers/http-node.util';
import { VideoProviderService } from '../providers/video-provider.service';
import { STORE, type Store } from '../store/store.types';
import { BUILTIN_NODE_DEFINITIONS } from './definitions';
import type { ExecuteContext, NodeExecutor } from './node-executor';

@Injectable()
export class NodeRegistryService implements OnModuleInit {
  private readonly logger = new Logger(NodeRegistryService.name);
  private readonly definitions = new Map<string, NodeDefinition>();
  private readonly executors = new Map<string, NodeExecutor>();
  private readonly customHttpExecutor: NodeExecutor;

  constructor(
    @Inject(OpenRouterClient) private readonly openrouter: OpenRouterClient,
    @Inject(VideoProviderService) private readonly videoProvider: VideoProviderService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(STORE) private readonly store: Store,
  ) {
    this.customHttpExecutor = this.createHttpExecutor();
    for (const def of BUILTIN_NODE_DEFINITIONS) {
      this.register(def, this.createBuiltinExecutor(def.id));
    }
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.refreshCustomNodes();
    } catch (err: any) {
      this.logger.warn(`加载自定义节点失败（已跳过）：${err?.message ?? err}`);
    }
  }

  async refreshCustomNodes(): Promise<void> {
    const custom = await this.store.listPublishedCustomNodeDefinitions();
    for (const [id, def] of [...this.definitions.entries()]) {
      if (def.kind === 'custom_http') this.definitions.delete(id);
    }
    for (const def of custom) {
      if (def.kind !== 'custom_http' || !def.runtime || def.runtime.type !== 'http') continue;
      this.definitions.set(def.id, def);
    }
    this.logger.log(`已加载 ${custom.length} 个自定义节点`);
  }

  private register(def: NodeDefinition, executor: NodeExecutor) {
    this.definitions.set(def.id, def);
    this.executors.set(def.id, executor);
  }

  list(): NodeDefinition[] {
    return [...this.definitions.values()];
  }

  get(id: string): NodeDefinition {
    const def = this.definitions.get(id);
    if (!def) throw new NotFoundException({ code: 'NODE_NOT_FOUND', message: `节点不存在：${id}` });
    return def;
  }

  find(id: string): NodeDefinition | undefined {
    return this.definitions.get(id);
  }

  getExecutor(id: string): NodeExecutor | undefined {
    const direct = this.executors.get(id);
    if (direct) return direct;
    const def = this.definitions.get(id);
    if (def?.kind === 'custom_http') return this.customHttpExecutor;
    return undefined;
  }

  categories() {
    const counts = new Map<string, number>();
    for (const def of this.definitions.values()) {
      counts.set(def.category, (counts.get(def.category) ?? 0) + 1);
    }
    return [...counts.entries()].map(([category, count]) => ({ category, count }));
  }

  private createHttpExecutor(): NodeExecutor {
    const config = this.config;
    return {
      execute: async (ctx: ExecuteContext) => {
        const runtime = ctx.definition.runtime;
        if (!runtime || runtime.type !== 'http') {
          throw new ProviderError('自定义节点缺少 HTTP 运行时配置', 'CUSTOM_NODE_RUNTIME_INVALID');
        }
        const scope = { inputs: ctx.inputs, params: ctx.params };
        const renderedUrl = renderTemplate(runtime.url, scope);
        const urlString = typeof renderedUrl === 'string' ? renderedUrl : runtime.url;
        const url = await assertSafeHttpUrl(urlString, config.allowPrivateNodeUrls);

        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        for (const [key, value] of Object.entries(runtime.headers ?? {})) {
          const rendered = renderTemplate(value, scope);
          headers[key] = typeof rendered === 'string' ? rendered : JSON.stringify(rendered ?? '');
        }
        const method = runtime.method ?? 'POST';
        const timeoutSignal = AbortSignal.timeout(runtime.timeoutMs ?? 30_000);
        const signal = ctx.signal ? AbortSignal.any([ctx.signal, timeoutSignal]) : timeoutSignal;

        ctx.progress(20, '调用自定义 HTTP 节点…');
        let res: Response;
        try {
          res = await fetch(url, {
            method,
            headers,
            ...(method === 'GET'
              ? {}
              : { body: JSON.stringify(renderTemplate(runtime.bodyTemplate ?? {}, scope)) }),
            signal,
            redirect: 'error',
          });
        } catch (err: any) {
          if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
            if (ctx.signal.aborted) throw new ProviderError('请求已取消', 'CANCELED');
            throw new ProviderError('自定义节点请求超时', 'CUSTOM_NODE_TIMEOUT');
          }
          throw new ProviderError(`自定义节点请求失败：${err?.message ?? '网络错误'}`, 'CUSTOM_NODE_NETWORK');
        }
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new ProviderError(
            `自定义节点返回 ${res.status}：${text.slice(0, 400)}`,
            'CUSTOM_NODE_HTTP_ERROR',
            res.status,
          );
        }
        const text = await res.text();
        let body: unknown = null;
        try {
          body = text ? JSON.parse(text) : null;
        } catch {
          body = text;
        }
        ctx.progress(100, '完成');
        const outputs: Record<string, unknown> = {};
        const responseMap = runtime.responseMap ?? {};
        if (Object.keys(responseMap).length > 0) {
          for (const [port, path] of Object.entries(responseMap)) {
            outputs[port] = resolvePath(body, path);
          }
        } else {
          for (const port of ctx.definition.outputs) {
            outputs[port.name] =
              body && typeof body === 'object' && port.name in (body as Record<string, unknown>)
                ? (body as Record<string, unknown>)[port.name]
                : body;
          }
        }
        return outputs;
      },
    };
  }

  private createBuiltinExecutor(definitionId: string): NodeExecutor {
    switch (definitionId) {
      case 'input.text':
        return {
          execute: async ({ params }) => {
            const value = params.value;
            return { text: typeof value === 'string' ? value : value == null ? '' : String(value) };
          },
        };

      case 'input.image':
        return {
          execute: async ({ params }) => {
            const value = params.value;
            return { image: typeof value === 'string' ? value : value == null ? '' : String(value) };
          },
        };

      case 'llm.chat':
        return {
          execute: async (ctx: ExecuteContext) => {
            const prompt = ctx.inputs.prompt;
            if (typeof prompt !== 'string' || !prompt.trim()) {
              throw new ProviderError('LLM 节点缺少 prompt 输入', 'MISSING_INPUT');
            }
            const model =
              typeof ctx.params.model === 'string' && ctx.params.model.trim()
                ? ctx.params.model.trim()
                : undefined;
            const systemPrompt =
              typeof ctx.params.system_prompt === 'string' ? ctx.params.system_prompt : undefined;
            const temperature =
              typeof ctx.params.temperature === 'number' ? ctx.params.temperature : undefined;
            ctx.progress(20, '正在请求 OpenRouter…');
            const result = await this.openrouter.chat({
              model,
              messages: [
                ...(systemPrompt ? [{ role: 'system' as const, content: systemPrompt }] : []),
                { role: 'user' as const, content: prompt },
              ],
              temperature,
              signal: ctx.signal,
            });
            ctx.progress(100, '生成完成');
            return { text: result.text };
          },
        };

      case 'image.generate':
        return {
          execute: async (ctx: ExecuteContext) => {
            const prompt = ctx.inputs.prompt;
            if (typeof prompt !== 'string' || !prompt.trim()) {
              throw new ProviderError('图片生成节点缺少 prompt 输入', 'MISSING_INPUT');
            }
            const ref = ctx.inputs.reference_image;
            const referenceImage = typeof ref === 'string' && ref.trim() ? ref.trim() : undefined;
            const model =
              typeof ctx.params.model === 'string' && ctx.params.model.trim()
                ? ctx.params.model.trim()
                : undefined;
            const aspectRatio =
              typeof ctx.params.aspect_ratio === 'string' ? ctx.params.aspect_ratio : undefined;
            const seed =
              typeof ctx.params.seed === 'number' && Number.isFinite(ctx.params.seed)
                ? ctx.params.seed
                : undefined;
            ctx.progress(15, '正在调用图片生成模型…');
            const result = await this.openrouter.generateImage({
              model,
              prompt,
              referenceImage,
              aspectRatio,
              seed,
              signal: ctx.signal,
            });
            ctx.progress(100, '图片生成完成');
            return { image: result.image };
          },
        };

      case 'video.generate':
        return {
          execute: async (ctx: ExecuteContext) => {
            const prompt = ctx.inputs.prompt;
            if (typeof prompt !== 'string' || !prompt.trim()) {
              throw new ProviderError('视频生成节点缺少 prompt 输入', 'MISSING_INPUT');
            }
            const image =
              typeof ctx.inputs.image === 'string' && ctx.inputs.image.trim()
                ? ctx.inputs.image.trim()
                : undefined;
            const model =
              typeof ctx.params.model === 'string' && ctx.params.model.trim()
                ? ctx.params.model.trim()
                : undefined;
            const duration =
              typeof ctx.params.duration === 'number' ? ctx.params.duration : undefined;
            const aspectRatio =
              typeof ctx.params.aspect_ratio === 'string' ? ctx.params.aspect_ratio : undefined;
            const result = await this.videoProvider.generate({
              model,
              prompt,
              imageUrl: image,
              duration,
              aspectRatio,
              signal: ctx.signal,
              onProgress: (percent, message) => ctx.progress(percent, message),
            });
            return { video: result.videoUrl };
          },
        };

      case 'transform.concat':
        return {
          execute: async ({ inputs, params }) => {
            const a = String(inputs.text_a ?? '');
            const b = typeof inputs.text_b === 'string' ? inputs.text_b : '';
            const sep = typeof params.separator === 'string' ? params.separator : '';
            return { text: b ? `${a}${sep}${b}` : a };
          },
        };

      case 'output.show':
        return {
          execute: async ({ inputs }) => ({ value: inputs.value ?? null }),
        };

      default:
        return {
          execute: async () => {
            throw new ProviderError(`节点 ${definitionId} 尚未实现执行器`, 'EXECUTOR_NOT_FOUND');
          },
        };
    }
  }
}
