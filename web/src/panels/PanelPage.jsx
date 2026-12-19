import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../App';
import { GET } from '../lib/api';
import { Logo, Icons, toast } from '../components/ui';
import DashboardTab from './tabs/DashboardTab';
import MatchesTab from './tabs/MatchesTab';
import OpsTab from './tabs/OpsTab';
import UsersTab from './tabs/UsersTab';
import ReferralsTab from './tabs/ReferralsTab';
import SettingsTab from './tabs/SettingsTab';

const ADMIN_TABS = [
  { id: 'dash', label: 'Dashboard', icon: Icons.chart },
  { id: 'matches', label: 'Matches', icon: Icons.trophy },
  { id: 'deposits', label: 'Deposits', icon: Icons.wallet },
  { id: 'withdrawals', label: 'Withdrawals', icon: Icons.bolt },
  { id: 'users', label: 'Users', icon: Icons.users },
  { id: 'referrals', label: 'Referrals', icon: Icons.gift },
  { id: 'settings', label: 'Settings', icon: Icons.layers }
];

const OWNER_TABS = [
  { id: 'dash', label: 'Overview', icon: Icons.chart },
  { id: 'users', label: 'Users & Coins', icon: Icons.users },
  { id: 'matches', label: 'Matches', icon: Icons.trophy },
  { id: 'deposits', label: 'Deposits', icon: Icons.wallet },
  { id: 'withdrawals', label: 'Withdrawals', icon: Icons.bolt },
  { id: 'referrals', label: 'Referrals', icon: Icons.gift },
  { id: 'admins', label: 'Admins', icon: Icons.crown },
  { id: 'audit', label: 'Audit Log', icon: Icons.book },
  { id: 'settings', label: 'Settings', icon: Icons.layers }
];

export default function PanelPage() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [tab, setTab] = useState('dash');
  const [settings, setSettings] = useState(null);
  const isOwner = user.role === 'owner';
  const tabs = isOwner ? OWNER_TABS : ADMIN_TABS;

  const loadSettings = useCallback(() => GET('/admin/settings').then(setSettings).catch((e) => toast(e.message, 'err')), []);
  useEffect(() => { if (user.role !== 'user') loadSettings(); }, [loadSettings,user.role]);

  if (user.role !== 'admin' && user.role !== 'owner') {
    return (
      <div className="center-screen">
        <Icons.shield style={{ width: 50, height: 50, color: 'var(--red)' }} />
        <div className="gold" style={{ fontWeight: 800 }}>Access denied — panel is for admin/owner only.</div>
        <button className="btn btn-outline" onClick={() => nav('/')}>Back to App</button>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-top">
        <div className="panel-brand">
          <Logo src={settings?.site_logo_url} size={34} />
          <div>
            {(settings?.site_name || 'TOSS KING')}
            <div className="small muted" style={{ fontWeight: 700, letterSpacing: 1 }}>{isOwner ? 'OWNER PANEL' : 'ADMIN PANEL'}</div>
          </div>
        </div>
        <div className="flex">
          <span className={'chip ' + (isOwner ? 'gold' : 'blue')}><Icons.crown style={{ width: 12, height: 12 }} /> {user.username}</span>
          <button className="btn btn-dark btn-sm" onClick={() => nav('/')}>App</button>
          <button aria-label="Logout" className="btn btn-dark btn-sm" onClick={logout}><Icons.logout style={{ width: 14, height: 14 }} /></button>
        </div>
      </div>

      <div className="panel-tabs">
        {tabs.map((t) => (
          <button key={t.id} className={'ptab' + (tab === t.id ? ' active' : '')} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="panel-body">
        {tab === 'dash' && <DashboardTab isOwner={isOwner} />}
        {tab === 'matches' && <MatchesTab />}
        {tab === 'deposits' && <OpsTab kind="deposits" />}
        {tab === 'withdrawals' && <OpsTab kind="withdrawals" />}
        {tab === 'users' && <UsersTab isOwner={isOwner} />}
        {tab === 'referrals' && <ReferralsTab />}
        {tab === 'admins' && isOwner && <UsersTab isOwner adminsOnly />}
        {tab === 'audit' && isOwner && <AuditList />}
        {tab === 'settings' && <SettingsTab settings={settings} reload={loadSettings} isOwner={isOwner} />}
      </div>
    </div>
  );
}

export function AuditList() {
  const [rows, setRows] = useState(null);
  useEffect(() => { GET('/owner/audit').then(setRows).catch((e) => toast(e.message, 'err')); }, []);
  if (!rows) return <div className="center-screen"><div className="spin" /></div>;
  return (
    <div className="tbl-wrap">
      <table className="ptable">
        <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="muted small">{new Date(r.createdAt).toLocaleString('en-IN')}</td>
              <td><b>{r.actor}</b></td>
              <td><span className="chip gold">{r.action}</span></td>
              <td>{r.target}</td>
              <td className="muted small">{r.details}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={5} className="empty">No actions yet</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
