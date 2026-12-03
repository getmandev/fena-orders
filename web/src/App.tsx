import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  Divider,
  Group,
  Loader,
  NumberInput,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core'

type Product = {
  id: string
  name: string
  shortDescription: string
  inStock: boolean
  allowSellingWhenOutOfStock: boolean
  category: string
  gbpMinor: number
  eurMinor: number
}
type OrderItem = {
  productId: string
  name: string
  quantity: number
  unitMinor: number
  subtotalMinor: number
  discountMinor: number
  vatMinor: number
  totalMinor: number
}
type Order = {
  id: string
  createdAt: string
  expiresAt: string
  status: 'open' | 'paid' | 'expired' | 'refunded'
  paymentStatus: 'pending' | 'paid' | 'expired' | 'refunded'
  currency: 'GBP' | 'EUR'
  subtotalMinor: number
  discountMinor: number
  vatMinor: number
  totalMinor: number
  items: OrderItem[]
  refund?: { amountMinor: number; currency: string; refundedAt: string } | null
}
type CartLine = { product: Product; quantity: number }

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(
    (minor || 0) / 100,
  )
const when = (date: string) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(date))
const request = async <T,>(url: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new Error(data.message || `Request failed (${response.status})`)
  return data as T
}

const badgeColor: Record<Order['status'], string> = {
  open: 'blue',
  paid: 'teal',
  expired: 'gray',
  refunded: 'violet',
}
export default function App() {
  const [products, setProducts] = useState<Product[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [selected, setSelected] = useState<Order | null>(null)
  const [cart, setCart] = useState<CartLine[]>([])
  const [email, setEmail] = useState('')
  const [coupon, setCoupon] = useState('')
  const [currency, setCurrency] = useState<'GBP' | 'EUR'>('GBP')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refreshOrders = useCallback(async () => {
    try {
      const rows = await request<Order[]>('/api/orders')
      setOrders(rows)
      setSelected((current) =>
        current ? rows.find((o) => o.id === current.id) || current : null,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not refresh orders')
    }
  }, [])

  useEffect(() => {
    Promise.all([
      request<Product[]>('/api/products'),
      request<Order[]>('/api/orders'),
    ])
      .then(([p, o]) => {
        setProducts(p)
        setOrders(o)
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : 'Could not load orders'),
      )
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    if (!selected || selected.status !== 'open') return
    const remaining = Math.max(
      1000,
      new Date(selected.expiresAt).getTime() - Date.now(),
    )
    const timer = window.setTimeout(
      () => {
        void refreshOrders()
      },
      Math.min(remaining, 15000),
    )
    const onFocus = () => {
      if (document.visibilityState === 'visible') void refreshOrders()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [selected, refreshOrders])

  const totalQty = cart.reduce((sum, line) => sum + line.quantity, 0)
  const add = (product: Product) =>
    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id)
      if (existing)
        return lines.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: line.quantity + 1 }
            : line,
        )
      return [...lines, { product, quantity: 1 }]
    })
  const updateQty = (id: string, quantity: number) =>
    setCart((lines) =>
      quantity < 1
        ? lines.filter((line) => line.product.id !== id)
        : lines.map((line) =>
            line.product.id === id ? { ...line, quantity } : line,
          ),
    )
  const price = (p: Product) => (currency === 'GBP' ? p.gbpMinor : p.eurMinor)

  const createOrder = async () => {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const order = await request<Order>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          email,
          ...(coupon.trim() ? { couponCode: coupon.trim() } : {}),
          items: cart.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
          })),
        }),
      })
      setSelected(order)
      setCart([])
      setNotice('Order created. Complete a payment attempt before it expires.')
      await refreshOrders()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create order')
    } finally {
      setBusy(false)
    }
  }
  const chooseOrder = async (id: string | null) => {
    if (!id) {
      setSelected(null)
      return
    }
    setError('')
    setBusy(true)
    try {
      setSelected(await request<Order>(`/api/orders/${encodeURIComponent(id)}`))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load order')
    } finally {
      setBusy(false)
    }
  }
  const action = async (kind: 'success' | 'failure' | 'refund') => {
    if (!selected) return
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const result =
        kind === 'refund'
          ? await request<Order>(
              `/api/orders/${encodeURIComponent(selected.id)}/refund`,
              { method: 'POST' },
            )
          : (
              await request<{ outcome: string; order: Order }>(
                `/api/orders/${encodeURIComponent(selected.id)}/payment-attempts`,
                { method: 'POST', body: JSON.stringify({ outcome: kind }) },
              )
            ).order
      setSelected(result)
      setNotice(
        kind === 'success'
          ? 'Payment marked successful.'
          : kind === 'failure'
            ? 'Payment attempt recorded as failed.'
            : 'Refund completed.',
      )
      await refreshOrders()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed')
    } finally {
      setBusy(false)
    }
  }
  const sortedOrders = useMemo(
    () =>
      [...orders].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
    [orders],
  )

  return (
    <div className="app-shell">
      <header className="topbar">
        <Container size="xl" className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">f</span>
            <span>
              fena<span className="brand-light"> orders</span>
            </span>
          </div>
          <div className="top-meta">
            <span className="live-dot" /> Order desk{' '}
            <span className="top-divider" /> Demo environment
          </div>
        </Container>
      </header>
      <Container size="xl" className="page">
        <div className="page-heading">
          <div>
            <Text className="eyebrow">COMMERCE · CHECKOUT</Text>
            <Title order={1}>Orders</Title>
            <Text c="dimmed" mt={5}>
              Create and manage customer orders in one place.
            </Text>
          </div>
          <Button
            variant="light"
            color="dark"
            leftSection={<span aria-hidden="true">↻</span>}
            onClick={() => {
              void refreshOrders()
              setNotice('Order list refreshed.')
            }}
          >
            Refresh
          </Button>
        </div>
        {(error || notice) && (
          <Alert
            mb="md"
            color={error ? 'red' : 'teal'}
            title={error ? 'Something needs attention' : 'Done'}
            withCloseButton
            onClose={() => {
              setError('')
              setNotice('')
            }}
          >
            {error || notice}
          </Alert>
        )}
        <div className="layout">
          <main className="main-column">
            <Card className="panel" radius="lg" withBorder>
              <Group justify="space-between" mb="lg">
                <div>
                  <Text className="section-kicker">NEW ORDER</Text>
                  <Title order={3}>Build an order</Title>
                </div>
                <Badge variant="light" color="gray" radius="sm">
                  {totalQty} {totalQty === 1 ? 'item' : 'items'}
                </Badge>
              </Group>
              <div className="form-row">
                <TextInput
                  label="Customer email"
                  placeholder="name@example.com"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.currentTarget.value)}
                  required
                  className="grow"
                />
                <Select
                  label="Catalog currency"
                  description="Order currency is set by the customer account."
                  value={currency}
                  onChange={(v) => setCurrency((v || 'GBP') as 'GBP' | 'EUR')}
                  data={[
                    { value: 'GBP', label: 'GBP · Pound sterling' },
                    { value: 'EUR', label: 'EUR · Euro' },
                  ]}
                  className="currency-select"
                />
              </div>
              <TextInput
                label="Coupon code"
                placeholder="Optional discount code"
                value={coupon}
                onChange={(e) => setCoupon(e.currentTarget.value)}
                mt="md"
              />
              <Divider my="lg" />
              <Group justify="space-between" mb="sm">
                <Text fw={600}>Products</Text>
                <Text size="sm" c="dimmed">
                  Choose products to add
                </Text>
              </Group>
              {loading ? (
                <div className="loading">
                  <Loader size="sm" />
                  <Text c="dimmed">Loading products…</Text>
                </div>
              ) : products.length === 0 ? (
                <Text c="dimmed" py="lg">
                  No products are available right now.
                </Text>
              ) : (
                <div className="product-list">
                  {products.map((p) => {
                    const unavailable =
                      !p.inStock && !p.allowSellingWhenOutOfStock
                    const line = cart.find((x) => x.product.id === p.id)
                    return (
                      <div
                        className={`product-row ${unavailable ? 'unavailable' : ''}`}
                        key={p.id}
                      >
                        <div className="product-icon">
                          {p.category?.slice(0, 1)?.toUpperCase() || 'P'}
                        </div>
                        <div className="product-copy">
                          <Group gap="xs">
                            <Text fw={600}>{p.name}</Text>
                            <Badge size="xs" variant="light" color="gray">
                              {p.category}
                            </Badge>
                          </Group>
                          <Text size="sm" c="dimmed" lineClamp={1}>
                            {p.shortDescription}
                          </Text>
                          <Text size="sm" fw={600} mt={4}>
                            {money(price(p), currency)}{' '}
                            <Text span size="xs" c="dimmed">
                              / unit
                            </Text>
                          </Text>
                        </div>
                        <div className="product-action">
                          {unavailable ? (
                            <Badge color="gray" variant="light">
                              Out of stock
                            </Badge>
                          ) : line ? (
                            <Group gap={7}>
                              <Button
                                size="compact-sm"
                                variant="default"
                                aria-label={`Remove one ${p.name}`}
                                onClick={() =>
                                  updateQty(p.id, line.quantity - 1)
                                }
                              >
                                −
                              </Button>
                              <Text className="qty">{line.quantity}</Text>
                              <Button
                                size="compact-sm"
                                variant="default"
                                aria-label={`Add one ${p.name}`}
                                onClick={() => add(p)}
                              >
                                +
                              </Button>
                            </Group>
                          ) : (
                            <Button
                              variant="light"
                              size="xs"
                              onClick={() => add(p)}
                            >
                              Add
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
              <Button
                fullWidth
                mt="lg"
                size="md"
                disabled={loading || !email.trim() || cart.length === 0 || busy}
                loading={busy && !selected}
                onClick={() => void createOrder()}
              >
                Create order
              </Button>
            </Card>
            <Card className="panel orders-panel" radius="lg" withBorder>
              <Group justify="space-between" mb="md">
                <div>
                  <Text className="section-kicker">RECENT ACTIVITY</Text>
                  <Title order={3}>Orders</Title>
                </div>
                <Badge color="gray" variant="light">
                  {orders.length} total
                </Badge>
              </Group>
              {loading ? (
                <div className="loading">
                  <Loader size="sm" />
                  <Text c="dimmed">Loading orders…</Text>
                </div>
              ) : orders.length === 0 ? (
                <div className="empty">
                  <span className="empty-icon">▤</span>
                  <Text fw={600}>No orders yet</Text>
                  <Text size="sm" c="dimmed">
                    Your new orders will appear here.
                  </Text>
                </div>
              ) : (
                <div className="table-wrap">
                  <Table highlightOnHover verticalSpacing="sm">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Order</Table.Th>
                        <Table.Th>Date</Table.Th>
                        <Table.Th>Status</Table.Th>
                        <Table.Th ta="right">Total</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {sortedOrders.map((o) => (
                        <Table.Tr
                          key={o.id}
                          className={
                            selected?.id === o.id ? 'selected-row' : ''
                          }
                          onClick={() => void chooseOrder(o.id)}
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              void chooseOrder(o.id)
                            }
                          }}
                          aria-label={`View order ${o.id}`}
                        >
                          <Table.Td>
                            <Text fw={600} size="sm">
                              #{o.id.slice(0, 8)}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" c="dimmed">
                              {when(o.createdAt)}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Badge
                              color={badgeColor[o.status]}
                              variant="light"
                              tt="capitalize"
                            >
                              {o.status}
                            </Badge>
                          </Table.Td>
                          <Table.Td ta="right">
                            <Text size="sm" fw={600}>
                              {money(o.totalMinor, o.currency)}
                            </Text>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </div>
              )}
            </Card>
          </main>
          <aside className="side-column">
            <Card className="panel detail-panel" radius="lg" withBorder>
              {!selected ? (
                <div className="empty detail-empty">
                  <span className="empty-icon">◎</span>
                  <Title order={4}>Select an order</Title>
                  <Text size="sm" c="dimmed" ta="center">
                    Choose an order from the list to see its details and payment
                    status.
                  </Text>
                </div>
              ) : (
                <>
                  <Group justify="space-between" align="flex-start">
                    <div>
                      <Text className="section-kicker">ORDER DETAILS</Text>
                      <Title order={3}>#{selected.id.slice(0, 8)}</Title>
                    </div>
                    <Badge
                      color={badgeColor[selected.status]}
                      variant="light"
                      tt="capitalize"
                    >
                      {selected.status}
                    </Badge>
                  </Group>
                  <div className="status-box">
                    <span className={`status-symbol ${selected.paymentStatus}`}>
                      {selected.paymentStatus === 'paid'
                        ? '✓'
                        : selected.paymentStatus === 'expired'
                          ? '!'
                          : selected.paymentStatus === 'refunded'
                            ? '↶'
                            : '◷'}
                    </span>
                    <div>
                      <Text fw={600} tt="capitalize">
                        Payment {selected.paymentStatus}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {selected.status === 'open'
                          ? `Expires ${when(selected.expiresAt)}`
                          : `Created ${when(selected.createdAt)}`}
                      </Text>
                    </div>
                  </div>
                  <Text fw={600} size="sm" mb="sm">
                    Items
                  </Text>
                  <Stack gap="sm">
                    {selected.items.map((item, i) => (
                      <div
                        className="detail-item"
                        key={`${item.productId}-${i}`}
                      >
                        <div>
                          <Text size="sm" fw={600}>
                            {item.name}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {item.quantity} ×{' '}
                            {money(item.unitMinor, selected.currency)}
                          </Text>
                        </div>
                        <Text size="sm" fw={600}>
                          {money(item.totalMinor, selected.currency)}
                        </Text>
                      </div>
                    ))}
                  </Stack>
                  <Divider my="md" />
                  <Stack gap="xs" className="totals">
                    <div>
                      <Text size="sm" c="dimmed">
                        Subtotal
                      </Text>
                      <Text size="sm">
                        {money(selected.subtotalMinor, selected.currency)}
                      </Text>
                    </div>
                    <div>
                      <Text size="sm" c="dimmed">
                        Discount
                      </Text>
                      <Text size="sm">
                        −{money(selected.discountMinor, selected.currency)}
                      </Text>
                    </div>
                    <div>
                      <Text size="sm" c="dimmed">
                        VAT
                      </Text>
                      <Text size="sm">
                        {money(selected.vatMinor, selected.currency)}
                      </Text>
                    </div>
                    <Divider my={2} />
                    <div>
                      <Text fw={700}>Total</Text>
                      <Text fw={700} size="lg">
                        {money(selected.totalMinor, selected.currency)}
                      </Text>
                    </div>
                  </Stack>
                  {selected.refund && (
                    <Alert mt="md" color="violet" title="Refunded">
                      {money(
                        selected.refund.amountMinor,
                        selected.refund.currency,
                      )}{' '}
                      · {when(selected.refund.refundedAt)}
                    </Alert>
                  )}
                  {selected.status === 'open' && (
                    <>
                      <Text size="xs" c="dimmed" mt="md">
                        Demo payment actions
                      </Text>
                      <Group grow mt="xs">
                        <Button
                          color="teal"
                          onClick={() => void action('success')}
                          loading={busy}
                        >
                          Success
                        </Button>
                        <Button
                          color="red"
                          variant="light"
                          onClick={() => void action('failure')}
                          loading={busy}
                        >
                          Failure
                        </Button>
                      </Group>
                    </>
                  )}
                  {selected.status === 'paid' && (
                    <Button
                      fullWidth
                      mt="md"
                      color="violet"
                      variant="light"
                      onClick={() => void action('refund')}
                      loading={busy}
                    >
                      Issue refund
                    </Button>
                  )}
                  <Text size="xs" c="dimmed" mt="md">
                    Payment status:{' '}
                    <Text span fw={600}>
                      {selected.paymentStatus}
                    </Text>
                  </Text>
                </>
              )}
            </Card>
          </aside>
        </div>
        <footer className="footer">
          Fena Orders <span>·</span> Order management demo
        </footer>
      </Container>
    </div>
  )
}
