import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Filter,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Thermometer,
  Zap,
} from 'lucide-react';
import type {
  ComparisonResult,
  ComparisonRow,
  ComparisonStatus,
  FirmwareVersion,
  MetricCategory,
} from '../types.ts';
import { triggerTextDownload } from '../lib/parsers.ts';
import {
  DeltaPill,
  DirectionBadge,
  StatusBadge,
  formatMetricValue,
} from '../components/common/Badges.tsx';

type SortKey = 'tool' | 'parameter' | 'baseline' | 'previous' | 'current' | 'deltaBase' | 'deltaPrev' | 'status';

const STATUS_RANK: Record<ComparisonStatus, number> = {
  fail: 0,
  warning: 1,
  missing: 2,
  pass: 3,
  improved: 4,
};

interface ComparisonViewProps {
  firmwares: FirmwareVersion[];
  baselineFwId: string;
  previousFwId: string;
  currentFwId: string;
  onChangeBaseline: (id: string) => void;
  onChangePrevious: (id: string) => void;
  onChangeCurrent: (id: string) => void;
  requireMatchingConfig: boolean;
  onToggleMatchingConfig: (val: boolean) => void;
  comparison: ComparisonResult;
  canCreateRetest: boolean;
  onCreateRetestFromRow: (row: ComparisonRow) => void;
  onSelectMetric: (row: ComparisonRow) => void;
  presetFilter?: { status?: 'all' | ComparisonStatus; onlyMismatched?: boolean; nonce: number } | null;
}

export function ComparisonView({
  firmwares,
  baselineFwId,
  previousFwId,
  currentFwId,
  onChangeBaseline,
  onChangePrevious,
  onChangeCurrent,
  requireMatchingConfig,
  onToggleMatchingConfig,
  comparison,
  canCreateRetest,
  onCreateRetestFromRow,
  onSelectMetric,
  presetFilter,
}: ComparisonViewProps) {
  const [search, setSearch] = useState('');
  const [toolFilter, setToolFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MetricCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ComparisonStatus>('all');
  const [onlyMismatched, setOnlyMismatched] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('status');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    if (!presetFilter) return;
    if (presetFilter.status !== undefined) setStatusFilter(presetFilter.status);
    if (presetFilter.onlyMismatched !== undefined) setOnlyMismatched(presetFilter.onlyMismatched);
  }, [presetFilter]);

  const tools = useMemo(
    () => Array.from(new Set(comparison.rows.map((r) => r.benchmark_tool))).sort(),
    [comparison.rows],
  );

  const hasActiveFilters =
    search.trim() !== '' ||
    toolFilter !== 'all' ||
    categoryFilter !== 'all' ||
    statusFilter !== 'all' ||
    onlyMismatched;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = comparison.rows.filter((r) => {
      if (toolFilter !== 'all' && r.benchmark_tool !== toolFilter) return false;
      if (categoryFilter !== 'all' && r.metric_category !== categoryFilter) return false;
      if (statusFilter !== 'all' && r.primary_status !== statusFilter) return false;
      if (onlyMismatched && r.config_mismatches.length === 0) return false;
      if (q) {
        const hay = `${r.benchmark_tool} ${r.workload_name} ${r.parameter_name} ${r.unit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      switch (sortKey) {
        case 'tool':
          return mult * `${a.benchmark_tool} ${a.workload_name}`.localeCompare(`${b.benchmark_tool} ${b.workload_name}`);
        case 'parameter':
          return mult * a.parameter_name.localeCompare(b.parameter_name);
        case 'baseline':
          return mult * ((a.baseline?.mean ?? -Infinity) - (b.baseline?.mean ?? -Infinity));
        case 'previous':
          return mult * ((a.previous?.mean ?? -Infinity) - (b.previous?.mean ?? -Infinity));
        case 'current':
          return mult * ((a.current?.mean ?? -Infinity) - (b.current?.mean ?? -Infinity));
        case 'deltaBase':
          return mult * ((a.health_vs_baseline_pct ?? -9999) - (b.health_vs_baseline_pct ?? -9999));
        case 'deltaPrev':
          return mult * ((a.health_vs_previous_pct ?? -9999) - (b.health_vs_previous_pct ?? -9999));
        case 'status':
        default: {
          const diff = STATUS_RANK[a.primary_status] - STATUS_RANK[b.primary_status];
          if (diff !== 0) return mult * diff;
          return (a.health_vs_baseline_pct ?? 0) - (b.health_vs_baseline_pct ?? 0);
        }
      }
    });
    return list;
  }, [comparison.rows, search, toolFilter, categoryFilter, statusFilter, onlyMismatched, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'deltaBase' || key === 'deltaPrev' || key === 'status' ? 'asc' : 'asc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
    return sortDir === 'asc' ? <ArrowUp className="w-3 h-3 text-brand" /> : <ArrowDown className="w-3 h-3 text-brand" />;
  };

  const baseName = firmwares.find((f) => f.id === baselineFwId)?.version ?? 'Baseline';
  const prevName = firmwares.find((f) => f.id === previousFwId)?.version ?? 'Previous';
  const currName = firmwares.find((f) => f.id === currentFwId)?.version ?? 'Current';

  const exportFilteredCsv = () => {
    const header = [
      'Tool',
      'Workload',
      'Parameter',
      'Direction',
      'Unit',
      `Baseline (${baseName})`,
      `Previous (${prevName})`,
      `Current (${currName})`,
      'Delta vs Baseline (%)',
      'Delta vs Previous (%)',
      'Health vs Baseline (%)',
      'Status',
      'Current CV (%)',
      'Temp Delta (C)',
      'Power Delta (W)',
      'Config Mismatches',
    ];
    const escCsv = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      header.map(escCsv).join(','),
      ...filtered.map((r) =>
        [
          r.benchmark_tool,
          r.workload_name,
          r.parameter_name,
          r.direction,
          r.unit,
          r.baseline?.mean ?? '',
          r.previous?.mean ?? '',
          r.current?.mean ?? '',
          r.delta_vs_baseline_pct ?? '',
          r.delta_vs_previous_pct ?? '',
          r.health_vs_baseline_pct ?? '',
          r.primary_status,
          r.current?.cv_pct ?? '',
          r.temp_delta_c ?? '',
          r.power_delta_w ?? '',
          r.config_mismatches.join('; '),
        ]
          .map(escCsv)
          .join(','),
      ),
    ];
    triggerTextDownload(
      lines.join('\n'),
      `ssd_3way_compare_${currName.replace(/[^a-zA-Z0-9._-]/g, '_')}.csv`,
    );
  };

  const resetFilters = () => {
    setSearch('');
    setToolFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
    setOnlyMismatched(false);
  };

  return (
    <div className="space-y-4">
      {/* 3-Way Firmware Selector */}
      <div className="panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-brand" />
            <h3 className="text-sm font-semibold text-ink">Simultaneous 3-Way Firmware Comparison</h3>
          </div>
          <span className="text-[11px] text-ink-muted">Click any row to inspect individual repeat runs & environment diff</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-ink-muted uppercase tracking-wide mb-1">
              Approved Baseline FW
            </label>
            <select value={baselineFwId} onChange={(e) => onChangeBaseline(e.target.value)} className="input-field font-mono text-xs">
              {firmwares.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.version} {f.is_approved ? '✓' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-ink-muted uppercase tracking-wide mb-1">
              Previous Tested FW
            </label>
            <select value={previousFwId} onChange={(e) => onChangePrevious(e.target.value)} className="input-field font-mono text-xs">
              {firmwares.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.version}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-ink-muted uppercase tracking-wide mb-1">
              Current Candidate FW
            </label>
            <select value={currentFwId} onChange={(e) => onChangeCurrent(e.target.value)} className="input-field font-mono text-xs">
              {firmwares.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.version}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2.5 p-2 rounded-lg bg-surface-muted border border-borderc cursor-pointer text-xs text-ink-secondary h-[38px]">
            <input
              type="checkbox"
              checked={requireMatchingConfig}
              onChange={(e) => onToggleMatchingConfig(e.target.checked)}
              className="rounded border-borderc text-brand focus:ring-brand"
            />
            Hide mismatched configs
          </label>
        </div>
      </div>

      {/* Filters & Export */}
      <div className="panel p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tool, workload, parameter..."
            className="input-field pl-9 py-1.5 text-xs"
          />
        </div>
        <div className="flex items-center gap-1.5 text-xs text-ink-muted">
          <Filter className="w-3.5 h-3.5" />
        </div>
        <select value={toolFilter} onChange={(e) => setToolFilter(e.target.value)} className="input-field w-auto py-1.5 text-xs">
          <option value="all">All Tools</option>
          {tools.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | MetricCategory)}
          className="input-field w-auto py-1.5 text-xs"
        >
          <option value="all">All Categories</option>
          <option value="throughput">Throughput</option>
          <option value="iops">IOPS</option>
          <option value="latency">Latency</option>
          <option value="score">Score</option>
          <option value="temperature">Temperature</option>
          <option value="power">Power</option>
          <option value="custom">Custom</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ComparisonStatus)}
          className="input-field w-auto py-1.5 text-xs"
        >
          <option value="all">All Status</option>
          <option value="fail">Fail</option>
          <option value="warning">Warning</option>
          <option value="pass">Pass</option>
          <option value="improved">Improved</option>
          <option value="missing">Missing</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer px-2">
          <input
            type="checkbox"
            checked={onlyMismatched}
            onChange={(e) => setOnlyMismatched(e.target.checked)}
            className="rounded border-borderc"
          />
          Mismatches ({comparison.summary.mismatched_count})
        </label>
        {hasActiveFilters && (
          <button onClick={resetFilters} className="btn-ghost text-xs py-1 px-2">
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        )}
        <button onClick={exportFilteredCsv} className="btn-secondary text-xs py-1.5 px-2.5 ml-auto" title="Export filtered rows to CSV">
          <Download className="w-3.5 h-3.5" /> CSV ({filtered.length})
        </button>
      </div>

      {/* Comparison Matrix Table */}
      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-muted border-b border-borderc text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                <th className="px-3.5 py-2.5">
                  <button onClick={() => toggleSort('tool')} className="inline-flex items-center gap-1 hover:text-ink uppercase">
                    Tool / Workload {renderSortIcon('tool')}
                  </button>
                </th>
                <th className="px-3 py-2.5">
                  <button onClick={() => toggleSort('parameter')} className="inline-flex items-center gap-1 hover:text-ink uppercase">
                    Parameter {renderSortIcon('parameter')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-mono">
                  <button onClick={() => toggleSort('baseline')} className="inline-flex items-center gap-1 hover:text-ink ml-auto">
                    {baseName} {renderSortIcon('baseline')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-mono">
                  <button onClick={() => toggleSort('previous')} className="inline-flex items-center gap-1 hover:text-ink ml-auto">
                    {prevName} {renderSortIcon('previous')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-mono">
                  <button onClick={() => toggleSort('current')} className="inline-flex items-center gap-1 hover:text-ink ml-auto">
                    {currName} {renderSortIcon('current')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">
                  <button onClick={() => toggleSort('deltaBase')} className="inline-flex items-center gap-1 hover:text-ink ml-auto uppercase">
                    Δ vs Base {renderSortIcon('deltaBase')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">
                  <button onClick={() => toggleSort('deltaPrev')} className="inline-flex items-center gap-1 hover:text-ink ml-auto uppercase">
                    Δ vs Prev {renderSortIcon('deltaPrev')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-center">Telemetry Δ</th>
                <th className="px-3 py-2.5 text-center">
                  <button onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 hover:text-ink mx-auto uppercase">
                    Status {renderSortIcon('status')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderc text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-ink-muted">
                    No metrics match the active filters.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const health = row.health_vs_baseline_pct ?? 0;
                  const barPct = Math.min(100, Math.abs(health) * 6);
                  const barColor =
                    health >= 3
                      ? 'bg-emerald-500'
                      : health <= -row.fail_pct
                        ? 'bg-rose-500'
                        : health <= -row.warn_pct
                          ? 'bg-amber-500'
                          : 'bg-sky-400';

                  return (
                    <tr
                      key={row.key}
                      onClick={() => onSelectMetric(row)}
                      className={`hover:bg-surface-muted/70 transition cursor-pointer ${
                        row.config_mismatches.length > 0 ? 'bg-amber-500/5' : ''
                      }`}
                    >
                      <td className="px-3.5 py-2.5 align-top">
                        <div className="font-semibold text-ink">{row.benchmark_tool}</div>
                        <div className="text-[11px] text-ink-muted font-mono">{row.workload_name}</div>
                        {row.config_mismatches.length > 0 && (
                          <div
                            title={row.config_mismatches.join('\n')}
                            className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 text-[10px] font-medium"
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {row.config_mismatches.length} config mismatch
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-medium text-ink">{row.parameter_name}</div>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <DirectionBadge direction={row.direction} />
                          <span className="text-[10px] text-ink-muted tabular-nums">
                            W:-{row.warn_pct}% / F:-{row.fail_pct}%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink-secondary align-top">
                        {formatMetricValue(row.baseline?.mean, row.unit)}
                        {row.baseline && (
                          <div className="text-[10px] text-ink-muted">n={row.baseline.run_count}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink-secondary align-top">
                        {formatMetricValue(row.previous?.mean, row.unit)}
                        {row.previous && (
                          <div className="text-[10px] text-ink-muted">n={row.previous.run_count}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-ink align-top">
                        {formatMetricValue(row.current?.mean, row.unit)}
                        {row.current && (
                          <div
                            className={`text-[10px] ${
                              (row.current.cv_pct ?? 0) >= 5
                                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                : 'text-ink-muted'
                            }`}
                          >
                            n={row.current.run_count}
                            {row.current.cv_pct !== null ? ` · CV ${row.current.cv_pct}%` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right align-top">
                        <div className="flex flex-col items-end gap-1">
                          <DeltaPill rawDelta={row.delta_vs_baseline_pct} direction={row.direction} />
                          {row.health_vs_baseline_pct !== null && (
                            <div className="w-16 h-1.5 rounded-full bg-surface-subtle overflow-hidden" title={`Health ${health > 0 ? '+' : ''}${health.toFixed(2)}%`}>
                              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.max(8, barPct)}%` }} />
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right align-top">
                        <DeltaPill rawDelta={row.delta_vs_previous_pct} direction={row.direction} />
                      </td>
                      <td className="px-3 py-2.5 text-center align-top">
                        <div className="flex flex-col items-center gap-0.5 text-[10px] font-mono tabular-nums">
                          <span className={row.temp_delta_c !== null && row.temp_delta_c >= 5 ? 'text-amber-600 dark:text-amber-400 font-semibold inline-flex items-center gap-0.5' : 'text-ink-muted inline-flex items-center gap-0.5'}>
                            <Thermometer className="w-3 h-3" />
                            {row.temp_delta_c !== null ? `${row.temp_delta_c > 0 ? '+' : ''}${row.temp_delta_c}°C` : 'N/R'}
                          </span>
                          <span className="text-ink-muted inline-flex items-center gap-0.5">
                            <Zap className="w-3 h-3" />
                            {row.power_delta_w !== null ? `${row.power_delta_w > 0 ? '+' : ''}${row.power_delta_w}W` : 'N/R'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center align-top">
                        <StatusBadge status={row.primary_status} />
                      </td>
                      <td className="px-3 py-2.5 text-right align-top">
                        {canCreateRetest && (row.primary_status === 'fail' || row.primary_status === 'warning' || row.config_mismatches.length > 0) ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onCreateRetestFromRow(row);
                            }}
                            className="text-[11px] font-medium text-brand hover:underline whitespace-nowrap"
                          >
                            + Retest
                          </button>
                        ) : (
                          <span className="text-[11px] text-ink-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
