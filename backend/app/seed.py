"""Synthetic SSD validation seed script (safe, realistic, non-confidential data)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from .engine.parsers import compute_row_fingerprint
from .models import (
    AuditLog,
    BenchmarkResult,
    FirmwareVersion,
    HostSystem,
    MappingTemplate,
    Project,
    RetestTicket,
    SSDVariant,
    ThresholdRule,
    User,
)


def seed_database(db: Session) -> None:
    if db.query(Project).count() > 0:
        return

    # Users (RBAC showcase)
    users = [
        User(email="elena.vance@company.internal", full_name="Elena Vance", role="admin"),
        User(email="marcus.chen@company.internal", full_name="Marcus Chen", role="engineer"),
        User(email="priya.nair@company.internal", full_name="Priya Nair", role="reviewer"),
        User(email="alex.kim@company.internal", full_name="Alex Kim", role="viewer"),
    ]
    db.add_all(users)
    db.flush()

    # Host platforms
    h_gen5 = HostSystem(
        name="Lab-Bench-G5-01",
        cpu="AMD EPYC 9354P 32-Core",
        chipset="SP5 Genoa",
        memory="128GB DDR5-4800 ECC",
        os_version="Ubuntu 24.04 LTS",
        kernel="6.8.0-49-generic",
        nvme_driver="nvme 2.0 in-kernel",
        pcie_slot="CPU Direct PCIe Gen5 x4",
        bios_version="v3.14",
        power_plan="Performance",
        cooling_profile="Controlled 25C Lab Airflow (120 LFM)",
    )
    h_gen4 = HostSystem(
        name="Client-Rig-G4-02",
        cpu="Intel Core Ultra 9 285K",
        chipset="Z890",
        memory="64GB DDR5-6000",
        os_version="Windows 11 Pro 24H2",
        kernel="NT 10.0.26100",
        nvme_driver="stornvme.sys",
        pcie_slot="M2_1 CPU Direct Gen4 x4",
        bios_version="1.22",
        power_plan="High Performance",
        cooling_profile="Passive Heatsink 23C Ambient",
    )
    db.add_all([h_gen5, h_gen4])
    db.flush()

    # Flagship Project: Apex Gen5 Enterprise E3.S
    p1 = Project(
        name="Apex Gen5 E3.S Enterprise",
        code="APX-G5-E3S",
        description="PCIe Gen5 x4 NVMe 2.0 dual-port data center SSD validation across steady-state FIO, CrystalDiskMark, DiskSpd, and Iometer suites.",
        status="active",
        owner_name="Elena Vance",
    )
    p2 = Project(
        name="Nova Gen4 M.2 Client",
        code="NVA-G4-M2",
        description="Low-power client M.2 2280 Gen4 NVMe validation targeting PCMark 10, AS SSD, and ATTO responsiveness.",
        status="active",
        owner_name="Marcus Chen",
    )
    db.add_all([p1, p2])
    db.flush()

    v1 = SSDVariant(
        project_id=p1.id, model_name="APX500-E3S-7680", capacity_gb=7680,
        interface="PCIe Gen5 x4 NVMe 2.0", form_factor="E3.S 1T",
        nand_type="BiCS8 3D TLC", controller="Titan-G5-16ch", power_profile="25W Active",
    )
    v2 = SSDVariant(
        project_id=p2.id, model_name="NVA400-M2-2048", capacity_gb=2048,
        interface="PCIe Gen4 x4 NVMe 1.4", form_factor="M.2 2280",
        nand_type="3D TLC 232L", controller="Pulse-G4-8ch", power_profile="6.8W Active",
    )
    db.add_all([v1, v2])
    db.flush()

    fw_base = FirmwareVersion(project_id=p1.id, version="FW-5.2.0-GA", role="baseline", release_date="2026-10-12", changelog="Approved Gen5 GA baseline.", is_approved=True, approved_by="Priya Nair")
    fw_prev = FirmwareVersion(project_id=p1.id, version="FW-5.3.1-RC2", role="previous", release_date="2026-11-28", changelog="Optimized read prefetch and SLC folding.", is_approved=False)
    fw_curr = FirmwareVersion(project_id=p1.id, version="FW-5.4.0-RC1", role="current", release_date="2026-12-22", changelog="Updated FTL wear-leveling, thermal trip curve, and NVMe async event handling.", is_approved=False)

    fw2_base = FirmwareVersion(project_id=p2.id, version="FW-2.8.0-GA", role="baseline", release_date="2026-09-30", changelog="Approved client baseline.", is_approved=True, approved_by="Priya Nair")
    fw2_prev = FirmwareVersion(project_id=p2.id, version="FW-2.9.0-BETA", role="previous", release_date="2026-11-15", changelog="APST latency tuning.", is_approved=False)
    fw2_curr = FirmwareVersion(project_id=p2.id, version="FW-2.9.4-RC1", role="current", release_date="2026-12-19", changelog="DRAM-less HMB allocation update.", is_approved=False)
    db.add_all([fw_base, fw_prev, fw_curr, fw2_base, fw2_prev, fw2_curr])
    db.flush()

    # Thresholds
    db.add_all([
        ThresholdRule(project_id=p1.id, benchmark_tool="*", parameter_name="*", direction="higher_is_better", warn_pct=3.0, fail_pct=7.0, min_repeat_runs=3, notes="Default enterprise gate"),
        ThresholdRule(project_id=p1.id, benchmark_tool="FIO", parameter_name="clat_p99", direction="lower_is_better", warn_pct=5.0, fail_pct=10.0, min_repeat_runs=3, notes="Tight tail latency gate"),
    ])

    # Sample metrics matrix for Project 1
    specs = [
        ("CrystalDiskMark", "SEQ1MQ8T1", "Read Throughput", "throughput", "MB/s", "higher_is_better", 14200, 14380, 14610, 48.0, 49.0, 50.2, 11.4, 11.5, 11.8),
        ("CrystalDiskMark", "SEQ1MQ8T1", "Write Throughput", "throughput", "MB/s", "higher_is_better", 12150, 11920, 10980, 54.0, 56.5, 63.8, 15.2, 15.1, 14.3),
        ("CrystalDiskMark", "RND4KQ32T16", "Read IOPS", "iops", "IOPS", "higher_is_better", 2420000, 2490000, 2560000, 52.1, 53.0, 53.4, 13.8, 13.9, 14.1),
        ("FIO", "randwrite_4k_qd64", "write_iops", "iops", "IOPS", "higher_is_better", 525000, 512000, 471000, 57.0, 58.2, 65.4, 18.2, 18.0, 16.4),
        ("FIO", "randread_4k_qd64", "clat_p99", "latency", "us", "lower_is_better", 118.0, 116.5, 134.2, 51.0, 51.5, 52.0, 12.1, 12.2, 12.3),
        ("DiskSpd", "4k_70r_30w_qd32", "Avg Latency", "latency", "ms", "lower_is_better", 0.172, 0.168, 0.176, 54.2, 54.4, 54.8, 13.2, 13.3, 13.4),
        ("Iometer", "OLTP_8k_67r", "I/Os per Second", "iops", "IOPS", "higher_is_better", 412000, 424000, 439000, 56.0, 56.5, 56.8, 14.9, 15.0, 15.2),
        ("IOzone", "16GB_reclen128k", "Random Read", "throughput", "MB/s", "higher_is_better", 7820, 7910, 8110, 49.0, 49.2, 49.4, 10.6, 10.7, 10.9),
    ]

    for tool, wl, param, cat, unit, direction, b, p, c, tb, tp, tc, pb, pp, pc in specs:
        for fw_obj, base_val, temp_val, pwr_val, dt_str in [
            (fw_base, b, tb, pb, "2026-10-15"),
            (fw_prev, p, tp, pp, "2026-12-01"),
            (fw_curr, c, tc, pc, "2026-12-24"),
        ]:
            for run_idx, factor in [(1, 0.996), (2, 1.0), (3, 1.004)]:
                val = round(base_val * factor, 3)
                fp = compute_row_fingerprint(p1.id, fw_obj.id, tool, wl, param, val, run_idx, dt_str)
                db.add(
                    BenchmarkResult(
                        project_id=p1.id,
                        variant_id=v1.id,
                        host_id=h_gen5.id,
                        firmware_id=fw_obj.id,
                        benchmark_tool=tool,
                        workload_name=wl,
                        parameter_name=param,
                        metric_category=cat,
                        value=val,
                        unit=unit,
                        direction=direction,
                        run_index=run_idx,
                        test_date=dt_str,
                        temperature_c=temp_val,
                        power_w=pwr_val,
                        drive_fill_pct=80.0 if tool in ("FIO", "Iometer") else 10.0,
                        preconditioned=tool in ("FIO", "Iometer"),
                        pcie_link_speed="Gen5",
                        pcie_link_width="x4",
                        host_power_plan="Performance",
                        row_fingerprint=fp,
                    )
                )

    db.add(
        MappingTemplate(
            name="Internal Lab Thermal CSV v2",
            tool_name="Custom",
            column_map={"workload_name": "profile", "parameter_name": "metric", "value": "measured", "unit": "units", "temperature_c": "temp_c", "power_w": "watts"},
            created_by="marcus.chen@company.internal",
        )
    )
    db.add(
        RetestTicket(
            project_id=p1.id,
            firmware_id=fw_curr.id,
            benchmark_tool="CrystalDiskMark",
            workload_name="SEQ1MQ8T1",
            parameter_name="Write Throughput",
            reason="Write throughput dropped -9.63% vs baseline with +9.8°C temperature delta.",
            priority="critical",
            status="open",
            assignee="Marcus Chen",
            evidence_notes="Verify thermal trip curve changes introduced in FW-5.4.0-RC1.",
        )
    )
    db.add(
        AuditLog(
            user_email="elena.vance@company.internal",
            action="seed.initialized",
            resource_type="system",
            details={"projects_seeded": 2, "mode": "synthetic"},
        )
    )
    db.commit()
