import { Agent as HttpsAgent, get as httpsGet } from 'node:https'
import { createHash, randomBytes } from 'node:crypto'
import { isIP } from 'node:net'
import { neon } from '@neondatabase/serverless'
import WebSocket from 'ws'
import { createRealtimeClient } from '@neon/realtime/client'
import { createRealtime, rawSql } from '@neon/realtime/server'
import '../src/server/neonFetch.ts'

async function lookupFromPublicDns(hostname, options, callback) {
  const family = isIP(hostname)
  if (family) return callback(null, hostname, family)
  try {
    const query = new URL('https://dns.google/resolve')
    query.searchParams.set('name', hostname)
    query.searchParams.set('type', 'A')
    const response = await fetch(query)
    if (!response.ok) throw new Error(`DNS-over-HTTPS returned ${response.status}`)
    const answer = await response.json()
    const addresses = answer.Answer?.filter((entry) => entry.type === 1).map((entry) => entry.data) ?? []
    if (!addresses.length) throw new Error(`No IPv4 address found for ${hostname}`)
    const records = addresses.map((address) => ({ address, family: 4 }))
    if (options && typeof options === 'object' && 'all' in options && options.all) callback(null, records)
    else callback(null, addresses[0], 4)
  } catch (error) {
    callback(error)
  }
}

const httpsAgent = new HttpsAgent({ lookup: lookupFromPublicDns })

const required = ['DATABASE_URL', 'NEON_REALTIME_SECRET', 'NEON_REALTIME_URL', 'AWS_ENDPOINT_URL_S3', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'UPI_VPA']
const missing = required.filter((key) => !process.env[key])
if (missing.length) throw new Error(`Missing required Neon environment values: ${missing.join(', ')}`)

const sql = neon(process.env.DATABASE_URL)
const realtimeUrl = process.env.NEON_REALTIME_URL
const databaseName = new URL(process.env.DATABASE_URL).pathname.replace(/^\//, '') || 'neondb'
let order
let productImageKey
let client
let subscription

try {
  const [ready] = await sql`SELECT 1 AS ready`
  if (ready?.ready !== 1) throw new Error('Postgres SELECT 1 returned an unexpected result')
  const { authenticateAdminPassword, ensureOrderSchema, getOrderForCustomer, getPublicProducts, isAdminRequest, reviewOrder } = await import('../src/server/orders.ts')
  await ensureOrderSchema()
  const products = await getPublicProducts()
  if (!products.some((product) => product.id === 'android-4gb') || !products.some((product) => product.id === 'apk-app' && product.kind === 'apk')) {
    throw new Error('The product defaults or APK product type were not seeded')
  }
  console.log('PASS Postgres: pooled connection, product settings, and order schema are reachable.')

  const adminSession = await authenticateAdminPassword(
    process.env.ADMIN_PASSWORD ?? '',
    new Request('http://localhost/api/admin/login', { headers: { 'x-forwarded-for': '198.51.100.77' } }),
  )
  if (!adminSession || !isAdminRequest(new Request('http://localhost/api/admin/orders', { headers: { authorization: `Bearer ${adminSession}` } }))) {
    throw new Error('Admin password did not issue a valid short-lived session')
  }
  console.log('PASS Admin access: password login issued a signed session without returning the signing secret.')

  const { getProductDownloadUrl, isBrazilianPdfAvailable } = await import('../src/server/storage.ts')
  const pdfAvailable = await isBrazilianPdfAvailable()
  if (!pdfAvailable) throw new Error('The private Brazilian PDF is not reachable in Object Storage')
  const directUrl = await getProductDownloadUrl('products/Brazilian-Sensi-Pack.pdf', 'verification.pdf', 'application/pdf')
  const directDownload = await new Promise((resolve, reject) => {
    const request = httpsGet(directUrl, { agent: httpsAgent, headers: { Range: 'bytes=0-7' } }, (response) => {
      const chunks = []
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
      response.on('end', () => resolve({ status: response.statusCode, range: response.headers['content-range'], sample: Buffer.concat(chunks) }))
    })
    request.setTimeout(15_000, () => request.destroy(new Error('Signed direct download timed out')))
    request.on('error', reject)
  })
  if (directDownload.status !== 206 || directDownload.sample[0] !== 0x25 || directDownload.sample[1] !== 0x50) {
    throw new Error('The signed direct product download did not return the PDF byte range')
  }
  console.log(`PASS Object Storage: signed direct download returned ${directDownload.range} without proxying the file.`)

  const { deleteProductImage, getProductImageStream, uploadProductImage } = await import('../src/server/storage.ts')
  const samplePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgjcAAAAASUVORK5CYII=', 'base64')
  productImageKey = await uploadProductImage('apk-app', samplePng, 'image/png')
  const image = await getProductImageStream('apk-app', productImageKey)
  const imageBytes = Buffer.from(await new Response(image.stream).arrayBuffer())
  if (image.contentType !== 'image/png' || imageBytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('The product card image did not round-trip from private storage')
  }
  console.log('PASS Object Storage: APK product image upload and stream read verified.')

  const accessToken = randomBytes(32).toString('hex')
  const id = `SS-VERIFY-${randomBytes(6).toString('hex').toUpperCase()}`
  await sql`INSERT INTO sensi_orders (
    id, product, product_title, customer_name, pdf_key, amount_inr, status,
    access_token_hash, idempotency_key_hash, payment_proof_key, payment_proof_mime,
    payment_proof_status, payment_proof_uploaded_at
  ) VALUES (
    ${id}, 'brazilian', 'Verification order', 'Verification User', 'products/Brazilian-Sensi-Pack.pdf', 1, 'pending',
    ${createHash('sha256').update(accessToken).digest('hex')}, ${createHash('sha256').update(randomBytes(32)).digest('hex')},
    ${`payment-proofs/${id}/verification.png`}, 'image/png', 'manual_review', now()
  )`
  order = { id, accessToken }
  const realtime = createRealtime({ secret: process.env.NEON_REALTIME_SECRET, db: databaseName })
  const query = rawSql(`SELECT id, status FROM sensi_orders WHERE id = $1`, [order.id])
  const sealedQuery = await realtime.seal({ query })
  client = createRealtimeClient({
    url: realtimeUrl,
    webSocketFactory: (url, protocols) => new WebSocket(url, protocols, { agent: httpsAgent }),
  })
  subscription = client.subscribe(sealedQuery)
  await subscription.awaitRows((rows) => rows.some((row) => row.id === order.id && row.status === 'pending'), 20_000)
  const updated = await reviewOrder(order.id, 'approve')
  if (updated?.status !== 'paid') throw new Error('Admin approval did not update the Postgres order')
  await subscription.awaitRows((rows) => rows.some((row) => row.id === order.id && row.status === 'paid'), 20_000)
  const customerOrder = await getOrderForCustomer(order.id, order.accessToken)
  if (customerOrder?.status !== 'paid') throw new Error('Customer order status did not reflect approval')
  console.log('PASS Realtime: subscribed to an order, observed approval update, and confirmed customer status.')
} finally {
  subscription?.unsubscribe()
  client?.close()
  if (order?.id) await sql`DELETE FROM sensi_orders WHERE id = ${order.id}`.catch(() => undefined)
  if (productImageKey) {
    const { deleteProductImage } = await import('../src/server/storage.ts')
    await deleteProductImage('apk-app', productImageKey).catch(() => undefined)
  }
  httpsAgent.destroy()
}
