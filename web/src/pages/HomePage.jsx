import React, { useEffect, useState } from 'react';
import { AppShell, useAuth } from '../App';
import MatchCard, { TabBar } from '../components/MatchCard';
import BetModal from '../components/BetModal';
import { GET } from '../lib/api';
import { Icons, toast } from '../components/ui';
import { money } from '../lib/format';

export default function HomePage() {
  const { user, setUser, refreshMe } = useAuth();
  const [tab, setTab] = useState('toss');
  const [matches, setMatches] = useState(null);
  const [betMatch, setBetMatch] = useState(null);
  const [bells, setBells] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tossking_bells')) || {}; } catch { return {}; }
  });

  const load = () => GET('/matches').then((m) => setMatches(m.sort((a, b) => a.endTime - b.endTime))).catch((e) => toast(e.message, 'err'));
  useEffect(() => { load(); const iv = setInterval(()=>{ if (!document.hidden) { load(); refreshMe(); } }, 30000); return () => clearInterval(iv); }, []);

  useEffect(() => {
    if (!matches) return;
    const tick = () => {
      const next = {...bells};
      let changed = false;
      for (const m of matches) {
        if (!next[m.id] || m.endTime-Date.now()>60000) continue;
        if (!m.result && m.endTime>Date.now()) toast(m.title+' starts in less than a minute','ok');
        delete next[m.id];
        changed=true;
      }
      if (changed) { setBells(next); localStorage.setItem('tossking_bells',JSON.stringify(next)); }
    };
    tick();
    const timer=setInterval(tick,5000);
    return ()=>clearInterval(timer);
  },[matches,bells]);

  const toggleBell = (id) => {
    const next = { ...bells, [id]: !bells[id] };
    setBells(next);
    localStorage.setItem('tossking_bells', JSON.stringify(next));
    toast(bells[id] ? 'Reminder off' : 'Reminder on while Home is open 🔔');
  };

  return (
    <AppShell>
      <TabBar active={tab} onTab={(t) => { setTab(t); if (t !== 'toss') toast('Coming soon — only TOSS is live', ''); }} />
      <div className="page">
        <div className="between" style={{ margin: '6px 4px 2px' }}>
          <div className="flex">
            <span className="chip gold"><Icons.wallet style={{ width: 13, height: 13 }} /> {money(user.balance)}</span>
          </div>
          <div className="small muted">Hi, <b className="gold">{user.username}</b> 👋</div>
        </div>

        {tab !== 'toss' ? (
          <div className="empty">
            <Icons.trophy />
            {tab.toUpperCase()} market is coming soon.<br />Only <b className="gold">TOSS</b> betting is live on this platform.
          </div>
        ) : !matches ? (
          <div className="empty"><Icons.coin /></div>
        ) : matches.filter((m) => m.state !== 'settled' || Date.now() - (m.settledAt || 0) < 7200000).length === 0 ? (
          <div className="empty">
            <Icons.coin />
            No toss events right now.<br />New matches drop daily — check back soon!
          </div>
        ) : (
          matches
            .filter((m) => m.state !== 'settled')
            .concat(matches.filter((m) => m.state === 'settled' && Date.now() - (m.settledAt || 0) < 7200000).sort((a,b)=>b.settledAt-a.settledAt))
            .map((m) => (
              <MatchCard key={m.id} match={m} onBet={setBetMatch} bellOn={!!bells[m.id]} onBell={toggleBell} />
            ))
        )}
      </div>

      {betMatch && (
        <BetModal
          match={{ ...betMatch, minBet: betMatch.minBet || 10, maxBet: betMatch.maxBet || 50000 }}
          onClose={() => setBetMatch(null)}
          onDone={() => { load(); refreshMe(); }}
        />
      )}
    </AppShell>
  );
}
