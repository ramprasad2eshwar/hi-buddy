# Private Cloud Deployment Guide

The **SSD Performance Intelligence Dashboard** is engineered for strict private-cloud and air-gapped enterprise environments. It makes **zero outbound calls** to public AI APIs, external CDNs, or telemetry endpoints.

## 1. Reference Architecture

```
[Engineer Browser]
        │ HTTPS (TLS 1.3)
        ▼
[Corporate SSO Gateway / Ingress (OAuth2-Proxy / Envoy / Nginx)]
        │ X-Forwarded-Email, X-Forwarded-User, X-Forwarded-Role
        ▼
[Frontend Container (Nginx + React Static Build)]
        │ /api/v1/*
        ▼
[Backend Container (FastAPI + Pandas + OpenPyXL + ReportLab)]
        │ SQLAlchemy + Alembic
        ▼
[PostgreSQL 16 (Private Encrypted Volume + Automated Backups)]
```

## 2. Quick Deployment (Docker Compose)

1. Copy `.env.example` to `.env` and populate strong secrets (`POSTGRES_PASSWORD`, `JWT_SECRET`).
2. Build and launch the internal stack:
   ```bash
   docker compose up -d --build
   ```
3. Verify health endpoint:
   ```bash
   curl http://localhost:8080/api/v1/health
   ```
   Expected response includes `"external_ai_enabled": false` and `"database": "connected"`.

## 3. Air-Gapped Registry Deployment

1. On a staging machine with internal mirror access:
   ```bash
   docker compose build
   docker save -o ssd-perf-images.tar ssd-perf-backend:latest ssd-perf-frontend:latest postgres:16-alpine
   ```
2. Transfer `ssd-perf-images.tar` to the isolated private cloud cluster, load into your internal Harbor/Artifactory registry, and deploy via Helm/Kubernetes or Docker Compose.

## 4. Company SSO Integration

Set `AUTH_MODE=saml_proxy` in `.env` when running behind an approved corporate SAML/OIDC reverse proxy (such as OAuth2-Proxy, Keycloak Gatekeeper, Okta Access Gateway, or PingAccess). Configure the gateway to inject:

- `X-Forwarded-Email`: Authenticated corporate email (auto-provisions user on first login)
- `X-Forwarded-User`: Display name
- `X-Forwarded-Role`: One of `admin`, `engineer`, `reviewer`, `viewer` (defaults to `viewer`)

Ensure the internal network policy blocks direct access to `backend:8000` from outside the reverse proxy so SSO headers cannot be spoofed.

## 5. Data Protection & Zero-External-AI Policy

- **No public fonts or external CDNs** are loaded by `index.html`.
- **No external LLM / AI APIs** are referenced or enabled. All regression analysis, evidence correlation, and summary generation run deterministically in Python/TypeScript inside your private network.
- All uploads are validated in-memory, fingerprinted via SHA-256, and stored solely inside your PostgreSQL instance.
- Set `ENVIRONMENT=production` to disable automatic dev-mode seed data and require authenticated JWT or SSO headers on every endpoint.

## 6. Database Migrations & Backup

Migrations run automatically on backend startup (`alembic upgrade head`). To run manually:

```bash
docker compose exec backend alembic upgrade head
```

Recommended daily PostgreSQL backup:

```bash
pg_dump -Fc -U ssd_admin ssd_perf_db > backup_$(date +%F).dump
```
