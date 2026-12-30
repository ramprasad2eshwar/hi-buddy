"""Excel (.xlsx via OpenPyXL) and PDF (via ReportLab) report exporters."""

from __future__ import annotations

import datetime as dt
import io
from typing import Any, Dict, List


def export_comparison_excel(
    project_name: str,
    baseline_fw: str,
    previous_fw: str,
    current_fw: str,
    comparison: Dict[str, Any],
    analysis: Dict[str, Any],
    retests: List[Dict[str, Any]],
) -> bytes:
    """Build a styled multi-sheet Excel validation workbook using OpenPyXL."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = Workbook()
    ws_sum = wb.active
    ws_sum.title = "Executive Summary"

    header_fill = PatternFill("solid", fgColor="1E293B")
    header_font = Font(color="FFFFFF", bold=True)
    ws_sum.append(["SSD Performance Intelligence Report", ""])
    ws_sum["A1"].font = Font(bold=True, size=14)
    ws_sum.append(["Generated (UTC)", dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")])
    ws_sum.append(["Project", project_name])
    ws_sum.append(["Baseline FW", baseline_fw])
    ws_sum.append(["Previous FW", previous_fw])
    ws_sum.append(["Current FW", current_fw])
    ws_sum.append(["Gate Recommendation", analysis.get("gate_recommendation", "")])
    ws_sum.append([])

    summary = comparison.get("summary", {})
    ws_sum.append(["Metric", "Count"])
    for cell in ws_sum[9]:
        cell.fill = header_fill
        cell.font = header_font
    for label, key in [
        ("Total Metrics", "total_metrics"),
        ("Evaluated Metrics", "evaluated_metrics"),
        ("Coverage (%)", "coverage_pct"),
        ("Improved", "improved_count"),
        ("Pass", "pass_count"),
        ("Warning", "warning_count"),
        ("Fail", "fail_count"),
        ("Missing", "missing_count"),
        ("Config Mismatches", "mismatched_count"),
    ]:
        ws_sum.append([label, summary.get(key, 0)])

    ws_sum.column_dimensions["A"].width = 28
    ws_sum.column_dimensions["B"].width = 65

    # Sheet 2: 3-Way Comparison
    ws_cmp = wb.create_sheet("3-Way Comparison")
    cols = [
        "Tool", "Workload", "Parameter", "Direction", "Unit",
        f"Baseline ({baseline_fw})", f"Previous ({previous_fw})", f"Current ({current_fw})",
        "Delta vs Baseline (%)", "Delta vs Previous (%)", "Status", "Temp Δ (°C)", "Power Δ (W)", "Mismatches",
    ]
    ws_cmp.append(cols)
    for cell in ws_cmp[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    status_fills = {
        "fail": PatternFill("solid", fgColor="FEE2E2"),
        "warning": PatternFill("solid", fgColor="FEF3C7"),
        "improved": PatternFill("solid", fgColor="DCFCE7"),
    }

    for r in comparison.get("rows", []):
        row_idx = ws_cmp.max_row + 1
        ws_cmp.append([
            r["benchmark_tool"],
            r["workload_name"],
            r["parameter_name"],
            r["direction"],
            r["unit"],
            (r.get("baseline") or {}).get("mean"),
            (r.get("previous") or {}).get("mean"),
            (r.get("current") or {}).get("mean"),
            r.get("delta_vs_baseline_pct"),
            r.get("delta_vs_previous_pct"),
            r.get("primary_status", "").upper(),
            r.get("temp_delta_c"),
            r.get("power_delta_w"),
            "; ".join(r.get("config_mismatches", [])),
        ])
        fill = status_fills.get(r.get("primary_status", ""))
        if fill:
            ws_cmp.cell(row=row_idx, column=11).fill = fill

    # Sheet 3: Regressions & Evidence
    ws_reg = wb.create_sheet("Regressions")
    ws_reg.append(["Severity", "Tool", "Workload", "Parameter", "Delta vs Baseline (%)", "Evidence", "Possible Causes", "Recommended Retests"])
    for cell in ws_reg[1]:
        cell.fill = header_fill
        cell.font = header_font
    for f in analysis.get("findings", []):
        ws_reg.append([
            f["severity"].upper(),
            f["benchmark_tool"],
            f["workload_name"],
            f["parameter_name"],
            f.get("delta_vs_baseline_pct"),
            "; ".join(f.get("evidence", [])),
            "; ".join(f.get("possible_causes", [])),
            "; ".join(f.get("recommended_retests", [])),
        ])

    # Sheet 4: Retest Queue
    ws_rt = wb.create_sheet("Retest Queue")
    ws_rt.append(["Priority", "Status", "Tool", "Workload", "Parameter", "Assignee", "Reason"])
    for cell in ws_rt[1]:
        cell.fill = header_fill
        cell.font = header_font
    for t in retests:
        ws_rt.append([
            t.get("priority", ""),
            t.get("status", ""),
            t.get("benchmark_tool", ""),
            t.get("workload_name", ""),
            t.get("parameter_name", ""),
            t.get("assignee", ""),
            t.get("reason", ""),
        ])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_comparison_pdf(
    project_name: str,
    baseline_fw: str,
    previous_fw: str,
    current_fw: str,
    comparison: Dict[str, Any],
    analysis: Dict[str, Any],
) -> bytes:
    """Build an executive PDF validation report using ReportLab."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import landscape, letter
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(letter), topMargin=28, bottomMargin=28)
    styles = getSampleStyleSheet()
    story = []

    story.append(Paragraph(f"SSD Performance Validation Report — {project_name}", styles["Title"]))
    story.append(
        Paragraph(
            f"Baseline: <b>{baseline_fw}</b> &nbsp;|&nbsp; Previous: <b>{previous_fw}</b> &nbsp;|&nbsp; Current: <b>{current_fw}</b>"
            f" &nbsp;|&nbsp; Generated: {dt.datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')}",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 10))
    story.append(Paragraph(f"<b>Gate Decision:</b> {analysis.get('gate_recommendation', '')}", styles["Heading3"]))
    story.append(Spacer(1, 8))

    s = comparison.get("summary", {})
    kpi_table = Table(
        [
            ["Evaluated", "Coverage", "Improved", "Pass", "Warning", "Fail", "Config Mismatches"],
            [
                f"{s.get('evaluated_metrics', 0)}/{s.get('total_metrics', 0)}",
                f"{s.get('coverage_pct', 0)}%",
                str(s.get("improved_count", 0)),
                str(s.get("pass_count", 0)),
                str(s.get("warning_count", 0)),
                str(s.get("fail_count", 0)),
                str(s.get("mismatched_count", 0)),
            ],
        ]
    )
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(kpi_table)
    story.append(Spacer(1, 14))

    table_rows = [["Tool", "Workload", "Parameter", "Baseline", "Previous", "Current", "Δ Base %", "Δ Prev %", "Status"]]
    for r in comparison.get("rows", [])[:45]:
        table_rows.append([
            r["benchmark_tool"],
            r["workload_name"][:22],
            r["parameter_name"][:22],
            f"{(r.get('baseline') or {}).get('mean', '—')} {r['unit']}",
            f"{(r.get('previous') or {}).get('mean', '—')}",
            f"{(r.get('current') or {}).get('mean', '—')}",
            f"{r['delta_vs_baseline_pct']:+.2f}%" if r.get("delta_vs_baseline_pct") is not None else "—",
            f"{r['delta_vs_previous_pct']:+.2f}%" if r.get("delta_vs_previous_pct") is not None else "—",
            r.get("primary_status", "").upper(),
        ])

    cmp_table = Table(table_rows, repeatRows=1)
    cmp_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.lightgrey),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(cmp_table)
    doc.build(story)
    return buf.getvalue()
