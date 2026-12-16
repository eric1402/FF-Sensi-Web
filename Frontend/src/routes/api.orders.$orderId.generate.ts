import { createFileRoute } from '@tanstack/react-router'
import { generateDeviceSensi } from '../server/generator'
import { getOrderForCustomer, isDeviceProfile, saveGeneratedProfile } from '../server/orders'

export const Route = createFileRoute('/api/orders/$orderId/generate')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
        if (token.length < 40) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const order = await getOrderForCustomer(params.orderId, token)
          if (!order) return Response.json({ error: 'Order not found' }, { status: 404 })
          if (order.status !== 'paid' || order.product !== 'generator') {
            return Response.json({ error: 'Payment approval is required before generation' }, { status: 403 })
          }
          if (order.generated_profile) {
            return Response.json({ profile: order.generated_profile }, { headers: { 'cache-control': 'no-store' } })
          }
          if (!isDeviceProfile(order.device_profile)) {
            return Response.json({ error: 'The saved device profile is invalid' }, { status: 409 })
          }
          const profile = await generateDeviceSensi(order.device_profile)
          const stored = await saveGeneratedProfile(params.orderId, profile)
          return Response.json({ profile: stored ?? profile }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Sensi generation is temporarily unavailable. Retry in a moment.' }, { status: 503 })
        }
      },
    },
  },
})
