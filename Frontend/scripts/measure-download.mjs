import { createHash, randomBytes } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { neon, neonConfig } from '@neondatabase/serverless'
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import '../src/server/neonFetch.ts'

const sql = neon(process.env.DATABASE_URL)
const base = process.env.SMOKE_BASE_URL || 'https://ff-sensi-web.vercel.app'
const hash = (value) => createHash('sha256').update(value).digest('hex')
console.log('Loading available download products')
const products = await sql`SELECT id, title, pdf_key, file_content_type, file_name, price_inr, kind
  FROM sensi_products WHERE kind IN ('pdf', 'apk') AND pdf_key IS NOT NULL AND is_available = true
  ORDER BY CASE WHEN kind = 'apk' THEN 0 ELSE 1 END, updated_at DESC`

for (const kind of ['apk', 'pdf']) {
  const product = products.find((item) => item.kind === kind)
  if (!product) { console.log(`SKIP ${kind}: no available file`); continue }
  if (process.env.CHECK_DIRECT_STORAGE === '1') {
    const client = new S3Client({ endpoint: process.env.AWS_ENDPOINT_URL_S3, region: process.env.AWS_REGION,
      forcePathStyle: true, credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } })
    try {
      const url = await getSignedUrl(client, new GetObjectCommand({ Bucket: 'uploads', Key: product.pdf_key }), { expiresIn: 60 })
      const response = await fetch(url, { headers: { Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(12000) })
      console.log(`Direct storage ${kind}: HTTP ${response.status}, ${(await response.arrayBuffer()).byteLength} bytes`)
    } catch (error) { console.log(`Direct storage ${kind}: unavailable (${error.cause?.code || error.name})`) }
    finally { client.destroy() }
  }
  const id = `SS-SMOKE-${randomBytes(8).toString('hex').toUpperCase()}`
  const token = randomBytes(32).toString('hex')
  try {
    await sql`INSERT INTO sensi_orders (id, product, product_title, customer_name, pdf_key, file_content_type, file_name,
      amount_inr, status, paid_at, admin_archived_at, access_token_hash, idempotency_key_hash)
      VALUES (${id}, ${product.id}, ${product.title}, 'Download verification', ${product.pdf_key}, ${product.file_content_type},
      ${product.file_name}, ${product.price_inr}, 'paid', now(), now(), ${hash(token)}, ${hash(randomBytes(32))})`
    console.log(`Starting ${kind} transfer`)
    const start = performance.now()
    const response = await neonConfig.fetchFunction(`${base}/api/orders/${id}/download`, {
      method: 'POST', body: new URLSearchParams({ accessToken: token }), signal: AbortSignal.timeout(60_000),
    })
    console.log(`${kind} response HTTP ${response.status}`)
    if (!response.ok || !response.body) throw new Error(`${kind} download returned HTTP ${response.status}`)
    const reader = response.body.getReader()
    const digest = createHash('sha256')
    let bytes = 0
    let firstByte
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      firstByte ??= performance.now()
      bytes += part.value.byteLength
      digest.update(part.value)
    }
    const elapsed = (performance.now() - start) / 1000
    const expected = Number(response.headers.get('content-length'))
    if (!bytes || (expected && bytes !== expected)) throw new Error(`${kind} transfer incomplete`)
    console.log(`Received ${kind} transfer`)
    if (process.env.VERIFY_CONTENT === '1') {
      const { getProductPdfStream } = await import('../src/server/storage.ts')
      const original = await getProductPdfStream(product.pdf_key)
      const originalDigest = createHash('sha256')
      for await (const chunk of original.stream) originalDigest.update(chunk)
      if (digest.digest('hex') !== originalDigest.digest('hex')) throw new Error(`${kind} content differs from storage`)
      console.log(`PASS ${kind}: bytes match stored file`)
    }
    console.log(`PASS ${kind}: ${(bytes / 1048576).toFixed(2)} MiB, first byte ${Math.round(firstByte - start)}ms, ${elapsed.toFixed(2)}s total, ${(bytes / 1048576 / elapsed).toFixed(2)} MiB/s`)
  } finally {
    await sql`DELETE FROM sensi_orders WHERE id = ${id}`
  }
}
