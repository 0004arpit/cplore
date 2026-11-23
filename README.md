# CpLore — Codeforces Analyzer (Phase 1 MVP)

CpLore is a desktop-first public web analyzer for Codeforces handles. Given any valid handle, anyone can view every problem from every contest that handle attended (live, virtual, or out-of-competition), with clear color-coded statuses (paired with text labels and icons), failure breakdowns ("3 WA, 1 CE"), division twin resolution, and 20-per-page pagination preserving all sorting and filter state in the URL query parameters.

CpLore is not affiliated with Codeforces.

---

## Free Services Stack & Limits Notice

- **Hosting:** Vercel Hobby (Region: `bom1` Mumbai)
- **Database:** Supabase Free (Postgres in Mumbai `ap-south-1`)
- **Limiter & Throttle:** Upstash Redis Free
- **Source Code & CI:** GitHub Actions (`tsc --noEmit` + `vitest run`)

> [!IMPORTANT]
> **Codeforces API Limits Notice:**
> `codeforces.com/apiHelp` was checked on `2026-11-23` (machine date) and returned a Cloudflare Turnstile managed challenge, blocking automated agent scraping per policy.
> 
> Owner re-checked limits on: ___________________
> 
> Expected rule per spec & API convention: 1 request per 2 seconds, strictly safeguarded via global throttle (2.1s delay between Codeforces requests).

---

## Known Issues

- **`postcss <=8.5.22` in `npm audit --omit=dev`:**
  Next.js 15.5.29 bundles PostCSS internally for build-time stylesheet transformations during `next build`. PostCSS is never executed at runtime on untrusted user-supplied CSS in production. Resolving this advisory via `npm audit fix --force` would install Next.js 16 (major breaking change). Production runtime is unaffected. Do NOT run `npm audit fix --force` or upgrade to Next.js 16 without owner approval.

---

## Approved Deviations

- **D1 (Migration 0002 Placement):** Migration `0002_schedules.sql` is placed in `supabase/migrations_prod/` instead of `supabase/migrations/`. This ensures that local development and DEV environments using `supabase db push` are never populated with production `pg_cron` schedules or invalid webhook URLs. Migration 0002 is executed manually on PROD only.
- **D2 (Strict Error Classification):** Only true Codeforces API failures after retry (or 50s deadline timeouts) return 503 `{"error":"codeforces_unavailable","message":"Codeforces is not responding."}`. Missing env vars, database errors, or unexpected runtime exceptions return 500 `{"error":"server_error","message":"Something went wrong."}` and log error name and message only (never secrets) server-side.
- **D3 (Catalogue Verification Script):** `scripts/check-catalog.ts` provides a read-only script using `getAdminClient()` that counts contests, problems, and verifies Div 1 / Div 2 canonical twin relationships, printing counts and IDs only (never secrets).
- **D4 (Pinned Security Dependencies):** Pinned exact versions `next: "15.5.29"`, `zod: "4.6.7"`, and `@supabase/supabase-js: "2.119.2"` to resolve critical/high CVEs in earlier releases.
- **D5 (Whitespace Normalization):** Normalized trailing newlines across files in commit `05ddbef`.
- **D6 (Migration 0007 Service Role Grants):** Migration `supabase/migrations/0007_service_role_grants.sql` explicitly grants `ALL` on tables `contests`, `problems`, `handle_cache`, `sync_state` to `service_role` to fix PostgreSQL 42501 error due to omission in migration 0001. On fresh setups or CLI `--include-all`, 0007 applies cleanly after 0001 without table or routine ordering conflicts.
- **D7 (50-Second Internal Deadline):** Outbound Codeforces calls enforce an internal 50-second AbortController timeout to gracefully return 503 `codeforces_unavailable` without writing to `handle_cache` before Vercel hard kills the function at 60s.
- **D8 (In-Memory Throttle Fallback in DEV):** Codeforces 2.1s request throttle and IP rate limiter use an in-memory fallback in local development and test environments when Upstash credentials are not configured, failing closed only in production (`VERCEL_ENV === "production"`).
- **D9 (ThemeToggle and Header Search UX):** Desktop-first header search with `/` keyboard shortcut, and `ThemeToggle` with dark-mode default and `localStorage` error handling.

---

## Local Development & Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Variables
Copy `.env.example` to `.env.local` and configure your credentials:
```bash
cp .env.example .env.local
```
Required variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `PLATFORM_CODEFORCES=on`

### 3. Run Development Server
```bash
npm run dev
```

### 4. Run Pure Logic Tests
```bash
npm test
# Or: npx vitest run
```

### 5. Type Checking & Production Build
```bash
npx tsc --noEmit
npm run build
```

---

## Running Scripts

### Codeforces Catalogue Sync
To populate or update contests and problems in your database:
```bash
npm run sync:cf
```

### Canary Health Check
To verify live outbound connectivity to the Codeforces API and check response times:
```bash
npm run canary
```

### Triggering Cron Routes Manually in DEV
DEV schedules are intentionally not created. You can trigger DEV cron routes manually via curl:
```bash
# Trigger 15-minute tick:
curl -X POST http://localhost:3000/api/cron/tick \
  -H "Authorization: Bearer <CRON_SECRET>" \
  -H "Content-Type: application/json"

# Trigger nightly problem sync:
curl -X POST http://localhost:3000/api/cron/sync-problems \
  -H "Authorization: Bearer <CRON_SECRET>" \
  -H "Content-Type: application/json"
```

---

## Production Deployment Notes

1. **Vercel Settings:**
   - Function Region: `bom1` (Mumbai).
   - Deployment Protection ("Vercel Authentication"): Must be **OFF** for the production domain (`cplore.vercel.app`), otherwise Supabase `pg_net` cannot reach `/api/cron/*`.
2. **Supabase PROD Vault Secret:**
   Execute in the Supabase PROD SQL Editor:
   ```sql
   select vault.create_secret('<YOUR_CRON_SECRET>', 'cron_secret');
   ```
3. **Apply Migration 0002 on PROD:**
   Paste and execute the contents of `supabase/migrations_prod/0002_schedules.sql` in the Supabase PROD SQL Editor.

