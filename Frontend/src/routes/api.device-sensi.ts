import { createFileRoute } from '@tanstack/react-router'
import { getDeviceSensiProducts } from '../server/orders'

export const Route = createFileRoute('/api/device-sensi')({
  server: { handlers: { GET: async () => {
    try {
      return Response.json({ products: await getDeviceSensiProducts() }, { headers: { 'cache-control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=120' } })
    } catch { return Response.json({ error: 'Device guides are temporarily unavailable' }, { status: 503 }) }
  } } },
})
