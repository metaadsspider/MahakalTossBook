**Existing Mahakal deployment** — Follow [UPDATE.md](UPDATE.md) first. Skip the fresh database and owner setup below. The example accounts only work in mock mode.

# TOSS — Coin Toss Betting Platform (React + Vite)

Dark + gold cricket toss betting web app with **Owner / Admin / User** panels, Telegram-based deposit & withdrawal, auto settlement at 95% rate, referral tracking, and full security rules.

---

## 1. What's inside

```
toss-platform/
├── README.md
├── web/                     # frontend (this section's tree below)
│   ├── index.html           # Poppins font, dark theme, favicon
│   ├── package.json         # react 18, react-router-dom 6, vite 5
│   ├── vite.config.js       # port 3000, host 0.0.0.0
│   ├── vercel.json          # SPA rewrite + security headers (deploy ready)
│   └── src/ …               # see below
└── worker/                  # production backend (Cloudflare Worker + D1)
    ├── wrangler.toml        # D1 binding + rate-limit vars
    ├── schema.sql            # full D1 schema (users, matches, bets, …)
    └── src/index.js         # 740-line zero-dependency API (see section 5)
```

`web/src/` contains: `App.jsx` (routes, auth context, guards, bottom nav,
`?ref=` capture), `styles/app.css` (full design system — dark #0A0A0C +
gold #F5C842), `components/` (MatchCard with live countdown, BetModal,
ui icons/toast/modal/Logo), `lib/` (api client with mock⇄live switch, ₹
format helpers, mock API engine in localStorage), `pages/` (Login,
Onboarding, Home, Wallet, Bets, Passbook, Profile, Terms) and `panels/`
(Admin + Owner panel with Dashboard, Matches, Deposits, Withdrawals,
Users, Referral links, Settings, Audit tabs).

## 2. Quick start (demo / mock mode)

```bash
cd web
npm install
npm run dev          # open http://127.0.0.1:3000  (the ROOT — not /dist/)
```

The app runs in **mock mode** by default — the API is simulated in localStorage
with the exact same routes/shapes as the production API, so the frontend code
never changes when you go live.

### Blank page / 404 error? Read this

- `npm run dev` serves the app at **`http://127.0.0.1:3000/`** only.
- Do **not** open `http://127.0.0.1:3000/dist/…` — that shows the raw built
  HTML whose `/assets/*.js` paths don't exist on the dev server → blank page
  + 404 on `assets/index-*.js`. This is exactly the "blank page" symptom.
- Do **not** serve the folder with your own static server (Live Server,
  `python -m http.server`, XAMPP…). Use `npm run dev` (source) or
  `npm run build && npm run preview` (built bundle, also on port 3000).
- If the page is blank after a code update, hard-refresh:
  **Ctrl+Shift+R** (Windows) / **Cmd+Shift+R** (Mac).
- After any error, restart clean: stop the server (Ctrl+C), delete the old
  extracted folder, re-extract the zip, `npm install && npm run dev`.

### Seeded demo accounts

| Role   | ID     | Password   | Notes                                   |
|--------|--------|------------|-----------------------------------------|
| Owner  | owner  | owner123   | full panel + finances + create users    |
| Admin  | admin  | admin123   | all management tabs except Settings    |
| User   | demo   | demo123    | already onboarded (has balance)          |
| User   | fresh  | fresh123   | NEW user → forced onboarding wizard      |

> Demo tip: login as `fresh` to see the compulsory onboarding
> (change password → set withdrawal password → accept terms).

## 3. Feature map

| Requirement | Where |
|---|---|
| TOSS / MATCH / FANCY / IN-PLAY tabs (only TOSS active) | `components/MatchCard.jsx` TabBar |
| Live countdown match cards, team banners, BET ON TOSS | `components/MatchCard.jsx` |
| Bet at 95% rate, win credited automatically | `lib/mock/mockApi.js` `betCreate` → `adminSetResult` settlement |
| Deposit / Withdraw → Telegram redirect | `pages/WalletPage.jsx` (reads link from Settings) |
| Owner or admin creates users with temp ID/pass | `panels/tabs/UsersTab.jsx` |
| Forced first-login onboarding | `pages/OnboardingPage.jsx` + guard in `App.jsx` |
| Withdrawal password + one pending withdrawal at a time | `lib/mock/mockApi.js` `withdrawCreate` |
| Strict terms (same account, no sharing, no 3rd party, no fake SS, 18+, legal countries) | `pages/TermsBody.jsx` |
| Brute-force protection (5 fails → 15 min lock) | `lib/mock/mockApi.js` `authLogin` |
| Referral links + how much came from each link | `panels/tabs/ReferralsTab.jsx`, `?ref=CODE` capture |
| "Get ID from Telegram" button for new visitors | `pages/LoginPage.jsx` |
| Owner or admin sees all balances + credit/debit coins | `panels/tabs/DashboardTab.jsx`, `UsersTab.jsx` |
| Security headers | `vercel.json` |

## 4. Deploy the frontend to Vercel

1. Push this folder to a Git repo (GitHub / GitLab).
2. In Vercel: **Add New → Project → Import** the repo.
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Output directory: `dist`
3. Add the production API URL in **Project → Settings → Environment Variables**:

   | Key | Value |
   |---|---|
   | `VITE_API_MODE` | `live` |
   | `VITE_API_BASE` | `https://api.yourdomain.com` (your Cloudflare Worker URL) |

4. Deploy. Add your custom domain in **Settings → Domains**.

`vercel.json` already includes the SPA rewrite (`/(.*) → /index.html`) and
security headers: `X-Frame-Options`, `X-Content-Type-Options`,
`Referrer-Policy`, `Permissions-Policy`.

## 5. Backend (Cloudflare Worker + D1) — production API

The complete, zero-dependency Worker lives in `worker/`. The mock API in
`src/lib/mock/mockApi.js` implements the main demo flows, so the same frontend runs on both.

### Endpoints implemented

| Area | Routes |
|---|---|
| Setup (once) | `POST /api/setup` — creates the owner account |
| Public | `GET /api/settings` |
| Auth | `POST /api/auth/login` (brute-force lockout), `POST /api/auth/change-password`, `POST /api/auth/set-withdrawal-password`, `POST /api/auth/change-withdrawal-password` |
| User | `GET /api/me`, `POST /api/me/accept-tc`, `GET /api/matches`, `GET/POST /api/bets`, `GET /api/passbook`, `GET/POST /api/deposits`, `GET/POST /api/withdrawals` (one-pending rule + withdrawal password), `GET /api/referral/me` |
| Admin | matches CRUD + `POST /api/admin/matches/:id/result` (auto-settles all bets at the match rate), deposits/withdrawals approve/reject (reject auto-refunds), users list + ban/unban, referral links, finances, coins, user and admin management, password resets and audit log |
| Owner | All admin functions plus exclusive access to Settings |

### Security implemented in the Worker

- PBKDF2-SHA256 password hashing (salt + 100k iterations) — no plaintext
- HS256 JWT sessions with expiry
- Brute-force lockout: 5 failed logins → 15-min ID lock (per-user + login_attempts table)
- Per-IP rate limiting on every request
- CORS locked to your Vercel domain (`ALLOWED_ORIGIN` secret)
- Security headers on all responses; prepared statements only (no SQL injection)
- Separate withdrawal password, one-pending-withdrawal rule, banned-user rejection
- Immutable audit log

### Deploy the backend

```bash
cd worker
npm i -g wrangler                 # if not installed
npx wrangler d1 create toss-db    # copy the database_id into wrangler.toml
npx wrangler d1 execute toss-db --remote --file=./schema.sql
npx wrangler secret put JWT_SECRET        # long random string
npx wrangler secret put ALLOWED_ORIGIN    # e.g. https://yourdomain.com
npx wrangler secret put OWNER_USERNAME    # e.g. owner
npx wrangler secret put OWNER_PASSWORD    # temp password (change on first login)
npx wrangler deploy
```

Then call `POST https://api.yourdomain.com/api/setup` **once** to create the
owner account.

## 6. Security notes (already in the frontend)

- 5 failed logins → account locked 15 minutes (brute-force)
- Tokens kept in localStorage; logout clears session
- Withdrawal requires a separate withdrawal password
- Banned users are rejected at login
- All amounts validated server-side (mock engine demonstrates the rules)
- 18+ / legal-country acknowledgement recorded on first login

## 7. Disclaimer

This code is provided for demonstration. Real-money gambling requires the
proper licenses in your jurisdiction. The terms page states usage is only for
users in countries where gambling is legal.
