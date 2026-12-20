import { createFileRoute } from '@tanstack/react-router'
import { getAdminSpecialSensi, isAdminRequest, saveSpecialSensi } from '../server/orders'

export const Route = createFileRoute('/api/admin/special-sensi')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const products = await getAdminSpecialSensi()
          return Response.json({ products, product: products[0] ?? null }, { headers: { 'cache-control': 'no-store' } })
        } catch { return Response.json({ error: 'Could not load Special Sensi settings' }, { status: 503 }) }
      },
      POST: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const body = await request.json() as Record<string, unknown>
          if (typeof body.id !== 'string' || typeof body.title !== 'string' || typeof body.description !== 'string'
            || typeof body.priceInr !== 'number' || typeof body.isAvailable !== 'boolean'
            || (body.pdfKey !== undefined && typeof body.pdfKey !== 'string')
            || (body.imageKey !== undefined && typeof body.imageKey !== 'string')) {
            return Response.json({ error: 'Enter the card details and upload valid files' }, { status: 400 })
          }
          const product = await saveSpecialSensi({
            id: body.id,
            title: body.title,
            description: body.description,
            priceInr: body.priceInr,
            isAvailable: body.isAvailable,
            ...(typeof body.pdfKey === 'string' ? { pdfKey: body.pdfKey } : {}),
            ...(typeof body.imageKey === 'string' ? { imageKey: body.imageKey } : {}),
          })
          return Response.json({ product }, { headers: { 'cache-control': 'no-store' } })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not save Special Sensi'
          const validation = /^(Title|Description|Price|Invalid Special Sensi|Upload a Sensi|Upload a valid|Invalid Sensi|Uploaded Sensi|Choose a sensi)/.test(message)
          return Response.json({ error: message }, { status: validation ? 400 : 503 })
        }
      },
    },
  },
})
