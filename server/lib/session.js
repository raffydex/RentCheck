import { randomUUID } from 'node:crypto'
import {
  ApiError,
  parseCookies,
  serializeCookie,
} from './http.js'
import {
  createSessionToken,
  hashToken,
} from './security.js'

export async function userSessionPayload(db, userId) {
  const { rows } = await db.query(`
    SELECT
      u.id, u.email, u.email_verified_at, u.status,
      p.first_name, p.last_name, p.phone, p.avatar_url,
      pref.inspection_interest, pref.notifications_enabled
    FROM users u
    JOIN user_profiles p ON p.user_id = u.id
    JOIN user_preferences pref ON pref.user_id = u.id
    WHERE u.id = $1
  `, [userId])
  const row = rows[0]

  if (!row) return null

  return {
    user: {
      id: row.id,
      email: row.email,
      email_verified: Boolean(row.email_verified_at),
      first_name: row.first_name,
      last_name: row.last_name,
    },
    profile: {
      first_name: row.first_name,
      last_name: row.last_name,
      email: row.email,
      phone: row.phone,
      avatar_url: row.avatar_url,
    },
    preferences: {
      inspection_interest: Boolean(row.inspection_interest),
      notifications_enabled: Boolean(row.notifications_enabled),
    },
  }
}

export async function createSession(db, config, userId) {
  const token = createSessionToken()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + config.sessionDays * 24 * 60 * 60 * 1000)

  await db.query(`
    INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
    VALUES ($1, $2, $3, $4, $5)
  `, [
    randomUUID(),
    userId,
    hashToken(token),
    expiresAt,
    now,
  ])

  const maxAge = config.sessionDays * 24 * 60 * 60
  return {
    token,
    cookie: serializeCookie(config.sessionCookieName, token, {
      maxAge,
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'Lax',
    }),
    maxAge,
  }
}

export function clearSessionCookie(config) {
  return serializeCookie(config.sessionCookieName, '', {
    maxAge: 0,
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'Lax',
  })
}

export function getSessionToken(req, config) {
  const cookies = parseCookies(req)
  return cookies[config.sessionCookieName] ?? ''
}

export async function getAuthenticatedUser(req, db, config) {
  const token = getSessionToken(req, config)
  if (!token) return null

  const now = new Date()
  const { rows } = await db.query(`
    SELECT
      u.id, u.email, u.email_verified_at, u.status, s.reauthenticated_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = $1
      AND s.revoked_at IS NULL
      AND s.expires_at > $2
      AND u.status = 'active'
  `, [hashToken(token), now])
  const row = rows[0]

  if (!row) return null

  return {
    id: row.id,
    email: row.email,
    email_verified_at: row.email_verified_at,
    status: row.status,
    reauthenticatedAt: row.reauthenticated_at,
    sessionToken: token,
  }
}

export async function markSessionReauthenticated(db, userId, token, now = new Date()) {
  if (!token) return
  await db.query(`
    UPDATE sessions
    SET reauthenticated_at = $1
    WHERE token_hash = $2 AND user_id = $3 AND revoked_at IS NULL
  `, [now, hashToken(token), userId])
}

export function requireAuth(ctx) {
  if (!ctx.user) {
    throw new ApiError(401, 'AUTH_REQUIRED', 'Log in to continue.')
  }
  return ctx.user
}

export async function revokeCurrentSession(req, db, config) {
  const token = getSessionToken(req, config)
  if (!token) return
  await db.query(`
    UPDATE sessions
    SET revoked_at = $1
    WHERE token_hash = $2 AND revoked_at IS NULL
  `, [new Date(), hashToken(token)])
}
