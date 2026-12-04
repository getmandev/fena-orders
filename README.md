# Fena Orders

A local full-stack order-management demo for the Fena engineering assessment. [Source repository](https://github.com/getmandev/fena-orders). It covers product browsing, order pricing, simulated payment and refund actions, payment expiry, and asynchronous order-confirmation delivery.

## Requirements

- Node.js 22.12 or later
- npm
- Docker with Docker Compose

## Run locally

From the repository root:

```sh
npm ci
docker compose up -d --wait
cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

The development command starts the Express API, Vite frontend, and background worker together. Open the frontend at [http://localhost:5173](http://localhost:5173); the API listens on port 3000. PostgreSQL is available on `127.0.0.1:55432`. The Compose database uses local demo credentials from `compose.yaml`; do not reuse them outside local development. The named volume preserves data between restarts.

Seeded customer emails: `gb@example.test` and `ie@example.test`. Seeded coupons include `SAVE10` (general) and `FURN20` (furniture only); `OLD10` is expired. These are synthetic demo records.

To stop PostgreSQL, run `docker compose down`. To also delete the local database volume and its data, run `docker compose down -v`.

## Tests

```sh
npm test
docker compose exec -T postgres createdb -U fena fena_orders_test
TEST_DATABASE_URL=postgres://fena:fena@127.0.0.1:55432/fena_orders_test npm run test:integration
npm run build
```

`npm test` runs the pure pricing tests without a database. Integration tests use `TEST_DATABASE_URL`, which must point to a dedicated database whose name ends in `_test`. Never point it at production or at a database containing data you need to keep. Create the test database once. Subsequent runs use isolated fixture IDs.

## Architecture

```mermaid
flowchart LR
  Customer[Customer browser] -->|HTTPS| Edge[Production ingress / TLS]
  Edge --> Web[React + Vite frontend]
  Web -->|HTTP API| API[Express API instances<br/>TypeScript + Zod]
  API -->|Drizzle queries and transactions| DB[(PostgreSQL<br/>orders, customers, products)]
  API -->|Transactional job enqueue| Jobs[(pg-boss job tables<br/>in PostgreSQL)]
  Worker[Background worker instances] -->|Claim and update jobs| Jobs
  Worker -->|Expiry updates and delivery records| DB
  Jobs -->|Exhausted confirmation retries| DLQ[(Confirmation dead-letter queue<br/>in PostgreSQL)]
  Worker -.->|Replace simulation with provider adapter| Email[Email delivery provider]
  API -.->|Replace simulation with provider adapter| Payment[Payment provider]
```

| Status                      | Components and responsibilities                                                                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Implemented**             | React UI, Express API, PostgreSQL with Drizzle, pg-boss queues, and a separate worker. Order creation and expiry scheduling commit together. A successful payment, inventory and customer counter updates, and confirmation scheduling commit together. |
| **Simulated**               | Payment, full refunds, and email delivery. The worker intentionally fails the first send attempt and stores the successful simulated email after retry.                                                                                                 |
| **Required for production** | HTTPS ingress, authenticated and authorized access, separately deployable API and workers, managed PostgreSQL, real payment and email providers, and operational monitoring and recovery.                                                               |

### Technical decisions and trade-offs

- **PostgreSQL and Drizzle.** Orders, inventory, and job creation need transactional consistency. PostgreSQL supplies row locks for concurrent payments and refunds. Drizzle keeps schema types and transaction boundaries visible in TypeScript and produces versioned SQL migrations.
- **pg-boss.** I compared a PostgreSQL-backed queue with BullMQ and Redis. With pg-boss, the API can create an order and schedule its expiry in one database transaction. The same applies to a successful payment and its confirmation job. This avoids coordinating a database commit with a separate queue. pg-boss supplies delayed jobs and retries, and the application checks the payment deadline in PostgreSQL even if a worker is delayed.
- **Production trade-off.** API queries and queue operations share database capacity. Under sustained load, monitor queue age, retry and failure counts, database connections, and lock contention before scaling workers. If queue load warrants a separate broker, use a transactional outbox and an idempotent relay to preserve reliable publication.
- **Express and React.** Express and Zod provide a small HTTP and validation layer around the order operations. React and Mantine provide the catalog, checkout, and order views with a small set of reusable UI components.

### Backend layout

- `api/src/http` wires the Express application.
- `api/src/orders` contains HTTP routes, application commands, business rules and persistence.
- `api/src/db` owns the PostgreSQL connection and Drizzle schema.
- `api/src/queue` manages pg-boss startup, publishing and workers.
- `api/scripts` holds seed data. `api/tests` contains pricing and integration tests.

### Frontend layout

- `web/src/app` initializes React and Mantine and renders the application shell.
- `web/src/features/orders` owns the orders page and its styles. Its components render checkout, history and details. The model holds screen state and types, the API folder holds HTTP calls, and presentation formats values for display.

## Business rules and assumptions

- Customer email is trimmed and matched case-insensitively. An order must reference an existing customer; delivery country and order currency use the customer's stored values.
- Prices are stored in minor currency units before VAT. The delivery country determines the standard VAT rate. Coupon eligibility follows the customer's coupon list; a null category applies to all products, while a category-specific coupon applies only to matching lines. An expired or ineligible coupon is rejected.
- One coupon may be applied per order. Discounts are calculated against eligible line totals before VAT; VAT is calculated on the discounted amount. Monetary rounding is to the nearest minor unit per line.
- Quantities must be positive whole numbers and duplicate product lines are combined. Prices must exist for the customer's order currency. Stock is checked when creating and paying for an order; stock is not reserved while payment is pending. Products configured to allow selling when out of stock may still be sold.
- Payment is allowed until the stored ten-minute deadline. Failed attempts leave the order pending with the same deadline. A worker expires unpaid orders independently of customer activity.
- A successful payment increments the customer's completed count once. Expiry increments the abandoned count once. Both updates commit with the order transition. Full refunds preserve the historical successful-payment count. New demo customers start at zero.
- Refunds simulate a full refund for a paid order.

## Confirmation retry and recovery

Confirmation runs asynchronously. The simulated sender records a successful delivery in `confirmation_deliveries` once per order. Use this query to inspect successful deliveries.

```sh
docker compose exec -T postgres psql -U fena -d fena_orders -c 'select recipient, body, "sentAt" from confirmation_deliveries order by "sentAt" desc;'
```

After the initial attempt and three retries fail, pg-boss stores the payload and failure metadata in `send-confirmation-dead-letter` for up to 30 days. Payment remains successful. The following query lists jobs awaiting recovery.

```sh
docker compose exec -T postgres psql -U fena -d fena_orders -c "select id, data, source_retry_count, source_output, keep_until from pgboss.job where name = 'send-confirmation-dead-letter' order by created_on;"
```

After fixing the cause, redrive a selected job by its dead-letter ID. pg-boss moves the job back to the confirmation queue. Keep the worker running and verify that a delivery record appears for the order.

```sh
DLQ_JOB_ID='<dead-letter job id>'
node --import tsx --input-type=module - "$DLQ_JOB_ID" <<'JS'
import { orderQueues } from './api/src/queue/orderJobs.ts'
import { connectQueue } from './api/src/queue/runtime.ts'

const boss = connectQueue()
await boss.start()
try {
  const count = await boss.redrive(orderQueues.failedConfirmation, {
    ids: [process.argv[2]],
  })
  console.log(`Confirmation jobs redriven: ${count}`)
} finally {
  await boss.stop()
}
JS
```

## Known limitations

- The demo exposes one shared order list. Customer registration, sign-in, and access management are outside the assessment scope.
- Payment, refunds, and email are simulated. Stock is checked at checkout and payment. The demo omits stock reservation and automatic replenishment on refunds.
- Customer counters track transitions from this release onward. Older paid or expired orders are excluded from automatic backfill so imported customer totals remain intact.
- Dead-letter recovery is manual and time-limited. The queue startup applies the new configuration to existing queues. Jobs already enqueued under the earlier version retain their original policy. Review old failed jobs separately before the queue prunes them.

## Production readiness

- Deploy the web build behind TLS, point it at the API, and run API instances and workers independently. Configure readiness checks, graceful shutdown, managed secrets, and authenticated access with per-order authorization.
- Run versioned migrations before rollout. Use managed PostgreSQL with backups and tested restore procedures. Size connection pools for API and worker concurrency.
- Integrate payment and refund providers using idempotency keys and authenticated webhook handling. Use an email provider with delivery tracking and an idempotent send workflow.
- Monitor pending-order age, queue lag, retries, dead letters and database saturation. Alert on dead letters and assign ownership for investigating and redriving them within the retention window.

## AI-assisted development

I used Codex to compare implementation options, restructure modules, and validate the orders workflow. I made the scope and technology decisions. These examples are translated and shortened from the working conversation.

| Prompt or excerpt                                                                                                                            | How I followed up                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| “Revisit the stack. I want the result to be good without taking too much time.”                                                              | I compared BullMQ and Redis with pg-boss and chose PostgreSQL with pg-boss. An integration test verifies that a rolled-back transaction leaves no queued job.                    |
| “Run the first two checks: start from a fresh clone and verify the full ten-minute expiry.”                                                  | I used a fresh checkout and asked for the full wait with the browser closed. PostgreSQL was used to verify independent expiry.                                                   |
| “Check the assessment more strictly against EVERY item in the PDF. Save a text copy of the reviewer’s message and make a step-by-step plan.” | I reviewed the PDF against the feedback, recorded the requirements and planned separate verification for transactional counters, confirmation recovery, and README deliverables. |
