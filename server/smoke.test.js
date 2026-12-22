import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createApp } from './app.js'
import { readConfig } from './config.js'
import { openDatabase } from './db.js'

function createClient(baseUrl) {
  let cookie = ''

  async function request(pathname, options = {}) {
    const headers = { ...(options.headers ?? {}) }
    if (options.body !== undefined && !options.rawBody) {
      headers['Content-Type'] = 'application/json'
    }
    if (cookie) headers.Cookie = cookie

    const response = await fetch(`${baseUrl}${pathname}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.rawBody ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    })

    const setCookie = response.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    const text = await response.text()
    let body = null
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        body = text
      }
    }
    return { status: response.status, body, text, headers: response.headers }
  }

  return request
}

function futureDate(days = 2) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

test('Phase 1 backend acceptance flow', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-api-'))
  const config = readConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: path.join(tempDir, 'test.db'),
    UPLOADS_DIR: path.join(tempDir, 'uploads'),
    AUTH_SECRET: 'test-secret',
    EXPOSE_DEV_CODE: 'true',
  })
  const db = openDatabase(config.dbPath)
  const sentCodes = []
  const emailSender = async ({ to, code }) => {
    sentCodes.push({ to, code })
  }
  const server = http.createServer(createApp({ db, config, emailSender }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const request = createClient(baseUrl)

  try {
    const health = await request('/api/health')
    assert.equal(health.status, 200)

    const properties = await request('/api/properties?pageSize=100')
    assert.equal(properties.status, 200)
    assert.equal(properties.body.total, 7)
    assert.equal(properties.body.items.length, 7)
    const duplex = properties.body.items.find((item) => item.category === 'Duplex')
    assert.ok(duplex?.id)
    assert.equal(duplex.rent, 2400000)

    const filtered = await request('/api/properties?mode=rent&category=Self%20Contain&furnished=true')
    assert.equal(filtered.status, 200)
    assert.equal(filtered.body.total, 3)

    const detail = await request(`/api/properties/${duplex.id}`)
    assert.equal(detail.status, 200)
    assert.equal(detail.body.cost_breakdown, null)
    assert.equal(detail.body.about_sections, null)
    assert.equal(detail.body.media.length, 1)

    const areas = await request('/api/inspection-areas')
    assert.equal(areas.status, 200)
    assert.equal(areas.body.items.length, 6)

    const invalidSignup = await request('/api/auth/register', {
      method: 'POST',
      body: { first_name: '', last_name: '', email: 'bad', password: 'short' },
    })
    assert.equal(invalidSignup.status, 400)
    assert.equal(invalidSignup.body.error.code, 'INVALID_INPUT')

    const longPassword = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Ada',
        last_name: 'Okafor',
        email: 'long-password@example.com',
        password: 'a'.repeat(201),
      },
    })
    assert.equal(longPassword.status, 400)
    assert.equal(longPassword.body.error.fields.password, 'Use 200 characters or fewer.')

    for (let attempt = 0; attempt < 30; attempt += 1) {
      const unknownVerify = await request('/api/auth/verify', {
        method: 'POST',
        body: { email: 'unknown@example.com', code: '000000' },
      })
      assert.equal(unknownVerify.status, 400)
    }
    const throttledVerify = await request('/api/auth/verify', {
      method: 'POST',
      body: { email: 'unknown@example.com', code: '000000' },
    })
    assert.equal(throttledVerify.status, 429)
    assert.equal(throttledVerify.body.error.code, 'RATE_LIMITED')

    const firstEmail = 'first@example.com'
    const register = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Ada',
        last_name: 'Okafor',
        email: firstEmail,
        password: 'password123',
      },
    })
    assert.equal(register.status, 201)
    assert.equal(typeof register.body.dev_code, 'string')

    const duplicate = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Ada',
        last_name: 'Okafor',
        email: firstEmail,
        password: 'password123',
      },
    })
    assert.equal(duplicate.status, 409)

    const beforeVerify = await request('/api/auth/login', {
      method: 'POST',
      body: { email: firstEmail, password: 'password123' },
    })
    assert.equal(beforeVerify.status, 403)
    assert.equal(beforeVerify.body.error.code, 'EMAIL_NOT_VERIFIED')

    const wrongCode = await request('/api/auth/verify', {
      method: 'POST',
      body: { email: firstEmail, code: '000000' },
    })
    assert.equal(wrongCode.status, 400)

    const latestCode = sentCodes.filter((item) => item.to === firstEmail).at(-1).code
    const verify = await request('/api/auth/verify', {
      method: 'POST',
      body: { email: firstEmail, code: latestCode },
    })
    assert.equal(verify.status, 200)
    assert.equal(verify.body.verified, true)
    assert.equal(verify.body.profile.first_name, 'Ada')
    assert.equal(verify.body.preferences.inspection_interest, false)

    const me = await request('/api/auth/me')
    assert.equal(me.status, 200)
    assert.equal(me.body.user.email, firstEmail)

    const profile = await request('/api/profile', {
      method: 'PATCH',
      body: { first_name: 'Adaeze', phone: '08012345678' },
    })
    assert.equal(profile.status, 200)
    assert.equal(profile.body.first_name, 'Adaeze')
    assert.equal(profile.body.phone, '08012345678')

    const preferences = await request('/api/preferences', {
      method: 'PATCH',
      body: { inspection_interest: true, notifications_enabled: true },
    })
    assert.equal(preferences.status, 200)
    assert.deepEqual(preferences.body, {
      inspection_interest: true,
      notifications_enabled: true,
    })

    const avatarBytes = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(8),
    ])
    const avatar = await request('/api/profile/avatar', {
      method: 'POST',
      rawBody: avatarBytes,
      headers: { 'Content-Type': 'image/png' },
    })
    assert.equal(avatar.status, 200)
    const avatarFile = await fetch(`${baseUrl}${avatar.body.avatar_url}`)
    assert.equal(avatarFile.status, 200)
    assert.equal(avatarFile.headers.get('content-type'), 'image/png')

    const save = await request(`/api/saved-properties/${duplex.id}`, { method: 'POST' })
    assert.equal(save.status, 201)
    const saveAgain = await request(`/api/saved-properties/${duplex.id}`, { method: 'POST' })
    assert.equal(saveAgain.status, 204)
    const saved = await request('/api/saved-properties')
    assert.equal(saved.status, 200)
    assert.equal(saved.body.items.length, 1)
    assert.equal(saved.body.items[0].id, duplex.id)
    const unsave = await request(`/api/saved-properties/${duplex.id}`, { method: 'DELETE' })
    assert.equal(unsave.status, 204)

    const bookingDate = futureDate(2)
    const month = bookingDate.slice(0, 7)
    const availability = await request(
      `/api/inspections/availability?propertyId=${duplex.id}&month=${month}`,
    )
    assert.equal(availability.status, 200)
    const day = availability.body.days.find((item) => item.date === bookingDate)
    assert.equal(day.slots.length, 6)

    const pastBooking = await request('/api/inspections', {
      method: 'POST',
      body: {
        propertyId: duplex.id,
        date: '2020-01-01',
        time: '11:00 AM',
        areaIds: [1],
      },
    })
    assert.equal(pastBooking.status, 400)
    assert.equal(pastBooking.body.error.code, 'INVALID_BOOKING_DATE')

    const invalidArea = await request('/api/inspections', {
      method: 'POST',
      body: {
        propertyId: duplex.id,
        date: bookingDate,
        time: '11:00 AM',
        areaIds: [999],
      },
    })
    assert.equal(invalidArea.status, 400)
    assert.equal(invalidArea.body.error.code, 'INVALID_INSPECTION_AREA')

    const bookingPayload = {
      propertyId: duplex.id,
      date: bookingDate,
      time: '11:00 AM',
      areaIds: [1, 3],
    }
    const firstBooking = await request('/api/inspections', {
      method: 'POST',
      body: bookingPayload,
    })
    assert.equal(firstBooking.status, 201)
    assert.equal(firstBooking.body.status, 'upcoming')
    assert.equal(firstBooking.body.areas.length, 2)
    assert.equal(firstBooking.body.property.name, detail.body.location)

    const overlappingBooking = await request('/api/inspections', {
      method: 'POST',
      body: bookingPayload,
    })
    assert.equal(overlappingBooking.status, 201)

    const cancelFirst = await request(`/api/inspections/${firstBooking.body.id}/cancel`, {
      method: 'POST',
    })
    assert.equal(cancelFirst.status, 200)
    assert.equal(cancelFirst.body.status, 'cancelled')
    assert.ok(cancelFirst.body.cancelledAt)

    const cancelAgain = await request(`/api/inspections/${firstBooking.body.id}/cancel`, {
      method: 'POST',
    })
    assert.equal(cancelAgain.status, 409)

    const list = await request('/api/inspections')
    assert.equal(list.status, 200)
    assert.equal(list.body.items.length, 2)
    assert.ok(list.body.items.some((item) => item.status === 'cancelled'))

    const detailInspection = await request(`/api/inspections/${firstBooking.body.id}`)
    assert.equal(detailInspection.status, 200)
    assert.equal(detailInspection.body.areas.length, 2)

    const secondEmail = 'second@example.com'
    const secondRegister = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Bola',
        last_name: 'Adeyemi',
        email: secondEmail,
        password: 'password456',
      },
    })
    assert.equal(secondRegister.status, 201)
    const secondCode = sentCodes.filter((item) => item.to === secondEmail).at(-1).code
    const secondVerify = await request('/api/auth/verify', {
      method: 'POST',
      body: { email: secondEmail, code: secondCode },
    })
    assert.equal(secondVerify.status, 200)

    const secondInspections = await request('/api/inspections')
    assert.equal(secondInspections.status, 200)
    assert.equal(secondInspections.body.items.length, 0)
    const secondSaved = await request('/api/saved-properties')
    assert.equal(secondSaved.status, 200)
    assert.equal(secondSaved.body.items.length, 0)
    const wrongOwner = await request(`/api/inspections/${firstBooking.body.id}`)
    assert.equal(wrongOwner.status, 403)

    const logout = await request('/api/auth/logout', { method: 'POST' })
    assert.equal(logout.status, 204)
    const afterLogout = await request('/api/auth/me')
    assert.equal(afterLogout.status, 401)
    const savedAfterLogout = await request('/api/saved-properties')
    assert.equal(savedAfterLogout.status, 401)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('Password reset flow sends a reset code and replaces the password', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-api-reset-'))
  const config = readConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: path.join(tempDir, 'test.db'),
    UPLOADS_DIR: path.join(tempDir, 'uploads'),
    AUTH_SECRET: 'test-secret',
    EXPOSE_DEV_CODE: 'true',
  })
  const db = openDatabase(config.dbPath)
  const sentEmails = []
  let failEmail = false
  const emailSender = async (message) => {
    if (failEmail) throw new Error('Email service is down')
    sentEmails.push(message)
  }
  const server = http.createServer(createApp({ db, config, emailSender }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const request = createClient(baseUrl)

  try {
    const email = 'reset@example.com'
    const register = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Ada',
        last_name: 'Okafor',
        email,
        password: 'oldpassword1',
      },
    })
    assert.equal(register.status, 201)
    const signupCode = sentEmails.filter((item) => item.to === email).at(-1).code
    const verify = await request('/api/auth/verify', {
      method: 'POST',
      body: { email, code: signupCode },
    })
    assert.equal(verify.status, 200)

    const invalidForgot = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'bad' },
    })
    assert.equal(invalidForgot.status, 400)

    const unknownForgot = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'nobody@example.com' },
    })
    assert.equal(unknownForgot.status, 204)
    assert.equal(sentEmails.some((item) => item.to === 'nobody@example.com'), false)

    const forgot = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
    })
    assert.equal(forgot.status, 204)
    const resetMessage = sentEmails.filter((item) => item.to === email).at(-1)
    assert.equal(resetMessage.purpose, 'reset')
    const resetCode = resetMessage.code

    failEmail = true
    const failedResend = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
    })
    assert.equal(failedResend.status, 502)
    assert.equal(failedResend.body.error.code, 'EMAIL_SEND_FAILED')
    failEmail = false

    const wrongResetCode = resetCode === '000000' ? '000001' : '000000'
    const wrongCode = await request('/api/auth/reset-password', {
      method: 'POST',
      body: { email, code: wrongResetCode, password: 'newpassword1' },
    })
    assert.equal(wrongCode.status, 400)
    assert.equal(wrongCode.body.error.code, 'INVALID_CODE')

    const shortPassword = await request('/api/auth/reset-password', {
      method: 'POST',
      body: { email, code: resetCode, password: 'short' },
    })
    assert.equal(shortPassword.status, 400)
    assert.equal(shortPassword.body.error.code, 'INVALID_INPUT')

    const reset = await request('/api/auth/reset-password', {
      method: 'POST',
      body: { email, code: resetCode, password: 'newpassword1' },
    })
    assert.equal(reset.status, 200)
    assert.equal(reset.body.reset, true)

    const reusedCode = await request('/api/auth/reset-password', {
      method: 'POST',
      body: { email, code: resetCode, password: 'anotherpassword1' },
    })
    assert.equal(reusedCode.status, 400)
    assert.equal(reusedCode.body.error.code, 'CODE_EXPIRED')

    const oldSession = await request('/api/auth/me')
    assert.equal(oldSession.status, 401)

    const oldPasswordLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'oldpassword1' },
    })
    assert.equal(oldPasswordLogin.status, 401)

    const newPasswordLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'newpassword1' },
    })
    assert.equal(newPasswordLogin.status, 200)
    assert.equal(newPasswordLogin.body.user.email, email)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('Suspended accounts cannot verify, resend, log in, or reset a password', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-api-suspended-'))
  const config = readConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: path.join(tempDir, 'test.db'),
    UPLOADS_DIR: path.join(tempDir, 'uploads'),
    AUTH_SECRET: 'test-secret',
    EXPOSE_DEV_CODE: 'true',
  })
  const db = openDatabase(config.dbPath)
  const sentEmails = []
  const emailSender = async (message) => {
    sentEmails.push(message)
  }
  const server = http.createServer(createApp({ db, config, emailSender }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const request = createClient(baseUrl)

  try {
    const unverifiedEmail = 'suspended-unverified@example.com'
    const register = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Ada',
        last_name: 'Okafor',
        email: unverifiedEmail,
        password: 'password123',
      },
    })
    assert.equal(register.status, 201)
    const signupCode = sentEmails.filter((item) => item.to === unverifiedEmail).at(-1).code
    db.prepare("UPDATE users SET status = 'suspended' WHERE email = ?").run(unverifiedEmail)

    const mailCountBeforeResend = sentEmails.length
    const suspendedResend = await request('/api/auth/resend-code', {
      method: 'POST',
      body: { email: unverifiedEmail },
    })
    assert.equal(suspendedResend.status, 204)
    assert.equal(sentEmails.length, mailCountBeforeResend)

    const suspendedVerify = await request('/api/auth/verify', {
      method: 'POST',
      body: { email: unverifiedEmail, code: signupCode },
    })
    assert.equal(suspendedVerify.status, 400)
    assert.equal(suspendedVerify.body.error.code, 'INVALID_CODE')
    const unverifiedRow = db.prepare(
      'SELECT email_verified_at FROM users WHERE email = ?',
    ).get(unverifiedEmail)
    assert.equal(unverifiedRow.email_verified_at, null)

    const suspendedUnverifiedLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: unverifiedEmail, password: 'password123' },
    })
    assert.equal(suspendedUnverifiedLogin.status, 401)

    const verifiedEmail = 'suspended-verified@example.com'
    const verifiedRegister = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Bola',
        last_name: 'Adeyemi',
        email: verifiedEmail,
        password: 'password456',
      },
    })
    assert.equal(verifiedRegister.status, 201)
    const verifiedCode = sentEmails.filter((item) => item.to === verifiedEmail).at(-1).code
    const verified = await request('/api/auth/verify', {
      method: 'POST',
      body: { email: verifiedEmail, code: verifiedCode },
    })
    assert.equal(verified.status, 200)

    const forgotBeforeSuspend = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: verifiedEmail },
    })
    assert.equal(forgotBeforeSuspend.status, 204)
    const resetCode = sentEmails.filter((item) => item.to === verifiedEmail).at(-1).code

    db.prepare("UPDATE users SET status = 'suspended' WHERE email = ?").run(verifiedEmail)

    const mailCountAfterSuspend = sentEmails.length
    const suspendedForgot = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: verifiedEmail },
    })
    assert.equal(suspendedForgot.status, 204)
    assert.equal(sentEmails.length, mailCountAfterSuspend)

    const suspendedReset = await request('/api/auth/reset-password', {
      method: 'POST',
      body: { email: verifiedEmail, code: resetCode, password: 'newpassword123' },
    })
    assert.equal(suspendedReset.status, 400)
    assert.equal(suspendedReset.body.error.code, 'INVALID_CODE')

    const suspendedSession = await request('/api/auth/me')
    assert.equal(suspendedSession.status, 401)

    const suspendedVerifiedLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { email: verifiedEmail, password: 'password456' },
    })
    assert.equal(suspendedVerifiedLogin.status, 401)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('Inspection lifecycle moves bookings to ongoing and completed', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-api-lifecycle-'))
  const config = readConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: path.join(tempDir, 'test.db'),
    UPLOADS_DIR: path.join(tempDir, 'uploads'),
    AUTH_SECRET: 'test-secret',
    EXPOSE_DEV_CODE: 'true',
  })
  const db = openDatabase(config.dbPath)
  const sentEmails = []
  const emailSender = async (message) => {
    sentEmails.push(message)
  }
  const server = http.createServer(createApp({ db, config, emailSender }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const request = createClient(baseUrl)

  try {
    const email = 'lifecycle@example.com'
    const register = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Ada',
        last_name: 'Okafor',
        email,
        password: 'password123',
      },
    })
    assert.equal(register.status, 201)
    const code = sentEmails.filter((item) => item.to === email).at(-1).code
    const verify = await request('/api/auth/verify', {
      method: 'POST',
      body: { email, code },
    })
    assert.equal(verify.status, 200)

    const me = await request('/api/auth/me')
    const userId = me.body.user.id
    const properties = await request('/api/properties?pageSize=1')
    const propertyId = properties.body.items[0].id
    const now = Date.now()
    const nowIso = new Date(now).toISOString()

    const insertInspection = db.prepare(`
      INSERT INTO inspections (
        id, user_id, property_id, status, date, time, starts_at, time_slot_id,
        property_name_snapshot, property_category_snapshot, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, '11:00 AM', ?, 2, 'Lekki Phase 1, Lagos', 'Self Contain', ?, ?)
    `)
    const insert = (id, status, startsAt) => {
      insertInspection.run(id, userId, propertyId, status, startsAt.slice(0, 10), startsAt, nowIso, nowIso)
    }

    const ongoingStartsAt = new Date(now - 10 * 60 * 1000).toISOString()
    const completedStartsAt = new Date(now - 2 * 60 * 60 * 1000).toISOString()
    insert('lifecycle-ongoing', 'upcoming', ongoingStartsAt)
    insert('lifecycle-completed', 'upcoming', completedStartsAt)

    const list = await request('/api/inspections')
    assert.equal(list.status, 200)
    const byId = Object.fromEntries(list.body.items.map((item) => [item.id, item]))
    assert.equal(byId['lifecycle-ongoing'].status, 'ongoing')
    assert.equal(byId['lifecycle-ongoing'].startedAt, ongoingStartsAt)
    assert.equal(byId['lifecycle-completed'].status, 'completed')
    assert.ok(byId['lifecycle-completed'].completedAt)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('Rate limiting reads the client address from the trusted proxy chain', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-api-proxy-'))
  const servers = []
  const startServer = async (name, trustProxy) => {
    const config = readConfig({
      NODE_ENV: 'test',
      DATABASE_PATH: path.join(tempDir, `${name}.db`),
      UPLOADS_DIR: path.join(tempDir, 'uploads'),
      AUTH_SECRET: 'test-secret',
      EXPOSE_DEV_CODE: 'true',
      TRUST_PROXY: trustProxy,
    })
    const db = openDatabase(config.dbPath)
    const server = http.createServer(createApp({ db, config, emailSender: async () => {} }))
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const entry = {
      request: createClient(`http://127.0.0.1:${server.address().port}`),
      close: async () => {
        await new Promise((resolve) => server.close(resolve))
        db.close()
      },
    }
    servers.push(entry)
    return entry
  }

  const exhaust = async (request, forwardedFor) => {
    for (let i = 0; i < 10; i += 1) {
      const result = await request('/api/auth/login', {
        method: 'POST',
        headers: forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {},
        body: { email: 'proxy@example.com', password: 'wrongpassword1' },
      })
      assert.equal(result.status, 401)
    }
    const limited = await request('/api/auth/login', {
      method: 'POST',
      headers: forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {},
      body: { email: 'proxy@example.com', password: 'wrongpassword1' },
    })
    assert.equal(limited.status, 429)
    assert.equal(limited.body.error.code, 'RATE_LIMITED')
  }

  const login = (request, forwardedFor) =>
    request('/api/auth/login', {
      method: 'POST',
      headers: forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {},
      body: { email: 'proxy@example.com', password: 'wrongpassword1' },
    })

  try {
    const untrusted = await startServer('untrusted', 'false')
    await exhaust(untrusted.request, '203.0.113.20')
    const spoofedUntrusted = await login(untrusted.request, '203.0.113.21')
    assert.equal(spoofedUntrusted.status, 429)

    const oneProxy = await startServer('one-proxy', 'true')
    await exhaust(oneProxy.request, '203.0.113.10')
    const spoofedOneProxy = await login(oneProxy.request, '198.51.100.99, 203.0.113.10')
    assert.equal(spoofedOneProxy.status, 429)
    const otherOneProxy = await login(oneProxy.request, '203.0.113.11')
    assert.equal(otherOneProxy.status, 401)

    const twoProxies = await startServer('two-proxies', '2')
    const chainWithSpoof = '198.51.100.50, 203.0.113.30, 10.0.0.2'
    await exhaust(twoProxies.request, chainWithSpoof)
    const rotatedSpoof = await login(twoProxies.request, '198.51.100.51, 203.0.113.30, 10.0.0.2')
    assert.equal(rotatedSpoof.status, 429)
    const otherClient = await login(twoProxies.request, '198.51.100.50, 203.0.113.31, 10.0.0.2')
    assert.equal(otherClient.status, 401)

    await exhaust(twoProxies.request, '198.51.100.60')
    const shortChainSpoof = await login(twoProxies.request, '198.51.100.61')
    assert.equal(shortChainSpoof.status, 429)
  } finally {
    for (const entry of servers) await entry.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('Registration rolls back when the verification email cannot be sent', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rentcheck-api-email-'))
  const config = readConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: path.join(tempDir, 'test.db'),
    UPLOADS_DIR: path.join(tempDir, 'uploads'),
    AUTH_SECRET: 'test-secret',
    EXPOSE_DEV_CODE: 'true',
  })
  const db = openDatabase(config.dbPath)
  const emailSender = async () => {
    throw new Error('Email service is down')
  }
  const server = http.createServer(createApp({ db, config, emailSender }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const request = createClient(baseUrl)

  try {
    const register = await request('/api/auth/register', {
      method: 'POST',
      body: {
        first_name: 'Ada',
        last_name: 'Okafor',
        email: 'retry@example.com',
        password: 'password123',
      },
    })
    assert.equal(register.status, 502)
    assert.equal(register.body.error.code, 'EMAIL_SEND_FAILED')

    const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count
    assert.equal(userCount, 0)
    const codeCount = db.prepare('SELECT COUNT(*) AS count FROM email_verification_codes').get().count
    assert.equal(codeCount, 0)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
