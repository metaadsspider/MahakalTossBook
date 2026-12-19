import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../App';
import { GET } from '../lib/api';
import { Logo, Icons, toast } from '../components/ui';
import {bookName,recoveryContact} from '../lib/brand';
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
  const { user, logout, setBrand, brand } = useAuth();
  const nav = useNavigate();
  const [tab, setTab] = useState('dash');
  const [settings, setSettings] = useState(null);
  const isOwner = user.role === 'owner';
  const tabs = isOwner ? OWNER_TABS : ADMIN_TABS;

  const loadSettings = useCallback(async (saved) => {
    try {
      const next=saved || await GET('/admin/settings');
      setSettings(next);
      setBrand(next);
    } catch(e) { toast(e.message,'err'); }
  }, [setBrand]);
  const select = id => { setTab(id); window.scrollTo(0,0); };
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
          <Logo src={(settings||brand)?.site_logo_url} size={46} />
          <div>
            {bookName(settings||brand)}
            <div className="small muted" style={{ fontWeight: 700, letterSpacing: 1 }}>{isOwner ? 'OWNER PANEL' : 'ADMIN PANEL'}</div>
          </div>
        </div>
        <div className="flex panel-actions">
          <span className={'chip ' + (isOwner ? 'gold' : 'blue')}><Icons.crown style={{ width: 12, height: 12 }} /> {user.username}</span>
          <button className="btn btn-dark btn-sm" onClick={() => nav('/')}>App</button>
          <button aria-label="Logout" className="btn btn-dark btn-sm" onClick={logout}><Icons.logout style={{ width: 14, height: 14 }} /></button>
        </div>
      </div>

      <nav className="panel-tabs panel-nav" aria-label="Management">
        {tabs.map((t) => (
          <button key={t.id} className={'ptab' + (tab === t.id ? ' active' : '')} aria-current={tab===t.id ? "page" : undefined} onClick={e => {select(t.id); e.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});}}>
            <t.icon aria-hidden="true"/>
            {t.label}
          </button>
        ))}
      </nav>

      <div className="panel-body">
        {tab === 'dash' && <DashboardTab isOwner={isOwner} select={select} needsContact={isOwner && settings && !recoveryContact(settings)} />}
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
      <table className="ptable cards-table">
        <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td data-label="Time" className="muted small">{new Date(r.createdAt).toLocaleString('en-IN')}</td>
              <td data-label="Actor"><b>{r.actor}</b></td>
              <td data-label="Action"><span className="chip gold">{r.action}</span></td>
              <td data-label="Target">{r.target}</td>
              <td data-label="Details" className="muted small">{r.details}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={5} className="empty">No actions yet</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
