import { Badge, Button, Group, Text } from '@mantine/core'
import type { Order, Product } from '../model/orderTypes'
import { money } from '../presentation/orderDisplay'

type Props = {
  product: Product
  currency: Order['currency']
  quantity: number
  onAdd: () => void
  onRemove: (quantity: number) => void
}

export function CatalogProductRow({
  product,
  currency,
  quantity,
  onAdd,
  onRemove,
}: Props) {
  const {
    name,
    category,
    shortDescription,
    inStock,
    allowSellingWhenOutOfStock,
  } = product

  const unitPrice = currency === 'GBP' ? product.gbpMinor : product.eurMinor
  const outOfStock = inStock <= 0 && !allowSellingWhenOutOfStock

  return (
    <div className={outOfStock ? 'product-row unavailable' : 'product-row'}>
      <div className="product-icon">
        {category?.slice(0, 1).toUpperCase() || 'P'}
      </div>

      <div className="product-copy">
        <Group gap="xs">
          <Text fw={600}>{name}</Text>
          {category && (
            <Badge size="xs" variant="light" color="gray">
              {category}
            </Badge>
          )}
        </Group>

        <Text size="sm" c="dimmed" lineClamp={1}>
          {shortDescription}
        </Text>

        <Text size="sm" fw={600} mt={4}>
          {unitPrice === null
            ? 'Price unavailable'
            : money(unitPrice, currency)}
          {unitPrice !== null && (
            <Text span size="xs" c="dimmed">
              {' '}
              / unit
            </Text>
          )}
        </Text>
      </div>

      <div className="product-action">
        {outOfStock ? (
          <Badge color="gray" variant="light">
            Out of stock
          </Badge>
        ) : quantity > 0 ? (
          <Group gap={7}>
            <Button
              size="compact-sm"
              variant="default"
              aria-label={`Remove one ${name}`}
              onClick={() => onRemove(quantity - 1)}
            >
              −
            </Button>

            <Text className="qty">{quantity}</Text>

            <Button
              size="compact-sm"
              variant="default"
              aria-label={`Add one ${name}`}
              onClick={onAdd}
            >
              +
            </Button>
          </Group>
        ) : (
          <Button variant="light" size="xs" onClick={onAdd}>
            Add
          </Button>
        )}
      </div>
    </div>
  )
}
