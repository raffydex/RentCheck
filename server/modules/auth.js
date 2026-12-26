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
  markSessionReauthenticated,
  requireAuth,
  revokeCurrentSession,
  userSessionPayload,
} from '../lib/session.js'
import { createUserRecords, withTransaction } from '../db.js'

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
  await withTransaction(ctx.db, async (client) => {
    await client.query(`
      UPDATE email_verification_codes
      SET consumed_at = $1
      WHERE user_id = $2 AND purpose = $3 AND consumed_at IS NULL
    `, [now, userId, purpose])
    await client.query(`
      INSERT INTO email_verification_codes (id, user_id, purpose, code_hash, expires_at, attempts, created_at)
      VALUES ($1, $2, $3, $4, $5, 0, $6)
    `, [randomUUID(), userId, purpose, codeHash, expiresAt, now])
  })
  return code
}

async function getActiveCode(db, userId, purpose) {
  const { rows } = await db.query(`
    SELECT * FROM email_verification_codes
    WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL
    ORDER BY created_at DESC
    LIMIT 1
  `, [userId, purpose])
  return rows[0]
}

async function checkActiveCode(ctx, user, purpose, code) {
  const now = new Date()
  const record = await getActiveCode(ctx.db, user.id, purpose)
  if (!record || new Date(record.expires_at) <= now) {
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
    await ctx.db.query(`
      UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = $1
    `, [record.id])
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

  const existing = await ctx.db.query('SELECT id FROM users WHERE email = $1', [email])
  if (existing.rows[0]) {
    throw new ApiError(409, 'EMAIL_IN_USE', 'An account with this email already exists.', {
      email: 'This email is already in use.',
    })
  }

  let userId
  try {
    const passwordHash = await hashPassword(password)
    userId = await createUserRecords(ctx.db, { firstName, lastName, email, passwordHash })
  } catch (error) {
    if (error?.code === '23505') {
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
    await ctx.db.query('DELETE FROM users WHERE id = $1', [userId])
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

  const userResult = await ctx.db.query(`
    SELECT * FROM users WHERE email = $1 AND status = 'active'
  `, [email])
  const user = userResult.rows[0]
  if (!user) {
    throw new ApiError(400, 'INVALID_CODE', 'The code is not valid. Try again.', {
      code: 'Check the code and try again.',
    })
  }
  if (user.email_verified_at) {
    throw new ApiError(409, 'ALREADY_VERIFIED', 'This email address is already verified.')
  }

  const verifiedAt = await checkActiveCode(ctx, user, 'verify', code)
  await ctx.db.query(`
    UPDATE users SET email_verified_at = $1, updated_at = $2 WHERE id = $3
  `, [verifiedAt, verifiedAt, user.id])
  await ctx.db.query(`
    UPDATE email_verification_codes
    SET consumed_at = $1
    WHERE user_id = $2 AND purpose = 'verify' AND consumed_at IS NULL
  `, [verifiedAt, user.id])

  const session = await createSession(ctx.db, ctx.config, user.id)
  setSessionCookie(ctx.res, session.cookie)
  sendJson(ctx.res, 200, {
    verified: true,
    ...(await userSessionPayload(ctx.db, user.id)),
  })
}

export async function resendCode(ctx) {
  const email = normalizeEmail(ctx.body.email)
  if (!isValidEmail(email)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Enter your email address.', {
      email: 'Enter a valid email address.',
    })
  }

  checkRateLimit(ctx, ctx.limiters.resendCode, `${email}:${ctx.clientAddress}`)

  const { rows } = await ctx.db.query(`
    SELECT id, email, email_verified_at FROM users
    WHERE email = $1 AND status = 'active'
  `, [email])
  const user = rows[0]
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
    throw new ApiError(400, 'INVALID_INPUT', 'Enter your email address.', {
      email: 'Enter a valid email address.',
    })
  }

  checkRateLimit(ctx, ctx.limiters.forgotPassword, `${email}:${ctx.clientAddress}`)

  const { rows } = await ctx.db.query(`
    SELECT id, email FROM users
    WHERE email = $1 AND status = 'active' AND email_verified_at IS NOT NULL
  `, [email])
  const user = rows[0]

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

  const { rows } = await ctx.db.query(`
    SELECT * FROM users WHERE email = $1 AND status = 'active'
  `, [email])
  const user = rows[0]
  if (!user) {
    throw new ApiError(400, 'INVALID_CODE', 'The code is not valid. Try again.', {
      code: 'Check the code and try again.',
    })
  }

  const resetAt = await checkActiveCode(ctx, user, 'reset', code)
  const passwordHash = await hashPassword(password)
  await withTransaction(ctx.db, async (client) => {
    await client.query(`
      UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3
    `, [passwordHash, resetAt, user.id])
    await client.query(`
      UPDATE email_verification_codes
      SET consumed_at = $1
      WHERE user_id = $2 AND purpose = 'reset' AND consumed_at IS NULL
    `, [resetAt, user.id])
    await client.query(`
      UPDATE sessions SET revoked_at = $1
      WHERE user_id = $2 AND revoked_at IS NULL
    `, [resetAt, user.id])
  })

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

  const { rows } = await ctx.db.query('SELECT * FROM users WHERE email = $1', [email])
  const user = rows[0]
  const passwordMatches = user ? await verifyPassword(password, user.password_hash) : false
  if (!user || !passwordMatches || user.status !== 'active') {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is not correct.')
  }
  if (!user.email_verified_at) {
    throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address before you log in.')
  }

  const session = await createSession(ctx.db, ctx.config, user.id)
  setSessionCookie(ctx.res, session.cookie)
  sendJson(ctx.res, 200, await userSessionPayload(ctx.db, user.id))
}

export async function reauth(ctx) {
  const user = requireAuth(ctx)
  const password = typeof ctx.body.password === 'string' ? ctx.body.password : ''
  const { rows } = await ctx.db.query('SELECT password_hash FROM users WHERE id = $1', [user.id])
  const passwordHash = rows[0]?.password_hash
  if (!passwordHash) {
    throw new ApiError(
      409,
      'REAUTH_METHOD_REQUIRED',
      'Confirm your identity with a connected sign-in provider.',
    )
  }
  if (!password) {
    throw new ApiError(400, 'INVALID_INPUT', 'Enter your password to confirm.', {
      password: 'Enter your password.',
    })
  }

  checkRateLimit(ctx, ctx.limiters.reauth, `${user.id}:${ctx.clientAddress}`)
  const matches = await verifyPassword(password, passwordHash)
  if (!matches) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Your password is not correct.')
  }

  await markSessionReauthenticated(ctx.db, user.id, user.sessionToken)
  sendJson(ctx.res, 200, { reauthenticated: true, expires_in: 600 })
}

export async function logout(ctx) {
  await revokeCurrentSession(ctx.req, ctx.db, ctx.config)
  setSessionCookie(ctx.res, clearSessionCookie(ctx.config))
  sendNoContent(ctx.res)
}

export async function me(ctx) {
  const user = requireAuth(ctx)
  sendJson(ctx.res, 200, await userSessionPayload(ctx.db, user.id))
}
