import { createFileRoute } from '@tanstack/react-router'
import { isAdminRequest } from '../server/orders'
import { sealAdminOrdersQuery } from '../server/realtime'

export const Route = createFileRoute('/api/admin/orders/live')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          return Response.json(await sealAdminOrdersQuery(), { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Neon Realtime is not ready' }, { status: 503 })
        }
      },
    },
  },
})
