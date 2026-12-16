import { useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { QRCodeSVG } from 'qrcode.react'
import { ArrowLeft, CheckCircle2, ExternalLink, LoaderCircle, Lock, Smartphone } from 'lucide-react'
import { Navbar } from '../components/Navbar'
import { Footer } from '../components/Footer'
import { readOrderSession, type OrderSession } from '../lib/orderSession'

export const Route = createFileRoute('/checkout/$orderId')({ component: CheckoutPage })

interface OrderSnapshot {
  id: string
  product: string
  productTitle?: string
  amount_inr: number
  status: 'pending' | 'paid' | 'rejected'
  generated_profile?: Record<string, unknown> | null
}

const sliderLabels: Record<string, string> = {
  general: 'General',
  redDot: 'Red Dot',
  scope2x: '2x Scope',
  scope4x: '4x Scope',
  sniper: 'Sniper Scope',
  freeLook: 'Free Look',
}

function CheckoutPage() {
  const { orderId } = Route.useParams()
  const [session, setSession] = useState<OrderSession | null>(null)
  const [order, setOrder] = useState<OrderSnapshot | null>(null)
  const [error, setError] = useState('')
  const [generationError, setGenerationError] = useState('')
  const [generating, setGenerating] = useState(false)
  const [generationRetry, setGenerationRetry] = useState(0)
  const generateStarted = useRef(false)
  const generationFailed = useRef(false)

  useEffect(() => setSession(readOrderSession(orderId)), [orderId])
  useEffect(() => {
    generateStarted.current = false
    generationFailed.current = false
    setGenerationError('')
  }, [orderId])

  useEffect(() => {
    if (!session) return
    let active = true
    const update = async () => {
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
          headers: { authorization: `Bearer ${session.accessToken}` },
          cache: 'no-store',
        })
        const body = await response.json() as OrderSnapshot & { error?: string }
        if (!response.ok) throw new Error(body.error || 'Could not check this order')
        if (!active) return
        setError('')
        setOrder(body)
        if (body.status === 'paid' && body.product !== 'generator') {
          window.location.replace(`/download/${encodeURIComponent(orderId)}`)
          return
        }
        if (body.status === 'paid' && body.product === 'generator' && !generateStarted.current && !generationFailed.current) {
          generateStarted.current = true
          setGenerating(true)
          setGenerationError('')
          try {
            const generated = await fetch(`/api/orders/${encodeURIComponent(orderId)}/generate`, {
              method: 'POST',
              headers: { authorization: `Bearer ${session.accessToken}` },
            })
            const result = await generated.json() as { profile?: Record<string, unknown>; error?: string }
            if (!generated.ok) throw new Error(result.error || 'Generation is temporarily unavailable')
            if (active) setOrder({ ...body, generated_profile: result.profile })
          } catch (reason) {
            generateStarted.current = false
            generationFailed.current = true
            if (active) setGenerationError(reason instanceof Error ? reason.message : 'Sensi generation is temporarily unavailable')
          }
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not check this order')
      } finally {
        if (active) setGenerating(false)
      }
    }

    void update()
    const timer = window.setInterval(() => void update(), 5_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [orderId, session, generationRetry])

  const generated = order?.generated_profile
  const isPaid = order?.status === 'paid'

  return (
    <div className="min-h-screen bg-[#060608] text-[#f8fafc]">
      <Navbar />
      <main id="main-content" className="crimson-grid-bg min-h-[70vh] py-10 sm:py-16">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <a href="/" className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to store
          </a>

          {!session ? (
            <section className="surface-card mt-8 rounded-2xl p-6 sm:p-8">
              <h1 className="font-display text-2xl font-bold">Order link unavailable</h1>
              <p className="mt-3 text-sm text-zinc-300">This browser does not have the private order link for this purchase. Start a new order from the store.</p>
            </section>
          ) : (
            <section className="surface-card mt-8 rounded-2xl p-6 sm:p-8">
              <span className="font-mono-code rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-rose-200">
                {session.productTitle ?? (session.product === 'generator' ? 'Device Sensi Generator' : 'Sensi PDF')}
              </span>
              <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold sm:text-3xl">Complete UPI payment</h1>
                  <p className="mt-2 text-sm text-zinc-300">Order {orderId}</p>
                </div>
                <p className="font-display text-3xl font-bold text-[#ff2e4c]">₹{session.amountInr}</p>
              </div>

              {isPaid ? (
                <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <p className="flex items-center gap-2 font-semibold text-emerald-200">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Payment approved
                  </p>
                  {session.product === 'generator' ? (
                    generated ? (
                      <div className="mt-4">
                        <p className="text-sm text-zinc-200">Your device sensitivity baseline is ready (0–200 scale).</p>
                        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {Object.entries(sliderLabels).map(([key, label]) => (
                            <div key={key} className="rounded-lg border border-white/10 bg-black/40 p-3">
                              <p className="text-xs text-zinc-400">{label}</p>
                              <p className="font-mono-code mt-1 text-xl font-bold text-white">{String(generated[key] ?? '—')}</p>
                            </div>
                          ))}
                        </div>
                        <p className="mt-4 text-xs leading-relaxed text-zinc-300">{String(generated.note ?? '')}</p>
                        <a className="mt-3 inline-block text-xs text-rose-200 underline" href={String(generated.patchUrl ?? 'https://ff.garena.com/en/news/')} target="_blank" rel="noreferrer">
                          Research source: {String(generated.patchVersion ?? 'latest official patch')}
                        </a>
                      </div>
                    ) : (
                      generationError ? (
                        <div className="mt-3 rounded-lg border border-amber-400/25 bg-amber-400/10 p-3">
                          <p role="alert" className="text-sm text-amber-100">{generationError}</p>
                          <button
                            type="button"
                            onClick={() => {
                              generateStarted.current = false
                              generationFailed.current = false
                              setGenerationError('')
                              setGenerationRetry((attempt) => attempt + 1)
                            }}
                            className="mt-3 rounded-lg border border-amber-200/30 px-3 py-2 text-xs font-semibold text-amber-50"
                          >
                            Retry generation
                          </button>
                        </div>
                      ) : (
                        <p className="mt-3 flex items-center gap-2 text-sm text-zinc-200">
                          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                          {generating ? 'AI is preparing your profile…' : 'Preparing your profile…'}
                        </p>
                      )
                    )
                  ) : (
                    <p className="mt-3 text-sm text-zinc-200">Opening your secure download page…</p>
                  )}
                </div>
              ) : order?.status === 'rejected' ? (
                <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
                  This payment was not approved. Please contact the store owner for help.
                </div>
              ) : (
                <>
                  <div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-100">
                    <p className="font-semibold">After you pay, keep this page open.</p>
                    <p className="mt-1">No UTR or screenshot is needed. The store owner will verify the payment and approve the order; this page updates automatically.</p>
                  </div>
                  <a
                    href={session.upiUrl}
                    className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-6 py-3.5 text-sm font-bold text-white shadow-[0_0_26px_rgba(225,29,72,0.35)] transition-colors hover:bg-[#ff2e4c]"
                  >
                    <Smartphone className="h-4 w-4" aria-hidden="true" />
                    Open UPI app and pay ₹{session.amountInr}
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </a>
                  <div className="mx-auto mt-6 hidden w-fit rounded-xl bg-white p-3 sm:block">
                    <QRCodeSVG value={session.upiUrl} size={188} level="H" includeMargin />
                  </div>
                  <p className="mt-2 hidden text-center text-xs text-zinc-500 sm:block">Scan with a UPI app on another device.</p>
                  <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-zinc-400">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Order stays locked until the owner approves payment.
                  </p>
                  {error ? <p role="status" className="mt-4 text-center text-xs text-amber-200">{error}</p> : null}
                </>
              )}
            </section>
          )}
        </div>
      </main>
      <Footer onOpenPolicy={() => undefined} />
    </div>
  )
}
