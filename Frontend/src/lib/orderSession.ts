export interface OrderSession {
  id: string
  product: string
  productTitle?: string
  amountInr: number
  accessToken: string
  upiUrl: string
  customerName?: string
  recovered?: boolean
}

const storageKey = (id: string) => `sensistore:order:${id}`
const recentBrazilianKey = 'sensistore:recent-brazilian-purchase'
const requestKeyPrefix = 'sensistore:checkout-request:'

export function createOrderRequestKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
}

export function getOrCreateOrderRequestKey(scope: string) {
  const key = `${requestKeyPrefix}${encodeURIComponent(scope)}`
  try {
    const saved = sessionStorage.getItem(key)
    if (saved && /^[a-f0-9]{64}$/.test(saved)) return saved
  } catch {
    // The current request can still proceed if browser storage is unavailable.
  }
  const requestKey = createOrderRequestKey()
  try {
    sessionStorage.setItem(key, requestKey)
  } catch {
    // Server-side idempotency still protects retries within the current form state.
  }
  return requestKey
}

export function clearOrderRequestKey(requestKey: string) {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index)
      if (key?.startsWith(requestKeyPrefix) && sessionStorage.getItem(key) === requestKey) {
        sessionStorage.removeItem(key)
      }
    }
  } catch {
    // Leaving the key is safe: the next attempt returns the same order instead of duplicating it.
  }
}

export function saveOrderSession(order: OrderSession) {
  sessionStorage.setItem(storageKey(order.id), JSON.stringify(order))
  if (order.product === 'brazilian' && order.customerName) {
    try {
      localStorage.setItem(recentBrazilianKey, JSON.stringify({
        orderId: order.id,
        accessToken: order.accessToken,
        customerName: order.customerName,
      }))
    } catch {
      // Session storage remains the fallback for the current checkout.
    }
  }
}

export function readRecentBrazilianPurchase(customerName: string) {
  try {
    const raw = localStorage.getItem(recentBrazilianKey)
    if (raw) {
      const saved = JSON.parse(raw) as { orderId?: unknown; accessToken?: unknown; customerName?: unknown }
      if (typeof saved.orderId === 'string' && typeof saved.accessToken === 'string' && typeof saved.customerName === 'string'
        && saved.customerName.trim().toLocaleLowerCase() === customerName.trim().toLocaleLowerCase()) {
        return { orderId: saved.orderId, accessToken: saved.accessToken }
      }
    }
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index)
      if (!key?.startsWith('sensistore:order:')) continue
      const session = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Partial<OrderSession> | null
      if (session?.product === 'brazilian' && typeof session.id === 'string' && typeof session.accessToken === 'string'
        && typeof session.customerName === 'string'
        && session.customerName.trim().toLocaleLowerCase() === customerName.trim().toLocaleLowerCase()) {
        return { orderId: session.id, accessToken: session.accessToken }
      }
    }
    return null
  } catch {
    return null
  }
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
