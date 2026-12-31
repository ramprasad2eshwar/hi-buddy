import { useEffect, useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Thermometer,
  X,
  Zap,
} from 'lucide-react';
import type {
  AggregatedMeasurement,
  BenchmarkResult,
  ComparisonRow,
  FirmwareVersion,
  HostSystem,
  SSDVariant,
} from '../../types.ts';
import { EChartBox } from './EChartBox.tsx';
import { DeltaPill, DirectionBadge, StatusBadge, formatMetricValue } from './Badges.tsx';

interface MetricDetailModalProps {
  row: ComparisonRow | null;
  baselineFw: FirmwareVersion | undefined;
  previousFw: FirmwareVersion | undefined;
  currentFw: FirmwareVersion | undefined;
  allResults: BenchmarkResult[];
  variants: SSDVariant[];
  hosts: HostSystem[];
  isDark: boolean;
  canCreateRetest: boolean;
  onClose: () => void;
  onCreateRetest: (row: ComparisonRow) => void;
}

export function MetricDetailModal({
  row,
  baselineFw,
  previousFw,
  currentFw,
  allResults,
  variants,
  hosts,
  isDark,
  canCreateRetest,
  onClose,
  onCreateRetest,
}: MetricDetailModalProps) {
  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [row, onClose]);

  const variantMap = useMemo(() => Object.fromEntries(variants.map((v) => [v.id, v])), [variants]);
  const hostMap = useMemo(() => Object.fromEntries(hosts.map((h) => [h.id, h])), [hosts]);

  const runData = useMemo(() => {
    if (!row) return { baseRuns: [], prevRuns: [], currRuns: [] };
    const match = (fwId: string | undefined) =>
      fwId
        ? allResults
            .filter(
              (r) =>
                r.firmware_id === fwId &&
                r.benchmark_tool === row.benchmark_tool &&
                r.workload_name === row.workload_name &&
                r.parameter_name === row.parameter_name,
            )
            .sort((a, b) => a.run_index - b.run_index)
        : [];
    return {
      baseRuns: match(baselineFw?.id),
      prevRuns: match(previousFw?.id),
      currRuns: match(currentFw?.id),
    };
  }, [row, allResults, baselineFw?.id, previousFw?.id, currentFw?.id]);

  const chartOption: EChartsOption = useMemo(() => {
    if (!row) return {};
    const maxRuns = Math.max(
      runData.baseRuns.length,
      runData.prevRuns.length,
      runData.currRuns.length,
      1,
    );
    const categories = Array.from({ length: maxRuns }, (_, i) => `Run ${i + 1}`);
    const axisColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(52,68,96,0.45)' : 'rgba(203,213,225,0.65)';
    const textColor = isDark ? '#e2e8f0' : '#0f172a';

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: { color: textColor, fontSize: 12 },
      },
      legend: {
        top: 0,
        textStyle: { color: axisColor, fontSize: 11 },
      },
      grid: { left: 60, right: 20, top: 34, bottom: 28 },
      xAxis: {
        type: 'category',
        data: categories,
        axisLabel: { color: axisColor, fontSize: 11 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: 'value',
        name: row.unit,
        scale: true,
        nameTextStyle: { color: axisColor, fontSize: 10 },
        axisLabel: { color: axisColor, fontSize: 11 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      series: [
        {
          name: `Baseline (${baselineFw?.version ?? '—'})`,
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#64748b', borderRadius: [4, 4, 0, 0] },
          data: categories.map((_, i) => runData.baseRuns[i]?.value ?? null),
        },
        {
          name: `Previous (${previousFw?.version ?? '—'})`,
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: '#38bdf8', borderRadius: [4, 4, 0, 0] },
          data: categories.map((_, i) => runData.prevRuns[i]?.value ?? null),
        },
        {
          name: `Current (${currentFw?.version ?? '—'})`,
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: {
            color:
              row.primary_status === 'fail'
                ? '#e11d48'
                : row.primary_status === 'warning'
                  ? '#f59e0b'
                  : '#10b981',
            borderRadius: [4, 4, 0, 0],
          },
          data: categories.map((_, i) => runData.currRuns[i]?.value ?? null),
        },
      ],
    };
  }, [row, runData, baselineFw?.version, previousFw?.version, isDark]);

  if (!row) return null;

  const envRows: { label: string; get: (m: AggregatedMeasurement | null) => string; warn?: boolean }[] = [
    {
      label: 'SSD Variant',
      get: (m) => (m?.variant_id ? variantMap[m.variant_id]?.model_name ?? m.variant_id : '—'),
    },
    {
      label: 'Host Platform',
      get: (m) => (m?.host_id ? hostMap[m.host_id]?.name ?? m.host_id : '—'),
    },
    {
      label: 'PCIe Link',
      get: (m) =>
        m?.pcie_link_speed || m?.pcie_link_width
          ? `${m.pcie_link_speed ?? '?'} ${m.pcie_link_width ?? ''}`.trim()
          : '—',
    },
    {
      label: 'Host Power Plan',
      get: (m) => m?.host_power_plan ?? '—',
    },
    {
      label: 'Drive Fill %',
      get: (m) => (m?.drive_fill_pct !== null && m?.drive_fill_pct !== undefined ? `${m.drive_fill_pct}%` : '—'),
    },
    {
      label: 'Preconditioned',
      get: (m) =>
        m?.preconditioned === null || m?.preconditioned === undefined
          ? '—'
          : m.preconditioned
            ? 'Yes'
            : 'No',
    },
    {
      label: 'Composite Temp',
      get: (m) =>
        m?.temperature_c !== null && m?.temperature_c !== undefined ? `${m.temperature_c.toFixed(1)} °C` : 'N/R',
    },
    {
      label: 'Active Power',
      get: (m) =>
        m?.power_w !== null && m?.power_w !== undefined ? `${m.power_w.toFixed(2)} W` : 'N/R',
    },
    {
      label: 'Repeatability (CV%)',
      get: (m) =>
        m?.cv_pct !== null && m?.cv_pct !== undefined
          ? `${m.cv_pct.toFixed(2)}% (n=${m.run_count})`
          : m
            ? `— (n=${m.run_count})`
            : '—',
    },
    {
      label: 'Min / Median / Max',
      get: (m) =>
        m
          ? `${formatMetricValue(m.min)} / ${formatMetricValue(m.median)} / ${formatMetricValue(m.max)}`
          : '—',
    },
    {
      label: 'Latest Test Date',
      get: (m) => m?.latest_test_date || '—',
    },
  ];

  const isRowDiff = (getter: (m: AggregatedMeasurement | null) => string) => {
    const vals = [row.baseline, row.previous, row.current]
      .filter((m): m is AggregatedMeasurement => m !== null)
      .map((m) => getter(m))
      .filter((v) => v !== '—' && v !== 'N/R');
    return new Set(vals).size > 1;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/65 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${row.benchmark_tool} ${row.parameter_name} details`}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-borderc bg-surface-elevated shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 px-5 py-4 border-b border-borderc bg-surface-elevated/95 backdrop-blur">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-brand/15 text-brand font-semibold">
                {row.benchmark_tool}
              </span>
              <span className="text-xs font-mono text-ink-muted">{row.workload_name}</span>
              <StatusBadge status={row.primary_status} />
              <DirectionBadge direction={row.direction} />
            </div>
            <h3 className="text-lg font-bold text-ink mt-1 truncate">{row.parameter_name}</h3>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Thresholds: Warn at -{row.warn_pct}% · Fail at -{row.fail_pct}% · Min repeat runs: {row.min_repeat_runs}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* 3-Way Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: 'Approved Baseline', fw: baselineFw?.version ?? '—', m: row.baseline, delta: null },
              { label: 'Previous Tested', fw: previousFw?.version ?? '—', m: row.previous, delta: row.delta_vs_previous_pct },
              { label: 'Current Candidate', fw: currentFw?.version ?? '—', m: row.current, delta: row.delta_vs_baseline_pct },
            ].map((card, i) => (
              <div
                key={card.label}
                className={`rounded-xl border p-3.5 ${
                  i === 2
                    ? 'border-brand/40 bg-brand-soft/20'
                    : 'border-borderc bg-surface-muted/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span>{card.label}</span>
                  <span className="font-mono font-semibold text-ink-secondary">{card.fw}</span>
                </div>
                <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-ink">
                  {formatMetricValue(card.m?.mean, row.unit)}
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className="text-ink-muted">
                    {card.m ? `${card.m.run_count} run(s)` : 'Not measured'}
                  </span>
                  {i === 2 && <DeltaPill rawDelta={card.delta} direction={row.direction} />}
                  {i === 1 && row.delta_vs_previous_pct !== null && (
                    <span className="text-ink-muted">vs Curr: <DeltaPill rawDelta={row.delta_vs_previous_pct} direction={row.direction} /></span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Mismatch banner */}
          {row.config_mismatches.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300">
              <div className="flex items-center gap-2 font-semibold mb-1">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Configuration / Test-Condition Mismatch Detected
              </div>
              <ul className="list-disc list-inside space-y-0.5">
                {row.config_mismatches.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Individual Runs Chart */}
          <div className="rounded-xl border border-borderc bg-surface-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div>
                <h4 className="text-sm font-semibold text-ink">Run-by-Run Distribution</h4>
                <p className="text-xs text-ink-muted">
                  Inspect individual repeat runs to spot SLC cache decay, thermal drift, or single-run outliers.
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                <span className="inline-flex items-center gap-1 text-ink-secondary">
                  <Thermometer className="w-3.5 h-3.5 text-amber-500" />
                  {row.temp_delta_c !== null ? `${row.temp_delta_c > 0 ? '+' : ''}${row.temp_delta_c}°C` : 'N/R'}
                </span>
                <span className="inline-flex items-center gap-1 text-ink-secondary">
                  <Zap className="w-3.5 h-3.5 text-sky-500" />
                  {row.power_delta_w !== null ? `${row.power_delta_w > 0 ? '+' : ''}${row.power_delta_w}W` : 'N/R'}
                </span>
              </div>
            </div>
            <EChartBox option={chartOption} height={240} />
          </div>

          {/* Environment & Statistics Comparison Table */}
          <div className="rounded-xl border border-borderc overflow-hidden">
            <div className="px-4 py-2.5 bg-surface-muted border-b border-borderc flex items-center gap-2 text-xs font-semibold text-ink">
              <Cpu className="w-3.5 h-3.5 text-brand" />
              Side-by-Side Environment & Telemetry Matrix
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-borderc text-[11px] uppercase text-ink-muted bg-surface-elevated">
                  <tr>
                    <th className="px-4 py-2">Property</th>
                    <th className="px-3 py-2 font-mono">{baselineFw?.version ?? 'Baseline'}</th>
                    <th className="px-3 py-2 font-mono">{previousFw?.version ?? 'Previous'}</th>
                    <th className="px-3 py-2 font-mono">{currentFw?.version ?? 'Current'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderc">
                  {envRows.map((er) => {
                    const diff =
                      !['Min / Median / Max', 'Latest Test Date', 'Repeatability (CV%)'].includes(er.label) &&
                      isRowDiff(er.get);
                    return (
                      <tr key={er.label} className={diff ? 'bg-amber-500/5' : ''}>
                        <td className="px-4 py-2 font-medium text-ink-secondary flex items-center gap-1.5">
                          {er.label}
                          {diff && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-400">
                              diff
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink-muted">{er.get(row.baseline)}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink-muted">{er.get(row.previous)}</td>
                        <td className="px-3 py-2 font-mono text-[11px] font-semibold text-ink">{er.get(row.current)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-borderc">
            <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
              {row.primary_status === 'pass' || row.primary_status === 'improved' ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  Within configured validation tolerance.
                </>
              ) : (
                <>
                  <HardDrive className="w-3.5 h-3.5 text-amber-500" />
                  Review measured telemetry before signing off.
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={onClose} className="btn-secondary text-xs py-1.5 px-3">
                Close
              </button>
              {canCreateRetest && (
                <button
                  onClick={() => {
                    onCreateRetest(row);
                    onClose();
                  }}
                  className="btn-primary text-xs py-1.5 px-3"
                >
                  + Queue Retest Ticket
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
