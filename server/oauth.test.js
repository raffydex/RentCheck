import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  jwtVerify,
} from 'jose'
import { createOAuthService, providerStatus, signOAuthTransaction } from './lib/oauth.js'
import { createMemoryStorage } from './lib/storage.js'
import {
  createClient,
  createTestConfig,
  createTestDatabase,
  startTestServer,
} from './test-helpers.js'

const GOOGLE_CLIENT_ID = 'google-client-id.test'
const GOOGLE_CLIENT_SECRET = 'google-client-secret'
const GOOGLE_REDIRECT_URI = 'https://rentcheck-preview.onrender.com/api/auth/oauth/google/callback'
const APPLE_CLIENT_ID = 'com.rentcheck.web'
const APPLE_TEAM_ID = 'TEAM123456'
const APPLE_KEY_ID = 'KEY1234567'
const APPLE_REDIRECT_URI = 'https://rentcheck-preview.onrender.com/api/auth/oauth/apple/callback'
const APP_URL = 'https://rentcheck-preview.onrender.com'

const googleKeys = await generateKeyPair('RS256', { extractable: true })
const otherGoogleKeys = await generateKeyPair('RS256', { extractable: true })
const appleKeys = await generateKeyPair('ES256', { extractable: true })
const appleClientKey = await generateKeyPair('ES256', { extractable: true })
const appleClientPrivatePem = await exportPKCS8(appleClientKey.privateKey)

const googleJwk = {
  ...(await exportJWK(googleKeys.publicKey)),
  kid: 'google-key',
  alg: 'RS256',
  use: 'sig',
}
const appleJwk = {
  ...(await exportJWK(appleKeys.publicKey)),
  kid: 'apple-key',
  alg: 'ES256',
  use: 'sig',
}

const baseEnv = {
  APP_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
  APPLE_CLIENT_ID,
  APPLE_TEAM_ID,
  APPLE_KEY_ID,
  APPLE_PRIVATE_KEY: appleClientPrivatePem.replace(/\n/g, '\\n'),
  APPLE_REDIRECT_URI,
}

async function signGoogleIdToken({
  sub = 'google-sub-1',
  email,
  emailVerified = true,
  nonce,
  aud = GOOGLE_CLIENT_ID,
  iss = 'https://accounts.google.com',
  givenName = 'Ada',
  familyName = 'Okafor',
  key = googleKeys.privateKey,
  expiresIn = '5m',
} = {}) {
  const claims = { nonce }
  if (email !== undefined) claims.email = email
  if (emailVerified !== undefined) claims.email_verified = emailVerified
  if (givenName) claims.given_name = givenName
  if (familyName) claims.family_name = familyName
  let builder = new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'google-key' })
    .setIssuer(iss)
    .setAudience(aud)
    .setSubject(sub)
    .setIssuedAt()
  builder = expiresIn === 'expired'
    ? builder.setExpirationTime(Math.floor(Date.now() / 1000) - 60)
    : builder.setExpirationTime(expiresIn)
  return builder.sign(key)
}

async function signAppleIdToken({
  sub = 'apple-sub-1',
  email,
  emailVerified = 'true',
  nonce,
  aud = APPLE_CLIENT_ID,
  iss = 'https://appleid.apple.com',
  key = appleKeys.privateKey,
  expiresIn = '5m',
} = {}) {
  const claims = { nonce }
  if (email !== undefined) claims.email = email
  if (emailVerified !== undefined) claims.email_verified = emailVerified
  let builder = new SignJWT(claims)
    .setProtectedHeader({ alg: 'ES256', kid: 'apple-key' })
    .setIssuer(iss)
    .setAudience(aud)
    .setSubject(sub)
    .setIssuedAt()
  builder = expiresIn === 'expired'
    ? builder.setExpirationTime(Math.floor(Date.now() / 1000) - 60)
    : builder.setExpirationTime(expiresIn)
  return builder.sign(key)
}

async function setupApp({ env = {}, tokenHandler } = {}) {
  const db = await createTestDatabase()
  const config = createTestConfig({ ...baseEnv, ...env })
  const storage = createMemoryStorage()
  const state = {
    requests: [],
    respondWith: tokenHandler ?? null,
  }
  const fetchImpl = async (url, init) => {
    const provider = String(url).includes('apple') ? 'apple' : 'google'
    const form = Object.fromEntries(new URLSearchParams(init.body))
    state.requests.push({ provider, url: String(url), form })
    if (state.respondWith) {
      return state.respondWith({ provider, form })
    }
    return new Response(JSON.stringify({ error: 'invalid_grant' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const oauth = createOAuthService(config, {
    fetch: fetchImpl,
    googleJwks: createLocalJWKSet({ keys: [googleJwk] }),
    appleJwks: createLocalJWKSet({ keys: [appleJwk] }),
  })
  const started = await startTestServer({
    db,
    config,
    storage,
    oauth,
    emailSender: async () => {},
  })
  return {
    db,
    config,
    state,
    ...started,
    newClient: () => createClient(started.baseUrl),
    closeAll: async () => {
      await started.close()
      await db.end()
    },
  }
}

function tokenResponder(idToken) {
  return async () =>
    new Response(JSON.stringify({ id_token: idToken, token_type: 'Bearer' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
}

async function beginFlow(client, provider) {
  const response = await client(`/api/auth/oauth/${provider}/start`, { redirect: 'manual' })
  assert.equal(response.status, 302)
  const location = new URL(response.headers.get('location'))
  return {
    response,
    location,
    state: location.searchParams.get('state'),
    nonce: location.searchParams.get('nonce'),
  }
}

async function googleLogin(client, app, identity = {}) {
  const start = await beginFlow(client, 'google')
  const idToken = await signGoogleIdToken({ ...identity, nonce: start.nonce })
  app.state.respondWith = tokenResponder(idToken)
  const callback = await client(
    `/api/auth/oauth/google/callback?code=test-code&state=${encodeURIComponent(start.state)}`,
    { redirect: 'manual' },
  )
  return { start, callback }
}

async function appleLogin(client, app, { identity = {}, userParameter } = {}) {
  const start = await beginFlow(client, 'apple')
  const idToken = await signAppleIdToken({ ...identity, nonce: start.nonce })
  app.state.respondWith = tokenResponder(idToken)
  const body = new URLSearchParams({
    code: 'apple-code',
    state: start.state,
    id_token: idToken,
  })
  if (userParameter !== undefined) body.set('user', JSON.stringify(userParameter))
  const callback = await client('/api/auth/oauth/apple/callback', {
    method: 'POST',
    redirect: 'manual',
    rawBody: body.toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  })
  return { start, callback, idToken }
}

function redirectError(response) {
  assert.equal(response.status, 302)
  const location = new URL(response.headers.get('location'))
  return location.searchParams.get('oauth_error')
}

async function createVerifiedPasswordUser(client, { firstName = 'Grace', lastName = 'Hopper', email }) {
  const register = await client('/api/auth/register', {
    method: 'POST',
    body: { first_name: firstName, last_name: lastName, email, password: 'password123' },
  })
  assert.equal(register.status, 201)
  const { dev_code: code } = register.body
  const verify = await client('/api/auth/verify', {
    method: 'POST',
    body: { email, code },
  })
  assert.equal(verify.status, 200)
  return verify.body.user
}

test('Google sign-in creates an account with PKCE, state, nonce, and session, then reuses it', async () => {
  const app = await setupApp()
  try {
    const client = app.newClient()
    const start = await beginFlow(client, 'google')

    assert.equal(start.location.origin, 'https://accounts.google.com')
    assert.equal(start.location.pathname, '/o/oauth2/v2/auth')
    assert.equal(start.location.searchParams.get('response_type'), 'code')
    assert.equal(start.location.searchParams.get('scope'), 'openid email profile')
    assert.equal(start.location.searchParams.get('client_id'), GOOGLE_CLIENT_ID)
    assert.equal(start.location.searchParams.get('redirect_uri'), GOOGLE_REDIRECT_URI)
    assert.equal(start.location.searchParams.get('code_challenge_method'), 'S256')
    assert.ok(start.location.searchParams.get('code_challenge'))
    assert.ok(start.state)
    assert.ok(start.nonce)

    const setCookie = start.response.headers.getSetCookie().join('; ')
    assert.match(setCookie, /rc_oauth_tx=/)
    assert.match(setCookie, /HttpOnly/)
    assert.match(setCookie, /SameSite=Lax/)

    const email = 'google-new@example.com'
    const idToken = await signGoogleIdToken({
      sub: 'google-sub-1',
      email,
      nonce: start.nonce,
      givenName: 'Ada',
      familyName: 'Okafor',
    })
    app.state.respondWith = tokenResponder(idToken)
    const callback = await client(
      `/api/auth/oauth/google/callback?code=google-code&state=${encodeURIComponent(start.state)}`,
      { redirect: 'manual' },
    )

    assert.equal(callback.status, 302)
    assert.equal(callback.headers.get('location'), `${APP_URL}/?oauth=success`)

    const exchange = app.state.requests[0]
    assert.equal(exchange.provider, 'google')
    assert.equal(exchange.url, 'https://oauth2.googleapis.com/token')
    assert.equal(exchange.form.grant_type, 'authorization_code')
    assert.equal(exchange.form.code, 'google-code')
    assert.equal(exchange.form.client_id, GOOGLE_CLIENT_ID)
    assert.equal(exchange.form.client_secret, GOOGLE_CLIENT_SECRET)
    assert.equal(exchange.form.redirect_uri, GOOGLE_REDIRECT_URI)
    const expectedChallenge = createHash('sha256')
      .update(exchange.form.code_verifier)
      .digest('base64url')
    assert.ok(exchange.form.code_verifier)
    assert.equal(expectedChallenge, start.location.searchParams.get('code_challenge'))

    const me = await client('/api/auth/me')
    assert.equal(me.status, 200)
    assert.equal(me.body.user.email, email)
    assert.equal(me.body.user.first_name, 'Ada')
    assert.equal(me.body.user.last_name, 'Okafor')
    assert.equal(me.body.user.email_verified, true)

    const userRows = (await app.db.query('SELECT * FROM users WHERE email = $1', [email])).rows
    assert.equal(userRows.length, 1)
    assert.equal(userRows[0].password_hash, null)
    const identities = (await app.db.query('SELECT * FROM user_identities')).rows
    assert.equal(identities.length, 1)
    assert.equal(identities[0].provider, 'google')
    assert.equal(identities[0].provider_user_id, 'google-sub-1')
    assert.equal(identities[0].user_id, me.body.user.id)

    const replay = await client(
      `/api/auth/oauth/google/callback?code=google-code&state=${encodeURIComponent(start.state)}`,
      { redirect: 'manual' },
    )
    assert.equal(redirectError(replay), 'state_invalid')

    const secondClient = app.newClient()
    const second = await googleLogin(secondClient, app, {
      sub: 'google-sub-1',
      email,
      givenName: 'Different',
      familyName: 'Name',
    })
    assert.equal(second.callback.status, 302)
    assert.equal(second.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    const secondMe = await secondClient('/api/auth/me')
    assert.equal(secondMe.status, 200)
    assert.equal(secondMe.body.user.id, me.body.user.id)
    assert.equal(secondMe.body.user.first_name, 'Ada')
    const counts = (await app.db.query(`
      SELECT
        (SELECT CAST(COUNT(*) AS INTEGER) FROM users) AS users,
        (SELECT CAST(COUNT(*) AS INTEGER) FROM user_identities) AS identities
    `)).rows[0]
    assert.deepEqual(counts, { users: 1, identities: 1 })

    const logout = await secondClient('/api/auth/logout', { method: 'POST' })
    assert.equal(logout.status, 204)
    assert.equal((await secondClient('/api/auth/me')).status, 401)
  } finally {
    await app.closeAll()
  }
})

test('Google sign-in without an email claim still works for an existing identity', async () => {
  const app = await setupApp()
  try {
    const firstClient = app.newClient()
    const email = 'google-no-email-later@example.com'
    const first = await googleLogin(firstClient, app, { sub: 'google-sub-no-email', email })
    assert.equal(first.callback.headers.get('location'), `${APP_URL}/?oauth=success`)

    const secondClient = app.newClient()
    const second = await googleLogin(secondClient, app, {
      sub: 'google-sub-no-email',
      email: undefined,
      emailVerified: undefined,
    })
    assert.equal(second.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    const me = await secondClient('/api/auth/me')
    assert.equal(me.status, 200)
    assert.equal(me.body.user.email, email)
    assert.equal((await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM users')).rows[0].count, 1)
    const storedIdentity = (await app.db.query(
      "SELECT provider_email, email_verified FROM user_identities WHERE provider_user_id = 'google-sub-no-email'",
    )).rows[0]
    assert.equal(storedIdentity.provider_email, email)
    assert.equal(storedIdentity.email_verified, true)
  } finally {
    await app.closeAll()
  }
})

test('Existing verified email is linked without a duplicate or profile overwrite', async () => {
  const app = await setupApp()
  try {
    const localClient = app.newClient()
    const email = 'existing@example.com'
    const user = await createVerifiedPasswordUser(localClient, {
      firstName: 'Grace',
      lastName: 'Hopper',
      email,
    })

    const socialClient = app.newClient()
    const linked = await googleLogin(socialClient, app, {
      sub: 'google-existing-sub',
      email,
      givenName: 'Different',
      familyName: 'Person',
    })
    assert.equal(linked.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    const me = await socialClient('/api/auth/me')
    assert.equal(me.status, 200)
    assert.equal(me.body.user.id, user.id)
    assert.equal(me.body.user.first_name, 'Grace')
    assert.equal(me.body.user.last_name, 'Hopper')

    const counts = (await app.db.query(`
      SELECT
        (SELECT CAST(COUNT(*) AS INTEGER) FROM users) AS users,
        (SELECT CAST(COUNT(*) AS INTEGER) FROM user_identities) AS identities
    `)).rows[0]
    assert.deepEqual(counts, { users: 1, identities: 1 })

    const secondSocialClient = app.newClient()
    const again = await googleLogin(secondSocialClient, app, {
      sub: 'google-existing-sub',
      email,
    })
    assert.equal(again.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    assert.equal((await secondSocialClient('/api/auth/me')).body.user.id, user.id)

    const passwordLogin = await app.newClient()('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'password123' },
    })
    assert.equal(passwordLogin.status, 200)
    assert.equal(passwordLogin.body.user.id, user.id)
  } finally {
    await app.closeAll()
  }
})

test('Unverified local accounts and unverified provider emails are not auto-linked', async () => {
  const app = await setupApp()
  try {
    const email = 'pending-local@example.com'
    const register = await app.newClient()('/api/auth/register', {
      method: 'POST',
      body: { first_name: 'Pending', last_name: 'User', email, password: 'password123' },
    })
    assert.equal(register.status, 201)

    const googleClient = app.newClient()
    const unverifiedLocal = await googleLogin(googleClient, app, {
      sub: 'google-pending-sub',
      email,
    })
    assert.equal(redirectError(unverifiedLocal.callback), 'account_unverified')
    assert.equal((await googleClient('/api/auth/me')).status, 401)
    assert.equal((await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM user_identities')).rows[0].count, 0)
    assert.equal((await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM users')).rows[0].count, 1)

    const unverifiedProviderClient = app.newClient()
    const providerEmail = 'not-verified@example.com'
    const unverifiedProvider = await googleLogin(unverifiedProviderClient, app, {
      sub: 'google-unverified-sub',
      email: providerEmail,
      emailVerified: false,
    })
    assert.equal(redirectError(unverifiedProvider.callback), 'email_unverified')
    assert.equal(
      (await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM users WHERE email = $1', [providerEmail])).rows[0].count,
      0,
    )

    const missingEmailClient = app.newClient()
    const missingEmail = await googleLogin(missingEmailClient, app, {
      sub: 'google-missing-email-sub',
      email: undefined,
      emailVerified: undefined,
    })
    assert.equal(redirectError(missingEmail.callback), 'email_unavailable')
    assert.equal((await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM users')).rows[0].count, 1)
  } finally {
    await app.closeAll()
  }
})

test('Apple form_post sign-in creates an account, supports private relay, and handles missing name', async () => {
  const app = await setupApp()
  try {
    const relayEmail = 'abc123.relay@privaterelay.appleid.com'
    const start = await beginFlow(app.newClient(), 'apple')
    assert.equal(start.location.origin, 'https://appleid.apple.com')
    assert.equal(start.location.pathname, '/auth/authorize')
    assert.equal(start.location.searchParams.get('response_type'), 'code')
    assert.equal(start.location.searchParams.get('response_mode'), 'form_post')
    assert.equal(start.location.searchParams.get('scope'), 'name email')
    assert.equal(start.location.searchParams.get('client_id'), APPLE_CLIENT_ID)
    assert.equal(start.location.searchParams.get('redirect_uri'), APPLE_REDIRECT_URI)

    const firstClient = app.newClient()
    const first = await appleLogin(firstClient, app, {
      identity: {
        sub: 'apple-sub-1',
        email: relayEmail,
        emailVerified: 'true',
      },
      userParameter: { name: { firstName: 'Ada', lastName: 'Okafor' }, email: relayEmail },
    })
    assert.equal(first.callback.status, 302)
    assert.equal(first.callback.headers.get('location'), `${APP_URL}/?oauth=success`)

    const exchange = app.state.requests[0]
    assert.equal(exchange.provider, 'apple')
    assert.equal(exchange.url, 'https://appleid.apple.com/auth/token')
    assert.equal(exchange.form.grant_type, 'authorization_code')
    assert.equal(exchange.form.code, 'apple-code')
    assert.equal(exchange.form.client_id, APPLE_CLIENT_ID)
    assert.equal(exchange.form.redirect_uri, APPLE_REDIRECT_URI)
    assert.equal(exchange.form.code_verifier, undefined)

    const clientSecret = exchange.form.client_secret
    assert.equal(typeof clientSecret, 'string')
    const header = JSON.parse(Buffer.from(clientSecret.split('.')[0], 'base64url').toString('utf8'))
    assert.equal(header.alg, 'ES256')
    assert.equal(header.kid, APPLE_KEY_ID)
    const verifiedSecret = await jwtVerify(clientSecret, appleClientKey.publicKey, {
      issuer: APPLE_TEAM_ID,
      audience: 'https://appleid.apple.com',
    })
    assert.equal(verifiedSecret.payload.sub, APPLE_CLIENT_ID)

    const me = await firstClient('/api/auth/me')
    assert.equal(me.status, 200)
    assert.equal(me.body.user.email, relayEmail)
    assert.equal(me.body.user.first_name, 'Ada')
    assert.equal(me.body.user.last_name, 'Okafor')

    const identity = (await app.db.query(
      "SELECT * FROM user_identities WHERE provider = 'apple' AND provider_user_id = 'apple-sub-1'",
    )).rows[0]
    assert.equal(identity.provider_email, relayEmail)
    assert.equal(identity.email_verified, true)
    assert.equal(identity.user_id, me.body.user.id)

    const secondClient = app.newClient()
    const second = await appleLogin(secondClient, app, {
      identity: { sub: 'apple-sub-1', email: relayEmail, emailVerified: 'true' },
    })
    assert.equal(second.callback.status, 302)
    assert.equal(second.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    const secondMe = await secondClient('/api/auth/me')
    assert.equal(secondMe.status, 200)
    assert.equal(secondMe.body.user.id, me.body.user.id)
    assert.equal(secondMe.body.user.first_name, 'Ada')
    assert.equal(secondMe.body.user.last_name, 'Okafor')
    const counts = (await app.db.query(`
      SELECT
        (SELECT CAST(COUNT(*) AS INTEGER) FROM users) AS users,
        (SELECT CAST(COUNT(*) AS INTEGER) FROM user_identities) AS identities
    `)).rows[0]
    assert.deepEqual(counts, { users: 1, identities: 1 })

    const noNameClient = app.newClient()
    const noName = await appleLogin(noNameClient, app, {
      identity: {
        sub: 'apple-sub-no-name',
        email: 'no-name@privaterelay.appleid.com',
        emailVerified: true,
      },
    })
    assert.equal(noName.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    const noNameMe = await noNameClient('/api/auth/me')
    assert.equal(noNameMe.status, 200)
    assert.equal(noNameMe.body.user.first_name, 'no name')
    assert.equal(noNameMe.body.user.last_name, '')
  } finally {
    await app.closeAll()
  }
})

test('One RentCheck account supports both Google and Apple identities', async () => {
  const app = await setupApp()
  try {
    const email = 'both-providers@example.com'
    const googleClient = app.newClient()
    const google = await googleLogin(googleClient, app, { sub: 'google-both', email })
    assert.equal(google.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    const userId = (await googleClient('/api/auth/me')).body.user.id

    const appleClient = app.newClient()
    const apple = await appleLogin(appleClient, app, {
      identity: { sub: 'apple-both', email, emailVerified: 'true' },
    })
    assert.equal(apple.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    assert.equal((await appleClient('/api/auth/me')).body.user.id, userId)

    const identities = (await app.db.query(
      'SELECT provider, user_id FROM user_identities WHERE user_id = $1 ORDER BY provider',
      [userId],
    )).rows
    assert.deepEqual(identities.map((row) => row.provider), ['apple', 'google'])
    assert.equal((await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM users')).rows[0].count, 1)
  } finally {
    await app.closeAll()
  }
})

test('Signed-in linking attaches a provider to the current account only', async () => {
  const app = await setupApp()
  try {
    const localClient = app.newClient()
    const email = 'link-logged-in@example.com'
    const user = await createVerifiedPasswordUser(localClient, { email })

    const start = await beginFlow(localClient, 'google')
    const idToken = await signGoogleIdToken({
      sub: 'google-link-sub',
      email: 'other-google@example.com',
      nonce: start.nonce,
    })
    app.state.respondWith = tokenResponder(idToken)
    const callback = await localClient(
      `/api/auth/oauth/google/callback?code=link-code&state=${encodeURIComponent(start.state)}`,
      { redirect: 'manual' },
    )
    assert.equal(callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    const identity = (await app.db.query(
      "SELECT * FROM user_identities WHERE provider = 'google' AND provider_user_id = 'google-link-sub'",
    )).rows[0]
    assert.equal(identity.user_id, user.id)

    const otherClient = app.newClient()
    await createVerifiedPasswordUser(otherClient, { email: 'other-local@example.com' })
    const otherStart = await beginFlow(otherClient, 'google')
    const otherToken = await signGoogleIdToken({
      sub: 'google-link-sub',
      email: 'other-google@example.com',
      nonce: otherStart.nonce,
    })
    app.state.respondWith = tokenResponder(otherToken)
    const conflict = await otherClient(
      `/api/auth/oauth/google/callback?code=link-code-2&state=${encodeURIComponent(otherStart.state)}`,
      { redirect: 'manual' },
    )
    assert.equal(redirectError(conflict), 'identity_in_use')
  } finally {
    await app.closeAll()
  }
})

test('OAuth rejects invalid state, expired transactions, cancellation, provider errors, and bad tokens', async () => {
  const app = await setupApp()
  try {
    const wrongStateClient = app.newClient()
    const start = await beginFlow(wrongStateClient, 'google')
    const wrongState = await wrongStateClient(
      `/api/auth/oauth/google/callback?code=abc&state=not-${start.state}`,
      { redirect: 'manual' },
    )
    assert.equal(redirectError(wrongState), 'state_invalid')
    assert.equal(wrongStateClient.cookies.has('rc_oauth_tx'), false)
    assert.equal((await wrongStateClient('/api/auth/me')).status, 401)

    const noTxClient = app.newClient()
    const noTx = await noTxClient(
      '/api/auth/oauth/google/callback?code=abc&state=anything',
      { redirect: 'manual' },
    )
    assert.equal(redirectError(noTx), 'state_invalid')

    const expiredClient = app.newClient()
    const expiredTx = signOAuthTransaction(
      app.config,
      {
        provider: 'google',
        state: 'expired-state',
        nonce: 'expired-nonce',
        verifier: 'expired-verifier',
        mode: 'login',
      },
      Date.now() - (app.config.oauthTransactionTtlMinutes * 60 * 1000 + 1000),
    )
    const expired = await expiredClient(
      '/api/auth/oauth/google/callback?code=abc&state=expired-state',
      {
        redirect: 'manual',
        headers: { Cookie: `rc_oauth_tx=${expiredTx}` },
      },
    )
    assert.equal(redirectError(expired), 'state_invalid')

    const cancelledClient = app.newClient()
    const cancelStart = await beginFlow(cancelledClient, 'google')
    const cancelled = await cancelledClient(
      `/api/auth/oauth/google/callback?error=access_denied&state=${encodeURIComponent(cancelStart.state)}`,
      { redirect: 'manual' },
    )
    assert.equal(redirectError(cancelled), 'cancelled')
    assert.equal(cancelledClient.cookies.has('rc_oauth_tx'), false)
    assert.equal((await cancelledClient('/api/auth/me')).status, 401)

    const providerErrorClient = app.newClient()
    const providerErrorStart = await beginFlow(providerErrorClient, 'google')
    const providerError = await providerErrorClient(
      `/api/auth/oauth/google/callback?error=server_error&state=${encodeURIComponent(providerErrorStart.state)}`,
      { redirect: 'manual' },
    )
    assert.equal(redirectError(providerError), 'provider_error')

    const tokenFailureClient = app.newClient()
    const tokenStart = await beginFlow(tokenFailureClient, 'google')
    app.state.respondWith = async () =>
      new Response(JSON.stringify({ error: 'invalid_grant' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    const tokenFailure = await tokenFailureClient(
      `/api/auth/oauth/google/callback?code=bad&state=${encodeURIComponent(tokenStart.state)}`,
      { redirect: 'manual' },
    )
    assert.equal(redirectError(tokenFailure), 'token_exchange_failed')

    const cases = [
      {
        name: 'wrong signature',
        token: (nonce) => signGoogleIdToken({ sub: 's', email: 'a@example.com', nonce, key: otherGoogleKeys.privateKey }),
      },
      {
        name: 'wrong audience',
        token: (nonce) => signGoogleIdToken({ sub: 's', email: 'a@example.com', nonce, aud: 'other-client' }),
      },
      {
        name: 'wrong issuer',
        token: (nonce) => signGoogleIdToken({ sub: 's', email: 'a@example.com', nonce, iss: 'https://evil.example' }),
      },
      {
        name: 'wrong nonce',
        token: () => signGoogleIdToken({ sub: 's', email: 'a@example.com', nonce: 'other-nonce' }),
      },
      {
        name: 'expired token',
        token: (nonce) => signGoogleIdToken({ sub: 's', email: 'a@example.com', nonce, expiresIn: 'expired' }),
      },
    ]
    for (const entry of cases) {
      const caseClient = app.newClient()
      const caseStart = await beginFlow(caseClient, 'google')
      const idToken = await entry.token(caseStart.nonce)
      app.state.respondWith = tokenResponder(idToken)
      const result = await caseClient(
        `/api/auth/oauth/google/callback?code=case-code&state=${encodeURIComponent(caseStart.state)}`,
        { redirect: 'manual' },
      )
      assert.equal(redirectError(result), 'invalid_id_token', entry.name)
      assert.equal((await caseClient('/api/auth/me')).status, 401, entry.name)
    }

    const appleInvalidClient = app.newClient()
    const appleStart = await beginFlow(appleInvalidClient, 'apple')
    const appleToken = await signAppleIdToken({
      sub: 'apple-bad',
      email: 'apple-bad@example.com',
      nonce: 'not-the-nonce',
    })
    app.state.respondWith = tokenResponder(appleToken)
    const appleBody = new URLSearchParams({
      code: 'apple-code',
      state: appleStart.state,
      id_token: appleToken,
    })
    const appleInvalid = await appleInvalidClient('/api/auth/oauth/apple/callback', {
      method: 'POST',
      redirect: 'manual',
      rawBody: appleBody.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    assert.equal(redirectError(appleInvalid), 'invalid_id_token')
    assert.equal((await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM users')).rows[0].count, 0)
  } finally {
    await app.closeAll()
  }
})

test('Missing provider credentials fail gracefully while password auth keeps working', async () => {
  const app = await setupApp({
    env: {
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      GOOGLE_REDIRECT_URI: '',
      APPLE_CLIENT_ID: '',
      APPLE_TEAM_ID: '',
      APPLE_KEY_ID: '',
      APPLE_PRIVATE_KEY: '',
      APPLE_REDIRECT_URI: '',
    },
  })
  try {
    const client = app.newClient()
    const providers = await client('/api/auth/oauth/providers')
    assert.equal(providers.status, 200)
    assert.deepEqual(providers.body, { google: false, apple: false })

    const googleStart = await client('/api/auth/oauth/google/start', { redirect: 'manual' })
    assert.equal(redirectError(googleStart), 'google_unavailable')
    const appleStart = await client('/api/auth/oauth/apple/start', { redirect: 'manual' })
    assert.equal(redirectError(appleStart), 'apple_unavailable')

    const email = 'still-works@example.com'
    const user = await createVerifiedPasswordUser(client, { email })
    const login = await app.newClient()('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'password123' },
    })
    assert.equal(login.status, 200)
    assert.equal(login.body.user.id, user.id)

    const health = await client('/api/health')
    assert.equal(health.status, 200)
  } finally {
    await app.closeAll()
  }
})

test('GOOGLE_AUTH_ENABLED and APPLE_AUTH_ENABLED switch providers off independently', async () => {
  const app = await setupApp({ env: { GOOGLE_AUTH_ENABLED: 'false' } })
  try {
    const client = app.newClient()
    const providers = await client('/api/auth/oauth/providers')
    assert.equal(providers.status, 200)
    assert.deepEqual(providers.body, { google: false, apple: true })
    assert.equal(providerStatus(app.config, 'google'), 'disabled')
    assert.equal(providerStatus(app.config, 'apple'), 'configured')

    const googleStart = await client('/api/auth/oauth/google/start', { redirect: 'manual' })
    assert.equal(redirectError(googleStart), 'google_unavailable')

    const appleClient = app.newClient()
    const apple = await appleLogin(appleClient, app, {
      identity: { sub: 'apple-enabled-sub', email: 'apple-enabled@example.com' },
    })
    assert.equal(apple.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    assert.equal((await appleClient('/api/auth/me')).status, 200)

    const missingConfig = createTestConfig({
      GOOGLE_AUTH_ENABLED: 'true',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      GOOGLE_REDIRECT_URI: '',
      APPLE_AUTH_ENABLED: 'false',
    })
    assert.equal(providerStatus(missingConfig, 'google'), 'missing_credentials')
    assert.equal(providerStatus(missingConfig, 'apple'), 'disabled')
  } finally {
    await app.closeAll()
  }
})

test('Connected Accounts lists providers, requires reauthentication, and disconnects linked providers', async () => {
  const app = await setupApp()
  try {
    const client = app.newClient()
    const email = 'accounts-password@example.com'
    await createVerifiedPasswordUser(client, { email })

    const empty = await client('/api/account/identities')
    assert.equal(empty.status, 200)
    assert.equal(empty.body.has_password, true)
    assert.equal(empty.body.reauthenticated, false)
    assert.deepEqual(
      empty.body.providers.map((row) => [row.provider, row.connected, row.available, row.can_disconnect]),
      [
        ['google', false, true, false],
        ['apple', false, true, false],
      ],
    )

    const start = await client('/api/auth/oauth/google/start?return=account', { redirect: 'manual' })
    assert.equal(start.status, 302)
    const location = new URL(start.headers.get('location'))
    const token = await signGoogleIdToken({
      sub: 'accounts-google',
      email: 'accounts-google@example.com',
      nonce: location.searchParams.get('nonce'),
    })
    app.state.respondWith = tokenResponder(token)
    const callback = await client(
      `/api/auth/oauth/google/callback?code=link-code&state=${encodeURIComponent(location.searchParams.get('state'))}`,
      { redirect: 'manual' },
    )
    assert.equal(callback.status, 302)
    const callbackUrl = new URL(callback.headers.get('location'))
    assert.equal(callbackUrl.searchParams.get('oauth'), 'success')
    assert.equal(callbackUrl.searchParams.get('oauth_return'), 'account')
    assert.equal(callbackUrl.searchParams.get('connected'), 'google')

    const linked = await client('/api/account/identities')
    const google = linked.body.providers.find((row) => row.provider === 'google')
    assert.equal(google.connected, true)
    assert.equal(google.email, 'accounts-google@example.com')
    assert.equal(google.can_disconnect, true)

    const noReauth = await client('/api/account/identities/google', { method: 'DELETE' })
    assert.equal(noReauth.status, 403)
    assert.equal(noReauth.body.error.code, 'REAUTH_REQUIRED')

    const wrongPassword = await client('/api/auth/reauth', {
      method: 'POST',
      body: { password: 'wrong-password' },
    })
    assert.equal(wrongPassword.status, 401)

    const reauth = await client('/api/auth/reauth', {
      method: 'POST',
      body: { password: 'password123' },
    })
    assert.equal(reauth.status, 200)
    assert.equal((await client('/api/account/identities')).body.reauthenticated, true)

    const disconnected = await client('/api/account/identities/google', { method: 'DELETE' })
    assert.equal(disconnected.status, 200)
    assert.deepEqual(disconnected.body, { disconnected: 'google' })
    assert.equal(
      (await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM user_identities')).rows[0].count,
      0,
    )

    const otherClient = app.newClient()
    await createVerifiedPasswordUser(otherClient, { email: 'other-accounts@example.com' })
    const otherReauth = await otherClient('/api/auth/reauth', {
      method: 'POST',
      body: { password: 'password123' },
    })
    assert.equal(otherReauth.status, 200)
    const notConnected = await otherClient('/api/account/identities/google', { method: 'DELETE' })
    assert.equal(notConnected.status, 404)
    assert.equal(notConnected.body.error.code, 'IDENTITY_NOT_CONNECTED')

    assert.equal((await app.newClient()('/api/account/identities')).status, 401)
  } finally {
    await app.closeAll()
  }
})

test('OAuth-only accounts reauthenticate with a provider and cannot disconnect their last sign-in method', async () => {
  const app = await setupApp()
  try {
    const client = app.newClient()
    const email = 'only-social@example.com'
    await googleLogin(client, app, { sub: 'only-google', email })

    const appleStart = await beginFlow(client, 'apple')
    const appleToken = await signAppleIdToken({
      sub: 'second-apple',
      email,
      emailVerified: 'true',
      nonce: appleStart.nonce,
    })
    app.state.respondWith = tokenResponder(appleToken)
    const appleBody = new URLSearchParams({
      code: 'apple-code',
      state: appleStart.state,
      id_token: appleToken,
    })
    const appleCallback = await client('/api/auth/oauth/apple/callback', {
      method: 'POST',
      redirect: 'manual',
      rawBody: appleBody.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    assert.equal(appleCallback.status, 302)

    const linked = await client('/api/account/identities')
    assert.equal(linked.body.has_password, false)
    assert.equal(linked.body.reauthenticated, false)
    assert.equal(linked.body.providers.every((row) => row.connected && row.can_disconnect), true)

    const noReauth = await client('/api/account/identities/apple', { method: 'DELETE' })
    assert.equal(noReauth.status, 403)
    assert.equal(noReauth.body.error.code, 'REAUTH_REQUIRED')

    const passwordReauth = await client('/api/auth/reauth', {
      method: 'POST',
      body: { password: 'anything' },
    })
    assert.equal(passwordReauth.status, 409)
    assert.equal(passwordReauth.body.error.code, 'REAUTH_METHOD_REQUIRED')

    const reauthStart = await client('/api/auth/oauth/google/start?purpose=reauth&return=account', {
      redirect: 'manual',
    })
    assert.equal(reauthStart.status, 302)
    const reauthLocation = new URL(reauthStart.headers.get('location'))
    const reauthToken = await signGoogleIdToken({
      sub: 'only-google',
      email,
      nonce: reauthLocation.searchParams.get('nonce'),
    })
    app.state.respondWith = tokenResponder(reauthToken)
    const reauthCallback = await client(
      `/api/auth/oauth/google/callback?code=reauth-code&state=${encodeURIComponent(reauthLocation.searchParams.get('state'))}`,
      { redirect: 'manual' },
    )
    assert.equal(reauthCallback.status, 302)
    const reauthUrl = new URL(reauthCallback.headers.get('location'))
    assert.equal(reauthUrl.searchParams.get('oauth'), 'success')
    assert.equal(reauthUrl.searchParams.get('oauth_return'), 'account')
    assert.equal(reauthUrl.searchParams.get('reauthenticated'), 'google')
    assert.equal((await client('/api/account/identities')).body.reauthenticated, true)

    const disconnectedApple = await client('/api/account/identities/apple', { method: 'DELETE' })
    assert.equal(disconnectedApple.status, 200)

    const remaining = await client('/api/account/identities')
    const google = remaining.body.providers.find((row) => row.provider === 'google')
    assert.equal(google.connected, true)
    assert.equal(google.can_disconnect, false)
    const lastMethod = await client('/api/account/identities/google', { method: 'DELETE' })
    assert.equal(lastMethod.status, 409)
    assert.equal(lastMethod.body.error.code, 'LAST_AUTH_METHOD')
    assert.equal((await client('/api/auth/me')).status, 200)

    const freshClient = app.newClient()
    const signInAgain = await googleLogin(freshClient, app, { sub: 'only-google', email })
    assert.equal(signInAgain.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    assert.equal((await freshClient('/api/auth/me')).status, 200)
  } finally {
    await app.closeAll()
  }
})

test('A second identity from the same provider is rejected clearly and account errors return to the account screen', async () => {
  const app = await setupApp()
  try {
    const sharedEmail = 'shared-identity@example.com'
    const client = app.newClient()
    await createVerifiedPasswordUser(client, { email: sharedEmail })
    await googleLogin(client, app, { sub: 'google-first', email: sharedEmail })

    const linkStart = await beginFlow(client, 'google')
    const linkToken = await signGoogleIdToken({
      sub: 'google-second',
      email: 'other-google@example.com',
      nonce: linkStart.nonce,
    })
    app.state.respondWith = tokenResponder(linkToken)
    const linkConflict = await client(
      `/api/auth/oauth/google/callback?code=link-code&state=${encodeURIComponent(linkStart.state)}`,
      { redirect: 'manual' },
    )
    assert.equal(redirectError(linkConflict), 'provider_already_connected')

    const otherClient = app.newClient()
    const loginStart = await beginFlow(otherClient, 'google')
    const loginToken = await signGoogleIdToken({
      sub: 'google-second',
      email: sharedEmail,
      nonce: loginStart.nonce,
    })
    app.state.respondWith = tokenResponder(loginToken)
    const loginConflict = await otherClient(
      `/api/auth/oauth/google/callback?code=login-code&state=${encodeURIComponent(loginStart.state)}`,
      { redirect: 'manual' },
    )
    assert.equal(redirectError(loginConflict), 'provider_already_connected')
    assert.equal(
      (await app.db.query("SELECT CAST(COUNT(*) AS INTEGER) AS count FROM user_identities WHERE provider_user_id = 'google-second'")).rows[0].count,
      0,
    )

    const cancelStart = await client('/api/auth/oauth/google/start?return=account', {
      redirect: 'manual',
    })
    assert.equal(cancelStart.status, 302)
    const cancelLocation = new URL(cancelStart.headers.get('location'))
    const cancelled = await client(
      `/api/auth/oauth/google/callback?error=access_denied&state=${encodeURIComponent(cancelLocation.searchParams.get('state'))}`,
      { redirect: 'manual' },
    )
    assert.equal(cancelled.status, 302)
    const cancelledUrl = new URL(cancelled.headers.get('location'))
    assert.equal(cancelledUrl.searchParams.get('oauth_error'), 'cancelled')
    assert.equal(cancelledUrl.searchParams.get('oauth_return'), 'account')
  } finally {
    await app.closeAll()
  }
})

test('OAuth-only accounts can set a password after reauthentication, then log in and disconnect', async () => {
  const app = await setupApp()
  try {
    const client = app.newClient()
    const email = 'set-password@example.com'
    await googleLogin(client, app, { sub: 'set-password-google', email })
    const userId = (await client('/api/auth/me')).body.user.id

    const anonymous = await app.newClient()('/api/account/password', {
      method: 'POST',
      body: { password: 'newpassword123' },
    })
    assert.equal(anonymous.status, 401)

    const noReauth = await client('/api/account/password', {
      method: 'POST',
      body: { password: 'newpassword123' },
    })
    assert.equal(noReauth.status, 403)
    assert.equal(noReauth.body.error.code, 'REAUTH_REQUIRED')
    assert.equal((await client('/api/account/identities')).body.has_password, false)

    const reauthStart = await client('/api/auth/oauth/google/start?purpose=reauth&return=account', {
      redirect: 'manual',
    })
    assert.equal(reauthStart.status, 302)
    const reauthLocation = new URL(reauthStart.headers.get('location'))
    const reauthToken = await signGoogleIdToken({
      sub: 'set-password-google',
      email,
      nonce: reauthLocation.searchParams.get('nonce'),
    })
    app.state.respondWith = tokenResponder(reauthToken)
    const reauthCallback = await client(
      `/api/auth/oauth/google/callback?code=reauth-code&state=${encodeURIComponent(reauthLocation.searchParams.get('state'))}`,
      { redirect: 'manual' },
    )
    assert.equal(reauthCallback.status, 302)
    assert.equal((await client('/api/account/identities')).body.reauthenticated, true)

    const shortPassword = await client('/api/account/password', {
      method: 'POST',
      body: { password: 'short' },
    })
    assert.equal(shortPassword.status, 400)
    assert.equal(shortPassword.body.error.code, 'INVALID_INPUT')
    assert.ok(shortPassword.body.error.fields.password)

    const set = await client('/api/account/password', {
      method: 'POST',
      body: { password: 'newpassword123' },
    })
    assert.equal(set.status, 200)
    assert.deepEqual(set.body, { has_password: true })

    const after = await client('/api/account/identities')
    assert.equal(after.body.has_password, true)
    const google = after.body.providers.find((row) => row.provider === 'google')
    assert.equal(google.connected, true)
    assert.equal(google.can_disconnect, true)

    const duplicate = await client('/api/account/password', {
      method: 'POST',
      body: { password: 'anotherpassword' },
    })
    assert.equal(duplicate.status, 409)
    assert.equal(duplicate.body.error.code, 'PASSWORD_ALREADY_SET')

    const passwordClient = app.newClient()
    const login = await passwordClient('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'newpassword123' },
    })
    assert.equal(login.status, 200)
    assert.equal(login.body.user.id, userId)

    const disconnected = await client('/api/account/identities/google', { method: 'DELETE' })
    assert.equal(disconnected.status, 200)
    const remaining = await client('/api/account/identities')
    assert.equal(remaining.body.has_password, true)
    assert.equal(remaining.body.providers.every((row) => !row.connected), true)
    assert.equal((await passwordClient('/api/auth/me')).status, 200)

    const existingClient = app.newClient()
    const existingEmail = 'existing-password-set@example.com'
    await createVerifiedPasswordUser(existingClient, { email: existingEmail })
    const existingReauth = await existingClient('/api/auth/reauth', {
      method: 'POST',
      body: { password: 'password123' },
    })
    assert.equal(existingReauth.status, 200)
    const existingSet = await existingClient('/api/account/password', {
      method: 'POST',
      body: { password: 'replacement123' },
    })
    assert.equal(existingSet.status, 409)
    assert.equal(existingSet.body.error.code, 'PASSWORD_ALREADY_SET')
    const oldLogin = await app.newClient()('/api/auth/login', {
      method: 'POST',
      body: { email: existingEmail, password: 'password123' },
    })
    assert.equal(oldLogin.status, 200)
  } finally {
    await app.closeAll()
  }
})

test('Production OAuth transaction cookies support Apple form_post over HTTPS', async () => {
  const app = await setupApp({
    env: {
      NODE_ENV: 'production',
      COOKIE_SECURE: 'true',
      APP_URL: APP_URL,
    },
  })
  try {
    const client = app.newClient()
    const start = await beginFlow(client, 'apple')
    const txCookie = start.response.headers.getSetCookie().find((cookie) => cookie.startsWith('rc_oauth_tx='))
    assert.ok(txCookie)
    assert.match(txCookie, /HttpOnly/)
    assert.match(txCookie, /Secure/)
    assert.match(txCookie, /SameSite=None/)
    assert.match(txCookie, /Path=\/api\/auth\/oauth/)

    const idToken = await signAppleIdToken({
      sub: 'apple-prod-sub',
      email: 'apple-prod@privaterelay.appleid.com',
      nonce: start.nonce,
    })
    app.state.respondWith = tokenResponder(idToken)
    const body = new URLSearchParams({ code: 'prod-code', state: start.state, id_token: idToken })
    const callback = await client('/api/auth/oauth/apple/callback', {
      method: 'POST',
      redirect: 'manual',
      rawBody: body.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    assert.equal(callback.status, 302)
    assert.equal(callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    const sessionCookie = callback.headers.getSetCookie().find((cookie) => cookie.startsWith('rc_session='))
    assert.ok(sessionCookie)
    assert.match(sessionCookie, /HttpOnly/)
    assert.match(sessionCookie, /Secure/)
    assert.match(sessionCookie, /SameSite=Lax/)

    const me = await client('/api/auth/me')
    assert.equal(me.status, 200)
    assert.equal(me.body.user.email, 'apple-prod@privaterelay.appleid.com')
  } finally {
    await app.closeAll()
  }
})
