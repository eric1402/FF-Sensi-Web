import { Agent as HttpsAgent } from 'node:https'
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
const temporaryProductIds = []
const temporaryDeviceSensiIds = []
const temporaryProductFiles = []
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

  const { createApkProduct, getAdminProducts, getAdminSpecialSensi, getPublicSpecialSensi, saveSpecialSensi } = await import('../src/server/orders.ts')
  const { createSpecialSensiUpload, deleteProductImage, deleteProductPdf, finishSpecialSensiUpload, getProductImageStream, uploadSpecialSensiChunk } = await import('../src/server/storage.ts')
  const apkDraft = await createApkProduct()
  temporaryProductIds.push(apkDraft.id)
  const specialId = `special-${randomBytes(8).toString('hex')}`
  await saveSpecialSensi({ id: specialId, title: 'Verification Special Sensi', description: 'Temporary multi-product setup check.', priceInr: 0, isAvailable: false })
  temporaryProductIds.push(specialId)
  const samplePdf = Buffer.from('%PDF-1.4\n% SensiStore verification\n%%EOF\n')
  const sampleSpecialImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgjcAAAAASUVORK5CYII=', 'base64')
  const pdfTicket = await createSpecialSensiUpload({ asset: 'pdf', contentType: 'application/pdf', size: samplePdf.byteLength })
  await uploadSpecialSensiChunk(pdfTicket.sessionId, 1, samplePdf)
  const specialPdfKey = await finishSpecialSensiUpload({ sessionId: pdfTicket.sessionId, asset: 'pdf', contentType: 'application/pdf', size: samplePdf.byteLength, productId: specialId })
  temporaryProductFiles.push({ productId: specialId, key: specialPdfKey, kind: 'pdf' })
  const imageTicket = await createSpecialSensiUpload({ asset: 'image', contentType: 'image/png', size: sampleSpecialImage.byteLength })
  await uploadSpecialSensiChunk(imageTicket.sessionId, 1, sampleSpecialImage)
  const specialImageKey = await finishSpecialSensiUpload({ sessionId: imageTicket.sessionId, asset: 'image', contentType: 'image/png', size: sampleSpecialImage.byteLength, productId: specialId })
  temporaryProductFiles.push({ productId: specialId, key: specialImageKey, kind: 'image' })
  await saveSpecialSensi({ id: specialId, title: 'Verification Special Sensi', description: 'Temporary multi-product setup check.', priceInr: 0, isAvailable: true, pdfKey: specialPdfKey, imageKey: specialImageKey })
  const [adminProducts, publicProducts, adminSpecialSensi, visibleSpecialSensi] = await Promise.all([
    getAdminProducts(), getPublicProducts(), getAdminSpecialSensi(), getPublicSpecialSensi(),
  ])
  if (!adminProducts.some((item) => item.id === apkDraft.id && item.kind === 'apk')
    || !publicProducts.some((item) => item.id === apkDraft.id && item.kind === 'apk')
    || !adminSpecialSensi.some((item) => item.id === specialId)
    || publicProducts.some((item) => item.id === specialId)
    || !visibleSpecialSensi.some((item) => item.id === specialId)) {
    throw new Error('The new APK or Special Sensi product did not remain isolated in its correct admin/store section')
  }
  const publicImage = await getProductImageStream(specialId, specialImageKey)
  const publicImageBytes = Buffer.from(await new Response(publicImage.stream).arrayBuffer())
  if (publicImage.contentType !== 'image/png' || publicImageBytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('A new Special Sensi card image did not round-trip through its public image route')
  }
  console.log('PASS Multi-product catalog: APK creation and a second Special Sensi PDF/image reached the correct admin and customer listings.')

  const { getDeviceSensiProducts, saveDeviceSensiProduct } = await import('../src/server/orders.ts')
  const deviceId = `device-sensi-${randomBytes(8).toString('hex')}`
  const devicePdf = Buffer.from('%PDF-1.4\n% Device Sensi verification\n%%EOF\n')
  const devicePdfTicket = await createSpecialSensiUpload({ asset: 'pdf', contentType: 'application/pdf', size: devicePdf.byteLength })
  await uploadSpecialSensiChunk(devicePdfTicket.sessionId, 1, devicePdf)
  const devicePdfKey = await finishSpecialSensiUpload({ sessionId: devicePdfTicket.sessionId, asset: 'pdf', contentType: 'application/pdf', size: devicePdf.byteLength, productId: deviceId })
  temporaryProductFiles.push({ productId: deviceId, key: devicePdfKey, kind: 'pdf' })
  const deviceImageTicket = await createSpecialSensiUpload({ asset: 'image', contentType: 'image/png', size: sampleSpecialImage.byteLength })
  await uploadSpecialSensiChunk(deviceImageTicket.sessionId, 1, sampleSpecialImage)
  const deviceImageKey = await finishSpecialSensiUpload({ sessionId: deviceImageTicket.sessionId, asset: 'image', contentType: 'image/png', size: sampleSpecialImage.byteLength, productId: deviceId })
  temporaryProductFiles.push({ productId: deviceId, key: deviceImageKey, kind: 'image' })
  const deviceDownloadImageTicket = await createSpecialSensiUpload({ asset: 'image', contentType: 'image/png', size: sampleSpecialImage.byteLength })
  await uploadSpecialSensiChunk(deviceDownloadImageTicket.sessionId, 1, sampleSpecialImage)
  const deviceDownloadImageKey = await finishSpecialSensiUpload({ sessionId: deviceDownloadImageTicket.sessionId, asset: 'image', contentType: 'image/png', size: sampleSpecialImage.byteLength, productId: deviceId })
  temporaryProductFiles.push({ productId: deviceId, key: deviceDownloadImageKey, kind: 'image' })
  const deviceProduct = await saveDeviceSensiProduct({ id: deviceId, title: 'Verification Redmi Note Guide', deviceName: 'Redmi Note 13 Pro',
    description: 'Temporary device search and downloadable image order verification.', searchTerms: 'redmi note xiaomi 6gb', priceInr: 0, isAvailable: true, fileKey: deviceDownloadImageKey, fileContentType: 'image/png', imageKey: deviceImageKey })
  temporaryDeviceSensiIds.push(deviceId)
  const [deviceAdminList, devicePublicList] = await Promise.all([getDeviceSensiProducts(true), getDeviceSensiProducts()])
  if (!deviceProduct?.has_file || deviceProduct.file_content_type !== 'image/png' || !deviceProduct?.has_image || !deviceAdminList.some((item) => item.id === deviceId)
    || !devicePublicList.some((item) => item.id === deviceId && String(item.search_terms).includes('xiaomi'))) {
    throw new Error('Device Sensi card, search metadata, image, PDF, or visibility did not save correctly')
  }
  const deviceImage = await getProductImageStream(deviceId, deviceImageKey)
  const deviceImageBytes = Buffer.from(await new Response(deviceImage.stream).arrayBuffer())
  if (deviceImage.contentType !== 'image/png' || deviceImageBytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('Device Sensi thumbnail did not stream correctly')
  }
  console.log('PASS Device Sensi catalog: separate searchable device image download, thumbnail, price, and live state saved in Neon.')

  const { getProductPdfStream, isBrazilianPdfAvailable } = await import('../src/server/storage.ts')
  const pdfAvailable = await isBrazilianPdfAvailable()
  if (!pdfAvailable) throw new Error('The private Brazilian PDF is not reachable in Object Storage')
  const productStream = await getProductPdfStream('products/Brazilian-Sensi-Pack.pdf', 'bytes=0-7')
  const productSample = Buffer.from(await new Response(productStream.stream).arrayBuffer())
  if (productStream.statusCode !== 206 || productSample[0] !== 0x25 || productSample[1] !== 0x50) {
    throw new Error('The streamed product download did not return the PDF byte range')
  }
  console.log(`PASS Object Storage: streamed download returned ${productStream.contentRange} for the same-origin mobile-safe flow.`)

  const { uploadProductImage } = await import('../src/server/storage.ts')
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
  const { downloadResponse } = await import('../src/server/downloads.ts')
  const pdfDownload = await downloadResponse(order.id, order.accessToken)
  const pdfHeader = Buffer.from((await pdfDownload.body.getReader().read()).value ?? []).subarray(0, 5).toString()
  if (pdfDownload.status !== 200 || !pdfDownload.headers.get('content-disposition')?.includes('attachment') || pdfHeader !== '%PDF-') {
    throw new Error('Approved PDF download did not stream an attachment')
  }
  await sql`UPDATE sensi_orders SET product = ${deviceId}, product_title = 'Verification Redmi Note Guide', pdf_key = ${devicePdfKey},
    file_content_type = 'application/pdf', file_name = 'redmi-note-sensi.pdf', amount_inr = 0 WHERE id = ${order.id}`
  const deviceDownload = await downloadResponse(order.id, order.accessToken)
  const deviceBytes = Buffer.from(await deviceDownload.arrayBuffer())
  if (deviceDownload.status !== 200 || !deviceDownload.headers.get('content-disposition')?.includes('redmi-note-sensi.pdf')
    || !deviceBytes.equals(devicePdf)) throw new Error('Device Sensi order did not deliver its matching PDF')
  await sql`UPDATE sensi_orders SET pdf_key = ${deviceDownloadImageKey}, file_content_type = 'image/png', file_name = 'redmi-note-sensi.png' WHERE id = ${order.id}`
  const deviceImageDownload = await downloadResponse(order.id, order.accessToken)
  const deviceDownloadImageBytes = Buffer.from(await deviceImageDownload.arrayBuffer())
  if (deviceImageDownload.status !== 200 || deviceImageDownload.headers.get('content-type') !== 'image/png'
    || !deviceImageDownload.headers.get('content-disposition')?.includes('redmi-note-sensi.png')
    || !deviceDownloadImageBytes.equals(sampleSpecialImage)) throw new Error('Device Sensi order did not deliver its matching image')
  console.log('PASS Device Sensi order: customer delivery streamed both the PDF and image attachments through the same approved download route.')
  const sampleApk = Buffer.from('504b03040000000000000000', 'hex')
  const apkType = 'application/vnd.android.package-archive'
  const apkTicket = await createSpecialSensiUpload({ asset: 'apk', contentType: apkType, size: sampleApk.length })
  await uploadSpecialSensiChunk(apkTicket.sessionId, 1, sampleApk)
  const apkKey = await finishSpecialSensiUpload({ sessionId: apkTicket.sessionId, asset: 'apk', contentType: apkType, size: sampleApk.length, productId: apkDraft.id })
  temporaryProductFiles.push({ productId: apkDraft.id, key: apkKey, kind: 'apk' })
  await sql`UPDATE sensi_orders SET product = ${apkDraft.id}, pdf_key = ${apkKey}, file_content_type = ${apkType}, file_name = 'verification.apk' WHERE id = ${order.id}`
  const apkDownload = await downloadResponse(order.id, order.accessToken)
  const apkBytes = Buffer.from(await apkDownload.arrayBuffer())
  if (apkDownload.status !== 200 || apkDownload.headers.get('content-type') !== apkType || !apkBytes.equals(sampleApk)) {
    throw new Error('Approved APK download did not stream the expected attachment')
  }
  console.log('PASS Downloads: approved PDF and sample APK streamed through the customer download handler.')
} finally {
  subscription?.unsubscribe()
  client?.close()
  if (order?.id) await sql`DELETE FROM sensi_orders WHERE id = ${order.id}`.catch(() => undefined)
  for (const productId of temporaryProductIds) {
    await sql`DELETE FROM sensi_products WHERE id = ${productId}`.catch(() => undefined)
  }
  for (const productId of temporaryDeviceSensiIds) {
    await sql`DELETE FROM device_sensi_products WHERE id = ${productId}`.catch(() => undefined)
  }
  if (productImageKey) {
    const { deleteProductImage } = await import('../src/server/storage.ts')
    await deleteProductImage('apk-app', productImageKey).catch(() => undefined)
  }
  const { deleteProductImage, deleteProductPdf, deleteProductApk } = await import('../src/server/storage.ts')
  for (const file of temporaryProductFiles) {
    if (file.kind === 'pdf') await deleteProductPdf(file.productId, file.key).catch(() => undefined)
    else if (file.kind === 'apk') await deleteProductApk(file.productId, file.key).catch(() => undefined)
    else await deleteProductImage(file.productId, file.key).catch(() => undefined)
  }
  httpsAgent.destroy()
}
