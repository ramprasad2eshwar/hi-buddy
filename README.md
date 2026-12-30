# SSD Performance Intelligence Dashboard

Enterprise full-stack platform for SSD validation engineering teams to manage multiple SSD projects, internal firmware versions, bulk benchmark imports, 3-way firmware comparisons, evidence-based regression analysis, and executive validation reporting.

> **Private Cloud & Zero-External-AI Guarantee:** All calculations, parsers, regression checks, and summaries execute deterministically inside your private infrastructure (or local browser session). No confidential benchmark data is ever transmitted to external services or public AI APIs.

## Core Modules

1. **Project Management** — Create, edit, and archive SSD projects; maintain SSD models/capacities/interfaces/variants, host platforms (CPU, OS, kernel, driver, PCIe slot, cooling), and firmware release histories with baseline approval workflow.
2. **Performance Data Import** — Bulk Excel (`.xlsx`/`.xls`) and CSV/TSV uploads with automatic format recognition for **CrystalDiskMark, PCMark 10, IOzone, FIO, AS SSD, ATTO, DiskSpd, Iometer, and Custom tools**, reusable column mapping templates, row validation, SHA-256 duplicate prevention (file + row fingerprint), and downloadable CSV sample templates.
3. **3-Way Firmware Comparison** — Compare **Approved Baseline**, **Previous Tested**, and **Current Candidate** firmware simultaneously. Handles both *higher-is-better* (throughput, IOPS, scores) and *lower-is-better* (latency, power, temperature) parameters, calculates `%` deltas against both references, checks repeatability (`CV%`), and flags mismatched SSD/host/PCIe/power-plan/fill/preconditioning configurations.
4. **Engineering Dashboard** — KPI cards (coverage, improved, pass, warning, fail, config flags), interactive Apache ECharts trend curves with composite temperature overlay, regression heatmap, tool coverage chart, gate status donut, top improvements & degradations, dark/light themes, and mobile-responsive layout.
5. **Intelligent Performance Analysis** — Deterministic, evidence-grounded regression detector with configurable threshold rules (Global → Project → Benchmark → Parameter). Evaluates workload mismatches, thermal delta, power delta, PCIe link speed/width, drive fill, preconditioning, and repeatability. Explicitly flags missing telemetry — **never invents root causes or missing measurements**. Generates an editable team-lead Markdown summary.
6. **Reports & Retest Tracking** — Multi-sheet Excel (`.xlsx`) export (SheetJS on client / OpenPyXL on backend), executive PDF report export (printable HTML-to-PDF on client / ReportLab on backend), firmware release history visualization, and retest ticket queue with priority/status/assignee tracking.
7. **User Management & Audit Logs** — Company SSO-compatible authentication (OIDC JWT / SAML reverse-proxy headers), RBAC roles (`admin`, `engineer`, `reviewer`, `viewer`), project-level access assignments, live role-switcher preview, and full security/change audit logging.

## Architecture & Repository Layout

```
.
├── src/                        # React + TypeScript + Tailwind CSS + Apache ECharts frontend
│   ├── components/common/      # Reusable ECharts wrapper, KPI cards, badges
│   ├── lib/
│   │   ├── calculations.ts     # 3-way firmware comparison & mismatch engine
│   │   ├── analysis.ts         # Evidence-based deterministic analysis engine
│   │   ├── parsers.ts          # 9-tool parser, auto-detector, column mapper, templates
│   │   ├── exporters.ts        # Multi-sheet Excel & printable PDF exporters
│   │   ├── seedData.ts         # Realistic synthetic SSD projects & telemetry
│   │   └── store.ts            # Local persistence, RBAC matrix, FastAPI health probe
│   ├── views/                  # All 7 module views
│   ├── App.tsx                 # Responsive app shell & state orchestration
│   └── types.ts                # Shared strict TypeScript schemas
├── backend/                    # Production Python FastAPI + PostgreSQL backend
│   ├── app/
│   │   ├── main.py             # Complete REST API (/api/v1/*)
│   │   ├── models.py           # SQLAlchemy ORM models (13 tables)
│   │   ├── auth.py             # SSO/OIDC/SAML-proxy auth, JWT, RBAC, audit logging
│   │   ├── database.py         # PostgreSQL engine & session management
│   │   ├── seed.py             # Backend synthetic seed script
│   │   └── engine/             # Pure Python calculation, parser, analysis, Excel/PDF engines
│   ├── alembic/                # Database migrations (0001_initial_schema.py)
│   ├── tests/test_engine.py    # Python unit tests (unittest & pytest compatible)
│   └── requirements.txt
├── tests/calculations.test.ts  # Frontend Node.js unit tests
├── samples/                    # Sample benchmark CSV files for quick testing
├── docs/PRIVATE_CLOUD_DEPLOYMENT.md
├── Dockerfile.backend
├── Dockerfile.frontend
├── docker-compose.yml
├── nginx.conf
└── .env.example
```

## Local Installation

### Option A — Frontend Only (Instant Interactive Mode)
Requires Node.js 20+. Persists changes in browser `localStorage` with zero external calls and full synthetic SSD validation datasets pre-loaded.

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

### Option B — Full Stack (React + FastAPI + PostgreSQL via Docker)
Requires Docker and Docker Compose.

```bash
cp .env.example .env
docker compose up -d --build
```

Open `http://localhost:8080`. API documentation is available at `http://localhost:8080/api/v1/health` (and FastAPI OpenAPI `/docs` on internal backend port `8000`).

### Option C — Backend Local Development (without Docker)
Requires Python 3.11+ and PostgreSQL 15+.

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL="postgresql+psycopg2://ssd_admin:ssd_secure_pass@localhost:5432/ssd_perf_db"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

## Automated Tests

```bash
# Python backend calculation, mismatch, parser, duplicate & analysis tests
python3 -m unittest backend/tests/test_engine.py -v

# TypeScript frontend calculation & evidence-analysis tests
npm test

# Type-check & production build
npm run build
```

## Private Cloud Deployment & SSO

See [docs/PRIVATE_CLOUD_DEPLOYMENT.md](docs/PRIVATE_CLOUD_DEPLOYMENT.md) for air-gapped image transfer, corporate SAML/OIDC reverse-proxy headers, security headers, migrations, and PostgreSQL backup guidance.

## Known Limitations

- **Sandbox verification scope:** The current build environment does not have `pip`, Docker, or a running PostgreSQL daemon, so the live FastAPI HTTP server, Alembic execution against PostgreSQL, OpenPyXL/ReportLab server-side rendering, and Docker Compose startup could not be executed live here. All pure-Python calculation, comparison, parser, duplicate-detection, and regression-analysis engines **were** verified directly via `unittest`.
- **Dual persistence modes:** When hosted as a static site preview without the FastAPI server, the UI seamlessly runs in **Local Browser Mode** (`localStorage`) with the exact same analytics, SheetJS Excel export, and printable PDF report generation. Connect it to the FastAPI container (`docker compose up`) for centralized multi-user PostgreSQL persistence, server-side OpenPyXL/ReportLab generation, and corporate SSO enforcement.
- **OIDC Token Verification:** `saml_proxy` header integration and local JWT auth are implemented in `backend/app/auth.py`; direct OIDC JWKS signature validation should be wired to your company's IdP issuer URL in production.
