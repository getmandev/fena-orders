import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import { eq, sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { fromDrizzle } from 'pg-boss'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { payOrder } from '../src/orders/application/payment'
import { expirePendingOrder } from '../src/orders/persistence/store'
import { createOrderQueue, orderQueues } from '../src/queue/orderJobs'
import { appFor } from '../src/http/app'
import { connect } from '../src/db/connection'
import { connectQueue, startQueues } from '../src/queue/runtime'
import { registerWorkers } from '../src/queue/workers'
import {
  confirmationDeliveries,
  coupons,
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

  await boss.start()
  await boss.createQueue(orderQueues.confirmation)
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

async function customerCounts() {
  const [counts] = await db
    .select({
      completedOrdersCount: customers.completedOrdersCount,
      abandonedOrdersCount: customers.abandonedOrdersCount,
    })
    .from(customers)
    .where(eq(customers.id, email))

  return counts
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
  const before = await customerCounts()
  const unknown = await post('/orders', {
    email: 'unknown@example.test',
    items: [{ productId, quantity: 1 }],
  })
  expect(unknown.status).toBe(404)

  const late = await create()
  const due = await create()
  const competing = await create()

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
  await db
    .update(orders)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(orders.id, competing.id))

  const [payment] = await Promise.all([
    post(`/orders/${competing.id}/payment-attempts`, { outcome: 'success' }),
    db.transaction((tx) => expirePendingOrder(tx, competing.id)),
    db.transaction((tx) => expirePendingOrder(tx, competing.id)),
  ])
  expect(payment.status).toBe(409)
  expect(await customerCounts()).toEqual({
    ...before,
    abandonedOrdersCount: before.abandonedOrdersCount + 3,
  })
}, 10_000)

it('retries a failed simulated confirmation and handles competing payments and refunds', async () => {
  const order = await create()
  const before = await customerCounts()

  const failed = await post(`/orders/${order.id}/payment-attempts`, {
    outcome: 'failure',
  })
  expect(await failed.json()).toMatchObject({
    outcome: 'failure',
    order: { paymentStatus: 'pending' },
  })
  expect(await customerCounts()).toEqual(before)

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

  const afterPayment = await customerCounts()
  expect(afterPayment).toEqual({
    ...before,
    completedOrdersCount: before.completedOrdersCount + 1,
  })

  const refunds = await Promise.all(
    [1, 2].map(async () => (await post(`/orders/${order.id}/refund`)).json()),
  )
  expect(refunds[0]).toEqual(refunds[1])
  expect(refunds[0]).toMatchObject({
    paymentStatus: 'refunded',
    refund: { amountMinor: 2400, currency: 'GBP' },
  })
  expect(await customerCounts()).toEqual(afterPayment)
}, 18_000)

it('rolls back payment, stock, the customer count and confirmation together', async () => {
  const order = await create()
  const before = await customerCounts()
  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, productId))
  const queue = createOrderQueue(boss)

  await expect(
    payOrder(
      db,
      {
        ...queue,
        async scheduleConfirmation(tx, id) {
          await queue.scheduleConfirmation(tx, id)
          throw new Error('Confirmation queue unavailable')
        },
      },
      order.id,
      'success',
    ),
  ).rejects.toThrow('Confirmation queue unavailable')

  expect(await customerCounts()).toEqual(before)
  const [pending] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, order.id))
  expect(pending.paymentStatus).toBe('pending')

  const [after] = await db
    .select()
    .from(products)
    .where(eq(products.id, productId))
  expect(after.inStock).toBe(product.inStock)
  expect(
    await boss.findJobs(orderQueues.confirmation, {
      data: { orderId: order.id },
    }),
  ).toHaveLength(0)
})

it('preserves an exhausted confirmation and redrives it once the failure is fixed', async () => {
  const order = await create()
  const data = { orderId: order.id }
  const constraint = sql.identifier(
    'test_delivery_failure_' + order.id.replaceAll('-', ''),
  )

  await db.execute(sql`
    alter table confirmation_deliveries add constraint ${constraint}
    check ("orderId" <> ${sql.raw("'" + order.id + "'")}::uuid) not valid
  `)
  try {
    const paid = await post(`/orders/${order.id}/payment-attempts`, {
      outcome: 'success',
    })
    expect(paid.status).toBe(200)

    await expect
      .poll(() => boss.findJobs(orderQueues.failedConfirmation, { data }), {
        timeout: 45_000,
      })
      .toHaveLength(1)
    const [failed] = await boss.findJobs(orderQueues.failedConfirmation, {
      data,
    })
    expect(failed).toMatchObject({
      data,
      sourceName: orderQueues.confirmation,
      sourceRetryCount: 3,
    })
    const [saved] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(saved).toMatchObject({ status: 'paid', paymentStatus: 'paid' })
    expect(
      await db
        .select()
        .from(confirmationDeliveries)
        .where(eq(confirmationDeliveries.orderId, order.id)),
    ).toHaveLength(0)
  } finally {
    await db.execute(
      sql`alter table confirmation_deliveries drop constraint ${constraint}`,
    )
  }

  const [failed] = await boss.findJobs(orderQueues.failedConfirmation, { data })
  expect(
    await boss.redrive(orderQueues.failedConfirmation, { ids: [failed.id] }),
  ).toBe(1)
  expect(
    await boss.redrive(orderQueues.failedConfirmation, { ids: [failed.id] }),
  ).toBe(0)
  await expect
    .poll(
      () =>
        db
          .select()
          .from(confirmationDeliveries)
          .where(eq(confirmationDeliveries.orderId, order.id)),
      {
        timeout: 15_000,
      },
    )
    .toHaveLength(1)
}, 65_000)

it('applies a customer-owned electronics coupon only to eligible lines', async () => {
  const otherEmail = `${randomUUID()}@example.test`
  const electronicsId = randomUUID()
  const furnitureId = randomUUID()

  await db.insert(customers).values({
    id: otherEmail,
    email: otherEmail,
    name: 'Other customer',
    deliveryCountry: 'GB',
    orderCurrency: 'GBP',
  })

  await db.insert(products).values([
    {
      id: electronicsId,
      name: 'Speaker',
      category: 'electronics',
      inStock: 10,
      gbpMinor: 1000,
      shortDescription: '',
    },
    {
      id: furnitureId,
      name: 'Chair',
      category: 'furniture',
      inStock: 10,
      gbpMinor: 1000,
      shortDescription: '',
    },
  ])
  await db.insert(coupons).values({
    customerId: email,
    code: 'ELEC20',
    discountPercentage: 20,
    category: 'electronics',
  })

  const items = [
    { productId: electronicsId, quantity: 1 },
    { productId: furnitureId, quantity: 1 },
  ]
  const beforeJobs = await boss.findJobs(orderQueues.expiry)
  const rejected = await post('/orders', {
    email: otherEmail,
    items,
    couponCode: 'ELEC20',
  })
  expect(rejected.status).toBe(400)
  expect(
    await db.select().from(orders).where(eq(orders.customerId, otherEmail)),
  ).toHaveLength(0)
  expect(await boss.findJobs(orderQueues.expiry)).toHaveLength(
    beforeJobs.length,
  )

  const furnitureOnly = await post('/orders', {
    email,
    items: [items[1]],
    couponCode: 'ELEC20',
  })
  expect(furnitureOnly.status).toBe(400)

  const accepted = await post('/orders', { email, items, couponCode: 'ELEC20' })
  expect(accepted.status).toBe(201)
  expect(await accepted.json()).toMatchObject({
    discountMinor: 200,
    vatMinor: 360,
    totalMinor: 2160,
    items: [
      { productId: electronicsId, discountMinor: 200 },
      { productId: furnitureId, discountMinor: 0 },
    ],
  })
})

it('rejects a missing GBP price and uses the EUR price for an Irish customer', async () => {
  const irishEmail = `${randomUUID()}@example.test`
  const euroProductId = randomUUID()

  await db.insert(customers).values({
    id: irishEmail,
    email: irishEmail,
    name: 'Irish customer',
    deliveryCountry: 'IE',
    orderCurrency: 'EUR',
  })

  await db.insert(products).values({
    id: euroProductId,
    name: 'EUR-only product',
    inStock: 10,
    eurMinor: 1000,
    shortDescription: '',
  })

  const items = [{ productId: euroProductId, quantity: 1 }]
  const rejected = await post('/orders', { email, items })
  expect(rejected.status).toBe(400)

  const accepted = await post('/orders', { email: irishEmail, items })
  expect(accepted.status).toBe(201)
  expect(await accepted.json()).toMatchObject({
    currency: 'EUR',
    vatMinor: 230,
    totalMinor: 1230,
  })
})
