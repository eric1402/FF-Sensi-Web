import { createFileRoute } from '@tanstack/react-router'
import { archiveReviewedOrders, isAdminRequest } from '../server/orders'

export const Route = createFileRoute('/api/admin/orders/archive')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const body = await request.json() as { action?: string; status?: string; orderId?: string }
          if (!['clear', 'restore'].includes(body.action ?? '') || !['paid', 'rejected'].includes(body.status ?? '')) {
            return Response.json({ error: 'Choose paid or rejected orders' }, { status: 400 })
          }
          const updatedCount = await archiveReviewedOrders({
            status: body.status as 'paid' | 'rejected',
            archived: body.action === 'clear',
            orderId: typeof body.orderId === 'string' ? body.orderId : undefined,
          })
          return Response.json({ updatedCount }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not update cleared orders' }, { status: 503 })
        }
      },
    },
  },
})
