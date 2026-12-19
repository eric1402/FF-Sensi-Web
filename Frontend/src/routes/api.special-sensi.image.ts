import { createFileRoute } from '@tanstack/react-router'
import { getSpecialSensiImage } from '../server/orders'
import { getSpecialSensiImageStream } from '../server/storage'

export const Route = createFileRoute('/api/special-sensi/image')({
  server: { handlers: { GET: async () => {
    try {
      const key = await getSpecialSensiImage()
      if (!key) return new Response('Not found', { status: 404 })
      const result = await getSpecialSensiImageStream(key)
      return new Response(result.stream, { headers: {
        'content-type': result.contentType,
        ...(result.contentLength ? { 'content-length': String(result.contentLength) } : {}),
        'cache-control': 'public, max-age=300, stale-while-revalidate=3600',
        'x-content-type-options': 'nosniff',
      } })
    } catch { return new Response('Image unavailable', { status: 503 }) }
  } } },
})
