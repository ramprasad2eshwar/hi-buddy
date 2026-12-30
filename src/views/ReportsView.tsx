import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import {
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
} from 'lucide-react';
import type {
  AnalysisReport,
  ComparisonResult,
  FirmwareVersion,
  Project,
  RetestTicket,
} from '../types.ts';
import { exportComparisonWorkbook, exportPrintablePdfReport } from '../lib/exporters.ts';
import { EChartBox } from '../components/common/EChartBox.tsx';

interface ReportsViewProps {
  project: Project;
  firmwares: FirmwareVersion[];
  baselineFw: string;
  previousFw: string;
  currentFw: string;
  comparison: ComparisonResult;
  analysis: AnalysisReport;
  retests: RetestTicket[];
  isDark: boolean;
  canEditRetests: boolean;
  onUpdateRetestStatus: (id: string, status: RetestTicket['status']) => void;
  onLogExportAudit: (format: 'excel' | 'pdf') => void;
}

export function ReportsView({
  project,
  firmwares,
  baselineFw,
  previousFw,
  currentFw,
  comparison,
  analysis,
  retests,
  isDark,
  canEditRetests,
  onUpdateRetestStatus,
  onLogExportAudit,
}: ReportsViewProps) {
  const projectRetests = retests.filter((t) => t.project_id === project.id);

  const historyChart: EChartsOption = useMemo(() => {
    const ordered = [...firmwares].sort((a, b) => a.release_date.localeCompare(b.release_date));
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 48, right: 20, top: 20, bottom: 32 },
      xAxis: {
        type: 'category',
        data: ordered.map((f) => f.version),
        axisLabel: { color: isDark ? '#94a3b8' : '#475569', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        name: 'Build Index',
        axisLabel: { color: isDark ? '#94a3b8' : '#475569', fontSize: 11 },
        splitLine: { lineStyle: { color: isDark ? 'rgba(52,68,96,0.4)' : '#e2e8f0', type: 'dashed' } },
      },
      series: [
        {
          type: 'bar',
          data: ordered.map((f, i) => ({
            value: i + 1,
            itemStyle: {
              color: f.is_approved ? '#10b981' : f.role === 'current' ? '#38bdf8' : '#64748b',
              borderRadius: [4, 4, 0, 0],
            },
          })),
        },
      ],
    };
  }, [firmwares, isDark]);

  const handleExcel = () => {
    exportComparisonWorkbook({
      project,
      baselineFw,
      previousFw,
      currentFw,
      comparison,
      analysis,
      retests: projectRetests,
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
      retests: projectRetests,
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
              Includes Executive Summary, 3-Way Firmware Comparison matrix, Regression Evidence sheet, and Retest Tracking queue. Generated locally with SheetJS (OpenPyXL on FastAPI backend).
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
              Formatted validation sign-off document with gate recommendation, KPI strip, comparison table, and regression evidence plan. Ready to print or save as PDF locally (ReportLab on FastAPI backend).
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
          <h3 className="text-sm font-semibold text-ink">Firmware Release History — {project.name}</h3>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
          <div className="lg:col-span-2">
            <EChartBox option={historyChart} height={190} />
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
                {projectRetests.filter((t) => t.status === 'open' || t.status === 'in_progress').length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Retest Tracking Queue */}
      <div className="panel overflow-hidden">
        <div className="px-4 py-3 border-b border-borderc flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-brand" />
            <h3 className="text-sm font-semibold text-ink">Retest Tracking Queue</h3>
          </div>
          <span className="text-xs text-ink-muted">{projectRetests.length} ticket(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-muted border-b border-borderc text-[11px] uppercase text-ink-muted">
              <tr>
                <th className="px-4 py-2.5">Priority</th>
                <th className="px-3 py-2.5">Tool / Workload</th>
                <th className="px-3 py-2.5">Reason & Evidence</th>
                <th className="px-3 py-2.5">Assignee</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderc">
              {projectRetests.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                    No retest tickets queued for this project.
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
