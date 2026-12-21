import { lookup as systemLookup } from 'node:dns'
import { Agent } from 'node:https'
import { CompleteMultipartUploadCommand, CreateMultipartUploadCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client, UploadPartCommand } from '@aws-sdk/client-s3'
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
const APK_MAX_SIZE = 500 * 1024 * 1024
const SPECIAL_SENSI_SESSION_PATTERN = /^[a-f0-9-]{36}$/

type UploadAsset = 'pdf' | 'image' | 'apk'
function validateSpecialSensiUpload(input: { asset: UploadAsset; contentType: string; size: number }) {
  const maxSize = input.asset === 'pdf' ? 10 * 1024 * 1024 : input.asset === 'image' ? 3 * 1024 * 1024 : APK_MAX_SIZE
  if (!Number.isInteger(input.size) || input.size < 8 || input.size > maxSize) {
    throw new Error(input.asset === 'pdf' ? 'PDF must be 10 MB or smaller' : input.asset === 'image' ? 'Sensi screenshot must be 3 MB or smaller' : 'APK must be 500 MB or smaller')
  }
  if (input.asset === 'pdf' && input.contentType !== 'application/pdf') throw new Error('Choose a PDF file')
  if (input.asset === 'apk' && !['application/vnd.android.package-archive', 'application/octet-stream', 'application/zip'].includes(input.contentType)) throw new Error('Choose an Android APK file')
  if (input.asset === 'image' && !['image/png', 'image/jpeg', 'image/webp'].includes(input.contentType)) {
    throw new Error('Choose a PNG, JPEG, or WebP image')
  }
}

export async function createSpecialSensiUpload(input: { asset: UploadAsset; contentType: string; size: number }) {
  validateSpecialSensiUpload(input)
  return { sessionId: randomUUID(), chunkSize: SPECIAL_SENSI_CHUNK_SIZE }
}

function getSpecialSensiTempKey(sessionId: string, partNumber: number) {
  if (!SPECIAL_SENSI_SESSION_PATTERN.test(sessionId)) throw new Error('Invalid secure upload session')
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > Math.ceil(APK_MAX_SIZE / SPECIAL_SENSI_CHUNK_SIZE)) throw new Error('Invalid upload chunk')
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
  asset: UploadAsset
  contentType: string
  size: number
  productId?: string
}) {
  validateSpecialSensiUpload(input)
  if (!SPECIAL_SENSI_SESSION_PATTERN.test(input.sessionId)) throw new Error('Invalid secure upload session')
  const productId = input.productId ?? 'special-sensi'
  if ((input.asset === 'pdf' || input.asset === 'image') && !/^(special-sensi|special-[a-f0-9]{16})$/.test(productId)) throw new Error('Invalid Special Sensi product ID')
  const partCount = Math.ceil(input.size / SPECIAL_SENSI_CHUNK_SIZE)
  if (input.asset === 'apk') {
    if (!input.productId || !/^[a-z0-9-]{2,48}$/.test(input.productId)) throw new Error('Choose the APK product to update')
    const key = `products/catalog/${input.productId}/${input.sessionId}.apk`
    const client = storageClient()
    const multipart = await client.send(new CreateMultipartUploadCommand({ Bucket: BUCKET, Key: key, ContentType: 'application/vnd.android.package-archive', CacheControl: 'private, no-store' }))
    if (!multipart.UploadId) throw new Error('Could not prepare APK file storage')
    const uploaded: Array<{ ETag?: string; PartNumber: number }> = []
    try {
      let carry = Buffer.alloc(0)
      let partNumber = 1
      for (let first = 1; first <= partCount; first += 3) {
        const keys = Array.from({ length: Math.min(3, partCount - first + 1) }, (_, index) => getSpecialSensiTempKey(input.sessionId, first + index))
        const pieces = await Promise.all(keys.map(async (Key, index) => {
          const stored = await client.send(new GetObjectCommand({ Bucket: BUCKET, Key }))
          const chunk = Buffer.from(await stored.Body?.transformToByteArray() ?? [])
          const expectedSize = Math.min(SPECIAL_SENSI_CHUNK_SIZE, input.size - (first + index - 1) * SPECIAL_SENSI_CHUNK_SIZE)
          if (chunk.byteLength !== expectedSize) throw new Error('An upload chunk is missing or incomplete; please retry')
          if (first + index === 1 && !['PK\u0003\u0004', 'PK\u0005\u0006'].includes(chunk.subarray(0, 4).toString('binary'))) {
            throw new Error('This file does not look like a valid APK archive')
          }
          return chunk
        }))
        carry = Buffer.concat([carry, ...pieces])
        const lastGroup = first + pieces.length > partCount
        while (carry.length >= 8 * 1024 * 1024 || (lastGroup && carry.length > 0)) {
          const part = carry.subarray(0, lastGroup ? carry.length : 8 * 1024 * 1024)
          const result = await client.send(new UploadPartCommand({ Bucket: BUCKET, Key: key, UploadId: multipart.UploadId, PartNumber: partNumber, Body: part }))
          uploaded.push({ ETag: result.ETag, PartNumber: partNumber++ })
          carry = carry.subarray(part.length)
        }
      }
      await client.send(new CompleteMultipartUploadCommand({ Bucket: BUCKET, Key: key, UploadId: multipart.UploadId, MultipartUpload: { Parts: uploaded } }))
      await Promise.allSettled(Array.from({ length: partCount }, (_, index) => client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: getSpecialSensiTempKey(input.sessionId, index + 1) }))))
      return key
    } catch (error) {
      await client.send(new (await import('@aws-sdk/client-s3')).AbortMultipartUploadCommand({ Bucket: BUCKET, Key: key, UploadId: multipart.UploadId })).catch(() => undefined)
      throw error
    }
  }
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
    ? `products/catalog/${productId}/${input.sessionId}.pdf`
    : productId === 'special-sensi'
      ? `products/special-sensi/${input.sessionId}.${input.contentType === 'image/png' ? 'png' : input.contentType === 'image/webp' ? 'webp' : 'jpg'}`
      : `products/catalog/${productId}/image-${input.sessionId}.${input.contentType === 'image/png' ? 'png' : input.contentType === 'image/webp' ? 'webp' : 'jpg'}`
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

export async function verifySpecialSensiUpload(key: string, asset: 'pdf' | 'image', maxSize: number, productId = 'special-sensi') {
  const legacyImage = productId === 'special-sensi' && /^products\/special-sensi\/[a-f0-9-]+\.(png|jpg|webp)$/.test(key)
  const productImage = new RegExp(`^products/catalog/${productId}/image-[a-f0-9-]+\\.(png|jpg|webp)$`).test(key)
  const keyValid = asset === 'pdf'
    ? /^products\/catalog\/special-sensi\/[a-f0-9-]+\.pdf$/.test(key)
    : legacyImage || productImage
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

export async function getProductPdfStream(key: string, range?: string) {
  if (!key.startsWith('products/') || key.includes('..')) throw new Error('Invalid product PDF key')
  if (range && !/^bytes=\d*-\d*$/.test(range)) throw new Error('Invalid product byte range')
  const result = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key, ...(range ? { Range: range } : {}) }))
  const body = result.Body as (typeof result.Body & { transformToWebStream?: () => ReadableStream<Uint8Array> }) | undefined
  const stream = body?.transformToWebStream?.()
  if (!stream) throw new Error('Product PDF stream is unavailable')
  return { stream, contentLength: result.ContentLength, contentRange: result.ContentRange, statusCode: result.$metadata.httpStatusCode }
}

// Read larger downloads in bounded parallel ranges, preserving their byte order.
export async function getProductDownloadStream(key: string) {
  const chunkSize = 4 * 1024 * 1024
  const first = await getProductPdfStream(key, `bytes=0-${chunkSize - 1}`)
  const total = Number(first.contentRange?.match(/\/(\d+)$/)?.[1])
  if (first.statusCode !== 206 || !Number.isFinite(total) || total <= chunkSize) {
    return { stream: first.stream, contentLength: first.contentLength }
  }

  const reader = first.stream.getReader()
  let nextOffset = chunkSize
  let firstDone = false
  let cancelled = false
  type Chunk = { bytes: Uint8Array; error?: never } | { bytes?: never; error: unknown }
  const pending: Array<Promise<Chunk>> = []
  const fill = () => {
    while (!cancelled && pending.length < 3 && nextOffset < total) {
      const start = nextOffset
      const end = Math.min(total - 1, start + chunkSize - 1)
      nextOffset = end + 1
      pending.push((async (): Promise<Chunk> => {
        try {
          const part = await getProductPdfStream(key, `bytes=${start}-${end}`)
          const bytes = new Uint8Array(await new Response(part.stream).arrayBuffer())
          if (part.statusCode !== 206 || bytes.byteLength !== end - start + 1) throw new Error('Incomplete download segment')
          return { bytes }
        } catch (error) { return { error } }
      })())
    }
  }
  fill()
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!firstDone) {
          const part = await reader.read()
          if (!part.done) { controller.enqueue(part.value); return }
          firstDone = true
        }
        const next = pending.shift()
        if (!next) { controller.close(); return }
        const part = await next
        if (!part.bytes) throw part.error ?? new Error('Download segment unavailable')
        if (cancelled) return
        controller.enqueue(part.bytes)
        fill()
      } catch (error) { cancelled = true; controller.error(error) }
    },
    async cancel() { cancelled = true; await reader.cancel().catch(() => undefined) },
  })
  return { stream, contentLength: total }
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

export async function deleteProductPdf(productId: string, key: string) {
  if (!/^[a-z0-9-]{2,48}$/.test(productId) || !new RegExp(`^products/catalog/${productId}/[a-f0-9-]+\\.pdf$`).test(key)) {
    throw new Error('Invalid product PDF key')
  }
  await storageClient().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }))
}

export async function deleteProductApk(productId: string, key: string) {
  if (!/^[a-z0-9-]{2,48}$/.test(productId) || !new RegExp(`^products/catalog/${productId}/[a-f0-9-]+\\.apk$`).test(key)) {
    throw new Error('Invalid product APK key')
  }
  await storageClient().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }))
}

export async function verifyProductFile(productId: string, key: string, kind: 'pdf' | 'apk') {
  if (!/^[a-z0-9-]{2,48}$/.test(productId)) throw new Error('Invalid product ID')
  const extension = kind === 'apk' ? 'apk' : 'pdf'
  if (!new RegExp(`^products/catalog/${productId}/[a-f0-9-]+\\.${extension}$`).test(key)) throw new Error('Invalid product file key')
  const head = await storageClient().send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }))
  const maxSize = kind === 'apk' ? APK_MAX_SIZE : 15 * 1024 * 1024
  if (!head.ContentLength || head.ContentLength > maxSize) throw new Error('Product file has an invalid size')
  const sample = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: 'bytes=0-11' }))
  const bytes = Buffer.from(await sample.Body?.transformToByteArray() ?? [])
  const validPdf = kind === 'pdf' && head.ContentType === 'application/pdf' && bytes.subarray(0, 5).toString('ascii') === '%PDF-'
  const validApk = kind === 'apk' && head.ContentType === 'application/vnd.android.package-archive'
    && ['PK\u0003\u0004', 'PK\u0005\u0006'].includes(bytes.subarray(0, 4).toString('binary'))
  if (!validPdf && !validApk) throw new Error('Uploaded product file does not match its file type')
  return { contentType: String(head.ContentType), size: Number(head.ContentLength) }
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

export async function uploadProductImage(productId: string, bytes: Buffer, contentType: string) {
  if (!/^[a-z0-9-]{2,48}$/.test(productId)) throw new Error('Invalid product ID')
  if (bytes.byteLength < 12 || bytes.byteLength > 3 * 1024 * 1024) throw new Error('Choose a product image up to 3 MB')
  const validPng = contentType === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const validJpeg = contentType === 'image/jpeg' && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
  const validWebp = contentType === 'image/webp' && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  if (!validPng && !validJpeg && !validWebp) throw new Error('Upload a valid PNG, JPEG, or WebP product image')
  const extension = validPng ? 'png' : validJpeg ? 'jpg' : 'webp'
  const key = `products/catalog/${productId}/image-${randomUUID()}.${extension}`
  await storageClient().send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: bytes, ContentType: contentType, CacheControl: 'private, no-store' }))
  return key
}

export async function getProductImageStream(productId: string, key: string) {
  if (!/^[a-z0-9-]{2,48}$/.test(productId) || !new RegExp(`^products/catalog/${productId}/image-[a-f0-9-]+\\.(png|jpg|webp)$`).test(key)) {
    throw new Error('Invalid product image key')
  }
  const result = await storageClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: key }))
  const body = result.Body as (typeof result.Body & { transformToWebStream?: () => ReadableStream<Uint8Array> }) | undefined
  const stream = body?.transformToWebStream?.()
  if (!stream || !result.ContentType || !['image/png', 'image/jpeg', 'image/webp'].includes(result.ContentType)) throw new Error('Product image is unavailable')
  return { stream, contentType: result.ContentType, contentLength: result.ContentLength }
}

export async function deleteProductImage(productId: string, key: string) {
  if (!/^[a-z0-9-]{2,48}$/.test(productId) || !new RegExp(`^products/catalog/${productId}/image-[a-f0-9-]+\\.(png|jpg|webp)$`).test(key)) {
    throw new Error('Invalid product image key')
  }
  await storageClient().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }))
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

export async function deleteExpiredPaymentProofs(cutoff: Date) {
  const client = storageClient()
  let continuationToken: string | undefined
  let deletedCount = 0
  do {
    const page = await client.send(new ListObjectsV2Command({
      Bucket: BUCKET,
      Prefix: 'payment-proofs/',
      ContinuationToken: continuationToken,
    }))
    const expired = (page.Contents ?? []).filter((entry) => entry.Key && entry.LastModified && entry.LastModified < cutoff)
    await Promise.all(expired.map((entry) => client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: entry.Key! }))))
    deletedCount += expired.length
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (continuationToken)
  return deletedCount
}

export async function isBrazilianPdfAvailable() {
  return Promise.race([
    storageClient().send(new HeadObjectCommand({ Bucket: BUCKET, Key: BRAZILIAN_PDF_KEY }))
      .then(() => true)
      .catch(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 4_000)),
  ])
}
