import { Link } from '@tanstack/react-router'
import { POLICIES, type PolicyDocument } from '../data/sensistore'

interface FooterProps {
  onOpenPolicy: (policy: PolicyDocument) => void
}

const POLICY_KEYS: PolicyDocument['id'][] = [
  'terms',
  'privacy',
  'delivery',
  'disclaimer',
]

export function Footer({ onOpenPolicy }: FooterProps) {
  return (
    <footer className="bg-[#050507] py-12 text-zinc-400">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 border-b border-white/10 pb-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-md">
            <Link
              to="/"
              className="inline-flex items-baseline gap-2 rounded-md py-1 no-underline"
            >
              <span className="font-display text-xl font-bold tracking-tight text-white">
                SENSI<span className="text-[#ff2e4c]">STORE</span>
              </span>
              <span className="font-mono-code text-[10px] tracking-widest text-zinc-500 uppercase">
                MANUAL SENSI GUIDES
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-zinc-400">
              Independent storefront featuring the ₹50 Brazilian Sensi PDF and the ₹30 Device Sensi Generator.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <p className="font-mono-code text-xs font-semibold tracking-widest text-zinc-300 uppercase">
              Policies &amp; Disclosures
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {POLICY_KEYS.map((key) => {
                const policy = POLICIES[key]
                return (
                  <button
                    key={policy.id}
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => onOpenPolicy(policy)}
                    className="text-left text-sm text-zinc-300 underline decoration-white/20 underline-offset-4 transition-colors hover:text-white hover:decoration-[#ff2e4c]"
                  >
                    {policy.id === 'terms'
                      ? 'Terms of Use'
                      : policy.id === 'privacy'
                        ? 'Privacy Notice'
                        : policy.id === 'delivery'
                          ? 'Delivery & Refunds'
                          : 'Non-Affiliation Disclaimer'}
                  </button>
                )
              })}
            </div>
            <p className="text-xs text-zinc-500">
              Support contact channels will be published when live checkout opens.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-2 text-xs leading-relaxed text-zinc-500">
          <p>
            <strong className="font-semibold text-zinc-300">
              Independent Store Disclaimer:
            </strong>{' '}
            SensiStore is an independent marketplace and is not affiliated with,
            endorsed by, or connected to Garena International, Free Fire, or Free Fire
            MAX. All products are manual in-game sensitivity reference guides only—no
            APKs, scripts, macros, or modified game clients are provided or endorsed.
          </p>
          <p>© {new Date().getFullYear()} SensiStore • Frontend Preview</p>
        </div>
      </div>
    </footer>
  )
}
