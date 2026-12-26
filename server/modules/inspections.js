import { randomUUID } from 'node:crypto'
import { ApiError, sendJson } from '../lib/http.js'
import {
  isIsoDate,
  isMonth,
  monthDates,
  todayInWat,
  watDateAndTimeToUtc,
} from '../lib/security.js'
import { requireAuth } from '../lib/session.js'
import { withTransaction } from '../db.js'
import { createNotification, hasNotification } from './notifications.js'

const inspectionStatuses = new Set(['upcoming', 'ongoing', 'completed', 'cancelled'])

async function formatInspection(db, row) {
  const areasResult = await db.query(`
    SELECT a.id, a.label
    FROM inspection_selected_areas sa
    JOIN inspection_areas a ON a.id = sa.area_id
    WHERE sa.inspection_id = $1
    ORDER BY a.sort_order, a.id
  `, [row.id])

  return {
    id: row.id,
    propertyId: row.property_id,
    status: row.status,
    type: row.type,
    date: row.date,
    time: row.time,
    startsAt: row.starts_at,
    recordingUrl: row.recording_url,
    recording_url: row.recording_url,
    startedAt: row.started_at,
    cancelledAt: row.cancelled_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    areas: areasResult.rows,
    property: {
      name: row.property_name_snapshot,
      description: row.property_category_snapshot,
      agent: row.agent_display_name,
      image: row.property_image_snapshot,
      imageAlt: `${row.property_category_snapshot} property`,
    },
  }
}

async function getInspectionRow(db, inspectionId) {
  const { rows } = await db.query('SELECT * FROM inspections WHERE id = $1', [inspectionId])
  return rows[0]
}

// Move bookings through their lifecycle: upcoming -> ongoing at starts_at,
// then ongoing -> completed one hour later.
export async function syncInspectionStatuses(db, emailSender, now = new Date()) {
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000)

  const startingResult = await db.query(`
    SELECT id, user_id, property_name_snapshot
    FROM inspections
    WHERE status = 'upcoming'
      AND starts_at <= $1
      AND starts_at > $2
  `, [now, oneHourAgo])

  const finishedResult = await db.query(`
    SELECT id, starts_at
    FROM inspections
    WHERE status IN ('upcoming', 'ongoing')
      AND starts_at <= $1
  `, [oneHourAgo])

  for (const row of finishedResult.rows) {
    const completedAt = new Date(new Date(row.starts_at).getTime() + 60 * 60 * 1000)
    await db.query(`
      UPDATE inspections
      SET status = 'completed', completed_at = $1, updated_at = $2
      WHERE id = $3
    `, [completedAt, now, row.id])
  }

  await db.query(`
    UPDATE inspections
    SET status = 'ongoing',
      started_at = COALESCE(started_at, starts_at),
      updated_at = $1
    WHERE status = 'upcoming'
      AND starts_at <= $1
  `, [now])

  for (const row of startingResult.rows) {
    if (!(await hasNotification(db, row.user_id, row.id, 'inspection_starting_soon'))) {
      await createNotification(db, emailSender, row.user_id, {
        kind: 'inspection_starting_soon',
        title: 'Inspection starting soon',
        body: `Your virtual inspection for ${row.property_name_snapshot} is starting now.`,
        inspectionId: row.id,
      })
    }
  }
}

async function requireOwnedInspection(ctx) {
  const user = requireAuth(ctx)
  const row = await getInspectionRow(ctx.db, ctx.params.id)
  if (!row) {
    throw new ApiError(404, 'INSPECTION_NOT_FOUND', 'This inspection was not found.')
  }
  if (row.user_id !== user.id) {
    throw new ApiError(403, 'FORBIDDEN', 'You cannot access this inspection.')
  }
  return { user, row }
}

export async function listInspectionAreas(ctx) {
  const { rows } = await ctx.db.query(`
    SELECT id, label FROM inspection_areas
    WHERE is_active = TRUE
    ORDER BY sort_order, id
  `)
  sendJson(ctx.res, 200, { items: rows })
}

export async function getAvailability(ctx) {
  const propertyId = ctx.url.searchParams.get('propertyId') ?? ''
  const month = ctx.url.searchParams.get('month') ?? ''

  if (!propertyId) {
    throw new ApiError(400, 'INVALID_INPUT', 'propertyId is required.', {
      propertyId: 'Choose a property.',
    })
  }
  if (!isMonth(month)) {
    throw new ApiError(400, 'INVALID_INPUT', 'month must use YYYY-MM.', {
      month: 'Use the YYYY-MM format.',
    })
  }

  const propertyResult = await ctx.db.query(`
    SELECT id FROM properties WHERE id = $1 AND status = 'active'
  `, [propertyId])
  if (!propertyResult.rows[0]) {
    throw new ApiError(404, 'PROPERTY_NOT_FOUND', 'This property is not available.')
  }

  const slotsResult = await ctx.db.query(`
    SELECT id, label, start_time
    FROM inspection_time_slots
    WHERE is_active = TRUE
    ORDER BY start_time, id
  `)
  const slots = slotsResult.rows
  const activeSlots = slots.map(({ id, label }) => ({ id, label }))
  const now = new Date()
  const today = todayInWat(now)

  const days = monthDates(month).map((date) => {
    if (date < today) return { date, slots: [] }
    return {
      date,
      slots: activeSlots.filter((slot) => {
        const slotRow = slots.find(({ id }) => id === slot.id)
        return watDateAndTimeToUtc(date, slotRow.start_time) > now
      }),
    }
  })

  sendJson(ctx.res, 200, {
    propertyId,
    month,
    activeSlots,
    days,
  })
}

export async function listInspections(ctx) {
  const user = requireAuth(ctx)
  await syncInspectionStatuses(ctx.db, ctx.emailSender)
  const status = ctx.url.searchParams.get('status') ?? ''
  if (status && !inspectionStatuses.has(status)) {
    throw new ApiError(400, 'INVALID_FILTER', 'status is not valid.', {
      status: 'Use upcoming, ongoing, completed, or cancelled.',
    })
  }

  const result = status
    ? await ctx.db.query(`
        SELECT * FROM inspections
        WHERE user_id = $1 AND status = $2
        ORDER BY created_at DESC, id DESC
      `, [user.id, status])
    : await ctx.db.query(`
        SELECT * FROM inspections
        WHERE user_id = $1
        ORDER BY created_at DESC, id DESC
      `, [user.id])

  const items = await Promise.all(result.rows.map((row) => formatInspection(ctx.db, row)))
  sendJson(ctx.res, 200, { items })
}

export async function createInspection(ctx) {
  const user = requireAuth(ctx)
  const body = ctx.body
  const propertyId = typeof body.propertyId === 'string' ? body.propertyId : ''
  const date = typeof body.date === 'string' ? body.date : ''
  const time = typeof body.time === 'string' ? body.time : ''
  const areaIds = body.areaIds

  const fields = {}
  if (!propertyId) fields.propertyId = 'Choose a property.'
  if (!isIsoDate(date)) fields.date = 'Use a valid date in YYYY-MM-DD format.'
  if (!time) fields.time = 'Choose a time.'
  if (!Array.isArray(areaIds) || areaIds.length === 0) {
    fields.areaIds = 'Select at least one inspection area.'
  } else if (areaIds.some((id) => !Number.isInteger(id))) {
    fields.areaIds = 'Area ids must be whole numbers.'
  }
  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'INVALID_INPUT', 'Check the booking details.', fields)
  }

  const propertyResult = await ctx.db.query(`
    SELECT p.*,
      (
        SELECT url FROM property_media m
        WHERE m.property_id = p.id AND m.kind = 'image' AND m.is_primary = TRUE
        ORDER BY m.sort_order, m.created_at LIMIT 1
      ) AS image_url
    FROM properties p
    WHERE p.id = $1 AND p.status = 'active'
  `, [propertyId])
  const property = propertyResult.rows[0]
  if (!property) {
    throw new ApiError(404, 'PROPERTY_NOT_FOUND', 'This property is not available.')
  }

  const today = todayInWat()
  if (date < today) {
    throw new ApiError(400, 'INVALID_BOOKING_DATE', 'Choose today or a later date.', {
      date: 'This date is in the past.',
    })
  }

  const slotResult = await ctx.db.query(`
    SELECT * FROM inspection_time_slots WHERE label = $1 AND is_active = TRUE
  `, [time])
  const slot = slotResult.rows[0]
  if (!slot) {
    throw new ApiError(400, 'INVALID_BOOKING_TIME', 'Choose an active time slot.', {
      time: 'This time slot is not available.',
    })
  }

  const startsAt = watDateAndTimeToUtc(date, slot.start_time)
  if (startsAt.getTime() <= Date.now()) {
    throw new ApiError(400, 'INVALID_BOOKING_TIME', 'Choose a time that is still ahead.', {
      time: 'This time has passed.',
    })
  }

  const uniqueAreaIds = [...new Set(areaIds)]
  const placeholders = uniqueAreaIds.map((_, index) => `$${index + 1}`).join(', ')
  const activeAreasResult = await ctx.db.query(`
    SELECT id FROM inspection_areas
    WHERE is_active = TRUE AND id IN (${placeholders})
  `, uniqueAreaIds)
  if (activeAreasResult.rows.length !== uniqueAreaIds.length) {
    throw new ApiError(400, 'INVALID_INSPECTION_AREA', 'One or more inspection areas are not valid.', {
      areaIds: 'Choose areas from the active list.',
    })
  }

  const now = new Date()
  const inspectionId = randomUUID()
  const agentDisplayName = property.agent_display_name || 'Babalola Samuel'

  await withTransaction(ctx.db, async (client) => {
    await client.query(`
      INSERT INTO inspections (
        id, user_id, property_id, status, date, time, starts_at, time_slot_id,
        agent_id, agent_display_name,
        property_name_snapshot, property_category_snapshot, property_image_snapshot,
        created_at, updated_at
      ) VALUES ($1, $2, $3, 'upcoming', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    `, [
      inspectionId,
      user.id,
      property.id,
      date,
      slot.label,
      startsAt,
      slot.id,
      property.agent_id ?? null,
      agentDisplayName,
      property.location_text,
      property.category,
      property.image_url ?? null,
      now,
      now,
    ])

    for (const areaId of uniqueAreaIds) {
      await client.query(`
        INSERT INTO inspection_selected_areas (inspection_id, area_id) VALUES ($1, $2)
      `, [inspectionId, areaId])
    }
  })

  const created = await getInspectionRow(ctx.db, inspectionId)
  await createNotification(ctx.db, ctx.emailSender, user.id, {
    kind: 'inspection_booked',
    title: 'Inspection booked',
    body: `Your virtual inspection for ${property.location_text} on ${date} at ${slot.label} is confirmed.`,
    inspectionId,
  })
  sendJson(ctx.res, 201, await formatInspection(ctx.db, created))
}

export async function cancelInspection(ctx) {
  await syncInspectionStatuses(ctx.db, ctx.emailSender)
  const { row } = await requireOwnedInspection(ctx)
  if (row.status !== 'upcoming') {
    throw new ApiError(409, 'INSPECTION_NOT_CANCELLABLE', 'Only upcoming inspections can be cancelled.')
  }

  const now = new Date()
  await ctx.db.query(`
    UPDATE inspections
    SET status = 'cancelled', cancelled_at = $1, updated_at = $2
    WHERE id = $3
  `, [now, now, row.id])

  await createNotification(ctx.db, ctx.emailSender, row.user_id, {
    kind: 'inspection_cancelled',
    title: 'Inspection cancelled',
    body: `Your virtual inspection for ${row.property_name_snapshot} on ${row.date} at ${row.time} was cancelled.`,
    inspectionId: row.id,
  })

  sendJson(ctx.res, 200, await formatInspection(ctx.db, await getInspectionRow(ctx.db, row.id)))
}

export async function getInspection(ctx) {
  await syncInspectionStatuses(ctx.db, ctx.emailSender)
  const { row } = await requireOwnedInspection(ctx)
  sendJson(ctx.res, 200, await formatInspection(ctx.db, row))
}
