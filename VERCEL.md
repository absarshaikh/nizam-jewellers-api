# Deploy on Vercel (API + MongoDB + Cloudinary)

Deploy **`nizam-jewellers-api`** as its own Vercel project. The **website** and **admin panel** are separate Vercel (or static) projects that call this API URL.

## Architecture

```mermaid
flowchart LR
  WEB["Website Vercel"]
  ADM["Admin Vercel"]
  API["API Vercel<br/>nizam-jewellers-api"]
  MDB[("MongoDB Atlas")]
  CDN["Cloudinary"]

  WEB --> API
  ADM --> API
  API --> MDB
  API --> CDN
```

## 1. MongoDB Atlas

1. Cluster: `nizamjewellers.ed3gi2v.mongodb.net` (or your cluster).
2. **Network Access** → allow **`0.0.0.0/0`** (or Vercel’s IP ranges if you restrict).
3. Database user with read/write on database **`nizam-jewellers`**.
4. Connection string:
   `mongodb+srv://USER:PASSWORD@nizamjewellers.ed3gi2v.mongodb.net/?retryWrites=true&w=majority`

## 2. Cloudinary

1. Cloud name: **`anzz6obb`**.
2. Copy **API Key** + **API Secret** (they are different values).
3. Environment variable:

   `CLOUDINARY_URL=cloudinary://API_KEY:API_SECRET@anzz6obb`

4. On Vercel set **`IMAGE_STORAGE=cloudinary`** (local disk does not persist on serverless).

## Project layout (Vercel vs local)

| File | Purpose |
| --- | --- |
| `index.js` | **Production** — exports the Express app (no `listen`); Vercel's Express preset looks for this file |
| `scripts/dev-server.js` | **Local only** — `npm run dev` / `npm start` |
| `src/expressApp.js` | Express routes and middleware |

Do **not** add `src/server.js` or `src/app.js` — Vercel auto-detects those names and breaks the deploy.

**Do not** add a catch-all `"rewrites": [{ "source": "/(.*)", "destination": "/api" }]` in `vercel.json`. With the Express backend preset, that rewrite makes every request look like path `/api`, which breaks routes and causes **504 / FUNCTION_INVOCATION_TIMEOUT**. Routing is automatic — keep `vercel.json` minimal (install command only).

Set `"engines": { "node": "26.x" }` in `package.json` (Vercel’s current default for new projects).

## 3. Deploy the API to Vercel

```bash
cd nizam-jewellers-api
npx vercel
```

Or connect the Git repo in the Vercel dashboard → **Root directory**: `nizam-jewellers-api` (if monorepo).

### Vercel environment variables (Production)

| Variable | Example / notes |
| --- | --- |
| `MONGODB_URI` | Atlas connection string |
| `MONGODB_DB` | `nizam-jewellers` |
| `CLOUDINARY_URL` | `cloudinary://key:secret@anzz6obb` |
| `IMAGE_STORAGE` | `cloudinary` |
| `JWT_SECRET` | long random string |
| `ADMIN_EMAIL` | website `/admin` login |
| `ADMIN_PASSWORD` | change from default |
| `ADMIN_PIN` | admin panel PIN |
| `CORS_ORIGIN` | `https://your-site.vercel.app,https://your-admin.vercel.app` |
| `PUBLIC_URL` | `https://your-api.vercel.app` |
| `WHATSAPP_NUMBER` | `918655431567` |
| `RESEND_API_KEY` | optional contact email |
| `CONTACT_TO_EMAIL` | optional |

After deploy, smoke test:

```text
GET https://YOUR-API.vercel.app/api/health
```

Healthy response (`200`) looks like:

```json
{
  "ok": true,
  "checks": {
    "mongodb": { "configured": true, "connected": true, "ok": true, "database": "nizam-jewellers" },
    "cloudinary": { "mode": "cloudinary", "configured": true, "ok": true, "status": "ok" }
  },
  "env": { "publicUrl": true, "imageStorage": "cloudinary", "vercel": true }
}
```

If `ok` is `false` (`503`), read `checks.mongodb.error` and `checks.cloudinary.error` — they tell you which env var or Atlas/Cloudinary setting is wrong. **No upload test file is sent**; Cloudinary is verified with their `ping` API (credentials only).

Quick uptime (no database): `GET /api/health/live` — should return instantly. If **only** `/api/health` returns **504**, MongoDB or Cloudinary checks are hanging (Atlas **Network Access** must allow `0.0.0.0/0`, and password in `MONGODB_URI` must be URL-encoded if it contains special characters).

**504 on Hobby:** serverless functions time out at **10 seconds** unless your plan allows higher `maxDuration`. Push the latest API code so cold start does not block on MongoDB before routing.

## 4. Website on Vercel (`nizam-jewellers`)

Point the Angular app at the deployed API.

**Option A — `vercel.json` rewrite** (same domain, `/api` → API project):

```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist/nizam-jewellers/browser",
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://YOUR-API.vercel.app/api/:path*" },
    { "source": "/catalog/:path*", "destination": "https://YOUR-API.vercel.app/catalog/:path*" },
    { "source": "/((?!api/|catalog/).*)", "destination": "/index.html" }
  ]
}
```

**Option B — build-time API URL** in `catalog-api.config.ts` (use full API base URL).

Set **`PUBLIC_URL`** on the API to the API’s Vercel URL so image URLs in JSON are absolute.

## 5. Admin panel on Vercel

In `environment.ts` / production environment:

```ts
apiBaseUrl: 'https://YOUR-API.vercel.app',
```

CORS must include the admin site origin in `CORS_ORIGIN`.

## Checklist

- [ ] Atlas allows Vercel IPs (or `0.0.0.0/0`)
- [ ] `CLOUDINARY_URL` valid on Vercel
- [ ] `IMAGE_STORAGE=cloudinary`
- [ ] `PUBLIC_URL` = API hostname
- [ ] `CORS_ORIGIN` = website + admin URLs
- [ ] Secrets not committed — only Vercel env UI