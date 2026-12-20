import React from 'react';
import { Icons, TeamLogo } from './ui';
import './MatchStake.css';
import { countdown, money } from '../lib/format';

export function TabBar({ active, onTab }) {
  const tabs = [
    { id: 'toss', label: 'Toss', icon: Icons.coin },
    { id: 'match', label: 'Match', icon: Icons.trophy },
    { id: 'fancy', label: 'Fancy', icon: Icons.chart },
    { id: 'inplay', label: 'In-Play', icon: Icons.play }
  ];
  return (
    <div className="tabbar">
      {tabs.map((t) => (
        <button key={t.id} className={'tab' + (active === t.id ? ' active' : '')} onClick={() => onTab(t.id)}>
          <t.icon />
          {t.label}
        </button>
      ))}
    </div>
  );
}

export default function MatchCard({ now, match, onBet, bellOn, onBell }) {
  const t=countdown(match.endTime,now);
  const state = match.result ? 'settled' : t.done || match.state==='ended' ? 'ended' : 'open';
  const winnerName = match.result === 'A' ? match.teamA.name : match.result === 'B' ? match.teamB.name : null;
  const picks=['A','B'].filter(side=>match.myStake?.[side]>0);
  const pad = (n) => String(n).padStart(2, '0');

  return (
    <div className="match-card">
      <div className="flood l" /><div className="flood r" />

      <div className="mc-head">
        <div className="mc-timer">
          <Icons.clock />
          {state === 'open'
            ? `${pad(t.h)}H ${pad(t.m)}M ${pad(t.s)}S`
            : state === 'ended' ? 'TOSSED — SOON'
            : match.result==='VOID'?'ABANDONED':'RESULT OUT'}
        </div>
        <div className="mc-right">
          {match.badge === 'popular' && <span className="badge-pop">🔥 Popular</span>}
          {match.badge === 'live_soon' && <span className="badge-live">⭐ Live Soon</span>}
          <button
            className={'bell-btn' + (bellOn ? ' on' : '')}
            onClick={() => onBell && onBell(match.id)}
            disabled={state !== "open"} title="Notify me before toss"
          >
            <Icons.bell />
          </button>
        </div>
      </div>

      <div className="mc-sport"><span className="sport-pill">🏏 {match.sport || 'CRICKET'}</span></div>
      <div className="mc-title">{match.title}</div>

      <div className={'mc-vs' + (match.result === 'A' ? ' winner-a' : match.result === 'B' ? ' winner-b' : '')}>
        <div className={'team-b left tg-' + (match.teamA.grad || 'blue')}>
          <TeamLogo name={match.teamA.name} src={match.teamA.logo} />
          <div className="team-name">{match.teamA.name}</div>
        </div>
        <div className="vs-badge">VS</div>
        <div className={'team-b right tg-' + (match.teamB.grad || 'red')}>
          <TeamLogo name={match.teamB.name} src={match.teamB.logo} />
          <div className="team-name">{match.teamB.name}</div>
        </div>
      </div>

      {picks.length>0 && (
        <div className="match-stake" role="status">
          <span className="stake-label">Your bet{picks.length>1?'s':''}</span>
          <div className="stake-picks">
            {picks.map(side=><div key={side}>
              <span>{match['team'+side].name}</span>
              <strong>{money(match.myStake[side])}</strong>
            </div>)}
          </div>
        </div>
      )}

      <div className="mc-info">
        <div className="tile">
          <Icons.calendar />
          <div>
            <div className="lbl">End Time IST</div>
            <div className="val">{new Date(match.endTime).toLocaleTimeString('en-IN', { timeZone:'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</div>
          </div>
        </div>
        <div className="tile">
          <Icons.layers />
          <div>
            <div className="lbl">Toss Rate</div>
            <div className="val">{match.rate}</div>
          </div>
        </div>
      </div>

      {match.result==='VOID' ? (
        <div className="result-strip">No toss · All pending bets refunded</div>
      ) : state === 'settled' ? (
        <>
          <div className="result-strip">🏆 {winnerName} WON THE TOSS — BETS SETTLED @ {match.rate}</div>
          <button className="btn" disabled style={{ marginTop: 10 }}>Betting Closed</button>
        </>
      ) : state === 'ended' ? (
        <>
          <div className="result-strip" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>Toss done — waiting for result…</div>
          <button className="btn" disabled style={{ marginTop: 10 }}>Betting Closed</button>
        </>
      ) : (
        <div className="mc-cta">
          <button className="btn" onClick={() => onBet(match)}>🎲 Bet on Toss <span className="chev">›</span></button>
        </div>
      )}
    </div>
  );
}
