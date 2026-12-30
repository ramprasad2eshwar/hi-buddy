"""Company SSO-compatible authentication (OIDC / SAML reverse proxy / local JWT) & RBAC."""

from __future__ import annotations

import datetime as dt
from typing import Dict, List, Optional, Set

import jwt
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from .config import get_settings
from .database import get_db
from .models import AuditLog, ProjectMember, User

settings = get_settings()

ROLE_PERMISSIONS: Dict[str, Set[str]] = {
    "admin": {
        "project:read", "project:write", "project:archive",
        "import:write", "threshold:write", "analysis:write",
        "retest:write", "report:export", "user:manage", "audit:read",
    },
    "engineer": {
        "project:read", "project:write",
        "import:write", "threshold:write", "analysis:write",
        "retest:write", "report:export",
    },
    "reviewer": {
        "project:read", "analysis:write", "retest:write", "report:export", "audit:read",
    },
    "viewer": {
        "project:read", "report:export",
    },
}


def create_access_token(user: User) -> str:
    now = dt.datetime.utcnow()
    payload = {
        "sub": user.id,
        "email": user.email,
        "name": user.full_name,
        "role": user.role,
        "iat": int(now.timestamp()),
        "exp": int((now + dt.timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """Resolve authenticated user via SAML/OIDC reverse-proxy headers or Bearer JWT."""
    if settings.auth_mode == "saml_proxy":
        email = request.headers.get(settings.sso_proxy_user_header)
        if not email:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing SSO identity header")
        user = db.query(User).filter(User.email == email.lower()).first()
        if not user:
            role = request.headers.get(settings.sso_proxy_role_header, "viewer").lower()
            if role not in ROLE_PERMISSIONS:
                role = "viewer"
            user = User(
                email=email.lower(),
                full_name=request.headers.get(settings.sso_proxy_name_header, email),
                role=role,
                sso_subject=email.lower(),
            )
            db.add(user)
            db.commit()
            db.refresh(user)
        return user

    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        try:
            payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        except jwt.PyJWTError as exc:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Invalid token: {exc}")
        user = db.query(User).filter(User.id == payload.get("sub"), User.is_active.is_(True)).first()
        if not user:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or disabled")
        return user

    # In local dev mode, allow fallback to first active admin/demo user if configured
    if settings.environment == "development" and settings.auth_mode == "local":
        demo = db.query(User).filter(User.is_active.is_(True)).order_by(User.created_at.asc()).first()
        if demo:
            return demo

    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")


def require_permission(permission: str):
    def checker(user: User = Depends(get_current_user)) -> User:
        allowed = ROLE_PERMISSIONS.get(user.role, set())
        if permission not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role}' lacks required permission '{permission}'",
            )
        return user

    return checker


def ensure_project_access(db: Session, user: User, project_id: str) -> None:
    if user.role == "admin":
        return
    memberships: List[ProjectMember] = db.query(ProjectMember).filter(ProjectMember.user_id == user.id).all()
    if not memberships:
        return  # Global access when no project restrictions configured
    if all(m.project_id != project_id for m in memberships):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No access to this project")


def write_audit_log(
    db: Session,
    user_email: str,
    action: str,
    resource_type: str,
    resource_id: str = "",
    project_id: Optional[str] = None,
    details: Optional[dict] = None,
    ip_address: str = "",
) -> None:
    entry = AuditLog(
        user_email=user_email,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        project_id=project_id,
        details=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    db.commit()
