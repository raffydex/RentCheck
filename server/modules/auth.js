import { randomUUID } from 'node:crypto'
import {
  ApiError,
  sendJson,
  sendNoContent,
} from '../lib/http.js'
import {
  addMinutes,
  generateVerificationCode,
  hashPassword,
  hashVerificationCode,
  isNonEmptyString,
  isValidEmail,
  normalizeEmail,
  PASSWORD_MAX_LENGTH,
  safeHashEquals,
  verifyPassword,
} from '../lib/security.js'
import {
  clearSessionCookie,
  createSession,
  requireAuth,
  revokeCurrentSession,
  userSessionPayload,
} from '../lib/session.js'
import { createUserRecords } from '../db.js'

function setSessionCookie(res, cookie) {
  res.setHeader('Set-Cookie', cookie)
}

function checkRateLimit(ctx, limiter, key) {
  const retryAfter = limiter.check(key)
  if (retryAfter !== null) {
    ctx.res.setHeader('Retry-After', String(retryAfter))
    throw new ApiError(429, 'RATE_LIMITED', 'Too many requests. Try again later.')
  }
}

function codeHashFor(ctx, userId, code) {
  return hashVerificationCode(
    ctx.config.authSecret || 'rentcheck-development-code-secret',
    userId,
    code,
  )
}

async function issueVerificationCode(ctx, userId, email, purpose = 'verify') {
  const code = generateVerificationCode()
  const now = new Date()
  const expiresAt = addMinutes(now, ctx.config.verificationCodeTtlMinutes)
  const codeHash = codeHashFor(ctx, userId, code)

  await ctx.emailSender({ to: email, code, purpose })
  ctx.db.exec('BEGIN')
  try {
    ctx.db.prepare(`
      UPDATE email_verification_codes
      SET consumed_at = ?
      WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL
    `).run(now.toISOString(), userId, purpose)
    ctx.db.prepare(`
      INSERT INTO email_verification_codes (id, user_id, purpose, code_hash, expires_at, attempts, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(randomUUID(), userId, purpose, codeHash, expiresAt.toISOString(), now.toISOString())
    ctx.db.exec('COMMIT')
  } catch (error) {
    ctx.db.exec('ROLLBACK')
    throw error
  }
  return code
}

function getActiveCode(db, userId, purpose) {
  return db.prepare(`
    SELECT * FROM email_verification_codes
    WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
  `).get(userId, purpose)
}

function checkActiveCode(ctx, user, purpose, code) {
  const now = new Date()
  const record = getActiveCode(ctx.db, user.id, purpose)
  if (!record || record.expires_at <= now.toISOString()) {
    throw new ApiError(400, 'CODE_EXPIRED', 'This code has expired. Ask for a new code.', {
      code: 'This code has expired.',
    })
  }
  if (record.attempts >= ctx.config.verificationMaxAttempts) {
    throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many wrong codes. Ask for a new code.', {
      code: 'Ask for a new code.',
    })
  }

  const expectedHash = codeHashFor(ctx, user.id, code)
  if (!safeHashEquals(expectedHash, record.code_hash)) {
    ctx.db.prepare(`
      UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = ?
    `).run(record.id)
    throw new ApiError(400, 'INVALID_CODE', 'The code is not valid. Try again.', {
      code: 'Check the code and try again.',
    })
  }
  return now
}

export async function register(ctx) {
  const body = ctx.body
  const firstName = typeof body.first_name === 'string' ? body.first_name.trim() : ''
  const lastName = typeof body.last_name === 'string' ? body.last_name.trim() : ''
  const email = normalizeEmail(body.email)
  const password = typeof body.password === 'string' ? body.password : ''

  const fields = {}
  if (!isNonEmptyString(firstName, 100)) fields.first_name = 'Enter your first name.'
  if (!isNonEmptyString(lastName, 100)) fields.last_name = 'Enter your last name.'
  if (!isValidEmail(email)) fields.email = 'Enter a valid email address.'
  if (password.length > PASSWORD_MAX_LENGTH) {
    fields.password = `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`
  } else if (password.length < ctx.config.passwordMinLength) {
    fields.password = `Use at least ${ctx.config.passwordMinLength} characters.`
  }
  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'INVALID_INPUT', 'Check the signup details.', fields)
  }

  checkRateLimit(ctx, ctx.limiters.register, ctx.clientAddress)

  const existing = ctx.db.prepare('SELECT id FROM users WHERE email = ?').get(email)
  if (existing) {
    throw new ApiError(409, 'EMAIL_IN_USE', 'An account with this email already exists.', {
      email: 'This email is already in use.',
    })
  }

  let userId
  try {
    const passwordHash = await hashPassword(password)
    userId = createUserRecords(ctx.db, { firstName, lastName, email, passwordHash })
  } catch (error) {
    if (String(error?.message ?? '').includes('UNIQUE constraint failed: users.email')) {
      throw new ApiError(409, 'EMAIL_IN_USE', 'An account with this email already exists.', {
        email: 'This email is already in use.',
      })
    }
    throw error
  }

  let devCode
  try {
    const code = await issueVerificationCode(ctx, userId, email)
    if (ctx.config.exposeDevCode && !ctx.config.resendApiKey) devCode = code
  } catch (error) {
    ctx.db.prepare('DELETE FROM users WHERE id = ?').run(userId)
    console.error('Unable to send verification email:', error)
    throw new ApiError(502, 'EMAIL_SEND_FAILED', 'We could not send the verification email. Try again later.')
  }

  const response = {
    user: {
      id: userId,
      email,
      first_name: firstName,
      last_name: lastName,
      email_verified: false,
    },
    message: 'Check your email for the 6 digit code.',
  }
  if (devCode) response.dev_code = devCode
  sendJson(ctx.res, 201, response)
}

export async function verifyEmail(ctx) {
  const email = normalizeEmail(ctx.body.email)
  const code = typeof ctx.body.code === 'string' ? ctx.body.code.trim() : ''

  if (!isValidEmail(email)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Enter your email address.', {
      email: 'Enter a valid email address.',
    })
  }
  if (!/^\d{6}$/.test(code)) {
    throw new ApiError(400, 'INVALID_CODE', 'Enter the 6 digit code.', {
      code: 'Enter all 6 digits.',
    })
  }

  checkRateLimit(ctx, ctx.limiters.verify, `${email}:${ctx.clientAddress}`)

  const user = ctx.db.prepare(`
    SELECT * FROM users WHERE email = ? AND status = 'active'
  `).get(email)
  if (!user) {
    throw new ApiError(400, 'INVALID_CODE', 'The code is not valid. Try again.', {
      code: 'Check the code and try again.',
    })
  }
  if (user.email_verified_at) {
    throw new ApiError(409, 'ALREADY_VERIFIED', 'This email address is already verified.')
  }

  const nowIso = checkActiveCode(ctx, user, 'verify', code).toISOString()
  ctx.db.prepare(`
    UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?
  `).run(nowIso, nowIso, user.id)
  ctx.db.prepare(`
    UPDATE email_verification_codes
    SET consumed_at = ?
    WHERE user_id = ? AND purpose = 'verify' AND consumed_at IS NULL
  `).run(nowIso, user.id)

  const session = createSession(ctx.db, ctx.config, user.id)
  setSessionCookie(ctx.res, session.cookie)
  sendJson(ctx.res, 200, {
    verified: true,
    ...userSessionPayload(ctx.db, user.id),
  })
}

export async function resendCode(ctx) {
  const email = normalizeEmail(ctx.body.email)
  if (!isValidEmail(email)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Enter a valid email address.', {
      email: 'Enter a valid email address.',
    })
  }

  checkRateLimit(ctx, ctx.limiters.resendCode, `${email}:${ctx.clientAddress}`)

  const user = ctx.db.prepare(`
    SELECT id, email, email_verified_at FROM users
    WHERE email = ? AND status = 'active'
  `).get(email)
  if (user && !user.email_verified_at) {
    try {
      await issueVerificationCode(ctx, user.id, user.email)
    } catch (error) {
      console.error('Unable to resend verification email:', error)
      throw new ApiError(502, 'EMAIL_SEND_FAILED', 'We could not send the verification email. Try again later.')
    }
  }

  sendNoContent(ctx.res)
}

export async function forgotPassword(ctx) {
  const email = normalizeEmail(ctx.body.email)
  if (!isValidEmail(email)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Enter a valid email address.', {
      email: 'Enter a valid email address.',
    })
  }

  checkRateLimit(ctx, ctx.limiters.forgotPassword, `${email}:${ctx.clientAddress}`)

  const user = ctx.db.prepare(`
    SELECT id, email FROM users
    WHERE email = ? AND status = 'active' AND email_verified_at IS NOT NULL
  `).get(email)

  let devCode
  if (user) {
    try {
      const code = await issueVerificationCode(ctx, user.id, user.email, 'reset')
      if (ctx.config.exposeDevCode && !ctx.config.resendApiKey) devCode = code
    } catch (error) {
      console.error('Unable to send password reset email:', error)
      throw new ApiError(502, 'EMAIL_SEND_FAILED', 'We could not send the reset email. Try again later.')
    }
  }

  if (devCode) {
    sendJson(ctx.res, 200, {
      message: 'Check your email for the 6 digit code.',
      dev_code: devCode,
    })
    return
  }

  sendNoContent(ctx.res)
}

export async function resetPassword(ctx) {
  const email = normalizeEmail(ctx.body.email)
  const code = typeof ctx.body.code === 'string' ? ctx.body.code.trim() : ''
  const password = typeof ctx.body.password === 'string' ? ctx.body.password : ''

  const fields = {}
  if (!isValidEmail(email)) fields.email = 'Enter a valid email address.'
  if (!/^\d{6}$/.test(code)) fields.code = 'Enter all 6 digits.'
  if (password.length > PASSWORD_MAX_LENGTH) {
    fields.password = `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`
  } else if (password.length < ctx.config.passwordMinLength) {
    fields.password = `Use at least ${ctx.config.passwordMinLength} characters.`
  }
  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'INVALID_INPUT', 'Check the reset details.', fields)
  }

  checkRateLimit(ctx, ctx.limiters.resetPassword, `${email}:${ctx.clientAddress}`)

  const user = ctx.db.prepare(`
    SELECT * FROM users WHERE email = ? AND status = 'active'
  `).get(email)
  if (!user) {
    throw new ApiError(400, 'INVALID_CODE', 'The code is not valid. Try again.', {
      code: 'Check the code and try again.',
    })
  }

  const nowIso = checkActiveCode(ctx, user, 'reset', code).toISOString()
  const passwordHash = await hashPassword(password)
  ctx.db.exec('BEGIN')
  try {
    ctx.db.prepare(`
      UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?
    `).run(passwordHash, nowIso, user.id)
    ctx.db.prepare(`
      UPDATE email_verification_codes
      SET consumed_at = ?
      WHERE user_id = ? AND purpose = 'reset' AND consumed_at IS NULL
    `).run(nowIso, user.id)
    ctx.db.prepare(`
      UPDATE sessions SET revoked_at = ?
      WHERE user_id = ? AND revoked_at IS NULL
    `).run(nowIso, user.id)
    ctx.db.exec('COMMIT')
  } catch (error) {
    ctx.db.exec('ROLLBACK')
    throw error
  }

  sendJson(ctx.res, 200, {
    reset: true,
    message: 'Your password has been reset. Log in with your new password.',
  })
}

export async function login(ctx) {
  const email = normalizeEmail(ctx.body.email)
  const password = typeof ctx.body.password === 'string' ? ctx.body.password : ''

  const fields = {}
  if (!isValidEmail(email)) fields.email = 'Enter a valid email address.'
  if (!password) fields.password = 'Enter your password.'
  else if (password.length > PASSWORD_MAX_LENGTH) fields.password = 'Enter a valid password.'
  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'INVALID_INPUT', 'Check your login details.', fields)
  }

  checkRateLimit(ctx, ctx.limiters.login, `${email}:${ctx.clientAddress}`)

  const user = ctx.db.prepare('SELECT * FROM users WHERE email = ?').get(email)
  const passwordMatches = user ? await verifyPassword(password, user.password_hash) : false
  if (!user || !passwordMatches || user.status !== 'active') {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is not correct.')
  }
  if (!user.email_verified_at) {
    throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address before you log in.')
  }

  const session = createSession(ctx.db, ctx.config, user.id)
  setSessionCookie(ctx.res, session.cookie)
  sendJson(ctx.res, 200, userSessionPayload(ctx.db, user.id))
}

export async function logout(ctx) {
  revokeCurrentSession(ctx.req, ctx.db, ctx.config)
  setSessionCookie(ctx.res, clearSessionCookie(ctx.config))
  sendNoContent(ctx.res)
}

export function me(ctx) {
  const user = requireAuth(ctx)
  sendJson(ctx.res, 200, userSessionPayload(ctx.db, user.id))
}
