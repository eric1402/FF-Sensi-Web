import { createFileRoute } from '@tanstack/react-router'
import { getAdminProducts, isAdminRequest } from '../server/orders'

export const Route = createFileRoute('/api/admin/products')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          return Response.json({ products: await getAdminProducts() }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not load products' }, { status: 503 })
        }
      },
    },
  },
})
