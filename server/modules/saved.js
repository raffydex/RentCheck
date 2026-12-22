import { ApiError, sendJson, sendNoContent } from '../lib/http.js'
import { requireAuth } from '../lib/session.js'
import { findActiveProperty, toPropertyCard } from './catalog.js'

const savedSelect = `
  SELECT
    p.id, p.category, p.location_text, p.state, p.lga,
    p.rent_kobo, p.buy_kobo, p.shortlet_kobo,
    p.bedrooms, p.bathrooms, p.area_text,
    p.furnished, p.has_virtual_tour,
    (
      SELECT url FROM property_media m
      WHERE m.property_id = p.id AND m.kind = 'image' AND m.is_primary = 1
      ORDER BY m.sort_order, m.created_at LIMIT 1
    ) AS image_url,
    (
      SELECT url FROM property_media m
      WHERE m.property_id = p.id AND m.kind = 'video'
      ORDER BY m.sort_order, m.created_at LIMIT 1
    ) AS video_url
  FROM saved_properties sp
  JOIN properties p ON p.id = sp.property_id
`

export function listSavedProperties(ctx) {
  const user = requireAuth(ctx)
  const rows = ctx.db.prepare(`
    ${savedSelect}
    WHERE sp.user_id = ? AND p.status = 'active'
    ORDER BY sp.created_at DESC, sp.property_id
  `).all(user.id)
  sendJson(ctx.res, 200, { items: rows.map(toPropertyCard) })
}

export async function saveProperty(ctx) {
  const user = requireAuth(ctx)
  const property = findActiveProperty(ctx.db, ctx.params.propertyId)
  if (!property) {
    throw new ApiError(404, 'PROPERTY_NOT_FOUND', 'This property is not available.')
  }

  const result = ctx.db.prepare(`
    INSERT OR IGNORE INTO saved_properties (user_id, property_id, created_at)
    VALUES (?, ?, ?)
  `).run(user.id, property.id, new Date().toISOString())

  if (result.changes > 0) {
    sendJson(ctx.res, 201, { propertyId: property.id, saved: true })
  } else {
    sendNoContent(ctx.res)
  }
}

export async function unsaveProperty(ctx) {
  const user = requireAuth(ctx)
  const property = findActiveProperty(ctx.db, ctx.params.propertyId)
  if (!property) {
    throw new ApiError(404, 'PROPERTY_NOT_FOUND', 'This property is not available.')
  }

  ctx.db.prepare(`
    DELETE FROM saved_properties WHERE user_id = ? AND property_id = ?
  `).run(user.id, property.id)
  sendNoContent(ctx.res)
}
