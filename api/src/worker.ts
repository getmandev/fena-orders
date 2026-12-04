import { connect } from './db/connection'
import { connectQueue, startQueues } from './queue/runtime'
import { registerWorkers } from './queue/workers'

const { db, pool } = connect()
const boss = connectQueue()
await startQueues(boss)
await registerWorkers(db, boss)
console.log('Order worker ready')

const stop = async () => {
  await boss.stop()
  await pool.end()
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
