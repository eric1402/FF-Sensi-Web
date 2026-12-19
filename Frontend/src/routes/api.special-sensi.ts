import { createFileRoute } from '@tanstack/react-router'
import { getPublicSpecialSensi } from '../server/orders'

export const Route = createFileRoute('/api/special-sensi')({
  server: { handlers: { GET: async () => {
    try { return Response.json({ product: await getPublicSpecialSensi() }, { headers: { 'cache-control': 'public, max-age=5, s-maxage=10, stale-while-revalidate=30' } }) }
    catch { return Response.json({ error: 'Special Sensi is temporarily unavailable' }, { status: 503 }) }
  } } },
})
