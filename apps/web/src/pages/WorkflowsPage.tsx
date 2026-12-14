import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Workflow } from '@wf/shared';
import { api, ApiError } from '../lib/api';
import type { SessionUser } from '../App';

interface Props {
  user: SessionUser;
  onLogout: () => void | Promise<void>;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function WorkflowsPage({ user, onLogout }: Props) {
  const navigate = useNavigate();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const { workflows } = await api.listWorkflows();
      setWorkflows(workflows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate() {
    setCreating(true);
    setError(null);
    try {
      const wf = await api.createWorkflow('未命名工作流');
      navigate(`/workflows/${wf.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '创建失败');
      setCreating(false);
    }
  }

  async function handleDelete(id: string, title: string) {
    if (!window.confirm(`确定删除工作流「${title}」？此操作不可恢复。`)) return;
    setDeletingId(id);
    try {
      await api.deleteWorkflow(id);
      setWorkflows((list) => list.filter((w) => w.id !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '删除失败');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark small">⚡</span>
          <span className="brand-name">FlowForge</span>
          <span className="tag">M1 节点画布</span>
        </div>
        <nav className="topnav">
          <Link to="/" className="nav-item active">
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
          <span className="user-name" title={user.email}>
            {user.name}
          </span>
          <button className="btn ghost small" onClick={() => void onLogout()}>
            退出
          </button>
        </div>
      </header>

      <main className="content">
        <div className="content-head">
          <div>
            <h1>我的工作流</h1>
            <p className="muted">用节点画布搭建 AI 工作流，连接节点并试运行。</p>
          </div>
          <button className="btn primary" onClick={() => void handleCreate()} disabled={creating}>
            {creating ? '创建中…' : '＋ 新建工作流'}
          </button>
        </div>

        {error && (
          <div className="banner error">
            {error}
            <button className="btn ghost small" onClick={() => void load()}>
              重试
            </button>
          </div>
        )}

        {loading ? (
          <div className="empty">
            <div className="spinner" />
          </div>
        ) : workflows.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">🧩</div>
            <h3>还没有工作流</h3>
            <p className="muted">点击右上角「新建工作流」，创建你的第一个节点流程。</p>
            <button className="btn primary" onClick={() => void handleCreate()} disabled={creating}>
              ＋ 新建工作流
            </button>
          </div>
        ) : (
          <div className="wf-grid">
            {workflows.map((wf) => (
              <Link key={wf.id} to={`/workflows/${wf.id}`} className="wf-card">
                <div className="wf-card-top">
                  <span className="wf-card-icon">◈</span>
                  <span className="wf-card-title">{wf.title}</span>
                </div>
                <p className="wf-card-desc">{wf.description || '暂无描述'}</p>
                <div className="wf-card-meta">
                  <span>{wf.graph?.nodes?.length ?? 0} 个节点</span>
                  <span>{wf.graph?.edges?.length ?? 0} 条连线</span>
                  <span>{formatTime(wf.updatedAt)}</span>
                </div>
                <div className="wf-card-actions">
                  <span className="link-like">打开编辑器 →</span>
                  <button
                    className="btn danger-ghost small"
                    disabled={deletingId === wf.id}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void handleDelete(wf.id, wf.title);
                    }}
                  >
                    {deletingId === wf.id ? '删除中…' : '删除'}
                  </button>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
