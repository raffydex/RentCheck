import assert from 'node:assert/strict'
import test from 'node:test'
import { createTestContext, createTestDatabase, startTestServer } from './test-helpers.js'

function futureDate(days = 2) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

async function setup(configOverrides = {}) {
  const db = await createTestDatabase()
  const { config, storage } = createTestContext(configOverrides)
  return { config, db, storage }
}

async function registerAndVerify(request, email, sentEmails) {
  const register = await request('/api/auth/register', {
    method: 'POST',
    body: { first_name: 'Ada', last_name: 'Okafor', email, password: 'password123' },
  })
  assert.equal(register.status, 201)
  const code = sentEmails.filter((item) => item.to === email).at(-1).code
  const verify = await request('/api/auth/verify', {
    method: 'POST',
    body: { email, code },
  })
  assert.equal(verify.status, 200)
}

test('booking creates an inspection_booked notification', async () => {
  const { config, db, storage } = await setup()
  const sentEmails = []
  const emailSender = async (message) => { sentEmails.push(message) }
  const { request, close } = await startTestServer({ db, config, storage, emailSender })
  try {
    const email = 'booker@example.com'
    await registerAndVerify(request, email, sentEmails)

    const properties = await request('/api/properties?pageSize=1')
    const propertyId = properties.body.items[0].id
    const bookingDate = futureDate(2)
    const month = bookingDate.slice(0, 7)
    const availability = await request(`/api/inspections/availability?propertyId=${propertyId}&month=${month}`)
    const day = availability.body.days.find((item) => item.date === bookingDate)
    const booking = await request('/api/inspections', {
      method: 'POST',
      body: { propertyId, date: bookingDate, time: day.slots[0].label, areaIds: [1] },
    })
    assert.equal(booking.status, 201)

    const notifications = await request('/api/notifications')
    assert.equal(notifications.status, 200)
    const created = notifications.body.items.find(
      (item) => item.kind === 'inspection_booked' && item.inspectionId === booking.body.id,
    )
    assert.ok(created)
    assert.equal(created.title, 'Inspection booked')
  } finally {
    await close()
    await db.end()
  }
})

test('mark-read sets readAt and returns 204', async () => {
  const { config, db, storage } = await setup()
  const sentEmails = []
  const emailSender = async (message) => { sentEmails.push(message) }
  const { request, close } = await startTestServer({ db, config, storage, emailSender })
  try {
    const email = 'reader@example.com'
    await registerAndVerify(request, email, sentEmails)

    const properties = await request('/api/properties?pageSize=1')
    const propertyId = properties.body.items[0].id
    const bookingDate = futureDate(2)
    const month = bookingDate.slice(0, 7)
    const availability = await request(`/api/inspections/availability?propertyId=${propertyId}&month=${month}`)
    const day = availability.body.days.find((item) => item.date === bookingDate)
    const booking = await request('/api/inspections', {
      method: 'POST',
      body: { propertyId, date: bookingDate, time: day.slots[0].label, areaIds: [1] },
    })
    assert.equal(booking.status, 201)

    const notifications = await request('/api/notifications')
    const created = notifications.body.items.find(
      (item) => item.kind === 'inspection_booked' && item.inspectionId === booking.body.id,
    )
    assert.ok(created)
    assert.equal(created.readAt, null)

    const markRead = await request(`/api/notifications/${created.id}/read`, { method: 'PATCH' })
    assert.equal(markRead.status, 204)

    const after = await request('/api/notifications')
    const updated = after.body.items.find((item) => item.id === created.id)
    assert.ok(updated.readAt)

    const notFound = await request('/api/notifications/00000000-0000-0000-0000-000000000000/read', { method: 'PATCH' })
    assert.equal(notFound.status, 404)
  } finally {
    await close()
    await db.end()
  }
})

test('email fallback keeps the notification when email sending fails', async () => {
  const { config, db, storage } = await setup()
  const sentEmails = []
  let failEmail = false
  const emailSender = async (message) => {
    if (failEmail) throw new Error('Email service is down')
    sentEmails.push(message)
  }
  const { request, close } = await startTestServer({ db, config, storage, emailSender })
  try {
    const email = 'fallback@example.com'
    await registerAndVerify(request, email, sentEmails)

    await request('/api/preferences', {
      method: 'PATCH',
      body: { notifications_enabled: true },
    })

    const properties = await request('/api/properties?pageSize=1')
    const propertyId = properties.body.items[0].id
    const bookingDate = futureDate(2)
    const month = bookingDate.slice(0, 7)
    const availability = await request(`/api/inspections/availability?propertyId=${propertyId}&month=${month}`)
    const day = availability.body.days.find((item) => item.date === bookingDate)

    failEmail = true
    const booking = await request('/api/inspections', {
      method: 'POST',
      body: { propertyId, date: bookingDate, time: day.slots[0].label, areaIds: [1] },
    })
    assert.equal(booking.status, 201)

    const notifications = await request('/api/notifications')
    const created = notifications.body.items.find(
      (item) => item.kind === 'inspection_booked' && item.inspectionId === booking.body.id,
    )
    assert.ok(created)
  } finally {
    await close()
    await db.end()
  }
})

test('cancelling an inspection creates an inspection_cancelled notification', async () => {
  const { config, db, storage } = await setup()
  const sentEmails = []
  const emailSender = async (message) => { sentEmails.push(message) }
  const { request, close } = await startTestServer({ db, config, storage, emailSender })
  try {
    const email = 'cancel@example.com'
    await registerAndVerify(request, email, sentEmails)

    const properties = await request('/api/properties?pageSize=1')
    const propertyId = properties.body.items[0].id
    const bookingDate = futureDate(2)
    const month = bookingDate.slice(0, 7)
    const availability = await request(`/api/inspections/availability?propertyId=${propertyId}&month=${month}`)
    const day = availability.body.days.find((item) => item.date === bookingDate)
    const booking = await request('/api/inspections', {
      method: 'POST',
      body: { propertyId, date: bookingDate, time: day.slots[0].label, areaIds: [1] },
    })
    assert.equal(booking.status, 201)

    const cancel = await request(`/api/inspections/${booking.body.id}/cancel`, { method: 'POST' })
    assert.equal(cancel.status, 200)

    const notifications = await request('/api/notifications')
    const cancelled = notifications.body.items.find(
      (item) => item.kind === 'inspection_cancelled' && item.inspectionId === booking.body.id,
    )
    assert.ok(cancelled)
  } finally {
    await close()
    await db.end()
  }
})

test('notifications are scoped to the signed-in user', async () => {
  const { config, db, storage } = await setup()
  const sentEmails = []
  const emailSender = async (message) => { sentEmails.push(message) }
  const { request, close } = await startTestServer({ db, config, storage, emailSender })
  try {
    const email = 'owner@example.com'
    await registerAndVerify(request, email, sentEmails)

    const properties = await request('/api/properties?pageSize=1')
    const propertyId = properties.body.items[0].id
    const bookingDate = futureDate(2)
    const month = bookingDate.slice(0, 7)
    const availability = await request(`/api/inspections/availability?propertyId=${propertyId}&month=${month}`)
    const day = availability.body.days.find((item) => item.date === bookingDate)
    await request('/api/inspections', {
      method: 'POST',
      body: { propertyId, date: bookingDate, time: day.slots[0].label, areaIds: [1] },
    })

    await request('/api/auth/logout', { method: 'POST' })

    const secondEmail = 'other@example.com'
    const secondRegister = await request('/api/auth/register', {
      method: 'POST',
      body: { first_name: 'Bola', last_name: 'Adeyemi', email: secondEmail, password: 'password456' },
    })
    assert.equal(secondRegister.status, 201)
    const secondCode = sentEmails.filter((item) => item.to === secondEmail).at(-1).code
    await request('/api/auth/verify', {
      method: 'POST',
      body: { email: secondEmail, code: secondCode },
    })

    const notifications = await request('/api/notifications')
    assert.equal(notifications.status, 200)
    assert.equal(notifications.body.items.length, 0)
  } finally {
    await close()
    await db.end()
  }
})
