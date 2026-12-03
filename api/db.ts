import 'dotenv/config'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { PgBoss } from 'pg-boss'
import { orderQueues } from './orderQueue'

export const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://fena:fena@127.0.0.1:55432/fena_orders'

export function connect(url = databaseUrl) {
  const pool = new pg.Pool({ connectionString: url })
  const db = drizzle(pool)
  const boss = new PgBoss(url)
  boss.on('error', (error: Error) =>
    console.error('Queue error:', error.message),
  )
  return { db, pool, boss }
}

export type Db = ReturnType<typeof connect>['db']
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export async function startQueues(boss: PgBoss) {
  await boss.start()
  await boss.createQueue(orderQueues.expiry)
  await boss.createQueue(orderQueues.confirmation)
}

export async function databaseTime(tx: Tx) {
  const { rows } = await tx.execute<{ now: string }>(
    'select clock_timestamp() as now',
  )
  return new Date(rows[0].now)
}
