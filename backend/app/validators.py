from __future__ import annotations

import os
import re
import uuid
from decimal import Decimal, InvalidOperation
from werkzeug.datastructures import FileStorage

from app.errors import APIError

TSHIRT_SIZES = frozenset({"XS", "S", "M", "L", "XL", "XXL"})

DUES_TIER_AMOUNTS_CENTS: dict[str, int] = {
    "general": 1500,
    "competitive": 3000,
    "elite": 15000,
}

DUES_STATUSES = frozenset({"pending_approval", "complete", "denied"})

REIMBURSEMENT_STATUSES = frozenset(
    {
        "pending_treasury_approval",
        "pending_boso_approval",
        "denied",
        "complete",
    }
)

VOLUNTEER_STATUSES = frozenset({"rsvp", "attended", "no_show"})

ALLOWED_UPLOAD_MIMES: dict[str, str] = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}

ALLOWED_UPLOAD_EXTS: dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
}

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB

ACADEMIC_YEAR_LABEL_RE = re.compile(r"^\d{4}-\d{4}$")
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def validate_tshirt_size(value: str) -> str:
    size = str(value).strip().upper()
    if size not in TSHIRT_SIZES:
        raise APIError(
            f"Invalid t-shirt size. Allowed: {', '.join(sorted(TSHIRT_SIZES))}",
            400,
            "invalid_tshirt_size",
        )
    return size


def validate_dues_tier(value: str) -> tuple[str, int]:
    tier = str(value).strip().lower()
    if tier not in DUES_TIER_AMOUNTS_CENTS:
        raise APIError(
            "Invalid dues tier. Allowed: general, competitive, elite",
            400,
            "invalid_dues_tier",
        )
    return tier, DUES_TIER_AMOUNTS_CENTS[tier]


def validate_dues_status(value: str) -> str:
    status = str(value).strip().lower()
    if status not in DUES_STATUSES:
        raise APIError(
            f"Invalid dues status. Allowed: {', '.join(sorted(DUES_STATUSES))}",
            400,
            "invalid_dues_status",
        )
    return status


def validate_reimbursement_status(value: str) -> str:
    status = str(value).strip().lower()
    if status not in REIMBURSEMENT_STATUSES:
        raise APIError(
            f"Invalid reimbursement status. Allowed: {', '.join(sorted(REIMBURSEMENT_STATUSES))}",
            400,
            "invalid_reimbursement_status",
        )
    return status


def validate_volunteer_status(value: str) -> str:
    status = str(value).strip().lower()
    if status not in VOLUNTEER_STATUSES:
        raise APIError(
            f"Invalid volunteer status. Allowed: {', '.join(sorted(VOLUNTEER_STATUSES))}",
            400,
            "invalid_volunteer_status",
        )
    return status


def validate_academic_year_label(value: str) -> str:
    label = str(value).strip()
    if not ACADEMIC_YEAR_LABEL_RE.match(label):
        raise APIError(
            "Academic year label must match YYYY-YYYY (e.g., 2026-2027).",
            400,
            "invalid_academic_year_label",
        )
    start_year, end_year = (int(part) for part in label.split("-"))
    if end_year != start_year + 1:
        raise APIError(
            "Academic year end year must be one year after start year (e.g., 2026-2027).",
            400,
            "invalid_academic_year_label",
        )
    return label


def validate_iso_date(value: str, field_name: str) -> str:
    text = str(value).strip()
    if not ISO_DATE_RE.match(text):
        raise APIError(
            f"{field_name} must be a valid YYYY-MM-DD date.",
            400,
            "invalid_date",
        )
    return text


def parse_amount_to_cents(raw_amount: str | int | float) -> int:
    try:
        dec = Decimal(str(raw_amount).strip())
    except (InvalidOperation, ValueError):
        raise APIError("Amount must be a valid positive number.", 400, "invalid_amount")

    if dec <= 0:
        raise APIError("Amount must be greater than $0.00.", 400, "invalid_amount")

    cents = int((dec * 100).quantize(Decimal("1")))
    if cents <= 0:
        raise APIError("Amount must be at least $0.01.", 400, "invalid_amount")
    return cents


def validate_proof_upload(file_obj: FileStorage | None, field_name: str) -> tuple[bytes, str, str]:
    """Validate an uploaded image or PDF file and return (bytes, content_type, extension)."""
    if file_obj is None or not file_obj.filename:
        raise APIError(f"Missing required file upload: {field_name}", 400, "missing_file")

    ext = os.path.splitext(file_obj.filename)[1].lower()
    mime = (file_obj.mimetype or "").lower().strip()

    if mime in ALLOWED_UPLOAD_MIMES:
        normalized_mime = "image/jpeg" if mime == "image/jpg" else mime
        normalized_ext = ALLOWED_UPLOAD_MIMES[mime]
    elif ext in ALLOWED_UPLOAD_EXTS:
        normalized_mime = ALLOWED_UPLOAD_EXTS[ext]
        normalized_ext = ".jpg" if ext == ".jpeg" else ext
    else:
        raise APIError(
            f"Unsupported file type for {field_name}. Allowed: PNG, JPG, WebP, or PDF.",
            400,
            "invalid_file_type",
        )

    data = file_obj.read()
    if not data:
        raise APIError(f"Uploaded file {field_name} is empty.", 400, "empty_file")
    if len(data) > MAX_FILE_SIZE_BYTES:
        raise APIError(
            f"File {field_name} exceeds the 10 MB limit.",
            413,
            "file_too_large",
        )

    return data, normalized_mime, normalized_ext


def build_storage_path(user_id: str, prefix: str, extension: str) -> str:
    return f"{user_id}/{prefix}_{uuid.uuid4().hex}{extension}"
