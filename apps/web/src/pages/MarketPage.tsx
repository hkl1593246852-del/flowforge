import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AppRecord } from '@wf/shared';
import { api, ApiError } from '../lib/api';

const CATEGORIES = ['全部', '文本', '图像', '视频', '综合', '其他'];

export default function MarketPage() {
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('全部');

  async function load(q = query, cat = category) {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listApps({
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(cat !== '全部' ? { category: cat } : {}),
      });
      setApps(res.apps);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '加载应用市场失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load('', '全部');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark small">⚡</span>
          <span className="brand-name">FlowForge</span>
          <span className="tag">应用市场</span>
        </div>
        <nav className="topnav">
          <Link to="/" className="nav-item">
            我的工作流
          </Link>
          <Link to="/market" className="nav-item active">
            应用市场
          </Link>
          <Link to="/custom-nodes" className="nav-item">
            自定义节点
          </Link>
        </nav>
        <div className="user-box">
          <Link to="/" className="btn ghost small">
            返回工作台
          </Link>
        </div>
      </header>

      <main className="content">
        <div className="content-head">
          <div>
            <h1>应用市场</h1>
            <p className="muted">直接把别人编排好的 AI 工作流当应用来用，无需接触节点。</p>
          </div>
        </div>

        <div className="market-toolbar">
          <form
            className="search-form"
            onSubmit={(e) => {
              e.preventDefault();
              void load();
            }}
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索应用标题或描述…"
            />
            <button className="btn secondary" type="submit">
              搜索
            </button>
          </form>
          <div className="category-tabs">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                className={`category-tab ${category === cat ? 'active' : ''}`}
                onClick={() => {
                  setCategory(cat);
                  void load(query, cat);
                }}
              >
                {cat}
              </button>
            ))}
          </div>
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
        ) : apps.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">🛍️</div>
            <h3>暂无公开应用</h3>
            <p className="muted">
              在画布编辑器中完成工作流并点击「发布为应用」，它就会出现在这里。
            </p>
            <Link to="/" className="btn primary">
              去创建应用
            </Link>
          </div>
        ) : (
          <div className="wf-grid">
            {apps.map((app) => (
              <Link key={app.id} to={`/apps/${app.slug}`} className="wf-card app-card">
                <div className="wf-card-top">
                  <span className="wf-card-icon">🚀</span>
                  <span className="wf-card-title">{app.title}</span>
                </div>
                <div className="app-card-badges">
                  {app.category && <span className="badge neutral">{app.category}</span>}
                  <span className="badge neutral">{app.runCount} 次运行</span>
                </div>
                <p className="wf-card-desc">{app.description || '暂无描述'}</p>
                <div className="wf-card-actions">
                  <span className="link-like">立即使用 →</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
