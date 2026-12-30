import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareThreeFirmwares,
  computeDeltaPct,
  computeRepeatabilityCv,
  computeSignedHealthPct,
  detectConfigurationMismatches,
  evaluateStatus,
  normalizeDirection,
} from '../src/lib/calculations.ts';
import { analyzeRegressions } from '../src/lib/analysis.ts';

test('normalizeDirection handles higher/lower hints and explicit overrides', () => {
  assert.equal(normalizeDirection(null, 'Read Throughput', 'MB/s'), 'higher_is_better');
  assert.equal(normalizeDirection(null, 'clat_p99', 'us'), 'lower_is_better');
  assert.equal(normalizeDirection(null, 'Idle Power', 'W'), 'lower_is_better');
  assert.equal(normalizeDirection('higher_is_better', 'Latency Custom', 'ms'), 'higher_is_better');
});

test('computeDeltaPct and signed health orient lower-is-better correctly', () => {
  assert.equal(computeDeltaPct(90, 100), -10);
  assert.equal(computeSignedHealthPct(90, 100, 'higher_is_better'), -10);
  assert.equal(computeSignedHealthPct(90, 100, 'lower_is_better'), 10);
  assert.equal(computeSignedHealthPct(115, 100, 'lower_is_better'), -15);
  assert.equal(computeDeltaPct(50, 0), null);
});

test('evaluateStatus respects warn/fail thresholds', () => {
  assert.equal(evaluateStatus(100, 100, 'higher_is_better', 3, 7), 'pass');
  assert.equal(evaluateStatus(104, 100, 'higher_is_better', 3, 7), 'improved');
  assert.equal(evaluateStatus(96, 100, 'higher_is_better', 3, 7), 'warning');
  assert.equal(evaluateStatus(92, 100, 'higher_is_better', 3, 7), 'fail');
  assert.equal(evaluateStatus(108, 100, 'lower_is_better', 3, 7), 'fail');
  assert.equal(evaluateStatus(null, 100, 'higher_is_better'), 'missing');
});

test('computeRepeatabilityCv calculates variance percentage accurately', () => {
  assert.equal(computeRepeatabilityCv([100, 100, 100]), 0);
  const cv = computeRepeatabilityCv([90, 100, 110]);
  assert.ok(cv !== null && cv > 9.5 && cv < 10.5);
  assert.equal(computeRepeatabilityCv([100]), null);
});

test('detectConfigurationMismatches flags host, PCIe, and drive fill deltas', () => {
  const mk = (host_id: string, pcie_link_speed: string, drive_fill_pct: number) => ({
    mean: 100, min: 100, max: 100, median: 100, cv_pct: 0, run_count: 1,
    unit: 'MB/s', direction: 'higher_is_better' as const, metric_category: 'throughput' as const,
    variant_id: 'v1', host_id, pcie_link_speed, pcie_link_width: 'x4',
    host_power_plan: 'Performance', preconditioned: true, temperature_c: 50, power_w: 10,
    drive_fill_pct, latest_test_date: '2026-12-20',
  });
  const flags = detectConfigurationMismatches({
    baseline: mk('h1', 'Gen5', 10),
    previous: mk('h1', 'Gen5', 12),
    current: mk('h2', 'Gen4', 80),
  });
  assert.ok(flags.some((f) => f.includes('Host platform mismatch')));
  assert.ok(flags.some((f) => f.includes('PCIe speed mismatch')));
  assert.ok(flags.some((f) => f.includes('Drive fill mismatch')));
});

test('compareThreeFirmwares and analyzeRegressions ground evidence accurately without fabricating missing telemetry', () => {
  const baseRow = {
    project_id: 'p1', variant_id: 'v1', host_id: 'h1', benchmark_tool: 'FIO' as const,
    workload_name: 'randread_4k', parameter_name: 'clat_p99', metric_category: 'latency' as const,
    unit: 'us', direction: 'lower_is_better' as const, run_index: 1,
    drive_fill_pct: 80, preconditioned: true, pcie_link_speed: 'Gen5', pcie_link_width: 'x4',
    host_power_plan: 'Performance',
  };
  const results = [
    { ...baseRow, id: '1', firmware_id: 'b', value: 100, test_date: '2026-10-01', temperature_c: 50, power_w: 12, row_fingerprint: 'a' },
    { ...baseRow, id: '2', firmware_id: 'p', value: 102, test_date: '2026-11-01', temperature_c: 51, power_w: 12, row_fingerprint: 'b' },
    { ...baseRow, id: '3', firmware_id: 'c', value: 118, test_date: '2026-12-01', temperature_c: null, power_w: null, row_fingerprint: 'c' },
  ];
  const cmp = compareThreeFirmwares(results, 'b', 'p', 'c', [], { projectId: 'p1' });
  assert.equal(cmp.summary.fail_count, 1);
  assert.equal(cmp.rows[0].delta_vs_baseline_pct, 18);
  assert.equal(cmp.rows[0].health_vs_baseline_pct, -18);

  const report = analyzeRegressions(cmp, 'Apex Gen5', 'FW-1', 'FW-2', 'FW-3');
  assert.equal(report.gate_level, 'hold');
  assert.equal(report.findings.length, 1);
  assert.ok(report.findings[0].missing_measurements.some((m) => m.includes('temperature not recorded')));
  assert.ok(report.findings[0].missing_measurements.some((m) => m.includes('power draw not recorded')));
});
