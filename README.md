# DataLensAI

DataLensAI is an upload-first analytics app built with React, Vite, and FastAPI. Upload a CSV or Excel workbook to see a dataset profile, data-quality checks, calculated metrics, trends, grounded recommendations, and a dataset question interface.

## Run locally

Requirements: Node.js 18+ and Python 3.10+.

```powershell
npm install
pip install -r backend\requirements.txt
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In another terminal, run `npm run dev`. The Vite development build uses `http://localhost:8000` for the API by default. Set `VITE_API_BASE_URL` only when the API is hosted at a separate origin.

## Environment

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Optional API origin. Leave empty when the API is served on the same origin. |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins when the API is hosted separately. |
| `MAX_UPLOAD_BYTES` | Upload limit in bytes; defaults to 50 MiB. |
| `DATASET_TTL_SECONDS` | Lifetime of the temporary in-memory dataset cache; defaults to one hour. |

Copy `.env.example` and `backend/.env.example` if you need local overrides. No account, external AI key, or database is required.

## Deployment and data handling

The Vercel configuration routes `/api/*` to `api/index.py`. For a same-origin Vercel deployment, leave `VITE_API_BASE_URL` empty; for a separately hosted API, set it to that API's HTTPS origin and configure `ALLOWED_ORIGINS`.

Uploaded file contents are processed by the API and held temporarily in memory for Copilot and forecast requests. Serverless instances can restart or route later requests elsewhere, so those follow-up requests may ask you to upload again. There is no persistent dataset history. The five-analysis browser limit is stored in `localStorage` and is a convenience limit, not a secure quota.

## Checks

```powershell
python -m pytest backend\tests -q
npm run test:usage
npm run build
```
