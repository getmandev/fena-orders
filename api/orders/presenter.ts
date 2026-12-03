import type { orders } from '../schema'

export function presentOrder({
  email: _email,
  customerId: _customerId,
  ...order
}: typeof orders.$inferSelect) {
  return {
    ...order,
    refund: order.refundedAt
      ? {
          amountMinor: order.totalMinor,
          currency: order.currency,
          refundedAt: order.refundedAt,
        }
      : null,
  }
}
