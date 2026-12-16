import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { FAQS } from '../data/sensistore'

export function FaqAccordion() {
  const [openId, setOpenId] = useState<string | null>(FAQS[0]?.id ?? null)

  const toggleItem = (id: string) => {
    setOpenId((current) => (current === id ? null : id))
  }

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="border-b border-white/10 bg-[#060608] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono-code text-xs font-semibold tracking-widest text-[#ff2e4c] uppercase">
            Honest Answers
          </p>
          <h2
            id="faq-heading"
            className="font-display mt-2 text-2xl font-bold text-white sm:text-4xl"
          >
            Frequently Asked Questions
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-300 sm:text-base">
            Clear answers about the products, UPI payment approval, and manual in-game settings.
          </p>
        </div>

        <div className="mt-10 space-y-3">
          {FAQS.map((item) => {
            const isOpen = openId === item.id
            const panelId = `${item.id}-panel`
            const buttonId = `${item.id}-button`

            return (
              <div
                key={item.id}
                className={`surface-card overflow-hidden rounded-2xl transition-colors ${
                  isOpen ? 'border-rose-500/40' : ''
                }`}
              >
                <h3>
                  <button
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleItem(item.id)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.03] sm:px-6 sm:py-5"
                  >
                    <span className="font-display text-base font-bold text-white sm:text-lg">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#ff2e4c] transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </h3>

                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  hidden={!isOpen}
                  className="border-t border-white/10 px-5 pb-5 pt-4 text-sm leading-relaxed text-zinc-300 sm:px-6"
                >
                  {item.answer}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
