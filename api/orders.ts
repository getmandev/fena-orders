import type { Db } from './db'
import type { OrderQueue } from './orderQueue'
import { createOrder, type Checkout } from './orders/checkout'
import { payOrder, type PaymentOutcome } from './orders/payment'
import { presentOrder } from './orders/presenter'
import { refundOrder } from './orders/refund'
import { findOrder, listOrders } from './orders/store'

export function orderService(db: Db, queue: OrderQueue) {
  return {
    list: async () => (await listOrders(db)).map(presentOrder),
    details: async (id: string) => presentOrder(await findOrder(db, id)),
    create: (input: Checkout) => createOrder(db, queue, input),
    pay: (id: string, outcome: PaymentOutcome) =>
      payOrder(db, queue, id, outcome),
    refund: (id: string) => refundOrder(db, id),
  }
}
