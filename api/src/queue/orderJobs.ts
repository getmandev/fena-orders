import { sql } from 'drizzle-orm'
import { fromDrizzle, type PgBoss } from 'pg-boss'
import type { Tx } from '../db/connection'

export const orderQueues = {
  expiry: 'expire-order',
  confirmation: 'send-confirmation',
} as const

export function createOrderQueue(boss: PgBoss) {
  return {
    async scheduleExpiry(tx: Tx, orderId: string, expiresAt: Date) {
      const job = await boss.send(
        orderQueues.expiry,
        { orderId },
        {
          db: fromDrizzle(tx, sql),
          startAfter: expiresAt,
        },
      )
      if (!job) throw new Error('Could not schedule order expiration.')
    },
    async scheduleConfirmation(tx: Tx, orderId: string) {
      const job = await boss.send(
        orderQueues.confirmation,
        { orderId },
        {
          db: fromDrizzle(tx, sql),
          retryLimit: 3,
          retryDelay: 2,
          retryBackoff: true,
        },
      )
      if (!job) throw new Error('Could not schedule confirmation.')
    },
  }
}

export type OrderQueue = ReturnType<typeof createOrderQueue>
