import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Agent } from 'node:https'
import { NodeHttpHandler } from '@smithy/node-http-handler'
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

const endpoint = process.env.AWS_ENDPOINT_URL_S3
const accessKeyId = process.env.AWS_ACCESS_KEY_ID
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY
const region = process.env.AWS_REGION
if (!endpoint || !accessKeyId || !secretAccessKey || !region) {
  throw new Error('Run neon env pull first so Neon Object Storage credentials are available.')
}

const pdf = await readFile(resolve(process.cwd(), '../backend/Brazilian_Sensi_Pack (1).pdf'))
const dnsOverHttpsAgent = new Agent({
  lookup(hostname, options, callback) {
    const query = new URL('https://dns.google/resolve')
    query.searchParams.set('name', hostname)
    query.searchParams.set('type', 'A')
    fetch(query)
      .then((response) => {
        if (!response.ok) throw new Error(`DNS-over-HTTPS returned ${response.status}`)
        return response.json()
      })
      .then((answer) => {
        const addresses = answer.Answer?.filter((entry) => entry.type === 1).map((entry) => entry.data) ?? []
        if (!addresses.length) throw new Error(`No IPv4 address found for ${hostname}`)
        const records = addresses.map((address) => ({ address, family: 4 }))
        if (options && typeof options === 'object' && 'all' in options && options.all) callback(null, records)
        else callback(null, addresses[0], 4)
      })
      .catch((error) => callback(error))
  },
})
const s3 = new S3Client({
  endpoint,
  region,
  forcePathStyle: true,
  credentials: { accessKeyId, secretAccessKey },
  requestHandler: new NodeHttpHandler({ httpsAgent: dnsOverHttpsAgent }),
})
await s3.send(new PutObjectCommand({
  Bucket: 'uploads',
  Key: 'products/Brazilian-Sensi-Pack.pdf',
  Body: pdf,
  ContentType: 'application/pdf',
  CacheControl: 'private, no-store',
}))
const metadata = await s3.send(new HeadObjectCommand({ Bucket: 'uploads', Key: 'products/Brazilian-Sensi-Pack.pdf' }))
const downloaded = await s3.send(new GetObjectCommand({ Bucket: 'uploads', Key: 'products/Brazilian-Sensi-Pack.pdf' }))
const retrieved = await downloaded.Body?.transformToByteArray()
if (!retrieved || retrieved.byteLength !== pdf.byteLength || metadata.ContentType !== 'application/pdf') {
  throw new Error('Neon Object Storage upload verification failed.')
}
console.log(`Verified private PDF upload and download in Neon Object Storage (${retrieved.byteLength} bytes).`)
