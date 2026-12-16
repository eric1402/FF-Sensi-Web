import { Layers, ShieldCheck, Sliders, Tag } from 'lucide-react'
import { BENEFITS } from '../data/sensistore'

const BENEFIT_ICONS = {
  clarity: Layers,
  'manual-only': ShieldCheck,
  'starting-point': Sliders,
  'flat-pricing': Tag,
} as const

export function Benefits() {
  return (
    <section
      id="benefits"
      aria-labelledby="benefits-heading"
      className="border-b border-white/10 bg-[#060608] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono-code text-xs font-semibold tracking-widest text-[#ff2e4c] uppercase">
            Why Category PDFs
          </p>
          <h2
            id="benefits-heading"
            className="font-display mt-2 text-2xl font-bold text-white sm:text-4xl"
          >
            Built for Clarity, Not Hype
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300 sm:text-base">
            Free sensitivity charts and calculators already exist across the web.
            SensiStore organizes category-based baselines into clean PDFs without
            clutter, third-party tools, or unrealistic claims.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {BENEFITS.map((benefit) => {
            const Icon =
              BENEFIT_ICONS[benefit.id as keyof typeof BENEFIT_ICONS] ?? Layers
            return (
              <div
                key={benefit.id}
                className="surface-card flex items-start gap-4 rounded-2xl p-5 sm:p-6"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/12 text-[#ff2e4c]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    {benefit.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-300">
                    {benefit.description}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
