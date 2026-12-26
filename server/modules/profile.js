import path from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  ApiError,
  readRequestBody,
  sendJson,
} from '../lib/http.js'
import { requireAuth, userSessionPayload } from '../lib/session.js'
import { isNonEmptyString } from '../lib/security.js'

const avatarTypes = {
  'image/jpeg': { ext: '.jpg', matches: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  'image/png': {
    ext: '.png',
    matches: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  'image/webp': {
    ext: '.webp',
    matches: (buffer) => buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP',
  },
}

const avatarUrlPrefix = '/api/media/avatars/'

async function readProfile(db, userId) {
  const { rows } = await db.query(`
    SELECT p.first_name, p.last_name, p.phone, p.avatar_url, u.email
    FROM user_profiles p
    JOIN users u ON u.id = p.user_id
    WHERE p.user_id = $1
  `, [userId])
  const row = rows[0]
  if (!row) {
    throw new ApiError(404, 'PROFILE_NOT_FOUND', 'Profile not found.')
  }
  return row
}

export async function getProfile(ctx) {
  const user = requireAuth(ctx)
  sendJson(ctx.res, 200, await readProfile(ctx.db, user.id))
}

export async function updateProfile(ctx) {
  const user = requireAuth(ctx)
  const body = ctx.body
  const fields = {}
  const updates = []
  const params = []
  const addParam = (value) => {
    params.push(value)
    return `$${params.length}`
  }

  if (body.first_name !== undefined) {
    if (!isNonEmptyString(body.first_name, 100)) {
      fields.first_name = 'Enter your first name.'
    } else {
      updates.push(`first_name = ${addParam(body.first_name.trim())}`)
    }
  }
  if (body.last_name !== undefined) {
    if (!isNonEmptyString(body.last_name, 100)) {
      fields.last_name = 'Enter your last name.'
    } else {
      updates.push(`last_name = ${addParam(body.last_name.trim())}`)
    }
  }
  if (body.phone !== undefined) {
    if (body.phone !== null && body.phone !== '' && (typeof body.phone !== 'string' || body.phone.trim().length > 30)) {
      fields.phone = 'Enter a phone number with 30 characters or fewer.'
    } else {
      updates.push(`phone = ${addParam(body.phone === null || body.phone === '' ? null : body.phone.trim())}`)
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'INVALID_INPUT', 'Check the profile details.', fields)
  }

  if (updates.length > 0) {
    updates.push(`updated_at = ${addParam(new Date())}`)
    await ctx.db.query(
      `UPDATE user_profiles SET ${updates.join(', ')} WHERE user_id = ${addParam(user.id)}`,
      params,
    )
  }

  sendJson(ctx.res, 200, await readProfile(ctx.db, user.id))
}

export async function uploadAvatar(ctx) {
  const user = requireAuth(ctx)
  const contentType = (ctx.req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
  const type = avatarTypes[contentType]
  if (!type) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send a JPEG, PNG, or WebP image.')
  }

  const buffer = await readRequestBody(ctx.req, 2 * 1024 * 1024)
  if (buffer.length < 12 || !type.matches(buffer)) {
    throw new ApiError(400, 'INVALID_IMAGE', 'The uploaded file is not a valid image.')
  }

  const filename = `${user.id}-${randomUUID()}${type.ext}`
  const key = `avatars/${filename}`
  const avatarUrl = `${avatarUrlPrefix}${filename}`
  const previous = (await readProfile(ctx.db, user.id)).avatar_url

  await ctx.storage.put(key, buffer, contentType)

  try {
    await ctx.db.query(`
      UPDATE user_profiles SET avatar_url = $1, updated_at = $2 WHERE user_id = $3
    `, [avatarUrl, new Date(), user.id])
  } catch (error) {
    await ctx.storage.delete(key).catch(() => {})
    throw error
  }

  if (previous && previous.startsWith(avatarUrlPrefix)) {
    const previousName = path.posix.basename(previous)
    if (previousName !== filename) {
      await ctx.storage.delete(`avatars/${previousName}`).catch((error) => {
        console.warn('Unable to delete previous avatar:', error.message)
      })
    }
  }

  sendJson(ctx.res, 200, { avatar_url: avatarUrl })
}

export async function updatePreferences(ctx) {
  const user = requireAuth(ctx)
  const body = ctx.body
  const fields = {}
  const updates = []
  const params = []
  const addParam = (value) => {
    params.push(value)
    return `$${params.length}`
  }

  if (body.inspection_interest !== undefined) {
    if (typeof body.inspection_interest !== 'boolean') {
      fields.inspection_interest = 'Use true or false.'
    } else {
      updates.push(`inspection_interest = ${addParam(body.inspection_interest)}`)
    }
  }
  if (body.notifications_enabled !== undefined) {
    if (typeof body.notifications_enabled !== 'boolean') {
      fields.notifications_enabled = 'Use true or false.'
    } else {
      updates.push(`notifications_enabled = ${addParam(body.notifications_enabled)}`)
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new ApiError(400, 'INVALID_INPUT', 'Check the preference values.', fields)
  }

  if (updates.length > 0) {
    updates.push(`updated_at = ${addParam(new Date())}`)
    await ctx.db.query(
      `UPDATE user_preferences SET ${updates.join(', ')} WHERE user_id = ${addParam(user.id)}`,
      params,
    )
  }

  const payload = await userSessionPayload(ctx.db, user.id)
  sendJson(ctx.res, 200, payload ? payload.preferences : { inspection_interest: false, notifications_enabled: false })
}
