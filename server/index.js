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
if (!config.databaseUrl) {
  console.error('DATABASE_URL must be set.')
  process.exit(1)
}
if (config.isProduction && config.storageDriver !== 'r2') {
  console.error('R2 storage must be configured in production.')
  process.exit(1)
}

const db = await openDatabase(config.databaseUrl)
const storage = createStorage(config)
const emailSender = createEmailSender(config)
const handleApi = createApp({ db, config, emailSender, storage })
const server = createHttpServer({ handleApi, distDir: config.distDir })

server.listen(config.port, config.host, () => {
  console.log(`RentCheck API listening on http://${config.host}:${config.port}`)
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
