import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'json';
  signal?: AbortSignal;
}

export interface ChatResponse {
  text: string;
  model: string;
  usage?: Record<string, unknown>;
}

export interface ImageRequest {
  model?: string;
  prompt: string;
  referenceImage?: string;
  aspectRatio?: string;
  seed?: number;
  signal?: AbortSignal;
}

export interface ImageResponse {
  image: string;
  model: string;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

@Injectable()
export class OpenRouterClient {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private get headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.openrouterApiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost:5173',
      'X-Title': 'AI Workflow Node Platform',
    };
  }

  private requestSignal(signal?: AbortSignal, timeoutMs = 120_000): AbortSignal {
    const signals: AbortSignal[] = [AbortSignal.timeout(timeoutMs)];
    if (signal) signals.push(signal);
    return signals.length > 1 ? AbortSignal.any(signals) : signals[0];
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    if (!this.config.openrouterApiKey) {
      throw new ProviderError(
        '未配置 OPENROUTER_API_KEY，无法调用 OpenRouter 模型（请在 apps/api/.env 中设置）',
        'OPENROUTER_API_KEY_MISSING',
      );
    }
    const model = req.model?.trim() || this.config.openrouterDefaultModel;

    let res: Response;
    try {
      res = await fetch(`${this.config.openrouterBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.headers,
        body: JSON.stringify({
          model,
          messages: req.messages,
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
          ...(req.maxTokens !== undefined ? { max_tokens: req.maxTokens } : {}),
          ...(req.responseFormat === 'json' ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: this.requestSignal(req.signal),
      });
    } catch (err: any) {
      if (err?.name === 'TimeoutError') {
        throw new ProviderError('OpenRouter 请求超时', 'OPENROUTER_TIMEOUT');
      }
      if (err?.name === 'AbortError') {
        throw new ProviderError('请求已取消', 'CANCELED');
      }
      throw new ProviderError(`OpenRouter 请求失败：${err?.message ?? '网络错误'}`, 'OPENROUTER_NETWORK');
    }

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      throw new ProviderError(
        `OpenRouter 返回 ${res.status}：${bodyText.slice(0, 500)}`,
        'OPENROUTER_HTTP_ERROR',
        res.status,
      );
    }
    const data: any = await res.json();
    const text: string = data?.choices?.[0]?.message?.content ?? '';
    if (!text) {
      throw new ProviderError('OpenRouter 响应中没有文本内容', 'OPENROUTER_EMPTY_RESPONSE');
    }
    return {
      text,
      model: data?.model ?? model,
      usage: data?.usage,
    };
  }

  async generateImage(req: ImageRequest): Promise<ImageResponse> {
    if (!this.config.openrouterApiKey) {
      throw new ProviderError(
        '未配置 OPENROUTER_API_KEY，无法调用图片生成模型（请在 apps/api/.env 中设置）',
        'OPENROUTER_API_KEY_MISSING',
      );
    }
    const model = req.model?.trim() || this.config.openrouterImageModel;
    const content = req.referenceImage
      ? [
          { type: 'text', text: req.prompt },
          { type: 'image_url', image_url: { url: req.referenceImage } },
        ]
      : req.prompt;

    let res: Response;
    try {
      res = await fetch(`${this.config.openrouterBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.headers,
        body: JSON.stringify({
          model,
          modalities: ['image', 'text'],
          messages: [{ role: 'user', content }],
          ...(req.seed !== undefined ? { seed: req.seed } : {}),
          ...(req.aspectRatio ? { image_config: { aspect_ratio: req.aspectRatio } } : {}),
        }),
        signal: this.requestSignal(req.signal, 180_000),
      });
    } catch (err: any) {
      if (err?.name === 'TimeoutError') {
        throw new ProviderError('图片生成请求超时', 'OPENROUTER_TIMEOUT');
      }
      if (err?.name === 'AbortError') {
        throw new ProviderError('请求已取消', 'CANCELED');
      }
      throw new ProviderError(`图片生成请求失败：${err?.message ?? '网络错误'}`, 'OPENROUTER_NETWORK');
    }

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      throw new ProviderError(
        `图片生成返回 ${res.status}：${bodyText.slice(0, 500)}`,
        'OPENROUTER_HTTP_ERROR',
        res.status,
      );
    }
    const data: any = await res.json();
    const message = data?.choices?.[0]?.message ?? {};
    let image: string | undefined;
    if (Array.isArray(message.images) && message.images.length > 0) {
      const first = message.images[0];
      image =
        first?.image_url?.url ??
        first?.url ??
        (typeof first === 'string' ? first : undefined);
    }
    if (!image && Array.isArray(message.content)) {
      for (const part of message.content) {
        const url = part?.image_url?.url ?? (part?.type === 'image_url' ? part?.image_url : undefined);
        if (typeof url === 'string') {
          image = url;
          break;
        }
      }
    }
    if (!image && typeof message.content === 'string' && /^(https?:|data:image)/.test(message.content)) {
      image = message.content;
    }
    if (!image) {
      throw new ProviderError('图片生成响应中没有图片数据', 'OPENROUTER_EMPTY_IMAGE_RESPONSE');
    }
    return { image, model: data?.model ?? model };
  }
}
