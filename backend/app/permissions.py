from __future__ import annotations

from collections.abc import Iterable

# Canonical officer role slugs matching public.officer_roles
FULL_ADMIN_ROLES = frozenset({"president", "vice_president"})
READ_ALL_ROLES = frozenset({"webmaster"})

DOMAINS = ("treasury", "volunteer", "members", "academic_years")


def compute_permissions(role_slugs: Iterable[str]) -> dict[str, dict[str, bool]]:
    """Compute effective read/write permissions per admin domain from active officer roles."""
    roles = set(role_slugs)
    is_full_admin = bool(roles & FULL_ADMIN_ROLES)
    is_read_all = bool(roles & READ_ALL_ROLES)

    treasury_write = is_full_admin or ("treasurer" in roles)
    treasury_read = treasury_write or is_read_all

    volunteer_write = is_full_admin or ("volunteer_fundraising" in roles)
    volunteer_read = volunteer_write or is_read_all

    members_write = is_full_admin
    members_read = members_write or is_read_all

    academic_years_write = is_full_admin
    academic_years_read = True  # All authenticated members can view academic years & due date

    return {
        "treasury": {"read": treasury_read, "write": treasury_write},
        "volunteer": {"read": volunteer_read, "write": volunteer_write},
        "members": {"read": members_read, "write": members_write},
        "academic_years": {"read": academic_years_read, "write": academic_years_write},
        "roster_lookup": {
            "read": members_read or treasury_read or volunteer_read,
            "write": False,
        },
    }


def has_permission(role_slugs: Iterable[str], domain: str, mode: str) -> bool:
    perms = compute_permissions(role_slugs)
    return bool(perms.get(domain, {}).get(mode, False))
