import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AppRecord } from '@wf/shared';
import { api, ApiError } from '../../lib/api';

interface Props {
  workflowId: string;
  defaultTitle: string;
  defaultDescription: string;
  onClose: () => void;
  onPublished: (app: AppRecord) => void;
}

export default function PublishDialog({
  workflowId,
  defaultTitle,
  defaultDescription,
  onClose,
  onPublished,
}: Props) {
  const [title, setTitle] = useState(defaultTitle);
  const [description, setDescription] = useState(defaultDescription);
  const [category, setCategory] = useState('文本');
  const [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<AppRecord | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('请输入应用标题');
      return;
    }
    setBusy(true);
    try {
      const app = await api.createApp({
        workflowId,
        title: title.trim(),
        description: description.trim() || undefined,
        category: category || undefined,
        slug: slug.trim() || undefined,
      });
      const result = await api.publishApp(app.id);
      setPublished(result);
      onPublished(result);
    } catch (err) {
      if (err instanceof ApiError && err.issues && err.issues.length > 0) {
        setError(
          `${err.message}：${err.issues
            .filter((i) => i.severity === 'error')
            .map((i) => i.message)
            .join('；')}`,
        );
      } else {
        setError(err instanceof ApiError ? err.message : '发布失败');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {published ? (
          <div className="publish-success">
            <div className="empty-icon">🎉</div>
            <h2>发布成功</h2>
            <p className="muted">
              普通用户现在可以在应用市场里找到「{published.title}」，无需接触节点即可填写表单运行。
            </p>
            <div className="publish-success-actions">
              <Link
                to={`/apps/${published.slug}`}
                className="btn primary"
                target="_blank"
                rel="noreferrer"
              >
                打开应用运行页
              </Link>
              <button className="btn ghost" onClick={onClose}>
                关闭
              </button>
            </div>
            <div className="publish-link">/apps/{published.slug}</div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="modal-head">
              <h2>发布为应用</h2>
              <button type="button" className="btn ghost small" onClick={onClose}>
                关闭
              </button>
            </div>
            <p className="hint">
              发布时会为当前工作流保存版本快照；所有「输入」类节点会自动映射为普通用户的表单字段，「输出展示」节点会作为结果展示。
            </p>
            <label className="field">
              <span>应用标题</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：小红书爆款文案生成器" />
            </label>
            <label className="field">
              <span>应用描述</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="告诉用户这个应用能做什么"
              />
            </label>
            <div className="field-row">
              <label className="field">
                <span>分类</span>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="文本">文本</option>
                  <option value="图像">图像</option>
                  <option value="视频">视频</option>
                  <option value="综合">综合</option>
                  <option value="其他">其他</option>
                </select>
              </label>
              <label className="field">
                <span>访问 slug（可选）</span>
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="自动生成"
                />
              </label>
            </div>
            {error && <div className="form-error">{error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={onClose}>
                取消
              </button>
              <button type="submit" className="btn primary" disabled={busy}>
                {busy ? '发布中…' : '发布应用'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
