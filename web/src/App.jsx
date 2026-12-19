import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { GET, token } from './lib/api';
import { REF_KEY } from './lib/mock/mockDb';
import { ToastProvider, Icons } from './components/ui';

import LoginPage from './pages/LoginPage';
import OnboardingPage from './pages/OnboardingPage';
import HomePage from './pages/HomePage';
import WalletPage from './pages/WalletPage';
import BetsPage from './pages/BetsPage';
import PassbookPage from './pages/PassbookPage';
import ProfilePage from './pages/ProfilePage';
import TermsPage from './pages/TermsPage';
import PanelPage from './panels/PanelPage';

/* ---------- auth context ---------- */
const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function Guard({ children }) {
  const { user, ready } = useAuth();
  if (!ready || !user) return <div className="center-screen"><Icons.coin style={{ width: 60, height: 60, color: 'var(--gold)' }} /></div>;
  return children;
}

export function AppShell({ children }) {
  return (
    <div className="app-shell">
      {children}
      <BottomNav />
    </div>
  );
}

function BottomNav() {
  const loc = useLocation();
  const nav = useNavigate();
  const { user } = useAuth();
  if (!user || loc.pathname.startsWith('/panel')) return null;
  const items = [
    { to: '/', icon: Icons.home, label: 'Home' },
    { to: '/bets', icon: Icons.ticket, label: 'Bets' },
    { center: true },
    { to: '/passbook', icon: Icons.book, label: 'Passbook' },
    { to: '/profile', icon: Icons.user, label: 'Profile' }
  ];
  return (
    <nav className="bottomnav">
      <div className="bn-inner">
        {items.map((it, i) =>
          it.center ? (
            <div key={i} className="bn-center">
              <button className="bn-crown" onClick={() => nav('/wallet')} aria-label="Wallet">
                <Icons.crown />
              </button>
              <div className="bn-item" style={{ paddingTop: 30 }}><Icons.wallet /><span>Wallet</span></div>
            </div>
          ) : (
            <button key={i} className={'bn-item' + (loc.pathname === it.to ? ' active' : '')} onClick={() => nav(it.to)}>
              <it.icon />
              <span>{it.label}</span>
            </button>
          )
        )}
      </div>
    </nav>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();

  const refreshMe = useCallback(async () => {
    if (!token.get()) { setUser(null); return null; }
    try {
      const me = await GET('/me');
      setUser(me);
      return me;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => { refreshMe().finally(() => setReady(true)); }, [refreshMe]);

  /* capture referral code from landing URL */
  useEffect(() => {
    const ref = new URLSearchParams(loc.search).get('ref');
    if (ref && /^[A-Za-z0-9_-]{2,20}$/.test(ref)) localStorage.setItem(REF_KEY, ref.toUpperCase());
  }, [loc.search]);

  /* routing guards */
  useEffect(() => {
    if (!ready) return;
    const pub = loc.pathname === '/login' || loc.pathname === '/terms';
    if (!user && !pub) nav('/login', { replace: true });
    if (user && loc.pathname === '/login') {
      const onboard = user.mustChangePassword || !user.hasWithdrawalPassword || !user.tcAccepted;
      if (onboard && user.role === 'user') nav('/onboarding', { replace: true });
      else if (onboard && user.role !== 'user') nav('/onboarding', { replace: true });
      else if (user.role === 'owner' || user.role === 'admin') nav('/panel', { replace: true });
      else nav('/', { replace: true });
    }
    if (user) {
      const onboard = user.mustChangePassword || !user.hasWithdrawalPassword || !user.tcAccepted;
      if (onboard && loc.pathname !== '/onboarding' && loc.pathname !== '/terms') nav('/onboarding', { replace: true });
      if (!onboard && loc.pathname === '/onboarding') nav(user.role === 'owner' || user.role === 'admin' ? '/panel' : '/', { replace: true });
    }
  }, [user, ready, loc.pathname, loc.search, nav]);

  const logout = useCallback(() => {
    token.clear();
    setUser(null);
    nav('/login', { replace: true });
  }, [nav]);

  return (
    <AuthCtx.Provider value={{ user, setUser, refreshMe, logout, ready }}>
      <ToastProvider>
      {!ready ? (
        <div className="center-screen"><Icons.coin style={{ width: 60, height: 60, color: 'var(--gold)' }} /></div>
      ) : (
        <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/onboarding" element={<Guard><OnboardingPage /></Guard>} />
            <Route path="/" element={<Guard><HomePage /></Guard>} />
            <Route path="/wallet" element={<Guard><WalletPage /></Guard>} />
            <Route path="/bets" element={<Guard><BetsPage /></Guard>} />
            <Route path="/passbook" element={<Guard><PassbookPage /></Guard>} />
            <Route path="/profile" element={<Guard><ProfilePage /></Guard>} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/panel" element={<Guard><PanelPage /></Guard>} />
            <Route path="/admin" element={<Navigate to="/panel" replace />} />
            <Route path="/owner" element={<Navigate to="/panel" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </ToastProvider>
    </AuthCtx.Provider>
  );
}
