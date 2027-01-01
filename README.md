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

Frontend values are compiled into the browser bundle. Configure them in local `.env` for Vite and in Vercel's **Development**, **Preview**, and/or **Production** targets for the deployments that need them. Vercel backend values are runtime function settings; use separate Preview credentials/configuration where possible, especially for Supabase and payments.

| Variable | Scope | Required | Exposure | Vercel target and purpose |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Frontend, build time | Yes | Public | Development/Preview/Production as used. Supabase project URL for browser auth. |
| `VITE_SUPABASE_ANON_KEY` | Frontend, build time | Yes | Public/publishable | Development/Preview/Production as used. Browser Supabase anon/publishable key; never put a service-role key here. |
| `VITE_API_BASE_URL` | Frontend, build time | No | Public | Optional per deployment target. Leave blank for same-origin `/api`; set an HTTPS API origin only when the API is hosted separately. Vite development otherwise defaults to `http://localhost:8000`. |
| `APP_NAME` | Backend, runtime | No | Non-secret | Optional in each Vercel function environment; API name, default `DataLensAI API`. |
| `ALLOWED_ORIGINS` | Backend, runtime | Conditional | Public origins | Set in each backend environment only when browser and API use different origins; comma-separated allowed frontend origins. Same-origin Vercel routing does not require cross-origin access. |
| `MAX_UPLOAD_BYTES` | Backend, runtime | No | Non-secret | Optional per backend environment; maximum upload batch size in bytes, default 50 MiB. |
| `DATASET_TTL_SECONDS` | Backend, runtime | No | Non-secret | Optional per backend environment; temporary in-memory dataset lifetime, default one hour. Serverless memory is not durable across instance restarts. |
| `SUPABASE_URL` | Backend, runtime | Recommended | Public | Set in each Vercel backend environment to the intended Supabase project. The code has a repository default, so an unset value does not select an isolated Preview project automatically. |
| `SUPABASE_ANON_KEY` | Backend, runtime | Recommended | Public/publishable | Set alongside `SUPABASE_URL` in each backend environment. The code has a repository default; this is the user-scoped public key, not an admin secret. |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend, runtime | Required for payment/admin/private-storage operations | Secret | Backend environment only, separately configured for Preview/Production. Required for private payment evidence, admin decisions, subscription activation, and invoice operations. Never expose to the frontend or commit it. |
| `UPI_ID` | Backend, runtime | Required to accept manual UPI requests | Public checkout detail | Configure only in environments accepting payments; shown to customers as payment instructions. |
| `UPI_PAYEE_NAME` | Backend, runtime | Required to accept manual UPI requests | Public checkout detail | Configure with the intended UPI account in each payment-enabled environment. |
| `UPI_QR_IMAGE_URL` | Backend, runtime | No | Public image URL | Optional; public QR image override. When empty, the app uses the repository's existing PhonePe QR asset. |
| `ADMIN_USER_IDS` | Backend, runtime | Required to enable admin review | Sensitive authorization config, not a credential | Comma-separated Supabase Auth UUID allowlist. Empty disables approval/rejection. Configure the intended admins separately for Preview and Production. |
| `INVOICE_SELLER_NAME` | Backend, runtime | Required for invoice PDFs | Business information | Configure in invoice-enabled environments; invoice issuer name. |
| `INVOICE_SELLER_ADDRESS` | Backend, runtime | Required for invoice PDFs | Business information | Configure in invoice-enabled environments; invoice issuer address. |
| `INVOICE_SELLER_EMAIL` | Backend, runtime | No | Business information | Optional issuer contact in invoice-enabled environments. |
| `INVOICE_GSTIN` | Backend, runtime | No | Business information | Optional invoice reference; GST calculation/tax invoices are not implemented. |
| `INVOICE_SAC_CODE` | Backend, runtime | No | Business information | Optional invoice service reference. |
| AI provider/model/key variables | Backend, runtime | Not defined yet | Provider key must be secret | No LLM SDK/provider configuration exists in this repository. Select a provider before adding provider-specific variable names; any key must be backend-only and configured separately for the selected Vercel environments, never as `VITE_*`. |

Copy `.env.example` and `backend/.env.example` to local environment files. The frontend Supabase values are public client configuration. Keep `SUPABASE_SERVICE_ROLE_KEY` exclusively in the backend/deployment secret store. No populated local `.env` file is tracked; the example files contain configuration names and placeholders only.

The current Dataset Q&A endpoint uses deterministic calculations over the selected uploaded dataset; it is not an LLM. The current conversation exists only in the open frontend session, and uploaded rows are held in a temporary backend cache. Account history stores sanitized profile snapshots, not rows. Generated AI is intentionally deferred until a provider and separate monthly Pro/Business response caps are approved; do not add provider calls or represent Dataset Q&A as generative AI before then.

## Database deployment

Use the Supabase SQL Editor for the linked project and apply the following files **in this exact order**, running each file once and confirming success before the next:

1. `supabase/migrations/20270101000000_subscription_billing.sql`
2. `supabase/migrations/20270101000001_persistent_reports_and_invoices.sql`
3. `supabase/migrations/20270101000002_manual_upi_payments.sql`

The third migration creates the private payment-evidence bucket, user-scoped manual UPI payment records, unique normalized UTR enforcement, atomic admin decision/subscription activation and invoice creation, and removes obsolete gateway RPCs and fields. These migrations have not been applied to a live Supabase project from this workspace. Back up the project and inspect its existing migration state before applying them; do not rerun SQL migrations that have already been applied.

Monthly analysis limits are enforced by Supabase database functions using UTC calendar months: Free 5, Pro 100, Business 500. The same dataset counts once per user per UTC month; quota resets at the UTC month boundary. Pro includes calculated dataset insights and deterministic Q&A, forecasting, dataset history, saved reports, and exports. Business includes those features plus Business analytics.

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
