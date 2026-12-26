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

## Render Free data loss risk
- Render Free does not provide a persistent disk.
- SQLite data and local uploads are ephemeral.
- Accounts, sessions, saved records, and avatars can disappear after a restart or redeploy.
- Use PostgreSQL and object storage for durable data. Use a persistent disk on a paid tier for temporary staging.

## Staging deploy checklist

### Before deploy
- [ ] Set `NODE_ENV=staging` or `production` as needed.
- [ ] Set `AUTH_SECRET` to a long random value.
- [ ] Set `RESEND_API_KEY` and `EMAIL_FROM`.
- [ ] Set `COOKIE_SECURE=true`.
- [ ] Set `TRUST_PROXY` to the number of proxy hops.
- [ ] Set `FRONTEND_ORIGIN` to the staging URL.
- [ ] For durable data, confirm `DATABASE_URL` points to the PostgreSQL database. For the zero-cost Render Free preview, leave it empty to use SQLite (temporary on Render Free).
- [ ] For durable avatars, confirm `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` are set. Leave them empty to use local storage (temporary on Render Free).
- [ ] Set `APP_URL=https://rentcheck-preview.onrender.com`.
- [ ] Set `GOOGLE_AUTH_ENABLED=false` and `APPLE_AUTH_ENABLED=false` until credentials are ready.
- [ ] Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=https://rentcheck-preview.onrender.com/api/auth/oauth/google/callback`. Then set `GOOGLE_AUTH_ENABLED=true`.
- [ ] Set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, and `APPLE_REDIRECT_URI=https://rentcheck-preview.onrender.com/api/auth/oauth/apple/callback`. Paste the `.p8` key with `\n` line breaks or as a multiline value. Then set `APPLE_AUTH_ENABLED=true`.
- [ ] Register the same callback URLs in Google Cloud Console and the Apple Developer Services ID.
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
- [ ] Sign in with Google using a new and an existing account, then refresh the page and log out.
- [ ] Sign in with Apple using a new and an existing account, then refresh the page and log out.
- [ ] Cancel a provider prompt and confirm the login page shows a clear error.
- [ ] Open My Profile → Connected Accounts and confirm each provider shows the right status and email.
- [ ] Connect a provider from Connected Accounts and confirm the app returns to My Profile with a success notice.
- [ ] Disconnect a provider after reauthentication and confirm the last sign-in method cannot be removed.
- [ ] Sign in with only Google or Apple, set a password in Connected Accounts after confirming the provider, log in with email and password, and disconnect the provider.
- [ ] Check the startup log line `OAuth providers: ...` shows `configured` or `disabled`, with no secrets.
- [ ] Check server logs for errors.
- [ ] Confirm no secrets, codes, or tokens appear in logs.