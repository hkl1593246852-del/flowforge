import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { NodePackage } from '@wf/shared';
import { api, ApiError } from '../lib/api';

const EXAMPLE_MANIFEST = JSON.stringify(
  {
    name: 'my-tools',
    version: '1.0.0',
    description: '示例自定义节点包',
    nodes: [
      {
        id: 'echo',
        title: 'HTTP Echo',
        description: 'POST 文本并返回结果',
        category: 'transform',
        inputs: [{ name: 'text', type: 'text', title: '输入文本', required: true }],
        outputs: [{ name: 'text', type: 'text', title: '返回文本' }],
        params: [],
        runtime: {
          type: 'http',
          url: 'https://httpbin.org/anything',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          bodyTemplate: { text: '{{inputs.text}}' },
          responseMap: { text: 'json.text' },
          timeoutMs: 30000,
        },
      },
    ],
  },
  null,
  2,
);

const STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  pending_review: '待审核',
  published: '已发布',
  disabled: '已停用',
};

export default function CustomNodesPage() {
  const [packages, setPackages] = useState<NodePackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState('my-tools');
  const [version, setVersion] = useState('1.0.0');
  const [description, setDescription] = useState('我的自定义节点包');
  const [manifestText, setManifestText] = useState(EXAMPLE_MANIFEST);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listNodePackages();
      setPackages(res.packages);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '加载节点包失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function notify(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 4000);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    let parsed: any;
    try {
      parsed = JSON.parse(manifestText);
    } catch {
      setError('节点定义 JSON 解析失败，请检查格式');
      return;
    }
    if (!parsed.name && name.trim()) parsed.name = name.trim();
    if (!parsed.version && version.trim()) parsed.version = version.trim();
    if (!parsed.description && description.trim()) parsed.description = description.trim();
    setBusy(true);
    try {
      const res = await api.createNodePackage(parsed);
      notify(`节点包「${res.package.name}」创建成功，点击「发布」后节点即可在画布中使用。`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '创建节点包失败');
    } finally {
      setBusy(false);
    }
  }

  async function action(fn: () => Promise<unknown>, successMsg: string) {
    setError(null);
    try {
      await fn();
      notify(successMsg);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '操作失败');
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark small">⚡</span>
          <span className="brand-name">FlowForge</span>
          <span className="tag">自定义节点</span>
        </div>
        <nav className="topnav">
          <Link to="/" className="nav-item">
            我的工作流
          </Link>
          <Link to="/market" className="nav-item">
            应用市场
          </Link>
          <Link to="/custom-nodes" className="nav-item active">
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
            <h1>自定义节点</h1>
            <p className="muted">
              通过声明式 HTTP 节点清单扩展节点库：配置请求 URL、请求体模板与响应字段映射，发布后即可在画布节点库中使用。
            </p>
          </div>
        </div>

        {notice && <div className="banner success">{notice}</div>}
        {error && <div className="banner error">{error}</div>}

        <div className="custom-grid">
          <form className="panel-card" onSubmit={handleCreate}>
            <h2>新建节点包</h2>
            <div className="field-row">
              <label className="field">
                <span>名称</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="my-tools" />
              </label>
              <label className="field">
                <span>版本</span>
                <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.0.0" />
              </label>
            </div>
            <label className="field">
              <span>描述</span>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="节点包描述"
              />
            </label>
            <label className="field">
              <span>节点定义清单（JSON）</span>
              <textarea
                className="code-area"
                rows={20}
                value={manifestText}
                onChange={(e) => setManifestText(e.target.value)}
                spellCheck={false}
              />
            </label>
            <div className="hint small">
              模板变量：<code>{'{{inputs.端口名}}'}</code>、<code>{'{{params.参数名}}'}</code>；
              responseMap 使用点路径（如 <code>json.text</code>）从响应 JSON 中提取输出端口。
              生产环境默认仅允许 https 且拦截内网地址；本地联调可设置 <code>ALLOW_PRIVATE_NODE_URLS=true</code>。
            </div>
            <button className="btn primary block" type="submit" disabled={busy}>
              {busy ? '创建中…' : '创建节点包'}
            </button>
          </form>

          <div className="panel-card">
            <h2>我的节点包</h2>
            {loading ? (
              <div className="empty compact">
                <div className="spinner" />
              </div>
            ) : packages.length === 0 ? (
              <p className="hint">还没有节点包，在左侧填写清单创建第一个吧。</p>
            ) : (
              packages.map((pkg) => (
                <div className="package-card" key={pkg.id}>
                  <div className="package-head">
                    <div>
                      <strong>{pkg.name}</strong>
                      <span className="muted small-text"> v{pkg.version}</span>
                    </div>
                    <span className={`badge ${pkg.status === 'published' ? 'ok' : pkg.status === 'disabled' ? 'bad' : 'neutral'}`}>
                      {STATUS_LABELS[pkg.status] ?? pkg.status}
                    </span>
                  </div>
                  {pkg.description && <p className="hint small">{pkg.description}</p>}
                  <div className="package-actions">
                    {pkg.status !== 'published' && (
                      <button
                        className="btn primary small"
                        onClick={() =>
                          void action(
                            () => api.publishNodePackage(pkg.id),
                            `节点包「${pkg.name}」已发布，可在画布节点库中使用`,
                          )
                        }
                      >
                        发布
                      </button>
                    )}
                    {pkg.status === 'published' && (
                      <button
                        className="btn secondary small"
                        onClick={() =>
                          void action(
                            () => api.disableNodePackage(pkg.id),
                            `节点包「${pkg.name}」已停用`,
                          )
                        }
                      >
                        停用
                      </button>
                    )}
                    <button
                      className="btn danger small"
                      onClick={() => {
                        if (!window.confirm(`确定删除节点包「${pkg.name}」？`)) return;
                        void action(
                          () => api.deleteNodePackage(pkg.id),
                          `节点包「${pkg.name}」已删除`,
                        );
                      }}
                    >
                      删除
                    </button>
                  </div>
                  {pkg.manifest?.nodeCount ? (
                    <div className="hint small">包含 {String(pkg.manifest.nodeCount)} 个节点</div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
