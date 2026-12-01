# CpLore — Codeforces Analyzer (MVP)

CpLore is a desktop-first public web analyzer for Codeforces handles. Given any valid handle, anyone can view every problem from every contest that handle attended (live, virtual, or out-of-competition), with clear color-coded statuses (paired with text labels and icons), failure breakdowns ("3 WA, 1 CE"), division twin resolution, and 20-per-page pagination preserving all sorting and filter state in the URL query parameters.

CpLore is not affiliated with Codeforces.

---

## Stack

- **Hosting:** Vercel Hobby (Region: `bom1` Mumbai)
- **Database:** Supabase Free (Postgres in Mumbai `ap-south-1`)
- **Limiter & Throttle:** Upstash Redis Free
- **Source Code & CI:** GitHub Actions (`tsc --noEmit` + `vitest run`)

CpLore follows the Codeforces API convention of at most one request every 2 seconds: every outbound Codeforces call goes through a global throttle with a 2.1-second gap between requests.

---

## Known Issues

- **`postcss <=8.5.22` in `npm audit --omit=dev`:**
  Next.js 15.5.29 bundles PostCSS internally for build-time stylesheet transformations during `next build`. PostCSS is never executed at runtime on untrusted user-supplied CSS, so production is unaffected. The only fix `npm audit fix --force` offers is an upgrade to Next.js 16, a breaking major version, so it is intentionally not applied.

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

If the Upstash credentials are not set, local development and tests fall back to an in-memory throttle and rate limiter. Production (`VERCEL_ENV=production`) fails closed instead.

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
   Paste and execute the contents of `supabase/migrations_prod/0002_schedules.sql` in the Supabase PROD SQL Editor. This migration lives outside `supabase/migrations/` so that `supabase db push` never creates production `pg_cron` schedules in local or DEV databases.

---

## License

[MIT](LICENSE) © 2026 Arpit Yadav
