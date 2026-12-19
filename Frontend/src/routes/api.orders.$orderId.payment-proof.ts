import { createFileRoute } from '@tanstack/react-router'
import { beginPaymentProofReview, getPaymentProofUploadContext } from '../server/orders'
import { uploadPaymentProof } from '../server/storage'

export const Route = createFileRoute('/api/orders/$orderId/payment-proof')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
        if (token.length < 40) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const context = await getPaymentProofUploadContext(params.orderId, token)
          if (!context) return Response.json({ error: 'Order not found' }, { status: 404 })
          if (context.status !== 'pending') return Response.json({ error: 'This order is no longer waiting for payment review' }, { status: 409 })
          if (context.payment_proof_status === 'manual_review') return Response.json({ error: 'Screenshot received. Please wait for the store owner to review it.' }, { status: 409 })
          if (Number(context.payment_proof_attempts) >= 3) return Response.json({ error: 'Screenshot upload limit reached. Please contact the store owner.' }, { status: 429 })
          const form = await request.formData()
          const file = form.get('proof')
          if (!(file instanceof File)) return Response.json({ error: 'Choose your UPI payment screenshot' }, { status: 400 })
          if (file.size > 4 * 1024 * 1024) return Response.json({ error: 'Choose a screenshot up to 4 MB' }, { status: 413 })
          const contentType = file.type.toLowerCase()
          if (!['image/png', 'image/jpeg', 'image/webp'].includes(contentType)) {
            return Response.json({ error: 'Upload a PNG, JPEG, or WebP screenshot' }, { status: 415 })
          }
          const bytes = Buffer.from(await file.arrayBuffer())
          const key = await uploadPaymentProof(params.orderId, bytes, contentType)
          const saved = await beginPaymentProofReview(params.orderId, token, key, contentType)
          if (!saved) return Response.json({ error: 'Order changed or screenshot upload limit reached. Check the order, then contact the store if needed.' }, { status: 409 })
          return Response.json({
            proofStatus: 'manual_review',
            proofReason: 'Screenshot received. The store owner will review it manually.',
            uploadedAt: saved.payment_proof_uploaded_at,
          }, { headers: { 'cache-control': 'no-store' } })
        } catch (error) {
          const message = error instanceof Error ? error.message : ''
          if (/duplicate key|unique constraint/i.test(message)) return Response.json({ error: 'This UPI reference was already submitted for another order.' }, { status: 409 })
          return Response.json({ error: 'Could not save the screenshot. Check the file and try again.' }, { status: 503 })
        }
      },
    },
  },
})
