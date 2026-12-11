from __future__ import annotations

from functools import wraps
from typing import Any, Callable
import jwt
from jwt import PyJWKClient
from flask import current_app, g, request

from app.errors import APIError
from app.permissions import compute_permissions, has_permission

_jwks_clients: dict[str, PyJWKClient] = {}


def _get_jwks_client(supabase_url: str) -> PyJWKClient:
    jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    if jwks_url not in _jwks_clients:
        _jwks_clients[jwks_url] = PyJWKClient(jwks_url, cache_keys=True)
    return _jwks_clients[jwks_url]


def decode_supabase_jwt(token: str) -> dict[str, Any]:
    """Verify a Supabase JWT supporting asymmetric JWKS (ES256/RS256) and HS256 secret."""
    custom_verifier = current_app.config.get("JWT_VERIFIER")
    if callable(custom_verifier):
        return custom_verifier(token)

    try:
        header = jwt.get_unverified_header(token)
    except jwt.InvalidTokenError as exc:
        raise APIError("Invalid authentication token.", 401, "invalid_token") from exc

    alg = header.get("alg", "HS256")
    options = {"verify_aud": False}

    try:
        if alg.startswith("HS"):
            secret = current_app.config.get("SUPABASE_JWT_SECRET")
            if not secret:
                raise APIError(
                    "Server JWT secret is not configured.",
                    500,
                    "server_config_error",
                )
            return jwt.decode(token, secret, algorithms=[alg], options=options)

        supabase_url = current_app.config.get("SUPABASE_URL", "")
        jwks_client = _get_jwks_client(supabase_url)
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        return jwt.decode(token, signing_key.key, algorithms=[alg], options=options)
    except APIError:
        raise
    except jwt.ExpiredSignatureError as exc:
        raise APIError("Session expired. Please sign in again.", 401, "token_expired") from exc
    except jwt.InvalidTokenError as exc:
        raise APIError("Invalid authentication token.", 401, "invalid_token") from exc
    except Exception as exc:
        raise APIError("Unable to verify authentication token.", 401, "auth_verification_failed") from exc


def get_service():
    return current_app.extensions["supabase_service"]


def require_auth(fn: Callable[..., Any]) -> Callable[..., Any]:
    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            raise APIError("Authentication required.", 401, "missing_token")

        token = auth_header[len("Bearer ") :].strip()
        if not token:
            raise APIError("Authentication required.", 401, "missing_token")

        claims = decode_supabase_jwt(token)
        user_id = claims.get("sub")
        if not user_id:
            raise APIError("Invalid authentication token subject.", 401, "invalid_token")

        service = get_service()
        profile = service.get_profile(user_id)
        if not profile:
            raise APIError("Member profile not found.", 401, "profile_not_found")
        if profile.get("deleted_at") is not None:
            raise APIError(
                "This account has been deactivated.",
                403,
                "account_deactivated",
            )

        current_year = service.get_current_academic_year()
        active_roles: list[dict[str, Any]] = []
        role_slugs: list[str] = []

        if current_year:
            assignments = service.list_officer_assignments(
                academic_year_id=current_year["id"],
                user_id=user_id,
            )
            for item in assignments:
                role = item.get("officer_roles")
                if role:
                    active_roles.append(role)
                    role_slugs.append(role["slug"])

        g.user_id = user_id
        g.profile = profile
        g.current_academic_year = current_year
        g.active_roles = active_roles
        g.role_slugs = role_slugs
        g.permissions = compute_permissions(role_slugs)
        return fn(*args, **kwargs)

    return wrapper


def require_permission(domain: str, mode: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    def decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
        @wraps(fn)
        @require_auth
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            if not has_permission(g.role_slugs, domain, mode):
                raise APIError(
                    "You do not have permission to perform this action.",
                    403,
                    "forbidden",
                )
            return fn(*args, **kwargs)

        return wrapper

    return decorator
