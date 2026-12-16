import { createFileRoute } from '@tanstack/react-router'
import { isAdminRequest, listOrders } from '../server/orders'

export const Route = createFileRoute('/api/admin/orders')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          return Response.json({ orders: await listOrders() }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not load orders' }, { status: 503 })
        }
      },
    },
  },
})
