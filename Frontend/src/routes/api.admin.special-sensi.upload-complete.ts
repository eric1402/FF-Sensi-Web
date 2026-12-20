import { createFileRoute } from '@tanstack/react-router'
import { isAdminRequest } from '../server/orders'
import { finishSpecialSensiUpload } from '../server/storage'

function isAllowedAdminOrigin(value: string | null) {
  if (!value) return false
  try {
    const origin = new URL(value)
    return (origin.protocol === 'https:' && (origin.hostname === 'ff-sensi-web.vercel.app' || origin.hostname.endsWith('.vercel.app')))
      || (origin.protocol === 'http:' && origin.hostname === 'localhost' && origin.port === '3000')
  } catch { return false }
}

export const Route = createFileRoute('/api/admin/special-sensi/upload-complete')({
  server: { handlers: { POST: async ({ request }) => {
    if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
    if (!isAllowedAdminOrigin(request.headers.get('origin'))) return Response.json({ error: 'Upload origin is not allowed' }, { status: 403 })
    try {
      const body = await request.json() as { sessionId?: unknown; asset?: unknown; contentType?: unknown; size?: unknown; productId?: unknown }
      if (typeof body.sessionId !== 'string' || (body.asset !== 'pdf' && body.asset !== 'image' && body.asset !== 'apk')
        || typeof body.contentType !== 'string' || typeof body.size !== 'number'
        || ((body.asset === 'apk' || body.asset === 'pdf') && typeof body.productId !== 'string')) {
        return Response.json({ error: 'Upload details are missing; please retry' }, { status: 400 })
      }
      const key = await finishSpecialSensiUpload({ sessionId: body.sessionId, asset: body.asset, contentType: body.contentType, size: body.size, ...(typeof body.productId === 'string' ? { productId: body.productId } : {}) })
      return Response.json({ key }, { headers: { 'cache-control': 'no-store' } })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not finish the file upload'
      const validation = /^(PDF|Sensi screenshot|APK|Choose|Invalid|An upload chunk|This file)/.test(message)
      return Response.json({ error: validation ? message : 'Could not finish the file upload. Please retry.' }, { status: validation ? 400 : 503 })
    }
  } } },
})
