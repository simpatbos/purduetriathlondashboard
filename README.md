# Purdue Triathlon Member Portal

Web application for managing Purdue Triathlon Club administration: member profiles & post-graduation alumni info, officer role-based dashboards, annual dues verification & status tracking, reimbursement requests, Nationals volunteer tracking, and CSV roster exports.

## Features (v1)

- **Member Portal**:
  - Email/password signup with verification and password recovery via Supabase Auth
  - **Dashboard** (`/`): Academic year banner, dues due date, annual dues status, Nationals volunteer progress, recent reimbursements, and upcoming volunteer events
  - **Dues Status** (`/dues`): Tier overview (`General $15`, `Competitive $30`, `Elite $150`), payment proof upload/resubmission (PNG/JPG/WebP/PDF), signed-URL proof preview, and past dues history (alumni automatically marked exempt)
  - **Reimbursements** (`/reimbursements`): Private per-member reimbursement submission with CC statement & receipt uploads, status tracking, and withdrawal while pending treasury approval
  - **Volunteer Board** (`/volunteer`): Browse club volunteer events, one-click RSVP/cancel, and track annual Nationals requirement (≥ 1 confirmed event)
  - **Profile & History** (`/profile`): Edit profile & alumni settings (including hiding alumni email), view verified & self-reported membership history + officer history, and soft-delete/deactivate account
- **Role-Gated Officer Dashboards** (President & VP: `RW` all · Webmaster: `R` all · Treasurer: `RW` Treasury · Volunteer & Fundraising: `RW` Volunteer):
  - **Treasury Dashboard** (`/admin/treasury`): Compact click-to-expand **To Do** & **Archive** queues for Reimbursements and Dues Verification, plus a full-roster **Dues Status** overview (excluding unpaid alumni) and CSV exports on every tab
  - **Volunteer Admin** (`/admin/volunteer`): Create/delete opportunities, confirm attendance or assign walk-ins in-place, and view/export **Nationals Eligibility**
  - **Members & Roles** (`/admin/members`): Compact expandable member list with audit toggle for deactivated accounts, officer role assignment across all 14 roles, academic year & dues due-date management, and CSV export

## Documentation

- [AGENTS.md](AGENTS.md) — Contributor & AI agent guide, conventions, and gotchas
- [docs/architecture.md](docs/architecture.md) — System architecture, database schema, storage, and RBAC matrix
- [docs/api.md](docs/api.md) — Full `/api/v1` REST endpoint reference
- [docs/deployment.md](docs/deployment.md) — Local setup, seeding, and Vercel/Render/Supabase deployment guide
- [docs/original-desc.md](docs/original-desc.md) — Original project outline

## Quick Start

```bash
# 1. Backend
cd backend
cp .env.example .env   # Add SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m scripts.bootstrap --demo   # or scripts.seed_test_data for full sample data
.venv/bin/python wsgi.py

# 2. Frontend
cd frontend
cp .env.example .env   # Add VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_API_BASE_URL
npm install
npm run dev
```

Demo accounts (password: `Password123!`): `president@purdue.edu`, `treasurer@purdue.edu`, `volunteer@purdue.edu`, `webmaster@purdue.edu`, `member@purdue.edu`.

## Tests & Builds

```bash
cd backend && .venv/bin/pytest -v
cd frontend && npm run build
```
