import { Agent as HttpsAgent } from 'node:https'
import { randomBytes } from 'node:crypto'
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
let client
let subscription

try {
  const [ready] = await sql`SELECT 1 AS ready`
  if (ready?.ready !== 1) throw new Error('Postgres SELECT 1 returned an unexpected result')
  const { authenticateAdminPassword, createOrder, ensureOrderSchema, getOrderForCustomer, getPublicProducts, isAdminRequest, reviewOrder } = await import('../src/server/orders.ts')
  await ensureOrderSchema()
  const products = await getPublicProducts()
  if (!products.some((product) => product.id === 'android-4gb' && !product.is_available)) {
    throw new Error('The Coming Soon product defaults were not seeded')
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

  const { getBrazilianPdf, isBrazilianPdfAvailable } = await import('../src/server/storage.ts')
  const pdfAvailable = await isBrazilianPdfAvailable()
  const bytes = pdfAvailable ? await getBrazilianPdf() : undefined
  if (!bytes?.byteLength || bytes[0] !== 0x25 || bytes[1] !== 0x50) {
    throw new Error('The private Brazilian PDF could not be read back as a PDF')
  }
  console.log(`PASS Object Storage: private PDF HEAD/GET verified (${bytes.byteLength} bytes).`)

  order = await createOrder({
    product: 'brazilian',
    customerName: 'Verification User',
    idempotencyKey: randomBytes(32).toString('hex'),
  })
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
  httpsAgent.destroy()
}
