import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'

export function DeferredSection({ children, id }: { children: ReactNode; id?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const element = host.current
    if (!element || typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect() }
    }, { rootMargin: '600px' })
    observer.observe(element)
    const revealAnchor = () => { if (id && window.location.hash === `#${id}`) setVisible(true) }
    revealAnchor()
    window.addEventListener('hashchange', revealAnchor)
    return () => { observer.disconnect(); window.removeEventListener('hashchange', revealAnchor) }
  }, [id])
  return <div ref={host} id={id} style={{ minHeight: visible ? undefined : 1 }}>
    {visible ? <Suspense fallback={null}>{children}</Suspense> : null}
  </div>
}
