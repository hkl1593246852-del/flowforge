import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config';
import { ProviderError } from './openrouter.client';

export interface VideoGenerateRequest {
  model?: string;
  prompt: string;
  imageUrl?: string;
  duration?: number;
  aspectRatio?: string;
  signal: AbortSignal;
  onProgress?: (percent: number, message?: string) => void;
}

export interface VideoGenerateResult {
  videoUrl: string;
  taskId: string;
  model: string;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new ProviderError('请求已取消', 'CANCELED'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ProviderError('请求已取消', 'CANCELED'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Generic asynchronous video provider adapter.
 * Expected upstream contract (configured via VIDEO_PROVIDER_BASE_URL):
 *   POST {base}/submit  body { model, prompt, imageUrl, duration, aspectRatio } -> { taskId }
 *   GET  {base}/status/:taskId -> { status: queued|running|succeeded|failed, progress?, videoUrl?, error? }
 */
@Injectable()
export class VideoProviderService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      ...(this.config.videoProviderApiKey
        ? { Authorization: `Bearer ${this.config.videoProviderApiKey}` }
        : {}),
    };
  }

  async generate(req: VideoGenerateRequest): Promise<VideoGenerateResult> {
    const base = this.config.videoProviderBaseUrl;
    if (!base) {
      throw new ProviderError(
        '未配置视频生成服务：请在 apps/api/.env 设置 VIDEO_PROVIDER_BASE_URL（异步 submit/status 协议）',
        'VIDEO_PROVIDER_NOT_CONFIGURED',
      );
    }
    const model = req.model?.trim() || 'default-video-model';
    req.onProgress?.(5, '提交视频生成任务…');
    let submitRes: Response;
    try {
      submitRes = await fetch(`${base}/submit`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model,
          prompt: req.prompt,
          imageUrl: req.imageUrl,
          duration: req.duration,
          aspectRatio: req.aspectRatio,
        }),
        signal: req.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') throw new ProviderError('请求已取消', 'CANCELED');
      throw new ProviderError(`视频服务提交失败：${err?.message ?? '网络错误'}`, 'VIDEO_PROVIDER_NETWORK');
    }
    if (!submitRes.ok) {
      const text = await submitRes.text().catch(() => '');
      throw new ProviderError(
        `视频服务提交返回 ${submitRes.status}：${text.slice(0, 400)}`,
        'VIDEO_PROVIDER_HTTP_ERROR',
        submitRes.status,
      );
    }
    const submitted: any = await submitRes.json();
    const taskId: string | undefined = submitted?.taskId ?? submitted?.id;
    if (!taskId) {
      throw new ProviderError('视频服务响应缺少 taskId', 'VIDEO_PROVIDER_BAD_RESPONSE');
    }

    const maxAttempts = 200;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await sleep(1000, req.signal);
      let statusRes: Response;
      try {
        statusRes = await fetch(`${base}/status/${encodeURIComponent(taskId)}`, {
          headers: this.headers(),
          signal: req.signal,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') throw new ProviderError('请求已取消', 'CANCELED');
        throw new ProviderError(`视频状态查询失败：${err?.message ?? '网络错误'}`, 'VIDEO_PROVIDER_NETWORK');
      }
      if (!statusRes.ok) {
        const text = await statusRes.text().catch(() => '');
        throw new ProviderError(
          `视频状态查询返回 ${statusRes.status}：${text.slice(0, 400)}`,
          'VIDEO_PROVIDER_HTTP_ERROR',
          statusRes.status,
        );
      }
      const status: any = await statusRes.json();
      const percent =
        typeof status?.progress === 'number'
          ? Math.max(5, Math.min(99, Math.round(status.progress)))
          : Math.min(95, 10 + attempt * 10);
      if (status?.status === 'succeeded') {
        if (!status.videoUrl) {
          throw new ProviderError('视频生成成功但缺少 videoUrl', 'VIDEO_PROVIDER_BAD_RESPONSE');
        }
        req.onProgress?.(100, '视频生成完成');
        return { videoUrl: status.videoUrl, taskId, model };
      }
      if (status?.status === 'failed') {
        throw new ProviderError(
          `视频生成失败：${status?.error ?? '未知错误'}`,
          'VIDEO_GENERATION_FAILED',
        );
      }
      req.onProgress?.(percent, status?.status === 'queued' ? '排队中…' : '视频生成中…');
    }
    throw new ProviderError('视频生成超时', 'VIDEO_PROVIDER_TIMEOUT');
  }
}
