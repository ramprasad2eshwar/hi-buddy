"""Multi-format benchmark report parser, auto-detector, column mapper, validator,
and SHA-256 duplicate fingerprint generator.

Supports: CrystalDiskMark, PCMark 10, IOzone, FIO, AS SSD, ATTO, DiskSpd, Iometer, Custom.
Uses Pandas/OpenPyXL when available in production Docker images and falls back to
Python stdlib csv module for zero-dependency test execution.
"""

from __future__ import annotations

import csv
import hashlib
import io
import re
from typing import Any, Dict, List, Optional, Tuple

from .calculations import normalize_direction

try:
    import pandas as pd  # type: ignore

    HAS_PANDAS = True
except Exception:
    HAS_PANDAS = False


KNOWN_TOOLS = [
    "CrystalDiskMark",
    "PCMark 10",
    "IOzone",
    "FIO",
    "AS SSD",
    "ATTO",
    "DiskSpd",
    "Iometer",
    "Custom",
]

TOOL_SIGNATURES: Dict[str, List[str]] = {
    "CrystalDiskMark": ["seq1mq8t1", "seq1mq1t1", "rnd4kq32t1", "rnd4kq1t1", "cdm", "mb/s"],
    "PCMark 10": ["pcmark", "storage score", "bandwidth", "average access time", "full system drive"],
    "IOzone": ["iozone", "kbytes", "reclen", "random read", "random write", "reread", "rewrite"],
    "FIO": ["fio", "jobname", "read_bw", "write_bw", "read_iops", "write_iops", "clat_p99", "slat"],
    "AS SSD": ["as ssd", "4k-64thrd", "acc.time", "score_read", "score_write", "overall score"],
    "ATTO": ["atto", "transfer size", "io size", "write (mb/s)", "read (mb/s)"],
    "DiskSpd": ["diskspd", "bytes/s", "i/os", "totalio", "avg latency", "99th percentile"],
    "Iometer": ["iometer", "access specification", "i/os per second", "mbps", "max response"],
}

SAMPLE_TEMPLATES: Dict[str, List[Dict[str, str]]] = {
    "CrystalDiskMark": [
        {
            "workload_name": "SEQ1MQ8T1",
            "parameter_name": "Read Throughput",
            "value": "14250.4",
            "unit": "MB/s",
            "direction": "higher_is_better",
            "metric_category": "throughput",
            "temperature_c": "48.2",
            "power_w": "8.4",
            "drive_fill_pct": "10",
            "preconditioned": "true",
            "pcie_link_speed": "Gen5",
            "pcie_link_width": "x4",
            "host_power_plan": "High Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        },
        {
            "workload_name": "RND4KQ32T16",
            "parameter_name": "Read IOPS",
            "value": "2480000",
            "unit": "IOPS",
            "direction": "higher_is_better",
            "metric_category": "iops",
            "temperature_c": "56.1",
            "power_w": "11.2",
            "drive_fill_pct": "10",
            "preconditioned": "true",
            "pcie_link_speed": "Gen5",
            "pcie_link_width": "x4",
            "host_power_plan": "High Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        },
    ],
    "PCMark 10": [
        {
            "workload_name": "Full System Drive Benchmark",
            "parameter_name": "Storage Score",
            "value": "4180",
            "unit": "score",
            "direction": "higher_is_better",
            "metric_category": "score",
            "temperature_c": "44.0",
            "power_w": "6.1",
            "drive_fill_pct": "25",
            "preconditioned": "false",
            "pcie_link_speed": "Gen5",
            "pcie_link_width": "x4",
            "host_power_plan": "Balanced",
            "run_index": "1",
            "test_date": "2026-12-20",
        }
    ],
    "FIO": [
        {
            "jobname": "randread_4k_qd64",
            "parameter_name": "clat_p99",
            "value": "112.5",
            "unit": "us",
            "direction": "lower_is_better",
            "metric_category": "latency",
            "temperature_c": "58.4",
            "power_w": "12.8",
            "drive_fill_pct": "100",
            "preconditioned": "true",
            "pcie_link_speed": "Gen5",
            "pcie_link_width": "x4",
            "host_power_plan": "Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        }
    ],
    "IOzone": [
        {
            "workload_name": "16GB_reclen128k",
            "parameter_name": "Random Read",
            "value": "6420.0",
            "unit": "MB/s",
            "direction": "higher_is_better",
            "metric_category": "throughput",
            "temperature_c": "52.0",
            "power_w": "9.1",
            "drive_fill_pct": "50",
            "preconditioned": "true",
            "pcie_link_speed": "Gen4",
            "pcie_link_width": "x4",
            "host_power_plan": "Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        }
    ],
    "AS SSD": [
        {
            "workload_name": "4K-64Thrd",
            "parameter_name": "Read Score",
            "value": "5940",
            "unit": "score",
            "direction": "higher_is_better",
            "metric_category": "score",
            "temperature_c": "45.5",
            "power_w": "5.8",
            "drive_fill_pct": "15",
            "preconditioned": "false",
            "pcie_link_speed": "Gen4",
            "pcie_link_width": "x4",
            "host_power_plan": "High Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        }
    ],
    "ATTO": [
        {
            "workload_name": "IO Size 64KB",
            "parameter_name": "Write Throughput",
            "value": "6810.2",
            "unit": "MB/s",
            "direction": "higher_is_better",
            "metric_category": "throughput",
            "temperature_c": "47.3",
            "power_w": "7.5",
            "drive_fill_pct": "10",
            "preconditioned": "false",
            "pcie_link_speed": "Gen4",
            "pcie_link_width": "x4",
            "host_power_plan": "High Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        }
    ],
    "DiskSpd": [
        {
            "workload_name": "4k_70r_30w_qd32",
            "parameter_name": "Avg Latency",
            "value": "0.184",
            "unit": "ms",
            "direction": "lower_is_better",
            "metric_category": "latency",
            "temperature_c": "55.0",
            "power_w": "10.6",
            "drive_fill_pct": "80",
            "preconditioned": "true",
            "pcie_link_speed": "Gen5",
            "pcie_link_width": "x4",
            "host_power_plan": "High Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        }
    ],
    "Iometer": [
        {
            "workload_name": "OLTP_8k_67r",
            "parameter_name": "I/Os per Second",
            "value": "412000",
            "unit": "IOPS",
            "direction": "higher_is_better",
            "metric_category": "iops",
            "temperature_c": "59.8",
            "power_w": "13.1",
            "drive_fill_pct": "100",
            "preconditioned": "true",
            "pcie_link_speed": "Gen5",
            "pcie_link_width": "x4",
            "host_power_plan": "Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        }
    ],
    "Custom": [
        {
            "workload_name": "Custom_Sustained_Write",
            "parameter_name": "Steady State BW",
            "value": "3120.5",
            "unit": "MB/s",
            "direction": "higher_is_better",
            "metric_category": "throughput",
            "temperature_c": "61.2",
            "power_w": "14.2",
            "drive_fill_pct": "100",
            "preconditioned": "true",
            "pcie_link_speed": "Gen5",
            "pcie_link_width": "x4",
            "host_power_plan": "Performance",
            "run_index": "1",
            "test_date": "2026-12-20",
        }
    ],
}


def compute_file_hash(raw_bytes: bytes) -> str:
    return hashlib.sha256(raw_bytes).hexdigest()


def compute_row_fingerprint(
    project_id: str,
    firmware_id: str,
    benchmark_tool: str,
    workload_name: str,
    parameter_name: str,
    value: float,
    run_index: int,
    test_date: str,
) -> str:
    payload = (
        f"{project_id}|{firmware_id}|{benchmark_tool.strip().lower()}|"
        f"{workload_name.strip().lower()}|{parameter_name.strip().lower()}|"
        f"{value:.6f}|{run_index}|{test_date.strip()}"
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def detect_tool_format(headers: List[str], filename: str = "", sample_rows: Optional[List[Dict[str, Any]]] = None) -> Tuple[str, float]:
    """Automatically recognize benchmark tool format from headers, filename, and cell tokens."""
    haystack = " ".join(headers).lower() + " " + filename.lower()
    if sample_rows:
        for row in sample_rows[:5]:
            haystack += " " + " ".join(str(v) for v in row.values() if v is not None).lower()

    best_tool = "Custom"
    best_score = 0
    for tool, tokens in TOOL_SIGNATURES.items():
        hits = sum(1 for tok in tokens if tok in haystack)
        if tool.lower() in filename.lower():
            hits += 3
        if hits > best_score:
            best_score = hits
            best_tool = tool

    confidence = min(0.99, round(0.45 + best_score * 0.14, 2)) if best_score > 0 else 0.25
    return best_tool, confidence


def read_tabular_bytes(raw_bytes: bytes, filename: str) -> Tuple[List[str], List[Dict[str, Any]]]:
    """Parse CSV, TSV, or Excel (.xlsx/.xls) bytes into (headers, row_dicts)."""
    lower = filename.lower()
    if lower.endswith((".xlsx", ".xls")):
        if not HAS_PANDAS:
            raise RuntimeError("Pandas and OpenPyXL are required to parse Excel files on the server.")
        df = pd.read_excel(io.BytesIO(raw_bytes))
        df = df.where(pd.notnull(df), None)
        headers = [str(c).strip() for c in df.columns]
        rows = [{str(k).strip(): v for k, v in rec.items()} for rec in df.to_dict(orient="records")]
        return headers, rows

    text = raw_bytes.decode("utf-8-sig", errors="replace")
    delimiter = "\t" if lower.endswith(".tsv") else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    headers = [h.strip() for h in (reader.fieldnames or [])]
    rows = [{k.strip(): v for k, v in row.items() if k is not None} for row in reader]
    return headers, rows


def infer_default_column_map(headers: List[str]) -> Dict[str, Optional[str]]:
    """Suggest canonical column mappings from arbitrary header names."""
    norm = {re.sub(r"[^a-z0-9]", "", h.lower()): h for h in headers}

    def pick(candidates: List[str]) -> Optional[str]:
        for c in candidates:
            if c in norm:
                return norm[c]
        for key, orig in norm.items():
            if any(c in key for c in candidates):
                return orig
        return None

    return {
        "workload_name": pick(["workloadname", "workload", "jobname", "accessspecification", "test", "profile", "transfersize", "iosize"]),
        "parameter_name": pick(["parametername", "parameter", "metric", "measure", "name"]),
        "value": pick(["value", "result", "score", "throughput", "bandwidth", "iops", "latency", "mbps"]),
        "unit": pick(["unit", "units"]),
        "direction": pick(["direction", "better", "optimization"]),
        "metric_category": pick(["metriccategory", "category", "type"]),
        "temperature_c": pick(["temperaturec", "temperature", "tempc", "temp"]),
        "power_w": pick(["powerw", "power", "watts", "watt"]),
        "drive_fill_pct": pick(["drivefillpct", "drivefill", "fillpct", "fill"]),
        "preconditioned": pick(["preconditioned", "precondition", "steadystate"]),
        "pcie_link_speed": pick(["pcielinkspeed", "pciespeed", "pciegen"]),
        "pcie_link_width": pick(["pcielinkwidth", "pciewidth", "lanes"]),
        "host_power_plan": pick(["hostpowerplan", "powerplan", "governor"]),
        "run_index": pick(["runindex", "run", "iteration", "repeat"]),
        "test_date": pick(["testdate", "date", "timestamp"]),
    }


def _parse_bool(val: Any) -> Optional[bool]:
    if val is None or val == "":
        return None
    s = str(val).strip().lower()
    if s in ("true", "1", "yes", "y"):
        return True
    if s in ("false", "0", "no", "n"):
        return False
    return None


def _parse_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    if isinstance(val, (int, float)):
        return float(val)
    cleaned = str(val).replace(",", "").strip()
    try:
        return float(cleaned)
    except ValueError:
        return None


def normalize_and_validate_rows(
    raw_rows: List[Dict[str, Any]],
    column_map: Dict[str, Optional[str]],
    project_id: str,
    firmware_id: str,
    benchmark_tool: str,
    existing_fingerprints: Optional[set[str]] = None,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], int]:
    """Validate rows, map fields, infer direction, and filter duplicates."""
    seen = set(existing_fingerprints or set())
    valid: List[Dict[str, Any]] = []
    errors: List[Dict[str, Any]] = []
    duplicates = 0

    for idx, row in enumerate(raw_rows, start=1):
        def get_col(field: str) -> Any:
            src = column_map.get(field)
            return row.get(src) if src else None

        workload = str(get_col("workload_name") or "").strip() or "Default Workload"
        param = str(get_col("parameter_name") or "").strip()
        raw_val = get_col("value")
        value = _parse_float(raw_val)

        if not param:
            errors.append({"row": idx, "error": "Missing parameter/metric name"})
            continue
        if value is None:
            errors.append({"row": idx, "error": f"Invalid numeric value '{raw_val}' for '{param}'"})
            continue

        unit = str(get_col("unit") or "").strip() or "unit"
        direction = normalize_direction(str(get_col("direction") or "").strip() or None, param, unit)
        run_index_val = _parse_float(get_col("run_index"))
        run_index = int(run_index_val) if run_index_val is not None and run_index_val >= 1 else 1
        test_date = str(get_col("test_date") or "2026-12-20").strip()

        fingerprint = compute_row_fingerprint(
            project_id=project_id,
            firmware_id=firmware_id,
            benchmark_tool=benchmark_tool,
            workload_name=workload,
            parameter_name=param,
            value=value,
            run_index=run_index,
            test_date=test_date,
        )
        if fingerprint in seen:
            duplicates += 1
            continue
        seen.add(fingerprint)

        category = str(get_col("metric_category") or "").strip().lower()
        if not category:
            token = f"{param} {unit}".lower()
            if "iops" in token:
                category = "iops"
            elif any(k in token for k in ("lat", "us", "µs", "ms", "p99", "access")):
                category = "latency"
            elif "score" in token:
                category = "score"
            elif any(k in token for k in ("temp", "°c", "celsius")):
                category = "temperature"
            elif any(k in token for k in ("power", "watt")):
                category = "power"
            else:
                category = "throughput"

        valid.append(
            {
                "benchmark_tool": benchmark_tool,
                "workload_name": workload,
                "parameter_name": param,
                "metric_category": category,
                "value": value,
                "unit": unit,
                "direction": direction,
                "temperature_c": _parse_float(get_col("temperature_c")),
                "power_w": _parse_float(get_col("power_w")),
                "drive_fill_pct": _parse_float(get_col("drive_fill_pct")),
                "preconditioned": _parse_bool(get_col("preconditioned")),
                "pcie_link_speed": str(get_col("pcie_link_speed")).strip() if get_col("pcie_link_speed") else None,
                "pcie_link_width": str(get_col("pcie_link_width")).strip() if get_col("pcie_link_width") else None,
                "host_power_plan": str(get_col("host_power_plan")).strip() if get_col("host_power_plan") else None,
                "run_index": run_index,
                "test_date": test_date,
                "row_fingerprint": fingerprint,
                "raw_metadata": row,
            }
        )

    return valid, errors, duplicates


def generate_sample_csv(tool_name: str) -> str:
    rows = SAMPLE_TEMPLATES.get(tool_name, SAMPLE_TEMPLATES["Custom"])
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue()
