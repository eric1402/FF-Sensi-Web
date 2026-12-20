import { useEffect, useState, type FormEvent } from 'react'
import { Check, SlidersHorizontal, X } from 'lucide-react'
import { clearOrderRequestKey, getOrCreateOrderRequestKey, saveOrderSession } from '../lib/orderSession'
import { fetchStoreHoursStatus, type StoreHoursStatus } from '../lib/storeHours'

interface SpecialSensiProduct { id: string; title: string; description: string; price_inr: number; image_url: string }

export function SpecialSensi() {
  const [products, setProducts] = useState<SpecialSensiProduct[]>([])
  const [storeHours, setStoreHours] = useState<StoreHoursStatus | null>(null)
  const [payerName, setPayerName] = useState('')
  const [selectedProduct, setSelectedProduct] = useState<SpecialSensiProduct | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const loadProducts = () => void fetch('/api/special-sensi')
      .then(async (response) => response.ok ? await response.json() as { products?: SpecialSensiProduct[] } : null)
      .then((body) => { if (active) setProducts(body?.products ?? []) })
      .catch(() => undefined)
    const loadHours = () => void fetchStoreHoursStatus().then((value) => { if (active) setStoreHours(value) }).catch(() => { if (active) setStoreHours(null) })
    loadProducts()
    loadHours()
    const interval = window.setInterval(loadHours, 30_000)
    return () => { active = false; window.clearInterval(interval) }
  }, [])

  const startOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedProduct || submitting || !storeHours?.isOpen) return
    const name = payerName.trim()
    if (name.length < 2 || name.length > 80) { setError('Enter the payer name shown in your UPI app.'); return }
    setSubmitting(true)
    setError('')
    try {
      const requestKey = getOrCreateOrderRequestKey(`${selectedProduct.id}:${name.toLocaleLowerCase()}`)
      const response = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ product: selectedProduct.id, customerName: name, idempotencyKey: requestKey }) })
      const body = await response.json() as { id?: string; product?: string; productTitle?: string; amountInr?: number; accessToken?: string; upiUrl?: string; error?: string }
      if (!response.ok || !body.id || !body.accessToken) throw new Error(body.error || 'Could not start payment')
      saveOrderSession({ id: body.id, product: body.product ?? selectedProduct.id, productTitle: body.productTitle ?? selectedProduct.title, amountInr: body.amountInr ?? selectedProduct.price_inr, accessToken: body.accessToken, upiUrl: body.upiUrl ?? '', customerName: name })
      clearOrderRequestKey(requestKey)
      window.location.assign(`/checkout/${encodeURIComponent(body.id)}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start payment')
      setSubmitting(false)
    }
  }

  if (!products.length) return null
  return <section aria-labelledby="special-sensi-title" className="border-b border-white/10 bg-[#08080b] py-14 sm:py-18">
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      <p className="font-mono-code text-xs font-semibold tracking-widest text-rose-300 uppercase">Device tuned packs</p>
      <h2 id="special-sensi-title" className="font-display mt-2 text-2xl font-bold text-white sm:text-3xl">Special device sensi</h2>
      <div className="mt-5 space-y-5">
        {products.map((product) => <article key={product.id} aria-labelledby={`special-sensi-${product.id}`} className="surface-card grid overflow-hidden rounded-3xl border border-rose-500/30 shadow-[0_0_42px_rgba(225,29,72,0.1)] md:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]">
          <img src={product.image_url} alt={`${product.title} preview`} loading="lazy" decoding="async" className="aspect-[4/3] h-full w-full bg-black object-cover md:aspect-auto md:min-h-80" />
          <div className="flex flex-col justify-between p-5 sm:p-8">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-xs font-semibold text-rose-100"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Special Sensi · Device Settings</span>
              <h3 id={`special-sensi-${product.id}`} className="font-display mt-4 text-2xl font-bold text-white sm:text-3xl">{product.title}</h3>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-zinc-300">{product.description}</p>
              <p aria-live="polite" className={`mt-4 rounded-lg border px-3 py-2 text-xs font-semibold ${storeHours?.isOpen ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/25 bg-amber-500/10 text-amber-200'}`}>{storeHours?.message ?? 'Checking order availability…'}</p>
              <ul className="mt-4 space-y-2 text-xs text-zinc-300"><li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-rose-300" />PDF delivered after manual payment approval</li><li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-rose-300" />Upload a screenshot so the store owner can verify your payment</li></ul>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
              <p><span className="font-display text-3xl font-bold text-white">₹{product.price_inr}</span><span className="ml-2 text-xs text-zinc-500">one-time PDF</span></p>
              <button type="button" disabled={!storeHours?.isOpen} onClick={() => { setSelectedProduct(product); setError('') }} className="min-h-11 rounded-xl bg-rose-700 px-6 py-3 text-sm font-bold text-white transition-transform hover:-translate-y-0.5 hover:bg-rose-600 disabled:cursor-not-allowed disabled:opacity-50">{storeHours?.isOpen ? 'Get this Sensi' : 'Store is closed'}</button>
            </div>
          </div>
        </article>)}
      </div>
    </div>
    {selectedProduct ? <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setSelectedProduct(null) }}>
      <form role="dialog" aria-modal="true" aria-labelledby="special-sensi-buy-title" onSubmit={(event) => void startOrder(event)} className="surface-card w-full max-w-md rounded-2xl border border-white/15 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-rose-300">Special Sensi</p><h3 id="special-sensi-buy-title" className="mt-1 font-display text-xl font-bold text-white">{selectedProduct.title}</h3></div><button type="button" aria-label="Close" disabled={submitting} onClick={() => setSelectedProduct(null)} className="rounded-lg p-2 text-zinc-400 hover:bg-white/10"><X className="h-5 w-5" /></button></div>
        <p className="mt-2 text-sm text-zinc-300">Enter the payer name exactly as it appears in your UPI app. Your PDF unlocks only after the store owner manually approves your screenshot.</p>
        <label htmlFor="special-sensi-payer" className="mt-5 block text-sm font-semibold text-zinc-200">UPI payer name</label>
        <input id="special-sensi-payer" autoComplete="name" minLength={2} maxLength={80} required value={payerName} onChange={(event) => setPayerName(event.target.value)} placeholder="Name shown in your UPI app" className="mt-2 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-3 text-sm text-white placeholder:text-zinc-500" />
        {error ? <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p> : null}
        <button type="submit" disabled={submitting || payerName.trim().length < 2} className="mt-5 min-h-11 w-full rounded-xl bg-rose-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{submitting ? 'Preparing payment…' : `Continue · ₹${selectedProduct.price_inr}`}</button>
      </form>
    </div> : null}
  </section>
}
