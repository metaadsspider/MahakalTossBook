import React, { useEffect, useState } from 'react';
import { GET } from '../../lib/api';
import { money, timeAgo } from '../../lib/format';
import { Icons, toast } from '../../components/ui';

export default function DashboardTab({ isOwner }) {
  const [stats, setStats] = useState(null);
  const [over, setOver] = useState(null);
  useEffect(() => {
    GET('/admin/stats').then(setStats).catch((e) => toast(e.message, 'err'));
    if (isOwner) GET('/owner/overview').then(setOver).catch(() => {});
  }, [isOwner]);

  if (!stats) return <div className="center-screen"><div className="spin" /></div>;

  const S = (l, v, hl) => (
    <div className={'stat' + (hl ? ' hl' : '')} key={l}>
      <div className="sl">{l}</div>
      <div className="sv">{v}</div>
    </div>
  );

  return (
    <>
      <div className="stat-grid">
        {S('Total Users', stats.totalUsers, true)}
        {S('Users Balance', money(stats.totalBalance), true)}
        {S('Pending Deposits', stats.pendingDeposits)}
        {S('Pending Withdrawals', stats.pendingWithdrawals)}
        {S('Open Bets', stats.openBets)}
        {S("Today's Bets", stats.todayBets)}
        {S("Today's Volume", money(stats.todayVolume))}
        {S('Banned IDs', stats.bannedUsers)}
      </div>

      {over && (
        <>
          <div className="sect-title">Financials (Owner View)</div>
          <div className="stat-grid">
            {S('Admins', over.admins)}
            {S('Total Deposits In', money(over.totalDeposits))}
            {S('Total Withdrawals Out', money(over.totalWithdrawals))}
            {S('Bet Volume', money(over.betVolume))}
            {S('Bet Payouts', money(over.payouts))}
            {S('House P/L', money(over.housePL), true)}
          </div>
          <div className="list-item mt14" style={{ background: 'rgba(245,200,66,0.05)', borderColor: 'rgba(201,162,39,0.4)' }}>
            <Icons.bolt style={{ width: 17, height: 17, color: 'var(--gold)' }} />
            <div className="li-title small" style={{ textTransform: 'none' }}>
              House P/L = total stakes − total win payouts (at 95 rate). Users&apos; total balance: <b className="gold">{money(over.totalUserBalance)}</b>
            </div>
          </div>
        </>
      )}
    </>
  );
}
