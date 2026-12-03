import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import type { Db, Tx } from '../../db/connection'
import { orders, products, type Item } from '../../db/schema'
import { OrderError } from '../domain/error'

export function listOrders(db: Db) {
  return db
    .select()
    .from(orders)
    .orderBy(desc(orders.createdAt), desc(orders.id))
}

export async function findOrder(db: Db, id: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, id))
  if (!order) throw new OrderError('Order not found.', 404)
  return order
}

export async function lockOrder(tx: Tx, id: string) {
  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.id, id))
    .for('update')
  if (!order) throw new OrderError('Order not found.', 404)
  return order
}

export async function expirePendingOrder(db: Db | Tx, id: string) {
  await db
    .update(orders)
    .set({ status: 'expired', paymentStatus: 'expired' })
    .where(
      and(
        eq(orders.id, id),
        eq(orders.paymentStatus, 'pending'),
        sql`${orders.expiresAt} <= clock_timestamp()`,
      ),
    )
}

export function lockProducts(tx: Tx, ids: string[]) {
  return tx
    .select()
    .from(products)
    .where(inArray(products.id, ids))
    .orderBy(asc(products.id))
    .for('update')
}

export async function deductStock(tx: Tx, items: Item[]) {
  for (const item of items) {
    await tx
      .update(products)
      .set({ inStock: sql`${products.inStock} - ${item.quantity}` })
      .where(eq(products.id, item.productId))
  }
}
