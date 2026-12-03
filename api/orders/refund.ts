import { eq } from 'drizzle-orm'
import { databaseTime, type Db } from '../db'
import { orders } from '../schema'
import { OrderError } from './error'
import { presentOrder } from './presenter'
import { lockOrder } from './store'

export async function refundOrder(db: Db, id: string) {
  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, id)
    if (order.paymentStatus === 'refunded') return presentOrder(order)
    if (order.paymentStatus !== 'paid')
      throw new OrderError('Only paid orders can be refunded.', 409)
    const [refunded] = await tx
      .update(orders)
      .set({
        status: 'refunded',
        paymentStatus: 'refunded',
        refundedAt: await databaseTime(tx),
      })
      .where(eq(orders.id, id))
      .returning()
    return presentOrder(refunded)
  })
}
