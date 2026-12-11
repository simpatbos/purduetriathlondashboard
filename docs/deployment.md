# Local Development & Deployment Guide

## Hosted Supabase Setup (Recommended — Zero Docker Disk Usage)

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run in order:
   1. [supabase/migrations/20261210000001_initial_schema.sql](../supabase/migrations/20261210000001_initial_schema.sql)
   2. [supabase/seed.sql](../supabase/seed.sql)
3. In **Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:5173` (or your production domain)
   - **Redirect URLs**: add `<origin>/login` and `<origin>/reset-password`
4. Grab your **Project URL**, **Publishable key** (`sb_publishable_...`), and **Secret key** (`sb_secret_...`) from **Project Settings → API Keys**.

*(Local Supabase via Docker also works out of the box via `supabase start` — see `supabase/config.toml`.)*

---

## Local Development

### Backend (Flask)
```bash
cd backend
cp .env.example .env
# Fill in SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY

python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Seed President + demo roles (or run seed_test_data for a full realistic dataset)
.venv/bin/python -m scripts.bootstrap --demo
# Optional: rich sample data (members, proofs, reimbursements, volunteer events)
.venv/bin/python -m scripts.seed_test_data

# Start API on http://127.0.0.1:5001
.venv/bin/python wsgi.py
```

### Frontend (Vite + React)
```bash
cd frontend
cp .env.example .env
# Fill in VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_API_BASE_URL=http://127.0.0.1:5001

npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Production Hosting (Vercel + Render + Supabase)

### 1. Backend on Render
- Connect the GitHub repository → **New Web Service**.
- **Root Directory**: `backend`
- **Build Command**: `pip install -r requirements.txt`
- **Start Command**: `gunicorn wsgi:app` *(add `gunicorn` to `backend/requirements.txt` before deploying)*
- **Env Vars**: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `FRONTEND_URL=https://<your-vercel-domain>.vercel.app`

### 2. Frontend on Vercel
- Import the GitHub repository → set **Root Directory** to `frontend` (Framework: **Vite**).
- Add a SPA fallback `frontend/vercel.json` (`{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`) so deep routes like `/admin/treasury` and `/reset-password` reload cleanly.
- **Env Vars**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`

### 3. Production Auth URLs
Update **Authentication → URL Configuration** in Supabase with your Vercel URL (`Site URL`, `<url>/login`, `<url>/reset-password`).
