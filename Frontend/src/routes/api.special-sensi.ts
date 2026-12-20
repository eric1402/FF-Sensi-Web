import { createFileRoute } from '@tanstack/react-router'
import { getPublicSpecialSensi } from '../server/orders'

export const Route = createFileRoute('/api/special-sensi')({
  server: { handlers: { GET: async () => {
    try {
      const products = await getPublicSpecialSensi()
      return Response.json({ products, product: products[0] ?? null }, { headers: { 'cache-control': 'public, max-age=5, s-maxage=10, stale-while-revalidate=30' } })
    }
    catch { return Response.json({ error: 'Special Sensi is temporarily unavailable' }, { status: 503 }) }
  } } },
})
