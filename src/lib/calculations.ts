import type {
  AggregatedMeasurement,
  BenchmarkResult,
  ComparisonResult,
  ComparisonRow,
  ComparisonStatus,
  HostSystem,
  MetricDirection,
  SSDVariant,
  ThresholdRule,
} from '../types.ts';

export const DEFAULT_WARN_PCT = 3.0;
export const DEFAULT_FAIL_PCT = 7.0;
export const DRIVE_FILL_TOLERANCE_PCT = 5.0;
export const REPEATABILITY_CV_WARN_PCT = 5.0;

export function normalizeDirection(
  direction: string | null | undefined,
  parameterName = '',
  unit = '',
): MetricDirection {
  if (direction === 'higher_is_better' || direction === 'lower_is_better') {
    return direction;
  }
  const token = `${parameterName} ${unit}`.toLowerCase();
  const lowerHints = [
    'latency',
    'lat_',
    'qos',
    'power',
    'watt',
    'temp',
    'celsius',
    '°c',
    'ms',
    'us',
    'µs',
    'ns',
    'p99',
    'p999',
    'p99.9',
    'access time',
    'response',
    'idle_w',
    'active_w',
    'tail',
  ];
  return lowerHints.some((h) => token.includes(h)) ? 'lower_is_better' : 'higher_is_better';
}

export function computeDeltaPct(current: number | null, reference: number | null): number | null {
  if (current === null || reference === null || reference === 0) return null;
  if (!Number.isFinite(current) || !Number.isFinite(reference)) return null;
  return Number((((current - reference) / Math.abs(reference)) * 100).toFixed(2));
}

export function computeSignedHealthPct(
  current: number | null,
  reference: number | null,
  direction: MetricDirection,
): number | null {
  const raw = computeDeltaPct(current, reference);
  if (raw === null) return null;
  return direction === 'lower_is_better' ? Number((-raw).toFixed(2)) : raw;
}

export function evaluateStatus(
  current: number | null,
  reference: number | null,
  direction: MetricDirection,
  warnPct = DEFAULT_WARN_PCT,
  failPct = DEFAULT_FAIL_PCT,
): ComparisonStatus {
  if (current === null || reference === null) return 'missing';
  const health = computeSignedHealthPct(current, reference, direction);
  if (health === null) return 'missing';
  if (health <= -Math.abs(failPct)) return 'fail';
  if (health <= -Math.abs(warnPct)) return 'warning';
  if (health >= Math.abs(warnPct)) return 'improved';
  return 'pass';
}

export function computeRepeatabilityCv(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) return null;
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length;
  if (mean === 0) return null;
  const variance = clean.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (clean.length - 1);
  return Number(((Math.sqrt(variance) / Math.abs(mean)) * 100).toFixed(2));
}

export function resolveThreshold(
  rules: ThresholdRule[],
  projectId: string | null,
  benchmarkTool: string,
  parameterName: string,
  fallbackDirection: MetricDirection,
): { warn_pct: number; fail_pct: number; min_repeat_runs: number; direction: MetricDirection } {
  const toolL = benchmarkTool.toLowerCase();
  const paramL = parameterName.toLowerCase();
  let best: ThresholdRule | null = null;
  let bestScore = -1;

  for (const r of rules) {
    const rTool = (r.benchmark_tool || '*').toLowerCase();
    const rParam = (r.parameter_name || '*').toLowerCase();
    if (r.project_id && r.project_id !== projectId) continue;
    if (rTool !== '*' && rTool !== toolL) continue;
    if (rParam !== '*' && rParam !== paramL) continue;

    let score = 0;
    if (projectId && r.project_id === projectId) score += 100;
    if (rTool === toolL) score += 20;
    if (rParam === paramL) score += 10;

    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }

  if (!best) {
    return {
      warn_pct: DEFAULT_WARN_PCT,
      fail_pct: DEFAULT_FAIL_PCT,
      min_repeat_runs: 3,
      direction: fallbackDirection,
    };
  }
  return {
    warn_pct: best.warn_pct,
    fail_pct: best.fail_pct,
    min_repeat_runs: best.min_repeat_runs,
    direction: best.parameter_name !== '*' ? best.direction : fallbackDirection,
  };
}

export function detectConfigurationMismatches(
  records: {
    baseline: AggregatedMeasurement | null;
    previous: AggregatedMeasurement | null;
    current: AggregatedMeasurement | null;
  },
  variantMap?: Record<string, SSDVariant>,
  hostMap?: Record<string, HostSystem>,
): string[] {
  const entries = (
    [
      ['baseline', records.baseline],
      ['previous', records.previous],
      ['current', records.current],
    ] as const
  ).filter((pair): pair is [typeof pair[0], AggregatedMeasurement] => pair[1] !== null);

  if (entries.length < 2) return [];
  const mismatches: string[] = [];

  const checkField = (
    getter: (m: AggregatedMeasurement) => string | boolean | null,
    label: string,
    formatter?: (v: string) => string,
  ) => {
    const distinct = new Map<string, string[]>();
    for (const [tag, rec] of entries) {
      const raw = getter(rec);
      if (raw === null || raw === '') continue;
      const key = String(raw);
      const list = distinct.get(key) ?? [];
      list.push(tag);
      distinct.set(key, list);
    }
    if (distinct.size > 1) {
      const details = Array.from(distinct.entries())
        .flatMap(([val, tags]) => tags.map((t) => `${t}=${formatter ? formatter(val) : val}`))
        .join(', ');
      mismatches.push(`${label} mismatch (${details})`);
    }
  };

  checkField(
    (m) => m.variant_id,
    'SSD configuration',
    (id) => variantMap?.[id]?.model_name ?? id,
  );
  checkField(
    (m) => m.host_id,
    'Host platform',
    (id) => hostMap?.[id]?.name ?? id,
  );
  checkField((m) => m.pcie_link_speed, 'PCIe speed');
  checkField((m) => m.pcie_link_width, 'PCIe width');
  checkField((m) => m.host_power_plan, 'Power plan');
  checkField((m) => m.preconditioned, 'Preconditioning', (v) => (v === 'true' ? 'Yes' : 'No'));

  const fills = entries
    .filter(([, m]) => m.drive_fill_pct !== null)
    .map(([tag, m]) => [tag, m.drive_fill_pct as number] as const);
  if (fills.length >= 2) {
    const vals = fills.map(([, v]) => v);
    if (Math.max(...vals) - Math.min(...vals) > DRIVE_FILL_TOLERANCE_PCT) {
      mismatches.push(
        `Drive fill mismatch (${fills.map(([t, v]) => `${t}=${Math.round(v)}%`).join(', ')})`,
      );
    }
  }

  return mismatches;
}

export function aggregateGroup(rows: BenchmarkResult[]): AggregatedMeasurement | null {
  if (!rows.length) return null;
  const vals = rows.map((r) => r.value).filter((v) => Number.isFinite(v));
  if (!vals.length) return null;

  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;

  const avgOpt = (arr: (number | null)[], digits = 1): number | null => {
    const nums = arr.filter((v): v is number => v !== null && Number.isFinite(v));
    if (!nums.length) return null;
    return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(digits));
  };

  const sample = rows[0];
  return {
    mean: Number(mean.toFixed(3)),
    min: Number(sorted[0].toFixed(3)),
    max: Number(sorted[sorted.length - 1].toFixed(3)),
    median: Number(median.toFixed(3)),
    cv_pct: computeRepeatabilityCv(vals),
    run_count: vals.length,
    unit: sample.unit,
    direction: normalizeDirection(sample.direction, sample.parameter_name, sample.unit),
    metric_category: sample.metric_category,
    variant_id: sample.variant_id,
    host_id: sample.host_id,
    pcie_link_speed: sample.pcie_link_speed,
    pcie_link_width: sample.pcie_link_width,
    host_power_plan: sample.host_power_plan,
    preconditioned: sample.preconditioned,
    temperature_c: avgOpt(rows.map((r) => r.temperature_c), 1),
    power_w: avgOpt(rows.map((r) => r.power_w), 2),
    drive_fill_pct: avgOpt(rows.map((r) => r.drive_fill_pct), 1),
    latest_test_date: rows.reduce((max, r) => (r.test_date > max ? r.test_date : max), ''),
  };
}

export function compareThreeFirmwares(
  results: BenchmarkResult[],
  baselineFwId: string,
  previousFwId: string,
  currentFwId: string,
  thresholdRules: ThresholdRule[] = [],
  options?: {
    projectId?: string;
    requireMatchingConfig?: boolean;
    variants?: SSDVariant[];
    hosts?: HostSystem[];
  },
): ComparisonResult {
  const fwSet = new Set([baselineFwId, previousFwId, currentFwId]);
  const variantMap = Object.fromEntries((options?.variants ?? []).map((v) => [v.id, v]));
  const hostMap = Object.fromEntries((options?.hosts ?? []).map((h) => [h.id, h]));

  const grouped = new Map<string, { meta: BenchmarkResult; byFw: Record<string, BenchmarkResult[]> }>();

  for (const r of results) {
    if (options?.projectId && r.project_id !== options.projectId) continue;
    if (!fwSet.has(r.firmware_id)) continue;
    const key = `${r.benchmark_tool}||${r.workload_name}||${r.parameter_name}`;
    let entry = grouped.get(key);
    if (!entry) {
      entry = { meta: r, byFw: {} };
      grouped.set(key, entry);
    }
    entry.byFw[r.firmware_id] = entry.byFw[r.firmware_id] ?? [];
    entry.byFw[r.firmware_id].push(r);
  }

  const rows: ComparisonRow[] = [];
  const counts = { pass: 0, improved: 0, warning: 0, fail: 0, missing: 0, mismatched: 0 };

  for (const [key, entry] of Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    const base = aggregateGroup(entry.byFw[baselineFwId] ?? []);
    const prev = aggregateGroup(entry.byFw[previousFwId] ?? []);
    const curr = aggregateGroup(entry.byFw[currentFwId] ?? []);
    const ref = curr ?? prev ?? base;
    if (!ref) continue;

    const rule = resolveThreshold(
      thresholdRules,
      options?.projectId ?? null,
      entry.meta.benchmark_tool,
      entry.meta.parameter_name,
      ref.direction,
    );

    const mismatches = detectConfigurationMismatches(
      { baseline: base, previous: prev, current: curr },
      variantMap,
      hostMap,
    );
    if (mismatches.length > 0) counts.mismatched += 1;
    if (options?.requireMatchingConfig && mismatches.length > 0) continue;

    const bVal = base?.mean ?? null;
    const pVal = prev?.mean ?? null;
    const cVal = curr?.mean ?? null;

    const deltaBase = computeDeltaPct(cVal, bVal);
    const deltaPrev = computeDeltaPct(cVal, pVal);
    const healthBase = computeSignedHealthPct(cVal, bVal, rule.direction);
    const healthPrev = computeSignedHealthPct(cVal, pVal, rule.direction);
    const statusBase = evaluateStatus(cVal, bVal, rule.direction, rule.warn_pct, rule.fail_pct);
    const statusPrev = evaluateStatus(cVal, pVal, rule.direction, rule.warn_pct, rule.fail_pct);
    const primaryStatus = statusBase !== 'missing' ? statusBase : statusPrev;

    counts[primaryStatus] += 1;

    const tempDelta =
      curr?.temperature_c !== null &&
      curr?.temperature_c !== undefined &&
      base?.temperature_c !== null &&
      base?.temperature_c !== undefined
        ? Number((curr.temperature_c - base.temperature_c).toFixed(1))
        : null;

    const powerDelta =
      curr?.power_w !== null &&
      curr?.power_w !== undefined &&
      base?.power_w !== null &&
      base?.power_w !== undefined
        ? Number((curr.power_w - base.power_w).toFixed(2))
        : null;

    rows.push({
      key,
      benchmark_tool: entry.meta.benchmark_tool,
      workload_name: entry.meta.workload_name,
      parameter_name: entry.meta.parameter_name,
      metric_category: ref.metric_category,
      unit: ref.unit,
      direction: rule.direction,
      warn_pct: rule.warn_pct,
      fail_pct: rule.fail_pct,
      min_repeat_runs: rule.min_repeat_runs,
      baseline: base,
      previous: prev,
      current: curr,
      delta_vs_baseline_pct: deltaBase,
      delta_vs_previous_pct: deltaPrev,
      health_vs_baseline_pct: healthBase,
      health_vs_previous_pct: healthPrev,
      status_vs_baseline: statusBase,
      status_vs_previous: statusPrev,
      primary_status: primaryStatus,
      config_mismatches: mismatches,
      temp_delta_c: tempDelta,
      power_delta_w: powerDelta,
    });
  }

  const evaluated = counts.pass + counts.improved + counts.warning + counts.fail;
  const coverage = rows.length ? Number(((evaluated / rows.length) * 100).toFixed(1)) : 0;
  const ranked = rows.filter((r) => r.health_vs_baseline_pct !== null);

  return {
    rows,
    summary: {
      total_metrics: rows.length,
      evaluated_metrics: evaluated,
      coverage_pct: coverage,
      pass_count: counts.pass,
      improved_count: counts.improved,
      warning_count: counts.warning,
      fail_count: counts.fail,
      missing_count: counts.missing,
      mismatched_count: counts.mismatched,
    },
    top_degradations: [...ranked]
      .filter((r) => (r.health_vs_baseline_pct ?? 0) < 0)
      .sort((a, b) => (a.health_vs_baseline_pct ?? 0) - (b.health_vs_baseline_pct ?? 0))
      .slice(0, 8),
    top_improvements: [...ranked]
      .filter((r) => (r.health_vs_baseline_pct ?? 0) > 0)
      .sort((a, b) => (b.health_vs_baseline_pct ?? 0) - (a.health_vs_baseline_pct ?? 0))
      .slice(0, 8),
  };
}
