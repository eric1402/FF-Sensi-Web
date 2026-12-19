import { lookup as systemLookup } from 'node:dns'
import { Agent } from 'node:https'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { NodeHttpHandler } from '@smithy/node-http-handler'
import { randomUUID } from 'node:crypto'

const BUCKET = 'uploads'
export const BRAZILIAN_PDF_KEY = 'products/Brazilian-Sensi-Pack.pdf'
type Address = { address: string; family: number }
type DnsCallback = (error: NodeJS.ErrnoException | null, address: string | Address[], family?: number) => void
const flexibleLookup = systemLookup as unknown as (hostname: string, options: object, callback: DnsCallback) => void

let s3: S3Client | undefined

function lookupWithDnsFallback(hostname: string, options: { all?: boolean }, callback: DnsCallback) {
  flexibleLookup(hostname, options, (lookupError, address, family) => {
    if (!lookupError) {
      callback(null, address, family)
      return
    }
    const query = new URL('https://dns.google/resolve')
    query.searchParams.set('name', hostname)
    query.searchParams.set('type', 'A')
    fetch(query, { signal: AbortSignal.timeout(3_000) })
      .then((response) => {
        if (!response.ok) throw new Error(`DNS-over-HTTPS returned ${response.status}`)
        return response.json()
      })
      .then((answer) => {
        const addresses = (answer as { Answer?: Array<{ type: number; data: string }> }).Answer
          ?.filter((entry) => entry.type === 1).map((entry) => entry.data) ?? []
        if (!addresses.length) throw lookupError
        const records = addresses.map((ip) => ({ address: ip, family: 4 }))
        if ('all' in options && options.all) callback(null, records)
        else callback(null, addresses[0], 4)
      })
      .catch((error) => callback(error as NodeJS.ErrnoException, '', 0))
  })
}

function storageClient() {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY
  const region = process.env.AWS_REGION
  if (!endpoint || !accessKeyId || !secretAccessKey || !region) {
    throw new Error('Neon Object Storage is not configured')
  }
  s3 ??= new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    requestHandler: new NodeHttpHandler({
      httpsAgent: new Agent({ lookup: lookupWithDnsFallback as never }),
      connectionTimeout: 8_000,
      requestTimeout: 20_000,
    }),
  })
  return s3
}

const SPECIAL_SENSI_CHUNK_SIZE = 3 * 1024 * 1024
const SPECIAL_SENSI_SESSION_PATTERN = /^[a-f0-9-]{36}$/

function validateSpecialSensiUpload(input: { asset: 'pdf' | 'image'; contentType: string; size: number }) {
  const maxSize = input.asset === 'pdf' ? 10 * 1024 * 1024 : 3 * 1024 * 1024
  if (!Number.isInteger(input.size) || input.size < 8 || input.size > maxSize) {
    throw new Error(input.asset === 'pdf' ? 'PDF must be 10 MB or smaller' : 'Sensi screenshot must be 3 MB or smaller')
  }
  if (input.asset === 'pdf' && input.contentType !== 'application/pdf') throw new Error('Choose a PDF file')
  if (input.asset === 'image' && !['image/png', 'image/jpeg', 'image/webp'].includes(input.contentType)) {
    throw new Error('Choose a PNG, JPEG, or WebP image')
  }
}

export async function createSpecialSensiUpload(input: { asset: 'pdf' | 'image'; contentType: string; size: number }) {
  validateSpecialSensiUpload(input)
  return { sessionId: randomUUID(), chunkSize: SPECIAL_SENSI_CHUNK_SIZE }
}

function getSpecialSensiTempKey(sessionId: string, partNumber: number) {
  if (!SPECIAL_SENSI_SESSION_PATTERN.test(sessionId)) throw new Error('Invalid secure upload session')
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 4) throw new Error('Invalid upload chunk')
  return `products/tmp/special-sensi/${sessionId}/${partNumber}.chunk`
}

export async function uploadSpecialSensiChunk(sessionId: string, partNumber: number, bytes: Uint8Array) {
  const key = getSpecialSensiTempKey(sessionId, partNumber)
  if (bytes.byteLength < 1 || bytes.byteLength > SPECIAL_SENSI_CHUNK_SIZE) throw new Error('Upload chunk has an invalid size')
  await storageClient().send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: Buffer.from(bytes),
    ContentType: 'application/octet-stream',
    CacheControl: 'private, no-store',
  }))
}

export async function finishSpecialSensiUpload(input: {
  sessionId: string
  asset: 'pdf' | 'image'
  contentType: string
  size: number
}) {
  validateSpecialSensiUpload(input)
  if (!SPECIAL_SENSI_SESSION_PATTERN.test(input.sessionId)) throw new Error('Invalid secure upload session')
  const partCount = Math.ceil(input.size / SPECIAL_SENSI_CHUNK_SIZE)
  const chunks = await Promise.all(Array.from({ length: partCount }, async (_, index) => {
    const partNumber = index + 1
    const tempKey = getSpecialSensiTempKey(input.sessionId, partNumber)
    const stored = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: tempKey }))
    const chunk = Buffer.from(await stored.Body?.transformToByteArray() ?? [])
    const expectedSize = Math.min(SPECIAL_SENSI_CHUNK_SIZE, input.size - (partNumber - 1) * SPECIAL_SENSI_CHUNK_SIZE)
    if (chunk.byteLength !== expectedSize) throw new Error('An upload chunk is missing or incomplete; please retry')
    return chunk
  }))
  const bytes = Buffer.concat(chunks, input.size)
  const key = input.asset === 'pdf'
    ? `products/catalog/special-sensi/${input.sessionId}.pdf`
    : `products/special-sensi/${input.sessionId}.${input.contentType === 'image/png' ? 'png' : input.contentType === 'image/webp' ? 'webp' : 'jpg'}`
  await storageClient().send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: bytes,
    ContentType: input.contentType,
    CacheControl: 'private, no-store',
  }))
  await Promise.allSettled(Array.from({ length: partCount }, (_, index) => storageClient().send(
    new DeleteObjectCommand({ Bucket: BUCKET, Key: getSpecialSensiTempKey(input.sessionId, index + 1) }),
  )))
  return key
}

export async function cancelSpecialSensiUpload(sessionId: string) {
  if (!SPECIAL_SENSI_SESSION_PATTERN.test(sessionId)) return
  await Promise.allSettled(Array.from({ length: 4 }, (_, index) => storageClient().send(
    new DeleteObjectCommand({ Bucket: BUCKET, Key: getSpecialSensiTempKey(sessionId, index + 1) }),
  )))
}

export async function verifySpecialSensiUpload(key: string, asset: 'pdf' | 'image', maxSize: number) {
  const keyValid = asset === 'pdf'
    ? /^products\/catalog\/special-sensi\/[a-f0-9-]+\.pdf$/.test(key)
    : /^products\/special-sensi\/[a-f0-9-]+\.(png|jpg|webp)$/.test(key)
  if (!keyValid) throw new Error(`Invalid Sensi ${asset} upload key`)
  const head = await storageClient().send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }))
  if (!head.ContentLength || head.ContentLength > maxSize) throw new Error(`Uploaded Sensi ${asset} file has an invalid size`)
  const sample = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: 'bytes=0-11' }))
  const bytes = Buffer.from(await sample.Body?.transformToByteArray() ?? [])
  const validPdf = asset === 'pdf' && bytes.subarray(0, 5).toString('ascii') === '%PDF-'
  const validPng = asset === 'image' && head.ContentType === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const validJpeg = asset === 'image' && head.ContentType === 'image/jpeg' && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
  const validWebp = asset === 'image' && head.ContentType === 'image/webp' && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  if (!(validPdf || validPng || validJpeg || validWebp)) throw new Error(`Uploaded Sensi ${asset} file does not match its file type`)
}

export async function getBrazilianPdf() {
  return getProductPdf(BRAZILIAN_PDF_KEY)
}

export async function getProductPdf(key: string) {
  if (!key.startsWith('products/') || key.includes('..')) throw new Error('Invalid product PDF key')
  const result = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))
  const bytes = await result.Body?.transformToByteArray()
  if (!bytes?.byteLength) throw new Error('Product PDF is missing from Neon Object Storage')
  return Buffer.from(bytes)
}

export async function getProductPdfStream(key: string) {
  if (!key.startsWith('products/') || key.includes('..')) throw new Error('Invalid product PDF key')
  const result = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))
  const body = result.Body as (typeof result.Body & { transformToWebStream?: () => ReadableStream<Uint8Array> }) | undefined
  const stream = body?.transformToWebStream?.()
  if (!stream) throw new Error('Product PDF stream is unavailable')
  return { stream, contentLength: result.ContentLength }
}

export async function uploadProductPdf(productId: string, bytes: Buffer) {
  if (!/^[a-z0-9-]{2,48}$/.test(productId)) throw new Error('Invalid product ID')
  if (bytes.byteLength < 8 || bytes.byteLength > 15 * 1024 * 1024 || bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Upload a valid PDF file up to 15 MB')
  }
  const key = `products/catalog/${productId}/${randomUUID()}.pdf`
  await storageClient().send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: bytes,
    ContentType: 'application/pdf',
    CacheControl: 'private, no-store',
  }))
  return key
}

export async function uploadSpecialOfferImage(offerId: string, bytes: Buffer, contentType: string) {
  if (!/^offer-[a-f0-9]{16}$/.test(offerId)) throw new Error('Invalid offer ID')
  if (bytes.byteLength < 12 || bytes.byteLength > 8 * 1024 * 1024) throw new Error('Choose an image up to 8 MB')
  const validPng = contentType === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const validJpeg = contentType === 'image/jpeg' && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
  const validWebp = contentType === 'image/webp'
    && bytes.subarray(0, 4).toString('ascii') === 'RIFF'
    && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  if (!validPng && !validJpeg && !validWebp) throw new Error('Upload a valid PNG, JPEG, or WebP image')
  const extension = validPng ? 'png' : validJpeg ? 'jpg' : 'webp'
  const key = `products/offers/${offerId}/${randomUUID()}.${extension}`
  await storageClient().send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: bytes,
    ContentType: contentType,
    CacheControl: 'private, no-store',
  }))
  return key
}

export async function uploadSpecialSensiImage(bytes: Buffer, contentType: string) {
  if (bytes.byteLength < 12 || bytes.byteLength > 2 * 1024 * 1024) throw new Error('Choose a sensi cover image up to 2 MB')
  const validPng = contentType === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const validJpeg = contentType === 'image/jpeg' && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
  const validWebp = contentType === 'image/webp' && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  if (!validPng && !validJpeg && !validWebp) throw new Error('Upload a valid PNG, JPEG, or WebP cover image')
  const extension = validPng ? 'png' : validJpeg ? 'jpg' : 'webp'
  const key = `products/special-sensi/${randomUUID()}.${extension}`
  await storageClient().send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: bytes, ContentType: contentType, CacheControl: 'private, no-store' }))
  return key
}

export async function getSpecialSensiImageStream(key: string) {
  if (!/^products\/special-sensi\/[a-f0-9-]+\.(png|jpg|webp)$/.test(key)) throw new Error('Invalid special sensi image key')
  const result = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))
  const body = result.Body as (typeof result.Body & { transformToWebStream?: () => ReadableStream<Uint8Array> }) | undefined
  const stream = body?.transformToWebStream?.()
  if (!stream || !result.ContentType || !['image/png', 'image/jpeg', 'image/webp'].includes(result.ContentType)) throw new Error('Special sensi image is unavailable')
  return { stream, contentType: result.ContentType, contentLength: result.ContentLength }
}

export async function getSpecialOfferImageStream(key: string) {
  if (!/^products\/offers\/offer-[a-f0-9]{16}\/[a-f0-9-]+\.(png|jpg|webp)$/.test(key)) {
    throw new Error('Invalid offer image key')
  }
  const result = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))
  const body = result.Body as (typeof result.Body & { transformToWebStream?: () => ReadableStream<Uint8Array> }) | undefined
  const stream = body?.transformToWebStream?.()
  if (!stream || !result.ContentType || !['image/png', 'image/jpeg', 'image/webp'].includes(result.ContentType)) {
    throw new Error('Offer image is unavailable')
  }
  return { stream, contentType: result.ContentType, contentLength: result.ContentLength }
}

export async function uploadPaymentProof(orderId: string, bytes: Buffer, contentType: string) {
  if (!/^SS-[A-Z0-9-]{8,48}$/.test(orderId)) throw new Error('Invalid order ID')
  if (bytes.byteLength < 12 || bytes.byteLength > 4 * 1024 * 1024) throw new Error('Choose a screenshot up to 4 MB')
  const validPng = contentType === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const validJpeg = contentType === 'image/jpeg' && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
  const validWebp = contentType === 'image/webp'
    && bytes.subarray(0, 4).toString('ascii') === 'RIFF'
    && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  if (!validPng && !validJpeg && !validWebp) throw new Error('Upload a valid PNG, JPEG, or WebP screenshot')
  const extension = validPng ? 'png' : validJpeg ? 'jpg' : 'webp'
  const key = `payment-proofs/${orderId}/${randomUUID()}.${extension}`
  await storageClient().send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: bytes,
    ContentType: contentType,
    CacheControl: 'private, no-store',
  }))
  return key
}

export async function getPaymentProofStream(key: string) {
  if (!/^payment-proofs\/SS-[A-Z0-9-]{8,48}\/[a-f0-9-]+\.(png|jpg|webp)$/.test(key)) {
    throw new Error('Invalid payment proof key')
  }
  const result = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))
  const body = result.Body as (typeof result.Body & { transformToWebStream?: () => ReadableStream<Uint8Array> }) | undefined
  const stream = body?.transformToWebStream?.()
  if (!stream || !result.ContentType || !['image/png', 'image/jpeg', 'image/webp'].includes(result.ContentType)) {
    throw new Error('Payment proof is unavailable')
  }
  return { stream, contentType: result.ContentType, contentLength: result.ContentLength }
}

export async function isBrazilianPdfAvailable() {
  return Promise.race([
    storageClient().send(new HeadObjectCommand({ Bucket: BUCKET, Key: BRAZILIAN_PDF_KEY }))
      .then(() => true)
      .catch(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 4_000)),
  ])
}
