import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { POST, GET } from '../lib/api';
import { REF_KEY } from '../lib/mock/mockDb';
import { useAuth } from '../App';
import { Logo, toast, Icons } from '../components/ui';
import { copyText } from '../lib/format';

export default function LoginPage() {
  const nav = useNavigate();
  const { setUser } = useAuth();
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(null);
  const ref = localStorage.getItem(REF_KEY) || '';

  useEffect(() => { GET('/settings').then(setSettings).catch(() => {}); }, []);

  const go = async (e) => {
    e.preventDefault();
    if (!username || !password) return toast('Enter username and password', 'err');
    setBusy(true);
    try {
      const res = await POST('/auth/login', { username: username.trim(), password });
      setUser(res.user);
      toast('Welcome back, ' + res.user.username + '!', 'ok');
      const u = res.user;
      if (u.mustChangePassword || !u.hasWithdrawalPassword || !u.tcAccepted) nav('/onboarding');
      else if (u.role === 'admin' || u.role === 'owner') nav('/panel');
      else nav('/');
    } catch (err) {
      toast(err.message, 'err');
    } finally { setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <Logo src={settings?.site_logo_url} />
      <div className="site-name">{settings?.site_name || 'TOSS KING'}</div>
      <div className="login-sub">Official Toss Betting Platform — 18+ only, play responsibly</div>

      <div className="login-card card gold">
        {ref && (
          <div className="ref-chip">
            <Icons.gift style={{ width: 16, height: 16 }} />
            Referral code: <b>{ref}</b>
            <button className="link" onClick={() => copyText(ref).then(() => toast('Referral code copied', 'ok'))} title="Copy">
              <Icons.copy style={{ width: 14, height: 14 }} />
            </button>
          </div>
        )}
        <form onSubmit={go}>
          <div className="field">
            <label>User ID</label>
            <input value={username} onChange={(e) => setU(e.target.value)} placeholder="Your game ID" autoCapitalize="none" autoComplete="username" />
          </div>
          <div className="field">
            <label>Password</label>
            <input type="password" value={password} onChange={(e) => setP(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
          </div>
          <button className="btn" disabled={busy} type="submit">
            {busy ? 'Logging in…' : 'Login'}
          </button>
        </form>

        <div className="divider">Don&apos;t have an ID?</div>
        <a className="btn btn-outline" href={settings?.telegram_id_url || '#'} target="_blank" rel="noreferrer">
          <Icons.tg /> Get ID from Telegram
        </a>
        <div className="login-note">
          New IDs are issued only from our official Telegram.
          {ref ? <> Tell us code <b className="gold">{ref}</b> when you ask for your ID.</> : null}
          <br />By logging in you accept our <Link to="/terms">Rules &amp; Terms</Link>.
        </div>
      </div>

      <div className="login-note" style={{ marginTop: 18 }}>
        <Icons.shield style={{ width: 13, height: 13, verticalAlign: -2, color: 'var(--gold)' }} /> 100% secure — brute-force protected login, encrypted sessions
      </div>
    </div>
  );
}
