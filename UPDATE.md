# Update the existing Mahakal site

This package contains the frontend, Cloudflare Worker and local regression tests. Your existing D1 binding is preserved. No schema migration is required. Do not run setup, replace the database or change your existing Worker secrets. Existing admins receive expanded access as soon as the Worker deploys. Review the Admins list before deployment.

## Admin access

Owners and admins can use Overview, Users & Coins, Matches, Deposits, Withdrawals, Referrals, Admins and Audit Log. This includes changing player balances, issuing temporary passwords and managing other admin accounts. Staff cannot manage their own or the owner's account through these tools. Only owners can access Settings. The public settings endpoint still supplies the branding, links and limits that the player app displays.

After deployment, sign in as an admin in a separate browser profile and confirm the eight tabs appear. The owner should still have all nine. If an older admin interface is cached, refresh the page.

## Set up password recovery after deploying

1. In Owner Panel → Settings, save your real private Telegram support username under **Password recovery Telegram**. You can enter @username or a direct https://t.me/username link. A blank value uses the configured Get-ID contact when it is a direct chat. Use a human support account. A channel or bot may not accept a draft. No contact is hardcoded for recovery.
2. Set Site name and Site logo URL there if desired. The app uses Mahakal Toss Book for a blank or legacy TOSS KING name and the bundled Mahakal SVG when the URL is blank or fails to load.
3. On Login, choose **Forgot password?**, enter the user ID and choose **Open Telegram**. Review and send the draft. If the Telegram app opens without the draft, use **Copy request**. Opening this chat does not change a password.
4. The owner or admin should verify account ownership via a previously established contact. A user ID alone is insufficient. Never ask for passwords, PINs or one-time codes. Go to **Users & Coins**, search for the exact ID and select **Reset password**. Confirm verification, then select **Generate temporary password**. Copy the details before closing and share privately with the verified user. If you lose the password, issue another.
5. The new password replaces the previous login immediately, clears failed attempts and invalidates prior sessions. The user must change it at sign-in. The withdrawal password, balances, ban status and existing terms acceptance remain unchanged. There is no automatic time limit on a temporary password. Owners and admins can issue one for other non-owner accounts.

## Install on Windows

1. Run `git status` in your existing project. If it says it is not a Git repository, clone your existing GitHub repository into a new folder using `git clone YOUR_REPOSITORY_HTTPS_URL mahakal-git` first. Replace the placeholder with the URL from GitHub's Code menu. Work inside the clone where the web and worker folders are located. Back up your current project. Extract the ZIP to a separate directory. Copy the contents of the extracted `toss-platform` folder into the folder containing web and worker in your Git checkout, replacing matching files. Keep your existing hidden .git directory and local configuration. Review any local changes made since the original ZIP.
2. In Vercel, confirm the project root is `web` if your repository starts at toss-platform. Set production VITE_API_MODE to `live` and VITE_API_BASE to `https://toss-api.yashublitzz.workers.dev`. These public defaults are also in web/.env.production. The Worker needs its existing DB binding, JWT_SECRET and ALLOWED_ORIGIN set to `https://mahakal-toss-book.vercel.app`. Keep secrets outside Git and VITE variables.
3. In CMD, start in your existing project folder. Build first, then release both parts together. Use your normal authenticated Cloudflare and GitHub accounts.

```cmd
git rev-parse --show-toplevel
cd web
npm ci && npm run build
cd ..\worker
npx wrangler deploy
cd ..
git status
git add .gitignore README.md UPDATE.md web/src web/public web/index.html web/package.json web/package-lock.json web/vite.config.js web/.env.production worker/src/index.js worker/schema.sql tests
git diff --cached --stat
git commit -m "Allow staff management and restrict settings to owner"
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
