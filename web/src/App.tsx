import { Alert, Button, Container, Text, Title } from '@mantine/core'
import { CheckoutPanel } from './CheckoutPanel'
import { OrderDetails } from './OrderDetails'
import { OrderHistory } from './OrderHistory'
import { useOrdersScreen } from './useOrdersScreen'

export default function App() {
  const screen = useOrdersScreen()
  const { error, notice, setError, setNotice, refreshOrders } = screen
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
        <footer className="footer">
          Fena Orders <span>·</span> Order management demo
        </footer>
      </Container>
    </div>
  )
}
