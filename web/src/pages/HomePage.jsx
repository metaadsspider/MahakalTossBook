import {useServerTime} from '../lib/useServerTime';
import {serverNow} from '../lib/clock';
import React, { useEffect, useState } from 'react';
import { AppShell, useAuth } from '../App';
import MatchCard, { TabBar } from '../components/MatchCard';
import BetModal from '../components/BetModal';
import { GET } from '../lib/api';
import { Icons, toast } from '../components/ui';
import { money } from '../lib/format';

export default function HomePage() {
  const { user, setUser, refreshMe } = useAuth();
  const now=useServerTime();
  const [tab, setTab] = useState('toss');
  const [matches, setMatches] = useState(null);
  const [betMatch, setBetMatch] = useState(null);
  const [bells, setBells] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tossking_bells')) || {}; } catch { return {}; }
  });

  const latest=React.useRef(0);
  const load=async()=>{
    const id=++latest.current;
    try {
      const list=await GET('/matches?view=home');
      if(id===latest.current) setMatches(list.sort((a,b)=>a.endTime-b.endTime));
    } catch(e) { if(id===latest.current) toast(e.message,'err'); }
  };
  useEffect(() => { load(); const iv = setInterval(()=>{ if (!document.hidden) { load(); refreshMe(); } }, 30000); return () => clearInterval(iv); }, []);

  useEffect(() => {
    if (!matches) return;
    const tick = () => {
      const now=serverNow();
      if (!Number.isFinite(now)) return;
      const next = {...bells};
      let changed = false;
      for (const m of matches) {
        if (!next[m.id] || m.endTime-now>60000) continue;
        if (!m.result && m.endTime>now) toast(m.title+' starts in less than a minute','ok');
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
      <div className="page home-page">
        <div className="match-heading"><h1>Toss matches</h1><span className="small muted">Hi, <b className="gold">{user.username}</b></span></div>
        {tab !== 'toss' ? (
          <div className="empty">
            <Icons.trophy />
            {tab.toUpperCase()} market is coming soon.<br />Only <b className="gold">TOSS</b> betting is live on this platform.
          </div>
        ) : !Number.isFinite(now) ? (
          <div className="empty" role="status">Syncing server time… Check your connection.</div>
        ) : !matches ? (
          <div className="empty"><Icons.coin /></div>
        ) : matches.filter((m) => m.state !== 'settled' || now - (m.settledAt || 0) < 7200000).length === 0 ? (
          <div className="empty">
            <Icons.coin />
            No toss events right now.<br />New matches drop daily — check back soon!
          </div>
        ) : (
          <div className="match-grid">{matches
            .filter((m) => m.state !== 'settled')
            .concat(matches.filter((m) => m.state === 'settled' && now - (m.settledAt || 0) < 7200000).sort((a,b)=>b.settledAt-a.settledAt))
            .map((m) => (
              <MatchCard now={now} key={m.id} match={m} onBet={setBetMatch} bellOn={!!bells[m.id]} onBell={toggleBell} />
            ))}</div>
        )}
      </div>

      {betMatch && (
        <BetModal now={now}
          match={{ ...betMatch, minBet: betMatch.minBet || 10, maxBet: betMatch.maxBet || 50000 }}
          onClose={() => setBetMatch(null)}
          onDone={() => { load(); refreshMe(); }}
        />
      )}
    </AppShell>
  );
}
