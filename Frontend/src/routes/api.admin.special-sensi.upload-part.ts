import { createFileRoute } from '@tanstack/react-router'
import { isAdminRequest } from '../server/orders'
import { uploadSpecialSensiChunk } from '../server/storage'

function isAllowedAdminOrigin(value: string | null) {
  if (!value) return false
  try {
    const origin = new URL(value)
    return (origin.protocol === 'https:' && (origin.hostname === 'ff-sensi-web.vercel.app' || origin.hostname.endsWith('.vercel.app')))
      || (origin.protocol === 'http:' && origin.hostname === 'localhost' && origin.port === '3000')
  } catch { return false }
}

export const Route = createFileRoute('/api/admin/special-sensi/upload-part')({
  server: { handlers: { PUT: async ({ request }) => {
    if (!isAdminRequest(request)) return Response.json({ error: 'Not authorized' }, { status: 401 })
    if (!isAllowedAdminOrigin(request.headers.get('origin'))) return Response.json({ error: 'Upload origin is not allowed' }, { status: 403 })
    const length = Number(request.headers.get('content-length') ?? 0)
    if (length > 3 * 1024 * 1024) return Response.json({ error: 'Upload chunk is too large' }, { status: 413 })
    try {
      const sessionId = request.headers.get('x-special-sensi-session') ?? ''
      const partNumber = Number(request.headers.get('x-special-sensi-part'))
      const bytes = new Uint8Array(await request.arrayBuffer())
      await uploadSpecialSensiChunk(sessionId, partNumber, bytes)
      return Response.json({ uploaded: true }, { headers: { 'cache-control': 'no-store' } })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not store this upload chunk'
      const validation = /^(Invalid|Upload chunk)/.test(message)
      return Response.json({ error: validation ? message : 'Could not store this upload chunk. Retry the upload.' }, { status: validation ? 400 : 503 })
    }
  } } },
})
