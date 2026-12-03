import express from 'express'
import { asc } from 'drizzle-orm'
import { z } from 'zod'
import type { PgBoss } from 'pg-boss'
import type { Db } from './db'
import { products } from './schema'
import { orderService } from './orders'
import { OrderError } from './pricing'

const checkout = z.strictObject({
  email: z.string().trim().max(254).pipe(z.email()),
  couponCode: z.string().trim().max(40).optional(),
  items: z
    .array(
      z.strictObject({
        productId: z.string().min(1).max(100),
        quantity: z.number().int().min(1).max(999),
      }),
    )
    .min(1)
    .max(50),
})
const attempt = z.strictObject({ outcome: z.enum(['success', 'failure']) })
const id = z.uuid()

export function appFor(db: Db, boss: PgBoss) {
  const app = express()
  const orders = orderService(db, boss)
  app.use(express.json({ limit: '32kb' }))
  app.get('/api/health', async (_req, res) => {
    await db.execute('select 1')
    res.json({ ok: true })
  })
  app.get('/api/products', async (_req, res) => {
    res.json(await db.select().from(products).orderBy(asc(products.name)))
  })
  app.get('/api/orders', async (_req, res) => {
    res.json(await orders.list())
  })
  app.post('/api/orders', async (req, res) => {
    res.status(201).json(await orders.create(checkout.parse(req.body)))
  })
  app.get('/api/orders/:id', async (req, res) => {
    res.json(await orders.details(id.parse(req.params.id)))
  })
  app.post('/api/orders/:id/payment-attempts', async (req, res) => {
    res.json(
      await orders.pay(
        id.parse(req.params.id),
        attempt.parse(req.body).outcome,
      ),
    )
  })
  app.post('/api/orders/:id/refund', async (req, res) => {
    res.json(await orders.refund(id.parse(req.params.id)))
  })
  app.use((_req, res) => {
    res.status(404).json({ message: 'Route not found.' })
  })
  const handleError: express.ErrorRequestHandler = (
    error,
    _req,
    res,
    _next,
  ) => {
    if (error instanceof OrderError) {
      res.status(error.status).json({ message: error.message })
      return
    }
    if (error instanceof z.ZodError) {
      res.status(400).json({
        message: error.issues
          .map(
            (issue) => `${issue.path.join('.') || 'Request'}: ${issue.message}`,
          )
          .join('; '),
      })
      return
    }
    if (error instanceof SyntaxError && 'status' in error) {
      res.status(400).json({ message: 'Invalid JSON body.' })
      return
    }
    if (error?.type === 'entity.too.large') {
      res.status(413).json({ message: 'Request body is too large.' })
      return
    }
    console.error(error)
    res.status(500).json({ message: 'The operation failed. Please try again.' })
  }
  app.use(handleError)
  return app
}
