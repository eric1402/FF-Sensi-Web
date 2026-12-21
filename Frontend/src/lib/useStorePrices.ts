import { useEffect, useState } from 'react'
import { fetchStoreProducts, type PublicStoreProduct } from './storeProducts'

export function useStorePrices() {
  const [products, setProducts] = useState<PublicStoreProduct[]>([])
  useEffect(() => { void fetchStoreProducts().then(setProducts).catch(() => undefined) }, [])
  return {
    brazilian: products.find((product) => product.id === 'brazilian')?.price_inr,
    generator: products.find((product) => product.id === 'generator')?.price_inr,
  }
}
