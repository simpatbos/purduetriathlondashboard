from __future__ import annotations

from flask import Blueprint, jsonify

bp = Blueprint("health", __name__, url_prefix="/api/v1")


@bp.get("/health")
def health_check():
    return jsonify({"status": "ok", "service": "purdue-triathlon-portal"})
