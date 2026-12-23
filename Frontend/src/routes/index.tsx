import { lazy, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Navbar } from '../components/Navbar'
import { Hero } from '../components/Hero'
import { ProductCatalog } from '../components/ProductCatalog'
import { DeferredSection } from '../components/DeferredSection'
import { HowItWorks } from '../components/HowItWorks'
import { Benefits } from '../components/Benefits'
import { FaqAccordion } from '../components/FaqAccordion'
import { Footer } from '../components/Footer'
import { InfoModal } from '../components/InfoModal'
import type { FeaturedPack, PolicyDocument } from '../data/sensistore'
import { clearOrderRequestKey, readRecentBrazilianPurchase, saveOrderSession } from '../lib/orderSession'

const SpecialOffers = lazy(() => import('../components/SpecialOffers').then((module) => ({ default: module.SpecialOffers })))
const SpecialSensi = lazy(() => import('../components/SpecialSensi').then((module) => ({ default: module.SpecialSensi })))
const DeviceSensiCatalog = lazy(() => import('../components/DeviceSensiCatalog').then((module) => ({ default: module.DeviceSensiCatalog })))

export const Route = createFileRoute('/')({
  component: SensiStoreHomepage,
  headers: () => ({ 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' }),
})

type ActiveModalState =
  | { kind: 'policy'; policy: PolicyDocument }
  | null

function SensiStoreHomepage() {
  const [modalState, setModalState] = useState<ActiveModalState>(null)

  const startBrazilianOrder = async (_pack: FeaturedPack, customerName: string, idempotencyKey: string) => {
    const recentPurchase = readRecentBrazilianPurchase(customerName)
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        product: 'brazilian',
        customerName,
        idempotencyKey,
        ...(recentPurchase ? { recoveryOrderId: recentPurchase.orderId, recoveryAccessToken: recentPurchase.accessToken } : {}),
      }),
    })
    const order = await response.json()
    if (!response.ok) throw new Error(order.error || 'Could not start payment')
    saveOrderSession(order)
    clearOrderRequestKey(idempotencyKey)
    window.location.assign(order.recovered ? `/download/${encodeURIComponent(order.id)}` : `/checkout/${encodeURIComponent(order.id)}`)
  }

  const startPdfProductOrder = async (productId: string, customerName: string, idempotencyKey: string) => {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ product: productId, customerName, idempotencyKey }),
    })
    const order = await response.json()
    if (!response.ok) throw new Error(order.error || 'Could not start payment')
    saveOrderSession(order)
    clearOrderRequestKey(idempotencyKey)
    window.location.assign(`/checkout/${encodeURIComponent(order.id)}`)
  }

  return (
    <div className="min-h-screen bg-[#060608] text-[#f8fafc]">
      <Navbar />

      <main id="main-content">
        <Hero />
        <ProductCatalog
          onSelectFeaturedPack={startBrazilianOrder}
          onSelectProduct={startPdfProductOrder}
        />
        <DeferredSection id="device-sensi"><DeviceSensiCatalog /></DeferredSection>
        <DeferredSection><SpecialSensi /></DeferredSection>
        <DeferredSection id="special-offers"><SpecialOffers /></DeferredSection>
        <HowItWorks />
        <Benefits />
        <FaqAccordion />
      </main>

      <Footer
        onOpenPolicy={(policy) => setModalState({ kind: 'policy', policy })}
      />

      <InfoModal
        isOpen={modalState !== null}
        title={modalState?.kind === 'policy' ? modalState.policy.title : ''}
        badgeText="STORE POLICY NOTICE"
        onClose={() => setModalState(null)}
      >
        {modalState?.kind === 'policy' ? (
          modalState.policy.paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))
        ) : null}
      </InfoModal>
    </div>
  )
}
