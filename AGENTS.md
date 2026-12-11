# AGENTS.md — Purdue Triathlon Member Portal

Guidance for AI coding agents and contributors working in this repository.

## Project Overview

The **Purdue Triathlon Member Portal** is a full-stack club administration web app built with:
- **Database, Auth & Private Storage**: Supabase (PostgreSQL, Supabase Auth with email verification & password recovery, private Storage buckets with signed URLs)
- **Backend API**: Python Flask REST API (`/api/v1/*`) in `backend/`
- **Frontend SPA**: React + TypeScript + Vite + Tailwind CSS in `frontend/` (mostly white UI with black `#0A0A0A` and Purdue gold `#CEB888` / `#C28E0E` accents)

See `docs/original-desc.md` for the original requirements outline, `docs/architecture.md` for schema & RBAC design, `docs/api.md` for the full REST API reference, and `docs/deployment.md` for hosting instructions.

---

## Repository Structure

```text
.
├── AGENTS.md
├── README.md
├── docs/
│   ├── original-desc.md     # Original requirements outline (preserved from outline.md)
│   ├── architecture.md      # System architecture, DB schema, storage & RBAC rules
│   ├── api.md               # Standardized /api/v1 REST endpoint reference
│   └── deployment.md        # Supabase + Render + Vercel deployment guide
├── supabase/
│   ├── config.toml          # Local Supabase CLI config
│   ├── migrations/          # Versioned SQL schema & storage bucket migrations
│   └── seed.sql             # Initial academic years (2025-2026, 2026-2027)
├── backend/
│   ├── app/
│   │   ├── __init__.py      # Flask app factory, CORS, centralized error handlers
│   │   ├── config.py        # Env config (supports Publishable/Secret & legacy keys)
│   │   ├── auth.py          # JWKS (ES256/RS256) + HS256 JWT verification & decorators
│   │   ├── permissions.py   # Role-based access control matrix
│   │   ├── supabase_client.py # SupabaseService gateway (DB, Storage, Auth Admin)
│   │   ├── validators.py    # Upload MIME/size, currency, tier, status & date validators
│   │   └── routes/          # Flask blueprints under /api/v1/*
│   ├── scripts/
│   │   ├── bootstrap.py     # Seed initial President or --demo accounts
│   │   └── seed_test_data.py # Idempotent rich test dataset with PNG proofs
│   ├── tests/               # Pytest suite using FakeSupabaseService
│   ├── requirements.txt
│   └── wsgi.py
└── frontend/
    ├── public/purdue-tri-logo.png
    └── src/
        ├── lib/             # supabase.ts, api.ts, csv.ts
        ├── context/         # AuthContext.tsx
        ├── components/      # Layout, ProtectedRoute, StatusBadge, FilePreviewModal
        ├── pages/auth/      # Login, Signup, ForgotPassword, ResetPassword
        ├── pages/member/    # Dashboard, Dues, Reimbursements, Volunteer, Profile
        └── pages/admin/     # TreasuryDashboard, VolunteerDashboard, MembersDashboard
```

---

## Key Domain & Architecture Invariants

Respect these rules whenever making changes:

1. **Auth & Keys**:
   - Use Supabase's **Publishable** (`SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY`) and **Secret** (`SUPABASE_SECRET_KEY`) keys. Legacy `anon`/`service_role` names remain supported as fallbacks.
   - All database and storage operations go through Flask (`backend/app/supabase_client.py`) using the server secret key. RLS is enabled with default-deny on all `public.*` tables.
   - `backend/app/auth.py` verifies JWTs via Supabase JWKS (`/.well-known/jwks.json`) with HS256 fallback.

2. **Role-Based Access Control (RBAC)**:
   - Evaluated against the currently active `academic_year` (`is_current = true`).
   - **President / Vice President**: `RW` everything (Treasury, Volunteer, Members & Roles, Academic Years).
   - **Webmaster**: `R` everything (strictly read-only on all admin dashboards and endpoints; UI shows a Read-Only banner and hides write controls).
   - **Treasurer**: `RW` Treasury (reimbursements, dues verification, dues status roster).
   - **Volunteer & Fundraising**: `RW` Volunteer (opportunities, attendance confirmation, walk-ins, Nationals eligibility).
   - **Other officers & general members**: Standard member self-service only.
   - Travel Coordination & Alumni Contact dashboards are intentionally omitted for v1.

3. **Dues & Alumni Rules**:
   - Dues are tracked per **academic year** (`UNIQUE(user_id, academic_year_id)`), with Pres/VP able to edit `dues_due_date`.
   - Tiers: `general` ($15), `competitive` ($30), `elite` ($150). Amounts are enforced server-side.
   - Approving dues (`status = 'complete'`) automatically upserts `membership_history` with `source = 'dues_approved'`.
   - **Alumni are exempt from dues**: `POST /api/v1/dues` rejects alumni (`400 alumni_dues_exempt`), `GET /api/v1/dues/status` excludes unpaid alumni from unpaid counts/roster, and member/admin UIs display `Exempt`.

4. **Reimbursements & Private Storage**:
   - Members can only see their own reimbursement requests.
   - Requests are locked after submission; owners can withdraw/delete **only** while `status == 'pending_treasury_approval'`.
   - Proofs (PNG, JPG, WebP, PDF; max 10 MB) live in private buckets (`dues-proofs`, `reimbursements`) and are served exclusively via short-lived signed URLs (`300s`).

5. **Volunteer Tracking & Nationals Requirement**:
   - Attendance-based (no hours count). Members must attend **≥ 1 confirmed event per academic year** for Nationals eligibility.
   - Members browse opportunities and RSVP/cancel; Coordinator confirms attendance or assigns walk-ins directly.

6. **Account Deletion (Soft-Delete)**:
   - `DELETE /api/v1/me` (and admin `DELETE /api/v1/members/<id>`) sets `profiles.deleted_at` and bans the user via Supabase Auth Admin API.
   - Deactivated accounts are blocked from API access (`403`) and hidden from active rosters, while preserving financial/dues/volunteer records for auditing (`?include_deleted=true`).

---

## Important Implementation Gotchas

- **`postgrest-py` `.maybe_single()` quirk**: In `postgrest` 2.34+, `.maybe_single().execute()` returns `None` instead of an `APIResponse` when 0 rows match. Always use `.limit(1).execute()` and `res.data[0] if res and res.data else None` in `backend/app/supabase_client.py`.
- **In-place UI state updates**: Avoid calling `setLoading(true)` after mutations (like RSVP, attendance confirmation, or role updates) so lists don't flicker or jump scroll position. Update state in-place or reload silently (`loadData(false)`).
- **Button/Badge layout**: Keep `whitespace-nowrap shrink-0` on `.btn-*` and `StatusBadge`, and use `md:` breakpoints for multi-column compact list tables so buttons and badges never wrap or overlap on narrow viewports.
- **CSV Export**: Use `frontend/src/lib/csv.ts` (`downloadCsv`), which handles RFC-4180 escaping, UTF-8 BOM for Excel, and formula-injection neutralization. Respect `hide_alumni_email` when exporting alumni emails.

---

## Common Commands

```bash
# Backend tests (must pass before finishing backend work)
cd backend && .venv/bin/pytest -v

# Frontend TypeScript check + production build (must pass before finishing frontend work)
cd frontend && npm run build

# Run Flask API locally (port 5001)
cd backend && .venv/bin/python wsgi.py

# Run Vite frontend locally (port 5173)
cd frontend && npm run dev

# Seed demo accounts or full realistic test dataset
cd backend && .venv/bin/python -m scripts.bootstrap --demo
cd backend && .venv/bin/python -m scripts.seed_test_data
```

## Never Commit Secrets

Never commit `backend/.env`, `frontend/.env`, `.venv/`, `node_modules/`, or `*.tsbuildinfo`. Update `backend/.env.example` and `frontend/.env.example` whenever adding new environment variables.
