import { GUIDE_STEPS } from '../data/sensistore'

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-heading"
      className="border-b border-white/10 bg-[#08080c] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono-code text-xs font-semibold tracking-widest text-[#ff2e4c] uppercase">
            Simple Process
          </p>
          <h2
            id="how-heading"
            className="font-display mt-2 text-2xl font-bold text-white sm:text-4xl"
          >
            How SensiStore Works
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300 sm:text-base">
            Designed to keep setup transparent: pick your category, review the current
            launch status, and enter your chosen numbers manually in-game.
          </p>
        </div>

        <ol className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {GUIDE_STEPS.map((step) => (
            <li
              key={step.number}
              className="surface-card flex flex-col rounded-2xl p-5 sm:p-6"
            >
              <span className="font-mono-code inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-500/40 bg-rose-500/12 text-xs font-bold text-[#ff2e4c]">
                {step.number}
              </span>
              <h3 className="font-display mt-4 text-lg font-bold text-white">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-300">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
