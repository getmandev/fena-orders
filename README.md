# Fena Orders

A local full-stack order-management demo for the Fena engineering assessment. It covers product browsing, order pricing, simulated payment and refund actions, payment expiry, and asynchronous order-confirmation delivery.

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
  Worker -.->|Replace simulation with provider adapter| Email[Email delivery provider]
  API -.->|Replace simulation with provider adapter| Payment[Payment provider]
```

Locally, Docker Compose provides PostgreSQL; the API, frontend, and pg-boss worker run as development processes. Payment and email are simulated; no third-party services or deployment are configured. In production, run multiple stateless API instances and separately scaled workers, with managed PostgreSQL, durable backups, secrets management, TLS ingress, and monitoring. Use real payment and email providers behind adapters, with authorization, idempotency and delivery-failure monitoring. The local order list is a demo view without user accounts. The API persists an order and its expiry job together, and commits a successful payment with its confirmation job together, so a process restart does not lose scheduled work. A worker handles expiry and confirmation retries independently of browser activity. Production deployment and infrastructure provisioning are outside this assessment.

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
- Payment is allowed until the stored ten-minute deadline; a failed attempt does not extend it. A worker expires unpaid orders independently of customer activity. Successful payment queues confirmation delivery asynchronously. The worker intentionally fails the first attempt and pg-boss retries. Successful simulated deliveries are stored in `confirmation_deliveries` once per order. To inspect them, run `docker compose exec -T postgres psql -U fena -d fena_orders -c "select recipient, body, sent_at from confirmation_deliveries order by sent_at desc;"`.
- Refunds simulate a full refund for a paid order. Customer aggregate counters and automatic stock replenishment are outside this demo's scope.

## AI-assisted development

I used Codex to compare implementation options, assist with code changes, and run targeted checks. I set the scope, approved the technology choices, and requested changes when the initial modules mixed responsibilities. I asked for concrete verification against the assessment before submission.

Examples from the working conversation, translated and shortened:

| Prompt                                                                                      | How I followed up                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| “Revisit the stack. I want the result to be good without taking too much time.”             | I approved PostgreSQL and pg-boss after comparing them with BullMQ and Redis. A PostgreSQL integration test checks that rolling back the transaction also removes the queued job.                    |
| “Decompose the code where it makes sense and add spacing between logical blocks.”           | The refactor separated routes, order operations, and persistence, and moved pricing types into the domain. Type checking, the build, and all seven tests passed after the changes.                   |
| “Run the first two checks: start from a fresh clone and verify the full ten-minute expiry.” | The setup was exercised from a fresh clone. A pending order was placed in Chrome, the browser was closed, and PostgreSQL confirmed that the background job expired the order at the stored deadline. |
