import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { ArrowLeft, CheckCircle2, Download } from 'lucide-react'
import { Navbar } from '../components/Navbar'
import { Footer } from '../components/Footer'
import { POLICIES, type PolicyDocument } from '../data/sensistore'
import { readOrderSession } from '../lib/orderSession'

export const Route = createFileRoute('/download/$orderId')({ component: DownloadPage })

function DownloadPage() {
  const { orderId } = Route.useParams()
  const [token, setToken] = useState('')
  const [order, setOrder] = useState<{ product?: string; productTitle?: string; status?: string } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const accessToken = readOrderSession(orderId)?.accessToken ?? ''
    setToken(accessToken)
    if (!accessToken) return
    void fetch(`/api/orders/${encodeURIComponent(orderId)}`, { headers: { authorization: `Bearer ${accessToken}` }, cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json() as { product?: string; productTitle?: string; status?: string; error?: string }
        if (!response.ok) throw new Error(body.error || 'Could not load this order')
        setOrder(body)
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load this order'))
  }, [orderId])

  const isApk = order?.product === 'apk-app' || order?.product?.startsWith('apk-')
  const productTitle = order?.productTitle || (order?.product === 'special-sensi' ? 'Special Device Sensi' : order?.product === 'brazilian' ? 'Brazilian Sensi Pack' : 'Your purchase')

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
            <p className={`font-mono-code mt-4 text-xs font-semibold tracking-widest uppercase ${order?.status === 'paid' ? 'text-emerald-300' : 'text-amber-200'}`}>{order?.status === 'paid' ? 'Payment approved' : 'Order status'}</p>
            <h1 className="font-display mt-2 text-2xl font-bold text-white sm:text-3xl">{order?.status === 'paid' ? `${productTitle} is ready` : 'This order is not ready yet'}</h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">Tap below to start the {isApk ? 'APK' : 'file'} download directly in your browser.</p>
            <form method="post" action={`/api/orders/${encodeURIComponent(orderId)}/download`}>
              <input type="hidden" name="accessToken" value={token} />
              <button
                type="submit"
                disabled={!token || order?.status !== 'paid'}
                className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-7 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#ff2e4c] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download {isApk ? 'APK' : 'file'}
              </button>
            </form>
            {error ? <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p> : null}
            {!token ? <p className="mt-4 text-xs text-rose-300">This browser does not have the private order link. Return to the payment page in the same browser.</p> : null}
            {order && order.status !== 'paid' ? <p className="mt-4 text-xs text-amber-200">Your store owner has not approved this order yet. Return here after approval.</p> : null}
            <p className="mt-3 text-xs text-zinc-500">If your phone asks where to save it, choose Downloads. You can tap the button again if the download is interrupted.</p>
          </section>
        </div>
      </main>
      <Footer onOpenPolicy={(policy: PolicyDocument) => { window.alert(POLICIES[policy.id].title) }} />
    </div>
  )
}
