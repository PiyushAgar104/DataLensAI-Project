# DataLensAI

DataLensAI is an upload-first analytics app built with React, Vite, FastAPI, and Supabase authentication. It analyzes CSV and Excel workbooks and provides account-based monthly quotas, persistent reports/history/exports, and Pro and Business subscriptions with manual UPI payment review.

## Run locally

Requirements: Node.js 18+, Python 3.10+, and a configured Supabase project.

```powershell
npm install
pip install -r backend\requirements.txt
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In another terminal, run `npm run dev`. The Vite development build uses `http://localhost:8000` for the API by default. Set `VITE_API_BASE_URL` only when the API is hosted at a separate origin.

## Configuration

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Optional API origin. Leave empty when the API is served on the same origin. |
| `VITE_SUPABASE_URL` | Required frontend Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Required frontend Supabase publishable/anon key. |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins when the API is hosted separately. |
| `MAX_UPLOAD_BYTES` | Upload batch limit in bytes; defaults to 50 MiB. |
| `DATASET_TTL_SECONDS` | Lifetime of the temporary in-memory dataset cache; defaults to one hour. |
| `SUPABASE_URL` | Required backend Supabase project URL. |
| `SUPABASE_ANON_KEY` | Required backend publishable/anon key for user-scoped API access. |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend-only key for private evidence storage, admin review, subscription activation, and invoices. Never expose it to Vite or commit it. |
| `UPI_ID` | Personal/business UPI ID displayed during manual checkout. |
| `UPI_PAYEE_NAME` | Payee name shown to the customer alongside the QR. |
| `UPI_QR_IMAGE_URL` | Optional public URL for the configured payment QR; if empty, the app uses the existing `phonepe-qr.webp.jpeg` asset. |
| `ADMIN_USER_IDS` | Comma-separated Supabase Auth user UUIDs allowed to review payments. Empty means nobody can approve or reject. |
| `INVOICE_SELLER_NAME` / `INVOICE_SELLER_ADDRESS` | Required backend issuer details for invoice PDF downloads. |
| `INVOICE_SELLER_EMAIL` / `INVOICE_GSTIN` / `INVOICE_SAC_CODE` | Optional issuer contact/reference details. |

Copy `.env.example` and `backend/.env.example` to local environment files and fill in the values from the connected Supabase project. Frontend Supabase values are public client credentials. Keep the service-role key exclusively in the backend/deployment secret store; never put it in a `VITE_` variable.

## Database deployment

Use the Supabase SQL Editor for the linked project and apply the following files **in this exact order**, running each file once and confirming success before the next:

1. `supabase/migrations/20270101000000_subscription_billing.sql`
2. `supabase/migrations/20270101000001_persistent_reports_and_invoices.sql`
3. `supabase/migrations/20270101000002_manual_upi_payments.sql`

The third migration creates the private payment-evidence bucket, user-scoped manual UPI payment records, unique normalized UTR enforcement, atomic admin decision/subscription activation and invoice creation, and removes obsolete gateway RPCs and fields. These migrations have not been applied to a live Supabase project from this workspace. Back up the project and inspect its existing migration state before applying them; do not rerun SQL migrations that have already been applied.

Monthly analysis limits are enforced by Supabase database functions using UTC calendar months: Free 5, Pro 100, Business 500. The same dataset counts once per user per UTC month; quota resets at the UTC month boundary. Pro includes AI insights, forecasting, dataset history, saved reports, and exports. Business includes those features plus Business analytics.

## Manual PhonePe QR / UPI payments

The existing PhonePe QR asset is displayed for Pro (₹399/month) and Business (₹999/month). The app has no payment-gateway API, automatic charge, or automatic renewal. A customer submits a UTR and may attach a PNG, JPEG, or WebP screenshot. The backend fixes the plan price, stores the request as pending, enforces UTR uniqueness, and keeps screenshot evidence in a private bucket. Submitting evidence never activates a plan.

Add the administrator's Supabase Auth UUID to `ADMIN_USER_IDS`. The administrator must compare the submitted UTR and exact amount against the actual bank/UPI transaction and then approve or reject in the authenticated admin queue. Only a recorded approval activates the plan and issues the invoice. Customers can see their request status in the billing screen; no email notification provider is configured. Renewals remain manual: customers submit a new payment request when they need another month. Configure the UPI ID, payee name, and (optionally) a QR URL before accepting submissions.

Invoice PDF downloads also require `INVOICE_SELLER_NAME` and `INVOICE_SELLER_ADDRESS`. They are payment receipts, not GST tax invoices: buyer billing addresses and tax calculations are not implemented.

## Dataset validation and data handling

Uploads are validated on the backend, including extension/MIME/signature checks where applicable, CSV structure and headers, workbook integrity, empty tables, and parser/resource limits. Responses report `Valid`, `Valid with Warnings`, or `Invalid`. Missing values, duplicate rows, empty columns, and suspected invalid dates/numbers are surfaced as warnings without imputation. Invalid uploads do not produce analytics profiles. Batch uploads are limited to five files and 50 MiB by default; parser limits are 250,000 rows, 500 columns, and 2,000,000 cells per table, with a 200 MiB expanded XLSX limit.

Uploaded file contents stay in temporary API memory for follow-up analysis. Serverless instances can restart or route later requests elsewhere, so row-level operations may ask the customer to upload again. Persistent history stores sanitized profile snapshots, not the uploaded row data.

## Deployment and checks

The Vercel configuration routes `/api/*` to `api/index.py` and installs Python dependencies from the project-root `requirements.txt`; `backend/requirements.txt` is used for local backend setup and tests. For a same-origin Vercel deployment, leave `VITE_API_BASE_URL` empty; for a separately hosted API, set it to that API's HTTPS origin and configure `ALLOWED_ORIGINS`.

Run the backend and frontend checks from the repository root:

```powershell
python -m pytest backend\tests -q
npm run test:usage
npm run build
git diff --check
```

Automated payment tests mock Supabase RPC/storage responses. They verify workflow behavior only; they do not prove an actual bank transfer or live UPI verification. A production operator must apply the migrations, configure all required Supabase and UPI settings, set the administrator allowlist, and verify transactions against the bank account manually.
