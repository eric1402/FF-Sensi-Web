import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Navbar } from '../components/Navbar'
import { Hero } from '../components/Hero'
import { ProductCatalog } from '../components/ProductCatalog'
import { HowItWorks } from '../components/HowItWorks'
import { Benefits } from '../components/Benefits'
import { FaqAccordion } from '../components/FaqAccordion'
import { Footer } from '../components/Footer'
import { InfoModal } from '../components/InfoModal'
import type { FeaturedPack, PolicyDocument } from '../data/sensistore'
import { saveOrderSession } from '../lib/orderSession'

export const Route = createFileRoute('/')({
  component: SensiStoreHomepage,
})

type ActiveModalState =
  | { kind: 'policy'; policy: PolicyDocument }
  | { kind: 'error'; message: string }
  | null

function SensiStoreHomepage() {
  const [modalState, setModalState] = useState<ActiveModalState>(null)

  const startBrazilianOrder = async (_pack: FeaturedPack) => {
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ product: 'brazilian' }),
      })
      const order = await response.json()
      if (!response.ok) throw new Error(order.error || 'Could not start payment')
      saveOrderSession(order)
      window.location.assign(`/checkout/${encodeURIComponent(order.id)}`)
    } catch (reason) {
      setModalState({
        kind: 'error',
        message: reason instanceof Error ? reason.message : 'Could not start payment. Try again shortly.',
      })
    }
  }

  const startPdfProductOrder = async (productId: string) => {
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ product: productId }),
      })
      const order = await response.json()
      if (!response.ok) throw new Error(order.error || 'Could not start payment')
      saveOrderSession(order)
      window.location.assign(`/checkout/${encodeURIComponent(order.id)}`)
    } catch (reason) {
      setModalState({
        kind: 'error',
        message: reason instanceof Error ? reason.message : 'Could not start payment. Try again shortly.',
      })
    }
  }

  return (
    <div className="min-h-screen bg-[#060608] text-[#f8fafc]">
      <Navbar />

      <main id="main-content">
        <Hero />
        <ProductCatalog
          onSelectFeaturedPack={(pack) => void startBrazilianOrder(pack)}
          onSelectProduct={(productId) => void startPdfProductOrder(productId)}
        />
        <HowItWorks />
        <Benefits />
        <FaqAccordion />
      </main>

      <Footer
        onOpenPolicy={(policy) => setModalState({ kind: 'policy', policy })}
      />

      <InfoModal
        isOpen={modalState !== null}
        title={
          modalState?.kind === 'policy'
            ? modalState.policy.title
            : modalState?.kind === 'error'
              ? 'Could not start payment'
              : ''
        }
        badgeText={
          modalState?.kind === 'policy' ? 'STORE POLICY NOTICE' : 'PAYMENT SETUP'
        }
        onClose={() => setModalState(null)}
      >
        {modalState?.kind === 'error' ? <p>{modalState.message}</p> : modalState?.kind === 'policy' ? (
          modalState.policy.paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))
        ) : null}
      </InfoModal>
    </div>
  )
}
