import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createApp } from './app.js'
import { readConfig } from './config.js'
import { openDatabase } from './db.js'
import { createEmailSender } from './email.js'

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
}

function serveFrontend(req, res, distDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405)
    res.end()
    return
  }

  const indexPath = path.join(distDir, 'index.html')
  if (!fs.existsSync(indexPath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Frontend build not found. Run npm run build first.')
    return
  }

  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  } catch {
    res.writeHead(400)
    res.end()
    return
  }

  const relativePath = pathname.replace(/^\/+/, '')
  const candidate = path.resolve(distDir, relativePath)
  const withinDist = candidate === distDir || candidate.startsWith(`${distDir}${path.sep}`)
  const filePath = withinDist && relativePath && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
    ? candidate
    : indexPath

  const data = fs.readFileSync(filePath)
  const type = contentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': data.length,
    'X-Content-Type-Options': 'nosniff',
  })
  if (req.method === 'HEAD') res.end()
  else res.end(data)
}

const config = readConfig()
if (config.isProduction && !config.authSecret) {
  console.error('AUTH_SECRET must be set in production.')
  process.exit(1)
}

const db = openDatabase(config.dbPath)
fs.mkdirSync(config.uploadsDir, { recursive: true })
const emailSender = createEmailSender(config)
const handleApi = createApp({ db, config, emailSender })

const server = http.createServer((req, res) => {
  const pathname = (req.url ?? '').split('?')[0]
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    handleApi(req, res)
    return
  }
  serveFrontend(req, res, config.distDir)
})

server.listen(config.port, config.host, () => {
  console.log(`RentCheck API listening on http://${config.host}:${config.port}`)
  if (!config.resendApiKey) {
    console.log('Email: development mode. Verification codes are printed in this terminal.')
  }
})

function shutdown() {
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
