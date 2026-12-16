import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import './neonFetch.ts'

export type ProductId = string
export type OrderStatus = 'pending' | 'paid' | 'rejected'
export interface StoreProduct {
  id: string
  title: string
  kind: 'pdf' | 'generator'
  price_inr: number
  minimum_price_inr: number
  is_available: boolean
  pdf_key: string | null
}

export interface DeviceProfileInput {
  deviceModel: string
  platform: 'android' | 'iphone'
  ram: '4GB' | '6GB' | '8GB' | '12GB+'
  refreshRate: '60Hz' | '90Hz' | '120Hz+'
  playStyle: 'Balanced Drag' | 'Close-Range Rush' | 'Long-Range Scope'
}

let schemaReady: Promise<void> | undefined
let sqlClient: ReturnType<typeof neon<false, false>> | undefined

function database() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is not configured')
  sqlClient ??= neon(connectionString)
  return sqlClient
}

export async function ensureOrderSchema() {
  schemaReady ??= (async () => {
    const sql = database()
    await sql`CREATE TABLE IF NOT EXISTS sensi_orders (
      id text PRIMARY KEY,
      product text NOT NULL,
      product_title text,
      pdf_key text,
      amount_inr integer NOT NULL,
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
      device_profile jsonb,
      access_token_hash text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      paid_at timestamptz,
      reviewed_at timestamptz,
      generated_profile jsonb
    )`
    await sql`ALTER TABLE sensi_orders DROP CONSTRAINT IF EXISTS sensi_orders_product_check`
    await sql`ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS product_title text`
    await sql`ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS pdf_key text`
    await sql`CREATE INDEX IF NOT EXISTS sensi_orders_created_at_idx ON sensi_orders (created_at DESC)`
    await sql`CREATE TABLE IF NOT EXISTS sensi_products (
      id text PRIMARY KEY,
      title text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('pdf', 'generator')),
      price_inr integer NOT NULL,
      minimum_price_inr integer NOT NULL,
      is_available boolean NOT NULL DEFAULT false,
      pdf_key text,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`
    await sql`CREATE TABLE IF NOT EXISTS admin_login_limits (
      ip_hash text PRIMARY KEY,
      attempts integer NOT NULL DEFAULT 0,
      window_started_at timestamptz NOT NULL DEFAULT now(),
      blocked_until timestamptz
    )`
    await sql`INSERT INTO sensi_products (id, title, kind, price_inr, minimum_price_inr, is_available, pdf_key)
      VALUES
        ('brazilian', 'Brazilian Sensi PDF', 'pdf', ${Number(process.env.BRAZILIAN_PRICE_INR ?? 50)}, 50, true, 'products/Brazilian-Sensi-Pack.pdf'),
        ('generator', 'Device Sensi Generator', 'generator', ${Number(process.env.GENERATOR_PRICE_INR ?? 30)}, 30, true, NULL),
        ('android-4gb', 'Android 4GB RAM', 'pdf', 50, 50, false, NULL),
        ('android-6gb', 'Android 6GB RAM', 'pdf', 50, 50, false, NULL),
        ('android-8gb', 'Android 8GB RAM', 'pdf', 50, 50, false, NULL),
        ('iphone', 'iPhone Sensi PDF', 'pdf', 50, 50, false, NULL)
      ON CONFLICT (id) DO NOTHING`
  })()
  try {
    await schemaReady
  } catch (error) {
    schemaReady = undefined
    throw error
  }
}

function hashAccessToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function createOrder(input: {
  product: ProductId
  deviceProfile?: DeviceProfileInput
}) {
  await ensureOrderSchema()
  const products = await database()`SELECT * FROM sensi_products WHERE id = ${input.product}`
  const product = products[0] as StoreProduct | undefined
  if (!product || !product.is_available) throw new Error('This product is not available yet')
  if (product.kind === 'generator' && !input.deviceProfile) throw new Error('A device profile is required for generator orders')
  if (product.kind === 'pdf' && !product.pdf_key) throw new Error('This product PDF is not configured yet')

  const vpa = process.env.UPI_VPA?.trim()
  if (!vpa || !/^[^\s@]+@[^\s@]+$/.test(vpa)) {
    throw new Error('UPI_VPA is not configured correctly')
  }

  const id = `SS-${Date.now().toString(36).toUpperCase()}-${randomBytes(5).toString('hex').toUpperCase()}`
  const accessToken = randomBytes(32).toString('hex')
  const amountInr = Number(product.price_inr)
  if (!Number.isSafeInteger(amountInr) || amountInr < Number(product.minimum_price_inr)) {
    throw new Error('Product price is below its minimum')
  }
  const profile = product.kind === 'generator' ? input.deviceProfile : null
  const sql = database()

  await sql`
    INSERT INTO sensi_orders (id, product, product_title, pdf_key, amount_inr, device_profile, access_token_hash)
    VALUES (${id}, ${input.product}, ${product.title}, ${product.pdf_key}, ${amountInr}, ${JSON.stringify(profile)}::jsonb, ${hashAccessToken(accessToken)})
  `

  const params = new URLSearchParams({
    pa: vpa,
    pn: 'SensiStore',
    am: amountInr.toFixed(2),
    cu: 'INR',
    tr: id,
    tn: `SensiStore ${input.product} ${id}`,
  })

  return { id, product: input.product, productTitle: product.title, amountInr, status: 'pending' as const, accessToken, upiUrl: `upi://pay?${params}` }
}

export async function getOrderForCustomer(id: string, token: string) {
  await ensureOrderSchema()
  const sql = database()
  const [order] = await sql`
    SELECT id, product, product_title, pdf_key, amount_inr, status, device_profile, created_at, paid_at, generated_profile
    FROM sensi_orders
    WHERE id = ${id} AND access_token_hash = ${hashAccessToken(token)}
  `
  return order ?? null
}

export async function listOrders() {
  await ensureOrderSchema()
  const sql = database()
  return sql`
    SELECT id, product, product_title, amount_inr, status, device_profile, created_at, paid_at, reviewed_at
    FROM sensi_orders
    ORDER BY created_at DESC
    LIMIT 200
  `
}

export async function reviewOrder(id: string, action: 'approve' | 'reject') {
  await ensureOrderSchema()
  const sql = database()
  const status: OrderStatus = action === 'approve' ? 'paid' : 'rejected'
  const [order] = await sql`
    UPDATE sensi_orders
    SET status = ${status},
        paid_at = CASE WHEN ${status} = 'paid' THEN now() ELSE paid_at END,
        reviewed_at = now()
    WHERE id = ${id} AND status = 'pending'
    RETURNING id, product, amount_inr, status
  `
  return order ?? null
}

export async function saveGeneratedProfile(id: string, profile: unknown) {
  await ensureOrderSchema()
  const sql = database()
  const [order] = await sql`
    UPDATE sensi_orders
    SET generated_profile = ${JSON.stringify(profile)}::jsonb
    WHERE id = ${id} AND product = 'generator' AND status = 'paid'
      AND generated_profile IS NULL
    RETURNING generated_profile
  `
  return order?.generated_profile ?? null
}

export function isAdminRequest(request: Request) {
  const secret = process.env.ADMIN_TOKEN
  const authorization = request.headers.get('authorization') ?? ''
  const actual = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!secret || secret.length < 32 || !actual) return false
  const [expiryText, suppliedSignature] = actual.split('.')
  const expiry = Number(expiryText)
  if (!Number.isSafeInteger(expiry) || expiry <= Date.now() || expiry > Date.now() + 13 * 60 * 60 * 1000 || !suppliedSignature) return false
  const expectedSignature = createHmac('sha256', secret).update(expiryText).digest('base64url')
  const expectedBytes = Buffer.from(expectedSignature)
  const actualBytes = Buffer.from(suppliedSignature)
  return expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes)
}

export async function authenticateAdminPassword(password: string, request: Request) {
  await ensureOrderSchema()
  const expected = process.env.ADMIN_PASSWORD
  const secret = process.env.ADMIN_TOKEN
  if (!expected || !secret || secret.length < 32) return null

  const forwarded = request.headers.get('x-forwarded-for')?.split(',').pop()?.trim()
    || request.headers.get('x-real-ip')
    || 'local'
  const ipHash = hashAccessToken(forwarded)
  const sql = database()
  const [limit] = await sql`SELECT attempts, window_started_at, blocked_until FROM admin_login_limits WHERE ip_hash = ${ipHash}`
  if (limit?.blocked_until && new Date(limit.blocked_until).getTime() > Date.now()) return null

  const expectedBytes = Buffer.from(expected)
  const actualBytes = Buffer.from(password)
  const matches = expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes)
  if (matches) {
    await sql`DELETE FROM admin_login_limits WHERE ip_hash = ${ipHash}`
    const expiresAt = String(Date.now() + 12 * 60 * 60 * 1000)
    const sessionSignature = createHmac('sha256', secret).update(expiresAt).digest('base64url')
    return `${expiresAt}.${sessionSignature}`
  }

  await sql`INSERT INTO admin_login_limits (ip_hash, attempts, window_started_at, blocked_until)
    VALUES (${ipHash}, 1, now(), NULL)
    ON CONFLICT (ip_hash) DO UPDATE SET
      attempts = CASE WHEN admin_login_limits.window_started_at < now() - interval '15 minutes' THEN 1 ELSE admin_login_limits.attempts + 1 END,
      window_started_at = CASE WHEN admin_login_limits.window_started_at < now() - interval '15 minutes' THEN now() ELSE admin_login_limits.window_started_at END,
      blocked_until = CASE
        WHEN (CASE WHEN admin_login_limits.window_started_at < now() - interval '15 minutes' THEN 1 ELSE admin_login_limits.attempts + 1 END) >= 8 THEN now() + interval '15 minutes'
        ELSE NULL
      END`
  return null
}

export async function getPublicProducts() {
  await ensureOrderSchema()
  return database()`SELECT id, title, kind, price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf
    FROM sensi_products ORDER BY CASE id WHEN 'brazilian' THEN 0 WHEN 'generator' THEN 1 ELSE 2 END, title`
}

export async function getAdminProducts() {
  await ensureOrderSchema()
  return database()`SELECT id, title, kind, price_inr, minimum_price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf
    FROM sensi_products ORDER BY CASE id WHEN 'brazilian' THEN 0 WHEN 'generator' THEN 1 ELSE 2 END, title`
}

export async function updateStoreProduct(input: {
  id: string
  priceInr: number
  isAvailable: boolean
  pdfKey?: string
}) {
  await ensureOrderSchema()
  const sql = database()
  const [existing] = await sql`SELECT id, kind, minimum_price_inr, pdf_key FROM sensi_products WHERE id = ${input.id}`
  if (!existing) return null
  if (!Number.isSafeInteger(input.priceInr) || input.priceInr < Number(existing.minimum_price_inr)) {
    throw new Error(`Price must be at least ₹${existing.minimum_price_inr}`)
  }
  const pdfKey = input.pdfKey ?? existing.pdf_key
  if (existing.kind === 'pdf' && input.isAvailable && !pdfKey) throw new Error('Upload a PDF before making this product available')
  const [product] = await sql`UPDATE sensi_products SET
      price_inr = ${input.priceInr}, is_available = ${input.isAvailable}, pdf_key = ${pdfKey}, updated_at = now()
    WHERE id = ${input.id}
    RETURNING id, title, kind, price_inr, minimum_price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf`
  return product ?? null
}

export function isDeviceProfile(value: unknown): value is DeviceProfileInput {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.deviceModel === 'string'
    && item.deviceModel.trim().length >= 2
    && item.deviceModel.length <= 80
    && (item.platform === 'android' || item.platform === 'iphone')
    && ['4GB', '6GB', '8GB', '12GB+'].includes(String(item.ram))
    && ['60Hz', '90Hz', '120Hz+'].includes(String(item.refreshRate))
    && ['Balanced Drag', 'Close-Range Rush', 'Long-Range Scope'].includes(String(item.playStyle))
}

