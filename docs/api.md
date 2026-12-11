# REST API Reference (`/api/v1`)

All endpoints (except `/api/v1/health`) require an `Authorization: Bearer <supabase_access_token>` header and return JSON error payloads in the form `{ "error": "...", "code": "..." }`.

---

## Health & Current Member (`/api/v1/me`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | API health check |
| `GET` | `/api/v1/me` | Auth | Returns profile, active academic year, current officer roles, computed permissions map, current dues, Nationals volunteer status, officer history, and membership history |
| `PATCH` | `/api/v1/me` | Auth | Update personal info (`first_name`, `last_name`, `tshirt_size`, `usat_number`) and alumni fields (`is_alumni`, `alumni_email`, `hide_alumni_email`, `graduation_year`) |
| `DELETE` | `/api/v1/me` | Auth | Soft-delete profile (`deleted_at`) and disable Supabase Auth login |
| `GET` | `/api/v1/me/membership-history` | Auth | List member's academic year history |
| `POST` | `/api/v1/me/membership-history` | Auth | Add a self-reported past academic year (must be earlier than current year) |
| `DELETE` | `/api/v1/me/membership-history/<id>` | Auth | Delete own `self_reported` history entry |

---

## Academic Years (`/api/v1/academic-years`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/academic-years` | Auth | List all academic years and dues due dates |
| `POST` | `/api/v1/academic-years` | Pres / VP | Create an academic year (`label`, `start_date`, `end_date`, `dues_due_date`, `is_current`) |
| `PATCH` | `/api/v1/academic-years/<id>` | Pres / VP | Update `dues_due_date`, dates, or promote `is_current` |
| `DELETE` | `/api/v1/academic-years/<id>` | Pres / VP | Delete an unused, non-current academic year (`409` if referenced) |

---

## Members & Officer Roles (`/api/v1/members`, `/api/v1/officer-*`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/members` | Roster Lookup (`R`) | Full enriched roster for Pres/VP/Webmaster (supports `?academic_year_id=` and `?include_deleted=true`); slim active roster for Treasurer & Volunteer Coordinator |
| `GET` | `/api/v1/members/<id>` | Members (`R`) | Member profile, officer history, membership history, and dues history |
| `PATCH` | `/api/v1/members/<id>` | Pres / VP | Update member profile or reactivate (`reactivate: true`) |
| `DELETE` | `/api/v1/members/<id>` | Pres / VP | Soft-delete member and disable Auth login |
| `GET` | `/api/v1/officer-roles` | Auth | List all 14 canonical officer roles |
| `GET` | `/api/v1/officer-assignments` | Members (`R`) | List officer role assignments (`?academic_year_id=`, `?user_id=`) |
| `POST` | `/api/v1/officer-assignments` | Pres / VP | Assign an officer role to an active member for an academic year |
| `DELETE` | `/api/v1/officer-assignments/<id>` | Pres / VP | Revoke an officer assignment |

---

## Dues (`/api/v1/dues`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/dues` | Auth | Members see own submissions; Treasury (`R`) sees all (supports `?scope=mine`, `?academic_year_id=`, `?status=`, `?tier=`) |
| `GET` | `/api/v1/dues/status` | Treasury (`R`) | Per-member dues status roster & summary counts (`paid`, `pending`, `denied`, `unpaid`, `total_collected_cents`) for an academic year; excludes unpaid alumni |
| `POST` | `/api/v1/dues` | Auth (non-alumni) | Multipart upload (`tier`, `academic_year_id`, `proof`). Creates new record or resubmits if existing record is `denied`. Rejects alumni (`400 alumni_dues_exempt`) |
| `GET` | `/api/v1/dues/<id>` | Owner or Treasury (`R`) | Single submission with short-lived signed `proof_url` |
| `PATCH` | `/api/v1/dues/<id>` | Treasury (`W`) | Update `status`, `tier`, and `treasurer_notes`. Setting `status = 'complete'` auto-upserts `membership_history` |
| `DELETE` | `/api/v1/dues/<id>` | Owner (while pending) or Pres / VP | Delete submission and clean up storage object |

---

## Reimbursements (`/api/v1/reimbursements`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/reimbursements` | Auth | Members see strictly their own; Treasury (`R`) sees all (`?scope=mine`, `?academic_year_id=`, `?status=`) |
| `POST` | `/api/v1/reimbursements` | Auth | Multipart upload (`amount`, `description`, `academic_year_id`, `cc_statement`, `receipt`) |
| `GET` | `/api/v1/reimbursements/<id>` | Owner or Treasury (`R`) | Single request with short-lived signed `cc_statement_url` and `receipt_url` |
| `PATCH` | `/api/v1/reimbursements/<id>` | Treasury (`W`) | Update `status` and `treasurer_notes` |
| `DELETE` | `/api/v1/reimbursements/<id>` | Owner (only while `pending_treasury_approval`) or Pres / VP | Withdraw/delete request and clean up both storage objects |

---

## Volunteer Tracking (`/api/v1/volunteer`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/volunteer/opportunities` | Auth | List opportunities for an academic year with RSVP/attended counts, user's `my_status`, and full participant `records` for Volunteer (`R`) |
| `POST` | `/api/v1/volunteer/opportunities` | Volunteer (`W`) | Create an opportunity (`name`, `event_date`, `academic_year_id`, optional `location`, `description`) |
| `GET` | `/api/v1/volunteer/opportunities/<id>` | Auth | Opportunity detail |
| `PATCH` | `/api/v1/volunteer/opportunities/<id>` | Volunteer (`W`) | Update opportunity details |
| `DELETE` | `/api/v1/volunteer/opportunities/<id>` | Volunteer (`W`) | Delete opportunity and cascade volunteer records |
| `POST` | `/api/v1/volunteer/opportunities/<id>/rsvp` | Auth | RSVP to an opportunity (`409` if already confirmed attended) |
| `DELETE` | `/api/v1/volunteer/opportunities/<id>/rsvp` | Auth | Cancel RSVP (`409` if already confirmed attended) |
| `POST` | `/api/v1/volunteer/opportunities/<id>/attendance` | Volunteer (`W`) | Confirm RSVP or assign walk-in (`user_id`, `status`: `attended` / `no_show` / `rsvp`) |
| `DELETE` | `/api/v1/volunteer/opportunities/<id>/attendance/<user_id>` | Volunteer (`W`) | Remove a participant record |
| `GET` | `/api/v1/volunteer/eligibility` | Volunteer (`R`) | Active member Nationals eligibility summary (`≥ 1` attended event per academic year) |
