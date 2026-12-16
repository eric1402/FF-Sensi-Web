import { lookup as systemLookup } from 'node:dns'
import { Agent, fetch as undiciFetch } from 'undici'
import { neonConfig } from '@neondatabase/serverless'

type Address = { address: string; family: number }
type DnsCallback = (error: NodeJS.ErrnoException | null, address: string | Address[], family?: number) => void
const flexibleLookup = systemLookup as unknown as (hostname: string, options: object, callback: DnsCallback) => void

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

const dispatcher = new Agent({ connect: { lookup: lookupWithDnsFallback } })
neonConfig.fetchFunction = (
  input: Parameters<typeof undiciFetch>[0],
  init?: Parameters<typeof undiciFetch>[1],
) => undiciFetch(input, { ...init, dispatcher })
