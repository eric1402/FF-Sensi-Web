import { createRealtime, rawSql } from '@neon/realtime/server'
import { ensureOrderSchema } from './orders'

export interface LiveAdminOrder {
  id: string
  product: string
  product_title: string | null
  customer_name: string | null
  amount_inr: number
  status: 'pending' | 'paid' | 'rejected'
  device_profile: { deviceModel?: string; platform?: string; ram?: string } | null
  created_at: Date
  admin_archived_at: Date | null
}

export async function sealAdminOrdersQuery() {
  const secret = process.env.NEON_REALTIME_SECRET
  const url = process.env.NEON_REALTIME_URL
  const databaseUrl = process.env.DATABASE_URL
  if (!secret || !url || !databaseUrl) throw new Error('Neon Realtime is not configured')
  await ensureOrderSchema()
  const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '') || 'neondb'
  const realtime = createRealtime({ secret, db: databaseName })
  const query = rawSql<LiveAdminOrder>(`
    SELECT id, product, product_title, customer_name, amount_inr, status, device_profile, created_at, admin_archived_at, payment_proof_status, payment_proof_uploaded_at
    FROM sensi_orders
    ORDER BY created_at DESC
    LIMIT 200
  `)
  return { url, sealedQuery: await realtime.seal({ query }) }
}
