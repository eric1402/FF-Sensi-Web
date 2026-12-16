import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { ArrowLeft, CheckCircle2, Download, LoaderCircle } from 'lucide-react'
import { Navbar } from '../components/Navbar'
import { Footer } from '../components/Footer'
import { POLICIES, type PolicyDocument } from '../data/sensistore'
import { readOrderSession } from '../lib/orderSession'

export const Route = createFileRoute('/download/$orderId')({ component: DownloadPage })

function DownloadPage() {
  const { orderId } = Route.useParams()
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState(false)

  useEffect(() => setToken(readOrderSession(orderId)?.accessToken ?? ''), [orderId])

  const downloadPack = async () => {
    if (!token || downloading) return
    setDownloading(true)
    setError('')
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/download`, {
        headers: { authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      if (!response.ok) throw new Error('This order is not approved or the download is unavailable.')
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'Brazilian-Sensi-Pack.pdf'
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Download failed. Try again.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#060608] text-[#f8fafc]">
      <Navbar />
      <main id="main-content" className="crimson-grid-bg min-h-[70vh] py-12 sm:py-20">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
          <a href="/" className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to store
          </a>
          <section className="surface-card mt-8 rounded-2xl p-6 text-center sm:p-9">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" aria-hidden="true" />
            <p className="font-mono-code mt-4 text-xs font-semibold tracking-widest text-emerald-300 uppercase">Payment approved</p>
            <h1 className="font-display mt-2 text-2xl font-bold text-white sm:text-3xl">Your Brazilian Sensi Pack is ready</h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">Tap below to download the PDF to your device.</p>
            <button
              type="button"
              onClick={() => void downloadPack()}
              disabled={!token || downloading}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-7 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#ff2e4c] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {downloading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
              {downloading ? 'Preparing download…' : 'Download PDF'}
            </button>
            {!token ? <p className="mt-4 text-xs text-rose-300">This browser does not have the private order link. Return to the payment page in the same browser.</p> : null}
            {error ? <p role="alert" className="mt-4 text-xs text-rose-300">{error}</p> : null}
          </section>
        </div>
      </main>
      <Footer onOpenPolicy={(policy: PolicyDocument) => { window.alert(POLICIES[policy.id].title) }} />
    </div>
  )
}
