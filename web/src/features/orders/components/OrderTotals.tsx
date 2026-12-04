import { Divider, Stack, Text } from '@mantine/core'
import type { Order } from '../model/orderTypes'
import { money } from '../presentation/orderDisplay'

export function OrderTotals({ order }: { order: Order }) {
  const { currency, subtotalMinor, discountMinor, vatMinor, totalMinor } = order

  const breakdown = [
    { label: 'Subtotal', value: money(subtotalMinor, currency) },
    { label: 'Discount', value: `−${money(discountMinor, currency)}` },
    { label: 'VAT', value: money(vatMinor, currency) },
  ]

  return (
    <>
      <Divider my="md" />

      <Stack gap="xs" className="totals">
        {breakdown.map(({ label, value }) => (
          <div key={label}>
            <Text size="sm" c="dimmed">
              {label}
            </Text>
            <Text size="sm">{value}</Text>
          </div>
        ))}

        <Divider my={2} />

        <div>
          <Text fw={700}>Total</Text>
          <Text fw={700} size="lg">
            {money(totalMinor, currency)}
          </Text>
        </div>
      </Stack>
    </>
  )
}
