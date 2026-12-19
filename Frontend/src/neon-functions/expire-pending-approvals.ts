import { attachDatabasePool } from '@neon/functions'
import { parseTriggerDelivery } from '@neon/functions/triggers'
import { Pool } from 'pg'
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is required for the expiry trigger')

const connectionUrl = new URL(databaseUrl)
if (['prefer', 'require', 'verify-ca'].includes(connectionUrl.searchParams.get('sslmode') ?? '')) {
  connectionUrl.searchParams.set('sslmode', 'verify-full')
}

const pool = new Pool({ connectionString: connectionUrl.toString(), max: 2, connectionTimeoutMillis: 5_000 })
attachDatabasePool(pool)

function proofStorage() {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY
  const region = process.env.AWS_REGION
  if (!endpoint || !accessKeyId || !secretAccessKey || !region) throw new Error('Neon Object Storage credentials are missing from the scheduled function')
  return new S3Client({ endpoint, region, forcePathStyle: true, credentials: { accessKeyId, secretAccessKey } })
}

async function deleteExpiredProofFiles(cutoff: Date) {
  const s3 = proofStorage()
  let count = 0
  for (;;) {
    const expired = await pool.query<{ id: string; payment_proof_key: string }>(`
      SELECT id, payment_proof_key FROM sensi_orders
      WHERE payment_proof_key IS NOT NULL AND payment_proof_uploaded_at < $1
      ORDER BY payment_proof_uploaded_at ASC LIMIT 500
    `, [cutoff])
    if (!expired.rows.length) break
    await Promise.all(expired.rows.map((row) => s3.send(new DeleteObjectCommand({ Bucket: 'uploads', Key: row.payment_proof_key }))))
    const ids = expired.rows.map((row) => row.id)
    await pool.query(`UPDATE sensi_orders SET payment_proof_key = NULL, payment_proof_mime = NULL WHERE id = ANY($1::text[])`, [ids])
    count += expired.rows.length
  }
  return count
}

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
    const deletedProofCount = await deleteExpiredProofFiles(new Date(Date.now() - 24 * 60 * 60 * 1000))
    return Response.json({ ok: true, rejectedCount: result.rowCount ?? 0, deletedProofCount })
  } catch (error) {
    console.error('Pending order expiry failed', error)
    return Response.json({ error: 'Could not expire pending orders' }, { status: 503 })
  }
}
