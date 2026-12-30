import type { AnalysisFinding, AnalysisReport, ComparisonResult } from '../types.ts';
import { REPEATABILITY_CV_WARN_PCT } from './calculations.ts';

/**
 * Deterministic, evidence-grounded Intelligent Performance Analysis Engine.
 *
 * Strictly on-premise — zero external AI API calls.
 * Never fabricates root causes or missing telemetry values.
 */
export function analyzeRegressions(
  comparison: ComparisonResult,
  projectName: string,
  baselineFw: string,
  previousFw: string,
  currentFw: string,
): AnalysisReport {
  const findings: AnalysisFinding[] = [];
  let missingTelemetryCount = 0;

  for (const row of comparison.rows) {
    if (row.primary_status !== 'fail' && row.primary_status !== 'warning') continue;

    const evidence: string[] = [];
    const missingMeasurements: string[] = [];
    const possibleCauses: string[] = [];
    const investigationSteps: string[] = [];
    const recommendedRetests: string[] = [];

    const curr = row.current;
    const base = row.baseline;

    // 1. Hardware / Host / PCIe / Power / Fill / Preconditioning mismatches
    if (row.config_mismatches.length > 0) {
      evidence.push(...row.config_mismatches);
      possibleCauses.push(
        'Measured configuration or test-condition mismatch between firmware runs may account for part or all of the delta.',
      );
      investigationSteps.push(
        'Verify host platform, PCIe link negotiation (lspci / NVMe caps), power plan, drive fill %, and preconditioning sequence match baseline.',
      );
      recommendedRetests.push(
        `Re-run ${row.benchmark_tool} / ${row.workload_name} under strictly matched host, PCIe, and preconditioning settings.`,
      );
    }

    // 2. Thermal evidence
    if (!curr || curr.temperature_c === null || !base || base.temperature_c === null) {
      missingMeasurements.push(
        'Drive temperature not recorded for both baseline and current runs — cannot evaluate thermal throttling.',
      );
    } else if (row.temp_delta_c !== null && row.temp_delta_c >= 5.0) {
      evidence.push(
        `Temperature delta +${row.temp_delta_c.toFixed(1)}°C vs baseline (${base.temperature_c.toFixed(1)}°C → ${curr.temperature_c.toFixed(1)}°C).`,
      );
      possibleCauses.push(
        'Elevated operating temperature may correlate with thermal throttling or higher NAND/controller leakage.',
      );
      investigationSteps.push(
        'Inspect SMART Composite & Sensor 1/2 logs and firmware thermal throttle event counters during the run.',
      );
      recommendedRetests.push(
        `Repeat ${row.workload_name} with controlled airflow (logged LFM/ambient) and 1 Hz SMART thermal capture.`,
      );
    }

    // 3. Power evidence
    if (!curr || curr.power_w === null || !base || base.power_w === null) {
      missingMeasurements.push(
        'Active power draw not recorded for both runs — cannot assess power-limit clamping or ASPM/APST impact.',
      );
    } else if (row.power_delta_w !== null && Math.abs(row.power_delta_w) >= 1.2) {
      evidence.push(
        `Measured power delta ${row.power_delta_w > 0 ? '+' : ''}${row.power_delta_w.toFixed(2)}W vs baseline (${base.power_w.toFixed(2)}W → ${curr.power_w.toFixed(2)}W).`,
      );
      if (row.power_delta_w < 0 && ['throughput', 'iops', 'score'].includes(row.metric_category)) {
        possibleCauses.push(
          'Reduced active power draw coinciding with lower performance suggests possible power budget clamping or power-state regression.',
        );
        investigationSteps.push(
          'Audit NVMe Power State descriptors (PS0–PS4), TDP cap registers, and host ASPM/APST policies.',
        );
      }
    }

    // 4. Repeatability & sample count
    const currRuns = curr?.run_count ?? 0;
    if (currRuns < row.min_repeat_runs) {
      evidence.push(
        `Only ${currRuns} repeat run(s) recorded on current firmware (threshold policy requires ≥ ${row.min_repeat_runs}).`,
      );
      recommendedRetests.push(
        `Collect at least ${row.min_repeat_runs} back-to-back runs to confirm statistical repeatability.`,
      );
    }
    if (curr?.cv_pct !== null && curr?.cv_pct !== undefined && curr.cv_pct >= REPEATABILITY_CV_WARN_PCT) {
      evidence.push(
        `High run-to-run variance detected (CV = ${curr.cv_pct.toFixed(2)}% across ${currRuns} runs).`,
      );
      possibleCauses.push(
        'Elevated run-to-run variance indicates potential background garbage collection, SLC cache depletion, or host scheduling noise.',
      );
      investigationSteps.push(
        'Inspect ordered individual run results for monotonic decay or single-run outliers.',
      );
    }

    // 5. Clean-environment regression fallback (still no fabricated cause!)
    if (row.config_mismatches.length === 0 && possibleCauses.length === 0) {
      possibleCauses.push(
        'No mismatch, thermal, power, or variance anomaly appears in measured telemetry; firmware code path changes warrant direct engineering inspection.',
      );
      investigationSteps.push(
        `Review firmware changelog diffs between ${baselineFw}, ${previousFw}, and ${currentFw} (FTL, read prefetch, write amplification, cache policy).`,
      );
      investigationSteps.push(
        'Capture NVMe command latency histogram and internal controller trace on an isolated validation bench.',
      );
      recommendedRetests.push(
        `Confirm reproducibility after fresh Format NVM / sanitize + standard preconditioning on ${currentFw}.`,
      );
    }

    missingTelemetryCount += missingMeasurements.length;

    findings.push({
      id: `finding-${row.key}`,
      severity: row.primary_status,
      benchmark_tool: row.benchmark_tool,
      workload_name: row.workload_name,
      parameter_name: row.parameter_name,
      direction: row.direction,
      unit: row.unit,
      baseline_value: base?.mean ?? null,
      previous_value: row.previous?.mean ?? null,
      current_value: curr?.mean ?? null,
      delta_vs_baseline_pct: row.delta_vs_baseline_pct,
      delta_vs_previous_pct: row.delta_vs_previous_pct,
      health_vs_baseline_pct: row.health_vs_baseline_pct,
      evidence,
      missing_measurements: missingMeasurements,
      possible_causes: possibleCauses,
      investigation_steps: investigationSteps,
      recommended_retests: recommendedRetests,
    });
  }

  findings.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'fail' ? -1 : 1;
    return (a.health_vs_baseline_pct ?? 0) - (b.health_vs_baseline_pct ?? 0);
  });

  const s = comparison.summary;
  const gateLevel: 'hold' | 'review' | 'ready' =
    s.fail_count > 0 ? 'hold' : s.warning_count > 0 || s.mismatched_count > 0 ? 'review' : 'ready';
  const gateRecommendation =
    gateLevel === 'hold'
      ? 'HOLD RELEASE — Critical regressions exceed fail thresholds and require triage or verified retest.'
      : gateLevel === 'review'
        ? 'CONDITIONAL REVIEW — Warnings or configuration mismatches present; review evidence prior to sign-off.'
        : 'READY FOR SIGN-OFF — All evaluated metrics meet configured validation thresholds.';

  const lines: string[] = [
    `# Engineering Performance Summary — ${projectName}`,
    '',
    `**Firmware Triplet:** Baseline \`${baselineFw}\` | Previous \`${previousFw}\` | Current \`${currentFw}\``,
    `**Gate Recommendation:** ${gateRecommendation}`,
    '',
    '## Validation Snapshot',
    `- Evaluated Metrics: **${s.evaluated_metrics} / ${s.total_metrics}** (${s.coverage_pct}% coverage)`,
    `- Improved: **${s.improved_count}** | Pass: **${s.pass_count}** | Warning: **${s.warning_count}** | Fail: **${s.fail_count}** | Config Mismatches: **${s.mismatched_count}**`,
    '',
  ];

  if (findings.length > 0) {
    lines.push('## Priority Findings (Evidence-Based)');
    for (const f of findings.slice(0, 8)) {
      const db =
        f.delta_vs_baseline_pct !== null
          ? `${f.delta_vs_baseline_pct > 0 ? '+' : ''}${f.delta_vs_baseline_pct.toFixed(2)}%`
          : 'N/A';
      lines.push(
        `- **[${f.severity.toUpperCase()}] ${f.benchmark_tool} / ${f.workload_name} — ${f.parameter_name}**: \`${f.current_value}\` vs baseline \`${f.baseline_value}\` ${f.unit} (${db})`,
      );
      if (f.evidence.length) lines.push(`  - Measured Evidence: ${f.evidence.join(' ')}`);
      if (f.missing_measurements.length) lines.push(`  - Missing Telemetry: ${f.missing_measurements[0]}`);
      lines.push(`  - Next Retest: ${f.recommended_retests[0] ?? 'Confirm repeatability under matched setup.'}`);
    }
    lines.push('');
  }

  if (comparison.top_improvements.length > 0) {
    lines.push('## Top Verified Improvements');
    for (const r of comparison.top_improvements.slice(0, 5)) {
      const db =
        r.delta_vs_baseline_pct !== null
          ? `${r.delta_vs_baseline_pct > 0 ? '+' : ''}${r.delta_vs_baseline_pct.toFixed(2)}%`
          : 'N/A';
      lines.push(`- **${r.benchmark_tool} / ${r.workload_name} — ${r.parameter_name}**: ${db} vs baseline`);
    }
    lines.push('');
  }

  lines.push(
    '## Privacy & Methodology Notice',
    '- Generated deterministically inside this private workspace from recorded benchmark measurements.',
    '- No confidential benchmark data was sent to external services or public AI APIs.',
    '- Missing telemetry channels are explicitly flagged; no root causes are fabricated.',
  );

  return {
    gate_recommendation: gateRecommendation,
    gate_level: gateLevel,
    findings,
    missing_telemetry_count: missingTelemetryCount,
    summary_markdown: lines.join('\n'),
  };
}
