import { attachDatabasePool } from '@neon/functions'
import { parseTriggerDelivery } from '@neon/functions/triggers'
import { Pool } from 'pg'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is required for the expiry trigger')

const connectionUrl = new URL(databaseUrl)
if (['prefer', 'require', 'verify-ca'].includes(connectionUrl.searchParams.get('sslmode') ?? '')) {
  connectionUrl.searchParams.set('sslmode', 'verify-full')
}

const pool = new Pool({ connectionString: connectionUrl.toString(), max: 2, connectionTimeoutMillis: 5_000 })
attachDatabasePool(pool)

export default async function handler(request: Request) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } })

  const parsed = await parseTriggerDelivery(request)
  if (!parsed.ok) {
    const status = parsed.error === 'invalid_body' ? 400 : 401
    return Response.json({ error: parsed.error }, { status })
  }
  if (parsed.invocation.type !== 'schedule' || parsed.invocation.trigger.name !== 'expirependingminute') {
    return Response.json({ error: 'Unexpected trigger' }, { status: 400 })
  }

  try {
    const result = await pool.query(`
      UPDATE sensi_orders
      SET status = 'rejected',
          reviewed_at = now(),
          payment_proof_reason = 'Auto-rejected after 15 minutes without admin approval'
      WHERE status = 'pending'
        AND payment_proof_status = 'manual_review'
        AND payment_proof_uploaded_at <= now() - interval '15 minutes'
    `)
    return Response.json({ ok: true, rejectedCount: result.rowCount ?? 0 })
  } catch (error) {
    console.error('Pending order expiry failed', error)
    return Response.json({ error: 'Could not expire pending orders' }, { status: 503 })
  }
}
