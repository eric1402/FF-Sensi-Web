import { useEffect, useState, type FormEvent } from 'react'
import { clearOrderRequestKey, getOrCreateOrderRequestKey, saveOrderSession } from '../lib/orderSession'

interface SpecialOffer {
  id: string
  title: string
  image_url: string
  platform_fee_inr: number
}

export function SpecialOffers() {
  const [offers, setOffers] = useState<SpecialOffer[]>([])
  const [selected, setSelected] = useState<SpecialOffer | null>(null)
  const [payerName, setPayerName] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void fetch('/api/offers', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Offers are temporarily unavailable')
        return await response.json() as { offers?: SpecialOffer[] }
      })
      .then((body) => { if (active) setOffers(body.offers ?? []) })
      .catch(() => { if (active) setLoading(false) })
      .finally(() => { if (active) setLoading(false) })
    setLoading(true)
    return () => { active = false }
  }, [])

  const startOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected || submitting) return
    const name = payerName.trim()
    if (name.length < 2 || name.length > 80) {
      setError('Enter the payer name shown in your UPI transaction.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const requestKeyId = `${selected.id}:${name.toLocaleLowerCase()}`
      const idempotencyKey = getOrCreateOrderRequestKey(requestKeyId)
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ product: selected.id, customerName: name, idempotencyKey }),
      })
      const body = await response.json() as { id?: string; product?: string; productTitle?: string; amountInr?: number; accessToken?: string; upiUrl?: string; error?: string }
      if (!response.ok || !body.id || !body.accessToken) throw new Error(body.error || 'Could not start payment')
      saveOrderSession({
        id: body.id,
        product: body.product ?? selected.id,
        productTitle: body.productTitle ?? selected.title,
        amountInr: body.amountInr ?? selected.platform_fee_inr,
        accessToken: body.accessToken,
        upiUrl: body.upiUrl ?? '',
        customerName: name,
      })
      clearOrderRequestKey(idempotencyKey)
      window.location.assign(`/checkout/${encodeURIComponent(body.id)}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start payment')
      setSubmitting(false)
    }
  }

  if (!loading && offers.length === 0) return null

  return (
    <section id="special-offers" className="border-b border-white/10 bg-[#09090d] py-14 sm:py-18" aria-labelledby="special-offers-heading">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <p className="font-mono-code text-xs font-semibold tracking-widest text-[#ff2e4c] uppercase">Flipkart finds</p>
        <h2 id="special-offers-heading" className="font-display mt-2 text-2xl font-bold text-white sm:text-4xl">Special game offers</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-400">Pay the small SensiStore platform fee, then we’ll send you to Flipkart after payment approval. The product price is paid separately on Flipkart.</p>
        {loading ? <p className="mt-5 text-sm text-zinc-500">Loading offers…</p> : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {offers.map((offer) => (
              <article key={offer.id} className="overflow-hidden rounded-2xl border border-white/10 bg-black/30">
                <img src={offer.image_url} alt={offer.title} loading="lazy" decoding="async" className="h-48 w-full bg-white object-contain" />
                <div className="p-4">
                  <h3 className="line-clamp-2 min-h-12 font-semibold text-white">{offer.title}</h3>
                  <p className="mt-2 text-xs text-zinc-400">SensiStore platform fee</p>
                  <p className="mt-0.5 text-xl font-bold text-rose-300">₹{offer.platform_fee_inr}</p>
                  <button type="button" onClick={() => { setSelected(offer); setError('') }} className="mt-4 min-h-11 w-full rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-600">
                    Continue · ₹{offer.platform_fee_inr} fee
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      {selected ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setSelected(null) }}>
          <form role="dialog" aria-modal="true" aria-labelledby="special-offer-checkout-title" onSubmit={(event) => void startOrder(event)} className="surface-card w-full max-w-md rounded-2xl border border-white/15 p-5 shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-rose-300">Flipkart special offer</p>
            <h2 id="special-offer-checkout-title" className="mt-1 font-display text-xl font-bold text-white">{selected.title}</h2>
            <p className="mt-2 text-sm text-zinc-300">Pay ₹{selected.platform_fee_inr} to SensiStore. After we approve the UPI payment, this page will open the product on Flipkart. Pay for the product separately on Flipkart.</p>
            <label htmlFor="offer-payer-name" className="mt-5 block text-sm font-semibold text-zinc-200">Payer name on your UPI transaction</label>
            <input id="offer-payer-name" autoComplete="name" minLength={2} maxLength={80} required value={payerName} onChange={(event) => setPayerName(event.target.value)} placeholder="Name shown by your UPI app" className="mt-2 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-3 text-sm text-white placeholder:text-zinc-500" />
            {error ? <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p> : null}
            <button type="submit" disabled={submitting || payerName.trim().length < 2} className="mt-5 min-h-11 w-full rounded-xl bg-rose-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
              {submitting ? 'Preparing payment…' : `Pay ₹${selected.platform_fee_inr} platform fee`}
            </button>
          </form>
        </div>
      ) : null}
    </section>
  )
}
