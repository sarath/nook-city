# Supabasethon

A React + TypeScript + Vite web application styled with Tailwind CSS, backed by Supabase (PostgreSQL, Realtime, and Edge Functions) and deployed to Vercel with automated CI/CD via GitHub Actions.

## Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `lucide-react`
- **Backend & Realtime:** Supabase (`@supabase/supabase-js`) for Postgres database, Row Level Security (RLS), Realtime subscriptions, and Edge Functions
- **Hosting:** Vercel static SPA deployment (`dist/` output with SPA fallback rewrite in `vercel.json`)
- **CI/CD:** GitHub Actions (`.github/workflows/deploy.yml`) running typecheck, tests, production build, Supabase migrations/functions deploy, and Vercel production deploy on push to `main`

## Local Setup

### Prerequisites

- Node.js 22+
- npm
- (Optional) [Supabase CLI](https://supabase.com/docs/guides/cli) for local database/edge function development
- (Optional) [Vercel CLI](https://vercel.com/docs/cli) for manual preview/production deploys

### 1. Install Dependencies

```bash
npm ci
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your Supabase project credentials:

```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-key>
```

### 3. Run Locally

```bash
npm run dev
```

### 4. Verify Locally

```bash
npm run typecheck
npm test
npm run build
```

## Supabase Migration & Realtime Setup

1. **Initialize / Link Project** (if using Supabase CLI):
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   ```
2. **Apply Database Migrations:**
   ```bash
   npx supabase db push
   ```
3. **Enable Supabase Realtime:**
   - Ensure target tables are added to the `supabase_realtime` publication (either via migration SQL `alter publication supabase_realtime add table <table_name>;` or in the Supabase Dashboard under **Database → Publications → supabase_realtime**).
   - Verify RLS policies permit `SELECT` for subscribed clients (`anon` / `authenticated`) so Realtime change events are delivered.
4. **Deploy Edge Functions** (such as `health`, when present under `supabase/functions/`):
   ```bash
   npx supabase functions deploy health --no-verify-jwt
   ```

## Vercel Deployment

`vercel.json` is preconfigured for Vite (`npm run build` → `dist/`) with an SPA rewrite (`/(.*)` → `/index.html`).

### Option A: Vercel Git Integration (Zero-Config)

1. Import the repository in the [Vercel Dashboard](https://vercel.com/new).
2. Add environment variables in **Project Settings → Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Vercel automatically uses `vercel.json` to build and deploy.

### Option B: Vercel CLI

```bash
npm install -g vercel
vercel link
vercel env pull
vercel --prod
```

## GitHub Actions Auto-Deploy (CI/CD)

Every push to `main` (or manual `workflow_dispatch`) triggers [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):

1. **`verify`:** Runs `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`.
2. **`deploy-supabase`:** Links the Supabase project, runs `supabase db push`, and deploys `supabase/functions/health` (with `--no-verify-jwt`) if present.
3. **`deploy-vercel`:** Pulls production settings, builds with `vercel build --prod`, deploys with `vercel deploy --prebuilt --prod`, and posts the live URL to the GitHub Actions job summary.

### Required GitHub Repository Secrets

Configure these under **Settings → Secrets and variables → Actions**:

| Secret | Required For | Description |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Supabase deploy | Personal access token from Supabase Account Settings |
| `SUPABASE_PROJECT_ID` | Supabase deploy | Target Supabase project reference ID |
| `SUPABASE_DB_PASSWORD` | Supabase deploy (recommended) | Database password for `supabase link` / `supabase db push` |
| `VERCEL_TOKEN` | Vercel deploy | Vercel personal access token |
| `VERCEL_ORG_ID` | Vercel deploy | Vercel Team/Org ID (from `.vercel/project.json` or Vercel settings) |
| `VERCEL_PROJECT_ID` | Vercel deploy | Vercel Project ID (from `.vercel/project.json` or Project Settings) |
| `VITE_SUPABASE_URL` | Vercel build (optional) | Overrides or supplies `VITE_SUPABASE_URL` during `vercel build` |
| `VITE_SUPABASE_ANON_KEY` | Vercel build (optional) | Overrides or supplies `VITE_SUPABASE_ANON_KEY` during `vercel build` |

> **Note:** If Supabase or Vercel secrets are not yet configured, the corresponding deploy job safely skips with a notice in the job summary rather than failing workflow syntax validation.
