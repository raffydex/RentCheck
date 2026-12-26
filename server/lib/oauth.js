import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  createRemoteJWKSet,
  importPKCS8,
  jwtVerify,
  SignJWT,
} from 'jose'

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com']

const APPLE_AUTHORIZE_URL = 'https://appleid.apple.com/auth/authorize'
const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token'
const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys'
const APPLE_ISSUER = 'https://appleid.apple.com'
const APPLE_CLIENT_SECRET_TTL_SECONDS = 300

export const OAUTH_PROVIDERS = ['google', 'apple']

export class OAuthError extends Error {
  constructor(code, message = code) {
    super(message)
    this.name = 'OAuthError'
    this.code = code
  }
}

export function randomUrlSafeToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url')
}

export function pkceChallenge(verifier) {
  return createHash('sha256').update(verifier).digest('base64url')
}

function transactionSecret(config) {
  return config.authSecret || 'rentcheck-development-oauth-secret'
}

function signValue(config, value) {
  return createHmac('sha256', transactionSecret(config)).update(value).digest('base64url')
}

export function safeStringEquals(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && timingSafeEqual(a, b)
}

export function signOAuthTransaction(config, payload, nowMs = Date.now()) {
  const body = {
    ...payload,
    exp: Math.floor(nowMs / 1000) + config.oauthTransactionTtlMinutes * 60,
  }
  const encoded = Buffer.from(JSON.stringify(body)).toString('base64url')
  return `${encoded}.${signValue(config, encoded)}`
}

export function verifyOAuthTransaction(config, value, nowMs = Date.now()) {
  if (typeof value !== 'string') return null
  const parts = value.split('.')
  if (parts.length !== 2) return null
  const [encoded, signature] = parts
  if (!safeStringEquals(signValue(config, encoded), signature)) return null

  let payload
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  if (!Number.isFinite(payload.exp) || payload.exp <= Math.floor(nowMs / 1000)) return null
  return payload
}

function providerEnabled(config, provider) {
  if (provider === 'google') return config.googleAuthEnabled !== false
  if (provider === 'apple') return config.appleAuthEnabled !== false
  return false
}

function hasProviderCredentials(config, provider) {
  if (provider === 'google') {
    return Boolean(config.googleClientId && config.googleClientSecret && config.googleRedirectUri)
  }
  if (provider === 'apple') {
    return Boolean(
      config.appleClientId &&
      config.appleTeamId &&
      config.appleKeyId &&
      config.applePrivateKey &&
      config.appleRedirectUri,
    )
  }
  return false
}

// Safe startup state: never include credential values in this value.
export function providerStatus(config, provider) {
  if (!providerEnabled(config, provider)) return 'disabled'
  if (!hasProviderCredentials(config, provider)) return 'missing_credentials'
  return 'configured'
}

export function isProviderConfigured(config, provider) {
  return providerEnabled(config, provider) && hasProviderCredentials(config, provider)
}

function normalizePrivateKey(value) {
  return String(value ?? '').replace(/\\n/g, '\n').trim()
}

function isEmailVerifiedClaim(value) {
  return value === true || value === 'true'
}

export function createOAuthService(config, options = {}) {
  const fetchImpl = options.fetch ?? globalThis.fetch
  const googleJwks = options.googleJwks ?? createRemoteJWKSet(new URL(GOOGLE_JWKS_URL))
  const appleJwks = options.appleJwks ?? createRemoteJWKSet(new URL(APPLE_JWKS_URL))
  let appleSecretCache = null

  function providerConfigured(provider) {
    return isProviderConfigured(config, provider)
  }

  function availability() {
    return {
      google: providerConfigured('google'),
      apple: providerConfigured('apple'),
    }
  }

  function createAuthorizationUrl(provider, transaction) {
    if (!providerConfigured(provider)) {
      throw new OAuthError(`${provider}_unavailable`)
    }

    if (provider === 'google') {
      const url = new URL(GOOGLE_AUTHORIZE_URL)
      url.searchParams.set('client_id', config.googleClientId)
      url.searchParams.set('redirect_uri', config.googleRedirectUri)
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('scope', 'openid email profile')
      url.searchParams.set('state', transaction.state)
      url.searchParams.set('nonce', transaction.nonce)
      url.searchParams.set('code_challenge', pkceChallenge(transaction.verifier))
      url.searchParams.set('code_challenge_method', 'S256')
      url.searchParams.set('prompt', 'select_account')
      return url.toString()
    }

    const url = new URL(APPLE_AUTHORIZE_URL)
    url.searchParams.set('client_id', config.appleClientId)
    url.searchParams.set('redirect_uri', config.appleRedirectUri)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', 'name email')
    url.searchParams.set('state', transaction.state)
    url.searchParams.set('nonce', transaction.nonce)
    url.searchParams.set('response_mode', 'form_post')
    return url.toString()
  }

  async function appleClientSecret() {
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (appleSecretCache && appleSecretCache.expiresAt - 60 > nowSeconds) {
      return appleSecretCache.secret
    }

    let key
    try {
      key = await importPKCS8(normalizePrivateKey(config.applePrivateKey), 'ES256')
    } catch {
      throw new OAuthError('provider_config_error')
    }

    const secret = await new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: config.appleKeyId })
      .setIssuer(config.appleTeamId)
      .setSubject(config.appleClientId)
      .setAudience(APPLE_ISSUER)
      .setIssuedAt(nowSeconds)
      .setExpirationTime(nowSeconds + APPLE_CLIENT_SECRET_TTL_SECONDS)
      .sign(key)

    appleSecretCache = { secret, expiresAt: nowSeconds + APPLE_CLIENT_SECRET_TTL_SECONDS }
    return secret
  }

  async function requestToken(provider, form) {
    const endpoint = provider === 'google' ? GOOGLE_TOKEN_URL : APPLE_TOKEN_URL
    let response
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams(form).toString(),
        signal: AbortSignal.timeout(10000),
      })
    } catch {
      throw new OAuthError('provider_unreachable')
    }

    const data = await response.json().catch(() => null)

    if (!response.ok || !data || typeof data.id_token !== 'string' || !data.id_token) {
      throw new OAuthError('token_exchange_failed')
    }
    return data.id_token
  }

  async function exchangeCode(provider, { code, verifier }) {
    if (!providerConfigured(provider)) {
      throw new OAuthError(`${provider}_unavailable`)
    }

    if (provider === 'google') {
      return requestToken('google', {
        code,
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: config.googleRedirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      })
    }

    const clientSecret = await appleClientSecret()
    return requestToken('apple', {
      code,
      client_id: config.appleClientId,
      client_secret: clientSecret,
      redirect_uri: config.appleRedirectUri,
      grant_type: 'authorization_code',
    })
  }

  function checkRequiredClaims(payload, nonce, provider) {
    if (!payload || typeof payload !== 'object') {
      throw new OAuthError('invalid_id_token')
    }
    if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
      throw new OAuthError('invalid_id_token')
    }
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
      throw new OAuthError('invalid_id_token')
    }
    const tokenNonce = typeof payload.nonce === 'string' ? payload.nonce : ''
    if (provider === 'google') {
      if (!tokenNonce || !safeStringEquals(tokenNonce, nonce)) {
        throw new OAuthError('invalid_id_token')
      }
      return
    }
    const hashedNonce = createHash('sha256').update(nonce).digest('hex')
    if (
      !tokenNonce ||
      (!safeStringEquals(tokenNonce, nonce) && !safeStringEquals(tokenNonce, hashedNonce))
    ) {
      throw new OAuthError('invalid_id_token')
    }
  }

  async function verifyIdToken(provider, idToken, { nonce }) {
    if (!providerConfigured(provider)) {
      throw new OAuthError(`${provider}_unavailable`)
    }
    if (typeof idToken !== 'string' || !idToken || typeof nonce !== 'string' || !nonce) {
      throw new OAuthError('invalid_id_token')
    }

    try {
      const verification =
        provider === 'google'
          ? await jwtVerify(idToken, googleJwks, {
              issuer: GOOGLE_ISSUERS,
              audience: config.googleClientId,
              clockTolerance: 5,
            })
          : await jwtVerify(idToken, appleJwks, {
              issuer: APPLE_ISSUER,
              audience: config.appleClientId,
              clockTolerance: 5,
            })
      checkRequiredClaims(verification.payload, nonce, provider)
      return verification.payload
    } catch (error) {
      if (error instanceof OAuthError) throw error
      throw new OAuthError('invalid_id_token')
    }
  }

  function extractIdentity(provider, payload, appleUserParameter) {
    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : ''
    const email = typeof payload.email === 'string' ? payload.email : ''
    const emailVerified = isEmailVerifiedClaim(payload.email_verified)

    let firstName = ''
    let lastName = ''
    if (provider === 'google') {
      firstName = typeof payload.given_name === 'string' ? payload.given_name : ''
      lastName = typeof payload.family_name === 'string' ? payload.family_name : ''
      if (!firstName && typeof payload.name === 'string') {
        const parts = payload.name.trim().split(/\s+/)
        firstName = parts[0] ?? ''
        lastName = parts.slice(1).join(' ')
      }
    } else if (typeof appleUserParameter === 'string' && appleUserParameter) {
      try {
        const parsed = JSON.parse(appleUserParameter)
        firstName = typeof parsed?.name?.firstName === 'string' ? parsed.name.firstName : ''
        lastName = typeof parsed?.name?.lastName === 'string' ? parsed.name.lastName : ''
      } catch {
        firstName = ''
        lastName = ''
      }
    }

    return {
      provider,
      sub,
      email,
      emailVerified,
      firstName: firstName.trim().slice(0, 100),
      lastName: lastName.trim().slice(0, 100),
    }
  }

  return {
    providerConfigured,
    availability,
    createAuthorizationUrl,
    exchangeCode,
    verifyIdToken,
    extractIdentity,
  }
}

export const oauthConstants = {
  GOOGLE_ISSUERS,
  APPLE_ISSUER,
}
