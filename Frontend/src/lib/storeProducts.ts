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

export async function fetchStoreProducts() {
  const response = await fetch('/api/products', { cache: 'no-store' })
  if (!response.ok) throw new Error('Could not load store products')
  const body = await response.json() as { products?: PublicStoreProduct[] }
  return body.products ?? []
}
