import { useEffect, useMemo, useState } from 'react'
import { Search, Smartphone, X } from 'lucide-react'
import { clearOrderRequestKey, getOrCreateOrderRequestKey, saveOrderSession } from '../lib/orderSession'

interface DeviceSensiProduct {
  id: string; title: string; device_name: string; description: string; search_terms: string;
  price_inr: number; image_url: string; file_content_type?: string | null; file_name?: string | null
}

export function DeviceSensiCatalog() {
  const [products, setProducts] = useState<DeviceSensiProduct[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<DeviceSensiProduct | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const syncQuery = () => setQuery(new URLSearchParams(window.location.search).get('deviceSearch') ?? '')
    syncQuery()
    window.addEventListener('sensistore:device-search', syncQuery)
    return () => window.removeEventListener('sensistore:device-search', syncQuery)
  }, [])

  useEffect(() => {
    void fetch('/api/device-sensi').then(async (response) => {
      if (!response.ok) return
      const body = await response.json() as { products?: DeviceSensiProduct[] }
      setProducts(body.products ?? [])
    }).catch(() => undefined)
  }, [])

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    if (!needle) return products
    return products.filter((product) => [product.title, product.device_name, product.search_terms, product.description]
      .some((value) => value.toLocaleLowerCase().includes(needle)))
  }, [products, query])

  const order = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected || busy) return
    setBusy(true)
    setError('')
    try {
      const customerName = name.trim()
      const idempotencyKey = getOrCreateOrderRequestKey(`${selected.id}:${customerName.toLocaleLowerCase()}`)
      const response = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ product: selected.id, customerName, idempotencyKey }) })
      const body = await response.json() as { id?: string; product?: string; productTitle?: string; amountInr?: number; accessToken?: string; upiUrl?: string; error?: string }
      if (!response.ok || !body.id || !body.accessToken) throw new Error(body.error || 'Could not start checkout')
      saveOrderSession({ id: body.id, product: body.product ?? selected.id, productTitle: body.productTitle ?? selected.title,
        amountInr: body.amountInr ?? selected.price_inr, accessToken: body.accessToken, upiUrl: body.upiUrl ?? '', customerName })
      clearOrderRequestKey(idempotencyKey)
      window.location.assign(`/checkout/${encodeURIComponent(body.id)}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start checkout')
      setBusy(false)
    }
  }

  return <section aria-labelledby="device-sensi-heading" className="border-b border-white/10 bg-[#0a0a0e] py-14 sm:py-20">
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      <p className="font-mono-code text-xs font-semibold uppercase tracking-widest text-sky-300">Device library</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-5">
        <div><h2 id="device-sensi-heading" className="font-display text-2xl font-bold text-white sm:text-4xl">Find Your Device Sensi</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-300">Search your phone model and download its device-specific sensitivity guide.</p></div>
        <label className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-white/15 bg-white/[.04] px-4 text-zinc-400 sm:max-w-sm">
          <Search className="h-5 w-5 shrink-0" /><span className="sr-only">Search your device</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your device, e.g. Redmi Note 13" className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-500" />
          {query ? <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="text-xs text-zinc-400">Clear</button> : null}
        </label>
      </div>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((product) => <article key={product.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#111116]">
          {product.image_url ? <img src={product.image_url} alt={`${product.device_name} sensitivity guide thumbnail`} loading="lazy" decoding="async" className="aspect-[16/10] w-full bg-black object-cover" />
            : <div className="grid aspect-[16/10] place-items-center bg-gradient-to-br from-sky-950 to-zinc-950 text-sky-200"><Smartphone className="h-12 w-12" /></div>}
          <div className="p-5"><p className="text-xs font-semibold uppercase tracking-wider text-sky-300">{product.device_name}</p>
            <h3 className="font-display mt-2 text-xl font-bold text-white">{product.title}</h3>
            {product.description ? <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-400">{product.description}</p> : null}
            <div className="mt-5 flex items-center justify-between gap-3"><strong className="text-xl text-white">{product.price_inr === 0 ? 'Free' : `₹${product.price_inr}`}</strong>
              <button type="button" onClick={() => { setSelected(product); setName(''); setError('') }} className="min-h-11 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white hover:bg-sky-500">{product.price_inr === 0 ? 'Get download' : 'Buy guide'}</button></div>
          </div>
        </article>)}
      </div>
      {!visible.length ? <div className="mt-5 rounded-xl border border-dashed border-white/15 px-5 py-9 text-center text-sm text-zinc-400">{query ? `No device guides match “${query}”. Try another model name.` : 'Device sensitivity guides will appear here as they are added.'}</div> : null}
    </div>
    {selected ? <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4" onClick={() => { if (!busy) setSelected(null) }}>
      <form role="dialog" aria-modal="true" aria-labelledby="device-sensi-order-heading" onSubmit={(event) => void order(event)} onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-2xl border border-white/15 bg-[#111116] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-sky-300">Device Sensi download · {selected.file_content_type === 'application/pdf' ? 'PDF' : 'Image'}</p><h3 id="device-sensi-order-heading" className="font-display mt-1 text-xl font-bold text-white">{selected.title}</h3></div>
          <button type="button" aria-label="Close" disabled={busy} onClick={() => setSelected(null)} className="rounded-lg p-2 text-zinc-400 hover:bg-white/10"><X className="h-5 w-5" /></button></div>
        <label htmlFor="device-sensi-buyer" className="mt-5 block text-sm font-semibold text-zinc-200">UPI payer name</label>
        <input id="device-sensi-buyer" autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Name shown in your UPI app" className="mt-2 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-3 text-sm text-white placeholder:text-zinc-500" />
        {error ? <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p> : null}
        <button type="submit" disabled={busy} className="mt-4 min-h-11 w-full rounded-xl bg-sky-600 px-4 text-sm font-bold text-white disabled:opacity-60">{busy ? 'Opening checkout…' : selected.price_inr === 0 ? 'Get download' : `Continue · ₹${selected.price_inr}`}</button>
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">Paid orders need a payment screenshot and store owner approval before the download unlocks.</p>
      </form>
    </div> : null}
  </section>
}
