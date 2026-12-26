import fs from 'node:fs'
import { createApp } from './app.js'
import { readConfig } from './config.js'
import { openDatabase } from './db.js'
import { createEmailSender } from './email.js'
import { createHttpServer } from './http-server.js'
import { createStorage } from './lib/storage.js'
import { providerStatus } from './lib/oauth.js'

const config = readConfig()
if (config.isProduction && !config.authSecret) {
  console.error('AUTH_SECRET must be set in production.')
  process.exit(1)
}

const db = await openDatabase({ databaseUrl: config.databaseUrl, dbPath: config.dbPath })
if (config.storageDriver === 'local') {
  fs.mkdirSync(config.uploadsDir, { recursive: true })
}
const storage = createStorage(config)
const emailSender = createEmailSender(config)
const handleApi = createApp({ db, config, emailSender, storage })
const server = createHttpServer({ handleApi, distDir: config.distDir })

server.listen(config.port, config.host, () => {
  console.log(`RentCheck API listening on http://${config.host}:${config.port}`)
  console.log(`Database: ${db.driver === 'sqlite' ? 'SQLite' : 'PostgreSQL'}`)
  console.log(`Avatar storage: ${config.storageDriver}`)
  console.log(
    `OAuth providers: Google ${providerStatus(config, 'google')}, Apple ${providerStatus(config, 'apple')}`,
  )
  if (!config.resendApiKey) {
    console.log('Email: development mode. Verification codes are printed in this terminal.')
  }
})

let shuttingDown = false
function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  server.close(async () => {
    try {
      await db.end()
    } finally {
      process.exit(0)
    }
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
