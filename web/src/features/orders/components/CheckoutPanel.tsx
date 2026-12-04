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
import { CatalogProductRow } from './CatalogProductRow'
import type { CartLine, Order, Product } from '../model/orderTypes'

type Props = {
  products: Product[]
  cart: CartLine[]
  email: string
  coupon: string
  currency: Order['currency']
  loading: boolean
  busy: boolean
  creating: boolean
  setEmail: (value: string) => void
  setCoupon: (value: string) => void
  setCurrency: (value: Order['currency']) => void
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
          onChange={(value) => setCurrency(value === 'EUR' ? 'EUR' : 'GBP')}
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
          {products.map((product) => (
            <CatalogProductRow
              key={product.id}
              product={product}
              currency={currency}
              quantity={
                cart.find((line) => line.product.id === product.id)?.quantity ??
                0
              }
              onAdd={() => add(product)}
              onRemove={(quantity) => updateQty(product.id, quantity)}
            />
          ))}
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
