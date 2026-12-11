# System Architecture & Data Model

## Overview

The Purdue Triathlon Member Portal uses a 3-tier architecture:

```mermaid
flowchart LR
    UI["React + Vite + Tailwind SPA"] -->|Email/Password Auth & Password Recovery| SupaAuth["Supabase Auth"]
    UI -->|Bearer JWT + REST / Multipart| Flask["Flask REST API (/api/v1)"]
    Flask -->|JWKS / JWT Verification| SupaAuth
    Flask -->|Server Secret Key| SupaDB[("Supabase PostgreSQL")]
    Flask -->|Private Uploads & Signed URLs| SupaStorage["Supabase Private Storage"]
```

- **Frontend (`frontend/`)**: Vite + React 19 + TypeScript + Tailwind CSS. Uses `@supabase/supabase-js` with the Supabase **Publishable key** strictly for authentication (signup, login, email verification, password reset). All application data reads/writes go through the Flask API with the user's Supabase Bearer JWT.
- **Backend (`backend/`)**: Flask REST API using the Supabase **Secret key** (`SUPABASE_SECRET_KEY`). Validates every JWT via Supabase JWKS (`/.well-known/jwks.json`, with HS256 fallback), checks account active status, resolves active academic year officer roles, enforces RBAC, validates uploads, and generates 5-minute signed URLs for private documents.
- **Supabase (`supabase/`)**: Hosts PostgreSQL tables, `auth.users`, `handle_new_user()` profile trigger, default-deny RLS policies on `public.*`, and private Storage buckets (`dues-proofs`, `reimbursements`).

---

## Database Schema

Defined in [20261210000001_initial_schema.sql](../supabase/migrations/20261210000001_initial_schema.sql) and seeded by [seed.sql](../supabase/seed.sql).

| Table | Purpose | Key Constraints |
| :--- | :--- | :--- |
| `profiles` | Member profile, t-shirt size, USAT #, alumni flags, soft-delete timestamp | 1:1 with `auth.users(id)` via `handle_new_user()` trigger |
| `academic_years` | Club terms (e.g., `2026-2027`) with editable `dues_due_date` | Partial unique index enforces single `is_current = true` |
| `officer_roles` | Canonical 14 club officer positions | Pre-seeded lookup table |
| `officer_assignments` | Many-to-many member ↔ officer role per academic year | `UNIQUE(user_id, role_id, academic_year_id)` |
| `membership_history` | Verified dues years (`dues_approved`) & self-reported past years (`self_reported`) | `UNIQUE(user_id, academic_year_label)` |
| `dues_submissions` | Annual dues payment proof & Treasurer verification status | `UNIQUE(user_id, academic_year_id)`, server-enforced tier amounts |
| `reimbursement_requests` | Member expense requests with CC statement + receipt paths | Workflow: `pending_treasury_approval` → `pending_boso_approval` → `complete` / `denied` |
| `volunteer_opportunities` | Club volunteer events scoped to an academic year | Name, date, optional location & description |
| `volunteer_records` | Member RSVPs, confirmed attendance, and coordinator walk-ins | `UNIQUE(opportunity_id, user_id)`, statuses: `rsvp`, `attended`, `no_show` |

### Private Storage Buckets
- `dues-proofs` (`public = false`, 10 MB max)
- `reimbursements` (`public = false`, 10 MB max)
- Allowed MIME types: `image/png`, `image/jpeg`, `image/webp`, `application/pdf`

---

## Role-Based Access Matrix

Active permissions are derived from `officer_assignments` for the currently active `academic_year`:

| Role (`slug`) | Member Portal | Treasury Dashboard | Volunteer Admin | Members, Roles & Academic Years |
| :--- | :---: | :---: | :---: | :---: |
| **President** (`president`) | RW | RW | RW | RW |
| **Vice President** (`vice_president`) | RW | RW | RW | RW |
| **Webmaster** (`webmaster`) | RW | R | R | R |
| **Treasurer** (`treasurer`) | RW | RW | — | R (slim active roster) |
| **Volunteer & Fundraising** (`volunteer_fundraising`) | RW | — | RW | R (slim active roster) |
| **All other 9 officers & general members** | RW | — | Member sign-up board | — |

---

## Key Business Rules

- **Alumni Dues Exemption**: Members with `is_alumni = true` are exempt from paying annual dues (`POST /api/v1/dues` returns `400`), excluded from unpaid counts on `GET /api/v1/dues/status`, and shown as `Exempt` in UI & CSV exports.
- **Treasury To-Do / Archive Workflow**:
  - Pending items (`pending_treasury_approval`, `pending_boso_approval`, `pending_approval`) appear in the default **To Do** queue.
  - Resolved items (`complete`, `denied`) move to **Archive**.
  - A dedicated **Dues Status** tab displays full-roster Paid / Pending / Denied / Unpaid stats and CSV export.
- **Nationals Eligibility**: A member meets the annual volunteer requirement once they have ≥ 1 `attended` volunteer record in the active academic year.
- **Soft Deletion**: Deactivating an account bans the Supabase Auth user and sets `profiles.deleted_at`, hiding them from active rosters while retaining financial and club records for auditing.
