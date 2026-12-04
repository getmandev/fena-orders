import { Alert, Badge, Card, Group, Stack, Text, Title } from '@mantine/core'
import { badgeColor, money, when } from '../presentation/orderDisplay'
import type { Order, OrderAction } from '../model/orderTypes'
import { OrderTotals } from './OrderTotals'
import { OrderPaymentActions } from './OrderPaymentActions'

type Props = {
  selected: Order | null
  busy: boolean
  action: (kind: OrderAction) => Promise<void>
}

const paymentSymbol: Record<Order['paymentStatus'], string> = {
  paid: '✓',
  expired: '!',
  refunded: '↶',
  pending: '◷',
}

export function OrderDetails({ selected, busy, action }: Props) {
  return (
    <Card className="panel detail-panel" radius="lg" withBorder>
      {!selected ? (
        <div className="empty detail-empty">
          <span className="empty-icon">◎</span>
          <Title order={4}>Select an order</Title>
          <Text size="sm" c="dimmed" ta="center">
            Choose an order from the list to see its details and payment status.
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
              {paymentSymbol[selected.paymentStatus]}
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
              <div className="detail-item" key={`${item.productId}-${i}`}>
                <div>
                  <Text size="sm" fw={600}>
                    {item.name}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {item.quantity} × {money(item.unitMinor, selected.currency)}
                  </Text>
                </div>
                <Text size="sm" fw={600}>
                  {money(item.totalMinor, selected.currency)}
                </Text>
              </div>
            ))}
          </Stack>

          <OrderTotals order={selected} />

          {selected.refund && (
            <Alert mt="md" color="violet" title="Refunded">
              {money(selected.refund.amountMinor, selected.refund.currency)} ·{' '}
              {when(selected.refund.refundedAt)}
            </Alert>
          )}

          <OrderPaymentActions
            status={selected.status}
            busy={busy}
            action={action}
          />

          <Text size="xs" c="dimmed" mt="md">
            Payment status:{' '}
            <Text span fw={600}>
              {selected.paymentStatus}
            </Text>
          </Text>
        </>
      )}
    </Card>
  )
}
