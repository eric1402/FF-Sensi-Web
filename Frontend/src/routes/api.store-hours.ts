import { createFileRoute } from '@tanstack/react-router'
import { getStoreHoursStatus } from '../lib/storeHours'
import { getStoreHoursConfig } from '../server/orders'

export const Route = createFileRoute('/api/store-hours')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const settings = await getStoreHoursConfig()
          return Response.json(getStoreHoursStatus(new Date(), settings), {
            headers: { 'cache-control': 'no-store' },
          })
        } catch {
          return Response.json({ error: 'Could not load store hours' }, { status: 503 })
        }
      },
    },
  },
})
