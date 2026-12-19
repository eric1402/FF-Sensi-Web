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

  useEffect(() => setToken(readOrderSession(orderId)?.accessToken ?? ''), [orderId])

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
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">Tap below to start the file download directly in your browser.</p>
            <form method="post" action={`/api/orders/${encodeURIComponent(orderId)}/download`}>
              <input type="hidden" name="accessToken" value={token} />
              <button
                type="submit"
                disabled={!token}
                className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-7 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#ff2e4c] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download PDF
              </button>
            </form>
            {!token ? <p className="mt-4 text-xs text-rose-300">This browser does not have the private order link. Return to the payment page in the same browser.</p> : null}
            <p className="mt-3 text-xs text-zinc-500">If your phone asks where to save it, choose Downloads. You can tap the button again if the download is interrupted.</p>
          </section>
        </div>
      </main>
      <Footer onOpenPolicy={(policy: PolicyDocument) => { window.alert(POLICIES[policy.id].title) }} />
    </div>
  )
}
