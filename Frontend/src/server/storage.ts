import { lookup as systemLookup } from 'node:dns'
import { Agent } from 'node:https'
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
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

export async function isBrazilianPdfAvailable() {
  return Promise.race([
    storageClient().send(new HeadObjectCommand({ Bucket: BUCKET, Key: BRAZILIAN_PDF_KEY }))
      .then(() => true)
      .catch(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 4_000)),
  ])
}
