# Update the existing Mahakal site

This package contains the frontend, Cloudflare Worker and local regression tests. Your existing D1 binding is preserved. No schema migration is required. Do not run setup, replace the database or change your existing Worker secrets. The release changes session validation. Users will sign in again with their existing passwords. The owner ID from your setup response was `spidyadsagency`. A password set during the rejected second setup attempt has no effect.

## Install on Windows

1. Back up your current project. Extract the ZIP to a separate directory. Copy the contents of the extracted `toss-platform` folder into your existing Git project's `toss-platform` folder, replacing matching files. Keep your existing hidden .git directory and local configuration. Review any local changes made since the original ZIP.
2. In Vercel, confirm the project root is `web` if your repository starts at toss-platform. Set production VITE_API_MODE to `live` and VITE_API_BASE to `https://toss-api.yashublitzz.workers.dev`. These public defaults are also in web/.env.production. The Worker needs its existing DB binding, JWT_SECRET and ALLOWED_ORIGIN set to `https://mahakal-toss-book.vercel.app`. Keep secrets outside Git and VITE variables.
3. In CMD, start in your existing project folder. Build first, then release both parts together. Use your normal authenticated Cloudflare and GitHub accounts.

```cmd
cd /d C:\Users\ffyas\Downloads\mahakal\toss-platform
cd web
npm ci && npm run build
cd ..\worker
npx wrangler deploy
cd ..
git status
git add .gitignore README.md UPDATE.md web/src web/index.html web/package.json web/package-lock.json web/vite.config.js web/.env.production worker/src/index.js tests
git diff --cached --stat
git commit -m "Fix login sessions, wallet processing and match settlement"
git push origin main
```

Stop on errors. Review staged files before committing. The push assumes your production branch is main and Vercel is connected to it. Otherwise use the branch configured for your site or deploy the updated web directory through Vercel. Wait for the new deployment, then hard refresh with Ctrl+Shift+R. If reverting, restore the previous frontend and Worker together.

## Check the deployment

Open the login page, sign in, finish any remaining onboarding steps, then reload. In browser Network, expect successful OPTIONS requests, HTTP 200 for login, and HTTP 200 for /api/me after reload. Check the owner dashboard and existing balances. Review the Telegram links and limits in Settings before accepting requests. Never share a token, password or logged-in network capture. This update does not reconcile historical ledger errors or verify third-party payments.

## Repeat the isolated tests

Use Node 22.13 or newer and run these from toss-platform. Tests use a temporary local Miniflare D1 instance with synthetic accounts. They do not use your Cloudflare account. The second command starts the local browser test site. Stop it after testing, and start a fresh instance for each browser run.

```cmd
npm --prefix tests ci && node tests/check.mjs
node tests/serve.mjs
```

In a second CMD at the same project root, with web dependencies already installed, run the following.

```cmd
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

For local demo mode without a Worker, set VITE_API_MODE=mock in web/.env.local and run npm run dev inside web. Remove this override before building for production. Mock data and credentials are separate from live accounts.
