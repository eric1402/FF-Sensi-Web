import { createFileRoute } from '@tanstack/react-router'
import { createOrder, isDeviceProfile, type ProductId } from '../server/orders'

export const Route = createFileRoute('/api/orders')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json() as Record<string, unknown>
          if (typeof body.product !== 'string' || !/^[a-z0-9-]{2,48}$/.test(body.product)) {
            return Response.json({ error: 'Unknown product' }, { status: 400 })
          }
          const product = body.product as ProductId
          const deviceProfile = body.deviceProfile
          if (product === 'generator' && !isDeviceProfile(deviceProfile)) {
            return Response.json({ error: 'Enter valid device details first' }, { status: 400 })
          }
          const order = await createOrder({
            product,
            ...(product === 'generator' ? { deviceProfile: deviceProfile as Parameters<typeof createOrder>[0]['deviceProfile'] } : {}),
          })
          return Response.json(order, { status: 201, headers: { 'cache-control': 'no-store' } })
        } catch (error) {
          if (error instanceof Error && error.message === 'DATABASE_URL is not configured') {
            return Response.json({ error: 'Payment setup incomplete: add DATABASE_URL to the server environment.' }, { status: 503 })
          }
          if (error instanceof Error && error.message === 'UPI_VPA is not configured correctly') {
            return Response.json({ error: 'Payment setup incomplete: add a valid UPI_VPA to the server environment.' }, { status: 503 })
          }
          return Response.json({ error: 'Could not start payment. Try again shortly.' }, { status: 503 })
        }
      },
    },
  },
})
