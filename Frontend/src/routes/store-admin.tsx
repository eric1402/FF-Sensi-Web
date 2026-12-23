import { useCallback, useEffect, useRef, useState } from 'react'
import { playAdminBell } from '../lib/adminBell'
import { createFileRoute } from '@tanstack/react-router'
import { createRealtimeClient } from '@neon/realtime/client'
import { Archive, ArchiveRestore, BadgeCheck, Bell, Check, ChevronDown, CircleHelp, Clock3, Copy, CreditCard, ExternalLink, Eye, FileUp, FolderKanban, Gauge, LayoutDashboard, LoaderCircle, LockKeyhole, Menu, Package, PanelLeftClose, PanelLeftOpen, RefreshCw, Search, Settings2, ShieldCheck, ShoppingBag, Smartphone, Store, Volume2, VolumeX, Wallet, X, Zap } from 'lucide-react'

export const Route = createFileRoute('/store-admin')({ component: StoreAdminPage })

interface AdminOrder {
  id: string
  product: string
  product_title?: string
  customer_name?: string | null
  amount_inr: number
  status: 'pending' | 'paid' | 'rejected'
  device_profile: { deviceModel?: string; platform?: string; ram?: string } | null
  created_at: string
  admin_archived_at: string | null
  has_payment_proof?: boolean
  payment_proof_status?: string | null
  payment_proof_reason?: string | null
  payment_proof_uploaded_at?: string | null
  payment_proof_attempts?: number
  payment_reference?: string | null
}

interface AdminSummary {
  total_order_count: number | string
  approved_order_count: number | string
  rejected_order_count: number | string
  approved_amount_inr: number | string
  today_order_count: number | string
  today_approved_order_count: number | string
  today_rejected_order_count: number | string
  today_approved_amount_inr: number | string
  daily_earnings: AdminEarningDay[]
}

interface AdminEarningDay {
  earning_date: string
  approved_order_count: number | string
  approved_amount_inr: number | string
}

interface AdminStoreHours {
  opensAtMinute: number
  closesAtMinute: number
  manualMode: 'scheduled' | 'open' | 'closed'
}

type AdminSection = 'dashboard' | 'orders' | 'data' | 'special-sensi' | 'device-sensi' | 'apk' | 'offers' | 'website' | 'earnings'
type OrderFilter = 'pending' | 'needs-proof' | 'uploaded' | 'all' | 'paid' | 'rejected'

function OrderStatus({ status }: { status: AdminOrder['status'] }) {
  return <span className={`admin-status-pill status-${status}`}>{status === 'paid' ? 'Approved' : status === 'pending' ? 'Pending' : 'Rejected'}</span>
}

type LoadProof = (id: string, version?: string | null) => Promise<Blob>

function ProofThumbnail({ orderId, version, loadProof, onOpen }: { orderId: string; version?: string | null; loadProof: LoadProof; onOpen: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const element = host.current
    if (!element || failed) return
    let disposed = false
    let objectUrl = ''
    const load = async () => {
      try {
        const blob = await loadProof(orderId, version)
        if (!disposed) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl) }
      } catch {
        if (!disposed) setFailed(true)
      }
    }
    if (typeof IntersectionObserver === 'undefined') void load()
    else {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); void load() }
      }, { rootMargin: '240px' })
      observer.observe(element)
      return () => { disposed = true; observer.disconnect(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
    }
    return () => { disposed = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [orderId, version, loadProof])

  return <div ref={host} className="admin-proof-thumb-wrap">{url ? <button type="button" onClick={onOpen} className="admin-proof-thumb" aria-label="View payment screenshot"><img src={url} alt="Uploaded payment screenshot thumbnail" /></button> : <button type="button" onClick={onOpen} className={`admin-proof-thumb-empty ${failed ? 'is-error' : ''}`}><CreditCard className="h-4 w-4" /><span>{failed ? 'View proof' : 'Loading proof'}</span></button>}</div>
}

function minutesToTime(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function formatShortTimer(milliseconds: number) {
  const seconds = Math.ceil(Math.max(0, milliseconds) / 1_000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

interface SetupStatus {
  databaseConfigured: boolean
  databaseReachable: boolean
  upiConfigured: boolean
  adminConfigured: boolean
  objectStorageConfigured: boolean
  realtimeConfigured: boolean
  pdfAvailable: boolean
}

interface AdminProduct {
  id: string
  title: string
  kind: 'pdf' | 'generator' | 'apk'
  price_inr: number
  minimum_price_inr: number
  is_available: boolean
  has_pdf: boolean
  has_image?: boolean
  image_url?: string
  file_name?: string | null
}

interface AdminOffer {
  id: string
  title: string
  product_url: string
  image_url: string
  platform_fee_inr: number
  is_available: boolean
}

interface AdminSpecialSensi {
  id: string
  title: string
  description: string
  price_inr: number
  is_available: boolean
  has_pdf: boolean
  has_image: boolean
}

async function readSpecialSensiResponse(response: Response) {
  const raw = await response.text()
  let body: { product?: AdminSpecialSensi; error?: string }
  try { body = JSON.parse(raw) as { product?: AdminSpecialSensi; error?: string } }
  catch {
    throw new Error(`Server returned an invalid response (${response.status}). Please retry.`)
  }
  if (!response.ok || !body.product) throw new Error(body.error || 'Could not save Special Sensi')
  return body.product
}

function createSpecialSensiId() {
  return `special-${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`
}

function SpecialSensiEditor({ token }: { token: string }) {
  const [products, setProducts] = useState<AdminSpecialSensi[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [draftId, setDraftId] = useState('')
  const [title, setTitle] = useState('Special Device Sensi')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('30')
  const [available, setAvailable] = useState(false)
  const [pdf, setPdf] = useState<File | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  const product = products.find((item) => item.id === selectedId) ?? null

  useEffect(() => {
    void fetch('/api/admin/special-sensi', { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json() as { products?: AdminSpecialSensi[]; product?: AdminSpecialSensi | null; error?: string }
        const loadedProducts = body.products ?? (body.product ? [body.product] : [])
        if (!response.ok) throw new Error(body.error || 'Could not load settings')
        setProducts(loadedProducts)
        if (loadedProducts[0]) {
          setSelectedId(loadedProducts[0].id)
          setTitle(loadedProducts[0].title)
          setDescription(loadedProducts[0].description)
          setPrice(String(loadedProducts[0].price_inr))
          setAvailable(loadedProducts[0].is_available)
        }
      }).catch((reason) => setMessage(reason instanceof Error ? reason.message : 'Could not load settings'))
  }, [token])

  const selectProduct = (item: AdminSpecialSensi) => {
    setSelectedId(item.id)
    setDraftId('')
    setTitle(item.title)
    setDescription(item.description)
    setPrice(String(item.price_inr))
    setAvailable(item.is_available)
    setPdf(null)
    setImage(null)
    setMessage('')
  }

  const addProduct = () => {
    setDraftId(createSpecialSensiId())
    setSelectedId('')
    setTitle('New Special Sensi')
    setDescription('')
    setPrice('0')
    setAvailable(false)
    setPdf(null)
    setImage(null)
    setMessage('Add a PDF and card image before publishing this product.')
  }

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      const productId = draftId || selectedId
      if (!productId) throw new Error('Choose or add a Special Sensi product first')
      if (pdf && pdf.size > 10 * 1024 * 1024) throw new Error('PDF must be 10 MB or smaller.')
      if (image && image.size > 3 * 1024 * 1024) throw new Error('Sensi screenshot must be 3 MB or smaller.')
      let pdfKey: string | undefined
      let imageKey: string | undefined
      const uploadThroughStore = async (file: File, asset: 'pdf' | 'image') => {
        setMessage(`Preparing secure ${asset === 'pdf' ? 'PDF' : 'screenshot'} upload…`)
        const prepare = await fetch('/api/admin/special-sensi/upload', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ asset, contentType: file.type || (asset === 'pdf' ? 'application/pdf' : ''), size: file.size }),
        })
        const raw = await prepare.text()
        let ticket: { sessionId?: string; chunkSize?: number; error?: string }
        try { ticket = JSON.parse(raw) as typeof ticket }
        catch { throw new Error(`Secure upload setup failed (${prepare.status}). Refresh and retry.`) }
        if (!prepare.ok || !ticket.sessionId || !ticket.chunkSize) throw new Error(ticket.error || 'Could not prepare secure file upload.')
        const sessionId = ticket.sessionId
        const chunkSize = ticket.chunkSize
        try {
          const partCount = Math.ceil(file.size / chunkSize)
          for (let partIndex = 0; partIndex < partCount; partIndex += 1) {
            const partNumber = partIndex + 1
            const chunk = file.slice(partIndex * chunkSize, Math.min(file.size, partNumber * chunkSize))
            setMessage(`Uploading ${asset === 'pdf' ? 'PDF' : 'screenshot'} · part ${partNumber}/${partCount}…`)
            let uploaded: Response | null = null
            for (let attempt = 0; attempt < 3; attempt += 1) {
              try {
                uploaded = await fetch('/api/admin/special-sensi/upload-part', {
                  method: 'PUT',
                  headers: {
                    authorization: `Bearer ${token}`,
                    'content-type': 'application/octet-stream',
                    'x-special-sensi-session': sessionId,
                    'x-special-sensi-part': String(partNumber),
                  },
                  body: chunk,
                })
                if (uploaded.ok || (uploaded.status !== 429 && uploaded.status < 500)) break
                if (attempt < 2) await new Promise((resolve) => window.setTimeout(resolve, 400 * (attempt + 1)))
              } catch {
                if (attempt === 2) throw new Error(`Upload connection interrupted on part ${partNumber}. Please retry.`)
                await new Promise((resolve) => window.setTimeout(resolve, 400 * (attempt + 1)))
              }
            }
            if (!uploaded?.ok) {
              const raw = await uploaded?.text().catch(() => '') ?? ''
              let body: { error?: string } | null = null
              try { body = JSON.parse(raw) as { error?: string } } catch { /* keep a plain upload error */ }
              throw new Error(body?.error || `Could not upload file part ${partNumber}. Please retry.`)
            }
          }
          setMessage(`Finishing ${asset === 'pdf' ? 'PDF' : 'screenshot'} upload…`)
          const finish = await fetch('/api/admin/special-sensi/upload-complete', {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId, asset, contentType: file.type || (asset === 'pdf' ? 'application/pdf' : ''), size: file.size, productId }),
          })
          const finishBody = await finish.json().catch(() => null) as { key?: string; error?: string } | null
          if (!finish.ok || !finishBody?.key) throw new Error(finishBody?.error || 'Could not finish the file upload. Please retry.')
          return finishBody.key
        } catch (error) {
          void fetch('/api/admin/special-sensi/upload-abort', {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId }),
          }).catch(() => undefined)
          throw error
        }
      }
      if (pdf) pdfKey = await uploadThroughStore(pdf, 'pdf')
      if (image) imageKey = await uploadThroughStore(image, 'image')
      setMessage('Saving product settings…')
      const response = await fetch('/api/admin/special-sensi', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ id: productId, title, description, priceInr: Number(price), isAvailable: available, ...(pdfKey ? { pdfKey } : {}), ...(imageKey ? { imageKey } : {}) }),
      })
      const saved = await readSpecialSensiResponse(response)
      setProducts((current) => current.some((item) => item.id === saved.id) ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current])
      setSelectedId(saved.id)
      setDraftId('')
      setTitle(saved.title)
      setDescription(saved.description)
      setPrice(String(saved.price_inr))
      setAvailable(saved.is_available)
      setPdf(null)
      setImage(null)
      setMessage('Special Sensi saved.')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Could not save the product')
    } finally { setSaving(false) }
  }

  return <div className="admin-product-workspace mb-6">
    <div className="admin-surface mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 sm:p-5">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Manage cards</p><h2 className="font-display mt-1 text-xl font-bold">Special Sensi products</h2><p className="mt-1 text-sm text-zinc-500">Create multiple device packs. Each card keeps its own image, PDF, price, and live switch.</p></div>
      <button type="button" onClick={addProduct} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-zinc-800"><span aria-hidden="true">＋</span> Add product</button>
    </div>
    <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {products.map((item) => <button key={item.id} type="button" onClick={() => selectProduct(item)} aria-pressed={!draftId && selectedId === item.id} className={`admin-surface rounded-xl p-3 text-left transition duration-200 hover:-translate-y-0.5 ${!draftId && selectedId === item.id ? 'ring-2 ring-emerald-500' : ''}`}>
        <span className="block truncate text-sm font-bold">{item.title}</span><span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${item.is_available ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-500'}`}>{item.is_available ? 'Live' : 'Hidden'}</span>
      </button>)}
      {draftId ? <div className="admin-surface rounded-xl p-3 ring-2 ring-emerald-500"><span className="block text-sm font-bold">New product draft</span><span className="mt-1 text-xs text-zinc-500">Not published</span></div> : null}
    </div>
    <form onSubmit={(event) => void save(event)} className="admin-surface rounded-2xl p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Custom product card</p><h2 className="font-display mt-1 text-xl font-bold">{draftId ? 'Create Special Sensi' : title || 'Special Sensi'}</h2><p className="mt-1 text-sm text-zinc-500">Set the customer card, PDF, price, and visibility. Payment still needs your manual approval.</p></div>
      <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${available ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-600'}`}>{available ? 'LIVE' : 'HIDDEN'}</span>
    </div>
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium text-zinc-700">Card title<input value={title} maxLength={100} required onChange={(event) => setTitle(event.target.value)} className="mt-2 w-full rounded-lg border border-zinc-200 bg-white px-3 py-3 text-zinc-950 shadow-sm" /></label>
      <label className="text-sm font-medium text-zinc-700">Price (₹)<input type="number" min="0" step="1" required value={price} onChange={(event) => setPrice(event.target.value)} className="mt-2 w-full rounded-lg border border-zinc-200 bg-white px-3 py-3 text-zinc-950 shadow-sm" /></label>
      <label className="text-sm font-medium text-zinc-700 sm:col-span-2">Description<textarea value={description} required minLength={5} maxLength={1200} rows={4} onChange={(event) => setDescription(event.target.value)} className="mt-2 w-full resize-y rounded-lg border border-zinc-200 bg-white px-3 py-3 text-zinc-950 shadow-sm" placeholder="Describe included phone models, RAM, refresh rate, and what the buyer receives." /></label>
      <label className="text-sm font-medium text-zinc-200">Sensi PDF {product?.has_pdf ? '(uploaded · choose to replace)' : '(required to go live)'}<input type="file" accept="application/pdf,.pdf" onChange={(event) => setPdf(event.target.files?.[0] ?? null)} className="mt-2 block w-full rounded-lg border border-white/15 bg-black/50 p-2 text-xs text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-3 file:py-2 file:font-semibold file:text-white" /><span className="mt-1 block text-[11px] text-zinc-500">Secure upload · PDF up to 10 MB</span></label>
      <label className="text-sm font-medium text-zinc-200">Sensi screenshot / card image {product?.has_image ? '(uploaded · choose to replace)' : '(required to go live)'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setImage(event.target.files?.[0] ?? null)} className="mt-2 block w-full rounded-lg border border-white/15 bg-black/50 p-2 text-xs text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-3 file:py-2 file:font-semibold file:text-white" /><span className="mt-1 block text-[11px] text-zinc-500">PNG, JPEG, or WebP · up to 3 MB</span></label>
    </div>
    <label className="mt-4 flex items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700"><input type="checkbox" checked={available} onChange={(event) => setAvailable(event.target.checked)} />Show this product card on the store and allow orders</label>
    <div className="mt-4 flex flex-wrap items-center gap-3"><button type="submit" disabled={saving || !title.trim() || description.trim().length < 5} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-zinc-800 disabled:opacity-50">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}{draftId ? 'Create product' : 'Save product'}</button>{message ? <p role="status" className={`text-sm ${message.toLowerCase().includes('saved') ? 'text-emerald-700' : 'text-zinc-500'}`}>{message}</p> : null}</div>
    </form>
  </div>
}

interface AdminDeviceSensi {
  id: string; title: string; device_name: string; description: string; search_terms: string
  price_inr: number; is_available: boolean; has_file: boolean; file_content_type?: string | null; has_image: boolean; file_name?: string | null; image_url: string
}

function DeviceSensiEditor({ token }: { token: string }) {
  const [products, setProducts] = useState<AdminDeviceSensi[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [draftId, setDraftId] = useState('')
  const [title, setTitle] = useState('')
  const [deviceName, setDeviceName] = useState('')
  const [description, setDescription] = useState('')
  const [searchTerms, setSearchTerms] = useState('')
  const [price, setPrice] = useState('0')
  const [available, setAvailable] = useState(false)
  const [downloadFile, setDownloadFile] = useState<File | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!image) { setImagePreview(products.find((item) => item.id === selectedId)?.image_url ?? ''); return }
    const preview = URL.createObjectURL(image)
    setImagePreview(preview)
    return () => URL.revokeObjectURL(preview)
  }, [image, products, selectedId])

  const load = async () => {
    const response = await fetch('/api/admin/device-sensi', { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' })
    const body = await response.json() as { products?: AdminDeviceSensi[]; error?: string }
    if (!response.ok) throw new Error(body.error || 'Could not load device guides')
    const values = body.products ?? []
    setProducts(values)
    if (!selectedId && values[0]) select(values[0])
  }
  useEffect(() => { void load().catch((reason) => setMessage(reason instanceof Error ? reason.message : 'Could not load device guides')) }, [token])

  const select = (product: AdminDeviceSensi) => {
    setSelectedId(product.id); setDraftId(''); setTitle(product.title); setDeviceName(product.device_name)
    setDescription(product.description); setSearchTerms(product.search_terms); setPrice(String(product.price_inr))
    setAvailable(product.is_available); setDownloadFile(null); setImage(null); setMessage('')
  }
  const add = () => {
    setSelectedId(''); setDraftId(`device-sensi-${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`)
    setTitle('New Device Sensi'); setDeviceName(''); setDescription(''); setSearchTerms(''); setPrice('0')
    setAvailable(false); setDownloadFile(null); setImage(null); setMessage('Add a PDF or image to deliver, plus the card thumbnail.')
  }

  const upload = async (file: File, asset: 'pdf' | 'image', productId: string) => {
    const lowerName = file.name.toLowerCase()
    const contentType = file.type || (asset === 'pdf' || lowerName.endsWith('.pdf') ? 'application/pdf' : lowerName.endsWith('.png') ? 'image/png' : lowerName.endsWith('.webp') ? 'image/webp' : lowerName.match(/\.(jpe?g)$/) ? 'image/jpeg' : '')
    const prepare = await fetch('/api/admin/special-sensi/upload', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ asset, contentType, size: file.size }) })
    const ticket = await prepare.json() as { sessionId?: string; chunkSize?: number; error?: string }
    if (!prepare.ok || !ticket.sessionId || !ticket.chunkSize) throw new Error(ticket.error || 'Could not start file upload')
    try {
      const count = Math.ceil(file.size / ticket.chunkSize)
      for (let part = 1; part <= count; part++) {
        const response = await fetch('/api/admin/special-sensi/upload-part', { method: 'PUT',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', 'x-special-sensi-session': ticket.sessionId, 'x-special-sensi-part': String(part) },
          body: file.slice((part - 1) * ticket.chunkSize, part * ticket.chunkSize) })
        if (!response.ok) { const body = await response.json().catch(() => null) as { error?: string } | null; throw new Error(body?.error || `Upload failed at part ${part}/${count}`) }
      }
      const response = await fetch('/api/admin/special-sensi/upload-complete', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: ticket.sessionId, asset, contentType, size: file.size, productId }) })
      const body = await response.json() as { key?: string; error?: string }
      if (!response.ok || !body.key) throw new Error(body.error || 'Could not finish file upload')
      return body.key
    } catch (error) {
      void fetch('/api/admin/special-sensi/upload-abort', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: ticket.sessionId }) })
      throw error
    }
  }

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaving(true); setMessage('')
    try {
      const id = draftId || selectedId
      if (!id) throw new Error('Add or select a device guide first')
      let fileKey: string | undefined
      let fileContentType: string | undefined
      let imageKey: string | undefined
      if (downloadFile) {
        const isPdf = downloadFile.type === 'application/pdf' || downloadFile.name.toLowerCase().endsWith('.pdf')
        if (isPdf && downloadFile.size > 10 * 1024 * 1024) throw new Error('PDF must be 10 MB or smaller')
        if (!isPdf && downloadFile.size > 3 * 1024 * 1024) throw new Error('Image download must be 3 MB or smaller')
        fileContentType = isPdf ? 'application/pdf' : downloadFile.type || (downloadFile.name.toLowerCase().endsWith('.png') ? 'image/png' : downloadFile.name.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/jpeg')
        if (!isPdf && !['image/png', 'image/jpeg', 'image/webp'].includes(fileContentType)) throw new Error('Choose a PDF or PNG, JPEG, or WebP image')
        setMessage(isPdf ? 'Uploading device PDF…' : 'Uploading image download…')
        fileKey = await upload(downloadFile, isPdf ? 'pdf' : 'image', id)
      }
      if (image) { if (image.size > 3 * 1024 * 1024) throw new Error('Thumbnail must be 3 MB or smaller'); setMessage('Uploading card thumbnail…'); imageKey = await upload(image, 'image', id) }
      setMessage('Saving device card…')
      const response = await fetch('/api/admin/device-sensi', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ id, title, deviceName, description, searchTerms, priceInr: Number(price), isAvailable: available, fileKey, fileContentType, imageKey }) })
      const body = await response.json() as { product?: AdminDeviceSensi; error?: string }
      if (!response.ok || !body.product) throw new Error(body.error || 'Could not save this device guide')
      const saved = body.product
      setProducts((current) => [saved, ...current.filter((item) => item.id !== saved.id)])
      setSelectedId(saved.id); setDraftId(''); setDownloadFile(null); setImage(null); setMessage('Device Sensi saved.')
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Could not save the device guide') }
    finally { setSaving(false) }
  }

  return <div className="admin-product-workspace mb-6">
      <div className="admin-surface mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 sm:p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-sky-700">Separate device library</p><h2 className="font-display mt-1 text-xl font-bold">Device Sensi Downloads</h2><p className="mt-1 text-sm text-zinc-500">Each phone model gets a searchable card, thumbnail, PDF or image download, price and availability switch.</p></div>
      <button type="button" onClick={add} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-zinc-800">＋ Add device</button></div>
    <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{products.map((item) => <button key={item.id} type="button" onClick={() => select(item)} aria-pressed={!draftId && selectedId === item.id} className={`admin-surface rounded-xl p-3 text-left ${!draftId && selectedId === item.id ? 'ring-2 ring-sky-500' : ''}`}>
      <span className="block truncate text-sm font-bold">{item.device_name}</span><span className="mt-1 block truncate text-xs text-slate-500">{item.title} · ₹{item.price_inr} · {item.file_content_type === 'application/pdf' ? 'PDF' : item.has_file ? 'Image' : 'No file'}</span><span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${item.is_available ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-500'}`}>{item.is_available ? 'Live' : 'Hidden'}</span>
    </button>)}{draftId ? <div className="admin-surface rounded-xl p-3 ring-2 ring-sky-500"><span className="block text-sm font-bold">New device draft</span></div> : null}</div>
    <form onSubmit={(event) => void save(event)} className="admin-surface rounded-2xl p-5 sm:p-6"><div className="grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-semibold">Card title<input required minLength={2} maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Redmi Note 13 Pro Sensi" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" /></label>
      <label className="text-sm font-semibold">Device model<input required minLength={2} maxLength={100} value={deviceName} onChange={(event) => setDeviceName(event.target.value)} placeholder="Redmi Note 13 Pro" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" /></label>
      <label className="text-sm font-semibold">Search aliases<input maxLength={500} value={searchTerms} onChange={(event) => setSearchTerms(event.target.value)} placeholder="Redmi, Note 13, Xiaomi" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" /></label>
      <label className="text-sm font-semibold">Price in rupees<input type="number" min="0" step="1" required value={price} onChange={(event) => setPrice(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" /></label>
      <label className="text-sm font-semibold sm:col-span-2">Description<textarea maxLength={1200} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is included in this device guide?" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5" /></label>
      <label className="text-xs font-semibold text-slate-700">Customer download · PDF up to 10 MB or image up to 3 MB{products.find((item) => item.id === selectedId)?.has_file ? ` · Current: ${products.find((item) => item.id === selectedId)?.file_content_type === 'application/pdf' ? 'PDF' : 'Image'}` : ''}<input type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={(event) => setDownloadFile(event.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border border-slate-200 px-2 py-2" /></label>
      <div><label className="block text-xs font-semibold text-slate-700">Card thumbnail · maximum 3 MB{products.find((item) => item.id === selectedId)?.has_image ? ' · thumbnail already uploaded' : ''}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setImage(event.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border border-slate-200 px-2 py-2" /></label>
        {imagePreview ? <img src={imagePreview} alt="Device Sensi card thumbnail preview" className="mt-2 h-24 w-40 rounded-lg border border-slate-200 object-cover" /> : <p className="mt-2 text-xs text-slate-400">Upload a preview image for the customer card.</p>}</div>
    </div><div className="mt-4 flex flex-wrap items-center gap-4"><label className="inline-flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={available} onChange={(event) => setAvailable(event.target.checked)} />Show in device search</label>
      <button type="submit" disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-700 px-4 text-sm font-bold text-white disabled:opacity-60">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}Save device guide</button></div>
      {message ? <p role="status" className={`mt-3 text-sm ${message.endsWith('saved.') ? 'text-emerald-700' : 'text-slate-600'}`}>{message}</p> : null}
    </form>
  </div>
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
      form.set('title', product.title)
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
          <p className="mt-1 text-xs text-zinc-500">{product.kind === 'pdf' ? product.has_pdf ? 'PDF uploaded' : 'PDF not uploaded' : 'Device sensitivity service'}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase ${product.is_available ? 'bg-emerald-500/15 text-emerald-200' : 'bg-amber-500/15 text-amber-200'}`}>
          {product.is_available ? 'Live' : 'Coming soon'}
        </span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[150px_1fr_auto] sm:items-end">
        <label className="text-xs text-zinc-300">
          Price (₹)
          <input type="number" min="0" step="1" required value={price} onChange={(event) => setPrice(event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm text-white" />
        </label>
        {product.kind === 'pdf' ? (
          <label className="text-xs text-zinc-300">
            PDF file {product.has_pdf ? '(upload to replace)' : ''}
            <input type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-xs text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-zinc-100" />
          </label>
        ) : <div className="text-xs text-zinc-500">No PDF needed for generated device settings</div>}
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

async function uploadApkFile(file: File, token: string, productId: string) {
  const contentType = file.type || 'application/vnd.android.package-archive'
  const prepare = await fetch('/api/admin/special-sensi/upload', {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ asset: 'apk', contentType, size: file.size }),
  })
  const ticket = await prepare.json().catch(() => null) as { sessionId?: string; chunkSize?: number; error?: string } | null
  if (!prepare.ok || !ticket?.sessionId || !ticket.chunkSize) throw new Error(ticket?.error || 'Could not prepare secure APK upload')
  try {
    const totalParts = Math.ceil(file.size / ticket.chunkSize)
    for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
      const chunk = file.slice((partNumber - 1) * ticket.chunkSize, partNumber * ticket.chunkSize)
      const response = await fetch('/api/admin/special-sensi/upload-part', {
        method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', 'x-special-sensi-session': ticket.sessionId, 'x-special-sensi-part': String(partNumber) }, body: chunk,
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null
        throw new Error(body?.error || `APK upload stopped at part ${partNumber}/${totalParts}`)
      }
    }
    const finish = await fetch('/api/admin/special-sensi/upload-complete', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: ticket.sessionId, asset: 'apk', contentType, size: file.size, productId }),
    })
    const result = await finish.json().catch(() => null) as { key?: string; error?: string } | null
    if (!finish.ok || !result?.key) throw new Error(result?.error || 'Could not finish APK upload')
    return result.key
  } catch (error) {
    void fetch('/api/admin/special-sensi/upload-abort', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: ticket.sessionId }) })
    throw error
  }
}

function ApkProductEditor({ product, token, onSaved }: { product?: AdminProduct; token: string; onSaved: (product: AdminProduct) => void }) {
  const [title, setTitle] = useState(product?.title ?? 'Android APK')
  const [price, setPrice] = useState(String(product?.price_inr ?? 0))
  const [available, setAvailable] = useState(product?.is_available ?? false)
  const [file, setFile] = useState<File | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState(product?.image_url ?? '')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!product) return
    setTitle(product.title); setPrice(String(product.price_inr)); setAvailable(product.is_available)
  }, [product])
  useEffect(() => {
    if (!image) { setImagePreview(product?.image_url ?? ''); return }
    const objectUrl = URL.createObjectURL(image)
    setImagePreview(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [image, product?.image_url])

  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setMessage('')
    try {
      if (!product) throw new Error('APK product settings are unavailable')
      if (file && file.size > 500 * 1024 * 1024) throw new Error('APK must be 500 MB or smaller')
      if (image && image.size > 3 * 1024 * 1024) throw new Error('Product image must be 3 MB or smaller')
      const key = file ? await uploadApkFile(file, token, product.id) : undefined
      const form = new FormData()
      form.set('title', title); form.set('priceInr', price); form.set('isAvailable', String(available))
      if (key && file) { form.set('pdfKey', key); form.set('fileName', file.name) }
      if (image) form.set('image', image)
      const response = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form })
      const body = await response.json().catch(() => null) as { product?: AdminProduct; error?: string } | null
      if (!response.ok || !body?.product) throw new Error(body?.error || 'Could not save APK product settings')
      onSaved(body.product); setFile(null); setImage(null); setMessage('Saved')
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Could not save APK product') }
    finally { setSaving(false) }
  }
  return <form onSubmit={(event) => void save(event)} className="surface-card rounded-2xl p-5">
    <h2 className="font-display text-xl font-bold">APK product card</h2>
    <p className="mt-1 text-xs text-zinc-400">Set its title, image, and any whole-rupee price, including ₹0. APK files are uploaded in chunks, up to 500 MB.</p>
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      <label className="text-xs text-zinc-300">Product title<input required minLength={2} maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-zinc-300">Price (₹)<input type="number" min="0" step="1" required value={price} onChange={(event) => setPrice(event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm" /></label>
      <label className="text-xs text-zinc-300 sm:col-span-2">APK file {product?.has_pdf ? `· current: ${product.file_name || 'uploaded APK'}` : '· required before it goes live'}<input type="file" accept=".apk,application/vnd.android.package-archive,application/zip,application/octet-stream" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border border-white/15 bg-black/50 px-2 py-2 text-xs text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white" /><span className="mt-1 block text-zinc-500">Check that you trust the APK and its permissions before publishing it.</span></label>
      <label className="text-xs text-zinc-300 sm:col-span-2">Card image {product?.has_image ? '· uploaded, choose another to replace' : '· optional'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setImage(event.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border border-white/15 bg-black/50 px-2 py-2 text-xs text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white" /><span className="mt-1 block text-zinc-500">PNG, JPEG, or WebP · up to 3 MB. Image replaces the current card image when saved.</span></label>
    </div>
    {imagePreview ? <img src={imagePreview} alt="APK product card preview" className="mt-4 aspect-video w-full max-w-lg rounded-xl border border-white/10 bg-black object-cover" /> : null}
    <label className="mt-4 inline-flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={available} onChange={(event) => setAvailable(event.target.checked)} />Show APK card in the store</label>
    <div className="mt-4 flex items-center gap-3"><button type="submit" disabled={saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-sm font-bold disabled:opacity-50">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}Save APK settings</button>{message ? <p role="status" className={`text-xs ${message === 'Saved' ? 'text-emerald-300' : 'text-rose-300'}`}>{message}</p> : null}</div>
  </form>
}

function ApkProductsAdmin({ products, token, onSaved }: { products: AdminProduct[]; token: string; onSaved: (product: AdminProduct) => void }) {
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const createProduct = async () => {
    setCreating(true)
    setError('')
    try {
      const response = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
      })
      const body = await response.json() as { product?: AdminProduct; error?: string }
      if (!response.ok || !body.product) throw new Error(body.error || 'Could not add an APK product')
      onSaved(body.product)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add an APK product')
    } finally {
      setCreating(false)
    }
  }
  return <div className="mb-6 space-y-4">
    <div className="admin-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 sm:p-5">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Android downloads</p><h2 className="font-display mt-1 text-xl font-bold">APK product cards</h2><p className="mt-1 text-sm text-zinc-500">Add as many APK cards as needed. Each card has its own image, file, price, and visibility.</p></div>
      <button type="button" onClick={() => void createProduct()} disabled={creating} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-zinc-800 disabled:opacity-60">{creating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <span aria-hidden="true">＋</span>}Add APK</button>
    </div>
    {error ? <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
    <div className="grid gap-4 xl:grid-cols-2">
      {products.map((product) => <ApkProductEditor key={product.id} product={product} token={token} onSaved={onSaved} />)}
      {!products.length ? <div className="admin-surface rounded-2xl p-5 text-sm text-zinc-500">No APK products yet. Add the first card to start.</div> : null}
    </div>
  </div>
}

function SpecialOfferEditor({ offer, token, onSaved, onRemoved }: {
  offer?: AdminOffer
  token: string
  onSaved: (offer: AdminOffer) => void
  onRemoved?: (id: string) => void
}) {
  const [title, setTitle] = useState(offer?.title ?? '')
  const [productUrl, setProductUrl] = useState(offer?.product_url ?? '')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState(offer?.image_url ?? '')
  const [fee, setFee] = useState(String(offer?.platform_fee_inr ?? 5))
  const [available, setAvailable] = useState(offer?.is_available ?? true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(offer?.image_url ?? '')
      return
    }
    const objectUrl = URL.createObjectURL(imageFile)
    setPreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [imageFile, offer?.image_url])

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      const form = new FormData()
      form.set('action', 'save')
      if (offer?.id) form.set('id', offer.id)
      form.set('title', title)
      form.set('productUrl', productUrl)
      form.set('platformFeeInr', fee)
      form.set('isAvailable', String(available))
      if (imageFile) form.set('image', imageFile)
      const response = await fetch('/api/admin/offers', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form })
      const body = await response.json() as { offer?: AdminOffer; error?: string }
      if (!response.ok || !body.offer) throw new Error(body.error || 'Could not save this offer')
      onSaved(body.offer)
      setTitle(body.offer.title)
      setProductUrl(body.offer.product_url)
      setFee(String(body.offer.platform_fee_inr))
      setAvailable(body.offer.is_available)
      setImageFile(null)
      setMessage('Saved')
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Could not save this offer')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!offer || saving) return
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/admin/offers', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: (() => { const form = new FormData(); form.set('action', 'remove'); form.set('id', offer.id); return form })(),
      })
      const body = await response.json() as { error?: string }
      if (!response.ok) throw new Error(body.error || 'Could not remove this offer')
      onRemoved?.(offer.id)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Could not remove this offer')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="rounded-xl border border-white/10 bg-black/30 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-zinc-300 sm:col-span-2">Product name
          <input required minLength={2} maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Gaming headset offer" className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2.5 text-sm text-white" />
        </label>
        <label className="text-xs text-zinc-300 sm:col-span-2">Flipkart product link
          <input required type="url" value={productUrl} onChange={(event) => setProductUrl(event.target.value)} placeholder="https://www.flipkart.com/..." className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2.5 text-sm text-white" />
        </label>
        <label className="text-xs text-zinc-300 sm:col-span-2">Upload product screenshot/photo {imageFile ? `· ${imageFile.name}` : offer?.image_url ? '(optional: upload to replace)' : '(required)'}
          <input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" required={!offer?.image_url} onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} className="mt-1 block w-full rounded-lg border border-white/15 bg-black/50 px-2 py-2 text-xs text-zinc-300 file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-zinc-100" />
          <span className="mt-1 block text-[11px] text-zinc-500">PNG, JPG, or WebP · up to 8 MB</span>
        </label>
        <label className="text-xs text-zinc-300">Platform fee (₹)
          <input type="number" min="0" step={1} required value={fee} onChange={(event) => setFee(event.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2.5 text-sm text-white" />
        </label>
        <label className="inline-flex items-center gap-2 self-end pb-2 text-xs text-zinc-300">
          <input type="checkbox" checked={available} onChange={(event) => setAvailable(event.target.checked)} /> Show offer on website
        </label>
      </div>
      {previewUrl ? <img src={previewUrl} alt={title || 'Offer screenshot preview'} className="mt-3 max-h-48 max-w-full rounded-lg border border-white/10 bg-white object-contain" /> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
          {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
          {offer ? 'Save offer' : 'Add offer'}
        </button>
        {offer ? <button type="button" onClick={() => void remove()} disabled={saving} className="min-h-10 rounded-lg border border-rose-400/30 px-4 py-2 text-xs font-semibold text-rose-200 disabled:opacity-50">Remove</button> : null}
      </div>
      {message ? <p role="status" className={`mt-2 text-xs ${message === 'Saved' ? 'text-emerald-300' : 'text-rose-300'}`}>{message}</p> : null}
    </form>
  )
}

function SpecialOffersAdmin({ token }: { token: string }) {
  const [offers, setOffers] = useState<AdminOffer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/offers', { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' })
      const body = await response.json() as { offers?: AdminOffer[]; error?: string }
      if (!response.ok) throw new Error(body.error || 'Could not load special offers')
      setOffers(body.offers ?? [])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load special offers')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [token])

  const updateOffer = (saved: AdminOffer) => setOffers((current) => current.some((offer) => offer.id === saved.id)
    ? current.map((offer) => offer.id === saved.id ? saved : offer)
    : [saved, ...current])

  return (
    <div className="surface-card mb-6 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-display text-xl font-bold">Flipkart special offers</h2><p className="mt-1 text-xs text-zinc-400">Set the name, product link, upload a screenshot/photo, and choose any whole-rupee platform fee. The product is paid separately on Flipkart after your approval.</p></div>
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-zinc-200 disabled:opacity-50">Refresh offers</button>
      </div>
      <div className="mt-4 space-y-3">
        <SpecialOfferEditor token={token} onSaved={updateOffer} />
        {offers.map((offer) => <SpecialOfferEditor key={offer.id} offer={offer} token={token} onSaved={updateOffer} onRemoved={(id) => setOffers((current) => current.filter((item) => item.id !== id))} />)}
        {!loading && !offers.length ? <p className="text-xs text-zinc-500">No offers yet. Add one above to show the first card.</p> : null}
        {error ? <p role="alert" className="text-xs text-rose-300">{error}</p> : null}
      </div>
    </div>
  )
}

function StoreAdminPage() {
  const [token, setToken] = useState('')
  const [password, setPassword] = useState('')
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [summary, setSummary] = useState<AdminSummary>({ total_order_count: 0, approved_order_count: 0, rejected_order_count: 0, approved_amount_inr: 0, today_order_count: 0, today_approved_order_count: 0, today_rejected_order_count: 0, today_approved_amount_inr: 0, daily_earnings: [] })
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [storeHours, setStoreHours] = useState<AdminStoreHours>({ opensAtMinute: 660, closesAtMinute: 1200, manualMode: 'scheduled' })
  const [activeSection, setActiveSection] = useState<AdminSection>('dashboard')
  const [earningsView, setEarningsView] = useState<'per-day' | 'total'>('total')
  const [selectedEarningDate, setSelectedEarningDate] = useState('')
  const [savingHours, setSavingHours] = useState(false)
  const [hoursMessage, setHoursMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [updating, setUpdating] = useState('')
  const [showCleared, setShowCleared] = useState(false)
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('pending')
  const [orderSearch, setOrderSearch] = useState('')
  const [proofImage, setProofImage] = useState('')
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [copiedOrderId, setCopiedOrderId] = useState('')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [viewedProof, setViewedProof] = useState('')
  const [setup, setSetup] = useState<SetupStatus | null>(null)
  const liveClient = useRef<ReturnType<typeof createRealtimeClient> | null>(null)
  const liveSubscription = useRef<{ unsubscribe: () => void } | null>(null)
  const liveStarting = useRef(false)
  const refreshInFlight = useRef(false)
  const refreshQueued = useRef(false)
  const lastSummaryAt = useRef(0)
  const seenProofs = useRef<Set<string> | null>(null)
  const proofCache = useRef(new Map<string, Promise<Blob>>())
  const audio = useRef<AudioContext | null>(null)
  const soundEnabled = useRef(true)
  const [soundState, setSoundState] = useState<'locked' | 'on' | 'off'>('locked')
  const [notice, setNotice] = useState('')

  const loadProof = useCallback<LoadProof>((id, version) => {
    const key = `${id}:${version ?? ''}`
    const cached = proofCache.current.get(key)
    if (cached) return cached
    const request = fetch(`/api/admin/orders/${encodeURIComponent(id)}/proof`, {
      headers: { authorization: `Bearer ${token}` }, cache: 'no-store',
    }).then((response) => {
      if (!response.ok) throw new Error('Could not load payment screenshot')
      return response.blob()
    }).catch((error: unknown) => { proofCache.current.delete(key); throw error })
    if (proofCache.current.size >= 12) {
      const oldest = proofCache.current.keys().next().value
      if (oldest) proofCache.current.delete(oldest)
    }
    proofCache.current.set(key, request)
    return request
  }, [token])

  const unlockSound = () => {
    if (!soundEnabled.current) return
    try {
      const context = audio.current ?? new AudioContext()
      audio.current = context
      void context.resume().then(() => setSoundState(context.state === 'running' ? 'on' : 'locked')).catch(() => undefined)
    } catch { /* Visual notifications remain available. */ }
  }

  const toggleSound = () => {
    if (soundEnabled.current && soundState === 'on') {
      soundEnabled.current = false
      setSoundState('off')
    } else {
      soundEnabled.current = true
      unlockSound()
      if (audio.current?.state === 'running') playAdminBell(audio.current)
    }
  }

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
        if (Array.isArray(snapshot.data)) {
          void refresh(accessToken, false, false, true)
        }
      })
      liveClient.current = client
      liveSubscription.current = subscription
    } catch {
      // The existing periodic refresh remains a fallback if the WebSocket is unavailable.
    } finally {
      liveStarting.current = false
    }
  }

  const refresh = async (accessToken = token, loadHours = false, loadProducts = false, background = false) => {
    if (!accessToken) return
    if (refreshInFlight.current) { refreshQueued.current = true; if (!background) lastSummaryAt.current = 0; return }
    refreshInFlight.current = true
    const includeSummary = !background || Date.now() - lastSummaryAt.current > 60_000
    if (!background) { setLoading(true); setError('') }
    try {
      const headers = { authorization: `Bearer ${accessToken}` }
      const [response, productResponse, hoursResponse] = await Promise.all([
        fetch(`/api/admin/orders${includeSummary ? '' : '?compact=1'}`, { headers, cache: 'no-store' }),
        loadProducts ? fetch('/api/admin/products', { headers, cache: 'no-store' }) : Promise.resolve(null),
        loadHours ? fetch('/api/admin/store-hours', { headers, cache: 'no-store' }) : Promise.resolve(null),
      ])
      const body = await response.json() as { orders?: AdminOrder[]; summary?: Partial<AdminSummary>; error?: string }
      if (!response.ok) throw new Error(body.error || 'Admin access failed')
      setOrders(body.orders ?? [])
      const proofs = new Set((body.orders ?? []).filter((order) => order.status === 'pending' && order.has_payment_proof && order.payment_proof_status === 'manual_review' && !order.admin_archived_at).map((order) => `${order.id}:${order.payment_proof_uploaded_at ?? ''}`))
      if (seenProofs.current && [...proofs].some((key) => !seenProofs.current?.has(key))) {
        setNotice('New payment screenshot ready for approval')
        if (soundEnabled.current && audio.current?.state === 'running') playAdminBell(audio.current)
      }
      seenProofs.current = proofs
      if (body.summary) { lastSummaryAt.current = Date.now(); setSummary({
        total_order_count: body.summary?.total_order_count ?? 0,
        approved_order_count: body.summary?.approved_order_count ?? 0,
        rejected_order_count: body.summary?.rejected_order_count ?? 0,
        approved_amount_inr: body.summary?.approved_amount_inr ?? 0,
        today_order_count: body.summary?.today_order_count ?? 0,
        today_approved_order_count: body.summary?.today_approved_order_count ?? 0,
        today_rejected_order_count: body.summary?.today_rejected_order_count ?? 0,
        today_approved_amount_inr: body.summary?.today_approved_amount_inr ?? 0,
        daily_earnings: body.summary?.daily_earnings ?? [],
      }) }
      if (productResponse) {
        const productBody = await productResponse.json() as { products?: AdminProduct[]; error?: string }
        if (!productResponse.ok) throw new Error(productBody.error || 'Could not load products')
        setProducts(productBody.products ?? [])
      }
      if (hoursResponse?.ok) {
        const hoursBody = await hoursResponse.json() as AdminStoreHours & { error?: string }
        setStoreHours({ opensAtMinute: hoursBody.opensAtMinute, closesAtMinute: hoursBody.closesAtMinute, manualMode: hoursBody.manualMode })
      }
      setToken(accessToken)
      sessionStorage.setItem('sensistore:admin-token', accessToken)
      void startLiveUpdates(accessToken)
    } catch (reason) {
      if (!background) setError(reason instanceof Error ? reason.message : 'Could not load orders')
    } finally {
      if (!background) setLoading(false)
      refreshInFlight.current = false
      if (refreshQueued.current) {
        refreshQueued.current = false
        window.setTimeout(() => void refresh(accessToken, false, false, true), 150)
      }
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
      await refresh(body.session, true, true)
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
    if (saved) void refresh(saved, true, true)
    // The initial session token is intentionally loaded only once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!token) return
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(token, false, false, true) }, 20_000)
    window.addEventListener('pointerdown', unlockSound, { once: true })
    window.addEventListener('keydown', unlockSound, { once: true })
    return () => { window.clearInterval(timer); window.removeEventListener('pointerdown', unlockSound); window.removeEventListener('keydown', unlockSound) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 7000)
    return () => window.clearTimeout(timer)
  }, [notice])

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
      if (action === 'approve') {
        if (proofImage) URL.revokeObjectURL(proofImage)
        setProofImage('')
        setSelectedOrderId('')
      }
      await refresh(token)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update this order')
    } finally {
      setUpdating('')
    }
  }

  const openProof = async (id: string) => {
    setSelectedOrderId(id)
    const order = orders.find((item) => item.id === id)
    try {
      const blobUrl = URL.createObjectURL(await loadProof(id, order?.payment_proof_uploaded_at))
      setProofImage((previous) => { if (previous) URL.revokeObjectURL(previous); return blobUrl })
      if (order?.payment_proof_uploaded_at) setViewedProof(`${id}:${order.payment_proof_uploaded_at}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load payment screenshot')
    }
  }

  const setArchived = async (status: 'paid' | 'rejected', action: 'clear' | 'restore', orderId?: string) => {
    const operation = `${action}:${status}:${orderId ?? 'all'}`
    setUpdating(operation)
    setError('')
    try {
      const response = await fetch('/api/admin/orders/archive', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ status, action, orderId }),
      })
      const body = await response.json() as { updatedCount?: number; error?: string }
      if (!response.ok) throw new Error(body.error || 'Could not update the order list')
      await refresh(token)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update the order list')
    } finally {
      setUpdating('')
    }
  }

  const saveStoreHours = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (storeHours.opensAtMinute >= storeHours.closesAtMinute) {
      setHoursMessage('Closing time must be later than opening time.')
      return
    }
    setSavingHours(true)
    setHoursMessage('')
    try {
      const response = await fetch('/api/admin/store-hours', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(storeHours),
      })
      const body = await response.json() as { settings?: AdminStoreHours; error?: string }
      if (!response.ok || !body.settings) throw new Error(body.error || 'Could not save website hours')
      setStoreHours(body.settings)
      setHoursMessage('Website hours saved.')
    } catch (reason) {
      setHoursMessage(reason instanceof Error ? reason.message : 'Could not save website hours')
    } finally {
      setSavingHours(false)
    }
  }

  const reloadStoreHours = async () => {
    if (!token) return
    setSavingHours(true)
    setHoursMessage('')
    try {
      const response = await fetch('/api/admin/store-hours', {
        headers: { authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      const body = await response.json() as AdminStoreHours & { error?: string }
      if (!response.ok) throw new Error(body.error || 'Could not reload saved website hours')
      setStoreHours({ opensAtMinute: body.opensAtMinute, closesAtMinute: body.closesAtMinute, manualMode: body.manualMode })
      setHoursMessage('Saved hours reloaded.')
    } catch (reason) {
      setHoursMessage(reason instanceof Error ? reason.message : 'Could not reload saved website hours')
    } finally {
      setSavingHours(false)
    }
  }

  const setManualStoreMode = async (manualMode: AdminStoreHours['manualMode']) => {
    setSavingHours(true)
    setHoursMessage('')
    try {
      const response = await fetch('/api/admin/store-hours', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ...storeHours, manualMode }),
      })
      const body = await response.json() as { settings?: AdminStoreHours; error?: string }
      if (!response.ok || !body.settings) throw new Error(body.error || 'Could not change store availability')
      setStoreHours(body.settings)
      setHoursMessage(manualMode === 'scheduled' ? 'Scheduled hours restored.' : `Store is ${manualMode === 'open' ? 'open' : 'closed'} now.`)
    } catch (reason) {
      setHoursMessage(reason instanceof Error ? reason.message : 'Could not change store availability')
    } finally { setSavingHours(false) }
  }

  const signOut = () => {
    if (proofImage) URL.revokeObjectURL(proofImage)
    setProofImage('')
    liveSubscription.current?.unsubscribe()
    liveClient.current?.close()
    liveSubscription.current = null
    liveClient.current = null
    proofCache.current.clear()
    seenProofs.current = null
    audio.current?.close().catch(() => undefined)
    audio.current = null
    setSoundState('locked')
    setNotice('')
    sessionStorage.removeItem('sensistore:admin-token')
    setToken('')
    setPassword('')
    setOrders([])
    setSummary({ total_order_count: 0, approved_order_count: 0, rejected_order_count: 0, approved_amount_inr: 0, today_order_count: 0, today_approved_order_count: 0, today_rejected_order_count: 0, today_approved_amount_inr: 0, daily_earnings: [] })
    setProducts([])
  }

  const normalizedOrderSearch = orderSearch.trim().toLocaleLowerCase()
  const latestEarningDate = summary.daily_earnings[0]?.earning_date ?? ''
  const earliestEarningDate = summary.daily_earnings[summary.daily_earnings.length - 1]?.earning_date ?? ''
  const visibleEarningDate = summary.daily_earnings.some((day) => day.earning_date === selectedEarningDate)
    ? selectedEarningDate
    : latestEarningDate
  const selectedEarning = summary.daily_earnings.find((day) => day.earning_date === visibleEarningDate)
  const searchedOrders = orders
    .filter((order) => Boolean(order.admin_archived_at) === showCleared)
    .filter((order) => !normalizedOrderSearch || [order.id, order.customer_name, order.product_title, order.product]
      .some((value) => String(value ?? '').toLocaleLowerCase().includes(normalizedOrderSearch)))
  const matchesOrderFilter = (order: AdminOrder, filter: OrderFilter) => filter === 'all'
    || (filter === 'pending' && order.status === 'pending' && Boolean(order.has_payment_proof) && order.payment_proof_status === 'manual_review')
    || (filter === 'needs-proof' && order.status === 'pending' && !order.has_payment_proof)
    || (filter === 'uploaded' && Boolean(order.has_payment_proof))
    || (filter === 'paid' && order.status === 'paid')
    || (filter === 'rejected' && order.status === 'rejected')
  const visibleOrders = searchedOrders
    .filter((order) => matchesOrderFilter(order, orderFilter))
    .sort((left, right) => orderFilter === 'all' && left.status !== right.status
      ? (left.status === 'pending' ? -1 : right.status === 'pending' ? 1 : 0)
      : new Date(right.created_at).getTime() - new Date(left.created_at).getTime())
  const uploadedProofCount = orders.filter((order) => Boolean(order.has_payment_proof)).length
  const orderStats: { label: string; value: number | string; note: string; icon: typeof ShoppingBag; tone: string }[] = [
    { label: 'Total Orders', value: summary.total_order_count, note: 'All customer orders', icon: ShoppingBag, tone: 'blue' },
    { label: 'Approved', value: summary.approved_order_count, note: 'Payments approved', icon: BadgeCheck, tone: 'green' },
    { label: 'Rejected', value: summary.rejected_order_count, note: 'Payments rejected', icon: CircleHelp, tone: 'red' },
    { label: 'SS Uploaded', value: uploadedProofCount, note: 'Loaded orders with proof', icon: CreditCard, tone: 'sky' },
  ]
  const copyOrderId = async (id: string) => {
    try { await navigator.clipboard.writeText(id); setCopiedOrderId(id); window.setTimeout(() => setCopiedOrderId((current) => current === id ? '' : current), 1800) }
    catch { setError('Could not copy the order ID. Please select it and copy manually.') }
  }

  const navigation: { id: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: ShoppingBag },
    { id: 'data', label: 'Store Data', icon: FolderKanban },
    { id: 'special-sensi', label: 'Special Sensi', icon: Settings2 },
    { id: 'device-sensi', label: 'Device Sensi', icon: Smartphone },
    { id: 'apk', label: 'APK Product', icon: Package },
    { id: 'offers', label: 'Special Offers', icon: Zap },
    { id: 'website', label: 'Website Controls', icon: Gauge },
    { id: 'earnings', label: 'Earnings', icon: Wallet },
  ]
  const currentPage = navigation.find((item) => item.id === activeSection)?.label ?? 'Dashboard'
  const selectedOrder = orders.find((order) => order.id === selectedOrderId)
  const latestOrders = [...orders].sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime()).slice(0, 7)
  const navigate = (section: AdminSection) => { setActiveSection(section); setMobileNavOpen(false) }
  const dashboardStats: { label: string; value: string | number; hint: string; icon: typeof LayoutDashboard; tone: string }[] = [
    { label: 'Total Orders', value: summary.total_order_count, hint: 'All orders received', icon: ShoppingBag, tone: 'blue' },
    { label: 'Approved Orders', value: summary.approved_order_count, hint: 'Payments approved', icon: BadgeCheck, tone: 'green' },
    { label: 'Rejected Orders', value: summary.rejected_order_count, hint: 'Payments rejected', icon: CircleHelp, tone: 'amber' },
    { label: 'Total Earnings', value: `₹${Number(summary.approved_amount_inr).toLocaleString('en-IN')}`, hint: 'From approved orders', icon: Wallet, tone: 'green' },
  ]

  return (
    <main className="admin-shell min-h-screen bg-[#F7F9FC] text-slate-900">
      {notice && token ? <button type="button" role="status" onClick={() => { navigate('orders'); setOrderFilter('pending'); setNotice('') }} className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl bg-emerald-700 px-5 py-4 text-sm font-semibold text-white shadow-xl"><Bell className="h-5 w-5" />{notice}</button> : null}
      {token ? <button type="button" onClick={toggleSound} className="fixed bottom-5 left-5 z-40 flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-md">{soundState === 'off' ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}{soundState === 'off' ? 'Sound off' : soundState === 'on' ? 'Sound on' : 'Enable sound'}</button> : null}
      <div className={`${token ? '' : 'mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10'}`}>
        <div className="mb-8 flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-200"><Store className="h-5 w-5" /></div><div><p className="text-lg font-bold tracking-tight">SensiStore</p><p className="text-[10px] font-bold tracking-[.18em] text-slate-500">ADMIN PANEL</p></div></div>

        {setup && !token ? (
          <section aria-label="Backend setup status" className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Backend setup</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {([
                ['Neon database', setup.databaseReachable ? 'Connected' : setup.databaseConfigured ? 'Cannot connect' : 'DATABASE_URL missing'],
                ['UPI', setup.upiConfigured ? 'Configured' : 'UPI_VPA missing'],
                ['Admin access', setup.adminConfigured ? 'Configured' : 'ADMIN_TOKEN missing/too short'],
                ['Neon Object Storage', setup.objectStorageConfigured ? 'Connected' : 'Not configured'],
                ['Neon Realtime', setup.realtimeConfigured ? 'Configured' : 'Not configured'],
                ['Brazilian PDF', setup.pdfAvailable ? 'Private bucket ready' : 'Missing in private bucket'],
              ] as const).map(([label, status]) => (
                <div key={label} className="rounded-xl border border-slate-200 bg-white px-3 py-3 shadow-sm">
                  <p className="text-zinc-500">{label}</p>
              <p className={status === 'Connected' || status === 'Configured' || status === 'Private bucket ready' ? 'mt-1 font-semibold text-emerald-700' : 'mt-1 font-semibold text-amber-700'}>{status}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {!token ? (
          <form className="admin-login-card mt-7 max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/70" onSubmit={(event) => void login(event)}>
            <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-blue-700"><ShieldCheck className="h-6 w-6" /></div><h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back, Admin</h1><p className="mt-1 text-sm text-slate-500">Sign in to manage your SensiStore operations.</p>
            <label htmlFor="admin-password" className="mt-6 block text-sm font-semibold text-slate-700">Admin password</label>
            <div className="mt-2 flex gap-2">
              <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm" />
              <button type="submit" disabled={!password || loading} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-blue-200 transition hover:bg-blue-700 disabled:opacity-50">
                {loading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LockKeyhole className="h-4 w-4" aria-hidden="true" />} Login
              </button>
            </div>
          </form>
        ) : (
          <div className="admin-app-layout min-h-screen">
            <aside className={`admin-sidebar ${sidebarCollapsed ? 'is-collapsed' : 'is-expanded'} ${mobileNavOpen ? 'is-open' : ''}`}>
              <div className="admin-brand"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-600 text-white"><Store className="h-5 w-5" /></div><div className="admin-brand-copy"><p className="font-bold tracking-tight text-slate-900">SensiStore</p><p className="text-[9px] font-bold tracking-[.18em] text-slate-500">ADMIN PANEL</p></div><button type="button" aria-label="Close navigation" className="admin-mobile-close" onClick={() => setMobileNavOpen(false)}><X className="h-5 w-5" /></button></div>
              <p className="admin-nav-caption">WORKSPACE</p>
              <nav aria-label="Admin sections" className="admin-nav">{navigation.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={activeSection === id ? 'page' : undefined} title={sidebarCollapsed ? label : undefined} onClick={() => navigate(id)} className={`admin-nav-item ${activeSection === id ? 'is-active' : ''}`}><Icon className="h-[18px] w-[18px] shrink-0" /><span className="admin-nav-label">{label}</span></button>)}</nav>
              <div className="admin-sidebar-bottom"><div className="admin-secure-chip"><ShieldCheck className="h-4 w-4" /><span className="admin-nav-label">Secure admin session</span></div><button type="button" onClick={signOut} className="admin-signout"><ExternalLink className="h-4 w-4" /><span className="admin-nav-label">Sign out</span></button></div>
            </aside>
            {mobileNavOpen ? <button aria-label="Close navigation overlay" className="admin-drawer-backdrop" onClick={() => setMobileNavOpen(false)} /> : null}
            <div className={`admin-main ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''}`}>
              <header className="admin-topbar"><div className="flex min-w-0 items-center gap-3"><button type="button" className="admin-menu-button" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu className="h-5 w-5" /></button><button type="button" className="admin-collapse-button" aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setSidebarCollapsed((value) => !value)}>{sidebarCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}</button><div className="min-w-0"><p className="truncate text-xs text-slate-500">SensiStore <span className="px-1.5 text-slate-300">/</span> <span className="font-semibold text-slate-700">{currentPage}</span></p><p className="mt-0.5 truncate text-sm font-semibold text-slate-900">Store administration</p></div></div><div className="admin-topbar-right"><span className="admin-session-tag"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Admin session active</span><button type="button" onClick={signOut} className="admin-topbar-signout">Sign out</button></div></header>
              <div className="admin-content admin-dashboard-enter">
                {activeSection === 'dashboard' ? <>
                  <div className="admin-page-heading"><div><p className="admin-eyebrow">STORE OVERVIEW</p><h1>Welcome back, Admin</h1><p>Manage your SensiStore operations from one place.</p></div><button type="button" onClick={() => void refresh(token, true, true)} disabled={loading} className="admin-secondary-button"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh data</button></div>
                  <div className="admin-stat-grid">
                    {dashboardStats.map(({ label, value, hint, icon: Icon, tone }) => <article key={label} className={`admin-stat-card tone-${tone}`}><div className="admin-stat-top"><span>{label}</span><span className="admin-stat-icon"><Icon className="h-[19px] w-[19px]" /></span></div><p className="admin-stat-value">{typeof value === 'string' ? value : Number(value).toLocaleString('en-IN')}</p><p className="admin-stat-hint">{hint}</p></article>)}
                  </div>
                  <section className="admin-panel-card mt-6"><div className="admin-panel-heading"><div><h2>Recent orders</h2><p>Latest orders recorded by the store</p></div><button type="button" onClick={() => navigate('orders')} className="admin-link-button">View all orders <span aria-hidden="true">→</span></button></div>
                    <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Order ID</th><th>Product</th><th>Amount</th><th>Payment proof</th><th>Status</th><th>Action</th></tr></thead><tbody>{latestOrders.map((order) => <tr key={order.id}><td><span className="font-mono text-xs text-slate-500">{order.id.slice(0, 14)}</span></td><td><span className="font-semibold text-slate-800">{order.product_title || order.product}</span></td><td className="font-semibold">₹{Number(order.amount_inr).toLocaleString('en-IN')}</td><td>{order.has_payment_proof ? <span className="admin-proof-ready">Uploaded</span> : <span className="admin-proof-missing">Not uploaded</span>}</td><td><OrderStatus status={order.status} /></td><td><button type="button" onClick={() => { navigate('orders'); setOrderSearch(order.id) }} className="admin-row-action">View order</button></td></tr>)}{!latestOrders.length ? <tr><td colSpan={6} className="admin-table-empty">{loading ? 'Loading orders…' : 'No orders have been recorded yet.'}</td></tr> : null}</tbody></table></div>
                  </section>
                  <div className="admin-lower-grid"><section className="admin-panel-card"><div className="admin-panel-heading"><div><h2>Today’s summary</h2><p>Activity and approved earnings today · IST</p></div><Clock3 className="h-5 w-5 text-slate-400" /></div><div className="admin-today-grid">{[['Orders today', summary.today_order_count], ['Approved', summary.today_approved_order_count], ['Rejected', summary.today_rejected_order_count], ['Earnings today', `₹${Number(summary.today_approved_amount_inr).toLocaleString('en-IN')}`]].map(([label, value]) => <div key={String(label)}><span>{label}</span><strong>{typeof value === 'string' ? value : Number(value).toLocaleString('en-IN')}</strong></div>)}</div></section>
                    <section className="admin-panel-card"><div className="admin-panel-heading"><div><h2>Quick actions</h2><p>Jump to a common task</p></div><Zap className="h-5 w-5 text-blue-500" /></div><div className="admin-quick-actions">{([{ id: 'orders', label: 'Manage orders', icon: CreditCard }, { id: 'data', label: 'Manage products', icon: FolderKanban }, { id: 'offers', label: 'Special offers', icon: Zap }, { id: 'website', label: 'Website controls', icon: Gauge }] as const).map(({ id, label, icon: Icon }) => <button type="button" key={id} onClick={() => navigate(id)}><span><Icon className="h-4 w-4" /></span>{label}<ChevronDown className="ml-auto h-4 w-4 -rotate-90 text-slate-400" /></button>)}</div></section></div>
                </> : null}
            {activeSection === 'data' ? <><div className="admin-page-heading"><div><p className="admin-eyebrow">CATALOG MANAGEMENT</p><h1>Store Data</h1><p>Manage product prices, PDF files and product availability.</p></div></div><div className="admin-panel-card mb-6 p-5">
              <h2 className="text-xl font-bold">Products, prices & PDFs</h2>
              <p className="mt-1 mb-4 text-sm text-slate-500">Upload a PDF and mark a Coming Soon item available. Set any whole-rupee price, including ₹0.</p>
              <div className="space-y-3">
                {products.filter((product) => product.kind !== 'apk').map((product) => (
                  <ProductEditor
                    key={product.id}
                    product={product}
                    token={token}
                    onSaved={(updated) => setProducts((current) => current.map((item) => item.id === updated.id ? updated : item))}
                  />
                ))}
                {!products.length ? <p className="text-sm text-zinc-400">Product settings are unavailable.</p> : null}
              </div>
            </div></> : null}
            {activeSection === 'special-sensi' ? <><div className="admin-page-heading"><div><p className="admin-eyebrow">DEVICE TUNED PACKS</p><h1>Special Sensi</h1><p>Manage special sensitivity products and their configurations.</p></div></div><SpecialSensiEditor token={token} /></> : null}
            {activeSection === 'device-sensi' ? <><div className="admin-page-heading"><div><p className="admin-eyebrow">SEARCHABLE DEVICE LIBRARY</p><h1>Device Sensi Downloads</h1><p>Add one priced PDF or image download card for every phone model you support.</p></div></div><DeviceSensiEditor token={token} /></> : null}
            {activeSection === 'apk' ? <><div className="admin-page-heading"><div><p className="admin-eyebrow">ANDROID DOWNLOADS</p><h1>APK Product</h1><p>Manage downloadable APK products, files and visibility.</p></div></div><ApkProductsAdmin products={products.filter((product) => product.kind === 'apk')} token={token} onSaved={(updated) => setProducts((current) => current.some((item) => item.id === updated.id) ? current.map((item) => item.id === updated.id ? updated : item) : [...current, updated])} /></> : null}
            {activeSection === 'offers' ? <><div className="admin-page-heading"><div><p className="admin-eyebrow">PROMOTIONS</p><h1>Special Offers</h1><p>Manage promotional products and special offers.</p></div></div><SpecialOffersAdmin token={token} /></> : null}
            {activeSection === 'earnings' ? <><div className="admin-page-heading"><div><p className="admin-eyebrow">REVENUE REPORTING</p><h1>Earnings</h1><p>Track your store’s approved orders and revenue.</p></div></div><div className="admin-earnings mb-6 space-y-4">
              <div role="tablist" aria-label="Earnings view" className="surface-card grid grid-cols-2 gap-2 rounded-xl p-2">
                {([['per-day', 'Per day earning'], ['total', 'Total earning']] as const).map(([view, label]) => <button
                  key={view}
                  type="button"
                  role="tab"
                  aria-selected={earningsView === view}
                  onClick={() => setEarningsView(view)}
                  className={`min-h-11 rounded-lg px-3 py-2 text-sm font-bold transition-colors ${earningsView === view ? 'bg-rose-700 text-white' : 'text-zinc-400 hover:bg-white/5 hover:text-white'}`}
                >{label}</button>)}
              </div>
              {earningsView === 'total' ? <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="surface-card rounded-xl p-4">
                    <p className="text-xs text-zinc-400">Total earnings · approved orders</p>
                    <p className="mt-1 font-display text-2xl font-bold">₹{Number(summary.approved_amount_inr).toLocaleString('en-IN')}</p>
                  </div>
                  <div className="surface-card rounded-xl p-4">
                    <p className="text-xs text-zinc-400">Total approved orders</p>
                    <p className="mt-1 font-display text-2xl font-bold">{Number(summary.approved_order_count).toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </> : <>
                  <label className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 text-sm font-semibold text-zinc-200">
                    <span>Choose day</span>
                    <input
                      aria-label="Choose earning date"
                      type="date"
                      min={earliestEarningDate || undefined}
                      max={latestEarningDate || undefined}
                      value={visibleEarningDate}
                      disabled={!summary.daily_earnings.length}
                      onChange={(event) => setSelectedEarningDate(event.target.value)}
                      className="rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-white disabled:opacity-50"
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="surface-card rounded-xl p-4">
                      <p className="text-xs text-zinc-400">Approved orders on this day</p>
                      <p className="mt-1 font-display text-2xl font-bold">{Number(selectedEarning?.approved_order_count ?? 0).toLocaleString('en-IN')}</p>
                    </div>
                    <div className="surface-card rounded-xl p-4">
                      <p className="text-xs text-zinc-400">Earnings on this day</p>
                      <p className="mt-1 font-display text-2xl font-bold">₹{Number(selectedEarning?.approved_amount_inr ?? 0).toLocaleString('en-IN')}</p>
                    </div>
                  </div>
                </>}
              <p className="text-xs text-zinc-500">Only approved (paid) orders count. Clearing orders from the list does not remove them from these totals.</p>
            </div></> : null}
            {activeSection === 'website' ? <>
              <div className="admin-page-heading"><div><p className="admin-eyebrow">STORE AVAILABILITY</p><h1>Website Controls</h1><p>Manage your store availability and operating schedule.</p></div></div>
              <div className="admin-panel-card mb-6 max-w-3xl p-5 sm:p-6">
                <h2 className="text-xl font-bold">Store availability</h2>
                <p className="mt-1 text-sm text-slate-500">Open orders now, close them now, or return to your daily schedule. Scheduled time uses India Standard Time (IST).</p>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-black/25 p-2">
                  {([['open', 'Open now'], ['closed', 'Close now'], ['scheduled', 'Use schedule']] as const).map(([mode, label]) => (
                    <button key={mode} type="button" aria-pressed={storeHours.manualMode === mode} onClick={() => void setManualStoreMode(mode)} disabled={savingHours} className={`min-h-10 rounded-lg px-2 text-xs font-bold transition-colors ${storeHours.manualMode === mode ? mode === 'closed' ? 'bg-rose-700 text-white' : 'bg-emerald-700 text-white' : 'bg-white/5 text-zinc-300 hover:bg-white/10'} disabled:opacity-50`}>{label}</button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-zinc-500">Current mode: {storeHours.manualMode === 'scheduled' ? 'daily schedule' : `manual ${storeHours.manualMode}`}</p>
                <form onSubmit={(event) => void saveStoreHours(event)} className="mt-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm font-medium text-zinc-200">
                      Opens at
                      <input type="time" step={60} required value={minutesToTime(storeHours.opensAtMinute)} onChange={(event) => setStoreHours((current) => ({ ...current, opensAtMinute: timeToMinutes(event.target.value) }))} className="mt-2 block w-full rounded-lg border border-white/15 bg-black/50 px-3 py-3 text-white" />
                    </label>
                    <label className="text-sm font-medium text-zinc-200">
                      Closes at
                      <input type="time" step={60} required value={minutesToTime(storeHours.closesAtMinute)} onChange={(event) => setStoreHours((current) => ({ ...current, closesAtMinute: timeToMinutes(event.target.value) }))} className="mt-2 block w-full rounded-lg border border-white/15 bg-black/50 px-3 py-3 text-white" />
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                  <button type="submit" disabled={savingHours} className="inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                    {savingHours ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                    Save website hours
                  </button>
                  <button type="button" onClick={() => void reloadStoreHours()} disabled={savingHours} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-semibold text-zinc-200 disabled:opacity-50">
                    Reload saved times
                  </button>
                  </div>
                  {hoursMessage ? <p role="status" className={`mt-3 text-sm ${hoursMessage.includes('saved') ? 'text-emerald-300' : 'text-rose-300'}`}>{hoursMessage}</p> : null}
                </form>
              </div>
            </> : null}
            {activeSection === 'orders' ? <>
              <div className="admin-page-heading"><div><p className="admin-eyebrow">PAYMENTS & FULFILMENT</p><h1>Orders Management</h1><p>Review payment proofs, manage approvals and track customer orders.</p></div><button type="button" onClick={() => void refresh(token)} disabled={loading} className="admin-secondary-button"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button></div>
              <div className="admin-order-stat-grid">{orderStats.map(({ label, value, note, icon: Icon, tone }) => <article key={label} className={`admin-order-stat tone-${tone}`}><div className="admin-order-stat-icon"><Icon className="h-5 w-5" /></div><div className="min-w-0"><p>{label}</p><strong>{Number(value).toLocaleString('en-IN')}</strong><small>{note}</small></div></article>)}</div>
              <section className="admin-panel-card admin-orders-panel"><div className="admin-orders-toolbar"><label className="admin-search"><Search className="h-4 w-4" /><input type="search" value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="Search order ID, payer name or product..." /></label><label className="admin-cleared-toggle"><input type="checkbox" checked={showCleared} onChange={(event) => setShowCleared(event.target.checked)} /> Show cleared orders</label><div className="admin-toolbar-actions">{showCleared ? null : <><button type="button" onClick={() => void setArchived('paid', 'clear')} disabled={Boolean(updating) || loading} className="admin-secondary-button"><Archive className="h-4 w-4" /> Clear Paid</button><button type="button" onClick={() => void setArchived('rejected', 'clear')} disabled={Boolean(updating) || loading} className="admin-secondary-button"><Archive className="h-4 w-4" /> Clear Rejected</button></>}</div></div>
                <div className="admin-filter-row" role="group" aria-label="Filter orders by status">{([['pending', 'For Your Approval'], ['needs-proof', 'Needs Screenshot'], ['uploaded', 'SS Uploaded'], ['all', 'All Orders'], ['paid', 'Paid'], ['rejected', 'Rejected']] as const).map(([filter, label]) => <button key={filter} type="button" aria-pressed={orderFilter === filter} onClick={() => setOrderFilter(filter)} className={`admin-filter-chip ${orderFilter === filter ? 'is-selected' : ''}`}><span>{label}</span><strong>{searchedOrders.filter((order) => matchesOrderFilter(order, filter)).length}</strong></button>)}</div>
                <p className="admin-orders-note">Screenshot uploaded and payment approved are separate states. Approval remains manual; cleared orders remain in earnings and history.</p>
              </section>
              <div className="admin-order-card-list">{visibleOrders.map((order) => {
                const customer = order.customer_name?.trim() || 'Name not provided'
                const productKind = products.find((product) => product.id === order.product)?.kind
                const productType = productKind === 'apk' ? 'APK download' : productKind === 'generator' || order.product === 'generator' ? 'Sensi generator' : productKind === 'pdf' ? 'PDF download' : order.product.startsWith('special-') ? 'Special Sensi' : 'Digital product'
                return <article key={order.id} className={`admin-order-card order-${order.status}`}>
                  <section className="admin-order-card-section admin-order-customer"><div className="admin-customer-avatar">{customer === 'Name not provided' ? '?' : customer.charAt(0).toUpperCase()}</div><div className="admin-order-section-copy"><span className="admin-card-label">Customer / payer</span><strong className="admin-customer-name">{customer}</strong><small>{new Date(order.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small></div></section>
                  <section className="admin-order-card-section admin-order-info"><span className="admin-card-label">Order details</span><div className="admin-order-id-row"><code title={order.id}>{order.id}</code><button type="button" title={copiedOrderId === order.id ? 'Copied' : 'Copy order ID'} aria-label="Copy order ID" onClick={() => void copyOrderId(order.id)}>{copiedOrderId === order.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</button></div><strong className="admin-order-product">{order.product_title || (order.product === 'generator' ? 'Device Sensi Generator' : order.product)}</strong><small>{productType} · <b>₹{Number(order.amount_inr).toLocaleString('en-IN')}</b></small>{order.device_profile ? <small>{order.device_profile.deviceModel} · {order.device_profile.platform} · {order.device_profile.ram}</small> : null}</section>
                  <section className="admin-order-card-section admin-order-proof"><span className="admin-card-label">Payment screenshot</span>{order.has_payment_proof ? <div className="admin-proof-action-row"><ProofThumbnail key={`${order.id}:${order.payment_proof_uploaded_at ?? ''}`} orderId={order.id} version={order.payment_proof_uploaded_at} loadProof={loadProof} onOpen={() => void openProof(order.id)} /><button type="button" onClick={() => void openProof(order.id)} className="admin-proof-view-button"><Eye className="h-4 w-4" /> View Screenshot</button></div> : <span className="admin-not-uploaded"><CreditCard className="h-4 w-4" /> Not Uploaded</span>}{order.payment_proof_uploaded_at && order.status === 'pending' ? <small className="admin-timer">Auto-reject in {formatShortTimer(new Date(order.payment_proof_uploaded_at).getTime() + 15 * 60_000 - Date.now())}</small> : null}</section>
                  <section className="admin-order-card-section admin-order-state"><span className="admin-card-label">Payment status</span>{order.status === 'paid' ? <OrderStatus status="paid" /> : order.status === 'rejected' ? <OrderStatus status="rejected" /> : order.has_payment_proof ? <><span className="admin-order-state-pill is-review">For Approval</span><span className="admin-order-state-pill is-uploaded">SS Uploaded</span></> : <span className="admin-order-state-pill is-missing">Needs Screenshot</span>}{order.admin_archived_at ? <span className="admin-cleared-tag">Cleared</span> : null}</section>
                  <section className="admin-order-card-section admin-order-details-action"><span className="admin-card-label">Details</span><button type="button" className="admin-details-button" onClick={() => setSelectedOrderId(order.id)}>View Details <ChevronDown className="h-4 w-4 -rotate-90" /></button></section>
                  <section className="admin-order-card-section admin-order-actions-section"><span className="admin-card-label">Actions</span>{order.status === 'pending' ? <div className="admin-card-action-buttons"><button type="button" onClick={() => void review(order.id, 'approve')} disabled={updating === order.id || !order.has_payment_proof || viewedProof !== `${order.id}:${order.payment_proof_uploaded_at ?? ''}`} className="admin-approve-button"><Check className="h-4 w-4" /> Approve</button><button type="button" onClick={() => void review(order.id, 'reject')} disabled={updating === order.id} className="admin-reject-button"><X className="h-4 w-4" /> Reject</button>{!order.has_payment_proof || viewedProof !== `${order.id}:${order.payment_proof_uploaded_at ?? ''}` ? <small className="admin-approval-help">{order.has_payment_proof ? 'View screenshot to enable approval' : 'Screenshot required before approval'}</small> : null}</div> : order.admin_archived_at ? <button type="button" onClick={() => void setArchived(order.status as 'paid' | 'rejected', 'restore', order.id)} className="admin-details-button"><ArchiveRestore className="h-4 w-4" /> Restore order</button> : <span className="admin-readonly-label">No action required</span>}{updating === order.id ? <LoaderCircle className="mt-1 h-4 w-4 animate-spin text-blue-600" aria-label="Updating order" /> : null}</section>
                </article>
              })}{!visibleOrders.length ? <div className="admin-orders-empty"><div><ShoppingBag className="h-6 w-6" /></div><strong>{loading ? 'Loading orders…' : showCleared ? 'No cleared orders' : 'No orders match these filters'}</strong><span>Try another filter or clear your search to see more results.</span></div> : null}</div>
            </> : null}
              </div>
            </div>
          </div>
        )}

        {error ? <p role="alert" className={`admin-global-error ${token ? 'admin-error-authed' : ''}`}>{error}</p> : null}
      </div>
      {selectedOrder ? (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-label="Order details" onClick={() => { if (proofImage) URL.revokeObjectURL(proofImage); setProofImage(''); setSelectedOrderId('') }}>
          <div className="admin-order-modal" onClick={(event) => event.stopPropagation()}>
            <div className="admin-modal-heading"><div><p className="admin-eyebrow">ORDER REVIEW</p><h2>Order details</h2><p className="font-mono text-xs text-slate-500">{selectedOrder.id}</p></div><button type="button" className="admin-modal-close" aria-label="Close order details" onClick={() => { if (proofImage) URL.revokeObjectURL(proofImage); setProofImage(''); setSelectedOrderId('') }}><X className="h-5 w-5" /></button></div>
            <div className="admin-detail-grid"><div><span>Customer / payer</span><strong>{selectedOrder.customer_name || 'Name not provided'}</strong></div><div><span>Product</span><strong>{selectedOrder.product_title || selectedOrder.product}</strong></div><div><span>Exact amount</span><strong className="text-blue-700">₹{Number(selectedOrder.amount_inr).toLocaleString('en-IN')}</strong></div><div><span>Payment status</span><OrderStatus status={selectedOrder.status} /></div><div><span>Order created</span><strong>{new Date(selectedOrder.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</strong></div>{selectedOrder.payment_proof_uploaded_at ? <div><span>Screenshot uploaded</span><strong>{new Date(selectedOrder.payment_proof_uploaded_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</strong></div> : null}{selectedOrder.payment_reference ? <div><span>UPI reference</span><strong className="font-mono">{selectedOrder.payment_reference}</strong></div> : null}{selectedOrder.device_profile ? <div><span>Device details</span><strong>{selectedOrder.device_profile.deviceModel} · {selectedOrder.device_profile.platform} · {selectedOrder.device_profile.ram}</strong></div> : null}</div>
            {selectedOrder.has_payment_proof ? <div className="admin-modal-proof">{proofImage ? <div className="admin-proof-original"><img src={proofImage} alt="Buyer uploaded payment screenshot" /><a href={proofImage} target="_blank" rel="noreferrer">Open original image <ExternalLink className="h-3.5 w-3.5" /></a></div> : <div className="admin-proof-placeholder"><CreditCard className="h-8 w-8" /><span>Payment screenshot is available for manual review.</span><button type="button" className="admin-primary-button" onClick={() => void openProof(selectedOrder.id)}>Load payment screenshot</button></div>}</div> : <div className="admin-modal-warning">Buyer has not uploaded a payment screenshot yet.</div>}
            {selectedOrder.payment_proof_reason ? <p className="mt-3 text-sm text-slate-500">Screenshot check: {selectedOrder.payment_proof_reason}</p> : null}
            {selectedOrder.status === 'pending' && selectedOrder.has_payment_proof ? <div className="admin-modal-actions"><button type="button" onClick={() => void review(selectedOrder.id, 'reject')} disabled={updating === selectedOrder.id} className="admin-reject-button"><X className="h-4 w-4" /> Reject payment</button><button type="button" onClick={() => void review(selectedOrder.id, 'approve')} disabled={updating === selectedOrder.id || viewedProof !== `${selectedOrder.id}:${selectedOrder.payment_proof_uploaded_at ?? ''}`} className="admin-approve-button"><Check className="h-4 w-4" /> {updating === selectedOrder.id ? 'Saving…' : 'Approve payment'}</button></div> : null}
          </div>
        </div>
      ) : null}
    </main>
  )
}
