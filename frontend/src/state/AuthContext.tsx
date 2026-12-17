import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, errMsg, session, setUnauthorizedHandler } from '../services/api';
import { authApi } from '../services/endpoints';
import type { CompanyMembership, UserInfo } from '../types';

type Theme = 'light' | 'dark';

interface AuthContextValue {
  user: UserInfo | null;
  loading: boolean;
  theme: Theme;
  toggleTheme: () => void;
  login: (email: string, password: string) => Promise<UserInfo>;
  logout: () => Promise<void>;
  switchCompany: (companyId: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  activeCompany: CompanyMembership | null;
  isSuperAdmin: boolean;
  hasPerm: (...keys: string[]) => boolean;
  hasAnyPerm: (...keys: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyTheme(t: Theme) {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('uniask-theme', t); } catch { /* ignore */ }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<Theme>(() => ((localStorage.getItem('uniask-theme') as Theme) || 'light'));

  useEffect(() => { applyTheme(theme); }, [theme]);

  const clearAuth = useCallback(() => {
    session.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => clearAuth());
    return () => setUnauthorizedHandler(null as any);
  }, [clearAuth]);

  // Boot: restore session
  useEffect(() => {
    (async () => {
      if (!session.access) { setLoading(false); return; }
      try {
        const me = await authApi.me();
        setUser(me);
        // Ensure a valid active company context
        const ids = me.companies.map(c => c.companyId);
        if (!me.isSuperAdmin) {
          if (!session.company || !ids.includes(session.company)) {
            const pick = me.activeCompanyId && ids.includes(me.activeCompanyId) ? me.activeCompanyId : ids[0];
            if (pick) { session.company = pick; const refreshed = await authApi.me(); setUser(refreshed); }
            else session.company = '';
          }
        } else if (session.company && !ids.includes(session.company) && me.activeCompanyId !== session.company) {
          // Super admin may keep any company context; backend authorizes it.
          session.company = me.activeCompanyId || session.company;
        }
      } catch {
        clearAuth();
      } finally {
        setLoading(false);
      }
    })();
  }, [clearAuth]);

  const login = useCallback(async (email: string, password: string) => {
    let res;
    try {
      res = await authApi.login(email.trim(), password);
    } catch (e) {
      throw new Error(errMsg(e));
    }
    session.access = res.accessToken;
    session.refresh = res.refreshToken;
    const targetCompany = res.user.activeCompanyId || res.user.companies[0]?.companyId || '';
    session.company = targetCompany;
    // Re-read /me so permissions reflect the active company
    let me = res.user;
    try {
      me = await api<UserInfo>('/api/auth/me', { companyId: targetCompany || undefined });
    } catch { /* fall back to login payload */ }
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    const rt = session.refresh;
    if (rt) await authApi.logout(rt);
    clearAuth();
  }, [clearAuth]);

  const refreshUser = useCallback(async () => {
    const me = await authApi.me();
    setUser(me);
  }, []);

  const switchCompany = useCallback(async (companyId: string) => {
    session.company = companyId;
    // Backend resolves the role + permissions for the new active company context.
    const me = await api<UserInfo>('/api/auth/me', { companyId: companyId || undefined });
    setUser(me);
  }, []);

  const toggleTheme = useCallback(() => setTheme(t => (t === 'light' ? 'dark' : 'light')), []);

  const activeCompany = useMemo(() => {
    if (!user) return null;
    const cid = session.company;
    return user.companies.find(c => c.companyId === cid) || null;
  }, [user]);

  const isSuperAdmin = !!user?.isSuperAdmin;

  const hasPerm = useCallback((...keys: string[]) => {
    if (!user) return false;
    if (user.isSuperAdmin) return true;
    return keys.every(k => user.permissions.includes(k));
  }, [user]);

  const hasAnyPerm = useCallback((...keys: string[]) => {
    if (!user) return false;
    if (user.isSuperAdmin) return true;
    return keys.some(k => user.permissions.includes(k));
  }, [user]);

  const value: AuthContextValue = {
    user, loading, theme, toggleTheme, login, logout, switchCompany, refreshUser,
    activeCompany, isSuperAdmin, hasPerm, hasAnyPerm,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
