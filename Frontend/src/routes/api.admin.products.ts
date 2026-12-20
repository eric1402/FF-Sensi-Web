import { createFileRoute } from '@tanstack/react-router'
import { createApkProduct, getAdminProducts, isAdminRequest } from '../server/orders'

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
      POST: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const product = await createApkProduct()
          return Response.json({ product }, { status: 201, headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not add an APK product' }, { status: 503 })
        }
      },
    },
  },
})
