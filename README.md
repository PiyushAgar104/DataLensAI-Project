# DataLensAI

DataLensAI is a React/Vite application with a FastAPI analytics API. It supports CSV, Excel, JSON, and PDF uploads, dataset-grounded profiling and insights, Copilot analysis, forecasting, and AutoML. Authentication, PostgreSQL metadata, and private dataset files use Supabase.

## Setup

Requirements: Node.js 18+, Python 3.10+, and a Supabase project.

1. Run `backend/migrations/001_supabase_core.sql` in the Supabase SQL Editor.
2. Copy `.env.example` to `.env` and `backend/.env.example` to `backend/.env`.
3. Configure the values below in the local environment files and hosting dashboards.
4. Install dependencies with `npm install` and `pip install -r backend/requirements.txt`.
5. Start FastAPI with `python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000`; start Vite with `npm run dev`.

The migration creates user profiles, dataset and file metadata, analysis history, RLS policies, and a private `datasets` Storage bucket. It does not create billing, payment, or subscription tables.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | Frontend build environment | HTTPS origin of the FastAPI backend. Leave empty when the API is served by this Vercel project. |
| `VITE_SUPABASE_URL` | Frontend build environment | Supabase project URL. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Frontend build environment | Supabase publishable key; safe for browser use when RLS is enabled. |
| `SUPABASE_URL` | FastAPI environment | Same Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | FastAPI environment | Same publishable key; the API uses the user's bearer token and RLS, not a service-role key. |
| `ALLOWED_ORIGINS` | FastAPI environment | Comma-separated frontend origins, including the production Vercel URL. |
| `MAX_UPLOAD_BYTES` | FastAPI environment | Maximum upload size; defaults to 50 MiB. |
| `DATASET_TTL_SECONDS` | FastAPI environment | In-memory cache duration; persistent files and metadata remain in Supabase. |
| `LLM_API_KEY`, `LLM_MODEL` | FastAPI environment | Optional server-side AI provider configuration. |

Get the project URL and publishable key from Supabase **Project Settings → API**. Never use or expose a Supabase secret/service-role key. A secret key was included in the setup conversation; rotate it in Supabase and do not configure it in this application.

For Vercel, add the three `VITE_*` variables to the frontend project's environment settings and redeploy after changing them. For the backend host, set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `ALLOWED_ORIGINS`. `ALLOWED_ORIGINS` must contain the exact deployed frontend origin, without a trailing slash. The Storage bucket name is fixed as `datasets` and is created by the SQL migration.

## Validation

```powershell
python -m pytest backend\tests -q
npm run build
```

The API health endpoint is `GET /health`. The Vercel deployment uses `api/index.py` for `/api/*`; set `VITE_API_BASE_URL` only when FastAPI is hosted separately.
