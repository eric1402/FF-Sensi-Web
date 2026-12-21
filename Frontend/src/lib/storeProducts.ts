export interface PublicStoreProduct {
  id: string
  title: string
  kind: 'pdf' | 'generator' | 'apk'
  price_inr: number
  is_available: boolean
  has_pdf: boolean
  file_name?: string | null
  image_url?: string
}

let productRequest: Promise<PublicStoreProduct[]> | undefined
let requestedAt = 0

export function fetchStoreProducts() {
  if (productRequest && Date.now() - requestedAt < 15_000) return productRequest
  requestedAt = Date.now()
  productRequest = fetch('/api/products').then(async (response) => {
    if (!response.ok) throw new Error('Could not load store products')
    const body = await response.json() as { products?: PublicStoreProduct[] }
    return body.products ?? []
  }).catch((error: unknown) => { productRequest = undefined; throw error })
  return productRequest
}
