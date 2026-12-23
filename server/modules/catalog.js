import { ApiError } from '../lib/http.js'

const modeColumns = {
  rent: 'rent_kobo',
  buy: 'buy_kobo',
  shortlet: 'shortlet_kobo',
}

const baseCardSelect = `
  SELECT
    p.id, p.category, p.location_text, p.state, p.lga,
    p.rent_kobo, p.buy_kobo, p.shortlet_kobo,
    p.bedrooms, p.bathrooms, p.area_text,
    p.furnished, p.has_virtual_tour,
    p.cost_breakdown_json, p.about_sections_json,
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
  FROM properties p
`

function koboToNaira(value) {
  return value === null || value === undefined ? null : Math.round(value / 100)
}

export function toPropertyCard(row) {
  return {
    id: row.id,
    category: row.category,
    location: row.location_text,
    state: row.state,
    lga: row.lga,
    rent: koboToNaira(row.rent_kobo),
    buy: koboToNaira(row.buy_kobo),
    shortlet: koboToNaira(row.shortlet_kobo),
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    area: row.area_text,
    furnished: Boolean(row.furnished),
    virtualTour: Boolean(row.has_virtual_tour),
    image: row.image_url ?? null,
    videoUrl: row.video_url ?? null,
  }
}

function readNonNegativeInteger(value, fieldName) {
  if (value === null || value === '') return null
  if (!/^\d+$/.test(value)) {
    throw new ApiError(400, 'INVALID_FILTER', `${fieldName} must be a whole number.`, {
      [fieldName]: 'Use a whole number.',
    })
  }
  return Number(value)
}

function readBooleanFilter(value, fieldName) {
  if (value === null || value === '') return null
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false
  throw new ApiError(400, 'INVALID_FILTER', `${fieldName} must be true or false.`, {
    [fieldName]: 'Use true or false.',
  })
}

export function listProperties(db, searchParams) {
  const mode = (searchParams.get('mode') ?? '').toLowerCase()
  if (mode && !modeColumns[mode]) {
    throw new ApiError(400, 'INVALID_FILTER', 'mode must be rent, buy, or shortlet.', {
      mode: 'Use rent, buy, or shortlet.',
    })
  }

  const category = (searchParams.get('category') ?? '').trim()
  const state = (searchParams.get('state') ?? '').trim()
  const lga = (searchParams.get('lga') ?? '').trim()
  const priceMin = readNonNegativeInteger(searchParams.get('priceMin'), 'priceMin')
  const priceMax = readNonNegativeInteger(searchParams.get('priceMax'), 'priceMax')
  const furnished = readBooleanFilter(searchParams.get('furnished'), 'furnished')
  const virtualTour = readBooleanFilter(searchParams.get('virtualTour'), 'virtualTour')

  if (!mode && (priceMin !== null || priceMax !== null)) {
    throw new ApiError(400, 'INVALID_FILTER', 'Choose a mode before you filter by price.', {
      mode: 'Choose rent, buy, or shortlet.',
    })
  }
  if (priceMin !== null && priceMax !== null && priceMin > priceMax) {
    throw new ApiError(400, 'INVALID_FILTER', 'priceMin cannot be more than priceMax.', {
      priceMin: 'Use a value no more than priceMax.',
    })
  }

  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const requestedPageSize = Number.parseInt(searchParams.get('pageSize') ?? '20', 10) || 20
  const pageSize = Math.min(100, Math.max(1, requestedPageSize))

  const conditions = ["p.status = 'active'"]
  const params = []

  if (mode) {
    conditions.push(`p.${modeColumns[mode]} IS NOT NULL`)
    if (priceMin !== null) {
      conditions.push(`p.${modeColumns[mode]} >= ?`)
      params.push(priceMin * 100)
    }
    if (priceMax !== null) {
      conditions.push(`p.${modeColumns[mode]} <= ?`)
      params.push(priceMax * 100)
    }
  }
  if (category) {
    conditions.push('p.category = ?')
    params.push(category)
  }
  if (state) {
    conditions.push('p.state = ?')
    params.push(state)
  }
  if (lga) {
    conditions.push('p.lga = ?')
    params.push(lga)
  }
  if (furnished !== null) {
    conditions.push('p.furnished = ?')
    params.push(furnished ? 1 : 0)
  }
  if (virtualTour !== null) {
    conditions.push('p.has_virtual_tour = ?')
    params.push(virtualTour ? 1 : 0)
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`
  const total = db.prepare(`SELECT COUNT(*) AS count FROM properties p ${whereSql}`).get(...params).count
  const rows = db.prepare(`
    ${baseCardSelect}
    ${whereSql}
    ORDER BY p.created_at, p.id
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, (page - 1) * pageSize)

  return {
    items: rows.map(toPropertyCard),
    page,
    pageSize,
    total,
  }
}

export function findActiveProperty(db, propertyId) {
  return db.prepare(`
    ${baseCardSelect}
    WHERE p.id = ? AND p.status = 'active'
  `).get(propertyId)
}

export function getProperty(db, propertyId) {
  const row = findActiveProperty(db, propertyId)
  if (!row) {
    throw new ApiError(404, 'PROPERTY_NOT_FOUND', 'This property is not available.')
  }

  const mediaRows = db.prepare(`
    SELECT id, kind, url, alt_text, sort_order, is_primary
    FROM property_media
    WHERE property_id = ?
    ORDER BY sort_order, created_at, id
  `).all(propertyId)

  let costBreakdown = null
  let aboutSections = null
  try {
    if (row.cost_breakdown_json) costBreakdown = JSON.parse(row.cost_breakdown_json)
  } catch {
    costBreakdown = null
  }
  try {
    if (row.about_sections_json) aboutSections = JSON.parse(row.about_sections_json)
  } catch {
    aboutSections = null
  }

  return {
    ...toPropertyCard(row),
    media: mediaRows.map((media) => ({
      id: media.id,
      kind: media.kind,
      url: media.url,
      alt_text: media.alt_text,
      sort_order: media.sort_order,
      is_primary: Boolean(media.is_primary),
    })),
    cost_breakdown: costBreakdown,
    about_sections: aboutSections,
  }
}
