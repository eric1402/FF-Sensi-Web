import { createFileRoute } from '@tanstack/react-router'
import { getSpecialOfferImage } from '../server/orders'
import { getSpecialOfferImageStream } from '../server/storage'

export const Route = createFileRoute('/api/offers/$offerId/image')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        try {
          const image = await getSpecialOfferImage(params.offerId)
          if (!image) return Response.json({ error: 'Offer image not found' }, { status: 404 })
          const result = await getSpecialOfferImageStream(image.key)
          if (result.contentType !== image.contentType) return Response.json({ error: 'Offer image metadata mismatch' }, { status: 404 })
          return new Response(result.stream, {
            headers: {
              'content-type': result.contentType,
              ...(result.contentLength ? { 'content-length': String(result.contentLength) } : {}),
              'cache-control': 'public, max-age=31536000, immutable',
              'x-content-type-options': 'nosniff',
            },
          })
        } catch {
          return Response.json({ error: 'Offer image is temporarily unavailable' }, { status: 503 })
        }
      },
    },
  },
})
