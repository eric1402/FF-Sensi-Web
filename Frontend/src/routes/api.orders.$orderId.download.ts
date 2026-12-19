import { createFileRoute } from '@tanstack/react-router'
import { getOrderForCustomer } from '../server/orders'
import { getProductPdfStream } from '../server/storage'

async function downloadResponse(orderId: string, token: string) {
  if (token.length < 40) return Response.json({ error: 'Not authorized' }, { status: 401 })
  try {
    const order = await getOrderForCustomer(orderId, token)
    if (!order || order.product === 'generator' || order.status !== 'paid' || !order.pdf_key) {
      return Response.json({ error: 'Approved downloadable product order required' }, { status: 403 })
    }
    const fallbackExtension = order.product === 'apk-app' || order.product.startsWith('apk-') ? 'apk' : 'pdf'
    const fileName = String(order.file_name || `${String(order.product).replace(/[^a-z0-9-]/gi, '')}.${fallbackExtension}`)
      .replace(/[\\/"\r\n]/g, '').slice(0, 120) || `download.${fallbackExtension}`
    const contentType = String(order.file_content_type || (fallbackExtension === 'apk' ? 'application/vnd.android.package-archive' : 'application/pdf'))
    const file = await getProductPdfStream(order.pdf_key)
    const headers = new Headers({
      'content-type': contentType,
      'content-disposition': `attachment; filename="${fileName}"`,
      'cache-control': 'private, no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'accept-ranges': 'none',
    })
    if (file.contentLength !== undefined) headers.set('content-length', String(file.contentLength))
    return new Response(file.stream, { status: 200, headers })
  } catch {
    return Response.json({ error: 'Download is temporarily unavailable. Please retry.' }, { status: 503 })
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
