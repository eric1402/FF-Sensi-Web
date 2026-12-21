import { createFileRoute } from '@tanstack/react-router'
import { downloadResponse } from '../server/downloads'

export const Route = createFileRoute('/api/orders/$orderId/download')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
        return downloadResponse(params.orderId, token)
      },
      POST: async ({ request, params }) => {
        let token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
        if (!token) {
          try {
            token = String((await request.formData()).get('accessToken') ?? '')
          } catch {
            return Response.json({ error: 'Not authorized' }, { status: 401 })
          }
        }
        return downloadResponse(params.orderId, token)
      },
    },
  },
})
