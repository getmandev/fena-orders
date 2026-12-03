import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import { eq, sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { fromDrizzle } from 'pg-boss'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { appFor } from '../src/http/app'
import { connect } from '../src/db/connection'
import { connectQueue, startQueues } from '../src/queue/runtime'
import { registerWorkers } from '../src/queue/workers'
import {
  confirmationDeliveries,
  customers,
  orders,
  products,
} from '../src/db/schema'

const url = process.env.TEST_DATABASE_URL
if (!url || !new URL(url).pathname.endsWith('_test')) {
  throw new Error(
    'Set TEST_DATABASE_URL to a dedicated database with a name ending in _test.',
  )
}
const { db, pool } = connect(url)
const queueSchema = 'pgboss_test_' + randomUUID().replaceAll('-', '')
const boss = connectQueue(url, queueSchema)
const email = `${randomUUID()}@example.test`
const productId = randomUUID()
let server: Server
let origin: string

beforeAll(async () => {
  await migrate(db, { migrationsFolder: './drizzle' })
  await db.insert(customers).values({
    id: email,
    email,
    name: 'Test customer',
    deliveryCountry: 'GB',
    orderCurrency: 'GBP',
  })
  await db.insert(products).values({
    id: productId,
    name: 'Test Product',
    shortDescription: 'Test',
    gbpMinor: 1000,
    inStock: 20,
  })
  await startQueues(boss)
  await registerWorkers(db, boss)
  server = appFor(db, boss).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('Unexpected server address')
  origin = `http://127.0.0.1:${address.port}`
}, 15_000)

afterAll(async () => {
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  await boss.stop()

  try {
    await db.execute(
      sql`drop schema if exists ${sql.identifier(queueSchema)} cascade`,
    )
  } finally {
    await pool.end()
  }
})

function post(path: string, body = {}) {
  return fetch(`${origin}/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function create() {
  const response = await post('/orders', {
    email,
    items: [{ productId, quantity: 2 }],
  })
  expect(response.status).toBe(201)
  return response.json()
}

it('creates an order and schedules expiry atomically', async () => {
  const order = await create()
  expect(order).toMatchObject({
    totalMinor: 2400,
    status: 'open',
    paymentStatus: 'pending',
  })
  expect(Date.parse(order.expiresAt) - Date.parse(order.createdAt)).toBe(
    600_000,
  )
  const id = randomUUID()
  await expect(
    db.transaction(async (tx) => {
      await tx
        .insert(products)
        .values({ id, name: 'Rollback', shortDescription: '', inStock: 1 })
      const job = await boss.send(
        'expire-order',
        { orderId: id },
        { id, db: fromDrizzle(tx, sql) },
      )
      expect(job).toBe(id)
      throw new Error('Force rollback')
    }),
  ).rejects.toThrow('Force rollback')
  expect(
    await db.select().from(products).where(eq(products.id, id)),
  ).toHaveLength(0)
  expect(await boss.getJobById('expire-order', id)).toBeNull()
})

it('rejects unknown email and late payment, and the worker expires orders independently', async () => {
  const unknown = await post('/orders', {
    email: 'unknown@example.test',
    items: [{ productId, quantity: 1 }],
  })
  expect(unknown.status).toBe(404)
  const late = await create()
  const due = await create()
  await db
    .update(orders)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(orders.id, late.id))
  expect(
    (await post(`/orders/${late.id}/payment-attempts`, { outcome: 'success' }))
      .status,
  ).toBe(409)
  await db
    .update(orders)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(orders.id, due.id))
  await boss.send('expire-order', { orderId: due.id })
  await expect
    .poll(
      async () => {
        const [row] = await db
          .select()
          .from(orders)
          .where(eq(orders.id, due.id))
        return row.paymentStatus
      },
      { timeout: 8000 },
    )
    .toBe('expired')
}, 10_000)

it('retries a failed simulated confirmation and handles competing payments and refunds', async () => {
  const order = await create()
  const failed = await post(`/orders/${order.id}/payment-attempts`, {
    outcome: 'failure',
  })
  expect(await failed.json()).toMatchObject({
    outcome: 'failure',
    order: { paymentStatus: 'pending' },
  })
  const payments = await Promise.all(
    [1, 2].map(() =>
      post(`/orders/${order.id}/payment-attempts`, { outcome: 'success' }),
    ),
  )
  expect(payments.map((response) => response.status).sort()).toEqual([200, 409])
  expect(
    await db
      .select()
      .from(confirmationDeliveries)
      .where(eq(confirmationDeliveries.orderId, order.id)),
  ).toHaveLength(0)
  await expect
    .poll(
      async () => {
        const [delivery] = await db
          .select()
          .from(confirmationDeliveries)
          .where(eq(confirmationDeliveries.orderId, order.id))
        return delivery?.body
      },
      { timeout: 15_000 },
    )
    .toContain('Test Product')
  const refunds = await Promise.all(
    [1, 2].map(async () => (await post(`/orders/${order.id}/refund`)).json()),
  )
  expect(refunds[0]).toEqual(refunds[1])
  expect(refunds[0]).toMatchObject({
    paymentStatus: 'refunded',
    refund: { amountMinor: 2400, currency: 'GBP' },
  })
}, 18_000)
