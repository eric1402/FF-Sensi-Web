import { createFileRoute } from '@tanstack/react-router'
import { isAdminRequest, reviewOrder } from '../server/orders'

export const Route = createFileRoute('/api/admin/orders/$orderId')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const body = await request.json() as { action?: unknown }
          if (body.action !== 'approve' && body.action !== 'reject') {
            return Response.json({ error: 'Choose approve or reject' }, { status: 400 })
          }
          const order = await reviewOrder(params.orderId, body.action)
          if (!order) return Response.json({ error: 'Order is not pending' }, { status: 409 })
          return Response.json({ order }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not update order' }, { status: 503 })
        }
      },
    },
  },
})
