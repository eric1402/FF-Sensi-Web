# SensiStore payment backend

The web app hosts the API routes in `Frontend/src/routes`. Neon Postgres stores order and approval state. Customer orders start as `pending`; the store owner checks the order reference and amount in their UPI history, then approves it from `/store-admin`. Customers do not submit UTRs or screenshots.

## Setup

1. `Frontend/.neon` links the app to the selected Neon project/branch. `neon deploy` provisions Postgres, the private `uploads` bucket, and Realtime; `neon env pull` stores branch credentials in the ignored `Frontend/.env.local`.
2. The app uses Neon's pooled `DATABASE_URL` with `@neondatabase/serverless`. Keep `UPI_VPA` set to the **primary non-phone UPI ID**, set a long random `ADMIN_TOKEN`, and add a newly rotated `GEMINI_API_KEY`.
3. Upload the provided PDF once with `pnpm storage:upload-pdf` from `Frontend`. It is stored in the private `uploads` bucket and downloaded only after an approved Brazilian order.
4. Start the app from `Frontend`. The order table is created by the first API request; `schema.sql` is provided if you prefer to create it from Neon's SQL editor.
5. Open `/store-admin` and enter `ADMIN_PASSWORD` to review orders and manage PDF products. The server uses `ADMIN_TOKEN` only to sign 12-hour admin sessions; keep both values private. The dashboard uses Neon Realtime for immediate updates and keeps periodic refresh as a fallback.
6. Run `npm run verify:neon` from `Frontend` to check the pooled database, private PDF read-back, and a Realtime approval update. It creates and removes one temporary test order. Run `npm run verify:ai` to check the configured Gemini key against the latest official Garena patch context.

## Order flow

- The API sets Brazilian and Generator prices to ₹50 and ₹30 by default. Server-side configuration may raise the prices, but values below the product floors are rejected.
- The server creates a UPI intent with the order reference in the payment note. The browser opens the user's installed UPI app. No phone-number UPI alias is used by the app.
- UPI does not send a verified callback to this site. After the owner manually approves an order, the customer page detects approval automatically. Brazilian orders go to the PDF download page; Generator orders receive one saved profile.
- Device generation fetches Garena's latest official patch-note page, passes that context to Gemini, and uses the uploaded PDF's device-tier values as its bounded baseline. Keep the output labeled as a starting recommendation.

## Secrets

Do not commit `.env`, paste API keys into chat, or publish UPI QR images that encode a phone-number alias. The API key shared in the conversation should be revoked and replaced.

For web hosting, add the Neon variables from the ignored `Frontend/.env.local` in the host's secret environment settings: `DATABASE_URL`, `NEON_REALTIME_URL`, `NEON_REALTIME_SECRET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, and `AWS_REGION`. Add `UPI_VPA`, `ADMIN_PASSWORD`, a random `ADMIN_TOKEN` with at least 32 characters, and `GEMINI_API_KEY` there too. Never prefix server secrets with `VITE_`.
