import { Link } from '@tanstack/react-router'
import {
  ArrowDownRight,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
} from 'lucide-react'
import { useStorePrices } from '../lib/useStorePrices'

export function Hero() {
  const prices = useStorePrices()
  return (
    <section
      id="hero"
      className="relative isolate overflow-hidden border-b border-white/10 bg-[#060608]"
    >
      {/* Background Hero Artwork */}
      <div className="pointer-events-none absolute inset-0 -z-10">
        <img
          src="/images/hero-sensi.webp"
          alt="Crimson-lit obsidian gaming smartphone held with geometric targeting reticle arcs"
          fetchPriority="high"
          loading="eager"
          decoding="async"
          className="h-full w-full object-cover object-[72%_center] opacity-60 sm:opacity-75 lg:object-right"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#060608] via-[#060608]/92 to-[#060608]/45"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#060608] via-transparent to-[#060608]/65"
        />
      </div>

      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <div className="max-w-2xl">
          <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/12 px-3.5 py-1 text-xs font-semibold tracking-wide text-rose-200">
            <span className="h-1.5 w-1.5 rounded-full bg-[#ff2e4c]" aria-hidden="true" />
            FREE FIRE MAX • BRAZILIAN SENSI &amp; CUSTOM DEVICE SENSI
          </div>

          <h1 className="font-display mt-5 text-3xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Brazilian Sensi for All RAMs &amp; iPhone{prices.brazilian !== undefined ? ` — now at ₹${prices.brazilian}` : ''}.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-300 sm:text-lg">
            Start with our featured{' '}
            <strong className="font-semibold text-white">
              Brazilian Sensi — All RAMs (Android &amp; iPhone)
            </strong>{' '}
            PDF pack, or generate custom settings for your exact phone model on{' '}
            <strong className="font-semibold text-white">
              Generate Your Device Sensi
            </strong>{' '}
            {prices.generator !== undefined ? `for ₹${prices.generator}.` : '.'} Manual in-game settings only.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <a
              href="#catalog"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-6 py-3.5 text-sm font-bold text-white shadow-[0_0_28px_rgba(225,29,72,0.35)] transition-colors hover:bg-[#ff2e4c] sm:text-base"
            >
              Get Brazilian Sensi{prices.brazilian !== undefined ? ` — ₹${prices.brazilian}` : ''}
              <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <Link
              to="/generator"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/45 bg-rose-500/12 px-6 py-3.5 text-sm font-semibold text-rose-100 transition-colors hover:border-rose-400 hover:bg-rose-500/20 sm:text-base"
            >
              <Smartphone className="h-4 w-4 text-[#ff2e4c]" aria-hidden="true" />
              Generate Your Device Sensi{prices.generator !== undefined ? ` — ₹${prices.generator}` : ''}
            </Link>
          </div>

          <dl className="mt-8 grid grid-cols-1 gap-3 border-t border-white/10 pt-6 sm:grid-cols-3 sm:gap-4">
            <div className="rounded-xl border border-white/10 bg-black/55 p-3.5 backdrop-blur-xs">
              <dt className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#ff2e4c]" aria-hidden="true" />
                Featured Pack
              </dt>
              <dd className="font-display mt-1 text-base font-bold text-white">
                {prices.brazilian !== undefined ? `₹${prices.brazilian} • ` : ''}All RAMs + iOS
              </dd>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/55 p-3.5 backdrop-blur-xs">
              <dt className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                <Smartphone className="h-3.5 w-3.5 text-[#ff2e4c]" aria-hidden="true" />
                Custom Device Sensi
              </dt>
              <dd className="font-display mt-1 text-base font-bold text-white">
                {prices.generator !== undefined ? `₹${prices.generator} • ` : ''}By Phone Model
              </dd>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/55 p-3.5 backdrop-blur-xs">
              <dt className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                <ShieldCheck className="h-3.5 w-3.5 text-[#ff2e4c]" aria-hidden="true" />
                Setup Method
              </dt>
              <dd className="font-display mt-1 text-base font-bold text-white">
                Manual In-Game Only
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  )
}
