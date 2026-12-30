"""SQLAlchemy ORM models for SSD Performance Intelligence Dashboard."""

from __future__ import annotations

import datetime as dt
import uuid

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def gen_id() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), default="viewer", nullable=False)  # admin | engineer | reviewer | viewer
    sso_subject: Mapped[str | None] = mapped_column(String(255), nullable=True, unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="active")  # active | archived
    owner_name: Mapped[str] = mapped_column(String(120), default="Validation Team")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow, onupdate=dt.datetime.utcnow)

    variants: Mapped[list["SSDVariant"]] = relationship(back_populates="project", cascade="all, delete-orphan")
    firmwares: Mapped[list["FirmwareVersion"]] = relationship(back_populates="project", cascade="all, delete-orphan")


class ProjectMember(Base):
    __tablename__ = "project_members"
    __table_args__ = (UniqueConstraint("project_id", "user_id", name="uq_project_member"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role_override: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class SSDVariant(Base):
    __tablename__ = "ssd_variants"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    model_name: Mapped[str] = mapped_column(String(160), nullable=False)
    capacity_gb: Mapped[int] = mapped_column(Integer, nullable=False)
    interface: Mapped[str] = mapped_column(String(64), nullable=False)  # PCIe Gen5 x4 NVMe 2.0
    form_factor: Mapped[str] = mapped_column(String(32), default="M.2 2280")
    nand_type: Mapped[str] = mapped_column(String(64), default="3D TLC")
    controller: Mapped[str] = mapped_column(String(80), default="")
    power_profile: Mapped[str] = mapped_column(String(64), default="12W Active")
    notes: Mapped[str] = mapped_column(Text, default="")

    project: Mapped["Project"] = relationship(back_populates="variants")


class HostSystem(Base):
    __tablename__ = "host_systems"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    name: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    cpu: Mapped[str] = mapped_column(String(160), nullable=False)
    chipset: Mapped[str] = mapped_column(String(120), default="")
    memory: Mapped[str] = mapped_column(String(80), default="64GB DDR5")
    os_version: Mapped[str] = mapped_column(String(120), default="Ubuntu 24.04 LTS")
    kernel: Mapped[str] = mapped_column(String(80), default="6.8")
    nvme_driver: Mapped[str] = mapped_column(String(80), default="nvme in-kernel")
    pcie_slot: Mapped[str] = mapped_column(String(80), default="CPU Direct Gen5 x4")
    bios_version: Mapped[str] = mapped_column(String(80), default="")
    power_plan: Mapped[str] = mapped_column(String(64), default="High Performance")
    cooling_profile: Mapped[str] = mapped_column(String(120), default="Controlled 25C Lab Airflow")


class FirmwareVersion(Base):
    __tablename__ = "firmware_versions"
    __table_args__ = (UniqueConstraint("project_id", "version", name="uq_project_firmware_ver"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    version: Mapped[str] = mapped_column(String(80), nullable=False)
    role: Mapped[str] = mapped_column(String(24), default="history")  # baseline | previous | current | history
    release_date: Mapped[str] = mapped_column(String(32), default="")
    changelog: Mapped[str] = mapped_column(Text, default="")
    is_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    approved_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    project: Mapped["Project"] = relationship(back_populates="firmwares")


class ThresholdRule(Base):
    __tablename__ = "threshold_rules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    project_id: Mapped[str | None] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)
    benchmark_tool: Mapped[str] = mapped_column(String(64), default="*")
    parameter_name: Mapped[str] = mapped_column(String(120), default="*")
    direction: Mapped[str] = mapped_column(String(24), default="higher_is_better")
    warn_pct: Mapped[float] = mapped_column(Float, default=3.0)
    fail_pct: Mapped[float] = mapped_column(Float, default=7.0)
    min_repeat_runs: Mapped[int] = mapped_column(Integer, default=3)
    notes: Mapped[str] = mapped_column(Text, default="")


class MappingTemplate(Base):
    __tablename__ = "mapping_templates"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    name: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    tool_name: Mapped[str] = mapped_column(String(64), default="Custom")
    column_map: Mapped[dict] = mapped_column(JSON, default=dict)
    created_by: Mapped[str] = mapped_column(String(120), default="system")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class ImportBatch(Base):
    __tablename__ = "import_batches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    tool_name: Mapped[str] = mapped_column(String(64), nullable=False)
    file_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    row_count: Mapped[int] = mapped_column(Integer, default=0)
    duplicate_count: Mapped[int] = mapped_column(Integer, default=0)
    error_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(32), default="completed")
    imported_by: Mapped[str] = mapped_column(String(120), default="unknown")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class BenchmarkResult(Base):
    __tablename__ = "benchmark_results"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    variant_id: Mapped[str | None] = mapped_column(ForeignKey("ssd_variants.id", ondelete="SET NULL"), nullable=True)
    host_id: Mapped[str | None] = mapped_column(ForeignKey("host_systems.id", ondelete="SET NULL"), nullable=True)
    firmware_id: Mapped[str] = mapped_column(ForeignKey("firmware_versions.id", ondelete="CASCADE"), index=True)
    import_batch_id: Mapped[str | None] = mapped_column(ForeignKey("import_batches.id", ondelete="SET NULL"), nullable=True)

    benchmark_tool: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    workload_name: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    parameter_name: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    metric_category: Mapped[str] = mapped_column(String(48), default="throughput")
    value: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(32), default="")
    direction: Mapped[str] = mapped_column(String(24), default="higher_is_better")
    run_index: Mapped[int] = mapped_column(Integer, default=1)
    test_date: Mapped[str] = mapped_column(String(32), default="")

    temperature_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    power_w: Mapped[float | None] = mapped_column(Float, nullable=True)
    drive_fill_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    preconditioned: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    pcie_link_speed: Mapped[str | None] = mapped_column(String(32), nullable=True)
    pcie_link_width: Mapped[str | None] = mapped_column(String(16), nullable=True)
    host_power_plan: Mapped[str | None] = mapped_column(String(64), nullable=True)

    row_fingerprint: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    raw_metadata: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class AnalysisSummary(Base):
    __tablename__ = "analysis_summaries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    baseline_fw_id: Mapped[str] = mapped_column(String(36), nullable=False)
    previous_fw_id: Mapped[str] = mapped_column(String(36), nullable=False)
    current_fw_id: Mapped[str] = mapped_column(String(36), nullable=False)
    title: Mapped[str] = mapped_column(String(200), default="Firmware Performance Summary")
    body_markdown: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(32), default="draft")  # draft | reviewed | approved
    authored_by: Mapped[str] = mapped_column(String(120), default="system")
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow, onupdate=dt.datetime.utcnow)


class RetestTicket(Base):
    __tablename__ = "retest_tickets"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    firmware_id: Mapped[str] = mapped_column(String(36), nullable=False)
    benchmark_tool: Mapped[str] = mapped_column(String(64), nullable=False)
    workload_name: Mapped[str] = mapped_column(String(160), nullable=False)
    parameter_name: Mapped[str] = mapped_column(String(160), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[str] = mapped_column(String(24), default="high")  # critical | high | medium | low
    status: Mapped[str] = mapped_column(String(24), default="open")  # open | in_progress | completed | waived
    assignee: Mapped[str] = mapped_column(String(120), default="Unassigned")
    evidence_notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=gen_id)
    user_email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    resource_type: Mapped[str] = mapped_column(String(64), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(64), default="")
    project_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    ip_address: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow, index=True)
