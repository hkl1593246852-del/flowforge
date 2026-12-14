import { lookup } from 'node:dns/promises';
import { ProviderError } from './openrouter.client';

export function isPrivateAddress(ip: string): boolean {
  const addr = ip.toLowerCase();
  if (addr.includes(':')) {
    // IPv6
    if (addr === '::1' || addr === '::') return true;
    if (addr.startsWith('fc') || addr.startsWith('fd')) return true; // ULA fc00::/7
    if (addr.startsWith('fe8') || addr.startsWith('fe9') || addr.startsWith('fea') || addr.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(addr);
    if (mapped) return isPrivateAddress(mapped[1]);
    return false;
  }
  const parts = addr.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export async function assertSafeHttpUrl(rawUrl: string, allowPrivate: boolean): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new ProviderError(`自定义节点 URL 无效：${rawUrl}`, 'NODE_URL_INVALID');
  }
  if (allowPrivate) {
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new ProviderError('自定义节点仅支持 http/https 协议', 'NODE_URL_BLOCKED');
    }
    return url;
  }
  if (url.protocol !== 'https:') {
    throw new ProviderError('自定义节点 URL 必须使用 https', 'NODE_URL_BLOCKED');
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new ProviderError('自定义节点禁止访问本地/内网地址', 'NODE_URL_BLOCKED');
  }
  if (isPrivateAddress(host)) {
    throw new ProviderError('自定义节点禁止访问内网/保留地址', 'NODE_URL_BLOCKED');
  }
  try {
    const records = await lookup(host, { all: true });
    if (records.some((r) => isPrivateAddress(r.address))) {
      throw new ProviderError('自定义节点目标域名解析到内网地址，已拒绝', 'NODE_URL_BLOCKED');
    }
  } catch (err: any) {
    if (err instanceof ProviderError) throw err;
    throw new ProviderError(`无法解析自定义节点域名：${host}`, 'NODE_URL_DNS_FAILED');
  }
  return url;
}

export function resolvePath(root: unknown, path: string): unknown {
  if (!path) return undefined;
  return path.split('.').reduce<unknown>((cur, key) => {
    if (cur && typeof cur === 'object' && key in (cur as Record<string, unknown>)) {
      return (cur as Record<string, unknown>)[key];
    }
    return undefined;
  }, root);
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

const FULL_PLACEHOLDER = /^\{\{\s*([\w.]+)\s*\}\}$/;
const INLINE_PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

export function renderTemplate(template: unknown, scope: Record<string, unknown>): unknown {
  if (typeof template === 'string') {
    const full = FULL_PLACEHOLDER.exec(template.trim());
    if (full) return resolvePath(scope, full[1]);
    return template.replace(INLINE_PLACEHOLDER, (_m, expr: string) =>
      stringify(resolvePath(scope, expr)),
    );
  }
  if (Array.isArray(template)) {
    return template.map((item) => renderTemplate(item, scope));
  }
  if (template && typeof template === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(template as Record<string, unknown>)) {
      out[key] = renderTemplate(value, scope);
    }
    return out;
  }
  return template;
}
