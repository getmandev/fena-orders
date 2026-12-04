import { Container } from '@mantine/core'
import { OrdersPage } from '../features/orders/OrdersPage'

export default function App() {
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
        <OrdersPage />

        <footer className="footer">
          Fena Orders <span>·</span> Order management demo
        </footer>
      </Container>
    </div>
  )
}
