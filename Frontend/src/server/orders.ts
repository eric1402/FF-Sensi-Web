import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import './neonFetch.ts'
import { getStoreHoursStatus, type StoreHoursConfig } from '../lib/storeHours.ts'
import { uploadSpecialOfferImage, verifyProductFile, verifySpecialSensiUpload } from './storage.ts'

export type ProductId = string
export type OrderStatus = 'pending' | 'paid' | 'rejected'
export interface StoreProduct {
  id: string
  title: string
  kind: 'pdf' | 'generator' | 'apk'
  price_inr: number
  minimum_price_inr: number
  is_available: boolean
  pdf_key: string | null
  file_content_type?: string | null
  file_name?: string | null
}

export interface StoreOffer {
  id: string
  title: string
  product_url: string
  image_url: string
  platform_fee_inr: number
  is_available: boolean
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
    // Serverless instances reuse the completed migration marker across cold starts.
    // Increment the marker name whenever the schema setup below changes.
    const [migration] = await sql`SELECT to_regclass('public.sensistore_schema_v1') IS NOT NULL AS ready`
    if (migration?.ready) return
    await sql`CREATE TABLE IF NOT EXISTS sensi_orders (
      id text PRIMARY KEY,
      product text NOT NULL,
      product_title text,
      pdf_key text,
      file_content_type text,
      file_name text,
      amount_inr integer NOT NULL,
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
      device_profile jsonb,
      access_token_hash text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      paid_at timestamptz,
      reviewed_at timestamptz,
      generated_profile jsonb
    )`
    await Promise.all([
      sql`ALTER TABLE sensi_orders DROP CONSTRAINT IF EXISTS sensi_orders_product_check,
        ADD COLUMN IF NOT EXISTS product_title text,
        ADD COLUMN IF NOT EXISTS pdf_key text,
        ADD COLUMN IF NOT EXISTS file_content_type text,
        ADD COLUMN IF NOT EXISTS file_name text,
        ADD COLUMN IF NOT EXISTS admin_archived_at timestamptz,
        ADD COLUMN IF NOT EXISTS customer_name text,
        ADD COLUMN IF NOT EXISTS idempotency_key_hash text,
        ADD COLUMN IF NOT EXISTS redirect_url text,
        ADD COLUMN IF NOT EXISTS payment_proof_key text,
        ADD COLUMN IF NOT EXISTS payment_proof_mime text,
        ADD COLUMN IF NOT EXISTS payment_proof_status text,
        ADD COLUMN IF NOT EXISTS payment_proof_reason text,
        ADD COLUMN IF NOT EXISTS payment_proof_uploaded_at timestamptz,
        ADD COLUMN IF NOT EXISTS payment_proof_attempts integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS payment_reference_hash text,
        ADD COLUMN IF NOT EXISTS payment_reference text`,
      sql`CREATE TABLE IF NOT EXISTS sensi_products (
      id text PRIMARY KEY,
      title text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('pdf', 'generator', 'apk')),
      price_inr integer NOT NULL,
      minimum_price_inr integer NOT NULL,
      is_available boolean NOT NULL DEFAULT false,
      pdf_key text,
      file_content_type text,
      file_name text,
      updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      sql`CREATE TABLE IF NOT EXISTS store_special_offers (
      id text PRIMARY KEY,
      title text NOT NULL,
      product_url text NOT NULL,
      image_url text NOT NULL DEFAULT '',
      image_key text,
      image_content_type text,
      platform_fee_inr integer NOT NULL,
      is_available boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      sql`CREATE TABLE IF NOT EXISTS admin_login_limits (
      ip_hash text PRIMARY KEY,
      attempts integer NOT NULL DEFAULT 0,
      window_started_at timestamptz NOT NULL DEFAULT now(),
      blocked_until timestamptz
      )`,
      sql`CREATE TABLE IF NOT EXISTS store_hours_settings (
      id integer PRIMARY KEY CHECK (id = 1),
      opens_at_minute integer NOT NULL DEFAULT 660 CHECK (opens_at_minute BETWEEN 0 AND 1439),
      closes_at_minute integer NOT NULL DEFAULT 1200 CHECK (closes_at_minute BETWEEN 1 AND 1439),
      manual_mode text NOT NULL DEFAULT 'scheduled' CHECK (manual_mode IN ('scheduled', 'open', 'closed')),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CHECK (opens_at_minute < closes_at_minute)
      )`,
      sql`ALTER TABLE store_hours_settings ADD COLUMN IF NOT EXISTS manual_mode text NOT NULL DEFAULT 'scheduled'`,
      sql`CREATE TABLE IF NOT EXISTS sensi_payment_references (
        reference_hash text PRIMARY KEY,
        order_id text NOT NULL UNIQUE REFERENCES sensi_orders(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
    ])
    await Promise.all([
      sql`CREATE INDEX IF NOT EXISTS sensi_orders_created_at_idx ON sensi_orders (created_at DESC)`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS sensi_orders_idempotency_key_hash_idx ON sensi_orders (idempotency_key_hash)`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS sensi_orders_payment_reference_hash_idx ON sensi_orders (payment_reference_hash) WHERE payment_reference_hash IS NOT NULL`,
      sql`DROP INDEX IF EXISTS sensi_orders_ready_expiry_idx`,
      sql`ALTER TABLE sensi_products ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS image_key text, ADD COLUMN IF NOT EXISTS image_content_type text`,
      sql`CREATE INDEX IF NOT EXISTS sensi_orders_manual_review_expiry_idx ON sensi_orders (payment_proof_uploaded_at) WHERE status = 'pending' AND payment_proof_status = 'manual_review'`,
      sql`ALTER TABLE store_special_offers ADD COLUMN IF NOT EXISTS image_key text, ADD COLUMN IF NOT EXISTS image_content_type text`,
      sql`ALTER TABLE sensi_products ADD COLUMN IF NOT EXISTS file_content_type text, ADD COLUMN IF NOT EXISTS file_name text`,
      sql`ALTER TABLE sensi_orders ADD COLUMN IF NOT EXISTS file_content_type text, ADD COLUMN IF NOT EXISTS file_name text`,
      sql`ALTER TABLE sensi_products ALTER COLUMN minimum_price_inr SET DEFAULT 0`,
      sql`UPDATE sensi_products SET minimum_price_inr = 0 WHERE minimum_price_inr <> 0`,
      sql`ALTER TABLE store_special_offers DROP CONSTRAINT IF EXISTS store_special_offers_platform_fee_inr_check`,
      sql`INSERT INTO store_hours_settings (id, opens_at_minute, closes_at_minute) VALUES (1, 660, 1200) ON CONFLICT (id) DO NOTHING`,
    ])
    await sql`ALTER TABLE sensi_products DROP CONSTRAINT IF EXISTS sensi_products_kind_check`
    await sql`ALTER TABLE sensi_products ADD CONSTRAINT sensi_products_kind_check CHECK (kind IN ('pdf', 'generator', 'apk'))`
    await sql`INSERT INTO sensi_products (id, title, kind, price_inr, minimum_price_inr, is_available, pdf_key)
      VALUES
        ('brazilian', 'Brazilian Sensi PDF', 'pdf', ${Number(process.env.BRAZILIAN_PRICE_INR ?? 50)}, 0, true, 'products/Brazilian-Sensi-Pack.pdf'),
        ('generator', 'Device Sensi Generator', 'generator', ${Number(process.env.GENERATOR_PRICE_INR ?? 30)}, 0, true, NULL),
        ('android-4gb', 'Android 4GB RAM', 'pdf', 50, 0, false, NULL),
        ('android-6gb', 'Android 6GB RAM', 'pdf', 50, 0, false, NULL),
        ('android-8gb', 'Android 8GB RAM', 'pdf', 50, 0, false, NULL),
        ('iphone', 'iPhone Sensi PDF', 'pdf', 50, 0, false, NULL),
        ('special-sensi', 'Special Device Sensi', 'pdf', 30, 0, false, NULL),
        ('apk-app', 'Android APK', 'apk', 0, 0, false, NULL)
      ON CONFLICT (id) DO NOTHING`
    await sql`UPDATE sensi_orders SET payment_proof_status = 'manual_review', payment_proof_reason = 'Screenshot ready for manual review by the store owner'
      WHERE status = 'pending' AND payment_proof_key IS NOT NULL AND payment_proof_status IS DISTINCT FROM 'manual_review'`
    await sql`CREATE TABLE IF NOT EXISTS sensistore_schema_v1 (completed_at timestamptz NOT NULL DEFAULT now())`
  })()
  try {
    await schemaReady
  } catch (error) {
    schemaReady = undefined
    throw error
  }
}

export async function getStoreHoursConfig(): Promise<StoreHoursConfig> {
  await ensureOrderSchema()
  const [settings] = await database()`
    SELECT opens_at_minute, closes_at_minute, manual_mode FROM store_hours_settings WHERE id = 1
  `
  return {
    opensAtMinute: Number(settings?.opens_at_minute ?? 660),
    closesAtMinute: Number(settings?.closes_at_minute ?? 1200),
    manualMode: (settings?.manual_mode ?? 'scheduled') as StoreHoursConfig['manualMode'],
  }
}

export async function updateStoreHoursConfig(input: StoreHoursConfig) {
  if (!Number.isInteger(input.opensAtMinute) || !Number.isInteger(input.closesAtMinute)
    || input.opensAtMinute < 0 || input.opensAtMinute > 1439
    || input.closesAtMinute < 1 || input.closesAtMinute > 1439
    || input.opensAtMinute >= input.closesAtMinute
    || !['scheduled', 'open', 'closed'].includes(input.manualMode)) {
    throw new Error('Set a valid same-day opening and closing time')
  }
  await ensureOrderSchema()
  const [settings] = await database()`
    UPDATE store_hours_settings
    SET opens_at_minute = ${input.opensAtMinute}, closes_at_minute = ${input.closesAtMinute}, manual_mode = ${input.manualMode}, updated_at = now()
    WHERE id = 1
    RETURNING opens_at_minute, closes_at_minute, manual_mode
  `
  return {
    opensAtMinute: Number(settings.opens_at_minute),
    closesAtMinute: Number(settings.closes_at_minute),
    manualMode: settings.manual_mode as StoreHoursConfig['manualMode'],
  }
}

function hashAccessToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function buildUpiUrl(product: string, orderId: string, amountInr: number) {
  if (amountInr === 0) return ''
  const vpa = process.env.UPI_VPA?.trim()
  if (!vpa || !/^[^\s@]+@[^\s@]+$/.test(vpa)) throw new Error('UPI_VPA is not configured correctly')
  const params = new URLSearchParams({ pa: vpa, pn: 'SensiStore', am: amountInr.toFixed(2), cu: 'INR', tr: orderId, tn: `SensiStore ${product} ${orderId}` })
  return `upi://pay?${params}`
}

export async function createOrder(input: {
  product: ProductId
  customerName: string
  idempotencyKey: string
  deviceProfile?: DeviceProfileInput
}) {
  await ensureOrderSchema()
  const customerName = input.customerName.trim()
  if (customerName.length < 2 || customerName.length > 80 || /[\u0000-\u001f\u007f]/.test(customerName)) {
    throw new Error('Enter the payer name shown in your UPI transaction (2–80 characters)')
  }
  if (!/^[a-f0-9]{64}$/.test(input.idempotencyKey)) throw new Error('Invalid checkout request key')
  const sql = database()
  const idempotencyHash = hashAccessToken(input.idempotencyKey)
  const [existingOrder] = await sql`
    SELECT id, product, product_title, customer_name, amount_inr, status
    FROM sensi_orders WHERE idempotency_key_hash = ${idempotencyHash}
  `
  if (existingOrder) {
    if (existingOrder.product !== input.product || existingOrder.customer_name !== customerName) {
      throw new Error('Checkout request key is already used')
    }
    const amountInr = Number(existingOrder.amount_inr)
    return {
      id: existingOrder.id,
      product: input.product,
      productTitle: existingOrder.product_title,
      customerName,
      amountInr: Number(existingOrder.amount_inr),
      status: existingOrder.status,
      accessToken: input.idempotencyKey,
      upiUrl: buildUpiUrl(input.product, String(existingOrder.id), amountInr),
    }
  }
  const isSpecialOffer = input.product.startsWith('offer-')
  const isDeviceSensi = input.product.startsWith('device-sensi-')
  if (isDeviceSensi) await ensureDeviceSensiSchema()
  const [storeHours, productRows] = await Promise.all([
    getStoreHoursConfig(),
    isSpecialOffer
      ? sql`SELECT id, title, platform_fee_inr AS price_inr, 0 AS minimum_price_inr, is_available, NULL AS pdf_key, product_url AS redirect_url, 'offer' AS kind FROM store_special_offers WHERE id = ${input.product}`
      : isDeviceSensi
        ? sql`SELECT id, title, price_inr, 0 AS minimum_price_inr, is_available, pdf_key, COALESCE(file_content_type, 'application/pdf') AS file_content_type, file_name, NULL AS redirect_url, 'pdf' AS kind FROM device_sensi_products WHERE id = ${input.product}`
        : sql`SELECT id, title, price_inr, minimum_price_inr, is_available, pdf_key, file_content_type, file_name, NULL AS redirect_url, kind FROM sensi_products WHERE id = ${input.product}`,
  ])
  const storeHoursStatus = getStoreHoursStatus(new Date(), storeHours)
  if (!storeHoursStatus.isOpen) throw new Error(storeHoursStatus.message)
  const [product] = productRows
  if (!product || !product.is_available) throw new Error('This product is not available yet')
  if (!isSpecialOffer && product.kind === 'generator' && !input.deviceProfile) throw new Error('A device profile is required for generator orders')
  if (!isSpecialOffer && ['pdf', 'apk'].includes(String(product.kind)) && !product.pdf_key) throw new Error('This product download is not configured yet')

  const id = `SS-${Date.now().toString(36).toUpperCase()}-${randomBytes(5).toString('hex').toUpperCase()}`
  const accessToken = input.idempotencyKey
  const amountInr = Number(product.price_inr)
  if (!Number.isSafeInteger(amountInr) || amountInr < 0 || amountInr > 2147483647) {
    throw new Error('Product price must be a whole number between ₹0 and ₹2,147,483,647')
  }
  const profile = product.kind === 'generator' ? input.deviceProfile : null
  const status: OrderStatus = amountInr === 0 ? 'paid' : 'pending'
  const inserted = await sql`
    INSERT INTO sensi_orders (id, product, product_title, customer_name, pdf_key, file_content_type, file_name, redirect_url, amount_inr, status, paid_at, device_profile, access_token_hash, idempotency_key_hash)
    VALUES (${id}, ${input.product}, ${product.title}, ${customerName}, ${product.pdf_key}, ${product.file_content_type ?? null}, ${product.file_name ?? null}, ${product.redirect_url}, ${amountInr}, ${status}, CASE WHEN ${status} = 'paid' THEN now() ELSE NULL END, ${JSON.stringify(profile)}::jsonb, ${hashAccessToken(accessToken)}, ${idempotencyHash})
    ON CONFLICT (idempotency_key_hash) DO NOTHING
    RETURNING id
  `
  if (!inserted.length) {
    const [duplicate] = await sql`
      SELECT id, product, product_title, customer_name, amount_inr, status
      FROM sensi_orders WHERE idempotency_key_hash = ${idempotencyHash}
    `
    if (!duplicate || duplicate.product !== input.product || duplicate.customer_name !== customerName) {
      throw new Error('Checkout request key is already used')
    }
    const amountInr = Number(duplicate.amount_inr)
    return {
      id: duplicate.id,
      product: input.product,
      productTitle: duplicate.product_title,
      customerName,
      amountInr: Number(duplicate.amount_inr),
      status: duplicate.status,
      accessToken: input.idempotencyKey,
      upiUrl: buildUpiUrl(input.product, String(duplicate.id), amountInr),
    }
  }

  return { id, product: input.product, productTitle: product.title, customerName, amountInr, status, accessToken, upiUrl: buildUpiUrl(input.product, id, amountInr) }
}

let deviceSensiSchemaReady: Promise<void> | undefined

export async function ensureDeviceSensiSchema() {
  deviceSensiSchemaReady ??= (async () => {
    const sql = database()
    await sql`CREATE TABLE IF NOT EXISTS device_sensi_products (
      id text PRIMARY KEY,
      title text NOT NULL,
      description text NOT NULL DEFAULT '',
      device_name text NOT NULL,
      search_terms text NOT NULL DEFAULT '',
      price_inr integer NOT NULL DEFAULT 0,
      is_available boolean NOT NULL DEFAULT false,
      pdf_key text,
      file_content_type text,
      image_key text,
      file_name text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`
    await sql`ALTER TABLE device_sensi_products ADD COLUMN IF NOT EXISTS file_content_type text`
    await sql`UPDATE device_sensi_products SET file_content_type = 'application/pdf' WHERE file_content_type IS NULL AND pdf_key IS NOT NULL`
    await sql`UPDATE device_sensi_products SET image_key = NULL WHERE file_content_type IN ('image/png', 'image/jpeg', 'image/webp') AND image_key = pdf_key`
    await sql`CREATE INDEX IF NOT EXISTS device_sensi_products_live_search_idx ON device_sensi_products (is_available, updated_at DESC)`
  })()
  try { await deviceSensiSchemaReady } catch (error) { deviceSensiSchemaReady = undefined; throw error }
}

export async function getDeviceSensiProducts(admin = false) {
  await ensureDeviceSensiSchema()
  const products = admin
    ? await database()`SELECT id, title, description, device_name, search_terms, price_inr, is_available, updated_at,
        (pdf_key IS NOT NULL) AS has_file, file_content_type, (image_key IS NOT NULL) AS has_image, file_name, image_key
        FROM device_sensi_products ORDER BY updated_at DESC LIMIT 200`
    : await database()`SELECT id, title, description, device_name, search_terms, price_inr, image_key, file_name,
        COALESCE(file_content_type, 'application/pdf') AS file_content_type, updated_at
        FROM device_sensi_products WHERE is_available = true AND pdf_key IS NOT NULL
        ORDER BY updated_at DESC LIMIT 200`
  return products.map((product) => ({
    ...product,
    price_inr: Number(product.price_inr),
    image_url: product.image_key ? `/api/device-sensi/${encodeURIComponent(String(product.id))}/image?v=${encodeURIComponent(String(new Date(product.updated_at).getTime()))}` : '',
  }))
}

export async function getDeviceSensiImageKey(id: string) {
  await ensureDeviceSensiSchema()
  const [product] = await database()`SELECT image_key FROM device_sensi_products WHERE id = ${id} AND is_available = true`
  return product?.image_key ? String(product.image_key) : null
}

export async function saveDeviceSensiProduct(input: {
  id: string; title: string; deviceName: string; description: string; searchTerms: string;
  priceInr: number; isAvailable: boolean; fileKey?: string; fileContentType?: string; imageKey?: string
}) {
  const id = input.id.trim()
  if (!/^device-sensi-[a-f0-9]{16}$/.test(id)) throw new Error('Invalid device Sensi product ID')
  const title = input.title.trim()
  const deviceName = input.deviceName.trim()
  const description = input.description.trim()
  const searchTerms = input.searchTerms.trim()
  if (title.length < 2 || title.length > 100) throw new Error('Title must be 2–100 characters')
  if (deviceName.length < 2 || deviceName.length > 100) throw new Error('Device name must be 2–100 characters')
  if (description.length > 1200 || searchTerms.length > 500) throw new Error('Description or search terms are too long')
  if (!Number.isSafeInteger(input.priceInr) || input.priceInr < 0 || input.priceInr > 2147483647) throw new Error('Price must be a whole number from ₹0 to ₹2,147,483,647')
  await ensureDeviceSensiSchema()
  const sql = database()
  const [current] = await sql`SELECT pdf_key, file_content_type, image_key, file_name FROM device_sensi_products WHERE id = ${id}`
  const pdfKey = input.fileKey ?? current?.pdf_key as string | null
  const fileContentType = input.fileContentType ?? current?.file_content_type ?? (pdfKey ? 'application/pdf' : null)
  const imageKey = input.imageKey ?? current?.image_key as string | null
  const fileName = input.fileKey ? input.fileKey.split('/').pop() : current?.file_name ?? null
  if (input.fileKey && fileContentType === 'application/pdf') await verifyProductFile(id, input.fileKey, 'pdf')
  else if (input.fileKey && fileContentType && ['image/png', 'image/jpeg', 'image/webp'].includes(fileContentType)) {
    await verifySpecialSensiUpload(input.fileKey, 'image', 3 * 1024 * 1024, id)
  } else if (input.fileKey) throw new Error('Upload a valid PDF or PNG, JPEG, or WebP image')
  if (input.imageKey) await verifySpecialSensiUpload(input.imageKey, 'image', 3 * 1024 * 1024, id)
  if (input.isAvailable && !pdfKey) throw new Error('Upload a PDF or image before making this device card live')
  if (input.isAvailable && !imageKey) throw new Error('Upload a thumbnail before making this device card live')
  const [saved] = current
    ? await sql`UPDATE device_sensi_products SET title = ${title}, device_name = ${deviceName}, description = ${description},
        search_terms = ${searchTerms}, price_inr = ${input.priceInr}, is_available = ${input.isAvailable},
        pdf_key = ${pdfKey}, file_content_type = ${fileContentType}, image_key = ${imageKey}, file_name = ${fileName},
        updated_at = now() WHERE id = ${id}
        RETURNING id, title, description, device_name, search_terms, price_inr, is_available, updated_at, (pdf_key IS NOT NULL) AS has_file, file_content_type, (image_key IS NOT NULL) AS has_image, file_name, image_key`
    : await sql`INSERT INTO device_sensi_products (id, title, device_name, description, search_terms, price_inr, is_available, pdf_key, file_content_type, image_key, file_name)
        VALUES (${id}, ${title}, ${deviceName}, ${description}, ${searchTerms}, ${input.priceInr}, ${input.isAvailable}, ${pdfKey}, ${fileContentType}, ${imageKey}, ${pdfKey?.split('/').pop() ?? null})
        RETURNING id, title, description, device_name, search_terms, price_inr, is_available, updated_at, (pdf_key IS NOT NULL) AS has_file, file_content_type, (image_key IS NOT NULL) AS has_image, file_name, image_key`
  return saved ? { ...saved, price_inr: Number(saved.price_inr), image_url: saved.image_key ? `/api/device-sensi/${encodeURIComponent(String(saved.id))}/image?v=${encodeURIComponent(String(new Date(saved.updated_at).getTime()))}` : '' } : null
}

export async function getOrderForCustomer(id: string, token: string) {
  await ensureOrderSchema()
  const sql = database()
  const [order] = await sql`
    SELECT sensi_orders.id, sensi_orders.product, sensi_orders.product_title, sensi_orders.pdf_key,
      sensi_orders.file_content_type, sensi_orders.file_name,
      COALESCE(sensi_orders.redirect_url, store_special_offers.product_url) AS redirect_url,
      sensi_orders.amount_inr, sensi_orders.status, sensi_orders.device_profile, sensi_orders.created_at,
      sensi_orders.paid_at, sensi_orders.generated_profile,
      sensi_orders.payment_proof_status, sensi_orders.payment_proof_reason, sensi_orders.payment_proof_uploaded_at,
      sensi_orders.payment_proof_attempts, (sensi_orders.payment_proof_key IS NOT NULL) AS has_payment_proof
    FROM sensi_orders LEFT JOIN store_special_offers ON store_special_offers.id = sensi_orders.product
    WHERE sensi_orders.id = ${id} AND sensi_orders.access_token_hash = ${hashAccessToken(token)}
  `
  if (order?.status === 'pending' && order.payment_proof_status === 'manual_review'
    && order.payment_proof_uploaded_at
    && new Date(order.payment_proof_uploaded_at).getTime() <= Date.now() - 15 * 60_000) {
    const [expired] = await sql`
      UPDATE sensi_orders
      SET status = 'rejected', reviewed_at = now(), payment_proof_reason = 'Auto-rejected after 15 minutes without admin approval'
      WHERE id = ${id} AND access_token_hash = ${hashAccessToken(token)} AND status = 'pending'
        AND payment_proof_status = 'manual_review' AND payment_proof_uploaded_at <= now() - interval '15 minutes'
      RETURNING status, reviewed_at, payment_proof_reason
    `
    if (expired) return { ...order, ...expired }
  }
  return order ?? null
}

export async function recoverRecentApprovedBrazilianOrder(input: {
  orderId: string
  accessToken: string
  customerName: string
}) {
  if (!/^SS-[A-Z0-9-]{8,48}$/.test(input.orderId) || !/^[a-f0-9]{64}$/.test(input.accessToken)) return null
  await ensureOrderSchema()
  const [order] = await database()`
    SELECT id, product, product_title, customer_name, amount_inr, status, paid_at
    FROM sensi_orders
    WHERE id = ${input.orderId}
      AND access_token_hash = ${hashAccessToken(input.accessToken)}
      AND product = 'brazilian'
      AND status = 'paid'
      AND lower(btrim(customer_name)) = lower(btrim(${input.customerName}))
  `
  const paidAt = order?.paid_at ? new Date(order.paid_at).getTime() : 0
  if (!order || !paidAt || Date.now() - paidAt < 0 || Date.now() - paidAt > 10 * 60 * 1000) return null
  return {
    id: order.id,
    product: order.product,
    productTitle: order.product_title,
    customerName: order.customer_name,
    amountInr: Number(order.amount_inr),
    status: 'paid' as const,
    accessToken: input.accessToken,
    upiUrl: '',
    recovered: true,
  }
}

export async function listOrders() {
  await ensureOrderSchema()
  const sql = database()
  await sql`
    UPDATE sensi_orders
    SET status = 'rejected', reviewed_at = now(), payment_proof_reason = 'Auto-rejected after 15 minutes without admin approval'
    WHERE status = 'pending' AND payment_proof_status = 'manual_review'
      AND payment_proof_uploaded_at <= now() - interval '15 minutes'
  `
  return sql`
    SELECT id, product, product_title, customer_name, amount_inr, status, device_profile, created_at, paid_at, reviewed_at, admin_archived_at,
      payment_proof_status, payment_proof_reason, payment_proof_uploaded_at, payment_proof_attempts, payment_reference,
      (payment_proof_key IS NOT NULL) AS has_payment_proof
    FROM sensi_orders
    ORDER BY created_at DESC
    LIMIT 200
  `
}

export async function getAdminOrderSummary() {
  await ensureOrderSchema()
  const sql = database()
  const [[summary], dailyEarnings] = await Promise.all([sql`
    SELECT
      COUNT(*)::integer AS total_order_count,
      COUNT(*) FILTER (WHERE status = 'paid')::integer AS approved_order_count,
      COUNT(*) FILTER (WHERE status = 'rejected')::integer AS rejected_order_count,
      COALESCE(SUM(amount_inr) FILTER (WHERE status = 'paid'), 0)::bigint AS approved_amount_inr,
      COUNT(*) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date)::integer AS today_order_count,
      COUNT(*) FILTER (WHERE status = 'paid' AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date)::integer AS today_approved_order_count,
      COUNT(*) FILTER (WHERE status = 'rejected' AND (reviewed_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date)::integer AS today_rejected_order_count,
      COALESCE(SUM(amount_inr) FILTER (WHERE status = 'paid' AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date), 0)::bigint AS today_approved_amount_inr
    FROM sensi_orders
  `, sql`
    WITH days AS (
      SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date - day_offset)::date AS earning_date
      FROM generate_series(0, 29) AS day_offset
    ), daily AS (
      SELECT (paid_at AT TIME ZONE 'Asia/Kolkata')::date AS earning_date,
        COUNT(*)::integer AS approved_order_count,
        COALESCE(SUM(amount_inr), 0)::bigint AS approved_amount_inr
      FROM sensi_orders
      WHERE status = 'paid'
        AND paid_at >= (((now() AT TIME ZONE 'Asia/Kolkata')::date - 29)::timestamp AT TIME ZONE 'Asia/Kolkata')
      GROUP BY (paid_at AT TIME ZONE 'Asia/Kolkata')::date
    )
    SELECT TO_CHAR(days.earning_date, 'YYYY-MM-DD') AS earning_date,
      COALESCE(daily.approved_order_count, 0)::integer AS approved_order_count,
      COALESCE(daily.approved_amount_inr, 0)::bigint AS approved_amount_inr
    FROM days LEFT JOIN daily USING (earning_date)
    ORDER BY days.earning_date DESC
  `])
  return {
    ...(summary ?? { approved_order_count: 0, approved_amount_inr: 0 }),
    daily_earnings: dailyEarnings,
  }
}

export async function archiveReviewedOrders(input: {
  status: 'paid' | 'rejected'
  archived: boolean
  orderId?: string
}) {
  await ensureOrderSchema()
  const sql = database()
  const changed = input.archived
    ? input.orderId
      ? await sql`UPDATE sensi_orders SET admin_archived_at = now()
          WHERE id = ${input.orderId} AND status = ${input.status} AND admin_archived_at IS NULL RETURNING id`
      : await sql`UPDATE sensi_orders SET admin_archived_at = now()
          WHERE status = ${input.status} AND admin_archived_at IS NULL RETURNING id`
    : input.orderId
      ? await sql`UPDATE sensi_orders SET admin_archived_at = NULL
          WHERE id = ${input.orderId} AND status = ${input.status} AND admin_archived_at IS NOT NULL RETURNING id`
      : await sql`UPDATE sensi_orders SET admin_archived_at = NULL
          WHERE status = ${input.status} AND admin_archived_at IS NOT NULL RETURNING id`
  return changed.length
}

export async function reviewOrder(id: string, action: 'approve' | 'reject') {
  await ensureOrderSchema()
  const sql = database()
  const status: OrderStatus = action === 'reject' ? 'rejected' : 'paid'
  const [order] = await sql`
    UPDATE sensi_orders
    SET status = ${status},
        paid_at = CASE WHEN ${status} = 'paid' THEN now() ELSE paid_at END,
        reviewed_at = now(),
        payment_proof_reason = CASE WHEN ${action} = 'approve' THEN 'Manually approved by store owner' ELSE 'Manually rejected by store owner' END
    WHERE id = ${id} AND status = 'pending'
      AND ((${action} = 'approve' AND payment_proof_key IS NOT NULL AND payment_proof_status = 'manual_review'
          AND payment_proof_uploaded_at > now() - interval '15 minutes')
        OR ${action} = 'reject')
    RETURNING id, product, amount_inr, status
  `
  return order ?? null
}

export async function getPaymentProofUploadContext(id: string, token: string) {
  await ensureOrderSchema()
  const [order] = await database()`
    SELECT id, amount_inr, status, created_at, payment_proof_attempts, payment_proof_status
    FROM sensi_orders WHERE id = ${id} AND access_token_hash = ${hashAccessToken(token)}
  `
  return order ?? null
}

export async function beginPaymentProofReview(id: string, token: string, key: string, mime: string) {
  await ensureOrderSchema()
  const [order] = await database()`
    UPDATE sensi_orders
    SET payment_proof_key = ${key}, payment_proof_mime = ${mime}, payment_proof_status = 'manual_review',
      payment_proof_reason = 'Screenshot ready for manual review by the store owner', payment_proof_uploaded_at = now(),
      payment_proof_attempts = payment_proof_attempts + 1
    WHERE id = ${id} AND access_token_hash = ${hashAccessToken(token)} AND status = 'pending'
      AND payment_proof_attempts < 3
      AND payment_proof_status IS DISTINCT FROM 'manual_review'
    RETURNING id, amount_inr, created_at, payment_proof_status, payment_proof_reason, payment_proof_uploaded_at
  `
  return order ?? null
}

export async function getAdminPaymentProof(id: string) {
  await ensureOrderSchema()
  const [order] = await database()`
    SELECT payment_proof_key, payment_proof_mime FROM sensi_orders WHERE id = ${id} AND payment_proof_key IS NOT NULL
  `
  return order ? { key: String(order.payment_proof_key), contentType: String(order.payment_proof_mime ?? '') } : null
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
  const products = await database()`SELECT id, title, kind, price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf, file_name, image_key
    FROM sensi_products WHERE id <> 'special-sensi' AND id NOT LIKE 'special-%' ORDER BY CASE id WHEN 'brazilian' THEN 0 WHEN 'generator' THEN 1 ELSE 2 END, title`
  return products.map((product) => ({
    id: product.id, title: product.title, kind: product.kind, price_inr: Number(product.price_inr),
    is_available: product.is_available, has_pdf: product.has_pdf, file_name: product.file_name,
    image_url: product.is_available && product.image_key ? `/api/products/${product.id}/image?v=${encodeURIComponent(String(product.image_key).split('/').pop() ?? '')}` : '',
  }))
}

export async function getAdminProducts() {
  await ensureOrderSchema()
  const products = await database()`SELECT id, title, kind, price_inr, minimum_price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf, file_name, image_key
    FROM sensi_products WHERE id <> 'special-sensi' AND id NOT LIKE 'special-%' ORDER BY CASE id WHEN 'brazilian' THEN 0 WHEN 'generator' THEN 1 ELSE 2 END, title`
  return products.map((product) => ({
    id: product.id, title: product.title, kind: product.kind, price_inr: Number(product.price_inr),
    minimum_price_inr: Number(product.minimum_price_inr), is_available: product.is_available, has_pdf: product.has_pdf,
    has_image: Boolean(product.image_key), file_name: product.file_name,
    image_url: product.image_key ? `/api/products/${product.id}/image?v=${encodeURIComponent(String(product.image_key).split('/').pop() ?? '')}` : '',
  }))
}

export async function createApkProduct() {
  await ensureOrderSchema()
  const id = `apk-${randomBytes(8).toString('hex')}`
  const [product] = await database()`INSERT INTO sensi_products (id, title, kind, price_inr, minimum_price_inr, is_available)
    VALUES (${id}, 'New APK product', 'apk', 0, 0, false)
    RETURNING id, title, kind, price_inr, minimum_price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf,
      (image_key IS NOT NULL) AS has_image, file_name, image_key`
  if (!product) throw new Error('Could not create APK product')
  return { ...product, price_inr: Number(product.price_inr), minimum_price_inr: Number(product.minimum_price_inr), image_url: '' }
}

export async function getStoreProductKind(id: string) {
  await ensureOrderSchema()
  const [product] = await database()`SELECT kind FROM sensi_products WHERE id = ${id}`
  return product?.kind === 'apk' || product?.kind === 'pdf' ? product.kind : null
}

export async function getPublicProductImageKey(productId: string) {
  if (!/^[a-z0-9-]{2,48}$/.test(productId)) return null
  await ensureOrderSchema()
  const [product] = await database()`SELECT image_key FROM sensi_products WHERE id = ${productId} AND image_key IS NOT NULL`
  return product?.image_key ? String(product.image_key) : null
}

export async function getPublicSpecialSensi() {
  await ensureOrderSchema()
  const products = await database()`SELECT id, title, description, price_inr, image_key
    FROM sensi_products WHERE (id = 'special-sensi' OR id LIKE 'special-%')
      AND is_available = true AND pdf_key IS NOT NULL AND image_key IS NOT NULL ORDER BY updated_at DESC`
  return products.map((product) => ({
    id: String(product.id),
    title: String(product.title),
    description: String(product.description ?? ''),
    price_inr: Number(product.price_inr),
    image_url: product.id === 'special-sensi'
      ? `/api/special-sensi/image?v=${encodeURIComponent(String(product.image_key).split('/').pop() ?? '')}`
      : `/api/products/${encodeURIComponent(String(product.id))}/image?v=${encodeURIComponent(String(product.image_key).split('/').pop() ?? '')}`,
  }))
}

export async function getAdminSpecialSensi() {
  await ensureOrderSchema()
  const products = await database()`SELECT id, title, description, price_inr, is_available,
    (pdf_key IS NOT NULL) AS has_pdf, (image_key IS NOT NULL) AS has_image
    FROM sensi_products WHERE id = 'special-sensi' OR id LIKE 'special-%' ORDER BY updated_at DESC`
  return products.map((product) => ({ ...product, price_inr: Number(product.price_inr) }))
}

export async function getSpecialSensiImage() {
  await ensureOrderSchema()
  const [product] = await database()`SELECT image_key FROM sensi_products
    WHERE id = 'special-sensi' AND is_available = true AND image_key IS NOT NULL`
  return product?.image_key ? String(product.image_key) : null
}

export async function saveSpecialSensi(input: {
  id: string
  title: string
  description: string
  priceInr: number
  isAvailable: boolean
  pdfKey?: string
  imageKey?: string
}) {
  const id = input.id.trim()
  if (id !== 'special-sensi' && !/^special-[a-f0-9]{16}$/.test(id)) throw new Error('Invalid Special Sensi product ID')
  const title = input.title.trim()
  const description = input.description.trim()
  if (title.length < 2 || title.length > 100) throw new Error('Title must be 2–100 characters')
  if (description.length < 5 || description.length > 1200) throw new Error('Description must be 5–1200 characters')
  if (!Number.isSafeInteger(input.priceInr) || input.priceInr < 0 || input.priceInr > 2147483647) throw new Error('Price must be a whole number from ₹0 to ₹2,147,483,647')
  await ensureOrderSchema()
  const sql = database()
  const [current] = await sql`SELECT pdf_key, image_key FROM sensi_products WHERE id = ${id}`
  const pdfKey = input.pdfKey ?? current?.pdf_key as string | null
  const imageKey = input.imageKey ?? current?.image_key as string | null
  if (input.pdfKey) await verifyProductFile(id, input.pdfKey, 'pdf')
  if (input.imageKey) await verifySpecialSensiUpload(input.imageKey, 'image', 3 * 1024 * 1024, id)
  if (input.isAvailable && !pdfKey) throw new Error('Upload the Sensi PDF before making this card live')
  if (input.isAvailable && !imageKey) throw new Error('Upload a Sensi screenshot before making this card live')
  const [saved] = current
    ? await sql`UPDATE sensi_products SET title = ${title}, description = ${description},
        price_inr = ${input.priceInr}, is_available = ${input.isAvailable}, pdf_key = ${pdfKey}, image_key = ${imageKey},
        updated_at = now() WHERE id = ${id}
        RETURNING id, title, description, price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf, (image_key IS NOT NULL) AS has_image`
    : await sql`INSERT INTO sensi_products (id, title, description, kind, price_inr, minimum_price_inr, is_available, pdf_key, image_key, file_content_type)
        VALUES (${id}, ${title}, ${description}, 'pdf', ${input.priceInr}, 0, ${input.isAvailable}, ${pdfKey}, ${imageKey}, 'application/pdf')
        RETURNING id, title, description, price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf, (image_key IS NOT NULL) AS has_image`
  return saved ? { ...saved, price_inr: Number(saved.price_inr) } : null
}

function validateOfferProductUrl(productUrl: string) {
  let product: URL
  try {
    product = new URL(productUrl)
  } catch {
    throw new Error('Enter a valid Flipkart product link')
  }
  const host = product.hostname.toLowerCase()
  if (product.protocol !== 'https:' || !(host === 'flipkart.com' || host.endsWith('.flipkart.com') || host === 'fkrt.it')) {
    throw new Error('Product link must be a secure Flipkart or fkrt.it link')
  }
  if (product.username || product.password) {
    throw new Error('Use an https product link without embedded credentials')
  }
  if (productUrl.length > 2048) throw new Error('Product link must be shorter than 2048 characters')
}

export async function getPublicSpecialOffers() {
  await ensureOrderSchema()
  const offers = await database()`
    SELECT id, title, image_url, image_key, platform_fee_inr
    FROM store_special_offers WHERE is_available = true ORDER BY created_at DESC
  `
  return offers.map((offer) => ({
    id: offer.id,
    title: offer.title,
    image_url: offer.image_key ? `/api/offers/${offer.id}/image?v=${encodeURIComponent(String(offer.image_key).split('/').pop() ?? '')}` : offer.image_url,
    platform_fee_inr: Number(offer.platform_fee_inr),
  }))
}

export async function getAdminSpecialOffers() {
  await ensureOrderSchema()
  const offers = await database()`
    SELECT id, title, product_url, image_url, image_key, platform_fee_inr, is_available
    FROM store_special_offers ORDER BY created_at DESC
  `
  return offers.map((offer) => ({
    id: offer.id,
    title: offer.title,
    product_url: offer.product_url,
    image_url: offer.image_key ? `/api/offers/${offer.id}/image?v=${encodeURIComponent(String(offer.image_key).split('/').pop() ?? '')}` : offer.image_url,
    platform_fee_inr: Number(offer.platform_fee_inr),
    is_available: offer.is_available,
  }))
}

export async function getSpecialOfferImage(id: string) {
  if (!/^offer-[a-f0-9]{16}$/.test(id)) return null
  await ensureOrderSchema()
  const [offer] = await database()`
    SELECT image_key, image_content_type FROM store_special_offers
    WHERE id = ${id} AND is_available = true
  `
  return offer?.image_key && offer.image_content_type
    ? { key: String(offer.image_key), contentType: String(offer.image_content_type) }
    : null
}

export async function saveSpecialOffer(input: {
  id?: string
  title: string
  productUrl: string
  imageBytes?: Buffer
  imageContentType?: string
  platformFeeInr: number
  isAvailable: boolean
}) {
  const title = input.title.trim()
  if (title.length < 2 || title.length > 120) throw new Error('Product name must be 2–120 characters')
  validateOfferProductUrl(input.productUrl)
  if (!Number.isSafeInteger(input.platformFeeInr) || input.platformFeeInr < 0 || input.platformFeeInr > 2147483647) {
    throw new Error('Platform fee must be a whole number from ₹0 to ₹2,147,483,647')
  }
  await ensureOrderSchema()
  const sql = database()
  if (input.id && !/^offer-[a-f0-9]{16}$/.test(input.id)) throw new Error('Invalid special offer ID')
  const id = input.id ?? `offer-${randomBytes(8).toString('hex')}`
  const [existing] = input.id
    ? await sql`SELECT image_key, image_content_type, image_url FROM store_special_offers WHERE id = ${id}`
    : []
  if (input.id && !existing) return null
  if (!input.imageBytes && !existing?.image_key && !existing?.image_url) throw new Error('Upload a product screenshot before saving')
  const imageKey = input.imageBytes
    ? await uploadSpecialOfferImage(id, input.imageBytes, input.imageContentType ?? '')
    : existing?.image_key ?? null
  const imageContentType = input.imageBytes
    ? input.imageContentType ?? ''
    : existing?.image_content_type ?? null
  const legacyImageUrl = imageKey ? '' : existing?.image_url ?? ''
  if (input.id) {
    const [updated] = await sql`
      UPDATE store_special_offers SET title = ${title}, product_url = ${input.productUrl},
        image_url = ${legacyImageUrl}, image_key = ${imageKey}, image_content_type = ${imageContentType},
        platform_fee_inr = ${input.platformFeeInr}, is_available = ${input.isAvailable}, updated_at = now()
      WHERE id = ${id}
      RETURNING id, title, product_url, image_url, image_key, platform_fee_inr, is_available
    `
    return updated ? {
      id: updated.id,
      title: updated.title,
      product_url: updated.product_url,
      image_url: updated.image_key ? `/api/offers/${updated.id}/image?v=${encodeURIComponent(String(updated.image_key).split('/').pop() ?? '')}` : updated.image_url,
      platform_fee_inr: Number(updated.platform_fee_inr),
      is_available: updated.is_available,
    } : null
  }
  const [created] = await sql`
    INSERT INTO store_special_offers (id, title, product_url, image_url, image_key, image_content_type, platform_fee_inr, is_available)
    VALUES (${id}, ${title}, ${input.productUrl}, '', ${imageKey}, ${imageContentType}, ${input.platformFeeInr}, ${input.isAvailable})
    RETURNING id, title, product_url, image_url, image_key, platform_fee_inr, is_available
  `
  return {
    id: created.id,
    title: created.title,
    product_url: created.product_url,
    image_url: created.image_key ? `/api/offers/${created.id}/image?v=${encodeURIComponent(String(created.image_key).split('/').pop() ?? '')}` : created.image_url,
    platform_fee_inr: Number(created.platform_fee_inr),
    is_available: created.is_available,
  }
}

export async function removeSpecialOffer(id: string) {
  if (!/^offer-[a-f0-9]{16}$/.test(id)) throw new Error('Invalid special offer ID')
  await ensureOrderSchema()
  const [removed] = await database()`
    UPDATE store_special_offers SET is_available = false, updated_at = now()
    WHERE id = ${id}
    RETURNING id
  `
  return Boolean(removed)
}

export async function updateStoreProduct(input: {
  id: string
  title?: string
  priceInr: number
  isAvailable: boolean
  pdfKey?: string
  fileContentType?: string
  fileName?: string
  imageKey?: string
  imageContentType?: string
}) {
  await ensureOrderSchema()
  const sql = database()
  const [existing] = await sql`SELECT id, title, kind, minimum_price_inr, pdf_key, file_content_type, file_name, image_key, image_content_type FROM sensi_products WHERE id = ${input.id}`
  if (!existing) return null
  if (!Number.isSafeInteger(input.priceInr) || input.priceInr < 0 || input.priceInr > 2147483647) {
    throw new Error('Price must be a whole number from ₹0 to ₹2,147,483,647')
  }
  const title = input.title?.trim() ?? String(existing.title ?? '')
  if (title.length < 2 || title.length > 120) throw new Error('Title must be 2–120 characters')
  const pdfKey = input.pdfKey ?? existing.pdf_key
  if (['pdf', 'apk'].includes(String(existing.kind)) && input.isAvailable && !pdfKey) throw new Error(`Upload a ${existing.kind === 'apk' ? 'valid APK' : 'PDF'} before making this product available`)
  const [product] = await sql`UPDATE sensi_products SET
      title = ${title}, price_inr = ${input.priceInr}, minimum_price_inr = 0, is_available = ${input.isAvailable}, pdf_key = ${pdfKey},
      file_content_type = ${input.fileContentType ?? existing.file_content_type ?? null},
      file_name = ${input.fileName ?? existing.file_name ?? null},
      image_key = ${input.imageKey ?? existing.image_key ?? null},
      image_content_type = ${input.imageContentType ?? existing.image_content_type ?? null}, updated_at = now()
    WHERE id = ${input.id}
    RETURNING id, title, kind, price_inr, minimum_price_inr, is_available, (pdf_key IS NOT NULL) AS has_pdf,
      (image_key IS NOT NULL) AS has_image, file_name, image_key`
  return product ? {
    ...product,
    image_url: product.image_key ? `/api/products/${product.id}/image?v=${encodeURIComponent(String(product.image_key).split('/').pop() ?? '')}` : '',
  } : null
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

