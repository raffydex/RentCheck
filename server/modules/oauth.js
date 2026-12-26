import { randomUUID } from 'node:crypto'
import {
  ApiError,
  parseCookies,
  sendJson,
  serializeCookie,
} from '../lib/http.js'
import {
  hashPassword,
  isValidEmail,
  normalizeEmail,
  PASSWORD_MAX_LENGTH,
} from '../lib/security.js'
import { createSession, markSessionReauthenticated, requireAuth } from '../lib/session.js'
import { createOAuthUserRecords } from '../db.js'
import {
  OAUTH_PROVIDERS,
  OAuthError,
  randomUrlSafeToken,
  safeStringEquals,
  signOAuthTransaction,
  verifyOAuthTransaction,
} from '../lib/oauth.js'

const TX_COOKIE_NAME = 'rc_oauth_tx'
const TX_COOKIE_PATH = '/api/auth/oauth'
const REAUTH_TTL_MS = 10 * 60 * 1000

function txCookieOptions(config, maxAge) {
  return {
    path: TX_COOKIE_PATH,
    maxAge,
    httpOnly: true,
    secure: config.cookieSecure,
    // Apple posts the callback from appleid.apple.com, so the transaction
    // cookie must be sent on a cross-site POST. Production is HTTPS only.
    sameSite: config.cookieSecure ? 'None' : 'Lax',
  }
}

function transactionCookie(config, value) {
  return serializeCookie(
    TX_COOKIE_NAME,
    value,
    txCookieOptions(config, config.oauthTransactionTtlMinutes * 60),
  )
}

function clearTransactionCookie(config) {
  return serializeCookie(TX_COOKIE_NAME, '', txCookieOptions(config, 0))
}

function resolveAppBaseUrl(ctx) {
  if (ctx.config.appUrl) return ctx.config.appUrl

  const origin = ctx.req.headers.origin
  if (typeof origin === 'string' && ctx.config.frontendOrigins.includes(origin)) {
    return origin
  }

  const referer = ctx.req.headers.referer
  if (typeof referer === 'string') {
    try {
      const refererOrigin = new URL(referer).origin
      if (ctx.config.frontendOrigins.includes(refererOrigin)) return refererOrigin
    } catch {
      // Ignore a malformed Referer header.
    }
  }

  const forwardedProto = String(ctx.req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim()
  const proto = ctx.config.cookieSecure || forwardedProto === 'https' ? 'https' : 'http'
  const host = String(ctx.req.headers.host ?? '').trim()
  const safeHost = /^[a-z0-9.\-:[\]]+$/i.test(host) ? host : 'localhost'
  return `${proto}://${safeHost}`
}

function redirectToApp(ctx, { error, cookies = [], params = {} }) {
  const base = resolveAppBaseUrl(ctx)
  const query = new URLSearchParams()
  if (error) query.set('oauth_error', error)
  else query.set('oauth', 'success')
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value)
  }
  if (cookies.length > 0) ctx.res.setHeader('Set-Cookie', cookies)
  ctx.res.writeHead(302, {
    Location: `${base}/?${query.toString()}`,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  })
  ctx.res.end()
}

function sanitizeName(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 100) : ''
}

function defaultNames(email, firstName, lastName) {
  let first = sanitizeName(firstName)
  let last = sanitizeName(lastName)
  if (!first) {
    const localPart = email.split('@')[0] ?? ''
    const cleaned = localPart.replace(/[._-]+/g, ' ').trim()
    first = sanitizeName(cleaned) || 'RentCheck'
  }
  return { firstName: first, lastName: last }
}

async function findIdentityUser(db, provider, sub) {
  const { rows } = await db.query(`
    SELECT
      ui.id AS identity_id,
      ui.provider_email,
      ui.email_verified,
      u.id AS user_id,
      u.email,
      u.status,
      u.email_verified_at
    FROM user_identities ui
    JOIN users u ON u.id = ui.user_id
    WHERE ui.provider = $1 AND ui.provider_user_id = $2
  `, [provider, sub])
  return rows[0] ?? null
}

async function insertIdentity(db, { userId, provider, sub, providerEmail, emailVerified }) {
  const now = new Date()
  await db.query(`
    INSERT INTO user_identities (
      id, user_id, provider, provider_user_id, provider_email, email_verified,
      last_login_at, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  `, [
    randomUUID(),
    userId,
    provider,
    sub,
    providerEmail || null,
    Boolean(emailVerified),
    now,
    now,
    now,
  ])
}

async function touchIdentity(db, identityId, providerEmail, emailVerified) {
  const now = new Date()
  const email = normalizeEmail(providerEmail)
  if (!email) {
    await db.query(`
      UPDATE user_identities
      SET last_login_at = $1, updated_at = $2
      WHERE id = $3
    `, [now, now, identityId])
    return
  }
  await db.query(`
    UPDATE user_identities
    SET provider_email = $1, email_verified = $2, last_login_at = $3, updated_at = $4
    WHERE id = $5
  `, [email, Boolean(emailVerified), now, now, identityId])
}

async function hasDifferentProviderIdentity(db, userId, provider, sub) {
  const { rows } = await db.query(
    'SELECT provider_user_id FROM user_identities WHERE user_id = $1 AND provider = $2',
    [userId, provider],
  )
  return Boolean(rows[0] && rows[0].provider_user_id !== sub)
}

async function resolveLoginAccount(db, identity, attempt = 0) {
  const { provider, sub } = identity

  const existingIdentity = await findIdentityUser(db, provider, sub)
  if (existingIdentity) {
    if (existingIdentity.status !== 'active') throw new OAuthError('account_suspended')
    await touchIdentity(
      db,
      existingIdentity.identity_id,
      identity.email,
      identity.emailVerified,
    )
    return { userId: existingIdentity.user_id }
  }

  const email = normalizeEmail(identity.email)
  if (!email || !isValidEmail(email)) throw new OAuthError('email_unavailable')
  if (!identity.emailVerified) throw new OAuthError('email_unverified')

  const { rows } = await db.query(
    'SELECT id, email_verified_at, status FROM users WHERE email = $1',
    [email],
  )
  const existingUser = rows[0]

  if (existingUser) {
    if (existingUser.status !== 'active') throw new OAuthError('account_suspended')
    if (!existingUser.email_verified_at) throw new OAuthError('account_unverified')
    if (await hasDifferentProviderIdentity(db, existingUser.id, provider, sub)) {
      throw new OAuthError('provider_already_connected')
    }
    try {
      await insertIdentity(db, {
        userId: existingUser.id,
        provider,
        sub,
        providerEmail: email,
        emailVerified: true,
      })
      return { userId: existingUser.id }
    } catch (error) {
      if (error?.code === '23505' && attempt < 2) {
        return resolveLoginAccount(db, identity, attempt + 1)
      }
      throw error
    }
  }

  const names = defaultNames(email, identity.firstName, identity.lastName)
  try {
    const userId = await createOAuthUserRecords(db, {
      firstName: names.firstName,
      lastName: names.lastName,
      email,
      provider,
      sub,
      providerEmail: email,
      emailVerified: true,
    })
    return { userId }
  } catch (error) {
    if (error?.code === '23505' && attempt < 2) {
      return resolveLoginAccount(db, identity, attempt + 1)
    }
    throw error
  }
}

async function linkAccount(db, user, identity) {
  const { provider, sub } = identity
  const existingIdentity = await findIdentityUser(db, provider, sub)
  if (existingIdentity) {
    if (existingIdentity.user_id !== user.id) throw new OAuthError('identity_in_use')
    await touchIdentity(db, existingIdentity.identity_id, identity.email, identity.emailVerified)
    return
  }

  if (await hasDifferentProviderIdentity(db, user.id, provider, sub)) {
    throw new OAuthError('provider_already_connected')
  }

  try {
    await insertIdentity(db, {
      userId: user.id,
      provider,
      sub,
      providerEmail: normalizeEmail(identity.email),
      emailVerified: identity.emailVerified,
    })
  } catch (error) {
    if (error?.code === '23505') {
      const raced = await findIdentityUser(db, provider, sub)
      if (raced && raced.user_id !== user.id) throw new OAuthError('identity_in_use')
      if (raced) return
    }
    throw error
  }
}

export function providers(ctx) {
  sendJson(ctx.res, 200, ctx.oauth.availability())
}

export async function start(ctx) {
  const provider = ctx.params.provider
  if (!OAUTH_PROVIDERS.includes(provider)) {
    throw new ApiError(404, 'OAUTH_PROVIDER_UNKNOWN', 'Unknown sign-in provider.')
  }

  const retryAfter = ctx.limiters.oauthStart.check(ctx.clientAddress)
  if (retryAfter !== null) {
    redirectToApp(ctx, { error: 'rate_limited' })
    return
  }

  if (!ctx.oauth.providerConfigured(provider)) {
    redirectToApp(ctx, { error: `${provider}_unavailable` })
    return
  }

  const returnToAccount = ctx.url.searchParams.get('return') === 'account'
  const purpose = ctx.url.searchParams.get('purpose') === 'reauth'
  if (purpose && !ctx.user) {
    redirectToApp(ctx, { error: 'reauth_required' })
    return
  }

  const transaction = {
    provider,
    state: randomUrlSafeToken(32),
    nonce: randomUrlSafeToken(32),
    verifier: randomUrlSafeToken(48),
    mode: purpose ? 'reauth' : ctx.user ? 'link' : 'login',
  }
  if (ctx.user) transaction.linkUserId = ctx.user.id
  if (ctx.user && (returnToAccount || purpose)) transaction.returnTo = 'account'

  let authorizationUrl
  try {
    authorizationUrl = ctx.oauth.createAuthorizationUrl(provider, transaction)
  } catch (error) {
    const code = error instanceof OAuthError ? error.code : `${provider}_unavailable`
    redirectToApp(ctx, { error: code })
    return
  }

  ctx.res.setHeader(
    'Set-Cookie',
    transactionCookie(ctx.config, signOAuthTransaction(ctx.config, transaction)),
  )
  ctx.res.writeHead(302, {
    Location: authorizationUrl,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  })
  ctx.res.end()
}

export async function callback(ctx) {
  const provider = ctx.params.provider
  if (!OAUTH_PROVIDERS.includes(provider)) {
    throw new ApiError(404, 'OAUTH_PROVIDER_UNKNOWN', 'Unknown sign-in provider.')
  }

  const clearCookie = clearTransactionCookie(ctx.config)
  const fail = (code, params = {}) =>
    redirectToApp(ctx, { error: code, cookies: [clearCookie], params })

  const retryAfter = ctx.limiters.oauthCallback.check(ctx.clientAddress)
  if (retryAfter !== null) {
    fail('rate_limited')
    return
  }

  const params = new URLSearchParams(ctx.url.search)
  if (ctx.req.method === 'POST' && ctx.body && typeof ctx.body === 'object') {
    for (const [key, value] of Object.entries(ctx.body)) {
      if (!params.has(key)) params.set(key, String(value))
    }
  }

  const cookies = parseCookies(ctx.req)
  const transaction = verifyOAuthTransaction(ctx.config, cookies[TX_COOKIE_NAME])
  const accountReturn = transaction?.returnTo === 'account'
  const failFlow = (code) => fail(code, accountReturn ? { oauth_return: 'account' } : {})
  if (!transaction || transaction.provider !== provider) {
    failFlow('state_invalid')
    return
  }

  const state = params.get('state') ?? ''
  if (
    !state ||
    typeof transaction.state !== 'string' ||
    !safeStringEquals(transaction.state, state) ||
    typeof transaction.nonce !== 'string' ||
    typeof transaction.verifier !== 'string'
  ) {
    failFlow('state_invalid')
    return
  }

  const providerError = params.get('error')
  if (providerError) {
    failFlow(providerError === 'access_denied' ? 'cancelled' : 'provider_error')
    return
  }

  const code = params.get('code') ?? ''
  if (!code) {
    failFlow('invalid_provider_response')
    return
  }

  let identity
  try {
    const idToken = await ctx.oauth.exchangeCode(provider, {
      code,
      verifier: transaction.verifier,
    })
    const payload = await ctx.oauth.verifyIdToken(provider, idToken, {
      nonce: transaction.nonce,
    })
    identity = ctx.oauth.extractIdentity(provider, payload, params.get('user') ?? '')
    if (!identity.sub) throw new OAuthError('invalid_id_token')
  } catch (error) {
    if (error instanceof OAuthError) {
      failFlow(error.code)
      return
    }
    console.error('OAuth callback failed with an unexpected error.')
    failFlow('oauth_failed')
    return
  }

  try {
    if (transaction.mode === 'link') {
      if (!ctx.user || ctx.user.id !== transaction.linkUserId) {
        failFlow('link_session_expired')
        return
      }
      await linkAccount(ctx.db, ctx.user, identity)
      const params = transaction.returnTo === 'account'
        ? { oauth_return: 'account', connected: provider }
        : {}
      redirectToApp(ctx, { cookies: [clearCookie], params })
      return
    }

    if (transaction.mode === 'reauth') {
      if (!ctx.user || ctx.user.id !== transaction.linkUserId) {
        failFlow('reauth_required')
        return
      }
      const existing = await findIdentityUser(ctx.db, provider, identity.sub)
      if (!existing) {
        failFlow('identity_not_linked')
        return
      }
      if (existing.user_id !== ctx.user.id) {
        failFlow('identity_in_use')
        return
      }
      await markSessionReauthenticated(ctx.db, ctx.user.id, ctx.user.sessionToken)
      redirectToApp(ctx, {
        cookies: [clearCookie],
        params: { oauth_return: 'account', reauthenticated: provider },
      })
      return
    }

    const { userId } = await resolveLoginAccount(ctx.db, identity)
    const session = await createSession(ctx.db, ctx.config, userId)
    redirectToApp(ctx, { cookies: [session.cookie, clearCookie] })
  } catch (error) {
    if (error instanceof OAuthError) {
      failFlow(error.code)
      return
    }
    console.error('OAuth account resolution failed with an unexpected error.')
    failFlow('oauth_failed')
  }
}

function isReauthFresh(user) {
  if (!user.reauthenticatedAt) return false
  return Date.now() - new Date(user.reauthenticatedAt).getTime() < REAUTH_TTL_MS
}

export async function listIdentities(ctx) {
  const user = requireAuth(ctx)
  const { rows: userRows } = await ctx.db.query(
    'SELECT email, password_hash FROM users WHERE id = $1',
    [user.id],
  )
  const account = userRows[0]
  if (!account) throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Account not found.')

  const { rows: identities } = await ctx.db.query(`
    SELECT provider, provider_email
    FROM user_identities
    WHERE user_id = $1
  `, [user.id])

  const hasPassword = Boolean(account.password_hash)
  const authMethodCount = identities.length + (hasPassword ? 1 : 0)
  const providers = OAUTH_PROVIDERS.map((provider) => {
    const identity = identities.find((row) => row.provider === provider)
    return {
      provider,
      available: ctx.oauth.providerConfigured(provider),
      connected: Boolean(identity),
      email: identity ? identity.provider_email || account.email : null,
      can_disconnect: Boolean(identity) && authMethodCount > 1,
    }
  })

  sendJson(ctx.res, 200, {
    has_password: hasPassword,
    reauthenticated: isReauthFresh(user),
    providers,
  })
}

export async function setPassword(ctx) {
  const user = requireAuth(ctx)
  if (!isReauthFresh(user)) {
    throw new ApiError(
      403,
      'REAUTH_REQUIRED',
      'Confirm your identity before you set a password.',
    )
  }

  const retryAfter = ctx.limiters.accountPassword.check(`${user.id}:${ctx.clientAddress}`)
  if (retryAfter !== null) {
    ctx.res.setHeader('Retry-After', String(retryAfter))
    throw new ApiError(429, 'RATE_LIMITED', 'Too many requests. Try again later.')
  }

  const password = typeof ctx.body.password === 'string' ? ctx.body.password : ''
  const fields = {}
  if (password.length > PASSWORD_MAX_LENGTH) {
    fields.password = `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`
  } else if (password.length < ctx.config.passwordMinLength) {
    fields.password = `Use at least ${ctx.config.passwordMinLength} characters.`
  }
  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'INVALID_INPUT', 'Check the password.', fields)
  }

  const { rows } = await ctx.db.query(
    'SELECT password_hash FROM users WHERE id = $1',
    [user.id],
  )
  const account = rows[0]
  if (!account) throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Account not found.')
  if (account.password_hash) {
    throw new ApiError(
      409,
      'PASSWORD_ALREADY_SET',
      'Your account already has a password. Use Forgot Password to change it.',
    )
  }

  const passwordHash = await hashPassword(password)
  const result = await ctx.db.query(
    'UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3 AND password_hash IS NULL',
    [passwordHash, new Date(), user.id],
  )
  if (result.rowCount === 0) {
    throw new ApiError(
      409,
      'PASSWORD_ALREADY_SET',
      'Your account already has a password. Use Forgot Password to change it.',
    )
  }

  sendJson(ctx.res, 200, { has_password: true })
}

export async function disconnect(ctx) {
  const user = requireAuth(ctx)
  const provider = ctx.params.provider
  if (!OAUTH_PROVIDERS.includes(provider)) {
    throw new ApiError(404, 'IDENTITY_NOT_CONNECTED', 'This sign-in provider is not connected.')
  }
  if (!isReauthFresh(user)) {
    throw new ApiError(
      403,
      'REAUTH_REQUIRED',
      'Confirm your identity before you disconnect a sign-in method.',
    )
  }

  const { rows: userRows } = await ctx.db.query(
    'SELECT password_hash FROM users WHERE id = $1',
    [user.id],
  )
  const { rows: identities } = await ctx.db.query(
    'SELECT provider FROM user_identities WHERE user_id = $1',
    [user.id],
  )
  if (!identities.some((row) => row.provider === provider)) {
    throw new ApiError(404, 'IDENTITY_NOT_CONNECTED', 'This sign-in provider is not connected.')
  }

  const authMethodCount = identities.length + (userRows[0]?.password_hash ? 1 : 0)
  if (authMethodCount <= 1) {
    throw new ApiError(
      409,
      'LAST_AUTH_METHOD',
      'You cannot disconnect your only sign-in method. Add a password or another provider first.',
    )
  }

  await ctx.db.query(
    'DELETE FROM user_identities WHERE user_id = $1 AND provider = $2',
    [user.id, provider],
  )
  sendJson(ctx.res, 200, { disconnected: provider })
}
