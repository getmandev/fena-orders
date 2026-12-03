import { Button, Group, Text } from '@mantine/core'
import type { Order, OrderAction } from '../model/orderTypes'

type Props = {
  status: Order['status']
  busy: boolean
  action: (kind: OrderAction) => Promise<void>
}

export function OrderPaymentActions({ status, busy, action }: Props) {
  if (status === 'paid') {
    return (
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
    )
  }

  if (status !== 'open') return null

  return (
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
  )
}
