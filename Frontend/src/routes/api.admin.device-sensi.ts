import { createFileRoute } from '@tanstack/react-router'
import { getDeviceSensiProducts, isAdminRequest, saveDeviceSensiProduct } from '../server/orders'

export const Route = createFileRoute('/api/admin/device-sensi')({
  server: { handlers: {
    GET: async ({ request }) => {
      if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
      try { return Response.json({ products: await getDeviceSensiProducts(true) }, { headers: { 'cache-control': 'no-store' } }) }
      catch { return Response.json({ error: 'Could not load device guides' }, { status: 503 }) }
    },
    POST: async ({ request }) => {
      if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
      try {
        const body = await request.json() as Record<string, unknown>
        if (typeof body.id !== 'string' || typeof body.title !== 'string' || typeof body.deviceName !== 'string'
          || typeof body.description !== 'string' || typeof body.searchTerms !== 'string'
          || typeof body.priceInr !== 'number' || typeof body.isAvailable !== 'boolean') {
          return Response.json({ error: 'Enter the device card details and upload its files' }, { status: 400 })
        }
        const product = await saveDeviceSensiProduct({
          id: body.id, title: body.title, deviceName: body.deviceName, description: body.description,
          searchTerms: body.searchTerms, priceInr: body.priceInr, isAvailable: body.isAvailable,
          ...(typeof body.fileKey === 'string' ? { fileKey: body.fileKey } : typeof body.pdfKey === 'string' ? { fileKey: body.pdfKey } : {}),
          ...(typeof body.fileContentType === 'string' ? { fileContentType: body.fileContentType } : {}),
          ...(typeof body.imageKey === 'string' ? { imageKey: body.imageKey } : {}),
        })
        return Response.json({ product }, { headers: { 'cache-control': 'no-store' } })
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not save the device guide'
        const validation = /^(Invalid device|Title|Device name|Description|Price|Upload a|Invalid product|Uploaded product|Invalid Sensi|Uploaded Sensi)/.test(message)
        return Response.json({ error: validation ? message : 'Could not save the device guide. Try again.' }, { status: validation ? 400 : 503 })
      }
    },
  } },
})
