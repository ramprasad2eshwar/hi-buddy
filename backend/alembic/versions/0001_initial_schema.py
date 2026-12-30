"""Initial schema migration for SSD Performance Intelligence Dashboard.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-30
"""

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("full_name", sa.String(255), nullable=False),
        sa.Column("role", sa.String(32), nullable=False, server_default="viewer"),
        sa.Column("sso_subject", sa.String(255), unique=True),
        sa.Column("password_hash", sa.String(255)),
        sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime, nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"])

    op.create_table(
        "projects",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("code", sa.String(64), nullable=False, unique=True),
        sa.Column("description", sa.Text, server_default=""),
        sa.Column("status", sa.String(24), server_default="active"),
        sa.Column("owner_name", sa.String(120), server_default="Validation Team"),
        sa.Column("created_at", sa.DateTime),
        sa.Column("updated_at", sa.DateTime),
    )
    op.create_index("ix_projects_code", "projects", ["code"])

    op.create_table(
        "project_members",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE")),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE")),
        sa.Column("role_override", sa.String(32)),
        sa.Column("created_at", sa.DateTime),
        sa.UniqueConstraint("project_id", "user_id", name="uq_project_member"),
    )

    op.create_table(
        "ssd_variants",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE")),
        sa.Column("model_name", sa.String(160), nullable=False),
        sa.Column("capacity_gb", sa.Integer, nullable=False),
        sa.Column("interface", sa.String(64), nullable=False),
        sa.Column("form_factor", sa.String(32), server_default="M.2 2280"),
        sa.Column("nand_type", sa.String(64), server_default="3D TLC"),
        sa.Column("controller", sa.String(80), server_default=""),
        sa.Column("power_profile", sa.String(64), server_default="12W Active"),
        sa.Column("notes", sa.Text, server_default=""),
    )

    op.create_table(
        "host_systems",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(160), nullable=False, unique=True),
        sa.Column("cpu", sa.String(160), nullable=False),
        sa.Column("chipset", sa.String(120), server_default=""),
        sa.Column("memory", sa.String(80), server_default="64GB DDR5"),
        sa.Column("os_version", sa.String(120), server_default="Ubuntu 24.04 LTS"),
        sa.Column("kernel", sa.String(80), server_default="6.8"),
        sa.Column("nvme_driver", sa.String(80), server_default="nvme in-kernel"),
        sa.Column("pcie_slot", sa.String(80), server_default="CPU Direct Gen5 x4"),
        sa.Column("bios_version", sa.String(80), server_default=""),
        sa.Column("power_plan", sa.String(64), server_default="High Performance"),
        sa.Column("cooling_profile", sa.String(120), server_default="Controlled 25C Lab Airflow"),
    )

    op.create_table(
        "firmware_versions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE")),
        sa.Column("version", sa.String(80), nullable=False),
        sa.Column("role", sa.String(24), server_default="history"),
        sa.Column("release_date", sa.String(32), server_default=""),
        sa.Column("changelog", sa.Text, server_default=""),
        sa.Column("is_approved", sa.Boolean, server_default=sa.text("false")),
        sa.Column("approved_by", sa.String(120)),
        sa.Column("created_at", sa.DateTime),
        sa.UniqueConstraint("project_id", "version", name="uq_project_firmware_ver"),
    )

    op.create_table(
        "threshold_rules",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=True),
        sa.Column("benchmark_tool", sa.String(64), server_default="*"),
        sa.Column("parameter_name", sa.String(120), server_default="*"),
        sa.Column("direction", sa.String(24), server_default="higher_is_better"),
        sa.Column("warn_pct", sa.Float, server_default="3.0"),
        sa.Column("fail_pct", sa.Float, server_default="7.0"),
        sa.Column("min_repeat_runs", sa.Integer, server_default="3"),
        sa.Column("notes", sa.Text, server_default=""),
    )

    op.create_table(
        "mapping_templates",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(160), nullable=False, unique=True),
        sa.Column("tool_name", sa.String(64), server_default="Custom"),
        sa.Column("column_map", sa.JSON),
        sa.Column("created_by", sa.String(120), server_default="system"),
        sa.Column("created_at", sa.DateTime),
    )

    op.create_table(
        "import_batches",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE")),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("tool_name", sa.String(64), nullable=False),
        sa.Column("file_hash", sa.String(64), nullable=False),
        sa.Column("row_count", sa.Integer, server_default="0"),
        sa.Column("duplicate_count", sa.Integer, server_default="0"),
        sa.Column("error_count", sa.Integer, server_default="0"),
        sa.Column("status", sa.String(32), server_default="completed"),
        sa.Column("imported_by", sa.String(120), server_default="unknown"),
        sa.Column("created_at", sa.DateTime),
    )

    op.create_table(
        "benchmark_results",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE")),
        sa.Column("variant_id", sa.String(36), sa.ForeignKey("ssd_variants.id", ondelete="SET NULL"), nullable=True),
        sa.Column("host_id", sa.String(36), sa.ForeignKey("host_systems.id", ondelete="SET NULL"), nullable=True),
        sa.Column("firmware_id", sa.String(36), sa.ForeignKey("firmware_versions.id", ondelete="CASCADE")),
        sa.Column("import_batch_id", sa.String(36), sa.ForeignKey("import_batches.id", ondelete="SET NULL"), nullable=True),
        sa.Column("benchmark_tool", sa.String(64), nullable=False),
        sa.Column("workload_name", sa.String(160), nullable=False),
        sa.Column("parameter_name", sa.String(160), nullable=False),
        sa.Column("metric_category", sa.String(48), server_default="throughput"),
        sa.Column("value", sa.Float, nullable=False),
        sa.Column("unit", sa.String(32), server_default=""),
        sa.Column("direction", sa.String(24), server_default="higher_is_better"),
        sa.Column("run_index", sa.Integer, server_default="1"),
        sa.Column("test_date", sa.String(32), server_default=""),
        sa.Column("temperature_c", sa.Float, nullable=True),
        sa.Column("power_w", sa.Float, nullable=True),
        sa.Column("drive_fill_pct", sa.Float, nullable=True),
        sa.Column("preconditioned", sa.Boolean, nullable=True),
        sa.Column("pcie_link_speed", sa.String(32), nullable=True),
        sa.Column("pcie_link_width", sa.String(16), nullable=True),
        sa.Column("host_power_plan", sa.String(64), nullable=True),
        sa.Column("row_fingerprint", sa.String(64), nullable=False, unique=True),
        sa.Column("raw_metadata", sa.JSON),
        sa.Column("created_at", sa.DateTime),
    )
    op.create_index("ix_results_project_fw", "benchmark_results", ["project_id", "firmware_id"])
    op.create_index("ix_results_tool_workload", "benchmark_results", ["benchmark_tool", "workload_name"])

    op.create_table(
        "analysis_summaries",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE")),
        sa.Column("baseline_fw_id", sa.String(36), nullable=False),
        sa.Column("previous_fw_id", sa.String(36), nullable=False),
        sa.Column("current_fw_id", sa.String(36), nullable=False),
        sa.Column("title", sa.String(200), server_default="Firmware Performance Summary"),
        sa.Column("body_markdown", sa.Text, server_default=""),
        sa.Column("status", sa.String(32), server_default="draft"),
        sa.Column("authored_by", sa.String(120), server_default="system"),
        sa.Column("updated_at", sa.DateTime),
    )

    op.create_table(
        "retest_tickets",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE")),
        sa.Column("firmware_id", sa.String(36), nullable=False),
        sa.Column("benchmark_tool", sa.String(64), nullable=False),
        sa.Column("workload_name", sa.String(160), nullable=False),
        sa.Column("parameter_name", sa.String(160), nullable=False),
        sa.Column("reason", sa.Text, nullable=False),
        sa.Column("priority", sa.String(24), server_default="high"),
        sa.Column("status", sa.String(24), server_default="open"),
        sa.Column("assignee", sa.String(120), server_default="Unassigned"),
        sa.Column("evidence_notes", sa.Text, server_default=""),
        sa.Column("created_at", sa.DateTime),
    )

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_email", sa.String(255), nullable=False),
        sa.Column("action", sa.String(80), nullable=False),
        sa.Column("resource_type", sa.String(64), nullable=False),
        sa.Column("resource_id", sa.String(64), server_default=""),
        sa.Column("project_id", sa.String(36), nullable=True),
        sa.Column("details", sa.JSON),
        sa.Column("ip_address", sa.String(64), server_default=""),
        sa.Column("created_at", sa.DateTime),
    )


def downgrade() -> None:
    for table in [
        "audit_logs",
        "retest_tickets",
        "analysis_summaries",
        "benchmark_results",
        "import_batches",
        "mapping_templates",
        "threshold_rules",
        "firmware_versions",
        "host_systems",
        "ssd_variants",
        "project_members",
        "projects",
        "users",
    ]:
        op.drop_table(table)
