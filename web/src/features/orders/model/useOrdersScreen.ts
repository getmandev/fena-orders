import { useCallback, useEffect, useState } from 'react'
import { orderApi } from '../api/orderApi'
import type { CartLine, Order, OrderAction, Product } from './orderTypes'

export function useOrdersScreen() {
  const [products, setProducts] = useState<Product[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [selected, setSelected] = useState<Order | null>(null)

  const [cart, setCart] = useState<CartLine[]>([])
  const [email, setEmail] = useState('')
  const [coupon, setCoupon] = useState('')
  const [currency, setCurrency] = useState<'GBP' | 'EUR'>('GBP')

  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const [loading, setLoading] = useState(true)

  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refreshOrders = useCallback(async () => {
    try {
      const rows = await orderApi.list()
      setOrders(rows)

      setSelected((current) =>
        current ? rows.find((o) => o.id === current.id) || current : null,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not refresh orders')
    }
  }, [])

  useEffect(() => {
    Promise.all([orderApi.products(), orderApi.list()])
      .then(([p, o]) => {
        setProducts(p)
        setOrders(o)
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : 'Could not load orders'),
      )
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!selected || selected.status !== 'open') return

    const remaining = Math.max(
      1000,
      new Date(selected.expiresAt).getTime() - Date.now(),
    )
    const timer = window.setTimeout(
      () => {
        void refreshOrders()
      },
      Math.min(remaining, 15000),
    )

    const onFocus = () => {
      if (document.visibilityState === 'visible') void refreshOrders()
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)

    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [selected, refreshOrders])

  const add = (product: Product) =>
    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id)

      if (existing)
        return lines.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: line.quantity + 1 }
            : line,
        )

      return [...lines, { product, quantity: 1 }]
    })

  const updateQty = (id: string, quantity: number) =>
    setCart((lines) =>
      quantity < 1
        ? lines.filter((line) => line.product.id !== id)
        : lines.map((line) =>
            line.product.id === id ? { ...line, quantity } : line,
          ),
    )

  const createOrder = async () => {
    setCreating(true)
    setError('')
    setNotice('')
    setBusy(true)

    try {
      const order = await orderApi.create({
        email,
        ...(coupon.trim() ? { couponCode: coupon.trim() } : {}),
        items: cart.map((line) => ({
          productId: line.product.id,
          quantity: line.quantity,
        })),
      })

      setSelected(order)
      setCart([])
      setNotice('Order created. Complete a payment attempt before it expires.')

      await refreshOrders()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create order')
    } finally {
      setCreating(false)
      setBusy(false)
    }
  }

  const chooseOrder = async (id: string | null) => {
    if (!id) {
      setSelected(null)
      return
    }

    setError('')
    setBusy(true)

    try {
      setSelected(await orderApi.details(id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load order')
    } finally {
      setBusy(false)
    }
  }

  const action = async (kind: OrderAction) => {
    if (!selected) return

    setError('')
    setNotice('')
    setBusy(true)

    try {
      const result =
        kind === 'refund'
          ? await orderApi.refund(selected.id)
          : (await orderApi.pay(selected.id, kind)).order

      setSelected(result)
      setNotice(
        kind === 'success'
          ? 'Payment marked successful.'
          : kind === 'failure'
            ? 'Payment attempt recorded as failed.'
            : 'Refund completed.',
      )

      await refreshOrders()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  return {
    products,
    orders,
    selected,
    cart,
    email,
    coupon,
    currency,
    busy,
    creating,
    loading,
    error,
    notice,
    setEmail,
    setCoupon,
    setCurrency,
    setError,
    setNotice,
    refreshOrders,
    add,
    updateQty,
    createOrder,
    chooseOrder,
    action,
  }
}
