import { connect, startQueues } from './db'
import { registerWorkers } from './jobs'

const { db, pool, boss } = connect()
await startQueues(boss)
await registerWorkers(db, boss)
console.log('Order worker ready')
const stop = async () => {
  await boss.stop()
  await pool.end()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
