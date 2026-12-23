# Staging Deploy Checklist

## Decisions (production)
- Database: PostgreSQL on Neon. Migrate from SQLite before launch.
- Hosting: Render web service with auto-deploy from Git.
- Media storage: Cloudflare R2 for property photos and avatars.

## Options and trade-offs

### Database
- SQLite on a persistent volume (Render, Railway, Fly.io). Low cost and no migration. One writer at a time. Risk of data loss if the volume is lost.
- PostgreSQL on Neon or Supabase free tier. Better concurrency and backups. Requires migration from SQLite and schema changes.
- PostgreSQL on Railway or Render paid tier. Managed backups and upgrades. Higher monthly cost.

Low-cost default: SQLite on a persistent volume for staging. Move to PostgreSQL before production traffic.

### Hosting
- Render web service. Easy setup and auto-deploy from Git. Free tier sleeps. Paid tier keeps the app always on.
- Railway. Simple config and volumes. Usage-based billing. Can grow cost with traffic.
- Fly.io. Good for SQLite volumes and regions. More setup steps.

Low-cost default: Render free or low tier for staging.

### Media storage
- Local disk in the uploads folder. No extra service. Files lost on redeploy unless on a volume.
- Cloudflare R2. S3-compatible and low egress cost. Needs code changes to upload and serve files.
- Supabase Storage. Easy API and CDN. Free tier limits. Vendor lock-in.

Low-cost default: local disk on a persistent volume for staging. Move to R2 before production.

## Staging deploy checklist

### Before deploy
- [ ] Set `NODE_ENV=staging` or `production` as needed.
- [ ] Set `AUTH_SECRET` to a long random value.
- [ ] Set `RESEND_API_KEY` and `EMAIL_FROM`.
- [ ] Set `COOKIE_SECURE=true`.
- [ ] Set `TRUST_PROXY` to the number of proxy hops.
- [ ] Set `FRONTEND_ORIGIN` to the staging URL.
- [ ] Confirm `DATABASE_PATH` points to the persistent volume.
- [ ] Confirm `UPLOADS_DIR` points to the persistent volume.
- [ ] Run `npm run lint`, `npm run test:server`, `npm run test:ui`, and `npm run build`.

### HTTPS
- [ ] Enable HTTPS on the hosting platform.
- [ ] Confirm the app redirects HTTP to HTTPS.
- [ ] Confirm cookies are marked Secure.

### Secrets
- [ ] Store secrets in the host secret manager, not in code or `.env` files.
- [ ] Do not commit `.env` or database files.
- [ ] Rotate `AUTH_SECRET` if it was ever shared.

### Backups
- [ ] Schedule daily database backups.
- [ ] Test a restore from backup.
- [ ] Back up the uploads volume.

### Real email send test
- [ ] Register a test account with a real email address.
- [ ] Confirm the verification email arrives.
- [ ] Reset a password and confirm the reset email arrives.
- [ ] Book an inspection and confirm the notification email arrives.

### After deploy
- [ ] Open the staging URL and load the Home page.
- [ ] Sign up, verify, log in, search, save, book, and cancel.
- [ ] Check server logs for errors.
- [ ] Confirm no secrets appear in logs.