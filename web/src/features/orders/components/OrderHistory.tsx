import { Badge, Card, Group, Loader, Table, Text, Title } from '@mantine/core'
import { badgeColor, money, when } from '../presentation/orderDisplay'
import type { Order } from '../model/orderTypes'
type Props = {
  orders: Order[]
  selectedId?: string
  loading: boolean
  chooseOrder: (id: string) => Promise<void>
}

export function OrderHistory({
  orders,
  selectedId,
  loading,
  chooseOrder,
}: Props) {
  return (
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
              {orders.map((o) => (
                <Table.Tr
                  key={o.id}
                  className={selectedId === o.id ? 'selected-row' : ''}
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
  )
}
