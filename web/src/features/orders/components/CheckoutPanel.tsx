import {
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  Select,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { money } from '../presentation/orderDisplay'
import type { CartLine, Product } from '../model/orderTypes'

type Props = {
  products: Product[]
  cart: CartLine[]
  email: string
  coupon: string
  currency: 'GBP' | 'EUR'
  loading: boolean
  busy: boolean
  creating: boolean
  setEmail: (value: string) => void
  setCoupon: (value: string) => void
  setCurrency: (value: 'GBP' | 'EUR') => void
  add: (product: Product) => void
  updateQty: (id: string, quantity: number) => void
  createOrder: () => Promise<void>
}
export function CheckoutPanel({
  products,
  cart,
  email,
  coupon,
  currency,
  loading,
  busy,
  creating,
  setEmail,
  setCoupon,
  setCurrency,
  add,
  updateQty,
  createOrder,
}: Props) {
  const totalQty = cart.reduce((sum, line) => sum + line.quantity, 0)
  const price = (product: Product) =>
    currency === 'GBP' ? product.gbpMinor : product.eurMinor
  return (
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
            const unitPrice = price(p)
            const outOfStock = p.inStock <= 0 && !p.allowSellingWhenOutOfStock
            const unavailable = outOfStock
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
                    {unitPrice === null
                      ? 'Price unavailable'
                      : money(unitPrice, currency)}{' '}
                    <Text span size="xs" c="dimmed">
                      {unitPrice !== null && '/ unit'}
                    </Text>
                  </Text>
                </div>
                <div className="product-action">
                  {unavailable ? (
                    <Badge color="gray" variant="light">
                      {outOfStock
                        ? 'Out of stock'
                        : `Unavailable in ${currency}`}
                    </Badge>
                  ) : line ? (
                    <Group gap={7}>
                      <Button
                        size="compact-sm"
                        variant="default"
                        aria-label={`Remove one ${p.name}`}
                        onClick={() => updateQty(p.id, line.quantity - 1)}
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
                    <Button variant="light" size="xs" onClick={() => add(p)}>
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
        loading={creating}
        onClick={() => void createOrder()}
      >
        Create order
      </Button>
    </Card>
  )
}
