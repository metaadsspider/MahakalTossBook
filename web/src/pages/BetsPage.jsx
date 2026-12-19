import React, { useEffect, useState } from 'react';
import { AppShell } from '../App';
import { GET } from '../lib/api';
import { Icons, Spinner } from '../components/ui';
import { money, dateStr } from '../lib/format';

export default function BetsPage() {
  const [bets, setBets] = useState(null);
  const [tab, setTab] = useState('open');

  const [error,setError]=useState('');
  useEffect(() => { GET('/bets').then(setBets).catch(e => setError(e.message)); }, []);
  if (error) return <AppShell><div className="page center-screen" role="alert">{error}<button className="btn" onClick={()=>location.reload()}>Retry</button></div></AppShell>;
  if (!bets) return <AppShell><div className="page center-screen"><Spinner /></div></AppShell>;

  const open = bets.filter((b) => b.status === 'pending');
  const hist = bets.filter((b) => b.status !== 'pending');
  const list = tab === 'open' ? open : hist;

  return (
    <AppShell>
      <div className="page">
        <div className="tabbar" style={{ position: 'static', padding: '14px 0 6px' }}>
          <button className={'tab' + (tab === 'open' ? ' active' : '')} onClick={() => setTab('open')}>Open ({open.length})</button>
          <button className={'tab' + (tab === 'hist' ? ' active' : '')} onClick={() => setTab('hist')}>History ({hist.length})</button>
          <button className="tab" style={{ opacity: 0.35, cursor: 'default' }}>—</button>
          <button className="tab" style={{ opacity: 0.35, cursor: 'default' }}>—</button>
        </div>

        {list.length === 0 && (
          <div className="empty">
            <Icons.ticket />
            {tab === 'open' ? 'No open bets — pick a match from Home' : 'No settled bets yet'}
          </div>
        )}

        {list.map((b) => {
          const myTeam = b.side === 'A' ? b.teamA : b.teamB;
          const winner = b.result === 'A' ? b.teamA : b.result === 'B' ? b.teamB : null;
          const won = b.status === 'won';
          const lost = b.status === 'lost';
          return (
            <div className="list-item" key={b.id}>
              <div className="li-main">
                <div className="li-title">{b.matchTitle}</div>
                <div className="li-sub">
                  <span>Pick: <b className="gold">{myTeam}</b></span>
                  <span>Rate {b.rate}</span>
                  <span>{dateStr(b.createdAt)}</span>
                </div>
                {b.settledAt && winner && (
                  <div className="li-sub small">Toss won by: <b>{winner}</b></div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className={'amt ' + (won ? 'pos' : lost ? 'neg' : '')}>
                  {won ? '+' + money(b.amount * (1 + b.rate / 100)) : '−' + money(b.amount)}
                </div>
                <div style={{ marginTop: 4 }}>
                  {b.status === 'pending' && <span className="chip gray">⏳ Live</span>}
                  {won && <span className="chip green">✓ Won</span>}
                  {lost && <span className="chip red">✕ Lost</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
