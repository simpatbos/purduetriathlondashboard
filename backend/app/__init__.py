from __future__ import annotations

from typing import Any
from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from app.config import Config
from app.errors import APIError
from app.routes import ALL_BLUEPRINTS
from app.supabase_client import SupabaseService


def create_app(
    config_overrides: dict[str, Any] | None = None,
    supabase_service: Any | None = None,
) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    if config_overrides:
        app.config.update(config_overrides)

    origins = [o.strip() for o in str(app.config.get("FRONTEND_URL", "")).split(",") if o.strip()]
    if "http://localhost:5173" not in origins:
        origins.append("http://localhost:5173")
    if "http://127.0.0.1:5173" not in origins:
        origins.append("http://127.0.0.1:5173")

    CORS(
        app,
        resources={r"/api/*": {"origins": origins}},
        allow_headers=["Authorization", "Content-Type"],
        methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    )

    if supabase_service is not None:
        app.extensions["supabase_service"] = supabase_service
    else:
        app.extensions["supabase_service"] = SupabaseService(
            url=app.config["SUPABASE_URL"],
            secret_key=app.config["SUPABASE_SECRET_KEY"],
        )

    for bp in ALL_BLUEPRINTS:
        app.register_blueprint(bp)

    @app.errorhandler(APIError)
    def handle_api_error(err: APIError):
        return jsonify(err.to_dict()), err.status_code

    @app.errorhandler(HTTPException)
    def handle_http_exception(err: HTTPException):
        return (
            jsonify(
                {
                    "error": err.description or err.name,
                    "code": err.name.lower().replace(" ", "_"),
                }
            ),
            err.code or 500,
        )

    @app.errorhandler(Exception)
    def handle_unexpected_error(err: Exception):
        app.logger.exception("Unhandled error: %s", err)
        return jsonify({"error": "Internal server error.", "code": "internal_error"}), 500

    return app
