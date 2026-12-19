import { createFileRoute } from '@tanstack/react-router'
import { getAdminOrderSummary, isAdminRequest, listOrders } from '../server/orders'

export const Route = createFileRoute('/api/admin/orders')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const [orders, summary] = await Promise.all([listOrders(), getAdminOrderSummary()])
          return Response.json({ orders, summary }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not load orders' }, { status: 503 })
        }
      },
    },
  },
})
