import { createFileRoute } from '@tanstack/react-router'
import { getAdminPaymentProof, isAdminRequest } from '../server/orders'
import { getPaymentProofStream } from '../server/storage'

export const Route = createFileRoute('/api/admin/orders/$orderId/proof')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const proof = await getAdminPaymentProof(params.orderId)
          if (!proof) return Response.json({ error: 'Payment screenshot not found' }, { status: 404 })
          const file = await getPaymentProofStream(proof.key)
          return new Response(file.stream, {
            headers: {
              'content-type': file.contentType,
              'content-length': String(file.contentLength ?? ''),
              'cache-control': 'private, no-store',
              'x-content-type-options': 'nosniff',
              'content-security-policy': "default-src 'none'; sandbox",
            },
          })
        } catch {
          return Response.json({ error: 'Could not load payment screenshot' }, { status: 503 })
        }
      },
    },
  },
})
