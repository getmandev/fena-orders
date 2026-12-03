import { and, eq, sql } from 'drizzle-orm'
import type { PgBoss } from 'pg-boss'
import type { Db } from './db'
import { confirmationDeliveries, orders } from './schema'

export async function registerWorkers(db: Db, boss: PgBoss) {
  await boss.work<{ orderId: string }>('expire-order', async ([job]) => {
    await db
      .update(orders)
      .set({ status: 'expired', paymentStatus: 'expired' })
      .where(
        and(
          eq(orders.id, job.data.orderId),
          eq(orders.paymentStatus, 'pending'),
          sql`${orders.expiresAt} <= clock_timestamp()`,
        ),
      )
  })
  await boss.work<{ orderId: string }>(
    'send-confirmation',
    { includeMetadata: true },
    async ([job]) => {
      const [order] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, job.data.orderId))
      if (!order?.paidAt)
        throw new Error('Confirmation requires a successful payment.')
      if (job.retryCount === 0) {
        console.log(
          `Simulated transient delivery failure for order ${order.id}`,
        )
        throw new Error('Simulated transient email failure.')
      }
      const money = (minor: number) =>
        new Intl.NumberFormat('en', {
          style: 'currency',
          currency: order.currency,
        }).format(minor / 100)
      const body = [
        `Order ${order.id}`,
        ...order.items.map(
          (item) =>
            `${item.quantity} × ${item.name}: ${money(item.totalMinor)}`,
        ),
        `Discount: ${money(order.discountMinor)}`,
        `VAT: ${money(order.vatMinor)}`,
        `Total: ${money(order.totalMinor)}`,
      ].join('\n')
      const [delivery] = await db
        .insert(confirmationDeliveries)
        .values({ orderId: order.id, recipient: order.email, body })
        .onConflictDoNothing()
        .returning()
      if (delivery)
        console.log(`Simulated confirmation delivered for order ${order.id}`)
    },
  )
}
