# RentCheck

RentCheck is a rental and property discovery app for Nigeria. The frontend uses React 19, Vite 7, and plain CSS. Phase 1 adds a Node.js API with SQLite and connects the existing screens to it.

## Run locally

Install packages once:

```bash
npm ci
```

Start the API on port 4000:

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

The API serves the built frontend from `dist` and the API from the same port. Set `AUTH_SECRET` in production, and set `NODE_ENV=production`.

## Environment variables

Copy values into your shell or a local `.env` file. The API scripts read `.env` when it exists.

| Name | Use |
|---|---|
| `NODE_ENV` | Set to `production` for production mode. Default: `development`. |
| `API_PORT` | API port. Default: `4000`. |
| `API_HOST` | API bind address. Default: `0.0.0.0`. |
| `DATABASE_PATH` | SQLite file path. Default: `server/data/rentcheck.db`. |
| `UPLOADS_DIR` | Avatar upload folder. Default: `server/uploads`. |
| `DIST_DIR` | Built frontend folder served by `npm start`. Default: `dist`. |
| `AUTH_SECRET` | Secret used to hash verification and password reset codes. Required in production. |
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

## Checks

```bash
npm run lint
npm run test:server
npm run test:ui
npm run build
```

`npm run test:server` runs 6 tests against temporary databases:

- Phase 1 API flow: signup, email verification, login, profile, preferences, avatar upload, saved properties, booking with areas, overlapping bookings, cancel, ownership checks, and logout.
- Password reset by email code, including session revoke and code reuse.
- Suspended accounts blocked on verify, resend, forgot, reset, login, and signed-in routes.
- Inspection lifecycle: `upcoming` to `ongoing` and `completed`, and cancel rules.
- Rate limit client address from trusted proxy chains and `X-Forwarded-For`.
- Signup rollback when the verification email cannot be sent.

`npm run test:ui` builds the frontend, starts the API on port 4173 with a temporary database in `test-artifacts`, and runs Playwright tests for signup, email verification, password reset, login, search, save, booking, cancel, and My Inspections. Install the browser once with `npx playwright install chromium`. The tests read email codes from the API responses in dev mode.

The CI workflow in `.github/workflows/ci.yml` runs `npm run lint`, `npm run test:server`, and `npm run test:ui` (which runs the build) on every push and pull request.
