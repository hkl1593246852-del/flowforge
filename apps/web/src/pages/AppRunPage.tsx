import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { AppRecord, AppRun } from '@wf/shared';
import { api, ApiError, streamRunEvents } from '../lib/api';
import { useEditorStore } from '../lib/editorStore';
import RenderValue from '../lib/RenderValue';

const RUN_STATUS_LABELS: Record<string, string> = {
  queued: '排队中',
  running: '运行中',
  succeeded: '运行成功',
  failed: '运行失败',
  canceled: '已取消',
};

export default function AppRunPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const abortRef = useRef<AbortController | null>(null);

  const [app, setApp] = useState<AppRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [myRuns, setMyRuns] = useState<AppRun[]>([]);
  const [remixing, setRemixing] = useState(false);

  const runId = useEditorStore((s) => s.runId);
  const runStatus = useEditorStore((s) => s.runStatus);
  const runError = useEditorStore((s) => s.runError);
  const results = useEditorStore((s) => s.results);
  const clearRun = useEditorStore((s) => s.clearRun);
  const beginRun = useEditorStore((s) => s.beginRun);
  const applyEvent = useEditorStore((s) => s.applyEvent);
  const setRunError = useEditorStore((s) => s.setRunError);

  async function loadRuns(appSlug: string) {
    try {
      const res = await api.listAppRuns(appSlug);
      setMyRuns(res.runs);
    } catch {
      // history is non-critical
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!slug) return;
      setLoading(true);
      setLoadError(null);
      clearRun();
      try {
        const appData = await api.getApp(slug);
        if (cancelled) return;
        setApp(appData);
        const initial: Record<string, string> = {};
        for (const field of appData.inputSchema?.fields ?? []) {
          initial[field.key] = field.default ?? '';
        }
        setValues(initial);
        void loadRuns(slug);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof ApiError ? err.message : '加载应用失败');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!slug || !app) return;
    setFormError(null);
    for (const field of app.inputSchema?.fields ?? []) {
      if (field.required && !(values[field.key] ?? '').trim()) {
        setFormError(`请填写「${field.label}」`);
        return;
      }
    }
    setSubmitting(true);
    clearRun();
    try {
      const res = await api.runApp(slug, values);
      beginRun(res.run.id);
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      void streamRunEvents(
        res.run.id,
        (event) => {
          applyEvent(event);
          if (['run.succeeded', 'run.failed', 'run.canceled'].includes(event.type)) {
            window.setTimeout(() => void loadRuns(slug), 300);
          }
        },
        ac.signal,
      ).catch((err: any) => {
        if (err?.name === 'AbortError') return;
        if (String(err?.message).toLowerCase().includes('abort')) return;
        setRunError(err instanceof Error ? err.message : '订阅运行事件失败');
      });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '运行失败');
    } finally {
      setSubmitting(false);
    }
  }

  async function cancel() {
    if (!runId) return;
    try {
      await api.cancelRun(runId);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '取消失败');
    }
  }

  async function remix() {
    if (!slug) return;
    setRemixing(true);
    try {
      const wf = await api.remixApp(slug);
      navigate(`/workflows/${wf.id}`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '复制失败');
      setRemixing(false);
    }
  }

  if (loading) {
    return (
      <div className="center-screen">
        <div className="spinner" />
      </div>
    );
  }

  if (loadError || !app) {
    return (
      <div className="center-screen column">
        <div className="form-error">{loadError ?? '应用不存在'}</div>
        <Link to="/market" className="btn primary">
          返回应用市场
        </Link>
      </div>
    );
  }

  const running = runStatus === 'running' || runStatus === 'queued';

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark small">⚡</span>
          <span className="brand-name">FlowForge</span>
          <span className="tag">应用</span>
        </div>
        <nav className="topnav">
          <Link to="/" className="nav-item">
            我的工作流
          </Link>
          <Link to="/market" className="nav-item">
            应用市场
          </Link>
          <Link to="/custom-nodes" className="nav-item">
            自定义节点
          </Link>
        </nav>
        <div className="user-box">
          <Link to="/market" className="btn ghost small">
            ← 返回市场
          </Link>
        </div>
      </header>

      <main className="content app-page">
        <div className="app-run-grid">
          <section className="panel-card app-info">
            <div className="app-info-badges">
              {app.category && <span className="badge neutral">{app.category}</span>}
              <span className="badge neutral">{app.runCount} 次运行</span>
            </div>
            <h1>{app.title}</h1>
            <p className="muted">{app.description || '暂无描述'}</p>
            {app.tags.length > 0 && (
              <div className="tag-row">
                {app.tags.map((t) => (
                  <span className="badge neutral" key={t}>
                    #{t}
                  </span>
                ))}
              </div>
            )}
            <div className="app-info-actions">
              <button className="btn secondary small" onClick={() => void remix()} disabled={remixing}>
                {remixing ? '复制中…' : 'Remix 到我的工作流'}
              </button>
            </div>
            <p className="hint small">
              这个应用由节点工作流编排而成。填写右侧表单即可直接运行，查看结果。
            </p>
          </section>

          <section className="panel-card">
            <h2>运行应用</h2>
            <form onSubmit={submit}>
              {(app.inputSchema?.fields ?? []).length === 0 && (
                <p className="hint">该应用没有需要填写的输入参数，直接点击运行即可。</p>
              )}
              {(app.inputSchema?.fields ?? []).map((field) => (
                <label className="field" key={field.key}>
                  <span>
                    {field.label}
                    {field.required ? ' *' : ''}
                  </span>
                  {field.type === 'textarea' ? (
                    <textarea
                      rows={4}
                      value={values[field.key] ?? ''}
                      placeholder={field.placeholder}
                      onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
                    />
                  ) : (
                    <input
                      type="text"
                      value={values[field.key] ?? ''}
                      placeholder={
                        field.placeholder ?? (field.type === 'url' ? 'https://…' : undefined)
                      }
                      onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
                    />
                  )}
                </label>
              ))}
              {formError && <div className="form-error">{formError}</div>}
              <button className="btn primary block" type="submit" disabled={submitting || running}>
                {submitting ? '提交中…' : running ? '运行中…' : '▶ 运行应用'}
              </button>
            </form>
          </section>
        </div>

        {(runId || runStatus || runError) && (
          <section className="panel-card run-result-section">
            <div className="run-result-head">
              <h2>运行结果</h2>
              <div className="run-status-wrap">
                <span className={`run-status-pill status-${runStatus ?? 'idle'}`}>
                  {runStatus ? RUN_STATUS_LABELS[runStatus] ?? runStatus : '未运行'}
                </span>
                {running && (
                  <button className="btn danger small" onClick={() => void cancel()}>
                    取消运行
                  </button>
                )}
              </div>
            </div>
            {runError && <div className="form-error">{runError}</div>}
            {results.length === 0 && !runError && (
              <p className="hint small">
                {running
                  ? '正在执行应用，结果将实时显示…'
                  : runStatus === 'succeeded'
                    ? '运行成功，但没有可展示的输出结果。'
                    : '等待运行结果…'}
              </p>
            )}
            {results.map((item) => (
              <div className="result-card" key={item.nodeId}>
                <div className="result-card-head">
                  <span>{item.label}</span>
                  <span className="run-id">{item.nodeId}</span>
                </div>
                <div className="result-card-body">
                  <RenderValue value={item.value} />
                </div>
              </div>
            ))}
          </section>
        )}

        <section className="panel-card run-result-section">
          <h2>我的运行记录</h2>
          {myRuns.length === 0 ? (
            <p className="hint small">暂无运行记录。</p>
          ) : (
            <div className="run-history">
              {myRuns.map((r) => (
                <div className="run-history-row" key={r.id}>
                  <span className={`run-status-pill status-${r.status}`}>
                    {RUN_STATUS_LABELS[r.status] ?? r.status}
                  </span>
                  <span className="muted small-text">
                    {new Date(r.createdAt).toLocaleString('zh-CN')}
                  </span>
                  <span className="run-id">run {r.workflowRunId?.slice(0, 8) ?? '—'}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
