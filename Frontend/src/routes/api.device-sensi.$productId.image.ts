import { createFileRoute } from '@tanstack/react-router'
import { getDeviceSensiImageKey } from '../server/orders'
import { getProductImageStream } from '../server/storage'

export const Route = createFileRoute('/api/device-sensi/$productId/image')({
  server: { handlers: { GET: async ({ params }) => {
    if (!/^device-sensi-[a-f0-9]{16}$/.test(params.productId)) return new Response('Not found', { status: 404 })
    try {
      const key = await getDeviceSensiImageKey(params.productId)
      if (!key) return new Response('Not found', { status: 404 })
      const image = await getProductImageStream(params.productId, key)
      return new Response(image.stream, { headers: {
        'content-type': image.contentType,
        ...(image.contentLength ? { 'content-length': String(image.contentLength) } : {}),
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      } })
    } catch { return new Response('Device image unavailable', { status: 503 }) }
  } } },
})
