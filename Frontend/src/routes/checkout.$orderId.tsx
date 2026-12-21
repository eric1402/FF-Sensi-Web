import { useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { QRCodeSVG } from 'qrcode.react'
import { ArrowLeft, CheckCircle2, Download, ExternalLink, LoaderCircle, Lock, Smartphone, Upload } from 'lucide-react'
import { Navbar } from '../components/Navbar'
import { Footer } from '../components/Footer'
import { ApprovedDownload } from '../components/ApprovedDownload'
import { readOrderSession, type OrderSession } from '../lib/orderSession'

export const Route = createFileRoute('/checkout/$orderId')({ component: CheckoutPage })

interface OrderSnapshot {
  id: string
  product: string
  productTitle?: string
  amount_inr: number
  status: 'pending' | 'paid' | 'rejected'
  redirectUrl?: string
  generated_profile?: Record<string, unknown> | null
  has_payment_proof?: boolean
  payment_proof_status?: 'manual_review' | 'checking' | 'passed' | 'flagged' | 'error' | null
  payment_proof_reason?: string | null
  payment_proof_uploaded_at?: string | null
  payment_proof_attempts?: number
  payment_reference?: string | null
}

const sliderLabels: Record<string, string> = {
  general: 'General',
  redDot: 'Red Dot',
  scope2x: '2x Scope',
  scope4x: '4x Scope',
  sniper: 'Sniper Scope',
  freeLook: 'Free Look',
}

async function compressProofForUpload(file: File) {
  if (file.size < 1_200_000 || !('createImageBitmap' in window)) return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) { bitmap.close(); return file }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const compressed = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84))
    if (!compressed || compressed.size >= file.size) return file
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'payment-screenshot'
    return new File([compressed], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified })
  } catch { return file }
}

function CheckoutPage() {
  const { orderId } = Route.useParams()
  const [session, setSession] = useState<OrderSession | null>(null)
  const [order, setOrder] = useState<OrderSnapshot | null>(null)
  const [error, setError] = useState('')
  const [generationError, setGenerationError] = useState('')
  const [generating, setGenerating] = useState(false)
  const [generationRetry, setGenerationRetry] = useState(0)
  const [qrDownloadError, setQrDownloadError] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofUploading, setProofUploading] = useState(false)
  const [proofMessage, setProofMessage] = useState('')
  const [proofError, setProofError] = useState('')
  const [offerRedirectUrl, setOfferRedirectUrl] = useState('')
  const [countdownNow, setCountdownNow] = useState(Date.now())
  const [upiLaunched, setUpiLaunched] = useState(() => typeof window !== 'undefined' && sessionStorage.getItem(`sensistore:upi-opened:${orderId}`) === '1')
  const qrRef = useRef<SVGSVGElement | null>(null)
  const generateStarted = useRef(false)
  const generationFailed = useRef(false)
  const offerRedirectStarted = useRef(false)

  useEffect(() => {
    setSession(readOrderSession(orderId))
    setUpiLaunched(sessionStorage.getItem(`sensistore:upi-opened:${orderId}`) === '1')
  }, [orderId])
  useEffect(() => {
    if (order?.status !== 'pending' || order.payment_proof_status !== 'manual_review' || !order.payment_proof_uploaded_at) return
    setCountdownNow(Date.now())
    const timer = window.setInterval(() => setCountdownNow(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [order?.id, order?.status, order?.payment_proof_status, order?.payment_proof_uploaded_at])
  useEffect(() => {
    generateStarted.current = false
    generationFailed.current = false
    offerRedirectStarted.current = false
    setOfferRedirectUrl('')
    setGenerationError('')
  }, [orderId])

  useEffect(() => {
    if (!session) return
    let active = true
    let updating = false
    let timer: number | undefined
    const update = async () => {
      if (updating) return
      updating = true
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
        if (body.status !== 'pending') {
          if (timer !== undefined) window.clearInterval(timer)
          sessionStorage.removeItem(`sensistore:upi-opened:${orderId}`)
          setUpiLaunched(false)
        }
        if (body.status === 'paid' && body.product.startsWith('offer-') && !offerRedirectStarted.current) {
          if (!body.redirectUrl) {
            setError('This approved offer has no Flipkart link. Please contact the store owner.')
          } else {
            const destination = new URL(body.redirectUrl)
            const host = destination.hostname.toLowerCase()
            if (destination.protocol === 'https:' && (host === 'flipkart.com' || host.endsWith('.flipkart.com') || host === 'fkrt.it')) {
              offerRedirectStarted.current = true
              setOfferRedirectUrl(destination.toString())
              const checkoutUrl = window.location.href
              window.location.replace(destination.toString())
              window.setTimeout(() => {
                if (document.visibilityState === 'visible' && window.location.href === checkoutUrl) {
                  setError('Flipkart did not open automatically. Tap “Open Flipkart” below.')
                }
              }, 2500)
              return
            }
            setError('This offer link is invalid. Please contact the store owner.')
          }
        }
        if (body.status === 'paid' && body.product !== 'generator') return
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
        updating = false
        if (active) setGenerating(false)
      }
    }

    void update()
    timer = window.setInterval(() => void update(), 4_000)
    return () => {
      active = false
      if (timer !== undefined) window.clearInterval(timer)
    }
  }, [orderId, session, generationRetry])

  const uploadProof = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!session || !proofFile) {
      setProofError('Choose a screenshot of the completed UPI payment first.')
      return
    }
    setProofUploading(true)
    setProofError('')
    setProofMessage('Uploading screenshot securely…')
    try {
      const optimizedProof = await compressProofForUpload(proofFile)
      const form = new FormData()
      form.set('proof', optimizedProof)
      const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/payment-proof`, {
        method: 'POST',
        headers: { authorization: `Bearer ${session.accessToken}` },
        body: form,
      })
      const result = await response.json() as { proofStatus?: string; proofReason?: string; error?: string }
      if (!response.ok) throw new Error(result.error || 'Could not upload screenshot')
      setProofMessage(result.proofReason || 'Screenshot received')
      setProofFile(null)
      const input = document.getElementById('payment-proof-file') as HTMLInputElement | null
      if (input) input.value = ''
      const status = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        headers: { authorization: `Bearer ${session.accessToken}` }, cache: 'no-store',
      })
      if (status.ok) setOrder(await status.json() as OrderSnapshot)
    } catch (reason) {
      setProofError(reason instanceof Error ? reason.message : 'Could not upload screenshot')
      setProofMessage('')
    } finally {
      setProofUploading(false)
    }
  }

  const generated = order?.generated_profile
  const isPaid = order?.status === 'paid'
  const proofElapsed = order?.payment_proof_uploaded_at ? Math.max(0, countdownNow - new Date(order.payment_proof_uploaded_at).getTime()) : 0
  const tenMinuteWait = Math.max(0, 10 * 60_000 - proofElapsed)
  const autoRejectWait = Math.max(0, 15 * 60_000 - proofElapsed)
  const formatCountdown = (milliseconds: number) => {
    const seconds = Math.ceil(milliseconds / 1_000)
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  }

  const downloadPaymentQr = () => {
    const svg = qrRef.current
    if (!svg) return
    setQrDownloadError('')
    const svgBlob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' })
    const svgUrl = URL.createObjectURL(svgBlob)
    const image = new Image()
    image.onload = () => {
      const viewBox = svg.viewBox.baseVal
      const scale = 3
      const canvas = document.createElement('canvas')
      canvas.width = (viewBox.width || 240) * scale
      canvas.height = (viewBox.height || 240) * scale
      const context = canvas.getContext('2d')
      if (!context) {
        URL.revokeObjectURL(svgUrl)
        setQrDownloadError('Could not prepare the QR image. Press and hold the QR to save it.')
        return
      }
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((png) => {
        URL.revokeObjectURL(svgUrl)
        if (!png) {
          setQrDownloadError('Could not prepare the QR image. Press and hold the QR to save it.')
          return
        }
        const pngUrl = URL.createObjectURL(png)
        const link = document.createElement('a')
        link.href = pngUrl
        link.download = `SensiStore-${orderId}-UPI.png`
        document.body.append(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(pngUrl), 1000)
      }, 'image/png')
    }
    image.onerror = () => {
      URL.revokeObjectURL(svgUrl)
      setQrDownloadError('Could not prepare the QR image. Press and hold the QR to save it.')
    }
    image.src = svgUrl
  }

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
                  {session.product.startsWith('offer-') ? (
                    <div className="mt-4">
                      <p className="text-sm text-zinc-200">Your platform fee is approved. Opening your Flipkart product…</p>
                      {offerRedirectUrl ? <a href={offerRedirectUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-600">Open Flipkart <ExternalLink className="h-4 w-4" aria-hidden="true" /></a> : null}
                      {error ? <p role="status" className="mt-2 text-xs text-amber-200">{error}</p> : null}
                    </div>
                  ) : session.product === 'generator' ? (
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
                    <ApprovedDownload orderId={orderId} accessToken={session.accessToken} isApk={session.product === 'apk-app' || session.product.startsWith('apk-')} />
                  )}
                </div>
              ) : order?.status === 'rejected' ? (
                <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
                  This payment was not approved. Please contact the store owner for help.
                </div>
              ) : (
                <>
                  <div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-100">
                    <p className="font-semibold">After paying, return here and upload the payment success screenshot.</p>
                    <p className="mt-1">Screenshot is required before the store owner can approve. The screenshot is reviewed by the store owner; it is never approved automatically. Keep this page open for live updates.</p>
                  </div>
                  <form onSubmit={(event) => void uploadProof(event)} className="mt-4 max-w-2xl rounded-xl border border-rose-400/50 bg-gradient-to-br from-rose-500/[0.14] via-[#111116] to-[#111116] p-3.5 shadow-[0_0_24px_rgba(244,63,94,0.12)] sm:p-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-300/30 bg-rose-500/15 text-rose-200">
                        <Upload className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-rose-200">Required · Step 2</p>
                        <label htmlFor="payment-proof-file" className="mt-0.5 block text-sm font-bold text-white">Upload payment screenshot</label>
                        <p className="mt-0.5 text-[11px] text-zinc-400">Success screen showing ₹{session.amountInr} · max 4 MB</p>
                      </div>
                    </div>
                    {order?.has_payment_proof && order.payment_proof_status === 'manual_review' ? (
                      <div className="mt-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2.5 text-xs text-emerald-100">
                        Your screenshot is with the store owner for manual review. It has not been approved yet.
                        <p className="mt-1.5 font-semibold text-emerald-50">
                          {tenMinuteWait > 0 ? `Please wait up to 10 minutes · ${formatCountdown(tenMinuteWait)}` : autoRejectWait > 0 ? `Still waiting? Final review window · auto-reject in ${formatCountdown(autoRejectWait)}` : 'Review window ended · updating order status…'}
                        </p>
                      </div>
                    ) : (
                      <>
                        <input id="payment-proof-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { setProofFile(event.target.files?.[0] ?? null); setProofError(''); setProofMessage('') }} className="mt-3 block w-full cursor-pointer rounded-lg border border-white/10 bg-black/30 p-2 text-xs text-zinc-300 file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-2.5 file:py-1.5 file:font-semibold file:text-white" />
                        <button type="submit" disabled={!proofFile || proofUploading || (order?.payment_proof_attempts ?? 0) >= 3} className="mt-2 inline-flex min-h-10 w-full justify-center items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-[0_0_16px_rgba(225,29,72,0.25)] transition-colors hover:bg-rose-500 disabled:opacity-50 sm:w-auto">
                          {proofUploading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
                          {proofUploading ? 'Uploading screenshot…' : order?.has_payment_proof ? 'Upload another screenshot' : 'Upload screenshot for review'}
                        </button>
                      </>
                    )}
                    {proofMessage ? <p role="status" className="mt-3 text-xs text-emerald-200">{proofMessage}</p> : null}
                    {proofError ? <p role="alert" className="mt-3 text-xs text-rose-200">{proofError}</p> : null}
                    {order?.has_payment_proof && order.payment_proof_status && order.payment_proof_status !== 'manual_review' ? <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.08] p-2 text-[11px] text-amber-100">{order.payment_proof_reason || 'Upload a new screenshot for manual review.'}</p> : null}
                  </form>
                  {order?.has_payment_proof || proofUploading ? (
                    <div className="mt-6 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.08] p-4">
                      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-100"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Payment screenshot submitted</p>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-300">Don’t make another payment for this order. Check your UPI history if you’re unsure whether the first payment succeeded; the store owner will review your screenshot here.</p>
                    </div>
                  ) : upiLaunched ? (
                    <div className="mt-6 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.08] p-4">
                      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-100"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />UPI app opened for this order</p>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-300">Come back here and upload your payment screenshot. Don’t pay again if your UPI app shows a successful debit.</p>
                      <button type="button" onClick={() => {
                        if (!window.confirm('Check your UPI transaction history first. Confirm the previous payment failed and no money was deducted before retrying.')) return
                        sessionStorage.removeItem(`sensistore:upi-opened:${orderId}`)
                        setUpiLaunched(false)
                      }} className="mt-3 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-zinc-200">Payment failed? Enable one retry</button>
                    </div>
                  ) : (
                    <a
                      href={session.upiUrl}
                      onClick={() => {
                        sessionStorage.setItem(`sensistore:upi-opened:${orderId}`, '1')
                        setUpiLaunched(true)
                      }}
                      className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-6 py-3.5 text-sm font-bold text-white shadow-[0_0_26px_rgba(225,29,72,0.35)] transition-colors hover:bg-[#ff2e4c]"
                    >
                      <Smartphone className="h-4 w-4" aria-hidden="true" />
                      Open UPI app and pay ₹{session.amountInr}
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                  )}
                  {order?.has_payment_proof || proofUploading || upiLaunched ? null : <div className="mt-6 rounded-xl border border-white/10 bg-black/25 p-4 text-center">
                    <h2 className="font-semibold text-white">UPI app declined the payment?</h2>
                    <p className="mt-1 text-sm text-zinc-300">Try another UPI app, or scan this order QR. On this phone, download the QR and choose it from your UPI app’s gallery scanner if supported.</p>
                    <div className="mx-auto mt-4 w-fit rounded-xl bg-white p-3">
                      <QRCodeSVG ref={qrRef} value={session.upiUrl} size={240} level="H" includeMargin />
                    </div>
                    <button type="button" onClick={downloadPaymentQr} className="mx-auto mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10">
                      <Download className="h-4 w-4" aria-hidden="true" /> Download QR to phone
                    </button>
                    {qrDownloadError ? <p role="status" className="mt-2 text-xs text-amber-200">{qrDownloadError}</p> : null}
                    <p className="mt-3 text-xs text-zinc-500">QR includes this order’s amount and reference. Scan it from another device, or save it and import it in your UPI app.</p>
                  </div>}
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
