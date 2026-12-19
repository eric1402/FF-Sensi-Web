import { createFileRoute } from '@tanstack/react-router'
import { getOrderForCustomer } from '../server/orders'

export const Route = createFileRoute('/api/orders/$orderId')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
        if (token.length < 40) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const order = await getOrderForCustomer(params.orderId, token)
          if (!order) return Response.json({ error: 'Order not found' }, { status: 404 })
          const { pdf_key: _privatePdfKey, product_title, redirect_url, status, ...publicOrder } = order
          return Response.json({
            ...publicOrder,
            status,
            productTitle: product_title,
            ...(status === 'paid' && String(order.product).startsWith('offer-') && redirect_url ? { redirectUrl: redirect_url } : {}),
          }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not check payment status' }, { status: 503 })
        }
      },
    },
  },
})
