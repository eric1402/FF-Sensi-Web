import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Menu, Search, SlidersHorizontal, X } from 'lucide-react'
import { NAV_LINKS } from '../data/sensistore'
import { useStorePrices } from '../lib/useStorePrices'

export function Navbar() {
  const prices = useStorePrices()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [deviceQuery, setDeviceQuery] = useState('')

  useEffect(() => {
    setDeviceQuery(new URLSearchParams(window.location.search).get('deviceSearch') ?? '')
  }, [])

  const searchDevice = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const url = new URL('/', window.location.origin)
    url.hash = 'device-sensi'
    if (deviceQuery.trim()) url.searchParams.set('deviceSearch', deviceQuery.trim())
    if (window.location.pathname !== '/') {
      window.location.assign(url.toString())
      return
    }
    window.history.replaceState(window.history.state, '', url)
    window.dispatchEvent(new Event('sensistore:device-search'))
    document.getElementById('device-sensi')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  useEffect(() => {
    if (!mobileOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [mobileOpen])

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#060608]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="flex shrink-0 items-baseline gap-2 rounded-md py-1 text-left no-underline"
          aria-label="SensiStore home"
        >
          <span className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
            SENSI<span className="text-[#ff2e4c]">STORE</span>
          </span>
          <span className="font-mono-code hidden rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium tracking-widest text-zinc-400 uppercase sm:inline-block">
            FF MAX PDF
          </span>
        </Link>

        <form onSubmit={searchDevice} role="search" className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-sky-400/35 bg-sky-400/[.07] px-2.5 text-zinc-300 shadow-[0_0_18px_rgba(56,189,248,0.08)] md:hidden">
          <Search className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
          <input
            aria-label="Search your device Sensi"
            type="search"
            value={deviceQuery}
            onChange={(event) => setDeviceQuery(event.target.value)}
            placeholder="Search device"
            className="h-10 min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-400"
          />
        </form>

        <nav className="hidden items-center gap-6 md:flex" aria-label="Primary">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.label}
              to={link.to}
              hash={link.hash}
              className={link.hash === 'device-sensi'
                ? 'inline-flex items-center gap-2 rounded-full border border-sky-400/40 bg-sky-400/10 px-3 py-2 text-sm font-semibold text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.10)] transition-colors hover:border-sky-300/70 hover:bg-sky-400/20 hover:text-white'
                : 'text-sm font-medium text-zinc-300 transition-colors hover:text-white'}
            >
              {link.hash === 'device-sensi' ? <Search className="h-4 w-4 text-sky-300" aria-hidden="true" /> : null}
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <Link
            to="/generator"
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/12 px-3.5 py-2 text-xs font-semibold text-rose-200 transition-colors hover:border-rose-400 hover:bg-rose-500/20 hover:text-white"
          >
            <SlidersHorizontal
              className="h-3.5 w-3.5 text-[#ff2e4c]"
              aria-hidden="true"
            />
            Device Sensi{prices.generator !== undefined ? ` — ₹${prices.generator}` : ''}
          </Link>
          <Link
            to="/"
            hash="catalog"
            className="inline-flex items-center justify-center rounded-lg bg-[#e11d48] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#ff2e4c]"
          >
            Brazilian Sensi{prices.brazilian !== undefined ? ` — ₹${prices.brazilian}` : ''}
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/12 bg-white/5 text-zinc-200 transition-colors hover:border-rose-500/50 hover:text-white md:hidden"
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav-drawer"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {mobileOpen ? (
        <div
          id="mobile-nav-drawer"
          className="border-t border-white/10 bg-[#0a0a0e] px-4 pb-5 pt-3 md:hidden"
        >
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.label}
                to={link.to}
                hash={link.hash}
                onClick={() => setMobileOpen(false)}
                className={link.hash === 'device-sensi'
                  ? 'flex items-center gap-2 rounded-xl border border-sky-400/40 bg-sky-400/10 px-3 py-3 text-base font-semibold text-sky-100 transition-colors hover:border-sky-300/70 hover:bg-sky-400/20 hover:text-white'
                  : 'rounded-lg px-3 py-2.5 text-base font-medium text-zinc-200 transition-colors hover:bg-white/5 hover:text-white'}
              >
                {link.hash === 'device-sensi' ? <Search className="h-5 w-5 text-sky-300" aria-hidden="true" /> : null}
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="mt-4 flex flex-col gap-2.5 border-t border-white/10 pt-4">
            <Link
              to="/generator"
              onClick={() => setMobileOpen(false)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/12 px-4 py-2.5 text-sm font-semibold text-rose-200 transition-colors hover:bg-rose-500/20"
            >
              <SlidersHorizontal
                className="h-4 w-4 text-[#ff2e4c]"
                aria-hidden="true"
              />
              Generate Your Device Sensi{prices.generator !== undefined ? ` — ₹${prices.generator}` : ''}
            </Link>
            <Link
              to="/"
              hash="catalog"
              onClick={() => setMobileOpen(false)}
              className="inline-flex w-full items-center justify-center rounded-lg bg-[#e11d48] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#ff2e4c]"
            >
              Brazilian Sensi Pack{prices.brazilian !== undefined ? ` — ₹${prices.brazilian}` : ''}
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  )
}
