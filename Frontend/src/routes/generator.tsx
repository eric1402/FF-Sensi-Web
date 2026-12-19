import { useEffect, useState, type FormEvent } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
} from 'lucide-react'
import { Navbar } from '../components/Navbar'
import { Footer } from '../components/Footer'
import { InfoModal } from '../components/InfoModal'
import { GENERATOR_PRICE_INR, type PolicyDocument } from '../data/sensistore'
import { clearOrderRequestKey, getOrCreateOrderRequestKey, saveOrderSession } from '../lib/orderSession'
import { fetchStoreProducts } from '../lib/storeProducts'
import { fetchStoreHoursStatus, type StoreHoursStatus } from '../lib/storeHours'

export const Route = createFileRoute('/generator')({
  component: DeviceSensiGeneratorPage,
})

type PlatformType = 'android' | 'iphone'
type RamOption = '4GB' | '6GB' | '8GB' | '12GB+'
type RefreshRateOption = '60Hz' | '90Hz' | '120Hz+'
type PlayStyleOption = 'Balanced Drag' | 'Close-Range Rush' | 'Long-Range Scope'

const EXAMPLE_MODELS: {
  label: string
  platform: PlatformType
  ram: RamOption
}[] = [
  { label: 'Redmi Note 13 Pro', platform: 'android', ram: '8GB' },
  { label: 'Samsung Galaxy A54', platform: 'android', ram: '6GB' },
  { label: 'Poco X3 Pro', platform: 'android', ram: '6GB' },
  { label: 'iPhone 15', platform: 'iphone', ram: '8GB' },
]

const SLIDER_SLOTS = [
  'General',
  'Red Dot',
  '2x Scope',
  '4x Scope',
  'Sniper Scope',
  'Free Look',
]

function DeviceSensiGeneratorPage() {
  const [generatorPrice, setGeneratorPrice] = useState(GENERATOR_PRICE_INR)
  const [storeHours, setStoreHours] = useState<StoreHoursStatus | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [deviceModel, setDeviceModel] = useState('')
  const [platform, setPlatform] = useState<PlatformType>('android')
  const [ram, setRam] = useState<RamOption>('6GB')
  const [refreshRate, setRefreshRate] = useState<RefreshRateOption>('90Hz')
  const [playStyle, setPlayStyle] = useState<PlayStyleOption>('Balanced Drag')
  const [errorText, setErrorText] = useState<string | null>(null)
  const [isStartingOrder, setIsStartingOrder] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)
  const [activePolicy, setActivePolicy] = useState<PolicyDocument | null>(null)

  useEffect(() => {
    void fetchStoreProducts().then((products) => {
      const generator = products.find((product) => product.id === 'generator')
      if (generator) setGeneratorPrice(generator.price_inr)
    }).catch(() => undefined)
    const refreshHours = () => void fetchStoreHoursStatus().then(setStoreHours).catch(() => setStoreHours(null))
    refreshHours()
    const timer = window.setInterval(refreshHours, 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!storeHours?.isOpen) {
      setOrderError(storeHours?.message ?? 'Could not check store hours. Try again shortly.')
      return
    }
    const trimmed = deviceModel.trim()
    const normalizedName = customerName.trim()
    if (normalizedName.length < 2 || normalizedName.length > 80) {
      setOrderError('Enter the payer name shown in your UPI transaction (2–80 characters).')
      return
    }
    if (!trimmed) {
      setErrorText(
        'Please enter your phone model (e.g., Redmi Note 13 Pro or iPhone 15).'
      )
      return
    }
    setErrorText(null)
    setOrderError(null)
    setIsStartingOrder(true)
    try {
      const requestKeyId = JSON.stringify([normalizedName.toLocaleLowerCase(), trimmed.toLocaleLowerCase(), platform, ram, refreshRate, playStyle])
      const idempotencyKey = getOrCreateOrderRequestKey(requestKeyId)
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          product: 'generator',
          customerName: normalizedName,
          idempotencyKey,
          deviceProfile: { deviceModel: trimmed, platform, ram, refreshRate, playStyle },
        }),
      })
      const order = await response.json()
      if (!response.ok) throw new Error(order.error || 'Could not start payment')
      saveOrderSession(order)
      clearOrderRequestKey(idempotencyKey)
      window.location.assign(`/checkout/${encodeURIComponent(order.id)}`)
    } catch (reason) {
      setOrderError(reason instanceof Error ? reason.message : 'Could not start payment. Try again shortly.')
    } finally {
      setIsStartingOrder(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#060608] text-[#f8fafc]">
      <Navbar />

      <main id="main-content" className="crimson-grid-bg py-10 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:border-rose-500/45 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to SensiStore Home
          </Link>

          <div className="mt-6 max-w-2xl">
            <span className="font-mono-code inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/12 px-3 py-1 text-[11px] font-semibold tracking-wider text-rose-200 uppercase">
              <SlidersHorizontal
                className="h-3.5 w-3.5 text-[#ff2e4c]"
                aria-hidden="true"
              />
              CUSTOM DEVICE SENSI • ₹{generatorPrice}
            </span>
            <h1 className="font-display mt-4 text-3xl font-bold tracking-tight text-white sm:text-5xl">
              Generate Your Device Sensi
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300 sm:text-base">
              Enter your exact Android or iPhone model below, then complete the{' '}
              <strong className="font-semibold text-white">
                ₹{generatorPrice} payment step
              </strong>{' '}
              to unlock your custom sensitivity values for Free Fire MAX.
            </p>

            <ol className="mt-5 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
              <li className="rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-zinc-200">
                <span className="font-mono-code font-bold text-[#ff2e4c]">01.</span>{' '}
                Enter Device Model
              </li>
              <li className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-rose-100">
                <span className="font-mono-code font-bold text-[#ff2e4c]">02.</span>{' '}
                Pay ₹{generatorPrice} First
              </li>
              <li className="rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-zinc-200">
                <span className="font-mono-code font-bold text-[#ff2e4c]">03.</span>{' '}
                Generate Device Sensi
              </li>
            </ol>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Form Column */}
            <section
              aria-labelledby="generator-form-heading"
              className="surface-card rounded-2xl p-6 sm:p-7 lg:col-span-6"
            >
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <h2
                    id="generator-form-heading"
                    className="font-display text-xl font-bold text-white"
                  >
                    Your Device Details
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Manual in-game slider reference only — zero APKs or scripts.
                  </p>
                </div>
                <span className="font-display text-2xl font-bold text-[#ff2e4c]">
                  ₹{generatorPrice}
                </span>
              </div>

              <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
                <p aria-live="polite" className={`rounded-lg border px-3 py-2 text-xs font-semibold ${storeHours?.isOpen ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/25 bg-amber-500/10 text-amber-200'}`}>
                  {storeHours?.message ?? 'Checking today’s order hours…'}
                </p>
                <div>
                  <label htmlFor="buyer-name" className="block text-sm font-semibold text-zinc-200">Payer name on your UPI transaction</label>
                  <input id="buyer-name" type="text" autoComplete="name" minLength={2} maxLength={80} value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Name shown by your UPI app" className="mt-2 w-full rounded-xl border border-white/15 bg-[#09090d] px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#ff2e4c] focus:outline-none" />
                  <p className="mt-1.5 text-xs text-zinc-500">Enter the payer/account name that will appear in your UPI transaction so the admin can match your payment. Never enter your UPI PIN or OTP.</p>
                </div>
                <div>
                  <label
                    htmlFor="device-model-input"
                    className="block text-sm font-semibold text-zinc-200"
                  >
                    Device Model
                  </label>
                  <div className="relative mt-2">
                    <Smartphone
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id="device-model-input"
                      type="text"
                      value={deviceModel}
                      onChange={(e) => setDeviceModel(e.target.value)}
                      placeholder="e.g., Redmi Note 13 Pro, Poco F5, iPhone 15"
                      className="w-full rounded-xl border border-white/15 bg-[#09090d] py-3 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#ff2e4c] focus:outline-none"
                    />
                  </div>
                  {errorText ? (
                    <p role="alert" className="mt-2 text-xs font-medium text-rose-400">
                      {errorText}
                    </p>
                  ) : null}

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-zinc-500">Examples:</span>
                    {EXAMPLE_MODELS.map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        onClick={() => {
                          setDeviceModel(sample.label)
                          setPlatform(sample.platform)
                          setRam(sample.ram)
                          setErrorText(null)
                        }}
                        className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:border-rose-500/45 hover:text-white"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <span className="block text-sm font-semibold text-zinc-200">
                      Platform
                    </span>
                    <div
                      role="group"
                      aria-label="Select platform"
                      className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#09090d] p-1"
                    >
                      {(['android', 'iphone'] as const).map((item) => (
                        <button
                          key={item}
                          type="button"
                          aria-pressed={platform === item}
                          onClick={() => setPlatform(item)}
                          className={`rounded-lg py-2 text-xs font-semibold uppercase transition-colors ${
                            platform === item
                              ? 'bg-[#e11d48] text-white'
                              : 'text-zinc-300 hover:bg-white/5'
                          }`}
                        >
                          {item === 'android' ? 'Android' : 'iPhone'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="ram-select"
                      className="block text-sm font-semibold text-zinc-200"
                    >
                      RAM Tier
                    </label>
                    <select
                      id="ram-select"
                      value={ram}
                      disabled={platform === 'iphone'}
                      onChange={(e) => setRam(e.target.value as RamOption)}
                      className="mt-2 w-full rounded-xl border border-white/15 bg-[#09090d] px-3.5 py-2.5 text-sm text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <option value="4GB">4GB RAM</option>
                      <option value="6GB">6GB RAM</option>
                      <option value="8GB">8GB RAM</option>
                      <option value="12GB+">12GB+ RAM</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="refresh-select"
                      className="block text-sm font-semibold text-zinc-200"
                    >
                      Display Refresh Rate
                    </label>
                    <select
                      id="refresh-select"
                      value={refreshRate}
                      onChange={(e) =>
                        setRefreshRate(e.target.value as RefreshRateOption)
                      }
                      className="mt-2 w-full rounded-xl border border-white/15 bg-[#09090d] px-3.5 py-2.5 text-sm text-white"
                    >
                      <option value="60Hz">60Hz Standard</option>
                      <option value="90Hz">90Hz Smooth</option>
                      <option value="120Hz+">120Hz+ High Refresh</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="style-select"
                      className="block text-sm font-semibold text-zinc-200"
                    >
                      Play Style
                    </label>
                    <select
                      id="style-select"
                      value={playStyle}
                      onChange={(e) =>
                        setPlayStyle(e.target.value as PlayStyleOption)
                      }
                      className="mt-2 w-full rounded-xl border border-white/15 bg-[#09090d] px-3.5 py-2.5 text-sm text-white"
                    >
                      <option value="Balanced Drag">Balanced Drag</option>
                      <option value="Close-Range Rush">Close-Range Rush</option>
                      <option value="Long-Range Scope">Long-Range Scope</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isStartingOrder || !storeHours?.isOpen || customerName.trim().length < 2}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-6 py-3.5 text-sm font-bold text-white shadow-[0_0_26px_rgba(225,29,72,0.35)] transition-colors hover:bg-[#ff2e4c] disabled:cursor-wait disabled:opacity-60"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  {isStartingOrder ? 'Preparing secure UPI payment…' : storeHours?.isOpen ? `Pay ₹${generatorPrice} & Generate Sensi` : 'Come back at 11:00 AM'}
                </button>
                {orderError ? <p role="alert" className="text-center text-xs font-medium text-rose-400">{orderError}</p> : null}
                <p className="text-center text-[11px] text-zinc-400">
                  Pay in a UPI app. After the owner approves the payment, your profile generates here automatically.
                </p>
              </form>
            </section>

            {/* Output panel unlocks after the current product price is approved. */}
            <section
              aria-labelledby="generator-output-heading"
              className="surface-card flex flex-col overflow-hidden rounded-2xl lg:col-span-6"
            >
              <div className="relative aspect-video w-full overflow-hidden border-b border-white/10 bg-black">
                <img
                  src="/images/thumb-device-generator.webp"
                  alt="Matte-black smartphone centered on glowing crimson calibration rings and circuit traces"
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="flex flex-1 flex-col justify-between p-6 sm:p-7">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      id="generator-output-heading"
                      className="font-display text-xl font-bold text-white"
                    >
                      Your Device Sensitivity
                    </h2>
                    <span className="font-mono-code inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 uppercase">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Pay ₹{generatorPrice} to Unlock
                    </span>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                    Enter your device details and pay ₹{generatorPrice}. After the store owner approves the payment, AI will prepare your six slider values here.
                  </p>

                  <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {SLIDER_SLOTS.map((slot) => (
                      <div
                        key={slot}
                        className="rounded-xl border border-white/10 bg-black/50 p-3"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                          <Lock className="h-3 w-3 text-[#ff2e4c]" aria-hidden="true" />
                          <span>{slot}</span>
                        </div>
                        <p className="font-mono-code mt-1.5 text-sm font-semibold text-zinc-500">After approval</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-6 flex items-start gap-2.5 border-t border-white/10 pt-4 text-xs leading-relaxed text-zinc-400">
                  <ShieldCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#ff2e4c]"
                    aria-hidden="true"
                  />
                  <span>
                    Custom settings serve as a manual in-game starting baseline only.
                    Fine-tune in Training Grounds; never use third-party APKs or mods.
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>

      <Footer onOpenPolicy={(policy) => setActivePolicy(policy)} />

      <InfoModal
        isOpen={activePolicy !== null}
        title={activePolicy?.title ?? ''}
        badgeText="STORE POLICY NOTICE"
        onClose={() => setActivePolicy(null)}
      >
        {activePolicy?.paragraphs.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </InfoModal>
    </div>
  )
}
