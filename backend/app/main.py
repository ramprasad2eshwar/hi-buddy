"""FastAPI backend entrypoint for SSD Performance Intelligence Dashboard."""

from __future__ import annotations

import datetime as dt
import io
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .auth import (
    ROLE_PERMISSIONS,
    create_access_token,
    ensure_project_access,
    get_current_user,
    require_permission,
    write_audit_log,
)
from .config import get_settings
from .database import Base, SessionLocal, engine, get_db
from .engine.analysis import analyze_regressions
from .engine.calculations import compare_three_firmwares
from .engine.exporters import export_comparison_excel, export_comparison_pdf
from .engine.parsers import (
    KNOWN_TOOLS,
    compute_file_hash,
    detect_tool_format,
    generate_sample_csv,
    infer_default_column_map,
    normalize_and_validate_rows,
    read_tabular_bytes,
)
from .models import (
    AnalysisSummary,
    AuditLog,
    BenchmarkResult,
    FirmwareVersion,
    HostSystem,
    ImportBatch,
    MappingTemplate,
    Project,
    RetestTicket,
    SSDVariant,
    ThresholdRule,
    User,
)
from .seed import seed_database

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Private-cloud SSD performance validation & firmware regression analytics API. Zero external AI calls.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    if settings.environment == "development":
        Base.metadata.create_all(bind=engine)
        db = SessionLocal()
        try:
            seed_database(db)
        finally:
            db.close()


# ---- Pydantic Schemas ----

class LoginRequest(BaseModel):
    email: str


class ProjectCreate(BaseModel):
    name: str
    code: str
    description: str = ""
    owner_name: str = "Validation Team"


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    owner_name: Optional[str] = None


class VariantCreate(BaseModel):
    model_name: str
    capacity_gb: int
    interface: str
    form_factor: str = "M.2 2280"
    nand_type: str = "3D TLC"
    controller: str = ""
    power_profile: str = "12W Active"
    notes: str = ""


class HostCreate(BaseModel):
    name: str
    cpu: str
    chipset: str = ""
    memory: str = "64GB DDR5"
    os_version: str = "Ubuntu 24.04 LTS"
    kernel: str = "6.8"
    nvme_driver: str = "nvme in-kernel"
    pcie_slot: str = "CPU Direct Gen5 x4"
    bios_version: str = ""
    power_plan: str = "High Performance"
    cooling_profile: str = "Controlled 25C Lab Airflow"


class FirmwareCreate(BaseModel):
    version: str
    role: str = "history"
    release_date: str = ""
    changelog: str = ""
    is_approved: bool = False


class ThresholdCreate(BaseModel):
    project_id: Optional[str] = None
    benchmark_tool: str = "*"
    parameter_name: str = "*"
    direction: str = "higher_is_better"
    warn_pct: float = 3.0
    fail_pct: float = 7.0
    min_repeat_runs: int = 3
    notes: str = ""


class TemplateCreate(BaseModel):
    name: str
    tool_name: str = "Custom"
    column_map: Dict[str, Optional[str]]


class SummarySave(BaseModel):
    project_id: str
    baseline_fw_id: str
    previous_fw_id: str
    current_fw_id: str
    title: str = "Firmware Performance Summary"
    body_markdown: str
    status: str = "draft"


class RetestCreate(BaseModel):
    project_id: str
    firmware_id: str
    benchmark_tool: str
    workload_name: str
    parameter_name: str
    reason: str
    priority: str = "high"
    assignee: str = "Unassigned"
    evidence_notes: str = ""


class RetestUpdate(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    assignee: Optional[str] = None
    evidence_notes: Optional[str] = None


class UserCreate(BaseModel):
    email: str
    full_name: str
    role: str = "viewer"


# ---- Health & Auth ----

@app.get("/api/v1/health")
def health(db: Session = Depends(get_db)) -> Dict[str, Any]:
    project_count = db.query(Project).count()
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "database": "connected",
        "external_ai_enabled": False,
        "projects": project_count,
    }


@app.post("/api/v1/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    user = db.query(User).filter(User.email == payload.email.lower(), User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    token = create_access_token(user)
    write_audit_log(db, user.email, "auth.login", "user", user.id, details={"auth_mode": settings.auth_mode})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role},
        "permissions": sorted(ROLE_PERMISSIONS.get(user.role, set())),
    }


@app.get("/api/v1/auth/me")
def me(user: User = Depends(get_current_user)) -> Dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "permissions": sorted(ROLE_PERMISSIONS.get(user.role, set())),
        "auth_mode": settings.auth_mode,
    }


# ---- Projects, Variants, Hosts, Firmware ----

@app.get("/api/v1/projects")
def list_projects(db: Session = Depends(get_db), user: User = Depends(require_permission("project:read"))):
    items = db.query(Project).order_by(Project.created_at.desc()).all()
    return [
        {
            "id": p.id, "name": p.name, "code": p.code, "description": p.description,
            "status": p.status, "owner_name": p.owner_name,
            "variants": [{"id": v.id, "model_name": v.model_name, "capacity_gb": v.capacity_gb, "interface": v.interface, "form_factor": v.form_factor, "nand_type": v.nand_type, "controller": v.controller, "power_profile": v.power_profile} for v in p.variants],
            "firmwares": [{"id": f.id, "version": f.version, "role": f.role, "release_date": f.release_date, "changelog": f.changelog, "is_approved": f.is_approved, "approved_by": f.approved_by} for f in p.firmwares],
        }
        for p in items
    ]


@app.post("/api/v1/projects", status_code=201)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("project:write"))):
    p = Project(**payload.model_dump())
    db.add(p)
    db.commit()
    db.refresh(p)
    write_audit_log(db, user.email, "project.created", "project", p.id, project_id=p.id, details={"code": p.code})
    return p


@app.patch("/api/v1/projects/{project_id}")
def update_project(project_id: str, payload: ProjectUpdate, db: Session = Depends(get_db), user: User = Depends(require_permission("project:write"))):
    ensure_project_access(db, user, project_id)
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(p, k, v)
    db.commit()
    db.refresh(p)
    write_audit_log(db, user.email, "project.updated", "project", p.id, project_id=p.id, details=payload.model_dump(exclude_none=True))
    return p


@app.post("/api/v1/projects/{project_id}/variants", status_code=201)
def add_variant(project_id: str, payload: VariantCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("project:write"))):
    v = SSDVariant(project_id=project_id, **payload.model_dump())
    db.add(v)
    db.commit()
    db.refresh(v)
    write_audit_log(db, user.email, "variant.created", "ssd_variant", v.id, project_id=project_id, details={"model": v.model_name})
    return v


@app.get("/api/v1/hosts")
def list_hosts(db: Session = Depends(get_db), user: User = Depends(require_permission("project:read"))):
    return db.query(HostSystem).order_by(HostSystem.name).all()


@app.post("/api/v1/hosts", status_code=201)
def create_host(payload: HostCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("project:write"))):
    h = HostSystem(**payload.model_dump())
    db.add(h)
    db.commit()
    db.refresh(h)
    write_audit_log(db, user.email, "host.created", "host_system", h.id, details={"name": h.name})
    return h


@app.post("/api/v1/projects/{project_id}/firmwares", status_code=201)
def add_firmware(project_id: str, payload: FirmwareCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("project:write"))):
    fw = FirmwareVersion(project_id=project_id, approved_by=user.full_name if payload.is_approved else None, **payload.model_dump())
    db.add(fw)
    db.commit()
    db.refresh(fw)
    write_audit_log(db, user.email, "firmware.created", "firmware", fw.id, project_id=project_id, details={"version": fw.version, "role": fw.role})
    return fw


# ---- Imports, Templates & Samples ----

@app.get("/api/v1/imports/templates/{tool_name}", response_class=PlainTextResponse)
def download_sample_template(tool_name: str):
    if tool_name not in KNOWN_TOOLS:
        raise HTTPException(status_code=404, detail="Unknown benchmark tool")
    return PlainTextResponse(
        content=generate_sample_csv(tool_name),
        headers={"Content-Disposition": f'attachment; filename="sample_{tool_name.lower().replace(" ", "_")}.csv"'},
    )


@app.get("/api/v1/mapping-templates")
def list_mapping_templates(db: Session = Depends(get_db), user: User = Depends(require_permission("project:read"))):
    return db.query(MappingTemplate).order_by(MappingTemplate.created_at.desc()).all()


@app.post("/api/v1/mapping-templates", status_code=201)
def save_mapping_template(payload: TemplateCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("import:write"))):
    tpl = MappingTemplate(**payload.model_dump(), created_by=user.email)
    db.add(tpl)
    db.commit()
    db.refresh(tpl)
    return tpl


@app.post("/api/v1/imports/upload")
async def upload_benchmark_file(
    file: UploadFile = File(...),
    project_id: str = Form(...),
    firmware_id: str = Form(...),
    variant_id: Optional[str] = Form(None),
    host_id: Optional[str] = Form(None),
    tool_override: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("import:write")),
):
    ensure_project_access(db, user, project_id)
    raw = await file.read()
    file_hash = compute_file_hash(raw)
    existing_batch = db.query(ImportBatch).filter(ImportBatch.project_id == project_id, ImportBatch.file_hash == file_hash).first()
    if existing_batch:
        raise HTTPException(status_code=409, detail=f"Duplicate file already imported on {existing_batch.created_at.isoformat()}")

    headers, rows = read_tabular_bytes(raw, file.filename or "upload.csv")
    detected_tool, confidence = detect_tool_format(headers, file.filename or "", rows)
    tool_name = tool_override or detected_tool
    col_map = infer_default_column_map(headers)

    existing_fps = {r[0] for r in db.query(BenchmarkResult.row_fingerprint).filter(BenchmarkResult.project_id == project_id).all()}
    valid, errors, duplicates = normalize_and_validate_rows(rows, col_map, project_id, firmware_id, tool_name, existing_fps)

    batch = ImportBatch(
        project_id=project_id,
        filename=file.filename or "upload.csv",
        tool_name=tool_name,
        file_hash=file_hash,
        row_count=len(valid),
        duplicate_count=duplicates,
        error_count=len(errors),
        status="completed" if valid else "failed",
        imported_by=user.email,
    )
    db.add(batch)
    db.flush()

    for rec in valid:
        db.add(BenchmarkResult(project_id=project_id, variant_id=variant_id, host_id=host_id, firmware_id=firmware_id, import_batch_id=batch.id, **rec))
    db.commit()

    write_audit_log(db, user.email, "import.completed", "import_batch", batch.id, project_id=project_id, details={"tool": tool_name, "inserted": len(valid), "duplicates": duplicates, "errors": len(errors)})
    return {
        "batch_id": batch.id,
        "detected_tool": detected_tool,
        "confidence": confidence,
        "tool_used": tool_name,
        "inserted_rows": len(valid),
        "duplicate_rows": duplicates,
        "error_rows": len(errors),
        "errors": errors[:50],
    }


# ---- Comparison & Intelligent Analysis ----

def _build_comparison_bundle(
    db: Session,
    project_id: str,
    baseline_fw_id: str,
    previous_fw_id: str,
    current_fw_id: str,
    require_matching_config: bool = False,
):
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    fws = {f.id: f.version for f in db.query(FirmwareVersion).filter(FirmwareVersion.project_id == project_id).all()}
    raw_rows = db.query(BenchmarkResult).filter(BenchmarkResult.project_id == project_id).all()
    measurements = [
        {
            "project_id": r.project_id, "variant_id": r.variant_id, "host_id": r.host_id,
            "firmware_id": r.firmware_id, "benchmark_tool": r.benchmark_tool,
            "workload_name": r.workload_name, "parameter_name": r.parameter_name,
            "metric_category": r.metric_category, "value": r.value, "unit": r.unit,
            "direction": r.direction, "run_index": r.run_index, "test_date": r.test_date,
            "temperature_c": r.temperature_c, "power_w": r.power_w, "drive_fill_pct": r.drive_fill_pct,
            "preconditioned": r.preconditioned, "pcie_link_speed": r.pcie_link_speed,
            "pcie_link_width": r.pcie_link_width, "host_power_plan": r.host_power_plan,
        }
        for r in raw_rows
    ]
    rules = [
        {
            "project_id": t.project_id, "benchmark_tool": t.benchmark_tool,
            "parameter_name": t.parameter_name, "direction": t.direction,
            "warn_pct": t.warn_pct, "fail_pct": t.fail_pct, "min_repeat_runs": t.min_repeat_runs,
        }
        for t in db.query(ThresholdRule).all()
    ]
    comparison = compare_three_firmwares(
        measurements, baseline_fw_id, previous_fw_id, current_fw_id,
        threshold_rules=rules, project_id=project_id, require_matching_config=require_matching_config,
    )
    analysis = analyze_regressions(
        comparison, project.name,
        fws.get(baseline_fw_id, baseline_fw_id),
        fws.get(previous_fw_id, previous_fw_id),
        fws.get(current_fw_id, current_fw_id),
    )
    return project, fws, comparison, analysis


@app.get("/api/v1/compare")
def get_comparison(
    project_id: str = Query(...),
    baseline_fw_id: str = Query(...),
    previous_fw_id: str = Query(...),
    current_fw_id: str = Query(...),
    require_matching_config: bool = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("project:read")),
):
    ensure_project_access(db, user, project_id)
    project, fws, comparison, analysis = _build_comparison_bundle(
        db, project_id, baseline_fw_id, previous_fw_id, current_fw_id, require_matching_config
    )
    return {
        "project": {"id": project.id, "name": project.name, "code": project.code},
        "firmwares": {
            "baseline": {"id": baseline_fw_id, "version": fws.get(baseline_fw_id)},
            "previous": {"id": previous_fw_id, "version": fws.get(previous_fw_id)},
            "current": {"id": current_fw_id, "version": fws.get(current_fw_id)},
        },
        "comparison": comparison,
        "analysis": analysis,
    }


@app.post("/api/v1/analysis/summaries", status_code=201)
def save_summary(payload: SummarySave, db: Session = Depends(get_db), user: User = Depends(require_permission("analysis:write"))):
    s = AnalysisSummary(**payload.model_dump(), authored_by=user.full_name)
    db.add(s)
    db.commit()
    db.refresh(s)
    write_audit_log(db, user.email, "analysis.summary_saved", "analysis_summary", s.id, project_id=s.project_id)
    return s


# ---- Thresholds & Retest Tickets ----

@app.get("/api/v1/thresholds")
def list_thresholds(project_id: Optional[str] = None, db: Session = Depends(get_db), user: User = Depends(require_permission("project:read"))):
    q = db.query(ThresholdRule)
    if project_id:
        q = q.filter((ThresholdRule.project_id == project_id) | (ThresholdRule.project_id.is_(None)))
    return q.all()


@app.post("/api/v1/thresholds", status_code=201)
def create_threshold(payload: ThresholdCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("threshold:write"))):
    t = ThresholdRule(**payload.model_dump())
    db.add(t)
    db.commit()
    db.refresh(t)
    write_audit_log(db, user.email, "threshold.created", "threshold_rule", t.id, project_id=t.project_id)
    return t


@app.get("/api/v1/retests")
def list_retests(project_id: Optional[str] = None, db: Session = Depends(get_db), user: User = Depends(require_permission("project:read"))):
    q = db.query(RetestTicket).order_by(RetestTicket.created_at.desc())
    if project_id:
        q = q.filter(RetestTicket.project_id == project_id)
    return q.all()


@app.post("/api/v1/retests", status_code=201)
def create_retest(payload: RetestCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("retest:write"))):
    r = RetestTicket(**payload.model_dump())
    db.add(r)
    db.commit()
    db.refresh(r)
    write_audit_log(db, user.email, "retest.created", "retest_ticket", r.id, project_id=r.project_id)
    return r


@app.patch("/api/v1/retests/{ticket_id}")
def update_retest(ticket_id: str, payload: RetestUpdate, db: Session = Depends(get_db), user: User = Depends(require_permission("retest:write"))):
    r = db.get(RetestTicket, ticket_id)
    if not r:
        raise HTTPException(status_code=404, detail="Retest ticket not found")
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(r, k, v)
    db.commit()
    db.refresh(r)
    return r


# ---- Reports (Excel / PDF) ----

@app.get("/api/v1/reports/excel")
def download_excel_report(
    project_id: str,
    baseline_fw_id: str,
    previous_fw_id: str,
    current_fw_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("report:export")),
):
    project, fws, comparison, analysis = _build_comparison_bundle(db, project_id, baseline_fw_id, previous_fw_id, current_fw_id)
    retests = [
        {"priority": t.priority, "status": t.status, "benchmark_tool": t.benchmark_tool, "workload_name": t.workload_name, "parameter_name": t.parameter_name, "assignee": t.assignee, "reason": t.reason}
        for t in db.query(RetestTicket).filter(RetestTicket.project_id == project_id).all()
    ]
    data = export_comparison_excel(project.name, fws[baseline_fw_id], fws[previous_fw_id], fws[current_fw_id], comparison, analysis, retests)
    write_audit_log(db, user.email, "report.excel_exported", "project", project_id, project_id=project_id)
    return StreamingResponse(
        io.BytesIO(data),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{project.code}_comparison_{dt.date.today().isoformat()}.xlsx"'},
    )


@app.get("/api/v1/reports/pdf")
def download_pdf_report(
    project_id: str,
    baseline_fw_id: str,
    previous_fw_id: str,
    current_fw_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("report:export")),
):
    project, fws, comparison, analysis = _build_comparison_bundle(db, project_id, baseline_fw_id, previous_fw_id, current_fw_id)
    data = export_comparison_pdf(project.name, fws[baseline_fw_id], fws[previous_fw_id], fws[current_fw_id], comparison, analysis)
    write_audit_log(db, user.email, "report.pdf_exported", "project", project_id, project_id=project_id)
    return StreamingResponse(
        io.BytesIO(data),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{project.code}_comparison_{dt.date.today().isoformat()}.pdf"'},
    )


# ---- Users & Audit Logs ----

@app.get("/api/v1/users")
def list_users(db: Session = Depends(get_db), user: User = Depends(require_permission("user:manage"))):
    return [{"id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role, "is_active": u.is_active} for u in db.query(User).order_by(User.full_name).all()]


@app.post("/api/v1/users", status_code=201)
def create_user(payload: UserCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("user:manage"))):
    if payload.role not in ROLE_PERMISSIONS:
        raise HTTPException(status_code=400, detail="Invalid role")
    u = User(**payload.model_dump())
    db.add(u)
    db.commit()
    db.refresh(u)
    write_audit_log(db, user.email, "user.created", "user", u.id, details={"email": u.email, "role": u.role})
    return {"id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role, "is_active": u.is_active}


@app.get("/api/v1/audit")
def list_audit_logs(limit: int = Query(100, le=500), db: Session = Depends(get_db), user: User = Depends(require_permission("audit:read"))):
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
