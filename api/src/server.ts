import { appFor } from './http/app'
import { connect } from './db/connection'
import { connectQueue, startQueues } from './queue/runtime'

const { db, pool } = connect()
const boss = connectQueue()
await startQueues(boss)

const port = Number(process.env.PORT ?? 3000)
const server = appFor(db, boss).listen(port, '127.0.0.1', () =>
  console.log(`API listening on http://127.0.0.1:${port}`),
)

const stop = () => {
  server.close(async () => {
    await boss.stop()
    await pool.end()
  })
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
