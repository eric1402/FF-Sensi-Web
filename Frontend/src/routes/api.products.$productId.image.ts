import { createFileRoute } from '@tanstack/react-router'
import { getPublicProductImageKey } from '../server/orders'
import { getProductImageStream } from '../server/storage'

export const Route = createFileRoute('/api/products/$productId/image')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        try {
          const key = await getPublicProductImageKey(params.productId)
          if (!key) return new Response('Not found', { status: 404 })
          const image = await getProductImageStream(params.productId, key)
          return new Response(image.stream, { headers: {
            'content-type': image.contentType,
            ...(image.contentLength ? { 'content-length': String(image.contentLength) } : {}),
            'cache-control': 'public, max-age=31536000, immutable',
            'x-content-type-options': 'nosniff',
          } })
        } catch {
          return new Response('Product image unavailable', { status: 503 })
        }
      },
    },
  },
})
