import { createFileRoute } from '@tanstack/react-router'
import { getPublicSpecialOffers } from '../server/orders'

export const Route = createFileRoute('/api/offers')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const offers = await getPublicSpecialOffers()
          return Response.json({ offers }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Special offers are temporarily unavailable' }, { status: 503 })
        }
      },
    },
  },
})
