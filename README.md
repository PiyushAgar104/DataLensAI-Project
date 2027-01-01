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
| `SUPABASE_SERVICE_ROLE_KEY` | Backend, runtime | Required for payment/admin/private-storage operations and enabled AI chat metering | Secret | Backend environment only, separately configured for Preview/Production. Required for private payment evidence, admin decisions, subscription activation, invoices, and the AI chat usage reservation RPC. Never expose to the frontend or commit it. |
| `UPI_ID` | Backend, runtime | Required to accept manual UPI requests | Public checkout detail | Configure only in environments accepting payments; shown to customers as payment instructions. |
| `UPI_PAYEE_NAME` | Backend, runtime | Required to accept manual UPI requests | Public checkout detail | Configure with the intended UPI account in each payment-enabled environment. |
| `UPI_QR_IMAGE_URL` | Backend, runtime | No | Public image URL | Optional; public QR image override. When empty, the app uses the repository's existing PhonePe QR asset. |
| `ADMIN_USER_IDS` | Backend, runtime | Required to enable admin review | Sensitive authorization config, not a credential | Comma-separated Supabase Auth UUID allowlist. Empty disables approval/rejection. Configure the intended admins separately for Preview and Production. |
| `INVOICE_SELLER_NAME` | Backend, runtime | Required for invoice PDFs | Business information | Configure in invoice-enabled environments; invoice issuer name. |
| `INVOICE_SELLER_ADDRESS` | Backend, runtime | Required for invoice PDFs | Business information | Configure in invoice-enabled environments; invoice issuer address. |
| `INVOICE_SELLER_EMAIL` | Backend, runtime | No | Business information | Optional issuer contact in invoice-enabled environments. |
| `INVOICE_GSTIN` | Backend, runtime | No | Business information | Optional invoice reference; GST calculation/tax invoices are not implemented. |
| `INVOICE_SAC_CODE` | Backend, runtime | No | Business information | Optional invoice service reference. |
| `AI_CHAT_COMPLETIONS_URL` | Backend, runtime | No | Endpoint configuration | Optional HTTPS OpenAI-compatible chat-completions endpoint. Configure only in backend environments that should call an AI provider; never put it in `VITE_*`. |
| `AI_API_KEY` | Backend, runtime | No | Secret | Optional provider credential, backend environment only. Leave unset to keep generated responses disabled. |
| `AI_MODEL` | Backend, runtime | No | Non-secret | Provider model identifier; required with the endpoint and key to enable provider calls. |
| `AI_CHAT_MONTHLY_CAP_PRO` | Backend, runtime | No | Non-secret | Separate monthly Pro chat-request cap, default `0` (disabled), maximum `1000`. This does not change analysis quotas. |
| `AI_CHAT_MONTHLY_CAP_BUSINESS` | Backend, runtime | No | Non-secret | Separate monthly Business chat-request cap, default `0` (disabled), maximum `1000`. This does not change analysis quotas. |

Copy `.env.example` and `backend/.env.example` to local environment files. The frontend Supabase values are public client configuration. Keep `SUPABASE_SERVICE_ROLE_KEY` exclusively in the backend/deployment secret store. No populated local `.env` file is tracked; the example files contain configuration names and placeholders only.

Dataset Q&A always returns server-calculated answers and evidence from the selected, user-owned upload. Follow-up calculations use a short server-held conversation context tied to that dataset, worksheet, and filter set; client-submitted prior answers/evidence are not treated as authoritative. This context is temporary and expires with the dataset cache; it is not persisted to the account or database. Optional generated explanations use a provider-independent HTTPS OpenAI-compatible chat-completions endpoint configured only on the backend. The LLM receives bounded aggregate statistics, calculated evidence, and selected category labels—not raw row samples; its narrative is separate from the authoritative calculations and is rejected if it includes numeric claims. Avoid sensitive datasets unless the configured provider is approved for them. Provider calls remain disabled unless the endpoint, key, model, positive plan-specific monthly cap, service-role key, and AI usage migration are all configured. A provider call consumes one reserved chat request before it is sent; failures do not refund that request. The monthly AI cap is separate from the Free/Pro/Business analysis quota and is capped at 1,000 per plan. No AI key is committed or included in frontend bundles. Uploaded rows are held in a temporary backend cache, while account history stores sanitized profile snapshots rather than rows.

## Authentication and email delivery

The backend rejects protected API requests unless Supabase returns a confirmed-email timestamp. Keep Supabase email confirmation enabled; the frontend provides a resend action with a local cooldown, while Supabase's own email provider limits remain authoritative. Password-reset emails request a same-origin `/?auth=recovery` callback. The shared Supabase client must emit a `PASSWORD_RECOVERY` event with a valid session before the password-update form is enabled; expired or invalid links show a request-new-link path.

In the Supabase project, configure the Site URL and allowlist exact local and deployed frontend origins used for signup, verification, Google OAuth, and password recovery. Ensure reset templates use Supabase's confirmation URL rather than a hard-coded redirect to another site. Vite public Supabase variables are embedded at build time. In Vercel, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the **Production** environment for production (and separately to **Preview** if previews need authentication), then trigger a new deployment; changing Vercel variables does not rewrite an already-built bundle. Without them, the public landing page remains available, while sign-in and recovery show a configuration diagnostic. Supabase Auth Site URL and Redirect URLs must include the exact deployed app origin so signup, OAuth, and recovery return to the same deployment. In Supabase Auth email settings, enable confirmation, configure the email templates and sender, and use the project's supported custom SMTP configuration for reliable delivery (for example, an organization-approved SMTP provider). Verify sender-domain ownership and publish the provider's SPF/DKIM records; add DMARC according to the organization's email policy. Review Supabase/provider sending limits and abuse protections. Do not put SMTP credentials in Vite variables or this repository. No production Vercel environment, Supabase settings, SMTP settings, templates, allowlists, or provider logs were accessed or changed from this workspace.

## Database deployment

Use the Supabase SQL Editor for the linked project and apply the following files **in this exact order**, running each file once and confirming success before the next:

1. `supabase/migrations/20270101000000_subscription_billing.sql`
2. `supabase/migrations/20270101000001_persistent_reports_and_invoices.sql`
3. `supabase/migrations/20270101000002_manual_upi_payments.sql`
4. `supabase/migrations/20270101000003_ai_chat_usage.sql` (only if enabling generated chat)

The third migration creates the private payment-evidence bucket, user-scoped manual UPI payment records, unique normalized UTR enforcement, atomic admin decision/subscription activation and invoice creation, and removes obsolete gateway RPCs and fields. These migrations have not been applied to a live Supabase project from this workspace. Back up the project and inspect its existing migration state before applying them; do not rerun SQL migrations that have already been applied.

The fourth migration adds private, per-user UTC-month AI chat request counts and a service-role-only atomic reservation RPC. Do not apply it to production as part of this code change. To enable provider calls in an environment, apply the migration to that environment first, then configure the HTTPS endpoint, API key, model, positive plan-specific caps, and Supabase service-role key in the backend/Vercel environment. Keep both caps at `0` until the provider, budget, and desired monthly limits have been reviewed. The authenticated plan gate remains Pro/Business only; a Free account cannot call the chat endpoint.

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
npm run test:auth
npm run build
git diff --check
```

Automated payment tests mock Supabase RPC/storage responses. They verify workflow behavior only; they do not prove an actual bank transfer or live UPI verification. A production operator must apply the migrations, configure all required Supabase and UPI settings, set the administrator allowlist, and verify transactions against the bank account manually.
