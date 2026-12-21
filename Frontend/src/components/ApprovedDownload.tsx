import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'

// Keep the browser on the order page while the browser streams the attachment.
// A manual button remains available when a browser blocks automatic downloads.
export function ApprovedDownload({ orderId, accessToken, isApk = false }: { orderId: string; accessToken: string; isApk?: boolean }) {
  const form = useRef<HTMLFormElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [started, setStarted] = useState(false)
  const [error, setError] = useState('')
  const frameName = `sensistore-download-${orderId}`

  useEffect(() => {
    if (!accessToken) return
    const key = `sensistore:download-started:${orderId}`
    try {
      const previous = Number(sessionStorage.getItem(key) || 0)
      if (Date.now() - previous < 60_000) { setStarted(true); return }
      sessionStorage.setItem(key, String(Date.now()))
    } catch { /* Download can still start without browser storage. */ }
    form.current?.requestSubmit()
  }, [orderId, accessToken])

  return <div className="mt-4">
    <iframe ref={frame} name={frameName} title="File download" hidden onLoad={() => {
      try {
        const text = frame.current?.contentDocument?.body?.textContent?.trim()
        if (text?.startsWith('{')) {
          const body = JSON.parse(text) as { error?: string }
          setError(body.error || 'Download could not start. Please retry.')
        }
      } catch { /* An attachment does not normally navigate the frame. */ }
    }} />
    <form ref={form} method="post" target={frameName} action={`/api/orders/${encodeURIComponent(orderId)}/download`} onSubmit={() => { setStarted(true); setError('') }}>
      <input type="hidden" name="accessToken" value={accessToken} />
      <button type="submit" disabled={!accessToken} className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-6 py-3 text-sm font-bold text-white hover:bg-[#ff2e4c] disabled:opacity-50">
        <Download className="h-4 w-4" /> Download {isApk ? 'APK' : 'file'}{started ? ' again' : ''}
      </button>
    </form>
    <p role="status" className="mt-2 text-xs text-zinc-300">{started ? 'Download requested. Check your browser downloads; tap the button if it did not start.' : 'Your download will start automatically.'}</p>
    {error ? <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p> : null}
  </div>
}
