export interface OrderSession {
  id: string
  product: string
  productTitle?: string
  amountInr: number
  accessToken: string
  upiUrl: string
}

const storageKey = (id: string) => `sensistore:order:${id}`

export function saveOrderSession(order: OrderSession) {
  sessionStorage.setItem(storageKey(order.id), JSON.stringify(order))
}

export function readOrderSession(id: string): OrderSession | null {
  try {
    const raw = sessionStorage.getItem(storageKey(id))
    if (!raw) return null
    const value = JSON.parse(raw) as OrderSession
    return value.id === id && typeof value.accessToken === 'string' ? value : null
  } catch {
    return null
  }
}
