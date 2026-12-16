import { useEffect, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { createRealtimeClient } from '@neon/realtime/client'
import { Check, FileUp, LoaderCircle, LockKeyhole, RefreshCw, X } from 'lucide-react'

export const Route = createFileRoute('/store-admin')({ component: StoreAdminPage })

interface AdminOrder {
  id: string
  product: string
  product_title?: string
  amount_inr: number
  status: 'pending' | 'paid' | 'rejected'
  device_profile: { deviceModel?: string; platform?: string; ram?: string } | null
  created_at: string
}

interface SetupStatus {
  databaseConfigured: boolean
  databaseReachable: boolean
  upiConfigured: boolean
  adminConfigured: boolean
  aiConfigured: boolean
  objectStorageConfigured: boolean
  realtimeConfigured: boolean
  pdfAvailable: boolean
}

interface AdminProduct {
  id: string
  title: string
  kind: 'pdf' | 'generator'
  price_inr: number
  minimum_price_inr: number
  is_available: boolean
  has_pdf: boolean
}

function ProductEditor({ product, token, onSaved }: { product: AdminProduct; token: string; onSaved: (product: AdminProduct) => void }) {
  const [price, setPrice] = useState(String(product.price_inr))
  const [available, setAvailable] = useState(product.is_available)
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      const form = new FormData()
      form.set('priceInr', price)
      form.set('isAvailable', String(available))
      if (file) form.set('pdf', file)
      const response = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: form,
      })
      const body = await response.json() as { product?: AdminProduct; error?: string }
      if (!response.ok || !body.product) throw new Error(body.error || 'Could not save product')
      onSaved(body.product)
      setPrice(String(body.product.price_inr))
      setAvailable(body.product.is_available)
      setFile(null)
      setMessage('Saved')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Could not save product')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="rounded-xl border border-white/10 bg-black/30 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-white">{product.title}</h3>
          <p className="mt-1 text-xs text-zinc-500">{product.kind === 'pdf' ? product.has_pdf ? 'PDF uploaded' : 'PDF not uploaded' : 'AI generator'} · minimum ₹{product.minimum_price_inr}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase ${product.is_available ? 'bg-emerald-500/15 text-emerald-200' : 'bg-amber-500/15 text-amber-200'}`}>
          {product.is_available ? 'Live' : 'Coming soon'}
        </span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[150px_1fr_auto] sm:items-end">
        <label className="text-xs text-zinc-300">
          Price (₹)
          <input type="number" min={product.minimum_price_inr} step="1" required value={price} onChange={(event) => setPrice(event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm text-white" />
        </label>
        {product.kind === 'pdf' ? (
          <label className="text-xs text-zinc-300">
            PDF file {product.has_pdf ? '(upload to replace)' : ''}
            <input type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-xs text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-zinc-100" />
          </label>
        ) : <div className="text-xs text-zinc-500">No PDF needed for AI generation</div>}
        <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
          {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : product.kind === 'pdf' ? <FileUp className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
          Save
        </button>
      </div>
      <label className="mt-3 inline-flex items-center gap-2 text-xs text-zinc-300">
        <input type="checkbox" checked={available} onChange={(event) => setAvailable(event.target.checked)} />
        Show as available for purchase
      </label>
      {message ? <p role="status" className={`mt-2 text-xs ${message === 'Saved' ? 'text-emerald-300' : 'text-rose-300'}`}>{message}</p> : null}
    </form>
  )
}

function StoreAdminPage() {
  const [token, setToken] = useState('')
  const [password, setPassword] = useState('')
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [updating, setUpdating] = useState('')
  const [setup, setSetup] = useState<SetupStatus | null>(null)
  const liveClient = useRef<ReturnType<typeof createRealtimeClient> | null>(null)
  const liveSubscription = useRef<{ unsubscribe: () => void } | null>(null)
  const liveStarting = useRef(false)

  const startLiveUpdates = async (accessToken: string) => {
    if (liveStarting.current || liveSubscription.current) return
    liveStarting.current = true
    try {
      const response = await fetch('/api/admin/orders/live', {
        headers: { authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      })
      if (!response.ok) return
      const body = await response.json() as { url: string; sealedQuery: unknown }
      const client = createRealtimeClient({ url: body.url })
      const subscription = client.subscribe(body.sealedQuery as Parameters<typeof client.subscribe>[0])
      subscription.onChange((snapshot) => {
        if (Array.isArray(snapshot.data)) setOrders(snapshot.data as AdminOrder[])
      })
      liveClient.current = client
      liveSubscription.current = subscription
    } catch {
      // The existing periodic refresh remains a fallback if the WebSocket is unavailable.
    } finally {
      liveStarting.current = false
    }
  }

  const refresh = async (accessToken = token) => {
    if (!accessToken) return
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/orders', {
        headers: { authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      })
      const body = await response.json() as { orders?: AdminOrder[]; error?: string }
      if (!response.ok) throw new Error(body.error || 'Admin access failed')
      setOrders(body.orders ?? [])
      const productResponse = await fetch('/api/admin/products', {
        headers: { authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      })
      const productBody = await productResponse.json() as { products?: AdminProduct[]; error?: string }
      if (!productResponse.ok) throw new Error(productBody.error || 'Could not load products')
      setProducts(productBody.products ?? [])
      setToken(accessToken)
      sessionStorage.setItem('sensistore:admin-token', accessToken)
      void startLiveUpdates(accessToken)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load orders')
    } finally {
      setLoading(false)
    }
  }

  const login = async (event: React.FormEvent) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const body = await response.json() as { session?: string; error?: string }
      if (!response.ok || !body.session) throw new Error(body.error || 'Admin login failed')
      setPassword('')
      await refresh(body.session)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Admin login failed')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void fetch('/api/setup-status', { cache: 'no-store' })
      .then((response) => response.json() as Promise<SetupStatus>)
      .then(setSetup)
      .catch(() => undefined)
    const saved = sessionStorage.getItem('sensistore:admin-token') ?? ''
    if (saved) void refresh(saved)
    // The initial session token is intentionally loaded only once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!token) return
    const timer = window.setInterval(() => void refresh(token), 10_000)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const review = async (id: string, action: 'approve' | 'reject') => {
    setUpdating(id)
    setError('')
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const body = await response.json() as { error?: string }
      if (!response.ok) throw new Error(body.error || 'Could not update this order')
      await refresh(token)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this order')
    } finally {
      setUpdating('')
    }
  }

  const signOut = () => {
    liveSubscription.current?.unsubscribe()
    liveClient.current?.close()
    liveSubscription.current = null
    liveClient.current = null
    sessionStorage.removeItem('sensistore:admin-token')
    setToken('')
    setPassword('')
    setOrders([])
    setProducts([])
  }

  return (
    <main className="min-h-screen bg-[#060608] px-4 py-10 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <p className="font-mono-code text-xs font-semibold tracking-widest text-rose-300 uppercase">Private store tools</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl font-bold">Payment approvals</h1>
          {token ? <button type="button" onClick={signOut} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-zinc-300">Sign out</button> : null}
        </div>

        {setup ? (
          <section aria-label="Backend setup status" className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Backend setup</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {([
                ['Neon database', setup.databaseReachable ? 'Connected' : setup.databaseConfigured ? 'Cannot connect' : 'DATABASE_URL missing'],
                ['UPI', setup.upiConfigured ? 'Configured' : 'UPI_VPA missing'],
                ['Admin access', setup.adminConfigured ? 'Configured' : 'ADMIN_TOKEN missing/too short'],
                ['AI key', setup.aiConfigured ? 'Configured' : 'GEMINI_API_KEY missing'],
                ['Neon Object Storage', setup.objectStorageConfigured ? 'Connected' : 'Not configured'],
                ['Neon Realtime', setup.realtimeConfigured ? 'Configured' : 'Not configured'],
                ['Brazilian PDF', setup.pdfAvailable ? 'Private bucket ready' : 'Missing in private bucket'],
              ] as const).map(([label, status]) => (
                <div key={label} className="rounded-lg border border-white/8 bg-black/30 px-3 py-2">
                  <p className="text-zinc-500">{label}</p>
              <p className={status === 'Connected' || status === 'Configured' || status === 'Private bucket ready' ? 'mt-1 font-semibold text-emerald-300' : 'mt-1 font-semibold text-amber-200'}>{status}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {!token ? (
          <form className="surface-card mt-7 max-w-lg rounded-2xl p-5" onSubmit={(event) => void login(event)}>
            <label htmlFor="admin-password" className="text-sm font-semibold text-zinc-200">Admin password</label>
            <div className="mt-2 flex gap-2">
              <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm" />
              <button type="submit" disabled={!password || loading} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold disabled:opacity-50">
                {loading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LockKeyhole className="h-4 w-4" aria-hidden="true" />} Login
              </button>
            </div>
          </form>
        ) : (
          <section className="mt-7">
            <div className="surface-card mb-6 rounded-2xl p-5">
              <h2 className="font-display text-xl font-bold">Products, prices & PDFs</h2>
              <p className="mt-1 mb-4 text-xs text-zinc-400">Upload a PDF and mark a Coming Soon item available to add it to the store. PDF prices cannot go below ₹50; the generator cannot go below ₹30.</p>
              <div className="space-y-3">
                {products.map((product) => (
                  <ProductEditor
                    key={product.id}
                    product={product}
                    token={token}
                    onSaved={(updated) => setProducts((current) => current.map((item) => item.id === updated.id ? updated : item))}
                  />
                ))}
                {!products.length ? <p className="text-sm text-zinc-400">Product settings are unavailable.</p> : null}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-zinc-400">Compare each pending amount and order reference with your UPI transaction history, then approve it.</p>
              <button type="button" onClick={() => void refresh(token)} disabled={loading} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-zinc-200">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {orders.map((order) => (
                <article key={order.id} className="surface-card rounded-xl p-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="font-mono-code text-xs text-zinc-400">{order.id}</p>
                      <h2 className="mt-1 font-semibold">{order.product_title ?? (order.product === 'generator' ? 'Device Sensi Generator' : 'Sensi PDF')} · ₹{order.amount_inr}</h2>
                      {order.device_profile ? <p className="mt-1 text-xs text-zinc-400">{order.device_profile.deviceModel} · {order.device_profile.platform} · {order.device_profile.ram}</p> : null}
                      <p className="mt-1 text-xs text-zinc-500">{new Date(order.created_at).toLocaleString()}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase ${order.status === 'pending' ? 'bg-amber-500/15 text-amber-200' : order.status === 'paid' ? 'bg-emerald-500/15 text-emerald-200' : 'bg-rose-500/15 text-rose-200'}`}>{order.status}</span>
                  </div>
                  {order.status === 'pending' ? (
                    <div className="mt-3 flex gap-2 border-t border-white/10 pt-3">
                      <button type="button" onClick={() => void review(order.id, 'approve')} disabled={updating === order.id} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold disabled:opacity-50">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve payment
                      </button>
                      <button type="button" onClick={() => void review(order.id, 'reject')} disabled={updating === order.id} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-zinc-300 disabled:opacity-50">
                        <X className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                      </button>
                      {updating === order.id ? <LoaderCircle className="h-4 w-4 animate-spin self-center text-zinc-400" aria-label="Updating" /> : null}
                    </div>
                  ) : null}
                </article>
              ))}
              {!orders.length && !loading ? <p className="rounded-xl border border-white/10 p-5 text-sm text-zinc-400">No orders yet.</p> : null}
            </div>
          </section>
        )}

        {error ? <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p> : null}
      </div>
    </main>
  )
}
