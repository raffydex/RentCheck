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

The API serves the built frontend from `dist` and the API from the same port. Set `AUTH_SECRET` in production.

## Environment variables

Copy values into your shell or a local `.env` file. The API scripts read `.env` when it exists.

| Name | Use |
|---|---|
| `API_PORT` | API port. Default: `4000`. |
| `API_HOST` | API bind address. Default: `0.0.0.0`. |
| `DATABASE_PATH` | SQLite file path. Default: `server/data/rentcheck.db`. |
| `UPLOADS_DIR` | Avatar upload folder. Default: `server/uploads`. |
| `AUTH_SECRET` | Secret used to hash verification codes. Required in production. |
| `RESEND_API_KEY` | Resend API key for real verification and password reset emails. Without it, codes print in the API log. |
| `EMAIL_FROM` | Sender address for Resend. |
| `FRONTEND_ORIGIN` | Comma-separated allowed browser origins for API calls in development. |
| `SESSION_DAYS` | Session lifetime in days. Default: `30`. |
| `COOKIE_SECURE` | Set to `true` to mark the session cookie Secure. Default: true in production. |
| `TRUST_PROXY` | Number of trusted reverse proxy hops in front of the API. Use `1` for one proxy, `2` for two, `0` for none. The client address is read that many entries from the end of `X-Forwarded-For`, so a client cannot spoof the first entry. Default: `0`. |
| `VITE_API_BASE_URL` | Frontend API base URL. Default: `/api`. |

## Checks

```bash
npm run lint
npm run test:server
npm run build
```

`npm run test:server` runs against temporary databases. It covers the Phase 1 API flow (signup, email verification, login, profile, preferences, avatar upload, saved properties, booking with areas, overlapping bookings, cancel, ownership checks, logout), password reset, suspended accounts, the inspection lifecycle, trusted-proxy client addresses for rate limits, and signup rollback when email sending fails.
