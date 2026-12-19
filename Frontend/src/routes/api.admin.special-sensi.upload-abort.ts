import { createFileRoute } from '@tanstack/react-router'
import { isAdminRequest } from '../server/orders'
import { cancelSpecialSensiUpload } from '../server/storage'

function isAllowedAdminOrigin(value: string | null) {
  if (!value) return false
  try {
    const origin = new URL(value)
    return (origin.protocol === 'https:' && (origin.hostname === 'ff-sensi-web.vercel.app' || origin.hostname.endsWith('.vercel.app')))
      || (origin.protocol === 'http:' && origin.hostname === 'localhost' && origin.port === '3000')
  } catch { return false }
}

export const Route = createFileRoute('/api/admin/special-sensi/upload-abort')({
  server: { handlers: { POST: async ({ request }) => {
    if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
    if (!isAllowedAdminOrigin(request.headers.get('origin'))) return Response.json({ error: 'Upload origin is not allowed' }, { status: 403 })
    try {
      const body = await request.json() as { sessionId?: unknown }
      if (typeof body.sessionId !== 'string') return Response.json({ error: 'Invalid upload session' }, { status: 400 })
      await cancelSpecialSensiUpload(body.sessionId)
      return Response.json({ aborted: true }, { headers: { 'cache-control': 'no-store' } })
    } catch {
      return Response.json({ error: 'Could not clean up the incomplete upload' }, { status: 503 })
    }
  } } },
})
