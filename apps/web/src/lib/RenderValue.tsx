import { useState } from 'react';

function detectType(value: string): 'image' | 'video' | 'text' {
  if (/^data:image\//i.test(value)) return 'image';
  if (/^data:video\//i.test(value)) return 'video';
  if (/\.(png|jpe?g|gif|webp|svg|bmp)(\?|#|$)/i.test(value)) return 'image';
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(value)) return 'video';
  return 'text';
}

export default function RenderValue({ value }: { value: unknown }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  if (value === null || value === undefined) return <span className="muted">（空）</span>;
  if (typeof value === 'string') {
    const kind = detectType(value);
    if (kind === 'image') {
      return (
        <div className="media-result">
          <img
            className="result-image"
            src={value}
            alt="图片结果"
            onClick={() => setPreviewOpen(true)}
          />
          {previewOpen && (
            <div className="image-lightbox" onClick={() => setPreviewOpen(false)}>
              <img src={value} alt="图片预览" />
            </div>
          )}
        </div>
      );
    }
    if (kind === 'video') {
      return (
        <div className="media-result">
          <video className="result-video" src={value} controls playsInline preload="metadata" />
        </div>
      );
    }
    return <div className="result-text">{value}</div>;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return <div className="result-text">{String(value)}</div>;
  }
  if (typeof value === 'object' && value !== null) {
    const obj = value as Record<string, unknown>;
    for (const key of ['image', 'video', 'url']) {
      if (typeof obj[key] === 'string') {
        return <RenderValue value={obj[key]} />;
      }
    }
  }
  return <pre className="result-json">{JSON.stringify(value, null, 2)}</pre>;
}
