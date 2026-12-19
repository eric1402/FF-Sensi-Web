import { createFileRoute } from '@tanstack/react-router'
import { createOrder, isDeviceProfile, recoverRecentApprovedBrazilianOrder, type ProductId } from '../server/orders'

export const Route = createFileRoute('/api/orders')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json() as Record<string, unknown>
          if (typeof body.product !== 'string' || !/^[a-z0-9-]{2,48}$/.test(body.product)) {
            return Response.json({ error: 'Unknown product' }, { status: 400 })
          }
          if (typeof body.customerName !== 'string' || body.customerName.trim().length < 2 || body.customerName.trim().length > 80) {
            return Response.json({ error: 'Enter the payer name shown in your UPI transaction (2–80 characters)' }, { status: 400 })
          }
          if (typeof body.idempotencyKey !== 'string' || !/^[a-f0-9]{64}$/.test(body.idempotencyKey)) {
            return Response.json({ error: 'Please try again to start checkout' }, { status: 400 })
          }
          const product = body.product as ProductId
          const deviceProfile = body.deviceProfile
          if (product === 'generator' && !isDeviceProfile(deviceProfile)) {
            return Response.json({ error: 'Enter valid device details first' }, { status: 400 })
          }
          if (product === 'brazilian' && typeof body.recoveryOrderId === 'string' && typeof body.recoveryAccessToken === 'string') {
            const recovered = await recoverRecentApprovedBrazilianOrder({
              orderId: body.recoveryOrderId,
              accessToken: body.recoveryAccessToken,
              customerName: body.customerName,
            })
            if (recovered) return Response.json(recovered, { status: 200, headers: { 'cache-control': 'no-store' } })
          }
          const order = await createOrder({
            product,
            customerName: body.customerName,
            idempotencyKey: body.idempotencyKey,
            ...(product === 'generator' ? { deviceProfile: deviceProfile as Parameters<typeof createOrder>[0]['deviceProfile'] } : {}),
          })
          return Response.json(order, { status: 201, headers: { 'cache-control': 'no-store' } })
        } catch (error) {
          if (error instanceof Error && error.message.startsWith('Orders are closed.')) {
            return Response.json({ error: error.message }, { status: 403, headers: { 'cache-control': 'no-store' } })
          }
          if (error instanceof Error && error.message === 'Checkout request key is already used') {
            return Response.json({ error: 'This checkout was already used for a different order. Start again.' }, { status: 409 })
          }
          if (error instanceof Error && (error.message.startsWith('Enter the payer name') || error.message === 'Invalid checkout request key')) {
            return Response.json({ error: error.message }, { status: 400 })
          }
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
