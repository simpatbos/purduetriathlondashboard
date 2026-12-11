# Purdue Triathlon Member Portal

Web application for managing Purdue Triathlon Club administration: member profiles & post-graduation alumni info, officer role-based dashboards, annual dues verification, reimbursement requests, and Nationals volunteer tracking.

## Architecture

- **`supabase/`** — Local Supabase CLI (Docker) config, versioned PostgreSQL schema migrations, private Storage buckets (`dues-proofs`, `reimbursements`), and initial academic year seed data.
- **`backend/`** — Python Flask REST API (`/api/v1/*`) verifying Supabase JWTs (JWKS + HS256 fallback), enforcing officer RBAC, validating uploads (PNG/JPG/WebP/PDF, max 10 MB), and issuing short-lived signed URLs for private financial proofs.
- **`frontend/`** — React + TypeScript + Vite + Tailwind CSS SPA styled in white, black, and Purdue gold.

## Local Development Quick Start

### 1. Start Local Supabase (Docker required)

```bash
supabase start
supabase status
```

Note the `Project URL`, `Publishable key` (`sb_publishable_...`), and `Secret key` (`sb_secret_...`) from `supabase status` or your hosted Supabase **Project Settings → API Keys**.
Local signup verification and password reset emails are captured by **Mailpit** at `http://127.0.0.1:54324`.

### 2. Configure & Run Flask Backend

```bash
cd backend
cp .env.example .env
# Paste keys from `supabase status` into backend/.env

python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Bootstrap President account (or use --demo for all key test roles)
.venv/bin/python -m scripts.bootstrap --demo

# Start Flask API on http://127.0.0.1:5001
.venv/bin/python wsgi.py
```

Demo credentials seeded by `--demo` (all use password `Password123!`):
- `president@purdue.edu` (President — RW everything)
- `treasurer@purdue.edu` (Treasurer — RW Treasury)
- `volunteer@purdue.edu` (Volunteer & Fundraising — RW Volunteer)
- `webmaster@purdue.edu` (Webmaster — Read-only everything)
- `member@purdue.edu` (General Member)

### 3. Configure & Run React Frontend

```bash
cd frontend
cp .env.example .env
# Paste VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY into frontend/.env

npm install
npm run dev
```

Open `http://localhost:5173`.

## Running Tests & Builds

```bash
# Backend pytest suite
cd backend && .venv/bin/pytest -v

# Frontend TypeScript check + production build
cd frontend && npm run build
```

## Migrating to Hosted Supabase

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Update `backend/.env` and `frontend/.env` with your hosted Supabase URL and keys, and configure Auth redirect URLs (`https://<your-domain>/login`, `https://<your-domain>/reset-password`) in the Supabase dashboard.
