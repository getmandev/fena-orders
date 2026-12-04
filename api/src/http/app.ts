import express from 'express'
import { catalogRoutes } from '../catalog/routes'
import { handleError } from './errorHandler'
import type { PgBoss } from 'pg-boss'
import type { Db } from '../db/connection'
import { orderService } from '../orders/application/service'
import { orderRoutes } from '../orders/http/routes'
import { createOrderQueue } from '../queue/orderJobs'

export function appFor(db: Db, boss: PgBoss) {
  const app = express()
  const orders = orderService(db, createOrderQueue(boss))

  app.use(express.json({ limit: '32kb' }))

  app.get('/api/health', async (_req, res) => {
    await db.execute('select 1')
    res.json({ ok: true })
  })

  app.use('/api/products', catalogRoutes(db))
  app.use('/api/orders', orderRoutes(orders))

  app.use((_req, res) => {
    res.status(404).json({ message: 'Route not found.' })
  })

  app.use(handleError)

  return app
}
