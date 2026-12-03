import type { Item, coupons, customers, products } from './schema'

export class OrderError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

export const vatRates = { GB: 20, IE: 23 }
const intMax = 2_147_483_647
type Product = typeof products.$inferSelect
type Coupon = typeof coupons.$inferSelect
type Customer = typeof customers.$inferSelect

export function normalizeItems(
  items: { productId: string; quantity: number }[],
) {
  const quantities = new Map<string, number>()
  for (const { productId, quantity } of items) {
    const count = (quantities.get(productId) ?? 0) + quantity
    if (count > 999)
      throw new OrderError('Maximum quantity per product is 999.')
    quantities.set(productId, count)
  }
  return quantities
}

export function calculateOrder(
  requested: Map<string, number>,
  catalog: Product[],
  customer: Pick<Customer, 'deliveryCountry' | 'orderCurrency'>,
  coupon?: Coupon,
) {
  const byId = new Map(catalog.map((product) => [product.id, product]))
  const items: Item[] = []
  let couponMatches = false
  for (const [productId, quantity] of requested) {
    const product = byId.get(productId)
    if (!product) throw new OrderError('A selected product was not found.')
    if (quantity > product.inStock && !product.allowSellingWhenOutOfStock) {
      throw new OrderError(`Insufficient stock for ${product.name}.`, 409)
    }
    const unitMinor =
      customer.orderCurrency === 'GBP' ? product.gbpMinor : product.eurMinor
    if (unitMinor === null)
      throw new OrderError(
        `${product.name} is unavailable in ${customer.orderCurrency}.`,
      )
    const subtotalMinor = unitMinor * quantity
    const eligible =
      coupon &&
      (coupon.category === null || coupon.category === product.category)
    couponMatches ||= Boolean(eligible)
    const discountMinor = eligible
      ? Math.round((subtotalMinor * coupon.discountPercentage) / 100)
      : 0
    const taxable = subtotalMinor - discountMinor
    const vatMinor = Math.round(
      (taxable * vatRates[customer.deliveryCountry]) / 100,
    )
    items.push({
      productId,
      name: product.name,
      quantity,
      unitMinor,
      subtotalMinor,
      discountMinor,
      vatMinor,
      totalMinor: taxable + vatMinor,
    })
  }
  if (coupon && !couponMatches)
    throw new OrderError('This coupon does not apply to the selected products.')
  const totals = items.reduce(
    (sum, item) => ({
      subtotalMinor: sum.subtotalMinor + item.subtotalMinor,
      discountMinor: sum.discountMinor + item.discountMinor,
      vatMinor: sum.vatMinor + item.vatMinor,
      totalMinor: sum.totalMinor + item.totalMinor,
    }),
    { subtotalMinor: 0, discountMinor: 0, vatMinor: 0, totalMinor: 0 },
  )
  if (Object.values(totals).some((value) => value > intMax))
    throw new OrderError('Total exceeds the supported range.')
  return { items, ...totals }
}
