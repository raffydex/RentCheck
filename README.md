# RentCheck

RentCheck is a rental and property discovery app for Nigeria. The frontend uses React 19, Vite 7, and plain CSS. Phase 1 adds a Node.js API with PostgreSQL and connects the existing screens to it. When `DATABASE_URL` is empty, the API uses SQLite files instead. Avatars use Cloudflare R2 when configured and local storage otherwise.

## Run locally

Install packages once:

```bash
npm ci
```

Set `DATABASE_URL` to a PostgreSQL connection string, or leave it empty to use the local SQLite file at `server/data/rentcheck.db`. Then start the API on port 4000:

```bash
npm run api
```

Start the frontend in a second terminal:

```bash
npm run dev
```

Vite runs on port 3000 and sends `/api` requests to the API on port 4000.

In development, the API prints email verification and password reset codes in its terminal:

```text
[email:dev] Verification code for name@example.com: 123456
[email:dev] Password reset code for name@example.com: 654321
```

## Production build

```bash
npm run build
npm start
```

The API serves the built frontend from `dist` and the API from the same port. In production, set `AUTH_SECRET` and `NODE_ENV=production`. Set `DATABASE_URL` to use PostgreSQL. When it is empty, the API uses SQLite at `DATABASE_PATH` (default `server/data/rentcheck.db`). Set the R2 variables to store avatars in R2. Without R2, avatars use local storage in `UPLOADS_DIR`.

## Render Free preview (zero cost)

The preview works without PostgreSQL and R2. Leave `DATABASE_URL` empty and do not set the R2 variables. The API starts with SQLite at `server/data/rentcheck.db` and local avatar storage at `server/uploads`.

Render Free has no persistent disk. Accounts, saved items, bookings, and avatars can disappear after a restart or redeploy. For durable data, set `DATABASE_URL` to a free PostgreSQL database and set the R2 variables.

## Environment variables

Copy values into your shell or a local `.env` file. The API scripts read `.env` when it exists.

| Name | Use |
|---|---|
| `NODE_ENV` | Set to `production` for production mode. Default: `development`. |
| `API_PORT` | API port. Default: `4000`. |
| `API_HOST` | API bind address. Default: `0.0.0.0`. |
| `DATABASE_URL` | PostgreSQL connection string. Use the pooled Neon URL for the app. Optional. When empty, the API uses SQLite. |
| `DATABASE_PATH` | SQLite database file used when `DATABASE_URL` is empty. Default: `server/data/rentcheck.db`. |
| `STORAGE_DRIVER` | `r2` or `local`. Default: `r2` when `R2_BUCKET` is set, otherwise `local`. Production allows `local` as a fallback. |
| `R2_ACCOUNT_ID` | Cloudflare account ID for R2. |
| `R2_BUCKET` | Private R2 bucket name for avatars. |
| `R2_ACCESS_KEY_ID` | R2 API token access key ID. |
| `R2_SECRET_ACCESS_KEY` | R2 API token secret access key. |
| `R2_ENDPOINT` | Optional R2 endpoint. Defaults to the endpoint for `R2_ACCOUNT_ID`. |
| `UPLOADS_DIR` | Local avatar folder for development storage and the SQLite migration source. Default: `server/uploads`. |
| `DIST_DIR` | Built frontend folder served by `npm start`. Default: `dist`. |
| `AUTH_SECRET` | Secret used to hash verification and password reset codes and to sign OAuth state transactions. Required in production. |
| `APP_URL` | Public app URL used for browser redirects after OAuth, for example `https://rentcheck-preview.onrender.com`. Set this in production. |
| `OAUTH_TRANSACTION_TTL_MINUTES` | Lifetime of an OAuth state/nonce/PKCE transaction cookie in minutes. Default: `10`. |
| `GOOGLE_AUTH_ENABLED` | Set to `false` to hide and disable Google sign-in. Default: `true`. |
| `GOOGLE_CLIENT_ID` | Google OAuth Web client ID (server-side only). |
| `GOOGLE_CLIENT_SECRET` | Google OAuth Web client secret (server-side only). |
| `GOOGLE_REDIRECT_URI` | Google OAuth callback URL. Must match the Google Cloud Console value exactly. |
| `APPLE_AUTH_ENABLED` | Set to `false` to hide and disable Apple sign-in. Default: `true`. |
| `APPLE_CLIENT_ID` | Apple Service ID used for Sign in with Apple (server-side only). |
| `APPLE_TEAM_ID` | Apple Developer Team ID. |
| `APPLE_KEY_ID` | Key ID of the Apple Sign in with Apple private key. |
| `APPLE_PRIVATE_KEY` | Contents of the Apple `.p8` private key. Literal `\n` line breaks are supported. Server-side only. |
| `APPLE_REDIRECT_URI` | Apple OAuth callback URL. Must match the Apple Service ID return URL exactly. |
| `RESEND_API_KEY` | Resend API key for real verification and password reset emails. Without it, codes print in the API log. |
| `EMAIL_FROM` | Sender address for Resend. |
| `FRONTEND_ORIGIN` | Comma-separated allowed browser origins for API calls in development. |
| `SESSION_DAYS` | Session lifetime in days. Default: `30`. |
| `SESSION_COOKIE_NAME` | Name of the session cookie. Default: `rc_session`. |
| `COOKIE_SECURE` | Set to `true` to mark the session cookie Secure. Default: `true` in production. |
| `PASSWORD_MIN_LENGTH` | Minimum password length. Default: `8`. |
| `VERIFICATION_CODE_TTL_MINUTES` | Lifetime of email codes in minutes. Default: `10`. |
| `VERIFICATION_MAX_ATTEMPTS` | Wrong-code attempts allowed before a code stops working. Default: `5`. |
| `EXPOSE_DEV_CODE` | Set to `true` to include `dev_code` in the signup response when `RESEND_API_KEY` is empty. Default: `true` outside production. |
| `TRUST_PROXY` | Number of trusted reverse proxy hops in front of the API. Use `1` for one proxy, `2` for two, `0` for none. The client address is read that many entries from the end of `X-Forwarded-For`, so a client cannot spoof the first entry. Default: `0`. |
| `VITE_API_BASE_URL` | Frontend API base URL. Default: `/api`. |

## Google and Apple sign-in

The login and signup screens support Google and Apple OAuth 2.0 / OpenID Connect in addition to email and password. Credentials are read only on the server. Never expose them through `VITE_` variables.

Routes:

- `GET /api/auth/oauth/providers` returns `{ "google": boolean, "apple": boolean }` for button availability.
- `GET /api/auth/oauth/google/start` and `GET /api/auth/oauth/google/callback`.
- `GET /api/auth/oauth/apple/start` and `GET`/`POST /api/auth/oauth/apple/callback` (Apple `form_post`).
- `GET /api/account/identities` lists connected Google and Apple accounts for the signed-in user.
- `POST /api/account/password` lets an OAuth-only user set a password after reauthentication.
- `DELETE /api/account/identities/:provider` disconnects a provider after reauthentication.
- `POST /api/auth/reauth` confirms the current password to allow a disconnect or password change.

Callback URLs to register with the providers:

- Google: `https://rentcheck-preview.onrender.com/api/auth/oauth/google/callback`
- Apple: `https://rentcheck-preview.onrender.com/api/auth/oauth/apple/callback`

Google Cloud Console setup:

1. Create or select a project in Google Cloud Console and open **APIs & Services → OAuth consent screen**. Configure the app name and support email. Add the `openid`, `email`, and `profile` scopes and add test users while the app is in testing.
2. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**. Choose **Web application**.
3. Add the authorized redirect URI `https://rentcheck-preview.onrender.com/api/auth/oauth/google/callback`.
4. Save `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in Render.

Apple Developer setup:

1. In Apple Developer, register an **App ID** with the **Sign in with Apple** capability. Create a **Services ID** for the web (this is `APPLE_CLIENT_ID`).
2. Configure the Services ID with the domain `rentcheck-preview.onrender.com` and the return URL `https://rentcheck-preview.onrender.com/api/auth/oauth/apple/callback`.
3. Create a **Key** with Sign in with Apple enabled and download the `.p8` file once. Save its Key ID as `APPLE_KEY_ID`, the Team ID as `APPLE_TEAM_ID`, and the `.p8` contents as `APPLE_PRIVATE_KEY`.
4. Set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, and `APPLE_REDIRECT_URI` in Render.

How accounts are matched:

- Provider identities live in `user_identities` and are matched by the stable provider `sub` first. Access and refresh tokens are not stored.
- A new verified provider identity creates a normal RentCheck user (no password) and session.
- An existing verified RentCheck email is linked only when the provider reports the email as verified. Unverified local accounts and unverified provider emails are never auto-linked.
- Missing email for a new user returns a clear error on the login screen. Apple private relay emails are supported.
- A signed-in user who starts an OAuth flow links that provider to the current account. One account can hold both Google and Apple identities.
- State, nonce, PKCE, ID token signature/issuer/audience/expiry, and short-lived signed transaction cookies are validated on the server. The Apple client-secret ES256 JWT is generated on the server.
- Missing credentials disable that provider button with a clear message, and the backend returns a clear error; email/password auth keeps working.

Provider switches and diagnostics:

- Set `GOOGLE_AUTH_ENABLED=false` or `APPLE_AUTH_ENABLED=false` to hide and disable a provider. The default is `true`.
- A provider is available only when it is enabled and all of its credentials are set. Missing credentials do not crash the app; email/password auth keeps working.
- Startup logs show a safe state for each provider: `disabled`, `missing_credentials`, or `configured`. No secret values are logged.
- Runtime failures (unreachable provider, bad token, rejected credentials) return clear error codes and never expose raw provider responses.

Connected Accounts:

- Signed-in users see **Connected Accounts** in **My Profile**. Each row shows the provider, connection status, and linked email.
- **Connect** starts an OAuth flow in link mode for the current account only. A provider identity that belongs to another account is rejected.
- **Set password** appears when the account has no password, such as after Google or Apple sign-up. It requires the same reauthentication and lets the user log in with email and password or disconnect a provider.
- **Disconnect** requires reauthentication: the current password for password accounts, or a fresh OAuth confirmation with a linked provider for OAuth-only accounts. Confirmation stays valid for 10 minutes.
- The server refuses to disconnect the last sign-in method. A password or another linked provider must remain.

Render setup:

1. In the Render service, open **Environment** and add `APP_URL`, `AUTH_SECRET`, `GOOGLE_AUTH_ENABLED`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `APPLE_AUTH_ENABLED`, `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, and `APPLE_REDIRECT_URI`. Leave `DATABASE_URL` and the R2 variables unset for the zero-cost SQLite and local storage fallback.
2. Keep `GOOGLE_AUTH_ENABLED` and `APPLE_AUTH_ENABLED` at `false` until both credentials and callback URLs are correct.
3. For `APPLE_PRIVATE_KEY`, paste the full `.p8` contents. Replace real line breaks with `\n` so the value is one line, or paste the key as a multiline value in Render. The server accepts both forms. Never commit the key to Git.
4. Save the variables, then check the startup log line `OAuth providers: Google configured, Apple configured`.
5. Open `https://rentcheck-preview.onrender.com/api/auth/oauth/providers` and confirm both values are `true`.

Google Cloud Console: https://console.cloud.google.com/ — Apple Developer: https://developer.apple.com/

Local development: set `APP_URL=http://localhost:3000` and the provider redirect URIs to `http://localhost:3000/api/auth/oauth/...` (the Vite proxy forwards `/api` to port 4000). Provider consoles may require HTTPS or a registered domain for Apple.

## Checks

```bash
npm run lint
npm run test:server
npm run test:ui
npm run build
```

`npm run test:server` runs 37 tests against embedded PostgreSQL test databases. Set `TEST_DATABASE_DRIVER=sqlite` to run the same tests against SQLite; the migration test always uses PostgreSQL.

- Phase 1 API flow: signup, email verification, login, profile, preferences, avatar upload, saved properties, booking with areas, overlapping bookings, cancel, ownership checks, and logout.
- Password reset by email code, including session revoke and code reuse.
- Suspended accounts blocked on verify, resend, forgot, reset, login, and signed-in routes.
- Inspection lifecycle: `upcoming` to `ongoing` and `completed`, and cancel rules.
- Rate limit client address from trusted proxy chains and `X-Forwarded-For`.
- Signup rollback when the verification email cannot be sent.
- R2 storage put, get, and delete behavior.
- SQLite-to-PostgreSQL and avatar migration.
- SQLite fallback: old data upgrade in place, data kept after restart, production startup with local storage when R2 is not set, and full SQLite flow tests for registration, login, sessions, property browsing, saved properties, booking, OAuth identity creation and lookup, Connected Accounts, reauthentication, and Set Password.
- OAuth: Google and Apple new accounts, second logins, Apple `form_post` and first-login name, missing name, private relay email, existing-account linking, duplicate prevention, both providers on one account, signed-in linking, invalid/expired state, cancelled and failed flows, bad ID tokens, missing credentials, provider enable/disable switches, Connected Accounts listing, reauthentication by password and by provider, setting a password for OAuth-only accounts, disconnect rules, last-method protection, production cookie flags, and logout.

`npm run test:ui` builds the frontend, starts the API on port 4173 with an embedded test database and in-memory avatar storage, and runs Playwright tests for signup, email verification, password reset, login, search, save, booking, cancel, My Inspections, OAuth buttons/error redirects, and setting a password for OAuth-only accounts. Install the browser once with `npx playwright install chromium`. The tests read email codes from the API responses in dev mode.

## Migrate SQLite data

Stop the old app before the final copy. Set `DATABASE_URL` to the direct Neon URL, the R2 variables, `SQLITE_PATH`, and `UPLOADS_DIR`. The target database must be empty. Then run:

```bash
npm run db:migrate:sqlite
```

The script copies all supported tables in foreign-key order and copies `uploads/avatars` to the R2 key prefix `avatars/`. It verifies row counts and uploaded file bytes.

The CI workflow in `.github/workflows/ci.yml` runs `npm run lint`, `npm run test:server`, and `npm run test:ui` (which runs the build) on every push and pull request.
