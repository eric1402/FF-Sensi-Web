import { createFileRoute } from '@tanstack/react-router'
import { getOrderForCustomer } from '../server/orders'
import { getProductPdf } from '../server/storage'

export const Route = createFileRoute('/api/orders/$orderId/download')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
        if (token.length < 40) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const order = await getOrderForCustomer(params.orderId, token)
          if (!order || order.product === 'generator' || order.status !== 'paid' || !order.pdf_key) {
            return Response.json({ error: 'Approved PDF product order required' }, { status: 403 })
          }
          const pdf = await getProductPdf(order.pdf_key)
          const fileName = `${String(order.product).replace(/[^a-z0-9-]/gi, '')}.pdf`
          return new Response(pdf, {
            headers: {
              'content-type': 'application/pdf',
              'content-disposition': `attachment; filename="${fileName}"`,
              'content-length': String(pdf.byteLength),
              'cache-control': 'private, no-store',
              'x-content-type-options': 'nosniff',
            },
          })
        } catch {
          return Response.json({ error: 'PDF download is temporarily unavailable' }, { status: 503 })
        }
      },
    },
  },
})
