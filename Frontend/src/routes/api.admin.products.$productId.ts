import { createFileRoute } from '@tanstack/react-router'
import { getStoreProductKind, isAdminRequest, updateStoreProduct } from '../server/orders'
import { uploadProductImage, uploadProductPdf, verifyProductFile } from '../server/storage'

export const Route = createFileRoute('/api/admin/products/$productId')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
        try {
          const form = await request.formData()
          const priceInr = Number(form.get('priceInr'))
          const isAvailable = form.get('isAvailable') === 'true'
          const title = String(form.get('title') ?? '')
          const file = form.get('pdf')
          const image = form.get('image')
          let pdfKey: string | undefined
          let imageKey: string | undefined
          let imageContentType: string | undefined
          let fileContentType: string | undefined
          let fileName: string | undefined
          if (file instanceof File && file.size > 0) {
            if (file.type !== 'application/pdf') return Response.json({ error: 'Choose a PDF file' }, { status: 400 })
            pdfKey = await uploadProductPdf(params.productId, Buffer.from(await file.arrayBuffer()))
            fileContentType = 'application/pdf'
            fileName = file.name
          }
          if (typeof form.get('pdfKey') === 'string' && form.get('pdfKey')) {
            pdfKey = String(form.get('pdfKey'))
            const kind = await getStoreProductKind(params.productId)
            if (!kind) return Response.json({ error: 'Product not found' }, { status: 404 })
            const verified = await verifyProductFile(params.productId, pdfKey, kind)
            fileContentType = verified.contentType
            fileName = String(form.get('fileName') ?? '')
          }
          if (image instanceof File && image.size > 0) {
            imageContentType = image.type
            imageKey = await uploadProductImage(params.productId, Buffer.from(await image.arrayBuffer()), imageContentType)
          }
          const product = await updateStoreProduct({ id: params.productId, title, priceInr, isAvailable, ...(pdfKey ? { pdfKey } : {}), ...(fileContentType ? { fileContentType } : {}), ...(fileName ? { fileName } : {}), ...(imageKey ? { imageKey, imageContentType } : {}) })
          if (!product) return Response.json({ error: 'Product not found' }, { status: 404 })
          return Response.json({ product }, { headers: { 'cache-control': 'no-store' } })
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : 'Could not update product'
          const status = message.startsWith('Price must') || message.includes('PDF') || message.includes('APK') || message.includes('image') || message.includes('Image') || message.includes('file') || message.includes('Title') || message.includes('product ID') ? 400 : 503
          return Response.json({ error: message }, { status })
        }
      },
    },
  },
})
