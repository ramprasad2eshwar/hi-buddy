import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import {
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  AnalysisReport,
  BenchmarkResult,
  BenchmarkTool,
  ComparisonResult,
  FirmwareVersion,
  Project,
  RetestTicket,
} from '../types.ts';
import { BENCHMARK_TOOLS } from '../lib/parsers.ts';
import { exportComparisonWorkbook, exportPrintablePdfReport } from '../lib/exporters.ts';
import { EChartBox } from '../components/common/EChartBox.tsx';

interface ReportsViewProps {
  project: Project;
  firmwares: FirmwareVersion[];
  projectResults: BenchmarkResult[];
  baselineFw: string;
  previousFw: string;
  currentFw: string;
  comparison: ComparisonResult;
  analysis: AnalysisReport;
  latestSummaryMarkdown: string;
  retests: RetestTicket[];
  isDark: boolean;
  canEditRetests: boolean;
  onUpdateRetestStatus: (id: string, status: RetestTicket['status']) => void;
  onDeleteRetest: (id: string) => void;
  onCreateManualRetest: (
    tool: BenchmarkTool,
    workload: string,
    param: string,
    reason: string,
    priority: RetestTicket['priority'],
  ) => void;
  onLogExportAudit: (format: 'excel' | 'pdf') => void;
}

export function ReportsView({
  project,
  firmwares,
  projectResults,
  baselineFw,
  previousFw,
  currentFw,
  comparison,
  analysis,
  latestSummaryMarkdown,
  retests,
  isDark,
  canEditRetests,
  onUpdateRetestStatus,
  onDeleteRetest,
  onCreateManualRetest,
  onLogExportAudit,
}: ReportsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | RetestTicket['status']>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [rTool, setRTool] = useState<BenchmarkTool>('FIO');
  const [rWorkload, setRWorkload] = useState('');
  const [rParam, setRParam] = useState('');
  const [rReason, setRReason] = useState('');
  const [rPriority, setRPriority] = useState<RetestTicket['priority']>('high');

  const projectRetests = useMemo(() => {
    const base = retests.filter((t) => t.project_id === project.id);
    if (statusFilter === 'all') return base;
    return base.filter((t) => t.status === statusFilter);
  }, [retests, project.id, statusFilter]);

  const allProjectRetests = useMemo(() => retests.filter((t) => t.project_id === project.id), [retests, project.id]);

  // Real measurement counts per firmware build
  const historyChart: EChartsOption = useMemo(() => {
    const ordered = [...firmwares].sort((a, b) => a.release_date.localeCompare(b.release_date));
    const counts = ordered.map((f) => projectResults.filter((r) => r.firmware_id === f.id).length);
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: { color: isDark ? '#e2e8f0' : '#0f172a', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = params as { dataIndex: number; value: number }[];
          const idx = arr[0]?.dataIndex ?? 0;
          const fw = ordered[idx];
          if (!fw) return '';
          return `<b>${fw.version}</b> (${fw.role})<br/>Released: ${fw.release_date}<br/>Benchmark rows: <b>${arr[0].value}</b>${fw.is_approved ? '<br/>✓ Approved Baseline' : ''}`;
        },
      },
      grid: { left: 48, right: 20, top: 20, bottom: 32 },
      xAxis: {
        type: 'category',
        data: ordered.map((f) => f.version),
        axisLabel: { color: isDark ? '#94a3b8' : '#475569', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        name: 'Rows',
        minInterval: 1,
        nameTextStyle: { color: isDark ? '#94a3b8' : '#475569', fontSize: 10 },
        axisLabel: { color: isDark ? '#94a3b8' : '#475569', fontSize: 11 },
        splitLine: { lineStyle: { color: isDark ? 'rgba(52,68,96,0.4)' : '#e2e8f0', type: 'dashed' } },
      },
      series: [
        {
          name: 'Captured Rows',
          type: 'bar',
          barMaxWidth: 46,
          data: ordered.map((f, i) => ({
            value: counts[i],
            itemStyle: {
              color: f.is_approved ? '#10b981' : f.role === 'current' ? '#38bdf8' : '#64748b',
              borderRadius: [4, 4, 0, 0],
            },
          })),
        },
      ],
    };
  }, [firmwares, projectResults, isDark]);

  const handleExcel = () => {
    exportComparisonWorkbook({
      project,
      baselineFw,
      previousFw,
      currentFw,
      comparison,
      analysis,
      retests: allProjectRetests,
      summaryMarkdown: latestSummaryMarkdown,
    });
    onLogExportAudit('excel');
  };

  const handlePdf = () => {
    exportPrintablePdfReport({
      project,
      baselineFw,
      previousFw,
      currentFw,
      comparison,
      analysis,
      retests: allProjectRetests,
      summaryMarkdown: latestSummaryMarkdown,
    });
    onLogExportAudit('pdf');
  };

  const priorityColors: Record<RetestTicket['priority'], string> = {
    critical: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
    high: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    medium: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    low: 'bg-slate-500/15 text-slate-600 dark:text-slate-400',
  };

  return (
    <div className="space-y-5">
      {/* Export cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="panel p-5 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 mb-1">
              <FileSpreadsheet className="w-5 h-5" />
              <h3 className="text-sm font-semibold text-ink">Multi-Sheet Excel Report (.xlsx)</h3>
            </div>
            <p className="text-xs text-ink-muted">
              Includes Executive Summary, 3-Way Firmware Comparison matrix, Regression Evidence, Retest Queue, and Team-Lead Summary sheet. Generated locally with SheetJS.
            </p>
            <button onClick={handleExcel} className="btn-primary text-xs mt-4">
              <Download className="w-3.5 h-3.5" />
              Download Excel Workbook
            </button>
          </div>
        </div>

        <div className="panel p-5 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 mb-1">
              <FileText className="w-5 h-5" />
              <h3 className="text-sm font-semibold text-ink">Executive PDF Report</h3>
            </div>
            <p className="text-xs text-ink-muted">
              Formatted validation sign-off document with gate recommendation, KPI strip, comparison table, lead summary, and regression evidence plan. Ready to print or save as PDF locally.
            </p>
            <button onClick={handlePdf} className="btn-secondary text-xs mt-4">
              <Printer className="w-3.5 h-3.5" />
              Open Printable PDF Report
            </button>
          </div>
        </div>
      </div>

      {/* Project History Snapshot */}
      <div className="panel p-4">
        <div className="flex items-center gap-2 mb-2">
          <ClipboardList className="w-4 h-4 text-brand" />
          <h3 className="text-sm font-semibold text-ink">Firmware Data Coverage History — {project.name}</h3>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
          <div className="lg:col-span-2">
            <EChartBox option={historyChart} height={195} />
          </div>
          <div className="space-y-2 text-xs">
            <div className="p-3 rounded-lg bg-surface-muted border border-borderc">
              <span className="text-ink-muted block">Total Tracked Metrics</span>
              <span className="text-lg font-bold text-ink tabular-nums">{comparison.summary.total_metrics}</span>
            </div>
            <div className="p-3 rounded-lg bg-surface-muted border border-borderc">
              <span className="text-ink-muted block">Regression Findings</span>
              <span className="text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums">{analysis.findings.length}</span>
            </div>
            <div className="p-3 rounded-lg bg-surface-muted border border-borderc">
              <span className="text-ink-muted block">Open / Active Retests</span>
              <span className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                {allProjectRetests.filter((t) => t.status === 'open' || t.status === 'in_progress').length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Retest Tracking Queue */}
      <div className="panel overflow-hidden">
        <div className="px-4 py-3 border-b border-borderc flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-brand" />
            <h3 className="text-sm font-semibold text-ink">Retest Tracking Queue</h3>
            <span className="text-xs text-ink-muted">({projectRetests.length} shown)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | RetestTicket['status'])}
              className="input-field py-1 text-xs w-auto"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="waived">Waived</option>
            </select>
            {canEditRetests && (
              <button
                onClick={() => setShowAddForm((s) => !s)}
                className="btn-primary text-xs py-1 px-2.5"
              >
                <Plus className="w-3.5 h-3.5" /> New Ticket
              </button>
            )}
          </div>
        </div>

        {showAddForm && canEditRetests && (
          <form
            className="p-4 bg-surface-muted/50 border-b border-borderc grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (!rWorkload.trim() || !rParam.trim()) return;
              onCreateManualRetest(
                rTool,
                rWorkload.trim(),
                rParam.trim(),
                rReason.trim() || 'Manual validation retest request.',
                rPriority,
              );
              setRWorkload('');
              setRParam('');
              setRReason('');
              setShowAddForm(false);
            }}
          >
            <div>
              <label className="text-[10px] text-ink-muted uppercase">Tool</label>
              <select value={rTool} onChange={(e) => setRTool(e.target.value as BenchmarkTool)} className="input-field text-xs py-1.5">
                {BENCHMARK_TOOLS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-ink-muted uppercase">Workload</label>
              <input value={rWorkload} onChange={(e) => setRWorkload(e.target.value)} placeholder="e.g. 4K RandRead QD64" className="input-field text-xs py-1.5" required />
            </div>
            <div>
              <label className="text-[10px] text-ink-muted uppercase">Parameter</label>
              <input value={rParam} onChange={(e) => setRParam(e.target.value)} placeholder="e.g. p99 Latency" className="input-field text-xs py-1.5" required />
            </div>
            <div>
              <label className="text-[10px] text-ink-muted uppercase">Priority & Reason</label>
              <div className="flex gap-1.5">
                <select value={rPriority} onChange={(e) => setRPriority(e.target.value as RetestTicket['priority'])} className="input-field text-xs py-1.5 w-24">
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <input value={rReason} onChange={(e) => setRReason(e.target.value)} placeholder="Reason..." className="input-field text-xs py-1.5 flex-1 min-w-0" />
              </div>
            </div>
            <button type="submit" className="btn-primary text-xs py-1.5">
              Create Ticket
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-muted border-b border-borderc text-[11px] uppercase text-ink-muted">
              <tr>
                <th className="px-4 py-2.5">Priority</th>
                <th className="px-3 py-2.5">Tool / Workload</th>
                <th className="px-3 py-2.5">Reason & Evidence</th>
                <th className="px-3 py-2.5">Assignee</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderc">
              {projectRetests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                    No retest tickets match this filter.
                  </td>
                </tr>
              ) : (
                projectRetests.map((t) => (
                  <tr key={t.id} className="hover:bg-surface-muted/40">
                    <td className="px-4 py-3 align-top">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${priorityColors[t.priority]}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <div className="font-semibold text-ink">{t.benchmark_tool}</div>
                      <div className="font-mono text-[11px] text-ink-muted">{t.workload_name} · {t.parameter_name}</div>
                    </td>
                    <td className="px-3 py-3 align-top max-w-md">
                      <p className="text-ink-secondary">{t.reason}</p>
                      {t.evidence_notes && <p className="text-[11px] text-ink-muted mt-1">{t.evidence_notes}</p>}
                    </td>
                    <td className="px-3 py-3 align-top text-ink-secondary whitespace-nowrap">{t.assignee}</td>
                    <td className="px-3 py-3 align-top">
                      <select
                        value={t.status}
                        disabled={!canEditRetests}
                        onChange={(e) => onUpdateRetestStatus(t.id, e.target.value as RetestTicket['status'])}
                        className="input-field text-xs py-1 w-32"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="completed">Completed</option>
                        <option value="waived">Waived</option>
                      </select>
                    </td>
                    <td className="px-3 py-3 align-top text-right">
                      {canEditRetests && (
                        <button
                          onClick={() => onDeleteRetest(t.id)}
                          className="text-ink-muted hover:text-rose-500 p-1"
                          title="Delete retest ticket"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
