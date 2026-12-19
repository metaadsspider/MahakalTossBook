# Mahakal • server-only Worker access

For an existing installation with Vercel rooted at web and Cloudflare D1 bound as DB. Back up local changes before extracting into the project folder containing web and worker. This patch includes the Worker changes for removed accounts. Keep the existing JWT_SECRET and database binding unchanged. Do not run setup or reset the database.

## 1. Check the database

From the project root in Windows CMD run

```cmd
cd worker
npx wrangler d1 execute toss-db --remote --command="PRAGMA table_info(users)"
```

If the query succeeds and archive_version is missing, run the following once. Skip it if archive_version already exists.

```cmd
npx wrangler d1 execute toss-db --remote --file=archive.sql
```

## 2. Configure both servers

Generate one new secret locally. Keep it in a password manager. Do not put the value in chat, Git, .env.production or any VITE_ variable.

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npx wrangler secret put GATEWAY_SECRET
```

Paste the generated 64 characters when Wrangler prompts. Confirm the Worker name is toss-api. Hold off deploying the new Worker code until step 4.

Open Vercel → Project → Settings → Environment Variables. Configure Production, with the root directory set to web.

| Name | Value |
| --- | --- |
| WORKER_ORIGIN | Your existing HTTPS Worker origin copied from the old VITE_API_BASE, without /api or a trailing slash |
| GATEWAY_SECRET | The same 64 characters saved in Cloudflare. Mark as sensitive |
| VITE_API_MODE | live |

Remove VITE_API_BASE after copying its value. Keep production secrets out of preview builds. Use separate test credentials and a test backend for previews.

## 3. Publish the frontend and Vercel function

From the worker folder run

```cmd
cd ..
git add web/api/gateway.js web/src/lib/api.js web/vercel.json web/.env.example web/.env.production worker/src/index.js worker/archive.sql worker/schema.sql UPDATE.md
git diff --cached --stat
git commit -m "Route browser requests through a server-only Worker gateway"
git push
```

Check the staged file list before committing. The Vercel production branch must receive the push. Wait for Production to finish and verify the login page loads and sign-in works through POST /api/gateway before continuing. The old Worker remains directly accessible until step 4.

## 4. Lock the Worker and verify

```cmd
cd worker
npx wrangler deploy
```

Open a fresh browser window. Check login, wallet, and the panel on your site. In the Network tab check that calls go to your site's /api/gateway. Old browser tabs will need a hard refresh. Request the old Worker URL with /api/settings appended. Expect an empty 404. If the site reports service unavailable, check both secret values, WORKER_ORIGIN, the Vercel root and the database column. Redeploy after changing Vercel variables.

The Worker hostname still exists. Previous Git history or old builds may disclose it. The server key protects the Worker even when the address is known. Browser requests and their payloads remain visible to the person making them. Login, branding and support links are public. Setup is blocked through the gateway. Keep the repository private if source visibility matters.

## Local verification

Use Node 24, install the existing tests dependencies with npm --prefix tests ci and run node tests/private.mjs. This uses temporary data and an in-process gateway. For local demo use VITE_API_MODE=mock with the web development server. Older direct-Worker testing and setup instructions predate this gateway.
