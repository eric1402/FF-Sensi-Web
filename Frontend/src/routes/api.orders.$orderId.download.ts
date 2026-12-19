import { createFileRoute } from '@tanstack/react-router'
import { getOrderForCustomer } from '../server/orders'
import { getProductPdfStream } from '../server/storage'

async function downloadResponse(orderId: string, token: string) {
  if (token.length < 40) return Response.json({ error: 'Not authorized' }, { status: 401 })
  try {
    const order = await getOrderForCustomer(orderId, token)
    if (!order || order.product === 'generator' || order.status !== 'paid' || !order.pdf_key) {
      return Response.json({ error: 'Approved PDF product order required' }, { status: 403 })
    }
    const { stream, contentLength } = await getProductPdfStream(order.pdf_key)
    const fileName = order.product === 'brazilian'
      ? 'Brazilian-Sensi-Pack.pdf'
      : `${String(order.product).replace(/[^a-z0-9-]/gi, '')}.pdf`
    return new Response(stream, {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="${fileName}"`,
        ...(contentLength ? { 'content-length': String(contentLength) } : {}),
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    })
  } catch {
    return Response.json({ error: 'PDF download is temporarily unavailable. Please retry.' }, { status: 503 })
  }
}

export const Route = createFileRoute('/api/orders/$orderId/download')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
        return downloadResponse(params.orderId, token)
      },
      POST: async ({ request, params }) => {
        let token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
        if (!token) {
          try {
            token = String((await request.formData()).get('accessToken') ?? '')
          } catch {
            return Response.json({ error: 'Not authorized' }, { status: 401 })
          }
        }
        return downloadResponse(params.orderId, token)
      },
    },
  },
})
