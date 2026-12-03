import { PgBoss } from 'pg-boss'
import { databaseUrl } from '../db/connection'
import { orderQueues } from './orderJobs'

export function connectQueue(url = databaseUrl) {
  const boss = new PgBoss(url)
  boss.on('error', (error: Error) =>
    console.error('Queue error:', error.message),
  )
  return boss
}

export async function startQueues(boss: PgBoss) {
  await boss.start()
  await boss.createQueue(orderQueues.expiry)
  await boss.createQueue(orderQueues.confirmation)
}
