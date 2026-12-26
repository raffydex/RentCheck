import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose'
import { createOAuthService } from './lib/oauth.js'
import { createStorage } from './lib/storage.js'
import { openDatabase } from './db.js'
import { createClient, createTestConfig, startTestServer } from './test-helpers.js'

const GOOGLE_CLIENT_ID = 'google-client-id.test'
const GOOGLE_CLIENT_SECRET = 'google-client-secret'
const GOOGLE_REDIRECT_URI = 'https://rentcheck-preview.onrender.com/api/auth/oauth/google/callback'
const APP_URL = 'https://rentcheck-preview.onrender.com'

const googleKeys = await generateKeyPair('RS256', { extractable: true })
const googleJwk = {
  ...(await exportJWK(googleKeys.publicKey)),
  kid: 'google-key',
  alg: 'RS256',
  use: 'sig',
}

function futureDate(days = 2) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

async function signGoogleIdToken({ sub, email, nonce }) {
  return new SignJWT({
    nonce,
    email,
    email_verified: true,
    given_name: 'Ada',
    family_name: 'Okafor',
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'google-key' })
    .setIssuer('https://accounts.google.com')
    .setAudience(GOOGLE_CLIENT_ID)
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(googleKeys.privateKey)
}

async function createSqliteApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-sqlite-flow-'))
  const dbPath = path.join(dir, 'rentcheck.db')
  const uploadsDir = path.join(dir, 'uploads')
  const db = await openDatabase({ databaseUrl: '', dbPath })
  const config = createTestConfig({
    APP_URL,
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI,
    APPLE_AUTH_ENABLED: 'false',
    UPLOADS_DIR: uploadsDir,
  })
  const storage = createStorage(config)
  assert.equal(config.storageDriver, 'local')
  const state = { respondWith: null }
  const fetchImpl = async (url, init) => {
    if (!state.respondWith) {
      return new Response(JSON.stringify({ error: 'invalid_grant' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return state.respondWith({ url: String(url), form: Object.fromEntries(new URLSearchParams(init.body)) })
  }
  const oauth = createOAuthService(config, {
    fetch: fetchImpl,
    googleJwks: createLocalJWKSet({ keys: [googleJwk] }),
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
      fs.rmSync(dir, { recursive: true, force: true })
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

async function googleLogin(client, app, { sub, email }) {
  const start = await client('/api/auth/oauth/google/start', { redirect: 'manual' })
  assert.equal(start.status, 302)
  const location = new URL(start.headers.get('location'))
  const nonce = location.searchParams.get('nonce')
  const idToken = await signGoogleIdToken({ sub, email, nonce })
  app.state.respondWith = tokenResponder(idToken)
  const callback = await client(
    `/api/auth/oauth/google/callback?code=test-code&state=${encodeURIComponent(location.searchParams.get('state'))}`,
    { redirect: 'manual' },
  )
  return { start, location, callback }
}

test('SQLite handles registration, login, sessions, browsing, saved properties, and booking', async () => {
  const app = await createSqliteApp()
  const client = app.newClient()

  try {
    assert.equal(app.db.driver, 'sqlite')

    const email = 'sqlite-flow@example.com'
    const register = await client('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Ada',
        last_name: 'Okafor',
        email,
        password: 'password123',
      },
    })
    assert.equal(register.status, 201)
    assert.equal(typeof register.body.dev_code, 'string')

    const verify = await client('/api/auth/verify', {
      method: 'POST',
      body: { email, code: register.body.dev_code },
    })
    assert.equal(verify.status, 200)
    assert.equal(verify.body.verified, true)
    assert.equal(verify.body.user.email, email)
    const userId = verify.body.user.id
    assert.equal(client.cookies.has('rc_session'), true)

    const restored = await client('/api/auth/me')
    assert.equal(restored.status, 200)
    assert.equal(restored.body.user.id, userId)
    assert.equal(restored.body.preferences.inspection_interest, false)

    const logout = await client('/api/auth/logout', { method: 'POST' })
    assert.equal(logout.status, 204)
    assert.equal((await client('/api/auth/me')).status, 401)

    const anonymous = app.newClient()
    const login = await anonymous('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'password123' },
    })
    assert.equal(login.status, 200)
    assert.equal(login.body.user.id, userId)
    assert.equal((await anonymous('/api/auth/me')).status, 200)

    const reauth = await anonymous('/api/auth/reauth', {
      method: 'POST',
      body: { password: 'password123' },
    })
    assert.equal(reauth.status, 200)
    assert.equal(reauth.body.reauthenticated, true)

    const properties = await anonymous('/api/properties?pageSize=100')
    assert.equal(properties.status, 200)
    assert.equal(properties.body.total, 7)
    assert.equal(properties.body.items.length, 7)
    const property = properties.body.items.find((item) => item.category === 'Duplex')
    assert.ok(property)

    const detail = await anonymous(`/api/properties/${property.id}`)
    assert.equal(detail.status, 200)
    assert.equal(detail.body.media.length, 1)
    assert.ok(detail.body.cost_breakdown)

    const save = await anonymous(`/api/saved-properties/${property.id}`, { method: 'POST' })
    assert.equal(save.status, 201)
    const saved = await anonymous('/api/saved-properties')
    assert.equal(saved.status, 200)
    assert.deepEqual(saved.body.items.map((item) => item.id), [property.id])
    const unsave = await anonymous(`/api/saved-properties/${property.id}`, { method: 'DELETE' })
    assert.equal(unsave.status, 204)
    assert.equal((await anonymous('/api/saved-properties')).body.items.length, 0)

    const areas = await anonymous('/api/inspection-areas')
    assert.equal(areas.status, 200)
    assert.equal(areas.body.items.length, 6)

    const date = futureDate(2)
    const booking = await anonymous('/api/inspections', {
      method: 'POST',
      body: { propertyId: property.id, date, time: '11:00 AM', areaIds: [1, 3] },
    })
    assert.equal(booking.status, 201)
    assert.equal(booking.body.status, 'upcoming')
    assert.equal(booking.body.areas.length, 2)

    const bookings = await anonymous('/api/inspections')
    assert.equal(bookings.status, 200)
    assert.ok(bookings.body.items.some((item) => item.id === booking.body.id))

    const cancel = await anonymous(`/api/inspections/${booking.body.id}/cancel`, { method: 'POST' })
    assert.equal(cancel.status, 200)
    assert.equal(cancel.body.status, 'cancelled')
  } finally {
    await app.closeAll()
  }
})

test('SQLite handles OAuth identity creation, Connected Accounts, reauthentication, and Set Password', async () => {
  const app = await createSqliteApp()

  try {
    const client = app.newClient()
    const email = 'sqlite-oauth@example.com'
    const first = await googleLogin(client, app, { sub: 'sqlite-google-sub', email })
    assert.equal(first.callback.status, 302)
    assert.equal(first.callback.headers.get('location'), `${APP_URL}/?oauth=success`)

    const me = await client('/api/auth/me')
    assert.equal(me.status, 200)
    assert.equal(me.body.user.email, email)
    assert.equal(me.body.user.email_verified, true)
    const userId = me.body.user.id

    const secondClient = app.newClient()
    const second = await googleLogin(secondClient, app, { sub: 'sqlite-google-sub', email })
    assert.equal(second.callback.headers.get('location'), `${APP_URL}/?oauth=success`)
    assert.equal((await secondClient('/api/auth/me')).body.user.id, userId)

    const identityRows = (await app.db.query(
      'SELECT provider, provider_user_id, provider_email, user_id FROM user_identities',
    )).rows
    assert.equal(identityRows.length, 1)
    assert.equal(identityRows[0].provider, 'google')
    assert.equal(identityRows[0].provider_user_id, 'sqlite-google-sub')
    assert.equal(identityRows[0].user_id, userId)
    assert.equal((await app.db.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM users')).rows[0].count, 1)

    const accounts = await client('/api/account/identities')
    assert.equal(accounts.status, 200)
    assert.equal(accounts.body.has_password, false)
    assert.equal(accounts.body.reauthenticated, false)
    const google = accounts.body.providers.find((row) => row.provider === 'google')
    assert.equal(google.connected, true)
    assert.equal(google.email, email)
    assert.equal(google.can_disconnect, false)

    const passwordReauth = await client('/api/auth/reauth', {
      method: 'POST',
      body: { password: 'anything' },
    })
    assert.equal(passwordReauth.status, 409)
    assert.equal(passwordReauth.body.error.code, 'REAUTH_METHOD_REQUIRED')

    const beforeReauth = await client('/api/account/password', {
      method: 'POST',
      body: { password: 'newpassword123' },
    })
    assert.equal(beforeReauth.status, 403)
    assert.equal(beforeReauth.body.error.code, 'REAUTH_REQUIRED')

    const reauthStart = await client('/api/auth/oauth/google/start?purpose=reauth&return=account', {
      redirect: 'manual',
    })
    assert.equal(reauthStart.status, 302)
    const reauthLocation = new URL(reauthStart.headers.get('location'))
    const reauthToken = await signGoogleIdToken({
      sub: 'sqlite-google-sub',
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

    const shortPassword = await client('/api/account/password', {
      method: 'POST',
      body: { password: 'short' },
    })
    assert.equal(shortPassword.status, 400)
    assert.equal(shortPassword.body.error.code, 'INVALID_INPUT')

    const setPassword = await client('/api/account/password', {
      method: 'POST',
      body: { password: 'newpassword123' },
    })
    assert.equal(setPassword.status, 200)
    assert.deepEqual(setPassword.body, { has_password: true })

    const afterSet = await client('/api/account/identities')
    assert.equal(afterSet.body.has_password, true)
    assert.equal(afterSet.body.providers.find((row) => row.provider === 'google').can_disconnect, true)

    const duplicate = await client('/api/account/password', {
      method: 'POST',
      body: { password: 'anotherpassword123' },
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
    assert.equal((await passwordClient('/api/auth/me')).status, 200)

    const disconnect = await client('/api/account/identities/google', { method: 'DELETE' })
    assert.equal(disconnect.status, 200)
    assert.deepEqual(disconnect.body, { disconnected: 'google' })
    const remaining = await client('/api/account/identities')
    assert.equal(remaining.body.has_password, true)
    assert.equal(remaining.body.providers.every((row) => !row.connected), true)
  } finally {
    await app.closeAll()
  }
})
