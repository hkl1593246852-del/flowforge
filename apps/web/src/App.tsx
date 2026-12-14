import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  AUTH_MODE,
  clearDevUser,
  getSupabase,
  loadDevUser,
  type DevUser,
} from './lib/auth';
import { api } from './lib/api';
import LoginPage from './pages/LoginPage';
import WorkflowsPage from './pages/WorkflowsPage';
import MarketPage from './pages/MarketPage';
import CustomNodesPage from './pages/CustomNodesPage';
import AppRunPage from './pages/AppRunPage';
import EditorPage from './features/canvas/EditorPage';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function init() {
      if (AUTH_MODE === 'dev') {
        const dev = loadDevUser();
        if (active) setUser(dev ? { id: dev.id, email: dev.email, name: dev.name } : null);
        if (active) setLoading(false);
        return;
      }
      const supabase = getSupabase();
      if (!supabase) {
        if (active) setLoading(false);
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (active) {
        setUser(
          data.session?.user
            ? {
                id: data.session.user.id,
                email: data.session.user.email ?? '',
                name:
                  (data.session.user.user_metadata?.full_name as string | undefined) ??
                  (data.session.user.email ?? '用户').split('@')[0],
              }
            : null,
        );
        setLoading(false);
      }
      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        setUser(
          session?.user
            ? {
                id: session.user.id,
                email: session.user.email ?? '',
                name:
                  (session.user.user_metadata?.full_name as string | undefined) ??
                  (session.user.email ?? '用户').split('@')[0],
              }
            : null,
        );
      });
      return () => sub.subscription.unsubscribe();
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(devUser: DevUser) {
    setUser({ id: devUser.id, email: devUser.email, name: devUser.name });
    try {
      await api.updateMe({ displayName: devUser.name });
    } catch {
      // profile display name sync is best-effort
    }
  }

  async function handleLogout() {
    if (AUTH_MODE === 'dev') {
      clearDevUser();
    } else {
      await getSupabase()?.auth.signOut();
    }
    setUser(null);
  }

  if (loading) {
    return (
      <div className="center-screen">
        <div className="spinner" />
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/" replace /> : <LoginPage onLogin={handleLogin} />}
      />
      <Route
        path="/"
        element={user ? <WorkflowsPage user={user} onLogout={handleLogout} /> : <Navigate to="/login" replace />}
      />
      <Route
        path="/workflows/:id"
        element={user ? <EditorPage user={user} /> : <Navigate to="/login" replace />}
      />
      <Route
        path="/market"
        element={user ? <MarketPage /> : <Navigate to="/login" replace />}
      />
      <Route
        path="/custom-nodes"
        element={user ? <CustomNodesPage /> : <Navigate to="/login" replace />}
      />
      <Route
        path="/apps/:slug"
        element={user ? <AppRunPage /> : <Navigate to="/login" replace />}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
