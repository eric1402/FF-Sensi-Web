# SensiStore project handoff

This document gives the next coding agent the current project context. It deliberately contains no secret values.

## Project and hosting

- SensiStore is an independent Free Fire MAX sensitivity storefront.
- Production site: <https://ff-sensi-web.vercel.app>
- Git remote: `https://github.com/eric1402/FF-Sensi-Web.git`; active branch is `master`.
- The Vercel project root directory is `Frontend`, even though the Git repository root is this folder. Run Vercel CLI deploys from the repository root so Vercel can apply that root-directory setting.
- The app's API is hosted with the frontend on Vercel; there is no separate backend service to deploy.

## Stack and folders

- `Frontend/`: React 19, TypeScript, TanStack Start file routes, Vite, Tailwind CSS, Nitro/Vercel runtime.
- `Frontend/src/routes/`: customer pages and server API routes. Route filenames define URLs.
- `Frontend/src/server/orders.ts`: order lifecycle, admin access, product settings, store hours, offers, and earning queries.
- `Frontend/src/server/storage.ts`: private Neon Object Storage access, file upload/download, image and PDF checks.
- `Frontend/src/server/generator.ts`: Free Fire MAX patch-note research and Gemini-backed device sensitivity generation.
- `Frontend/src/neon-functions/expire-pending-approvals.ts`: scheduled rejection for unreviewed screenshot submissions.
- `Frontend/neon.ts`: Neon service declarations, private `uploads` bucket, Realtime, and the minute schedule.
- `backend/schema.sql`: reference schema. Runtime also creates/migrates tables in `orders.ts`.
- `Frontend/public/images/`: locally stored card and hero images.
- `Frontend/src/routeTree.gen.ts` is generated. Change route source files and let the build regenerate it.

## Customer products and flow

The store has three customer-facing digital products plus optional offer cards:

1. **Brazilian Sensi PDF**: configured to start at ₹50; server enforces a ₹50 minimum. An approved order unlocks the private PDF download page.
2. **Device Sensi Generator**: configured to start at ₹30; server enforces a ₹30 minimum. The customer enters a device profile. After payment approval the server generates and saves the six slider values for that order.
3. **Special Device Sensi**: a single admin-configurable PDF card. Admin controls title, description, price, PDF, preview image, and live/hidden state. Its minimum price is ₹30.
4. **Special game offers**: admin-configurable Flipkart product cards with title, product URL, image, and editable SensiStore platform fee. The merchandise is purchased on Flipkart after SensiStore manually approves the fee payment.

UPI payments do not send a verified payment callback to this app. The customer enters the payer name shown in their UPI app, pays with UPI, and uploads a payment screenshot. **There is no customer-facing UTR/transaction-reference field.** Screenshot submission is mandatory and all approvals remain manual in the admin panel; AI does not approve payments. The store owner should compare the screenshot, payer name, and amount with their UPI history before approving.

Orders use a server-validated idempotency key and a disabled/in-flight button to reduce duplicate Buy Now submissions. The order token is retained client-side for its order page. Payment proof accepts image files and is limited to three attempts per order. After a screenshot enters manual review, the Neon scheduled function runs once a minute and rejects it after 15 minutes if the owner has not approved it. The checkout communicates the review wait/countdown. Brazilian and Special Sensi PDFs are delivered from private storage only after approval.

The store can be manually opened or closed, or set to a daily time window in IST. Closed hours prevent new customer orders; they do not prevent admin product editing.

## Admin panel

Open `/store-admin` on the production site. The admin password is `ADMIN_PASSWORD`; the server signs a time-limited bearer session with `ADMIN_TOKEN`.

Admin sections include:

- **Orders**: review proof images, manually approve or reject, search/filter, archive and restore cleared paid/rejected orders. Approve/reject is always an owner action.
- **Products/data**: change the product prices and availability; upload PDFs for configurable/coming-soon catalog items.
- **Special Sensi**: edit the card, price, PDF, preview image, and visibility.
- **Offers**: add/edit Flipkart cards, destination URLs, images, and platform fee.
- **Website**: set same-day opening/closing times in IST and choose scheduled/open-now/closed-now mode.
- **Earnings**: top tabs for “Per day earning” and “Total earning”. Total shows lifetime approved amount and approved-order count. Per-day shows a date selector and those same two figures for the selected IST date. The daily data covers the last 30 days; only approved orders count. Archiving does not delete paid orders or change totals.

The orders dashboard uses Neon Realtime with periodic refresh as a fallback.

## File upload and storage details

- The Neon `uploads` bucket is private.
- Special Sensi PDF limit: **10 MiB**. Preview image limit: **3 MiB**.
- Customer browsers must not upload to Neon storage URLs directly: some phones/networks cannot reach that host. Special Sensi admin uploads now go through authenticated same-origin Vercel API requests in 3 MiB chunks, are staged privately, assembled in Neon, type/size-verified, then temporary chunks are deleted. The PDF/image limits are checked in both the browser and server.
- Relevant routes: `/api/admin/special-sensi/upload`, `/api/admin/special-sensi/upload-part`, `/api/admin/special-sensi/upload-complete`, `/api/admin/special-sensi/upload-abort`.
- Brazilian product downloads are served through authenticated order API routes; do not make the bucket public or expose raw storage credentials.

## Important environment variable names

Put values only in local ignored `Frontend/.env.local` and Vercel production environment settings. Never put values in this document, source code, client-prefixed `VITE_*` variables, commits, or chat.

- Core: `DATABASE_URL`, `UPI_VPA`, `ADMIN_PASSWORD`, `ADMIN_TOKEN` (random, at least 32 characters)
- AI: `GEMINI_API_KEY`; optional `GEMINI_MODEL`
- Neon Realtime: `NEON_REALTIME_URL`, `NEON_REALTIME_SECRET`
- Neon Object Storage: `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`
- Optional initial catalog prices: `BRAZILIAN_PRICE_INR`, `GENERATOR_PRICE_INR` (minimum prices are still enforced server-side)
- Neon function runtime uses `DATABASE_URL`.

The root and frontend `.gitignore` files exclude environment files and local platform/build folders. `.vercelignore` also excludes environment files and dependencies from deploy upload. Check `git status` before staging and never force-add `.env*`, `.neon`, `.vercel`, or credential files.

## Local development and verification

Use Node.js 24.x (`Frontend/package.json` engine requirement). From the frontend folder:

```powershell
cd Frontend
pnpm install
pnpm dev
npm run build
npx tsc --noEmit
```

Optional configured-service scripts:

```powershell
npm run verify:neon
npm run verify:ai
```

`verify:neon` performs live checks and creates/removes temporary verification data; only run when the configured Neon branch is intended for that check. `storage:upload-pdf` uploads the seller-provided Brazilian PDF to the private bucket.

Deploy current source from the repository root:

```powershell
vercel deploy --prod --yes
```

Do not use `vercel deploy --prebuilt` unless a fresh compatible Vercel build artifact was created first. Earlier local prebuilt output can be stale. A successful Vercel response should show `READY` and alias `https://ff-sensi-web.vercel.app`.

## Notes for future changes

- Keep payment approval manual. Do not add automatic/AI approval without the owner's explicit request.
- Do not restore a UTR field unless requested; the current checkout is screenshot-only. Legacy reference columns remain for historical orders.
- Keep order/approval flows idempotent and verify server-side amounts, product status, proof file type/size, and order access token.
- Respect the store's minimum prices on both UI and server.
- Preserve product/PDF files in the private bucket when updating code. Do not reinitialize or reset the production Neon project.
- Store closed mode only blocks customer order creation. Admin data controls should still save.
- Update this document if deployment architecture or payment flow changes.
