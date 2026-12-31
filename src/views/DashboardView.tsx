import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Gauge,
  ShieldAlert,
  Thermometer,
  TrendingDown,
  TrendingUp,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  AnalysisReport,
  BenchmarkResult,
  ComparisonResult,
  ComparisonRow,
  ComparisonStatus,
  FirmwareVersion,
  Project,
  RetestTicket,
  SSDVariant,
} from '../types.ts';
import { REPEATABILITY_CV_WARN_PCT } from '../lib/calculations.ts';
import { EChartBox } from '../components/common/EChartBox.tsx';
import { DeltaPill, StatusBadge, formatMetricValue } from '../components/common/Badges.tsx';

interface DashboardViewProps {
  project: Project;
  variants: SSDVariant[];
  firmwares: FirmwareVersion[];
  projectResults: BenchmarkResult[];
  comparison: ComparisonResult;
  analysis: AnalysisReport;
  retests: RetestTicket[];
  baselineFw: FirmwareVersion | undefined;
  previousFw: FirmwareVersion | undefined;
  currentFw: FirmwareVersion | undefined;
  isDark: boolean;
  onNavigateComparison: (preset?: { status?: 'all' | ComparisonStatus; onlyMismatched?: boolean }) => void;
  onNavigateAnalysis: () => void;
  onSelectMetric: (row: ComparisonRow) => void;
}

export function DashboardView({
  project,
  variants,
  firmwares,
  projectResults,
  comparison,
  analysis,
  retests,
  baselineFw,
  previousFw,
  currentFw,
  isDark,
  onNavigateComparison,
  onNavigateAnalysis,
  onSelectMetric,
}: DashboardViewProps) {
  const [trendMetricKey, setTrendMetricKey] = useState<string>('');
  const [trendOverlay, setTrendOverlay] = useState<'temp' | 'power'>('temp');

  const axisColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(52,68,96,0.45)' : 'rgba(203,213,225,0.65)';
  const textColor = isDark ? '#e2e8f0' : '#0f172a';

  // Available trend series
  const trendOptions = useMemo(() => {
    const map = new Map<string, { label: string; tool: string; workload: string; param: string; unit: string }>();
    for (const r of projectResults) {
      const key = `${r.benchmark_tool}||${r.workload_name}||${r.parameter_name}`;
      if (!map.has(key)) {
        map.set(key, {
          label: `${r.benchmark_tool} · ${r.workload_name} · ${r.parameter_name}`,
          tool: r.benchmark_tool,
          workload: r.workload_name,
          param: r.parameter_name,
          unit: r.unit,
        });
      }
    }
    return Array.from(map.entries()).map(([key, v]) => ({ key, ...v }));
  }, [projectResults]);

  const activeTrendKey =
    trendMetricKey && trendOptions.some((t) => t.key === trendMetricKey)
      ? trendMetricKey
      : trendOptions[0]?.key ?? '';

  const trendChartOption: EChartsOption = useMemo(() => {
    const meta = trendOptions.find((t) => t.key === activeTrendKey);
    if (!meta) return {};
    const orderedFws = [...firmwares].sort((a, b) => a.release_date.localeCompare(b.release_date));
    const labels = orderedFws.map((f) => f.version);
    const values = orderedFws.map((fw) => {
      const rows = projectResults.filter(
        (r) =>
          r.firmware_id === fw.id &&
          r.benchmark_tool === meta.tool &&
          r.workload_name === meta.workload &&
          r.parameter_name === meta.param,
      );
      if (!rows.length) return null;
      return Number((rows.reduce((s, r) => s + r.value, 0) / rows.length).toFixed(2));
    });
    const isTemp = trendOverlay === 'temp';
    const overlayData = orderedFws.map((fw) => {
      const rows = projectResults.filter(
        (r) =>
          r.firmware_id === fw.id &&
          r.benchmark_tool === meta.tool &&
          r.workload_name === meta.workload &&
          r.parameter_name === meta.param &&
          (isTemp ? r.temperature_c !== null : r.power_w !== null),
      );
      if (!rows.length) return null;
      const sum = rows.reduce((s, r) => s + ((isTemp ? r.temperature_c : r.power_w) ?? 0), 0);
      return Number((sum / rows.length).toFixed(isTemp ? 1 : 2));
    });
    const overlayLabel = isTemp ? 'Composite Temp (°C)' : 'Active Power (W)';
    const overlayUnit = isTemp ? '°C' : 'W';
    const overlayColor = isTemp ? '#f59e0b' : '#a855f7';

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: { color: textColor, fontSize: 12 },
      },
      legend: {
        data: [`Mean (${meta.unit})`, overlayLabel],
        textStyle: { color: axisColor, fontSize: 11 },
        top: 0,
      },
      grid: { left: 58, right: 48, top: 38, bottom: 32 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: axisColor, fontSize: 11 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: [
        {
          type: 'value',
          name: meta.unit,
          scale: true,
          nameTextStyle: { color: axisColor, fontSize: 10 },
          axisLabel: { color: axisColor, fontSize: 11 },
          splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
        },
        {
          type: 'value',
          name: overlayUnit,
          scale: true,
          nameTextStyle: { color: axisColor, fontSize: 10 },
          axisLabel: { color: axisColor, fontSize: 11 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: `Mean (${meta.unit})`,
          type: 'line',
          smooth: true,
          symbolSize: 8,
          data: values,
          itemStyle: { color: '#38bdf8' },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(56,189,248,0.28)' },
                { offset: 1, color: 'rgba(56,189,248,0.02)' },
              ],
            },
          },
          lineStyle: { width: 2.5 },
        },
        {
          name: overlayLabel,
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbol: 'diamond',
          symbolSize: 7,
          data: overlayData,
          itemStyle: { color: overlayColor },
          lineStyle: { width: 2, type: 'dashed' },
        },
      ],
    };
  }, [activeTrendKey, trendOptions, trendOverlay, firmwares, projectResults, isDark, axisColor, gridColor, textColor]);

  // Regression Heatmap sorted by worst health first so regressions are always visible
  const heatmapRows = useMemo(() => {
    return [...comparison.rows]
      .filter((r) => r.health_vs_baseline_pct !== null || r.health_vs_previous_pct !== null)
      .sort((a, b) => (a.health_vs_baseline_pct ?? 0) - (b.health_vs_baseline_pct ?? 0))
      .slice(0, 16);
  }, [comparison.rows]);

  const heatmapOption: EChartsOption = useMemo(() => {
    // ECharts renders yIndex 0 at bottom, so reverse to keep worst regression at top
    const ordered = [...heatmapRows].reverse();
    const yLabels = ordered.map((r) => `${r.benchmark_tool}: ${r.parameter_name}`.slice(0, 30));
    const xLabels = ['vs Baseline', 'vs Previous'];
    const data: [number, number, number][] = [];
    ordered.forEach((r, idx) => {
      if (r.health_vs_baseline_pct !== null) data.push([0, idx, r.health_vs_baseline_pct]);
      if (r.health_vs_previous_pct !== null) data.push([1, idx, r.health_vs_previous_pct]);
    });

    return {
      tooltip: {
        position: 'top',
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: { color: textColor, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { value: [number, number, number] };
          const row = ordered[p.value[1]];
          const refLabel = p.value[0] === 0 ? 'Baseline' : 'Previous';
          const health = p.value[2];
          return `<b>${row.benchmark_tool} · ${row.workload_name}</b><br/>${row.parameter_name}<br/>Health ${refLabel}: <b>${health > 0 ? '+' : ''}${health.toFixed(2)}%</b>`;
        },
      },
      grid: { left: 185, right: 20, top: 12, bottom: 48 },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLabel: { color: axisColor, fontSize: 11, fontWeight: 600 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: 'category',
        data: yLabels,
        axisLabel: { color: axisColor, fontSize: 10.5 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      visualMap: {
        min: -12,
        max: 12,
        calculable: false,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        itemWidth: 11,
        itemHeight: 120,
        text: ['Improved', 'Regressed'],
        textStyle: { color: axisColor, fontSize: 10 },
        inRange: {
          color: ['#e11d48', '#f59e0b', isDark ? '#334155' : '#e2e8f0', '#38bdf8', '#10b981'],
        },
      },
      series: [
        {
          name: 'Health Δ%',
          type: 'heatmap',
          data,
          label: {
            show: true,
            fontSize: 10,
            fontWeight: 600,
            formatter: (params: unknown) => {
              const p = params as { value: [number, number, number] };
              return `${p.value[2] > 0 ? '+' : ''}${p.value[2].toFixed(1)}%`;
            },
            color: isDark ? '#f8fafc' : '#0f172a',
          },
          itemStyle: {
            borderColor: isDark ? '#111827' : '#ffffff',
            borderWidth: 2,
            borderRadius: 4,
          },
        },
      ],
    };
  }, [heatmapRows, isDark, axisColor, gridColor, textColor]);

  // Tool coverage bar chart
  const coverageOption: EChartsOption = useMemo(() => {
    const byTool = new Map<string, { total: number; evaluated: number; fails: number }>();
    for (const r of comparison.rows) {
      const entry = byTool.get(r.benchmark_tool) ?? { total: 0, evaluated: 0, fails: 0 };
      entry.total += 1;
      if (r.primary_status !== 'missing') entry.evaluated += 1;
      if (r.primary_status === 'fail') entry.fails += 1;
      byTool.set(r.benchmark_tool, entry);
    }
    const tools = Array.from(byTool.keys());
    const evaluatedCounts = tools.map((t) => byTool.get(t)!.evaluated);
    const totalCounts = tools.map((t) => byTool.get(t)!.total);

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: { color: textColor, fontSize: 12 },
      },
      legend: {
        top: 0,
        textStyle: { color: axisColor, fontSize: 10.5 },
      },
      grid: { left: 36, right: 16, top: 32, bottom: 52 },
      xAxis: {
        type: 'category',
        data: tools,
        axisLabel: { color: axisColor, fontSize: 10, rotate: 24 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: axisColor, fontSize: 11 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      series: [
        {
          name: 'Tracked',
          type: 'bar',
          data: totalCounts,
          itemStyle: { color: isDark ? '#334155' : '#cbd5e1', borderRadius: [4, 4, 0, 0] },
          barGap: '-100%',
        },
        {
          name: 'Evaluated',
          type: 'bar',
          data: evaluatedCounts,
          itemStyle: { color: '#38bdf8', borderRadius: [4, 4, 0, 0] },
        },
      ],
    };
  }, [comparison.rows, isDark, axisColor, gridColor, textColor]);

  // Status donut
  const statusDonutOption: EChartsOption = useMemo(() => {
    const s = comparison.summary;
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: { color: textColor, fontSize: 12 },
      },
      legend: {
        bottom: 0,
        textStyle: { color: axisColor, fontSize: 11 },
      },
      series: [
        {
          name: 'Gate Status',
          type: 'pie',
          radius: ['56%', '76%'],
          center: ['50%', '43%'],
          avoidLabelOverlap: false,
          itemStyle: { borderRadius: 4, borderColor: isDark ? '#111827' : '#ffffff', borderWidth: 2 },
          label: {
            show: true,
            position: 'center',
            formatter: `{val|${s.coverage_pct}%}\n{lbl|Coverage}`,
            rich: {
              val: { fontSize: 22, fontWeight: 700, color: textColor, lineHeight: 28 },
              lbl: { fontSize: 10.5, color: axisColor, lineHeight: 16 },
            },
          },
          data: [
            { value: s.improved_count, name: 'Improved', itemStyle: { color: '#10b981' } },
            { value: s.pass_count, name: 'Pass', itemStyle: { color: '#38bdf8' } },
            { value: s.warning_count, name: 'Warning', itemStyle: { color: '#f59e0b' } },
            { value: s.fail_count, name: 'Fail', itemStyle: { color: '#e11d48' } },
            { value: s.missing_count, name: 'Missing', itemStyle: { color: '#64748b' } },
          ].filter((d) => d.value > 0),
        },
      ],
    };
  }, [comparison.summary, isDark, axisColor, textColor]);

  // Telemetry & repeatability quality stats
  const telemetryQuality = useMemo(() => {
    const withCurrent = comparison.rows.filter((r) => r.current !== null);
    const total = withCurrent.length || 1;
    const tempCount = withCurrent.filter((r) => r.current?.temperature_c !== null).length;
    const powerCount = withCurrent.filter((r) => r.current?.power_w !== null).length;
    const noisyRows = withCurrent.filter((r) => (r.current?.cv_pct ?? 0) >= REPEATABILITY_CV_WARN_PCT);
    return {
      total: withCurrent.length,
      tempPct: Math.round((tempCount / total) * 100),
      powerPct: Math.round((powerCount / total) * 100),
      noisyCount: noisyRows.length,
      noisyRows,
    };
  }, [comparison.rows]);

  const s = comparison.summary;
  const openRetests = retests.filter((t) => t.status === 'open' || t.status === 'in_progress').length;

  const gateStyles =
    analysis.gate_level === 'hold'
      ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
      : analysis.gate_level === 'review'
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';

  const kpiCards: {
    label: string;
    value: string | number;
    sub: string;
    icon: typeof Activity;
    accent: 'default' | 'emerald' | 'amber' | 'rose' | 'sky';
    onClick: () => void;
  }[] = [
    {
      label: 'Test Coverage',
      value: `${s.coverage_pct}%`,
      sub: `${s.evaluated_metrics}/${s.total_metrics} metrics`,
      icon: Activity,
      accent: 'sky',
      onClick: () => onNavigateComparison({ status: 'all' }),
    },
    {
      label: 'Improved',
      value: s.improved_count,
      sub: 'Above +3% gain',
      icon: TrendingUp,
      accent: 'emerald',
      onClick: () => onNavigateComparison({ status: 'improved' }),
    },
    {
      label: 'Pass',
      value: s.pass_count,
      sub: 'Within tolerance',
      icon: CheckCircle2,
      accent: 'sky',
      onClick: () => onNavigateComparison({ status: 'pass' }),
    },
    {
      label: 'Warnings',
      value: s.warning_count,
      sub: 'Click to filter',
      icon: AlertTriangle,
      accent: 'amber',
      onClick: () => onNavigateComparison({ status: 'warning' }),
    },
    {
      label: 'Failures',
      value: s.fail_count,
      sub: `${openRetests} open retests`,
      icon: XCircle,
      accent: 'rose',
      onClick: () => onNavigateComparison({ status: 'fail' }),
    },
    {
      label: 'Config Flags',
      value: s.mismatched_count,
      sub: `${variants.length} SSD variant(s)`,
      icon: Cpu,
      accent: s.mismatched_count > 0 ? 'amber' : 'default',
      onClick: () => onNavigateComparison({ onlyMismatched: true }),
    },
  ];

  const accentRing: Record<string, string> = {
    default: 'bg-surface-muted text-ink-secondary',
    sky: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    emerald: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    amber: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    rose: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  };

  return (
    <div className="space-y-5">
      {/* Gate status banner */}
      <div className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${gateStyles}`}>
        <div className="flex items-start sm:items-center gap-3">
          {analysis.gate_level === 'hold' ? (
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 sm:mt-0" />
          ) : analysis.gate_level === 'review' ? (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 sm:mt-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 sm:mt-0" />
          )}
          <div>
            <p className="text-sm font-semibold">{analysis.gate_recommendation}</p>
            <p className="text-xs opacity-85 mt-0.5">
              {project.name} ({project.code}) · Comparing{' '}
              <span className="font-mono font-semibold">{baselineFw?.version ?? '—'}</span> (Baseline) vs{' '}
              <span className="font-mono font-semibold">{previousFw?.version ?? '—'}</span> (Prev) vs{' '}
              <span className="font-mono font-semibold">{currentFw?.version ?? '—'}</span> (Current)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={onNavigateAnalysis} className="btn-secondary text-xs py-1.5 px-3">
            Inspect Evidence ({analysis.findings.length})
          </button>
          <button onClick={() => onNavigateComparison({ status: 'all' })} className="btn-primary text-xs py-1.5 px-3">
            3-Way Matrix
          </button>
        </div>
      </div>

      {/* Interactive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="panel p-4 flex items-start justify-between gap-3 text-left hover:border-brand/50 hover:shadow-md transition group cursor-pointer"
              title={`Filter 3-Way Matrix by ${card.label}`}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-ink-muted uppercase tracking-wider truncate group-hover:text-brand transition">
                  {card.label}
                </p>
                <p className="mt-1.5 text-2xl font-bold text-ink tabular-nums leading-none">
                  {card.value}
                </p>
                <p className="mt-1.5 text-xs text-ink-muted truncate">{card.sub}</p>
              </div>
              <div className={`p-2.5 rounded-lg shrink-0 ${accentRing[card.accent]}`}>
                <Icon className="w-5 h-5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Analytics Row: Trend + Status Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="panel p-4 xl:col-span-2">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Firmware Performance & {trendOverlay === 'temp' ? 'Thermal' : 'Power'} Trend
              </h3>
              <p className="text-xs text-ink-muted">
                Mean across repeat runs vs {trendOverlay === 'temp' ? 'composite drive temperature' : 'active power draw'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-borderc bg-surface-muted p-0.5 text-[11px]">
                <button
                  onClick={() => setTrendOverlay('temp')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition ${
                    trendOverlay === 'temp'
                      ? 'bg-surface-elevated text-amber-600 dark:text-amber-400 shadow-sm'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Thermometer className="w-3 h-3" /> Temp
                </button>
                <button
                  onClick={() => setTrendOverlay('power')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition ${
                    trendOverlay === 'power'
                      ? 'bg-surface-elevated text-purple-600 dark:text-purple-400 shadow-sm'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Zap className="w-3 h-3" /> Power
                </button>
              </div>
              <select
                value={activeTrendKey}
                onChange={(e) => setTrendMetricKey(e.target.value)}
                className="input-field sm:w-72 text-xs py-1.5"
              >
                {trendOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <EChartBox option={trendChartOption} height={280} />
        </div>

        <div className="panel p-4 flex flex-col">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-ink">Validation Gate Breakdown</h3>
            <p className="text-xs text-ink-muted">Direction-aware status distribution</p>
          </div>
          <EChartBox option={statusDonutOption} height={235} />
          <div className="mt-auto pt-3 border-t border-borderc grid grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-lg bg-surface-muted px-2.5 py-1.5">
              <span className="text-ink-muted block">Temp Logged</span>
              <span className="font-mono font-semibold text-ink tabular-nums">{telemetryQuality.tempPct}%</span>
            </div>
            <div className="rounded-lg bg-surface-muted px-2.5 py-1.5">
              <span className="text-ink-muted block">Power Logged</span>
              <span className="font-mono font-semibold text-ink tabular-nums">{telemetryQuality.powerPct}%</span>
            </div>
            <div className="rounded-lg bg-surface-muted px-2.5 py-1.5">
              <span className="text-ink-muted block inline-flex items-center gap-1">
                <Gauge className="w-3 h-3" /> Noisy CV
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  telemetryQuality.noisyCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {telemetryQuality.noisyCount} metric{telemetryQuality.noisyCount === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Heatmap + Tool Coverage */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <div className="panel p-4 xl:col-span-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Regression Heatmap (Worst Health Δ% First)</h3>
              <p className="text-xs text-ink-muted">
                Green = improvement (including lower latency/power/temp), Red = regression
              </p>
            </div>
            <span className="text-[11px] text-ink-muted font-mono">Top {heatmapRows.length}</span>
          </div>
          <EChartBox option={heatmapOption} height={Math.max(300, heatmapRows.length * 24 + 68)} />
        </div>

        <div className="panel p-4 xl:col-span-2">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-ink">Benchmark Tool Coverage</h3>
            <p className="text-xs text-ink-muted">Evaluated vs tracked metrics per validation suite</p>
          </div>
          <EChartBox option={coverageOption} height={Math.max(300, heatmapRows.length * 24 + 68)} />
        </div>
      </div>

      {/* Top Degradations & Top Improvements (clickable drill-down!) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="panel overflow-hidden">
          <div className="px-4 py-3 border-b border-borderc flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-rose-500" />
              <h3 className="text-sm font-semibold text-ink">Top Degradations vs Baseline</h3>
            </div>
            <span className="text-xs text-ink-muted">Click any row to inspect runs</span>
          </div>
          <div className="divide-y divide-borderc">
            {comparison.top_degradations.length === 0 ? (
              <p className="p-4 text-xs text-ink-muted">No degradations measured against baseline firmware.</p>
            ) : (
              comparison.top_degradations.slice(0, 6).map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => onSelectMetric(row)}
                  className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-surface-muted/70 transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink truncate">
                      {row.benchmark_tool} · {row.workload_name}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {row.parameter_name} · {formatMetricValue(row.current?.mean, row.unit)} vs{' '}
                      {formatMetricValue(row.baseline?.mean, row.unit)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <DeltaPill rawDelta={row.delta_vs_baseline_pct} direction={row.direction} />
                    <StatusBadge status={row.primary_status} />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="panel overflow-hidden">
          <div className="px-4 py-3 border-b border-borderc flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-semibold text-ink">Top Improvements vs Baseline</h3>
            </div>
            <span className="text-xs text-ink-muted">Click any row to inspect runs</span>
          </div>
          <div className="divide-y divide-borderc">
            {comparison.top_improvements.length === 0 ? (
              <p className="p-4 text-xs text-ink-muted">No improvements recorded against baseline.</p>
            ) : (
              comparison.top_improvements.slice(0, 6).map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => onSelectMetric(row)}
                  className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-surface-muted/70 transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink truncate">
                      {row.benchmark_tool} · {row.workload_name}
                    </p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {row.parameter_name} · {formatMetricValue(row.current?.mean, row.unit)} vs{' '}
                      {formatMetricValue(row.baseline?.mean, row.unit)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <DeltaPill rawDelta={row.delta_vs_baseline_pct} direction={row.direction} />
                    <StatusBadge status={row.primary_status} />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
