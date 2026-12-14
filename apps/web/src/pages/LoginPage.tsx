import { useState } from 'react';
import { AUTH_MODE, getSupabase, makeDevUser, saveDevUser, type DevUser } from '../lib/auth';

interface Props {
  onLogin: (user: DevUser) => void | Promise<void>;
}

export default function LoginPage({ onLogin }: Props) {
  const [email, setEmail] = useState('demo@dev.local');
  const [name, setName] = useState('体验用户');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitDev(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError('请输入邮箱');
      return;
    }
    const devUser = makeDevUser(email, name);
    saveDevUser(devUser);
    await onLogin(devUser);
  }

  async function submitSupabase(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = getSupabase();
    if (!supabase) {
      setError('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 未配置');
      return;
    }
    if (!email.trim() || !password) {
      setError('请输入邮箱与密码');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() || email.split('@')[0] } },
        });
        if (err) throw err;
        if (!data.session) {
          setError('注册成功，请查收邮箱完成验证后再登录。');
          setMode('signin');
          return;
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) throw err;
      }
    } catch (err: any) {
      setError(err?.message ?? '认证失败');
    } finally {
      setBusy(false);
    }
  }

  if (AUTH_MODE === 'dev') {
    return (
      <div className="login-bg">
        <form className="login-card" onSubmit={submitDev}>
          <div className="brand-mark">⚡</div>
          <h1>FlowForge</h1>
          <p className="muted">AI 工作流节点平台 · M0/M1 演示（开发模式）</p>
          <label className="field">
            <span>邮箱</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="username"
            />
          </label>
          <label className="field">
            <span>显示名称</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="你的昵称" />
          </label>
          {error && <div className="form-error">{error}</div>}
          <button className="btn primary block" type="submit">
            进入工作台
          </button>
          <p className="hint">
            开发模式使用本地身份 + 内存存储，无需 Supabase；后端设置 AUTH_MODE=supabase + STORE=supabase 即可切换正式认证。
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="login-bg">
      <form className="login-card" onSubmit={submitSupabase}>
        <div className="brand-mark">⚡</div>
        <h1>FlowForge</h1>
        <p className="muted">
          {mode === 'signin' ? '登录你的账号' : '创建新账号'}（Supabase Auth）
        </p>
        <label className="field">
          <span>邮箱</span>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </label>
        {mode === 'signup' && (
          <label className="field">
            <span>显示名称</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="你的昵称" />
          </label>
        )}
        <label className="field">
          <span>密码</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="至少 6 位"
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          />
        </label>
        {error && <div className="form-error">{error}</div>}
        <button className="btn primary block" type="submit" disabled={busy}>
          {busy ? '处理中…' : mode === 'signin' ? '登录' : '注册'}
        </button>
        <button
          className="btn ghost block"
          type="button"
          onClick={() => {
            setError(null);
            setMode(mode === 'signin' ? 'signup' : 'signin');
          }}
        >
          {mode === 'signin' ? '没有账号？去注册' : '已有账号？去登录'}
        </button>
      </form>
    </div>
  );
}
