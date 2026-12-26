import http from 'node:http'
import { PGlite } from '@electric-sql/pglite'
import { createApp } from './app.js'
import { readConfig } from './config.js'
import { initializeDatabase, openSqliteDatabase } from './db.js'
import { createMemoryStorage } from './lib/storage.js'

export async function createTestDatabase({ seed = true, driver = process.env.TEST_DATABASE_DRIVER ?? 'postgres' } = {}) {
  if (driver === 'sqlite') {
    return openSqliteDatabase(':memory:', { seed })
  }
  if (driver !== 'postgres') {
    throw new Error(`Unsupported test database driver: ${driver}`)
  }

  const pg = new PGlite()
  const client = {
    async query(text, params = []) {
      const result = await pg.query(text, params)
      return {
        rows: result.rows,
        fields: result.fields,
        rowCount: result.rowCount ?? result.affectedRows ?? 0,
      }
    },
    release() {},
  }

  const db = {
    driver: 'postgres',
    query: (text, params) => client.query(text, params),
    connect: async () => client,
    end: async () => pg.close(),
  }

  if (seed) await initializeDatabase(db)
  return db
}

export function createTestConfig(overrides = {}) {
  return readConfig({
    NODE_ENV: 'test',
    AUTH_SECRET: 'test-secret',
    EXPOSE_DEV_CODE: 'true',
    ...overrides,
  })
}

export function createTestContext(overrides = {}) {
  return {
    config: createTestConfig(overrides),
    storage: createMemoryStorage(),
  }
}

export function createClient(baseUrl) {
  const cookieJar = new Map()

  async function request(pathname, options = {}) {
    const headers = { ...(options.headers ?? {}) }
    if (options.body !== undefined && !options.rawBody) {
      headers['Content-Type'] = 'application/json'
    }
    const cookieHeader = [...cookieJar.entries()].map(([name, value]) => `${name}=${value}`).join('; ')
    if (cookieHeader && !headers.Cookie) headers.Cookie = cookieHeader

    const response = await fetch(`${baseUrl}${pathname}`, {
      method: options.method ?? 'GET',
      headers,
      redirect: options.redirect,
      body: options.rawBody ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    })

    const setCookies = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')] : [])
    for (const setCookie of setCookies) {
      const pair = setCookie.split(';')[0]
      const index = pair.indexOf('=')
      if (index === -1) continue
      const name = pair.slice(0, index).trim()
      const value = pair.slice(index + 1).trim()
      const maxAge = /max-age=(\d+)/i.exec(setCookie)
      if ((maxAge && Number(maxAge[1]) === 0) || value === '') cookieJar.delete(name)
      else cookieJar.set(name, value)
    }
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

  request.cookies = cookieJar
  return request
}

export async function startTestServer({ db, config, storage, emailSender = async () => {}, oauth }) {
  const server = http.createServer(createApp({ db, config, emailSender, storage, oauth }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  return {
    baseUrl,
    request: createClient(baseUrl),
    close: async () => {
      await new Promise((resolve) => server.close(resolve))
    },
  }
}
