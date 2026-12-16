import { createFileRoute } from '@tanstack/react-router'
import { neon } from '@neondatabase/serverless'
import '../server/neonFetch.ts'
import { isBrazilianPdfAvailable } from '../server/storage'

export const Route = createFileRoute('/api/setup-status')({
  server: {
    handlers: {
      GET: async () => {
        const databaseConfigured = Boolean(process.env.DATABASE_URL)
        const upiConfigured = /^[^\s@]+@[^\s@]+$/.test(process.env.UPI_VPA?.trim() ?? '')
        const adminConfigured = Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_TOKEN && process.env.ADMIN_TOKEN.length >= 32)
        const aiConfigured = Boolean(process.env.GEMINI_API_KEY)
        let databaseReachable = false
        if (databaseConfigured) {
          databaseReachable = await Promise.race([
            neon(process.env.DATABASE_URL!)`SELECT 1 AS ready`.then(() => true).catch(() => false),
            new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 4_000)),
          ])
        }

        const objectStorageConfigured = Boolean(
          process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID
          && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_REGION,
        )
        const pdfAvailable = objectStorageConfigured ? await isBrazilianPdfAvailable() : false
        const realtimeConfigured = Boolean(process.env.NEON_REALTIME_URL && process.env.NEON_REALTIME_SECRET)

        return Response.json(
          { databaseConfigured, databaseReachable, upiConfigured, adminConfigured, aiConfigured, objectStorageConfigured, realtimeConfigured, pdfAvailable },
          { headers: { 'cache-control': 'no-store' } },
        )
      },
    },
  },
})
