import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  FileText,
  Info,
  Lock,
  Pencil,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import type {
  AnalysisReport,
  AnalysisSummaryDoc,
  BenchmarkTool,
  MetricDirection,
  Project,
  RetestTicket,
  ThresholdRule,
} from '../types.ts';
import { BENCHMARK_TOOLS } from '../lib/parsers.ts';
import { DeltaPill } from '../components/common/Badges.tsx';
import { MarkdownPreview } from '../components/common/MarkdownPreview.tsx';

interface AnalysisViewProps {
  project: Project;
  analysis: AnalysisReport;
  baselineFw: string;
  previousFw: string;
  currentFw: string;
  thresholds: ThresholdRule[];
  savedSummaries: AnalysisSummaryDoc[];
  existingRetests: RetestTicket[];
  canEdit: boolean;
  onAddThreshold: (rule: Omit<ThresholdRule, 'id'>) => void;
  onDeleteThreshold: (id: string) => void;
  onSaveSummary: (markdown: string, status: 'draft' | 'reviewed' | 'approved') => void;
  onCreateRetestFromFinding: (finding: AnalysisReport['findings'][number]) => void;
  onBatchCreateFailRetests: (findings: AnalysisReport['findings']) => void;
}

export function AnalysisView({
  project,
  analysis,
  baselineFw,
  previousFw,
  currentFw,
  thresholds,
  savedSummaries,
  existingRetests,
  canEdit,
  onAddThreshold,
  onDeleteThreshold,
  onSaveSummary,
  onCreateRetestFromFinding,
  onBatchCreateFailRetests,
}: AnalysisViewProps) {
  const [markdown, setMarkdown] = useState(analysis.summary_markdown);
  const [summaryStatus, setSummaryStatus] = useState<'draft' | 'reviewed' | 'approved'>('draft');
  const [summaryMode, setSummaryMode] = useState<'edit' | 'preview'>('edit');
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Findings filter
  const [severityFilter, setSeverityFilter] = useState<'all' | 'fail' | 'warning'>('all');
  const [findingSearch, setFindingSearch] = useState('');

  // Threshold form
  const [thTool, setThTool] = useState<string>('*');
  const [thParam, setThParam] = useState<string>('*');
  const [thDir, setThDir] = useState<MetricDirection>('higher_is_better');
  const [thWarn, setThWarn] = useState(3);
  const [thFail, setThFail] = useState(7);
  const [thMinRuns, setThMinRuns] = useState(3);
  const [thNotes, setThNotes] = useState('');
  const [thError, setThError] = useState('');

  useEffect(() => {
    setMarkdown(analysis.summary_markdown);
  }, [analysis.summary_markdown]);

  const filteredFindings = useMemo(() => {
    const q = findingSearch.trim().toLowerCase();
    return analysis.findings.filter((f) => {
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (q) {
        const hay = `${f.benchmark_tool} ${f.workload_name} ${f.parameter_name} ${f.evidence.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analysis.findings, severityFilter, findingSearch]);

  const openTicketKeys = useMemo(
    () =>
      new Set(
        existingRetests
          .filter((t) => t.status === 'open' || t.status === 'in_progress')
          .map((t) => `${t.benchmark_tool}||${t.workload_name}||${t.parameter_name}`),
      ),
    [existingRetests],
  );

  const unqueuedFails = useMemo(
    () =>
      analysis.findings.filter(
        (f) =>
          f.severity === 'fail' &&
          !openTicketKeys.has(`${f.benchmark_tool}||${f.workload_name}||${f.parameter_name}`),
      ),
    [analysis.findings, openTicketKeys],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSave = () => {
    onSaveSummary(markdown, summaryStatus);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (thFail <= thWarn) {
      setThError('Fail threshold % must be strictly greater than Warning threshold %.');
      return;
    }
    setThError('');
    onAddThreshold({
      project_id: project.id,
      benchmark_tool: thTool,
      parameter_name: thParam.trim() || '*',
      direction: thDir,
      warn_pct: Number(thWarn),
      fail_pct: Number(thFail),
      min_repeat_runs: Number(thMinRuns),
      notes: thNotes.trim(),
    });
    setThParam('*');
    setThNotes('');
  };

  const projectRules = thresholds.filter((t) => t.project_id === null || t.project_id === project.id);

  return (
    <div className="space-y-5">
      {/* Privacy & Evidence Guarantee banner */}
      <div className="panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-sky-500/30 bg-sky-500/5">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Deterministic On-Premise Analysis — Evidence Only
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Zero external AI calls. Every finding checks recorded workload metadata, thermal Δ, power Δ, PCIe link negotiation, drive fill, preconditioning, and run repeatability. Missing telemetry is explicitly flagged — never fabricated.
            </p>
          </div>
        </div>
        <div className="text-xs font-mono text-ink-muted shrink-0">
          {analysis.findings.length} finding(s) · {analysis.missing_telemetry_count} missing-telemetry note(s)
        </div>
      </div>

      {/* Findings header & filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-sm font-semibold text-ink">Detected Regressions & Evidence Checks</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={findingSearch}
                onChange={(e) => setFindingSearch(e.target.value)}
                placeholder="Filter findings..."
                className="input-field pl-8 py-1 text-xs w-44"
              />
            </div>
            <div className="inline-flex rounded-lg border border-borderc bg-surface-muted p-0.5 text-[11px]">
              {(['all', 'fail', 'warning'] as const).map((sev) => (
                <button
                  key={sev}
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-2.5 py-1 rounded-md font-medium capitalize transition ${
                    severityFilter === sev
                      ? 'bg-surface-elevated text-ink shadow-sm'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
            {canEdit && unqueuedFails.length > 0 && (
              <button
                onClick={() => onBatchCreateFailRetests(unqueuedFails)}
                className="btn-primary text-xs py-1 px-2.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Queue {unqueuedFails.length} Fail Retest{unqueuedFails.length === 1 ? '' : 's'}
              </button>
            )}
          </div>
        </div>

        {analysis.findings.length === 0 ? (
          <div className="panel p-6 text-center">
            <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-ink">No regressions breach current thresholds</p>
            <p className="text-xs text-ink-muted mt-1">
              All evaluated metrics for {currentFw} meet tolerances against {baselineFw} and {previousFw}.
            </p>
          </div>
        ) : filteredFindings.length === 0 ? (
          <div className="panel p-6 text-center text-xs text-ink-muted">
            No findings match the current filter.
          </div>
        ) : (
          filteredFindings.map((f) => {
            const ticketExists = openTicketKeys.has(`${f.benchmark_tool}||${f.workload_name}||${f.parameter_name}`);
            return (
              <div
                key={f.id}
                className={`panel p-4 border-l-4 ${
                  f.severity === 'fail' ? 'border-l-rose-500' : 'border-l-amber-500'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-borderc">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          f.severity === 'fail'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {f.severity}
                      </span>
                      <span className="text-sm font-semibold text-ink">
                        {f.benchmark_tool} · {f.workload_name} — {f.parameter_name}
                      </span>
                      {ticketExists && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[10px] font-semibold">
                          Retest queued
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
                      Baseline: {f.baseline_value ?? '—'} {f.unit} → Previous: {f.previous_value ?? '—'} {f.unit} → Current:{' '}
                      <strong className="text-ink">{f.current_value ?? '—'} {f.unit}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <DeltaPill rawDelta={f.delta_vs_baseline_pct} direction={f.direction} />
                    {canEdit && (
                      <button
                        onClick={() => onCreateRetestFromFinding(f)}
                        className="btn-secondary text-xs py-1 px-2.5"
                      >
                        + Log Retest
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-3 text-xs">
                  <div>
                    <p className="font-semibold text-ink uppercase tracking-wide text-[10px] mb-1.5">
                      Measured Evidence & Gaps
                    </p>
                    {f.evidence.length > 0 ? (
                      <ul className="space-y-1 text-ink-secondary">
                        {f.evidence.map((ev, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                            <span>{ev}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-ink-muted italic">No environmental mismatch found in recorded fields.</p>
                    )}
                    {f.missing_measurements.map((m, i) => (
                      <p key={i} className="mt-1.5 flex items-start gap-1.5 text-ink-muted">
                        <Info className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
                        <span>{m}</span>
                      </p>
                    ))}
                  </div>

                  <div>
                    <p className="font-semibold text-ink uppercase tracking-wide text-[10px] mb-1.5">
                      Hypotheses & Investigation Steps
                    </p>
                    <ul className="space-y-1 list-disc list-inside text-ink-secondary">
                      {f.possible_causes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                      {f.investigation_steps.map((s, i) => (
                        <li key={`s-${i}`}>{s}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <p className="font-semibold text-ink uppercase tracking-wide text-[10px] mb-1.5">
                      Recommended Retests
                    </p>
                    <ul className="space-y-1.5 text-ink-secondary">
                      {f.recommended_retests.map((r, i) => (
                        <li key={i} className="p-2 rounded-lg bg-surface-muted border border-borderc">
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Editable Engineering Summary + Thresholds */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="panel p-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-brand" />
              <h3 className="text-sm font-semibold text-ink">Editable Team-Lead Summary</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-borderc bg-surface-muted p-0.5 text-[11px]">
                <button
                  onClick={() => setSummaryMode('edit')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
                    summaryMode === 'edit' ? 'bg-surface-elevated text-ink shadow-sm' : 'text-ink-muted'
                  }`}
                >
                  <Pencil className="w-3 h-3" /> Edit
                </button>
                <button
                  onClick={() => setSummaryMode('preview')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
                    summaryMode === 'preview' ? 'bg-surface-elevated text-ink shadow-sm' : 'text-ink-muted'
                  }`}
                >
                  <Eye className="w-3 h-3" /> Preview
                </button>
              </div>
              <select
                value={summaryStatus}
                onChange={(e) => setSummaryStatus(e.target.value as 'draft' | 'reviewed' | 'approved')}
                className="input-field w-auto py-1 text-xs"
                disabled={!canEdit}
              >
                <option value="draft">Draft</option>
                <option value="reviewed">Reviewed</option>
                <option value="approved">Approved</option>
              </select>
              <button onClick={handleCopy} className="btn-secondary text-xs py-1 px-2.5">
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              {canEdit && (
                <button onClick={handleSave} className="btn-primary text-xs py-1 px-2.5">
                  <Save className="w-3.5 h-3.5" />
                  {savedNotice ? 'Saved!' : 'Save'}
                </button>
              )}
            </div>
          </div>
          {summaryMode === 'edit' ? (
            <textarea
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              readOnly={!canEdit}
              rows={15}
              className="input-field font-mono text-xs leading-relaxed flex-1 resize-y"
            />
          ) : (
            <div className="rounded-lg bg-surface-muted border border-borderc p-4 overflow-y-auto max-h-[380px] flex-1">
              <MarkdownPreview content={markdown} />
            </div>
          )}
          {savedSummaries.length > 0 && (
            <div className="mt-3 pt-3 border-t border-borderc">
              <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wide mb-1.5">
                Saved Revisions ({savedSummaries.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {savedSummaries.slice(0, 4).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setMarkdown(s.body_markdown)}
                    className="px-2 py-1 rounded bg-surface-muted border border-borderc text-[11px] text-ink-secondary hover:text-ink"
                  >
                    {s.status.toUpperCase()} · {s.updated_at.slice(0, 10)} ({s.authored_by})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Threshold configuration */}
        <div className="panel p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-brand" />
            <div>
              <h3 className="text-sm font-semibold text-ink">Configurable Regression Thresholds</h3>
              <p className="text-xs text-ink-muted">
                Specificity: Parameter → Benchmark → Project → Global Default
              </p>
            </div>
          </div>

          <div className="overflow-x-auto border border-borderc rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted border-b border-borderc text-[10px] uppercase text-ink-muted">
                <tr>
                  <th className="px-2.5 py-2">Scope</th>
                  <th className="px-2 py-2">Tool</th>
                  <th className="px-2 py-2">Parameter</th>
                  <th className="px-2 py-2 text-right">Warn / Fail</th>
                  <th className="px-2 py-2 text-right">Runs</th>
                  <th className="px-2 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderc">
                {projectRules.map((r) => (
                  <tr key={r.id}>
                    <td className="px-2.5 py-2 font-medium text-ink">
                      {r.project_id ? 'Project' : 'Global'}
                    </td>
                    <td className="px-2 py-2 font-mono">{r.benchmark_tool}</td>
                    <td className="px-2 py-2 font-mono">{r.parameter_name}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">
                      <span className="text-amber-600 dark:text-amber-400">-{r.warn_pct}%</span> /{' '}
                      <span className="text-rose-600 dark:text-rose-400">-{r.fail_pct}%</span>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.min_repeat_runs}</td>
                    <td className="px-2 py-2 text-right">
                      {canEdit && r.project_id && (
                        <button
                          onClick={() => onDeleteThreshold(r.id)}
                          className="text-ink-muted hover:text-rose-500"
                          title="Delete rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {canEdit && (
            <form onSubmit={handleAddRule} className="space-y-2.5 pt-2 border-t border-borderc">
              <p className="text-xs font-semibold text-ink">Add Project Threshold Override</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <select value={thTool} onChange={(e) => setThTool(e.target.value)} className="input-field text-xs py-1.5">
                  <option value="*">Any Tool (*)</option>
                  {BENCHMARK_TOOLS.map((t: BenchmarkTool) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  value={thParam}
                  onChange={(e) => setThParam(e.target.value)}
                  placeholder="Parameter (* for any)"
                  className="input-field text-xs py-1.5"
                />
                <select
                  value={thDir}
                  onChange={(e) => setThDir(e.target.value as MetricDirection)}
                  className="input-field text-xs py-1.5"
                >
                  <option value="higher_is_better">Higher is better</option>
                  <option value="lower_is_better">Lower is better</option>
                </select>
                <div>
                  <label className="text-[10px] text-ink-muted">Warn %</label>
                  <input type="number" step="0.5" min="0.5" value={thWarn} onChange={(e) => setThWarn(Number(e.target.value))} className="input-field text-xs py-1.5" />
                </div>
                <div>
                  <label className="text-[10px] text-ink-muted">Fail %</label>
                  <input type="number" step="0.5" min="1" value={thFail} onChange={(e) => setThFail(Number(e.target.value))} className="input-field text-xs py-1.5" />
                </div>
                <div>
                  <label className="text-[10px] text-ink-muted">Min Runs</label>
                  <input type="number" min="1" max="10" value={thMinRuns} onChange={(e) => setThMinRuns(Number(e.target.value))} className="input-field text-xs py-1.5" />
                </div>
              </div>
              {thError && <p className="text-xs text-rose-500 font-medium">{thError}</p>}
              <div className="flex gap-2">
                <input
                  value={thNotes}
                  onChange={(e) => setThNotes(e.target.value)}
                  placeholder="Engineering rationale / note"
                  className="input-field text-xs py-1.5 flex-1"
                />
                <button type="submit" className="btn-primary text-xs py-1.5 px-3 shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                  Add Rule
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
