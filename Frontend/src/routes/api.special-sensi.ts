import { createFileRoute } from '@tanstack/react-router'
import { getPublicSpecialSensi } from '../server/orders'

export const Route = createFileRoute('/api/special-sensi')({
  server: { handlers: { GET: async () => {
    try { return Response.json({ product: await getPublicSpecialSensi() }, { headers: { 'cache-control': 'no-store' } }) }
    catch { return Response.json({ error: 'Special Sensi is temporarily unavailable' }, { status: 503 }) }
  } } },
})
