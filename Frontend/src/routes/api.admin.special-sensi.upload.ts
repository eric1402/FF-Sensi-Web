import { createFileRoute } from '@tanstack/react-router'
import { isAdminRequest } from '../server/orders'
import { createSpecialSensiUpload } from '../server/storage'

function isAllowedAdminOrigin(value: string | null) {
  if (!value) return false
  try {
    const origin = new URL(value)
    return origin.protocol === 'https:' && (origin.hostname === 'ff-sensi-web.vercel.app' || origin.hostname.endsWith('.vercel.app'))
      || origin.protocol === 'http:' && origin.hostname === 'localhost' && origin.port === '3000'
  } catch { return false }
}

export const Route = createFileRoute('/api/admin/special-sensi/upload')({
  server: { handlers: { POST: async ({ request }) => {
    if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
    if (!isAllowedAdminOrigin(request.headers.get('origin'))) return Response.json({ error: 'Upload origin is not allowed' }, { status: 403 })
    try {
      const body = await request.json() as { asset?: unknown; contentType?: unknown; size?: unknown }
      if ((body.asset !== 'pdf' && body.asset !== 'image' && body.asset !== 'apk') || typeof body.contentType !== 'string' || typeof body.size !== 'number') {
        return Response.json({ error: 'Choose a valid PDF, image, or APK file' }, { status: 400 })
      }
      const upload = await createSpecialSensiUpload({ asset: body.asset, contentType: body.contentType, size: body.size })
      return Response.json(upload, { headers: { 'cache-control': 'no-store' } })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not prepare secure file upload'
      const validation = /^(PDF|Sensi screenshot|APK|Choose|This file)/.test(message)
      if (!validation) {
        const details = error as { name?: string; Code?: string; code?: string; $metadata?: { httpStatusCode?: number } }
        console.error('Special Sensi upload ticket failed', {
          name: details.name ?? 'UnknownError',
          code: details.Code ?? details.code ?? 'unknown',
          status: details.$metadata?.httpStatusCode ?? null,
        })
      }
      return Response.json({ error: validation ? message : 'Could not connect to secure file storage. Try again shortly.' }, { status: validation ? 400 : 503 })
    }
  } } },
})
