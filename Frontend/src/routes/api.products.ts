import { createFileRoute } from '@tanstack/react-router'
import { getPublicProducts } from '../server/orders'

export const Route = createFileRoute('/api/products')({
  server: {
    handlers: {
      GET: async () => {
        try {
          return Response.json({ products: await getPublicProducts() }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Product list is temporarily unavailable' }, { status: 503 })
        }
      },
    },
  },
})
