import React, { createContext, useContext, useState, useCallback } from 'react';

/* ---------- icon set (stroke, 24 viewBox) ---------- */
const I = (p) => ({
  width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
  ...p
});
export const Icons = {
  coin: (p) => (<svg {...I(p)}><circle cx="12" cy="12" r="9" /><path d="M12 7v10M9.5 9.5c0-1 1-1.7 2.5-1.7s2.5.7 2.5 1.7-1 1.5-2.5 1.8-2.5.8-2.5 1.8 1 1.7 2.5 1.7 2.5-.7 2.5-1.7" /></svg>),
  trophy: (p) => (<svg {...I(p)}><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1" /></svg>),
  chart: (p) => (<svg {...I(p)}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>),
  play: (p) => (<svg {...I(p)}><circle cx="12" cy="12" r="9" /><path d="m10 8.5 5 3.5-5 3.5v-7Z" fill="currentColor" stroke="none" /></svg>),
  home: (p) => (<svg {...I(p)}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1V10Z" /></svg>),
  ticket: (p) => (<svg {...I(p)}><path d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-6Z" /><path d="M13 5v2M13 11v2M13 17v2" /></svg>),
  crown: (p) => (<svg {...I(p)}><path d="m3 8 4 4 5-8 5 8 4-4v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8Z" fill="currentColor" stroke="none" /></svg>),
  book: (p) => (<svg {...I(p)}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 0 4 5.5v14Z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg>),
  user: (p) => (<svg {...I(p)}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6" /></svg>),
  clock: (p) => (<svg {...I(p)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>),
  calendar: (p) => (<svg {...I(p)}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18M8 15h3M8 18h6" /></svg>),
  layers: (p) => (<svg {...I(p)}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5M3 17l9 5 9-5" /></svg>),
  bell: (p) => (<svg {...I(p)}><path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z" /><path d="M10 19a2 2 0 0 0 4 0" /></svg>),
  wallet: (p) => (<svg {...I(p)}><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" /><path d="M16 12h5v4h-5a2 2 0 0 1 0-4Z" fill="currentColor" /></svg>),
  lock: (p) => (<svg {...I(p)}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 1 1 8 0v3" /></svg>),
  logout: (p) => (<svg {...I(p)}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>),
  tg: (p) => (<svg {...I(p)} fill="currentColor" stroke="none"><path d="M21.9 4.6 19 19.3c-.2 1-.8 1.2-1.6.8l-4.5-3.3-2.2 2.1c-.24.24-.45.45-.92.45l.33-4.6L18.6 7c.37-.33-.08-.52-.57-.19L7.24 13.3l-4.4-1.4c-.96-.3-.98-.96.2-1.42L20.4 3.2c.8-.3 1.5.19 1.24 1.4h.26Z" /></svg>),
  copy: (p) => (<svg {...I(p)}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>),
  check: (p) => (<svg {...I(p)}><path d="m4 12.5 5 5L20 6.5" /></svg>),
  shield: (p) => (<svg {...I(p)}><path d="M12 2 4 5.5V11c0 5 3.4 8.7 8 11 4.6-2.3 8-6 8-11V5.5L12 2Z" /><path d="m9 12 2 2 4-4" /></svg>),
  users: (p) => (<svg {...I(p)}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.4 3-5 6.5-5s6.5 1.6 6.5 5" /><path d="M16.5 4.7a3.5 3.5 0 0 1 0 6.6M17.5 15.2c2.6.5 4 2 4 4.8" /></svg>),
  gift: (p) => (<svg {...I(p)}><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8s-1.5-5-4-4.5S8 8 8 8M12 8s1.5-5 4-4.5S16 8 16 8" /></svg>),
  bolt: (p) => (<svg {...I(p)}><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" /></svg>)
};

/* ---------- toast system ---------- */
const ToastCtx = createContext(null);
let pushFn = null; // module ref so toast() is callable from anywhere (no hook)
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, type = '') => {
    const id = Math.random();
    setItems((s) => [...s, { id, msg, type }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 3200);
  }, []);
  pushFn = push;
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap">
        {items.map((t) => <div key={t.id} className={'toast ' + t.type}>{t.msg}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export const toast = (msg, type) => { if (pushFn) pushFn(msg, type); };

/* ---------- modal ---------- */
export function Modal({ title, onClose, children }) {
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <div className="modal-title">{title}</div>
          <button className="x-btn" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------- spinner ---------- */
export const Spinner = () => <div className="spin" />;

/* ---------- logo (settings override supported) ---------- */
export function Logo({ src, size = 96 }) {
  return (
    <div className="site-logo" style={{ width: size, height: size }}>
      {src
        ? <img src={src} alt="logo" onError={(e) => { e.currentTarget.remove(); }} />
        : <Icons.coin style={{ width: size * 0.55, height: size * 0.55, color: 'var(--gold)' }} />}
    </div>
  );
}

/* ---------- team logo with fallback initials ---------- */
export function TeamLogo({ name, src }) {
  const [bad, setBad] = useState(false);
  const initials = (name || '?').split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  if (!src || bad) return <div className="team-logo">{initials}</div>;
  return <img className="team-logo" src={src} alt="" onError={() => setBad(true)} loading="lazy" />;
}
