import { isIP } from 'node:net'

export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

export function sendNoContent(res) {
  res.writeHead(204)
  res.end()
}

export function sendError(res, error) {
  if (error instanceof ApiError) {
    const payload = {
      error: {
        code: error.code,
        message: error.message,
      },
    }
    if (error.fields && Object.keys(error.fields).length > 0) {
      payload.error.fields = error.fields
    }
    sendJson(res, error.status, payload)
    return
  }

  console.error('Unhandled API error:', error)
  sendJson(res, 500, {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Try again.',
    },
  })
}

export async function readRequestBody(req, limitBytes) {
  const chunks = []
  let size = 0

  for await (const chunk of req) {
    size += chunk.length
    if (size > limitBytes) {
      throw new ApiError(413, 'BODY_TOO_LARGE', 'The request body is too large.')
    }
    chunks.push(chunk)
  }

  return Buffer.concat(chunks)
}

export async function readJsonBody(req, limitBytes = 1024 * 1024) {
  const contentType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send JSON with Content-Type: application/json.')
  }

  const buffer = await readRequestBody(req, limitBytes)
  if (buffer.length === 0) {
    return {}
  }

  try {
    const body = JSON.parse(buffer.toString('utf8'))
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new Error('Body is not an object')
    }
    return body
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'The request body is not valid JSON.')
  }
}

export function parseCookies(req) {
  const cookieHeader = req.headers.cookie ?? ''
  const cookies = {}
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    const name = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (!name) continue
    try {
      cookies[name] = decodeURIComponent(value)
    } catch {
      cookies[name] = value
    }
  }
  return cookies
}

export function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? '/'}`]
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`)
  if (options.httpOnly !== false) parts.push('HttpOnly')
  if (options.secure) parts.push('Secure')
  parts.push(`SameSite=${options.sameSite ?? 'Lax'}`)
  return parts.join('; ')
}

export function getClientAddress(req, trustProxy = false) {
  const proxyHops = trustProxy === true ? 1 : Number.isInteger(trustProxy) ? trustProxy : 0
  if (proxyHops > 0) {
    const header = req.headers['x-forwarded-for']
    const value = Array.isArray(header) ? header.join(',') : header
    if (typeof value === 'string') {
      const chain = value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
      if (chain.length >= proxyHops) {
        const client = chain[chain.length - proxyHops]
        if (isIP(client)) return client
      }
    }
  }
  return req.socket?.remoteAddress ?? 'unknown'
}

export function createRateLimiter({ windowMs, max }) {
  const buckets = new Map()

  return {
    check(key) {
      const now = Date.now()
      const recent = (buckets.get(key) ?? []).filter((time) => now - time < windowMs)
      if (recent.length >= max) {
        buckets.set(key, recent)
        return Math.ceil((windowMs - (now - recent[0])) / 1000)
      }
      recent.push(now)
      buckets.set(key, recent)
      return null
    },
  }
}
