import { createFileRoute } from '@tanstack/react-router'
import { authenticateAdminPassword } from '../server/orders'

export const Route = createFileRoute('/api/admin/login')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json() as { password?: unknown }
          if (typeof body.password !== 'string' || body.password.length > 128) {
            return Response.json({ error: 'Enter the admin password' }, { status: 400 })
          }
          const session = await authenticateAdminPassword(body.password, request)
          if (!session) return Response.json({ error: 'Password incorrect or login temporarily locked' }, { status: 401 })
          return Response.json({ session }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Admin login is temporarily unavailable' }, { status: 503 })
        }
      },
    },
  },
})
