"""Core calculation, 3-way firmware comparison, mismatch detection, and repeatability engine.

Implemented purely with the Python standard library so all unit tests execute
identically in minimal CI environments as well as inside FastAPI + PostgreSQL containers.
"""

from __future__ import annotations

import math
import statistics
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_WARN_PCT = 3.0
DEFAULT_FAIL_PCT = 7.0
DRIVE_FILL_TOLERANCE_PCT = 5.0
REPEATABILITY_CV_WARN_PCT = 5.0


def normalize_direction(direction: Optional[str], parameter_name: str = "", unit: str = "") -> str:
    """Resolve metric optimization direction: higher_is_better or lower_is_better."""
    if direction in ("higher_is_better", "lower_is_better"):
        return direction

    token = f"{parameter_name} {unit}".lower()
    lower_hints = (
        "latency",
        "lat_",
        "qos",
        "power",
        "watt",
        "temp",
        "celsius",
        "°c",
        "ms",
        "us",
        "µs",
        "ns",
        "p99",
        "p999",
        "p99.9",
        "p99.99",
        "access time",
        "response",
        "idle_w",
        "active_w",
        "tail",
        "error",
        "retry",
    )
    if any(hint in token for hint in lower_hints):
        return "lower_is_better"
    return "higher_is_better"


def compute_delta_pct(current: Optional[float], reference: Optional[float]) -> Optional[float]:
    """Compute raw signed percentage change: ((current - reference) / |reference|) * 100."""
    if current is None or reference is None or reference == 0:
        return None
    if not (math.isfinite(current) and math.isfinite(reference)):
        return None
    return round(((current - reference) / abs(reference)) * 100.0, 2)


def compute_signed_health_pct(
    current: Optional[float],
    reference: Optional[float],
    direction: str,
) -> Optional[float]:
    """Return performance change oriented so positive ALWAYS means improvement."""
    raw = compute_delta_pct(current, reference)
    if raw is None:
        return None
    if direction == "lower_is_better":
        return round(-raw, 2)
    return raw


def evaluate_status(
    current: Optional[float],
    reference: Optional[float],
    direction: str,
    warn_pct: float = DEFAULT_WARN_PCT,
    fail_pct: float = DEFAULT_FAIL_PCT,
) -> str:
    """Classify comparison result against threshold percentages."""
    if current is None or reference is None:
        return "missing"
    health = compute_signed_health_pct(current, reference, direction)
    if health is None:
        return "missing"
    if health <= -abs(fail_pct):
        return "fail"
    if health <= -abs(warn_pct):
        return "warning"
    if health >= abs(warn_pct):
        return "improved"
    return "pass"


def compute_repeatability_cv(values: List[float]) -> Optional[float]:
    """Coefficient of variation (%) across repeat runs for repeatability checking."""
    clean = [v for v in values if v is not None and math.isfinite(v)]
    if len(clean) < 2:
        return None
    mean = statistics.fmean(clean)
    if mean == 0:
        return None
    stdev = statistics.stdev(clean)
    return round((stdev / abs(mean)) * 100.0, 2)


def resolve_threshold(
    rules: List[Dict[str, Any]],
    project_id: Optional[str],
    benchmark_tool: str,
    parameter_name: str,
    direction: str,
) -> Tuple[float, float, int, str]:
    """Resolve most-specific threshold rule:
    (project + tool + param) > (project + tool) > (project) > (global + tool + param) > default.
    """
    tool_l = benchmark_tool.lower()
    param_l = parameter_name.lower()

    def score(rule: Dict[str, Any]) -> int:
        r_proj = rule.get("project_id")
        r_tool = (rule.get("benchmark_tool") or "").lower()
        r_param = (rule.get("parameter_name") or "").lower()

        if r_proj and r_proj != project_id:
            return -1
        if r_tool and r_tool != "*" and r_tool != tool_l:
            return -1
        if r_param and r_param != "*" and r_param != param_l:
            return -1

        s = 0
        if r_proj == project_id and project_id is not None:
            s += 100
        if r_tool == tool_l:
            s += 20
        if r_param == param_l:
            s += 10
        return s

    best_rule = None
    best_score = -1
    for r in rules:
        sc = score(r)
        if sc > best_score:
            best_score = sc
            best_rule = r

    if best_rule:
        return (
            float(best_rule.get("warn_pct", DEFAULT_WARN_PCT)),
            float(best_rule.get("fail_pct", DEFAULT_FAIL_PCT)),
            int(best_rule.get("min_repeat_runs", 3)),
            best_rule.get("direction") or direction,
        )
    return DEFAULT_WARN_PCT, DEFAULT_FAIL_PCT, 3, direction


def detect_configuration_mismatches(records: Dict[str, Optional[Dict[str, Any]]]) -> List[str]:
    """Detect mismatched SSD variant, host platform, PCIe link, power plan, preconditioning, or fill."""
    present = [(label, rec) for label, rec in records.items() if rec is not None]
    if len(present) < 2:
        return []

    mismatches: List[str] = []

    def check_field(key: str, display: str) -> None:
        seen: Dict[str, List[str]] = {}
        for label, rec in present:
            val = rec.get(key)
            if val is None or val == "":
                continue
            sval = str(val)
            seen.setdefault(sval, []).append(label)
        if len(seen) > 1:
            detail = ", ".join(f"{lbl}={val}" for val, lbls in seen.items() for lbl in lbls)
            mismatches.append(f"{display} mismatch ({detail})")

    check_field("variant_id", "SSD configuration")
    check_field("host_id", "Host platform")
    check_field("pcie_link_speed", "PCIe speed")
    check_field("pcie_link_width", "PCIe width")
    check_field("host_power_plan", "Power plan")
    check_field("preconditioned", "Preconditioning")

    fills = [(label, rec.get("drive_fill_pct")) for label, rec in present if rec.get("drive_fill_pct") is not None]
    if len(fills) >= 2:
        vals = [float(f[1]) for f in fills]
        if max(vals) - min(vals) > DRIVE_FILL_TOLERANCE_PCT:
            detail = ", ".join(f"{lbl}={val:.0f}%" for lbl, val in fills)
            mismatches.append(f"Drive fill mismatch ({detail})")

    return mismatches


def aggregate_measurement_group(rows: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Aggregate repeat runs for one (firmware, benchmark, workload, parameter)."""
    if not rows:
        return None
    values = [float(r["value"]) for r in rows if r.get("value") is not None]
    if not values:
        return None
    temps = [float(r["temperature_c"]) for r in rows if r.get("temperature_c") is not None]
    powers = [float(r["power_w"]) for r in rows if r.get("power_w") is not None]
    fills = [float(r["drive_fill_pct"]) for r in rows if r.get("drive_fill_pct") is not None]
    sample = rows[0]

    return {
        "mean": round(statistics.fmean(values), 3),
        "min": round(min(values), 3),
        "max": round(max(values), 3),
        "median": round(statistics.median(values), 3),
        "cv_pct": compute_repeatability_cv(values),
        "run_count": len(values),
        "unit": sample.get("unit", ""),
        "direction": normalize_direction(
            sample.get("direction"),
            sample.get("parameter_name", ""),
            sample.get("unit", ""),
        ),
        "metric_category": sample.get("metric_category", "throughput"),
        "variant_id": sample.get("variant_id"),
        "host_id": sample.get("host_id"),
        "pcie_link_speed": sample.get("pcie_link_speed"),
        "pcie_link_width": sample.get("pcie_link_width"),
        "host_power_plan": sample.get("host_power_plan"),
        "preconditioned": sample.get("preconditioned"),
        "temperature_c": round(statistics.fmean(temps), 1) if temps else None,
        "power_w": round(statistics.fmean(powers), 2) if powers else None,
        "drive_fill_pct": round(statistics.fmean(fills), 1) if fills else None,
        "latest_test_date": max((str(r.get("test_date", "")) for r in rows), default=""),
    }


def compare_three_firmwares(
    measurements: List[Dict[str, Any]],
    baseline_fw_id: str,
    previous_fw_id: str,
    current_fw_id: str,
    threshold_rules: Optional[List[Dict[str, Any]]] = None,
    project_id: Optional[str] = None,
    require_matching_config: bool = False,
) -> Dict[str, Any]:
    """Compare baseline, previous, and current firmware across all matching workloads/parameters."""
    rules = threshold_rules or []
    grouped: Dict[Tuple[str, str, str], Dict[str, List[Dict[str, Any]]]] = {}

    fw_set = {baseline_fw_id, previous_fw_id, current_fw_id}
    for row in measurements:
        if project_id and row.get("project_id") != project_id:
            continue
        fw_id = row.get("firmware_id")
        if fw_id not in fw_set:
            continue
        key = (
            str(row.get("benchmark_tool", "Custom")),
            str(row.get("workload_name", "Default")),
            str(row.get("parameter_name", "Metric")),
        )
        grouped.setdefault(key, {}).setdefault(fw_id, []).append(row)

    rows_out: List[Dict[str, Any]] = []
    counts = {"pass": 0, "warning": 0, "fail": 0, "improved": 0, "missing": 0, "mismatched": 0}

    for (tool, workload, param), by_fw in sorted(grouped.items()):
        base_agg = aggregate_measurement_group(by_fw.get(baseline_fw_id, []))
        prev_agg = aggregate_measurement_group(by_fw.get(previous_fw_id, []))
        curr_agg = aggregate_measurement_group(by_fw.get(current_fw_id, []))

        ref_meta = curr_agg or prev_agg or base_agg
        if not ref_meta:
            continue

        warn_pct, fail_pct, min_runs, resolved_dir = resolve_threshold(
            rules, project_id, tool, param, ref_meta["direction"]
        )

        mismatches = detect_configuration_mismatches(
            {
                "baseline": base_agg,
                "previous": prev_agg,
                "current": curr_agg,
            }
        )
        if mismatches:
            counts["mismatched"] += 1

        if require_matching_config and mismatches:
            continue

        base_val = base_agg["mean"] if base_agg else None
        prev_val = prev_agg["mean"] if prev_agg else None
        curr_val = curr_agg["mean"] if curr_agg else None

        delta_vs_base = compute_delta_pct(curr_val, base_val)
        delta_vs_prev = compute_delta_pct(curr_val, prev_val)
        health_vs_base = compute_signed_health_pct(curr_val, base_val, resolved_dir)
        health_vs_prev = compute_signed_health_pct(curr_val, prev_val, resolved_dir)

        status_vs_base = evaluate_status(curr_val, base_val, resolved_dir, warn_pct, fail_pct)
        status_vs_prev = evaluate_status(curr_val, prev_val, resolved_dir, warn_pct, fail_pct)

        # Primary status tracks baseline unless baseline is missing, then previous
        primary_status = status_vs_base if status_vs_base != "missing" else status_vs_prev
        counts[primary_status] = counts.get(primary_status, 0) + 1

        temp_delta_vs_base = None
        if curr_agg and base_agg and curr_agg["temperature_c"] is not None and base_agg["temperature_c"] is not None:
            temp_delta_vs_base = round(curr_agg["temperature_c"] - base_agg["temperature_c"], 1)

        power_delta_vs_base = None
        if curr_agg and base_agg and curr_agg["power_w"] is not None and base_agg["power_w"] is not None:
            power_delta_vs_base = round(curr_agg["power_w"] - base_agg["power_w"], 2)

        rows_out.append(
            {
                "benchmark_tool": tool,
                "workload_name": workload,
                "parameter_name": param,
                "metric_category": ref_meta["metric_category"],
                "unit": ref_meta["unit"],
                "direction": resolved_dir,
                "warn_pct": warn_pct,
                "fail_pct": fail_pct,
                "min_repeat_runs": min_runs,
                "baseline": base_agg,
                "previous": prev_agg,
                "current": curr_agg,
                "delta_vs_baseline_pct": delta_vs_base,
                "delta_vs_previous_pct": delta_vs_prev,
                "health_vs_baseline_pct": health_vs_base,
                "health_vs_previous_pct": health_vs_prev,
                "status_vs_baseline": status_vs_base,
                "status_vs_previous": status_vs_prev,
                "primary_status": primary_status,
                "config_mismatches": mismatches,
                "temp_delta_c": temp_delta_vs_base,
                "power_delta_w": power_delta_vs_base,
            }
        )

    total_evaluated = counts["pass"] + counts["warning"] + counts["fail"] + counts["improved"]
    coverage_pct = round((total_evaluated / len(rows_out)) * 100.0, 1) if rows_out else 0.0

    # Sort top improvements and degradations by health_vs_baseline_pct
    ranked = [r for r in rows_out if r["health_vs_baseline_pct"] is not None]
    top_degradations = sorted(ranked, key=lambda r: r["health_vs_baseline_pct"])[:10]
    top_improvements = sorted(ranked, key=lambda r: r["health_vs_baseline_pct"], reverse=True)[:10]

    return {
        "rows": rows_out,
        "summary": {
            "total_metrics": len(rows_out),
            "evaluated_metrics": total_evaluated,
            "coverage_pct": coverage_pct,
            "pass_count": counts["pass"],
            "improved_count": counts["improved"],
            "warning_count": counts["warning"],
            "fail_count": counts["fail"],
            "missing_count": counts["missing"],
            "mismatched_count": counts["mismatched"],
        },
        "top_degradations": [r for r in top_degradations if r["health_vs_baseline_pct"] < 0],
        "top_improvements": [r for r in top_improvements if r["health_vs_baseline_pct"] > 0],
    }
