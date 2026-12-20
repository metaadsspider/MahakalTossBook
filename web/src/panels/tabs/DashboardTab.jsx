import {serverNow} from '../../lib/clock';
import React, {useEffect,useState} from 'react';
import {GET} from '../../lib/api';
import {money} from '../../lib/format';
import {Icons} from '../../components/ui';

export default function DashboardTab({select,needsContact}) {
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [revision,refresh]=useState(0);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    setBusy(true);
    setError('');
    Promise.all([GET('/admin/stats'),GET('/owner/overview')])
      .then(([stats,over])=>{if(active)setData({stats,over,time:serverNow()})})
      .catch(e=>{if(active)setError(e.message)})
      .finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false};
  },[revision]);
  const reload=<button className="refresh" disabled={busy} onClick={()=>refresh(n=>n+1)}>
    <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden="true"><path d="M20 10a8 8 0 1 0 0 5M20 4v6h-6"/></svg>{busy?'Updating…':'Refresh'}</button>;
  if (!data) return <div className="center-screen">{error ? <>{error}{reload}</> : <div className="spin"/>}</div>;
  const {stats:s,over:o,time}=data;
  const metric=(label,value,Icon,tab)=> <button className="metric" onClick={()=>select(tab)}>
    <span><Icon/>{label}</span><strong>{value}</strong>
  </button>;
  const row=(label,value)=> <div className="summary-row"><span>{label}</span><b>{value}</b></div>;
  return <div className="overview">
    <div className="between"><div><h1>Overview</h1><span className="small muted">Updated {Number.isFinite(time)?new Date(time).toLocaleTimeString('en-IN', {timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})+' IST':'—'}</span></div>{reload}</div>
    {error && <p role="alert">{error}</p>}
    <div className="focus-grid">
      <section className="balance-feature">
        <div className="kicker"><Icons.wallet/> Total player balance</div>
        <strong>{money(s.totalBalance)}</strong>
        <button onClick={()=>select('users')}>Manage users <span>→</span></button>
      </section>
      <section className="queue">
        <h2>Pending requests</h2>
        {['deposits','withdrawals'].map((id,i)=><button key={id} onClick={()=>select(id)}>
          <span className={'arrow '+(i?'out':'')}><svg viewBox="0 0 20 20" stroke="currentColor" fill="none" strokeWidth="2" aria-hidden="true"><path d={i?'M4 16 16 4M5 4h11v11':'M16 4 4 16M4 5v11h11'}/></svg></span>{i?'Withdrawals':'Deposits'}
          <b>{i?s.pendingWithdrawals:s.pendingDeposits}</b><span aria-hidden="true">›</span>
        </button>)}
      </section>
    </div>
    {needsContact && <button className="setup-link" onClick={()=>select('settings')}><Icons.tg/> Set up Telegram password recovery <span>→</span></button>}
    <div className="metrics">
      {metric('Players',s.totalUsers,Icons.users,'users')}
      {metric('Open bets',s.openBets,Icons.ticket,'matches')}
      {metric('Bets · 24h',s.todayBets,Icons.chart,'matches')}
      {metric('Volume · 24h',money(s.todayVolume),Icons.coin,'matches')}
    </div>
    <div className="summaries">
      {o && <section><h2>Financial summary</h2>
        {row('Deposits',money(o.totalDeposits))}
        {row('Withdrawals',money(o.totalWithdrawals))}
        {row('Total stakes',money(o.betVolume))}
        {row('Win payouts',money(o.payouts))}
        {row('House P/L',<span className={o.housePL<0?'negative':'gold'}>{money(o.housePL)}</span>)}
      </section>}
      <section><h2>Accounts</h2>
        {row('Banned players',s.bannedUsers)}
        {o && row('Admins',o.admins)}
        <button className="shortcut" onClick={()=>select('users')}><Icons.lock/> Reset a user password <span>→</span></button>
        <button className="shortcut" onClick={()=>select('matches')}><Icons.trophy/> Manage matches <span>→</span></button>
        <button className="shortcut" onClick={()=>select('audit')}><Icons.book/> View audit log <span>→</span></button>
      </section>
    </div>
  </div>;
}
