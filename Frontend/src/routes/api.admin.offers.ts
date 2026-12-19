import { createFileRoute } from '@tanstack/react-router'
import { getAdminSpecialOffers, isAdminRequest, removeSpecialOffer, saveSpecialOffer } from '../server/orders'

export const Route = createFileRoute('/api/admin/offers')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          return Response.json({ offers: await getAdminSpecialOffers() }, { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ error: 'Could not load special offers' }, { status: 503 })
        }
      },
      POST: async ({ request }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const body = await request.formData()
          const action = String(body.get('action') ?? '')
          const idValue = body.get('id')
          if (action === 'remove' && typeof idValue === 'string') {
            const removed = await removeSpecialOffer(idValue)
            return removed ? Response.json({ removed: true }) : Response.json({ error: 'Offer not found' }, { status: 404 })
          }
          const title = body.get('title')
          const productUrl = body.get('productUrl')
          const platformFeeInr = Number(body.get('platformFeeInr'))
          const imageValue = body.get('image')
          if (action !== 'save'
            || typeof title !== 'string'
            || typeof productUrl !== 'string'
            || !Number.isInteger(platformFeeInr)
            || (idValue !== null && typeof idValue !== 'string')
            || (imageValue !== null && typeof imageValue === 'string')
            || !['true', 'false'].includes(String(body.get('isAvailable')))) {
            return Response.json({ error: 'Enter a name, Flipkart link, product screenshot, and platform fee' }, { status: 400 })
          }
          const offer = await saveSpecialOffer({
            ...(typeof idValue === 'string' ? { id: idValue } : {}),
            title,
            productUrl,
            ...(imageValue instanceof File ? { imageBytes: Buffer.from(await imageValue.arrayBuffer()), imageContentType: imageValue.type } : {}),
            platformFeeInr,
            isAvailable: body.get('isAvailable') === 'true',
          })
          return offer ? Response.json({ offer }) : Response.json({ error: 'Offer not found' }, { status: 404 })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not save this offer'
          const isValidation = /^(Product name|Enter a valid|Product link|Use an https|Links must|Platform fee|Invalid special offer|Upload a product screenshot|Upload a valid PNG|Choose an image)/.test(message)
          return Response.json({ error: message }, { status: isValidation ? 400 : 503 })
        }
      },
    },
  },
})
