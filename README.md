# DataLensAI

DataLensAI is a React/Vite analytics frontend backed by a modular FastAPI service. It accepts CSV, XLSX/XLS, JSON, and tabular PDF uploads, profiles real records, provides dataset-scoped analytics and natural-language analysis, supports AutoML/forecasting services, and includes the UPI payment submission/admin-review workflow.

## Project structure

```text
.
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── schemas.py
│   │   └── services/
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
├── public/
│   └── upi-qr.jpg
├── src/
│   ├── components/
│   ├── dashboard/
│   ├── sections/
│   └── services/api.js
├── package.json
├── vite.config.js
├── .env.example
└── README.md
```

## Requirements

- Node.js 18 or newer
- Python 3.10 or newer
- A configured merchant UPI ID for amount-prefilled UPI QR generation
- Python's built-in SQLite support

## Local setup

### Backend

From the repository root in PowerShell:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
Copy-Item backend\.env.example backend\.env
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Set real deployment values in `backend\.env`. Never commit that file. `ADMIN_TOKEN` and `MERCHANT_UPI_ID` are server-side values and must not be placed in frontend environment variables.

### Frontend

In a second terminal:

```powershell
npm install
$env:VITE_API_BASE_URL = "http://localhost:8000"
npm run dev -- --host 127.0.0.1 --port 5173
```

Open the URL printed by Vite. If the frontend uses another port, include that origin in backend `ALLOWED_ORIGINS`.

### Authentication and database setup

The backend owns authentication. It stores users, sessions, password-reset tokens, payments, and dataset ownership in `backend/data/datalensai.db` using SQLAlchemy and Python's built-in SQLite driver. All required tables are created automatically at startup; `backend/migrations/001_auth.sql` documents the schema. MongoDB is optional and is used only if a deployment explicitly configures it for document history.

The frontend never receives database credentials. Sessions are opaque, hashed server-side, and sent to the browser only as HttpOnly cookies.

For Google OAuth, create an OAuth 2.0 Web application client in Google Cloud Console. Set the deployed frontend URL as the JavaScript origin and the deployed backend callback as the redirect URI. Configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FRONTEND_PUBLIC_URL`, and `BACKEND_PUBLIC_URL` only in the backend environment. Google scopes are `openid email profile`.

## Configuration

`.env.example` contains variable names only. Copy the relevant template to a local environment file and provide values there:

| Variable | Used by | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | Frontend | FastAPI base URL; leave empty for same-origin Vercel functions |
| `APP_NAME` | Backend | API application name |
| `ALLOWED_ORIGINS` | Backend | Comma-separated browser origins |
| `MAX_UPLOAD_BYTES` | Backend | Maximum upload batch size |
| `DATASET_TTL_SECONDS` | Backend | In-memory dataset lifetime |
| `LLM_API_KEY` / `LLM_MODEL` | Backend | Optional provider configuration |
| `ADMIN_TOKEN` | Backend | Admin review authentication |
| `MERCHANT_UPI_ID` | Backend | Merchant UPI ID for dynamic payment intents |
| `DATABASE_PATH` | Backend | SQLite payment database path |
| `PAYMENT_SCREENSHOT_DIR` | Backend | Payment screenshot storage |
| `ADMIN_SESSION_TTL_SECONDS` | Backend | Admin session lifetime |
| `DATABASE_URL` / `DATABASE_PATH` | Backend | Local SQLite database location |
| `MONGODB_URL` / `MONGODB_DATABASE` | Backend | Optional MongoDB connection for document history |
| `SESSION_COOKIE_NAME` / `SESSION_TTL_SECONDS` | Backend | HttpOnly session configuration |
| `PASSWORD_RESET_TTL_SECONDS` | Backend | Reset-token lifetime |
| `FRONTEND_PUBLIC_URL` / `BACKEND_PUBLIC_URL` | Backend | Public URLs used by redirects and OAuth |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Backend | Google OAuth server credentials |
| `GOOGLE_OAUTH_SCOPES` | Backend | OAuth scopes |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL` | Backend | Password-reset email delivery |
| `DATASET_STORAGE_DIR` | Backend | Persistent uploaded dataset files |

The backend creates the SQLite schema automatically at startup, including `payments` and `admin_sessions` tables. Runtime database files and screenshots are intentionally excluded from source control and the handoff archive.

## Payment workflow

The customer selects a configured plan, scans the amount-prefilled UPI intent, and submits a payment reference. The record remains `PENDING` until an authenticated administrator verifies it. A receipt number and final PDF acknowledgement are generated only after the record becomes `PAID`; pending or rejected submissions cannot download a receipt.

## Validation

```powershell
python -m pytest backend\tests -q
npm run build
```

The backend health check is `GET /health`. The frontend build output is generated in `dist/` and is not included in the source handoff archive.

## Deployment notes

- Deploy the frontend as a Vite static site. Set `VITE_API_BASE_URL` to the deployed FastAPI origin when it is hosted separately; leave it empty when the FastAPI function is served from the same Vercel project.
- Deploy the backend with `python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT` or the equivalent platform command.
- Persist the configured SQLite database path and payment screenshot directory.
- Configure CORS with the deployed frontend origin.
- Keep all secrets in the hosting provider's secret/environment manager.

### Render backend

Use the repository root as the service directory. Build with `pip install -r backend\requirements.txt` and start with:

```text
python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT
```

Set `FRONTEND_PUBLIC_URL`, `BACKEND_PUBLIC_URL`, `ALLOWED_ORIGINS`, Google OAuth secrets, SMTP values, and the existing payment/LLM values in Render's environment settings. Attach a persistent disk for `backend/data` and `DATASET_STORAGE_DIR` if SQLite data and uploaded files must survive redeployments.

### Vercel frontend

Set the project root to the repository root, build command to `npm run build`, and output directory to `dist`. For the in-project Vercel FastAPI function, leave `VITE_API_BASE_URL` unset or empty. If using a separate backend, set it to that backend's HTTPS origin and set backend `ALLOWED_ORIGINS` (and `FRONTEND_PUBLIC_URL`) to the exact Vercel frontend origin.

### Google OAuth configuration

These values cannot be finalized until the actual deployment domains exist:

```text
Google OAuth Configuration:

Authorized JavaScript origins:
[PENDING: deployed Vercel frontend URL]

Authorized redirect URIs:
[PENDING: deployed FastAPI callback URL]/api/auth/google/callback

Required OAuth scopes:
openid email profile

Google OAuth Client ID:
GOOGLE_CLIENT_ID

Google OAuth Client Secret:
GOOGLE_CLIENT_SECRET
```

The callback route implemented by the backend is `GET /api/auth/google/callback`. Do not enter localhost URLs in the production OAuth client.
