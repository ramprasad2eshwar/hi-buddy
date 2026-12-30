"""Evidence-based, deterministic Intelligent Performance Analysis Engine.

STRICT PRIVACY GUARANTEE: Runs 100% locally inside the private cloud.
Zero calls to external services or public AI APIs.
STRICT EVIDENCE GUARANTEE: Never invents root causes or missing measurements.
"""

from __future__ import annotations

from typing import Any, Dict, List

from .calculations import REPEATABILITY_CV_WARN_PCT


def analyze_regressions(
    comparison: Dict[str, Any],
    project_name: str,
    baseline_fw: str,
    previous_fw: str,
    current_fw: str,
) -> Dict[str, Any]:
    """Generate evidence-grounded findings, investigation checklists, retests, and markdown summary."""
    rows: List[Dict[str, Any]] = comparison.get("rows", [])
    summary = comparison.get("summary", {})

    findings: List[Dict[str, Any]] = []
    missing_telemetry_notes: List[str] = []

    for row in rows:
        status = row.get("primary_status")
        if status not in ("fail", "warning"):
            continue

        evidence: List[str] = []
        possible_causes: List[str] = []
        investigation_steps: List[str] = []
        recommended_retests: List[str] = []
        missing_measurements: List[str] = []

        curr = row.get("current") or {}
        base = row.get("baseline") or {}
        mismatches = row.get("config_mismatches") or []

        if mismatches:
            evidence.extend(mismatches)
            possible_causes.append("Observed configuration or test-condition mismatch between firmware runs.")
            investigation_steps.append("Normalize host platform, PCIe link negotiation, power plan, and preconditioning before judging firmware code.")
            recommended_retests.append(f"Re-run {row['benchmark_tool']} / {row['workload_name']} with strictly matched hardware & BIOS settings.")

        temp_delta = row.get("temp_delta_c")
        if curr.get("temperature_c") is None or base.get("temperature_c") is None:
            missing_measurements.append("Drive temperature not recorded on both baseline and current runs; cannot rule in/out thermal throttling.")
        elif temp_delta is not None and temp_delta >= 5.0:
            evidence.append(f"Measured temperature +{temp_delta:.1f}°C vs baseline ({base['temperature_c']:.1f}°C → {curr['temperature_c']:.1f}°C).")
            possible_causes.append("Elevated operating temperature may correlate with thermal throttling or higher leakage power.")
            investigation_steps.append("Inspect SMART composite/sensor logs and throttle event counters during the peak workload window.")
            recommended_retests.append(f"Re-run {row['workload_name']} under controlled airflow and capture 1 Hz thermal telemetry.")

        power_delta = row.get("power_delta_w")
        if curr.get("power_w") is None or base.get("power_w") is None:
            missing_measurements.append("Active power draw not recorded on both runs; cannot assess power-limit clamping.")
        elif power_delta is not None and abs(power_delta) >= 1.5:
            evidence.append(f"Measured power delta {power_delta:+.2f}W vs baseline ({base['power_w']:.2f}W → {curr['power_w']:.2f}W).")
            if power_delta < 0 and row["metric_category"] in ("throughput", "iops", "score"):
                possible_causes.append("Lower observed power alongside lower performance may indicate power budget clamping or ASPM/APST change.")
                investigation_steps.append("Verify firmware power-state transitions (PS0-PS4), TDP cap, and host power plan.")

        curr_cv = curr.get("cv_pct")
        curr_runs = curr.get("run_count", 0)
        if curr_runs < row.get("min_repeat_runs", 3):
            evidence.append(f"Only {curr_runs} repeat run(s) recorded (policy minimum: {row.get('min_repeat_runs', 3)}).")
            recommended_retests.append(f"Collect at least {row.get('min_repeat_runs', 3)} back-to-back runs to verify statistical repeatability.")
        if curr_cv is not None and curr_cv >= REPEATABILITY_CV_WARN_PCT:
            evidence.append(f"High run-to-run variance observed (CV = {curr_cv:.2f}% across {curr_runs} runs).")
            possible_causes.append("Elevated measurement variance suggests background GC, thermal drift, or host noise.")
            investigation_steps.append("Review individual run trend order to detect progressive drop-off or outlier runs.")

        if not mismatches and not possible_causes:
            possible_causes.append(
                "No configuration, thermal, power, or repeatability anomaly detected in measured metadata; firmware code path change should be investigated directly."
            )
            investigation_steps.append(f"Diff firmware release notes between {baseline_fw}, {previous_fw}, and {current_fw} for FTL, read/write path, or caching changes.")
            investigation_steps.append("Capture NVMe command latency histogram and controller telemetry on an isolated bench.")
            recommended_retests.append(f"Confirm regression with a fresh secure-erase + standard preconditioning cycle on {current_fw}.")

        if missing_measurements:
            missing_telemetry_notes.extend(missing_measurements)

        findings.append(
            {
                "severity": status,
                "benchmark_tool": row["benchmark_tool"],
                "workload_name": row["workload_name"],
                "parameter_name": row["parameter_name"],
                "direction": row["direction"],
                "unit": row["unit"],
                "baseline_value": base.get("mean"),
                "previous_value": (row.get("previous") or {}).get("mean"),
                "current_value": curr.get("mean"),
                "delta_vs_baseline_pct": row.get("delta_vs_baseline_pct"),
                "delta_vs_previous_pct": row.get("delta_vs_previous_pct"),
                "health_vs_baseline_pct": row.get("health_vs_baseline_pct"),
                "evidence": evidence,
                "missing_measurements": missing_measurements,
                "possible_causes": possible_causes,
                "investigation_steps": investigation_steps,
                "recommended_retests": recommended_retests,
            }
        )

    findings.sort(key=lambda f: (0 if f["severity"] == "fail" else 1, f.get("health_vs_baseline_pct") or 0))

    fail_count = summary.get("fail_count", 0)
    warn_count = summary.get("warning_count", 0)
    pass_count = summary.get("pass_count", 0)
    improved_count = summary.get("improved_count", 0)
    mismatched_count = summary.get("mismatched_count", 0)

    recommendation = (
        "HOLD RELEASE — Critical regressions exceed fail thresholds and require triage/retest."
        if fail_count > 0
        else (
            "CONDITIONAL REVIEW — Warnings or configuration mismatches detected; verify before sign-off."
            if warn_count > 0 or mismatched_count > 0
            else "READY FOR SIGN-OFF — All evaluated metrics meet project thresholds."
        )
    )

    lines = [
        f"# Engineering Performance Summary — {project_name}",
        "",
        f"**Comparison:** Baseline `{baseline_fw}` | Previous `{previous_fw}` | Current `{current_fw}`",
        f"**Gate Recommendation:** {recommendation}",
        "",
        "## Headline Metrics",
        f"- Evaluated metrics: **{summary.get('evaluated_metrics', 0)} / {summary.get('total_metrics', 0)}** ({summary.get('coverage_pct', 0)}% coverage)",
        f"- Improved: **{improved_count}** | Pass: **{pass_count}** | Warning: **{warn_count}** | Fail: **{fail_count}** | Mismatched Configs: **{mismatched_count}**",
        "",
    ]

    if findings:
        lines.append("## Priority Regressions & Evidence")
        for f in findings[:8]:
            d_base = f"{f['delta_vs_baseline_pct']:+.2f}%" if f["delta_vs_baseline_pct"] is not None else "N/A"
            lines.append(
                f"- **[{f['severity'].upper()}] {f['benchmark_tool']} / {f['workload_name']} — {f['parameter_name']}**: "
                f"`{f['current_value']}` vs baseline `{f['baseline_value']}` {f['unit']} ({d_base})"
            )
            if f["evidence"]:
                lines.append(f"  - Evidence: {'; '.join(f['evidence'])}")
            if f["possible_causes"]:
                lines.append(f"  - Hypothesis (non-conclusive): {f['possible_causes'][0]}")
            if f["missing_measurements"]:
                lines.append(f"  - Missing data: {f['missing_measurements'][0]}")
        lines.append("")

    if comparison.get("top_improvements"):
        lines.append("## Top Measured Improvements")
        for r in comparison["top_improvements"][:5]:
            d_base = f"{r['delta_vs_baseline_pct']:+.2f}%" if r["delta_vs_baseline_pct"] is not None else "N/A"
            lines.append(f"- **{r['benchmark_tool']} / {r['workload_name']} — {r['parameter_name']}**: {d_base} vs baseline")
        lines.append("")

    lines.extend(
        [
            "## Next Actions",
            "- Complete recommended retests under matched host, thermal, and preconditioning baselines.",
            "- Record missing telemetry channels (temperature/power) where noted above before final root-cause closure.",
            "- Note: Generated deterministically on-premise from measured benchmark evidence. Zero external AI calls.",
        ]
    )

    return {
        "gate_recommendation": recommendation,
        "findings": findings,
        "missing_telemetry_count": len(missing_telemetry_notes),
        "summary_markdown": "\n".join(lines),
    }
