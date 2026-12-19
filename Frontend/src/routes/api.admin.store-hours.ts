import { createFileRoute } from '@tanstack/react-router'
import { getStoreHoursConfig, isAdminRequest, updateStoreHoursConfig } from '../server/orders'

export const Route = createFileRoute('/api/admin/store-hours')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          return Response.json(await getStoreHoursConfig(), { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not load website hours' }, { status: 503 })
        }
      },
      POST: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const body = await request.json() as { opensAtMinute?: unknown; closesAtMinute?: unknown; manualMode?: unknown }
          if (typeof body.opensAtMinute !== 'number' || typeof body.closesAtMinute !== 'number'
            || !['scheduled', 'open', 'closed'].includes(String(body.manualMode))) {
            return Response.json({ error: 'Enter an opening and closing time' }, { status: 400 })
          }
          const settings = await updateStoreHoursConfig({
            opensAtMinute: body.opensAtMinute,
            closesAtMinute: body.closesAtMinute,
            manualMode: body.manualMode as 'scheduled' | 'open' | 'closed',
          })
          return Response.json({ settings }, { headers: { 'cache-control': 'no-store' } })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not save website hours'
          const status = message.startsWith('Set a valid') ? 400 : 503
          return Response.json({ error: message }, { status })
        }
      },
    },
  },
})
