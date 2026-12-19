import { useEffect, useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowRight,
  Check,
  Download,
  Flame,
  Smartphone,
  ShoppingBag,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import {
  FEATURED_PACK,
  GENERATOR_PRICE_INR,
  PRODUCTS,
  type FeaturedPack,
} from '../data/sensistore'
import { fetchStoreProducts, type PublicStoreProduct } from '../lib/storeProducts'
import { getOrCreateOrderRequestKey } from '../lib/orderSession'
import { fetchStoreHoursStatus, type StoreHoursStatus } from '../lib/storeHours'

interface ProductCatalogProps {
  onSelectFeaturedPack: (pack: FeaturedPack, customerName: string, idempotencyKey: string) => Promise<void>
  onSelectProduct: (productId: string, customerName: string, idempotencyKey: string) => Promise<void>
}

export function ProductCatalog({ onSelectFeaturedPack, onSelectProduct }: ProductCatalogProps) {
  const [products, setProducts] = useState<PublicStoreProduct[]>([])
  const [storeHours, setStoreHours] = useState<StoreHoursStatus | null>(null)
  const [selectedProduct, setSelectedProduct] = useState<{ id: string; title: string; price: number; featured: boolean } | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [orderError, setOrderError] = useState('')
  useEffect(() => {
    void fetchStoreProducts().then(setProducts).catch(() => undefined)
    const refreshHours = () => void fetchStoreHoursStatus().then(setStoreHours).catch(() => setStoreHours(null))
    refreshHours()
    const timer = window.setInterval(refreshHours, 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const offer = (id: string) => products.find((product) => product.id === id)
  const featuredPrice = offer('brazilian')?.price_inr ?? FEATURED_PACK.priceInr
  const generatorPrice = offer('generator')?.price_inr ?? GENERATOR_PRICE_INR

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedProduct || submitting) return
    const normalizedName = customerName.trim()
    if (normalizedName.length < 2 || normalizedName.length > 80) {
      setOrderError('Enter a name between 2 and 80 characters.')
      return
    }
    const keyId = `${selectedProduct.id}:${normalizedName.toLocaleLowerCase()}`
    const idempotencyKey = getOrCreateOrderRequestKey(keyId)
    setSubmitting(true)
    setOrderError('')
    try {
      if (selectedProduct.featured) await onSelectFeaturedPack(FEATURED_PACK, normalizedName, idempotencyKey)
      else await onSelectProduct(selectedProduct.id, normalizedName, idempotencyKey)
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : 'Could not start payment. Try again shortly.')
    } finally {
      setSubmitting(false)
    }
  }
  return (
    <section
      id="catalog"
      aria-labelledby="catalog-heading"
      className="crimson-grid-bg border-b border-white/10 py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono-code text-xs font-semibold tracking-widest text-[#ff2e4c] uppercase">
            Two ways to tune your device
          </p>
          <h2
            id="catalog-heading"
            className="font-display mt-2 text-2xl font-bold text-white sm:text-4xl"
          >
            Brazilian Sensi &amp; Device Guides
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300 sm:text-base">
            Grab the featured{' '}
            <strong className="font-semibold text-white">
              ₹{featuredPrice} Brazilian Sensi
            </strong>{' '}
            pack covering all Android RAMs and iPhone, or generate custom settings
            for your exact phone model for{' '}
            <strong className="font-semibold text-white">
              ₹{generatorPrice}
            </strong>
            .
          </p>
        </div>

        {/* Featured Brazilian Sensi pack */}
        <article
          aria-labelledby="featured-pack-heading"
          className="surface-card surface-card-interactive mt-8 overflow-hidden rounded-3xl border-rose-500/45 shadow-[0_0_50px_rgba(225,29,72,0.14)]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Dual-Platform Visual Showcase (Android + iPhone, zero embedded text) */}
            <div className="relative grid min-h-[240px] grid-cols-2 gap-0.5 border-b border-white/10 bg-[#1a090d] lg:col-span-5 lg:min-h-full lg:border-b-0 lg:border-r">
              <div className="relative overflow-hidden bg-black">
                <img
                  src="/images/thumb-android-8gb.webp"
                  alt="Flagship Android smartphone over obsidian hexagonal armor plates lit with crimson rings"
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-center"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20"
                />
              </div>
              <div className="relative overflow-hidden bg-black">
                <img
                  src="/images/thumb-iphone.webp"
                  alt="Minimalist dark titanium iPhone-style device angled on black obsidian glass with crimson edge glow"
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-center"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20"
                />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-[#ff2e4c] to-transparent"
              />
            </div>

            {/* Featured Card Copy & Buy Now */}
            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-code inline-flex items-center gap-1.5 rounded-md bg-[#e11d48] px-3 py-1 text-[11px] font-bold tracking-wider text-white uppercase">
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                    {FEATURED_PACK.badge}
                  </span>
                  <span className="font-mono-code rounded-md border border-rose-500/35 bg-rose-500/12 px-2.5 py-1 text-[11px] font-semibold tracking-wider text-rose-200 uppercase">
                    {FEATURED_PACK.platformBadge}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-baseline justify-between gap-4">
                  <h3
                    id="featured-pack-heading"
                    className="font-display text-2xl font-bold text-white sm:text-3xl"
                  >
                    {FEATURED_PACK.title}
                  </h3>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-3xl font-bold text-white sm:text-4xl">
                      ₹{featuredPrice}
                    </span>
                    <span className="font-mono-code text-xs text-zinc-400 uppercase">
                      ONE-TIME PDF
                    </span>
                  </div>
                </div>

                <p className="mt-1.5 text-xs font-semibold tracking-wide text-[#ff2e4c] uppercase sm:text-sm">
                  {FEATURED_PACK.subtitle}
                </p>

                <p className="mt-3 text-sm leading-relaxed text-zinc-300 sm:text-base">
                  {FEATURED_PACK.description}
                </p>
                <p aria-live="polite" className={`mt-4 rounded-lg border px-3 py-2 text-xs font-semibold ${storeHours?.isOpen ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/25 bg-amber-500/10 text-amber-200'}`}>
                  {storeHours?.message ?? 'Checking today’s order hours…'}
                </p>

                <ul className="mt-5 grid grid-cols-1 gap-2.5 border-t border-white/10 pt-4 text-xs text-zinc-200 sm:grid-cols-2 sm:text-sm">
                  {FEATURED_PACK.highlights.map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <Check
                        className="h-4 w-4 shrink-0 text-[#ff2e4c]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-relaxed text-zinc-400 sm:max-w-xs">
                  {FEATURED_PACK.calibrationNote}
                </p>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  disabled={!storeHours?.isOpen}
                  onClick={() => {
                    setSelectedProduct({ id: 'brazilian', title: FEATURED_PACK.title, price: featuredPrice, featured: true })
                    setOrderError('')
                  }}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-7 py-3.5 text-sm font-bold text-white shadow-[0_0_28px_rgba(225,29,72,0.4)] transition-colors hover:bg-[#ff2e4c] disabled:cursor-not-allowed disabled:opacity-55 sm:text-base"
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  {storeHours?.isOpen ? `Buy Now — ₹${featuredPrice}` : `Come back at 11:00 AM`}
                </button>
              </div>
            </div>
          </div>
        </article>

        {/* Device Sensi generator */}
        <article
          aria-labelledby="generator-card-heading"
          className="surface-card surface-card-interactive mt-6 overflow-hidden rounded-2xl border-white/12"
        >
          <div className="grid grid-cols-1 items-center lg:grid-cols-12">
            <div className="relative aspect-video w-full overflow-hidden border-b border-white/10 bg-black lg:col-span-4 lg:h-full lg:border-b-0 lg:border-r">
              <img
                src="/images/thumb-device-generator.webp"
                alt="Matte-black smartphone centered on glowing crimson calibration rings and circuit traces"
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            </div>

            <div className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-8 lg:flex-row lg:items-center">
              <div className="max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-code inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/12 px-2.5 py-1 text-[11px] font-semibold tracking-wider text-rose-200 uppercase">
                    <SlidersHorizontal
                      className="h-3.5 w-3.5 text-[#ff2e4c]"
                      aria-hidden="true"
                    />
                    CUSTOM DEVICE SENSI • ₹{generatorPrice}
                  </span>
                  <span className="font-mono-code rounded-md border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-medium tracking-wider text-zinc-300 uppercase">
                    BY PHONE MODEL
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-baseline gap-3">
                  <h3
                    id="generator-card-heading"
                    className="font-display text-xl font-bold text-white sm:text-2xl"
                  >
                    Generate Your Device Sensi
                  </h3>
                  <span className="font-display text-xl font-bold text-[#ff2e4c]">
                    ₹{generatorPrice}
                  </span>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-zinc-300">
                  Enter your exact Android or iPhone model on the next page, complete
                  the ₹{generatorPrice} payment step, and generate a custom
                  starting sensitivity sheet tuned to your model, RAM, and refresh rate.
                </p>
              </div>

              <div className="shrink-0">
                {storeHours?.isOpen ? (
                  <Link to="/generator" className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/50 bg-[#17090d] px-5 py-3 text-sm font-bold text-white transition-colors hover:border-[#ff2e4c] hover:bg-[#e11d48] lg:w-auto">
                    Pay ₹{generatorPrice} &amp; Generate
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <button type="button" disabled className="inline-flex w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 px-5 py-3 text-sm font-bold text-zinc-400 disabled:cursor-not-allowed lg:w-auto">
                    Come back at 11:00 AM
                  </button>
                )}
              </div>
            </div>
          </div>
        </article>

        <div className="mt-10">
          <p className="font-mono-code text-xs font-semibold tracking-widest text-zinc-500 uppercase">More device packs</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PRODUCTS.map((guide) => {
              const configured = offer(guide.id)
              const available = Boolean(configured?.is_available && configured.has_pdf)
              return (
                <article key={guide.id} className="surface-card overflow-hidden rounded-2xl">
                  <img src={guide.imageSrc} alt={guide.imageAlt} loading="lazy" className="aspect-video w-full object-cover" />
                  <div className="p-4">
                    <p className="font-mono-code text-[10px] tracking-wider text-rose-300 uppercase">{guide.tierTag}</p>
                    <h3 className="mt-1 font-display text-lg font-bold text-white">{guide.title}</h3>
                    <p className="mt-2 min-h-12 text-xs leading-relaxed text-zinc-400">{guide.subtitle}</p>
                    {available ? (
                      <button type="button" disabled={!storeHours?.isOpen} onClick={() => {
                        setSelectedProduct({ id: guide.id, title: guide.title, price: configured?.price_inr ?? 0, featured: false })
                        setOrderError('')
                      }} className="mt-4 w-full rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
                        {storeHours?.isOpen ? `Buy PDF · ₹${configured?.price_inr}` : 'Come back at 11:00 AM'}
                      </button>
                    ) : (
                      <p className="mt-4 rounded-lg border border-white/10 px-3 py-2 text-center text-xs font-semibold text-zinc-500">Coming Soon</p>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        </div>

        {products.some((product) => product.kind === 'apk' && product.is_available && product.has_pdf) ? (
          <div className="mt-10" id="apk-products">
            <p className="font-mono-code text-xs font-semibold tracking-widest text-rose-300 uppercase">Android downloads</p>
            <div className="mt-4 space-y-5">
              {products.filter((product) => product.kind === 'apk' && product.is_available && product.has_pdf).map((product) => (
                <article key={product.id} className="surface-card grid overflow-hidden rounded-3xl border border-rose-500/30 shadow-[0_0_42px_rgba(225,29,72,0.1)] md:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]">
                  {product.image_url ? (
                    <img src={product.image_url} alt={`${product.title} preview`} loading="lazy" decoding="async" className="aspect-[4/3] h-full w-full bg-black object-cover md:aspect-auto md:min-h-80" />
                  ) : (
                    <div className="flex aspect-[4/3] h-full min-h-56 items-center justify-center bg-gradient-to-br from-rose-950 via-zinc-950 to-black md:min-h-80">
                      <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 px-9 py-6 text-center">
                        <Smartphone className="mx-auto h-12 w-12 text-rose-300" aria-hidden="true" />
                        <p className="font-display mt-3 text-3xl font-bold text-white">APK</p>
                        <p className="mt-1 text-xs text-rose-200">Android app download</p>
                      </div>
                    </div>
                  )}
                  <div className="flex flex-col justify-between p-5 sm:p-8">
                    <div>
                      <span className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-xs font-semibold text-rose-100"><Download className="h-4 w-4" aria-hidden="true" />Android APK · digital download</span>
                      <h3 className="font-display mt-4 text-2xl font-bold text-white sm:text-3xl">{product.title}</h3>
                      <p className="mt-3 text-sm leading-relaxed text-zinc-300">{product.file_name || 'Android application package'} is delivered as a direct download after the store owner approves your payment screenshot.</p>
                      <p aria-live="polite" className={`mt-4 rounded-lg border px-3 py-2 text-xs font-semibold ${storeHours?.isOpen ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/25 bg-amber-500/10 text-amber-200'}`}>{storeHours?.message ?? 'Checking order availability…'}</p>
                      <ul className="mt-4 space-y-2 text-xs text-zinc-300">
                        <li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />APK download unlocks after manual payment approval</li>
                        <li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />Use an Android device with enough free storage</li>
                      </ul>
                    </div>
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
                      <p><span className="font-display text-3xl font-bold text-white">₹{product.price_inr}</span><span className="ml-2 text-xs text-zinc-500">one-time APK</span></p>
                      <button type="button" disabled={!storeHours?.isOpen} onClick={() => {
                        setSelectedProduct({ id: product.id, title: product.title, price: product.price_inr, featured: false })
                        setOrderError('')
                      }} className="min-h-11 rounded-xl bg-rose-700 px-6 py-3 text-sm font-bold text-white hover:bg-rose-600 disabled:cursor-not-allowed disabled:opacity-50">
                        {storeHours?.isOpen ? product.price_inr === 0 ? 'Get APK free' : `Buy APK · ₹${product.price_inr}` : 'Store is closed'}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : null}

      </div>
      {selectedProduct ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !submitting) setSelectedProduct(null)
        }}>
          <form role="dialog" aria-modal="true" aria-labelledby="buyer-name-heading" onSubmit={(event) => void submitOrder(event)} className="surface-card w-full max-w-md rounded-2xl border border-white/15 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-300">Order details</p>
                <h2 id="buyer-name-heading" className="mt-1 font-display text-xl font-bold text-white">{selectedProduct.title} · ₹{selectedProduct.price}</h2>
              </div>
              <button type="button" aria-label="Close" disabled={submitting} onClick={() => setSelectedProduct(null)} className="rounded-lg border border-white/10 p-2 text-zinc-300 disabled:opacity-50">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <label htmlFor="buyer-name" className="mt-5 block text-sm font-semibold text-zinc-200">{selectedProduct.price === 0 ? 'Your name' : 'Payer name on your UPI transaction'}</label>
            <input id="buyer-name" type="text" autoComplete="name" minLength={2} maxLength={80} required value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Name shown by your UPI app" className="mt-2 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-3 text-sm text-white placeholder:text-zinc-500" />
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">{selectedProduct.price === 0 ? 'We use this to label your free order.' : 'Enter the payer/account name that will appear in your UPI transaction. The admin uses it to match your payment. Never enter your UPI PIN or OTP.'}</p>
            {orderError ? <p role="alert" className="mt-3 text-xs text-rose-300">{orderError}</p> : null}
            <button type="submit" disabled={submitting || customerName.trim().length < 2} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-3 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-60">
              {submitting ? <span className="animate-spin" aria-hidden="true">◌</span> : <ShoppingBag className="h-4 w-4" aria-hidden="true" />}
              {submitting ? 'Preparing checkout…' : selectedProduct.price === 0 ? 'Get for free' : 'Continue to payment'}
            </button>
          </form>
        </div>
      ) : null}
    </section>
  )
}
