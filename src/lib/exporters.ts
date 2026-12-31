import * as XLSX from 'xlsx';
import type { AnalysisReport, ComparisonResult, Project, RetestTicket } from '../types.ts';

export function exportComparisonWorkbook(params: {
  project: Project;
  baselineFw: string;
  previousFw: string;
  currentFw: string;
  comparison: ComparisonResult;
  analysis: AnalysisReport;
  retests: RetestTicket[];
  summaryMarkdown?: string;
}): void {
  const wb = XLSX.utils.book_new();
  const s = params.comparison.summary;

  const execRows = [
    ['SSD Performance Intelligence Report'],
    ['Generated (UTC)', new Date().toISOString()],
    ['Project', `${params.project.name} (${params.project.code})`],
    ['Baseline Firmware', params.baselineFw],
    ['Previous Firmware', params.previousFw],
    ['Current Firmware', params.currentFw],
    ['Gate Recommendation', params.analysis.gate_recommendation],
    [],
    ['KPI', 'Value'],
    ['Total Metrics', s.total_metrics],
    ['Evaluated Metrics', s.evaluated_metrics],
    ['Coverage (%)', s.coverage_pct],
    ['Improved', s.improved_count],
    ['Pass', s.pass_count],
    ['Warning', s.warning_count],
    ['Fail', s.fail_count],
    ['Missing', s.missing_count],
    ['Config Mismatches', s.mismatched_count],
    [],
    ['Privacy Notice', 'Generated locally in private browser/cloud environment. Zero external AI APIs used.'],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(execRows), 'Executive Summary');

  const cmpRows = params.comparison.rows.map((r) => ({
    Tool: r.benchmark_tool,
    Workload: r.workload_name,
    Parameter: r.parameter_name,
    Category: r.metric_category,
    Direction: r.direction,
    Unit: r.unit,
    [`Baseline (${params.baselineFw})`]: r.baseline?.mean ?? '',
    [`Previous (${params.previousFw})`]: r.previous?.mean ?? '',
    [`Current (${params.currentFw})`]: r.current?.mean ?? '',
    'Delta vs Baseline (%)': r.delta_vs_baseline_pct ?? '',
    'Delta vs Previous (%)': r.delta_vs_previous_pct ?? '',
    'Health vs Baseline (%)': r.health_vs_baseline_pct ?? '',
    Status: r.primary_status.toUpperCase(),
    'Temp Delta (°C)': r.temp_delta_c ?? '',
    'Power Delta (W)': r.power_delta_w ?? '',
    'Current Runs': r.current?.run_count ?? 0,
    'Current CV (%)': r.current?.cv_pct ?? '',
    'Config Mismatches': r.config_mismatches.join('; '),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cmpRows), '3-Way Comparison');

  const regRows = params.analysis.findings.map((f) => ({
    Severity: f.severity.toUpperCase(),
    Tool: f.benchmark_tool,
    Workload: f.workload_name,
    Parameter: f.parameter_name,
    'Baseline': f.baseline_value ?? '',
    'Previous': f.previous_value ?? '',
    'Current': f.current_value ?? '',
    'Delta vs Baseline (%)': f.delta_vs_baseline_pct ?? '',
    'Measured Evidence': f.evidence.join(' | '),
    'Missing Measurements': f.missing_measurements.join(' | '),
    'Possible Causes (Non-Conclusive)': f.possible_causes.join(' | '),
    'Recommended Retests': f.recommended_retests.join(' | '),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(regRows.length ? regRows : [{ Notice: 'No regressions detected.' }]), 'Regression Analysis');

  const retestRows = params.retests.map((t) => ({
    Priority: t.priority.toUpperCase(),
    Status: t.status,
    Tool: t.benchmark_tool,
    Workload: t.workload_name,
    Parameter: t.parameter_name,
    Assignee: t.assignee,
    Reason: t.reason,
    'Evidence Notes': t.evidence_notes,
    Created: t.created_at.slice(0, 10),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(retestRows.length ? retestRows : [{ Notice: 'No retest tickets logged.' }]), 'Retest Tracking');

  if (params.summaryMarkdown) {
    const mdLines = params.summaryMarkdown.split(/\r?\n/).map((line) => [line]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Team-Lead Engineering Summary'], [], ...mdLines]), 'Lead Summary');
  }

  const filename = `${params.project.code}_FW_Comparison_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, filename);
}

export function exportPrintablePdfReport(params: {
  project: Project;
  baselineFw: string;
  previousFw: string;
  currentFw: string;
  comparison: ComparisonResult;
  analysis: AnalysisReport;
  retests: RetestTicket[];
  summaryMarkdown?: string;
}): void {
  const s = params.comparison.summary;
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const rowsHtml = params.comparison.rows
    .map((r) => {
      const badgeColor =
        r.primary_status === 'fail'
          ? '#dc2626'
          : r.primary_status === 'warning'
            ? '#d97706'
            : r.primary_status === 'improved'
              ? '#059669'
              : '#475569';
      return `
      <tr>
        <td>${esc(r.benchmark_tool)}</td>
        <td>${esc(r.workload_name)}</td>
        <td>${esc(r.parameter_name)}</td>
        <td style="text-align:right">${r.baseline ? `${r.baseline.mean} ${esc(r.unit)}` : '—'}</td>
        <td style="text-align:right">${r.previous ? `${r.previous.mean}` : '—'}</td>
        <td style="text-align:right">${r.current ? `${r.current.mean}` : '—'}</td>
        <td style="text-align:right">${r.delta_vs_baseline_pct !== null ? `${r.delta_vs_baseline_pct > 0 ? '+' : ''}${r.delta_vs_baseline_pct.toFixed(2)}%` : '—'}</td>
        <td style="text-align:right">${r.delta_vs_previous_pct !== null ? `${r.delta_vs_previous_pct > 0 ? '+' : ''}${r.delta_vs_previous_pct.toFixed(2)}%` : '—'}</td>
        <td style="text-align:center;color:${badgeColor};font-weight:600">${esc(r.primary_status.toUpperCase())}</td>
      </tr>`;
    })
    .join('');

  const findingsHtml = params.analysis.findings
    .slice(0, 12)
    .map(
      (f) => `
      <div style="border:1px solid #cbd5e1;border-left:4px solid ${f.severity === 'fail' ? '#dc2626' : '#d97706'};padding:10px 12px;margin-bottom:8px;border-radius:4px">
        <div style="font-weight:600;font-size:12px">[${esc(f.severity.toUpperCase())}] ${esc(f.benchmark_tool)} / ${esc(f.workload_name)} — ${esc(f.parameter_name)} (${f.delta_vs_baseline_pct !== null ? `${f.delta_vs_baseline_pct > 0 ? '+' : ''}${f.delta_vs_baseline_pct.toFixed(2)}%` : 'N/A'})</div>
        ${f.evidence.length ? `<div style="font-size:11px;margin-top:4px"><strong>Evidence:</strong> ${esc(f.evidence.join(' '))}</div>` : ''}
        ${f.missing_measurements.length ? `<div style="font-size:11px;color:#475569;margin-top:2px"><strong>Missing Telemetry:</strong> ${esc(f.missing_measurements[0])}</div>` : ''}
        <div style="font-size:11px;margin-top:2px"><strong>Recommended Retest:</strong> ${esc(f.recommended_retests[0] ?? 'Repeat with matched configuration.')}</div>
      </div>`,
    )
    .join('');

  const html = `<!doctype html>
  <html><head><meta charset="utf-8"><title>${esc(params.project.code)} Validation Report</title>
  <style>
    body{font-family:Inter,Arial,sans-serif;color:#0f172a;margin:24px;font-size:12px}
    h1{font-size:20px;margin:0 0 4px}
    .meta{color:#475569;font-size:11px;margin-bottom:14px}
    .gate{background:#f1f5f9;border:1px solid #cbd5e1;padding:10px 14px;border-radius:6px;margin-bottom:14px;font-weight:600}
    .kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-bottom:16px}
    .kpi{border:1px solid #e2e8f0;padding:8px 10px;border-radius:6px;text-align:center}
    .kpi .v{font-size:18px;font-weight:700}
    .kpi .l{font-size:10px;color:#64748b;text-transform:uppercase}
    table{width:100%;border-collapse:collapse;font-size:10.5px;margin-bottom:18px}
    th{background:#0f172a;color:#fff;padding:6px;text-align:left}
    td{border-bottom:1px solid #e2e8f0;padding:5px 6px}
    @media print { .no-print { display: none; } }
  </style></head><body>
    <div class="no-print" style="margin-bottom:12px">
      <button onclick="window.print()" style="padding:8px 14px;background:#0284c7;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600">Print / Save as PDF</button>
    </div>
    <h1>SSD Performance Validation Report — ${esc(params.project.name)}</h1>
    <div class="meta">Code: ${esc(params.project.code)} &nbsp;|&nbsp; Baseline: <b>${esc(params.baselineFw)}</b> &nbsp;|&nbsp; Previous: <b>${esc(params.previousFw)}</b> &nbsp;|&nbsp; Current: <b>${esc(params.currentFw)}</b> &nbsp;|&nbsp; Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC</div>
    <div class="gate">Gate Recommendation: ${esc(params.analysis.gate_recommendation)}</div>
    <div class="kpis">
      <div class="kpi"><div class="v">${s.coverage_pct}%</div><div class="l">Coverage</div></div>
      <div class="kpi"><div class="v" style="color:#059669">${s.improved_count}</div><div class="l">Improved</div></div>
      <div class="kpi"><div class="v">${s.pass_count}</div><div class="l">Pass</div></div>
      <div class="kpi"><div class="v" style="color:#d97706">${s.warning_count}</div><div class="l">Warning</div></div>
      <div class="kpi"><div class="v" style="color:#dc2626">${s.fail_count}</div><div class="l">Fail</div></div>
      <div class="kpi"><div class="v">${s.mismatched_count}</div><div class="l">Mismatches</div></div>
    </div>
    <h2 style="font-size:14px;margin:12px 0 6px">3-Way Firmware Comparison Matrix</h2>
    <table><thead><tr><th>Tool</th><th>Workload</th><th>Parameter</th><th style="text-align:right">Baseline</th><th style="text-align:right">Previous</th><th style="text-align:right">Current</th><th style="text-align:right">Δ Base</th><th style="text-align:right">Δ Prev</th><th style="text-align:center">Status</th></tr></thead><tbody>${rowsHtml}</tbody></table>
    ${findingsHtml ? `<h2 style="font-size:14px;margin:12px 0 6px">Regression Evidence & Retest Plan</h2>${findingsHtml}` : ''}
    ${params.summaryMarkdown ? `<h2 style="font-size:14px;margin:14px 0 6px">Team-Lead Summary Notes</h2><pre style="white-space:pre-wrap;font-family:Inter,Arial,sans-serif;font-size:10.5px;background:#f8fafc;border:1px solid #e2e8f0;padding:10px 12px;border-radius:6px;line-height:1.45">${esc(params.summaryMarkdown)}</pre>` : ''}
    <div style="margin-top:16px;font-size:10px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px">Private-cloud report — generated deterministically from recorded benchmark measurements with zero external AI calls.</div>
  </body></html>`;

  const win = window.open('', '_blank', 'width=1100,height=820');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}
