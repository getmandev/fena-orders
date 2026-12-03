import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { fromDrizzle, type PgBoss } from 'pg-boss'
import { databaseTime, type Db } from './db'
import { coupons, customers, orders, products } from './schema'
import { calculateOrder, normalizeItems, OrderError } from './pricing'

export function present({
  email: _email,
  customerId: _customerId,
  ...order
}: typeof orders.$inferSelect) {
  return {
    ...order,
    refund: order.refundedAt
      ? {
          amountMinor: order.totalMinor,
          currency: order.currency,
          refundedAt: order.refundedAt,
        }
      : null,
  }
}

type Checkout = {
  email: string
  couponCode?: string
  items: { productId: string; quantity: number }[]
}

export function orderService(db: Db, boss: PgBoss) {
  return {
    async list() {
      return (
        await db
          .select()
          .from(orders)
          .orderBy(desc(orders.createdAt), desc(orders.id))
      ).map(present)
    },
    async details(id: string) {
      const [order] = await db.select().from(orders).where(eq(orders.id, id))
      if (!order) throw new OrderError('Order not found.', 404)
      return present(order)
    },
    async create(input: Checkout) {
      return db.transaction(async (tx) => {
        const email = input.email.trim().toLowerCase()
        const [customer] = await tx
          .select()
          .from(customers)
          .where(eq(customers.email, email))
        if (!customer)
          throw new OrderError('No customer exists for this email.', 404)
        const quantities = normalizeItems(input.items)
        const catalog = await tx
          .select()
          .from(products)
          .where(inArray(products.id, [...quantities.keys()]))
        const couponCode = input.couponCode?.trim().toUpperCase() || null
        const [coupon] = couponCode
          ? await tx
              .select()
              .from(coupons)
              .where(
                and(
                  eq(coupons.customerId, customer.id),
                  eq(coupons.code, couponCode),
                ),
              )
          : []
        if (couponCode && (!coupon || coupon.expired))
          throw new OrderError('Invalid or expired coupon.')
        const pricing = calculateOrder(quantities, catalog, customer, coupon)
        const createdAt = await databaseTime(tx)
        const expiresAt = new Date(createdAt.getTime() + 10 * 60_000)
        const [order] = await tx
          .insert(orders)
          .values({
            customerId: customer.id,
            email,
            deliveryCountry: customer.deliveryCountry,
            currency: customer.orderCurrency,
            couponCode,
            createdAt,
            expiresAt,
            ...pricing,
          })
          .returning()
        const job = await boss.send(
          'expire-order',
          { orderId: order.id },
          { startAfter: expiresAt, db: fromDrizzle(tx, sql) },
        )
        if (!job) throw new Error('Could not schedule order expiration.')
        return present(order)
      })
    },
    async pay(id: string, outcome: 'success' | 'failure') {
      const result = await db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, id))
          .for('update')
        if (!order) throw new OrderError('Order not found.', 404)
        if (order.paymentStatus !== 'pending')
          throw new OrderError('Order can no longer be paid.', 409)
        const expire = async () => {
          await tx
            .update(orders)
            .set({ status: 'expired', paymentStatus: 'expired' })
            .where(eq(orders.id, id))
          return null
        }
        if ((await databaseTime(tx)) >= order.expiresAt) return expire()
        if (outcome === 'failure') return { outcome, order: present(order) }
        const stock = await tx
          .select()
          .from(products)
          .where(
            inArray(
              products.id,
              order.items.map((item) => item.productId),
            ),
          )
          .orderBy(asc(products.id))
          .for('update')
        const paidAt = await databaseTime(tx)
        if (paidAt >= order.expiresAt) return expire()
        for (const item of order.items) {
          const product = stock.find((row) => row.id === item.productId)
          if (
            !product ||
            (product.inStock < item.quantity &&
              !product.allowSellingWhenOutOfStock)
          ) {
            throw new OrderError(`Insufficient stock for ${item.name}.`, 409)
          }
        }
        for (const item of order.items) {
          await tx
            .update(products)
            .set({ inStock: sql`${products.inStock} - ${item.quantity}` })
            .where(eq(products.id, item.productId))
        }
        const [paid] = await tx
          .update(orders)
          .set({ status: 'paid', paymentStatus: 'paid', paidAt })
          .where(eq(orders.id, id))
          .returning()
        const job = await boss.send(
          'send-confirmation',
          { orderId: id },
          {
            db: fromDrizzle(tx, sql),
            retryLimit: 3,
            retryDelay: 2,
            retryBackoff: true,
          },
        )
        if (!job) throw new Error('Could not schedule confirmation.')
        return { outcome, order: present(paid) }
      })
      if (!result) throw new OrderError('The payment window expired.', 409)
      return result
    },
    async refund(id: string) {
      return db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, id))
          .for('update')
        if (!order) throw new OrderError('Order not found.', 404)
        if (order.paymentStatus === 'refunded') return present(order)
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
        return present(refunded)
      })
    },
  }
}
