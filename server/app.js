import fs from 'node:fs'
import path from 'node:path'
import {
  ApiError,
  createRateLimiter,
  getClientAddress,
  readJsonBody,
  sendError,
  sendJson,
} from './lib/http.js'
import { getAuthenticatedUser } from './lib/session.js'
import * as auth from './modules/auth.js'
import * as catalog from './modules/catalog.js'
import * as inspections from './modules/inspections.js'
import * as profile from './modules/profile.js'
import * as saved from './modules/saved.js'
import * as notifications from './modules/notifications.js'

function compilePattern(pathPattern) {
  const names = []
  const regexText = pathPattern
    .split('/')
    .map((segment) => {
      if (!segment.startsWith(':')) return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      names.push(segment.slice(1))
      return '([^/]+)'
    })
    .join('/')
  return { regex: new RegExp(`^${regexText}$`), names }
}

function route(method, pathPattern, handler, options = {}) {
  return {
    method,
    ...compilePattern(pathPattern),
    handler,
    body: options.body ?? 'none',
  }
}

const routes = [
  route('GET', '/api/health', (ctx) => sendJson(ctx.res, 200, { status: 'ok' })),
  route('POST', '/api/auth/register', auth.register, { body: 'json' }),
  route('POST', '/api/auth/verify', auth.verifyEmail, { body: 'json' }),
  route('POST', '/api/auth/resend-code', auth.resendCode, { body: 'json' }),
  route('POST', '/api/auth/forgot-password', auth.forgotPassword, { body: 'json' }),
  route('POST', '/api/auth/reset-password', auth.resetPassword, { body: 'json' }),
  route('POST', '/api/auth/login', auth.login, { body: 'json' }),
  route('POST', '/api/auth/logout', auth.logout),
  route('GET', '/api/auth/me', auth.me),

  route('GET', '/api/profile', profile.getProfile),
  route('PATCH', '/api/profile', profile.updateProfile, { body: 'json' }),
  route('POST', '/api/profile/avatar', profile.uploadAvatar, { body: 'raw' }),
  route('PATCH', '/api/preferences', profile.updatePreferences, { body: 'json' }),

  route('GET', '/api/properties', (ctx) => {
    sendJson(ctx.res, 200, catalog.listProperties(ctx.db, ctx.url.searchParams))
  }),
  route('GET', '/api/properties/:id', (ctx) => {
    sendJson(ctx.res, 200, catalog.getProperty(ctx.db, ctx.params.id))
  }),
  route('GET', '/api/saved-properties', saved.listSavedProperties),
  route('POST', '/api/saved-properties/:propertyId', saved.saveProperty),
  route('DELETE', '/api/saved-properties/:propertyId', saved.unsaveProperty),

  route('GET', '/api/inspection-areas', inspections.listInspectionAreas),
  route('GET', '/api/inspections/availability', inspections.getAvailability),
  route('GET', '/api/inspections', inspections.listInspections),
  route('POST', '/api/inspections', inspections.createInspection, { body: 'json' }),
  route('POST', '/api/inspections/:id/cancel', inspections.cancelInspection),
  route('GET', '/api/inspections/:id', inspections.getInspection),

  route('GET', '/api/notifications', notifications.listNotifications),
  route('PATCH', '/api/notifications/:id/read', notifications.markNotificationRead, { body: 'none' }),
]

function applyCors(req, res, config) {
  const origin = req.headers.origin
  if (!origin) return

  if (config.frontendOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  }
}

function serveAvatar(ctx) {
  const filename = ctx.params.filename
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(filename)) {
    throw new ApiError(404, 'MEDIA_NOT_FOUND', 'File not found.')
  }

  const filePath = path.join(ctx.config.uploadsDir, 'avatars', filename)
  if (!fs.existsSync(filePath)) {
    throw new ApiError(404, 'MEDIA_NOT_FOUND', 'File not found.')
  }

  const types = {
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
  }
  const data = fs.readFileSync(filePath)
  ctx.res.writeHead(200, {
    'Content-Type': types[path.extname(filename).toLowerCase()],
    'Content-Length': data.length,
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  })
  ctx.res.end(data)
}

const avatarRoute = route('GET', '/api/media/avatars/:filename', serveAvatar)

export function createApp({ db, config, emailSender }) {
  const limiters = {
    register: createRateLimiter({ windowMs: 60 * 60 * 1000, max: 20 }),
    resendCode: createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 }),
    forgotPassword: createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 }),
    resetPassword: createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 }),
    verify: createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 }),
    login: createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10 }),
  }

  return async function handleRequest(req, res) {
    applyCors(req, res, config)

    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    let url
    try {
      url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`)
    } catch {
      sendError(res, new ApiError(400, 'INVALID_URL', 'The request URL is not valid.'))
      return
    }

    const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname
    if (!pathname.startsWith('/api')) {
      sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'Not found.' } })
      return
    }

    const matched = []
    for (const candidate of [avatarRoute, ...routes]) {
      if (candidate.method !== req.method) continue
      const match = candidate.regex.exec(pathname)
      if (match) matched.push({ candidate, match })
    }

    if (matched.length === 0) {
      sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'Not found.' } })
      return
    }

    const { candidate, match } = matched[0]
    const params = {}
    candidate.names.forEach((name, index) => {
      try {
        params[name] = decodeURIComponent(match[index + 1])
      } catch {
        params[name] = match[index + 1]
      }
    })

    const ctx = {
      req,
      res,
      url,
      params,
      db,
      config,
      emailSender,
      limiters,
      clientAddress: getClientAddress(req, config.trustProxy),
      user: null,
      body: {},
    }

    try {
      if (candidate.body === 'json') {
        ctx.body = await readJsonBody(req)
      }
      ctx.user = getAuthenticatedUser(req, db, config)
      await candidate.handler(ctx)
    } catch (error) {
      if (res.headersSent) {
        res.end()
        return
      }
      sendError(res, error)
    }
  }
}
