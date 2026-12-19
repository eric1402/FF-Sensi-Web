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
      const body = await request.json() as { sessionId?: unknown; asset?: unknown; contentType?: unknown; size?: unknown }
      if (typeof body.sessionId !== 'string' || (body.asset !== 'pdf' && body.asset !== 'image')
        || typeof body.contentType !== 'string' || typeof body.size !== 'number') {
        return Response.json({ error: 'Upload details are missing; please retry' }, { status: 400 })
      }
      const key = await finishSpecialSensiUpload({ sessionId: body.sessionId, asset: body.asset, contentType: body.contentType, size: body.size })
      return Response.json({ key }, { headers: { 'cache-control': 'no-store' } })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not finish the file upload'
      const validation = /^(PDF|Sensi screenshot|Choose|Invalid|An upload chunk)/.test(message)
      return Response.json({ error: validation ? message : 'Could not finish the file upload. Please retry.' }, { status: validation ? 400 : 503 })
    }
  } } },
})
