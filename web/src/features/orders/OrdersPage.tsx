import { Alert, Button, Text, Title } from '@mantine/core'
import './orders.css'
import { CheckoutPanel } from './components/CheckoutPanel'
import { OrderDetails } from './components/OrderDetails'
import { OrderHistory } from './components/OrderHistory'
import { useOrdersScreen } from './model/useOrdersScreen'

export function OrdersPage() {
  const screen = useOrdersScreen()
  const { error, notice, setError, setNotice, refreshOrders } = screen

  return (
    <>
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
          <CheckoutPanel
            products={screen.products}
            cart={screen.cart}
            email={screen.email}
            coupon={screen.coupon}
            currency={screen.currency}
            loading={screen.loading}
            busy={screen.busy}
            creating={screen.creating}
            setEmail={screen.setEmail}
            setCoupon={screen.setCoupon}
            setCurrency={screen.setCurrency}
            add={screen.add}
            updateQty={screen.updateQty}
            createOrder={screen.createOrder}
          />

          <OrderHistory
            orders={screen.orders}
            selectedId={screen.selected?.id}
            loading={screen.loading}
            chooseOrder={screen.chooseOrder}
          />
        </main>

        <aside className="side-column">
          <OrderDetails
            selected={screen.selected}
            busy={screen.busy}
            action={screen.action}
          />
        </aside>
      </div>
    </>
  )
}
