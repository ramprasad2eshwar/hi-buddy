import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  FileBarChart2,
  FolderKanban,
  GitCompareArrows,
  Lock,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  AnalysisReport,
  AppDatabase,
  BenchmarkResult,
  BenchmarkTool,
  ComparisonStatus,
  FirmwareVersion,
  HostSystem,
  ImportBatch,
  Project,
  RetestTicket,
  Role,
  SSDVariant,
  ThresholdRule,
  UserAccount,
} from './types.ts';
import { compareThreeFirmwares } from './lib/calculations.ts';
import { analyzeRegressions } from './lib/analysis.ts';
import { exportComparisonWorkbook, exportPrintablePdfReport } from './lib/exporters.ts';
import {
  hasPermission,
  loadDatabase,
  probeFastApiBackend,
  resetDatabase,
  saveDatabase,
  uid,
} from './lib/store.ts';
import { MetricDetailModal } from './components/common/MetricDetailModal.tsx';
import { CommandPalette } from './components/common/CommandPalette.tsx';
import { ToastStack, type ToastItem } from './components/common/ToastStack.tsx';
import { DashboardView } from './views/DashboardView.tsx';
import { ComparisonView } from './views/ComparisonView.tsx';
import { AnalysisView } from './views/AnalysisView.tsx';
import { ImportView } from './views/ImportView.tsx';
import { ProjectsView } from './views/ProjectsView.tsx';
import { ReportsView } from './views/ReportsView.tsx';
import { AdminView } from './views/AdminView.tsx';

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof BarChart3 }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'comparison', label: '3-Way Compare', icon: GitCompareArrows },
  { id: 'analysis', label: 'Analysis', icon: Activity },
  { id: 'import', label: 'Data Import', icon: UploadCloud },
  { id: 'projects', label: 'Projects & FW', icon: FolderKanban },
  { id: 'reports', label: 'Reports & Retests', icon: FileBarChart2 },
  { id: 'admin', label: 'Users & Audit', icon: ShieldCheck },
];

export function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [activeProjectId, setActiveProjectId] = useState<string>(() => db.projects[0]?.id ?? '');
  const [activeUserId, setActiveUserId] = useState<string>(() => db.users[0]?.id ?? '');
  const [isDark, setIsDark] = useState<boolean>(true);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [requireMatchingConfig, setRequireMatchingConfig] = useState<boolean>(false);
  const [backendStatus, setBackendStatus] = useState<{ connected: boolean; version?: string }>({
    connected: false,
  });

  // Enhanced UX state
  const [selectedMetricKey, setSelectedMetricKey] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [comparisonPreset, setComparisonPreset] = useState<{
    status?: 'all' | ComparisonStatus;
    onlyMismatched?: boolean;
    nonce: number;
  } | null>(null);

  // Firmware triplet selectors per project
  const [baselineFwId, setBaselineFwId] = useState<string>('');
  const [previousFwId, setPreviousFwId] = useState<string>('');
  const [currentFwId, setCurrentFwId] = useState<string>('');

  const pushToast = useCallback((type: ToastItem['type'], title: string, detail?: string) => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  // Persist DB changes
  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  // Apply theme class
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [isDark]);

  // Cmd/Ctrl+K Command Palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Optional internal FastAPI health probe
  useEffect(() => {
    void probeFastApiBackend().then((res) => setBackendStatus({ connected: res.connected, version: res.version }));
  }, []);

  const activeUser = db.users.find((u) => u.id === activeUserId) ?? db.users[0];
  const activeProject = db.projects.find((p) => p.id === activeProjectId) ?? db.projects[0];

  const projectFirmwares = useMemo(
    () =>
      db.firmwares
        .filter((f) => f.project_id === activeProject?.id)
        .sort((a, b) => a.release_date.localeCompare(b.release_date)),
    [db.firmwares, activeProject?.id],
  );

  // Sync default baseline/previous/current when project changes
  useEffect(() => {
    if (!projectFirmwares.length) return;
    const base =
      projectFirmwares.find((f) => f.role === 'baseline') ?? projectFirmwares[0];
    const curr =
      projectFirmwares.find((f) => f.role === 'current') ??
      projectFirmwares[projectFirmwares.length - 1];
    const prev =
      projectFirmwares.find((f) => f.role === 'previous') ??
      (projectFirmwares.length >= 2 ? projectFirmwares[projectFirmwares.length - 2] : base);

    setBaselineFwId((old) => (projectFirmwares.some((f) => f.id === old) ? old : base.id));
    setPreviousFwId((old) => (projectFirmwares.some((f) => f.id === old) ? old : prev.id));
    setCurrentFwId((old) => (projectFirmwares.some((f) => f.id === old) ? old : curr.id));
  }, [projectFirmwares]);

  const effectiveBaseId = projectFirmwares.some((f) => f.id === baselineFwId)
    ? baselineFwId
    : projectFirmwares[0]?.id ?? '';
  const effectivePrevId = projectFirmwares.some((f) => f.id === previousFwId)
    ? previousFwId
    : projectFirmwares[Math.max(0, projectFirmwares.length - 2)]?.id ?? '';
  const effectiveCurrId = projectFirmwares.some((f) => f.id === currentFwId)
    ? currentFwId
    : projectFirmwares[projectFirmwares.length - 1]?.id ?? '';

  const baselineFw = projectFirmwares.find((f) => f.id === effectiveBaseId);
  const previousFw = projectFirmwares.find((f) => f.id === effectivePrevId);
  const currentFw = projectFirmwares.find((f) => f.id === effectiveCurrId);

  const projectResults = useMemo(
    () => db.results.filter((r) => r.project_id === activeProject?.id),
    [db.results, activeProject?.id],
  );

  const projectVariants = useMemo(
    () => db.variants.filter((v) => v.project_id === activeProject?.id),
    [db.variants, activeProject?.id],
  );

  const comparison = useMemo(
    () =>
      compareThreeFirmwares(
        db.results,
        effectiveBaseId,
        effectivePrevId,
        effectiveCurrId,
        db.thresholds,
        {
          projectId: activeProject?.id,
          requireMatchingConfig,
          variants: db.variants,
          hosts: db.hosts,
        },
      ),
    [db.results, db.thresholds, db.variants, db.hosts, activeProject?.id, effectiveBaseId, effectivePrevId, effectiveCurrId, requireMatchingConfig],
  );

  const analysis = useMemo(
    () =>
      analyzeRegressions(
        comparison,
        activeProject?.name ?? 'Project',
        baselineFw?.version ?? 'Baseline',
        previousFw?.version ?? 'Previous',
        currentFw?.version ?? 'Current',
      ),
    [comparison, activeProject?.name, baselineFw?.version, previousFw?.version, currentFw?.version],
  );

  const latestSummaryMarkdown = useMemo(() => {
    const saved = db.summaries
      .filter((s) => s.project_id === activeProject?.id)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
    return saved?.body_markdown || analysis.summary_markdown;
  }, [db.summaries, activeProject?.id, analysis.summary_markdown]);

  const selectedMetricRow = useMemo(
    () => (selectedMetricKey ? comparison.rows.find((r) => r.key === selectedMetricKey) ?? null : null),
    [comparison.rows, selectedMetricKey],
  );

  const appendAudit = (
    draft: AppDatabase,
    action: string,
    resourceType: string,
    resourceId: string,
    details: Record<string, unknown> = {},
    projectId: string | null = activeProject?.id ?? null,
  ): AppDatabase => ({
    ...draft,
    auditLogs: [
      {
        id: uid('aud'),
        user_email: activeUser?.email ?? 'system',
        action,
        resource_type: resourceType,
        resource_id: resourceId,
        project_id: projectId,
        details,
        created_at: new Date().toISOString(),
      },
      ...draft.auditLogs,
    ],
  });

  // Mutations
  const handleCompleteImport = (batch: ImportBatch, rows: BenchmarkResult[]) => {
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          importBatches: [{ ...batch, imported_by: activeUser.email }, ...prev.importBatches],
          results: [...prev.results, ...rows],
        },
        'import.completed',
        'import_batch',
        batch.id,
        { file: batch.filename, tool: batch.tool_name, inserted: rows.length, duplicates: batch.duplicate_count },
      ),
    );
    pushToast(
      rows.length > 0 ? 'success' : 'warning',
      `Imported ${rows.length} row(s) from ${batch.filename}`,
      `${batch.duplicate_count} duplicate(s) blocked · ${batch.error_count} error(s)`,
    );
  };

  const handleSaveMappingTemplate = (name: string, tool: BenchmarkTool, map: Record<string, string | null>) => {
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          mappingTemplates: [
            { id: uid('tpl'), name, tool_name: tool, column_map: map, created_by: activeUser.email, created_at: new Date().toISOString() },
            ...prev.mappingTemplates,
          ],
        },
        'mapping_template.saved',
        'mapping_template',
        name,
        { tool },
      ),
    );
    pushToast('success', 'Mapping template saved', `${name} (${tool})`);
  };

  const handleCreateProject = (p: Omit<Project, 'id' | 'created_at' | 'updated_at'>) => {
    const id = uid('proj');
    const now = new Date().toISOString();
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          projects: [{ ...p, id, created_at: now, updated_at: now }, ...prev.projects],
        },
        'project.created',
        'project',
        id,
        { code: p.code },
        id,
      ),
    );
    setActiveProjectId(id);
    pushToast('success', `Project ${p.code} created`, p.name);
  };

  const handleToggleArchive = (id: string) => {
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === id ? { ...p, status: p.status === 'active' ? 'archived' : 'active', updated_at: new Date().toISOString() } : p,
          ),
        },
        'project.archive_toggled',
        'project',
        id,
        {},
        id,
      ),
    );
    pushToast('info', 'Project archive state updated');
  };

  const handleAddVariant = (v: Omit<SSDVariant, 'id'>) => {
    const id = uid('var');
    setDb((prev) => appendAudit({ ...prev, variants: [...prev.variants, { ...v, id }] }, 'variant.created', 'ssd_variant', id, { model: v.model_name }));
    pushToast('success', 'SSD variant added', `${v.model_name} (${v.capacity_gb}GB)`);
  };

  const handleAddHost = (h: Omit<HostSystem, 'id'>) => {
    const id = uid('host');
    setDb((prev) => appendAudit({ ...prev, hosts: [...prev.hosts, { ...h, id }] }, 'host.created', 'host_system', id, { name: h.name }, null));
    pushToast('success', 'Host platform registered', h.name);
  };

  const handleAddFirmware = (fw: Omit<FirmwareVersion, 'id'>) => {
    const id = uid('fw');
    setDb((prev) => appendAudit({ ...prev, firmwares: [...prev.firmwares, { ...fw, id }] }, 'firmware.created', 'firmware', id, { version: fw.version, role: fw.role }));
    pushToast('success', 'Firmware build added', `${fw.version} (${fw.role})`);
  };

  const handleApproveFirmware = (id: string) => {
    const target = db.firmwares.find((f) => f.id === id);
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          firmwares: prev.firmwares.map((f) =>
            f.id === id ? { ...f, is_approved: true, role: 'baseline', approved_by: activeUser.full_name } : f,
          ),
        },
        'firmware.approved',
        'firmware',
        id,
        {},
      ),
    );
    pushToast('success', 'Baseline firmware approved', target?.version);
  };

  const handleAddThreshold = (rule: Omit<ThresholdRule, 'id'>) => {
    const id = uid('th');
    setDb((prev) => appendAudit({ ...prev, thresholds: [...prev.thresholds, { ...rule, id }] }, 'threshold.created', 'threshold_rule', id, { tool: rule.benchmark_tool, param: rule.parameter_name }));
    pushToast('success', 'Threshold override added', `${rule.benchmark_tool} / ${rule.parameter_name}`);
  };

  const handleDeleteThreshold = (id: string) => {
    setDb((prev) => appendAudit({ ...prev, thresholds: prev.thresholds.filter((t) => t.id !== id) }, 'threshold.deleted', 'threshold_rule', id));
    pushToast('info', 'Threshold override removed');
  };

  const handleSaveSummary = (markdown: string, status: 'draft' | 'reviewed' | 'approved') => {
    const id = uid('sum');
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          summaries: [
            {
              id,
              project_id: activeProject.id,
              baseline_fw_id: effectiveBaseId,
              previous_fw_id: effectivePrevId,
              current_fw_id: effectiveCurrId,
              title: `${activeProject.code} Summary`,
              body_markdown: markdown,
              status,
              authored_by: activeUser.full_name,
              updated_at: new Date().toISOString(),
            },
            ...prev.summaries,
          ],
        },
        'analysis.summary_saved',
        'analysis_summary',
        id,
        { status },
      ),
    );
    pushToast('success', 'Team-lead summary saved', `Marked as ${status.toUpperCase()}`);
  };

  const createRetest = (
    tool: BenchmarkTool,
    workload: string,
    param: string,
    reason: string,
    priority: RetestTicket['priority'],
    navigate = true,
  ) => {
    const id = uid('rt');
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          retests: [
            {
              id,
              project_id: activeProject.id,
              firmware_id: effectiveCurrId,
              benchmark_tool: tool,
              workload_name: workload,
              parameter_name: param,
              reason,
              priority,
              status: 'open',
              assignee: activeUser.full_name,
              evidence_notes: '',
              created_at: new Date().toISOString(),
            },
            ...prev.retests,
          ],
        },
        'retest.created',
        'retest_ticket',
        id,
        { tool, workload, param, priority },
      ),
    );
    pushToast('success', 'Retest ticket queued', `${tool} · ${param} (${priority})`);
    if (navigate) setActiveTab('reports');
  };

  const handleBatchCreateFailRetests = (findings: AnalysisReport['findings']) => {
    if (!findings.length) return;
    const now = new Date().toISOString();
    const newTickets: RetestTicket[] = findings.map((f) => ({
      id: uid('rt'),
      project_id: activeProject.id,
      firmware_id: effectiveCurrId,
      benchmark_tool: f.benchmark_tool,
      workload_name: f.workload_name,
      parameter_name: f.parameter_name,
      reason: f.recommended_retests[0] ?? 'Critical regression investigation retest',
      priority: 'critical',
      status: 'open',
      assignee: activeUser.full_name,
      evidence_notes: f.evidence.join(' '),
      created_at: now,
    }));
    setDb((prev) =>
      appendAudit(
        { ...prev, retests: [...newTickets, ...prev.retests] },
        'retest.batch_created',
        'retest_ticket',
        activeProject.id,
        { count: newTickets.length },
      ),
    );
    pushToast('success', `Queued ${newTickets.length} critical retest ticket(s)`, 'View them in Reports & Retests.');
  };

  const handleUpdateRetestStatus = (id: string, status: RetestTicket['status']) => {
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          retests: prev.retests.map((t) => (t.id === id ? { ...t, status } : t)),
        },
        'retest.updated',
        'retest_ticket',
        id,
        { status },
      ),
    );
    pushToast('info', 'Retest status updated', status.replace('_', ' '));
  };

  const handleDeleteRetest = (id: string) => {
    setDb((prev) =>
      appendAudit(
        { ...prev, retests: prev.retests.filter((t) => t.id !== id) },
        'retest.deleted',
        'retest_ticket',
        id,
      ),
    );
    pushToast('info', 'Retest ticket deleted');
  };

  const handleAddUser = (u: Omit<UserAccount, 'id'>) => {
    const id = uid('u');
    setDb((prev) => appendAudit({ ...prev, users: [...prev.users, { ...u, id }] }, 'user.created', 'user', id, { email: u.email, role: u.role }, null));
    pushToast('success', 'User provisioned', `${u.full_name} (${u.role})`);
  };

  const handleUpdateUserRole = (userId: string, role: Role) => {
    setDb((prev) =>
      appendAudit(
        {
          ...prev,
          users: prev.users.map((u) => (u.id === userId ? { ...u, role } : u)),
        },
        'user.role_updated',
        'user',
        userId,
        { role },
        null,
      ),
    );
    pushToast('info', 'User role updated', role.toUpperCase());
  };

  const handleImportWorkspaceJson = (snapshot: AppDatabase) => {
    setDb(snapshot);
    setActiveProjectId(snapshot.projects[0]?.id ?? '');
    setActiveUserId(snapshot.users[0]?.id ?? '');
    pushToast('success', 'Workspace backup restored', `${snapshot.projects.length} project(s), ${snapshot.results.length} results`);
  };

  const handleResetDemo = () => {
    const fresh = resetDatabase();
    setDb(fresh);
    setActiveProjectId(fresh.projects[0]?.id ?? '');
    setActiveUserId(fresh.users[0]?.id ?? '');
    setBaselineFwId('');
    setPreviousFwId('');
    setCurrentFwId('');
    pushToast('info', 'Demo dataset restored');
  };

  const triggerQuickExport = (fmt: 'excel' | 'pdf') => {
    if (!activeProject) return;
    const projectRetests = db.retests.filter((t) => t.project_id === activeProject.id);
    const payload = {
      project: activeProject,
      baselineFw: baselineFw?.version ?? 'Baseline',
      previousFw: previousFw?.version ?? 'Previous',
      currentFw: currentFw?.version ?? 'Current',
      comparison,
      analysis,
      retests: projectRetests,
      summaryMarkdown: latestSummaryMarkdown,
    };
    if (fmt === 'excel') exportComparisonWorkbook(payload);
    else exportPrintablePdfReport(payload);
    setDb((prev) =>
      appendAudit(prev, `report.${fmt}_exported`, 'project', activeProject.id, {
        baseline: baselineFw?.version,
        previous: previousFw?.version,
        current: currentFw?.version,
      }),
    );
    pushToast('success', fmt === 'excel' ? 'Excel workbook downloaded' : 'Printable PDF opened');
  };

  const navigateComparisonWithPreset = (preset?: { status?: 'all' | ComparisonStatus; onlyMismatched?: boolean }) => {
    if (preset) {
      setComparisonPreset({ ...preset, nonce: Date.now() });
    }
    setActiveTab('comparison');
  };

  const role = activeUser.role;
  const openRetestCount = db.retests.filter(
    (t) => t.project_id === activeProject?.id && (t.status === 'open' || t.status === 'in_progress'),
  ).length;

  return (
    <div className="min-h-screen flex bg-surface text-ink">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-borderc bg-surface-elevated">
        <div className="px-5 py-4 border-b border-borderc flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-brand/15 border border-brand/30 flex items-center justify-center text-brand">
            <Cpu className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold leading-tight truncate">SSD Perf Intel</h1>
            <p className="text-[10px] text-ink-muted uppercase tracking-wider">Validation Suite</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition ${
                  active
                    ? 'bg-brand text-white dark:text-slate-950 font-semibold shadow-sm'
                    : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'analysis' && comparison.summary.fail_count > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${active ? 'bg-white/25 text-white dark:text-slate-950' : 'bg-rose-500/15 text-rose-500'}`}>
                    {comparison.summary.fail_count}
                  </span>
                )}
                {item.id === 'reports' && openRetestCount > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${active ? 'bg-white/25 text-white dark:text-slate-950' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
                    {openRetestCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-borderc space-y-2.5 text-[11px]">
          <div className="p-2.5 rounded-lg bg-surface-muted border border-borderc">
            <div className="flex items-center gap-1.5 font-semibold text-ink">
              <Lock className="w-3.5 h-3.5 text-emerald-500" />
              <span>Private Air-Gap Mode</span>
            </div>
            <p className="text-ink-muted mt-1 leading-snug">
              {backendStatus.connected
                ? `Connected: FastAPI v${backendStatus.version ?? '1.0'} + PostgreSQL`
                : 'Local browser persistence active (zero external API calls).'}
            </p>
          </div>
          <div className="flex items-center justify-between px-1">
            <div className="min-w-0">
              <p className="font-semibold text-ink truncate">{activeUser.full_name}</p>
              <p className="text-[10px] text-ink-muted uppercase">{activeUser.role}</p>
            </div>
            <button
              onClick={() => setIsDark((d) => !d)}
              className="p-1.5 rounded-lg hover:bg-surface-muted text-ink-secondary"
              title="Toggle theme"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-64 bg-surface-elevated border-r border-borderc flex flex-col p-3">
            <div className="flex items-center justify-between px-2 pb-3 mb-2 border-b border-borderc">
              <span className="text-sm font-bold">SSD Perf Intel</span>
              <button onClick={() => setMobileNavOpen(false)} className="p-1 text-ink-muted">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      activeTab === item.id
                        ? 'bg-brand text-white dark:text-slate-950'
                        : 'text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-surface-elevated/90 backdrop-blur border-b border-borderc px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-surface-muted text-ink-secondary"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-ink truncate">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </h2>
              <p className="text-[11px] text-ink-muted truncate hidden sm:block">
                SSD Performance Intelligence Dashboard · {activeProject?.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-muted border border-borderc text-xs text-ink-muted hover:text-ink hover:border-borderc-strong transition"
              title="Open command palette (Ctrl+K / ⌘K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Quick jump…</span>
              <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-surface-elevated border border-borderc">
                ⌘K
              </kbd>
            </button>
            <select
              value={activeProject?.id ?? ''}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="input-field py-1.5 text-xs font-medium max-w-[220px]"
              aria-label="Select Project"
            >
              {db.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name} {p.status === 'archived' ? '(Archived)' : ''}
                </option>
              ))}
            </select>
            <button
              onClick={() => setPaletteOpen(true)}
              className="btn-secondary p-2 sm:hidden"
              title="Search & commands"
              aria-label="Open command palette"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsDark((d) => !d)}
              className="btn-secondary p-2 lg:hidden"
              title="Toggle theme"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {activeTab === 'dashboard' && activeProject && (
            <DashboardView
              project={activeProject}
              variants={projectVariants}
              firmwares={projectFirmwares}
              projectResults={projectResults}
              comparison={comparison}
              analysis={analysis}
              retests={db.retests.filter((t) => t.project_id === activeProject.id)}
              baselineFw={baselineFw}
              previousFw={previousFw}
              currentFw={currentFw}
              isDark={isDark}
              onNavigateComparison={navigateComparisonWithPreset}
              onNavigateAnalysis={() => setActiveTab('analysis')}
              onSelectMetric={(row) => setSelectedMetricKey(row.key)}
            />
          )}

          {activeTab === 'comparison' && (
            <ComparisonView
              firmwares={projectFirmwares}
              baselineFwId={effectiveBaseId}
              previousFwId={effectivePrevId}
              currentFwId={effectiveCurrId}
              onChangeBaseline={setBaselineFwId}
              onChangePrevious={setPreviousFwId}
              onChangeCurrent={setCurrentFwId}
              requireMatchingConfig={requireMatchingConfig}
              onToggleMatchingConfig={setRequireMatchingConfig}
              comparison={comparison}
              canCreateRetest={hasPermission(role, 'retest:write')}
              onCreateRetestFromRow={(row) =>
                createRetest(
                  row.benchmark_tool,
                  row.workload_name,
                  row.parameter_name,
                  row.config_mismatches.length
                    ? row.config_mismatches.join('; ')
                    : `Regression ${row.delta_vs_baseline_pct ?? 0}% vs baseline.`,
                  row.primary_status === 'fail' ? 'critical' : 'high',
                )
              }
              onSelectMetric={(row) => setSelectedMetricKey(row.key)}
              presetFilter={comparisonPreset}
            />
          )}

          {activeTab === 'analysis' && activeProject && (
            <AnalysisView
              project={activeProject}
              analysis={analysis}
              baselineFw={baselineFw?.version ?? 'Baseline'}
              previousFw={previousFw?.version ?? 'Previous'}
              currentFw={currentFw?.version ?? 'Current'}
              thresholds={db.thresholds}
              savedSummaries={db.summaries.filter((s) => s.project_id === activeProject.id)}
              existingRetests={db.retests.filter((t) => t.project_id === activeProject.id)}
              canEdit={hasPermission(role, 'analysis:write')}
              onAddThreshold={handleAddThreshold}
              onDeleteThreshold={handleDeleteThreshold}
              onSaveSummary={handleSaveSummary}
              onCreateRetestFromFinding={(f) =>
                createRetest(
                  f.benchmark_tool,
                  f.workload_name,
                  f.parameter_name,
                  f.recommended_retests[0] ?? 'Regression investigation retest',
                  f.severity === 'fail' ? 'critical' : 'high',
                )
              }
              onBatchCreateFailRetests={handleBatchCreateFailRetests}
            />
          )}

          {activeTab === 'import' && activeProject && (
            <ImportView
              project={activeProject}
              variants={projectVariants}
              hosts={db.hosts}
              firmwares={projectFirmwares}
              existingResults={db.results}
              importBatches={db.importBatches}
              mappingTemplates={db.mappingTemplates}
              canImport={hasPermission(role, 'import:write')}
              onCompleteImport={handleCompleteImport}
              onSaveMappingTemplate={handleSaveMappingTemplate}
            />
          )}

          {activeTab === 'projects' && (
            <ProjectsView
              projects={db.projects}
              activeProjectId={activeProject?.id ?? ''}
              onSelectProject={setActiveProjectId}
              variants={db.variants}
              hosts={db.hosts}
              firmwares={db.firmwares}
              canWrite={hasPermission(role, 'project:write')}
              canArchive={hasPermission(role, 'project:archive')}
              onCreateProject={handleCreateProject}
              onToggleArchive={handleToggleArchive}
              onAddVariant={handleAddVariant}
              onAddHost={handleAddHost}
              onAddFirmware={handleAddFirmware}
              onApproveFirmware={handleApproveFirmware}
            />
          )}

          {activeTab === 'reports' && activeProject && (
            <ReportsView
              project={activeProject}
              firmwares={projectFirmwares}
              projectResults={projectResults}
              baselineFw={baselineFw?.version ?? 'Baseline'}
              previousFw={previousFw?.version ?? 'Previous'}
              currentFw={currentFw?.version ?? 'Current'}
              comparison={comparison}
              analysis={analysis}
              latestSummaryMarkdown={latestSummaryMarkdown}
              retests={db.retests}
              isDark={isDark}
              canEditRetests={hasPermission(role, 'retest:write')}
              onUpdateRetestStatus={handleUpdateRetestStatus}
              onDeleteRetest={handleDeleteRetest}
              onCreateManualRetest={(tool, workload, param, reason, priority) =>
                createRetest(tool, workload, param, reason, priority, false)
              }
              onLogExportAudit={(fmt) => {
                setDb((prev) =>
                  appendAudit(prev, `report.${fmt}_exported`, 'project', activeProject.id, {
                    baseline: baselineFw?.version,
                    previous: previousFw?.version,
                    current: currentFw?.version,
                  }),
                );
                pushToast('success', fmt === 'excel' ? 'Excel workbook downloaded' : 'Printable PDF opened');
              }}
            />
          )}

          {activeTab === 'admin' && (
            <AdminView
              db={db}
              users={db.users}
              activeUser={activeUser}
              onSwitchUser={setActiveUserId}
              projects={db.projects}
              auditLogs={db.auditLogs}
              canManageUsers={hasPermission(role, 'user:manage')}
              canViewAudit={hasPermission(role, 'audit:read')}
              onAddUser={handleAddUser}
              onUpdateUserRole={handleUpdateUserRole}
              onImportWorkspaceJson={handleImportWorkspaceJson}
              onExportWorkspaceJson={() => pushToast('success', 'Workspace backup downloaded')}
              onResetDemoData={handleResetDemo}
            />
          )}
        </main>
      </div>

      {/* Run-by-run Metric Drill-Down Modal */}
      <MetricDetailModal
        row={selectedMetricRow}
        baselineFw={baselineFw}
        previousFw={previousFw}
        currentFw={currentFw}
        allResults={projectResults}
        variants={projectVariants}
        hosts={db.hosts}
        isDark={isDark}
        canCreateRetest={hasPermission(role, 'retest:write')}
        onClose={() => setSelectedMetricKey(null)}
        onCreateRetest={(row) =>
          createRetest(
            row.benchmark_tool,
            row.workload_name,
            row.parameter_name,
            row.config_mismatches.length
              ? row.config_mismatches.join('; ')
              : `Regression ${row.delta_vs_baseline_pct ?? 0}% vs baseline.`,
            row.primary_status === 'fail' ? 'critical' : 'high',
          )
        }
      />

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        projects={db.projects}
        activeProjectId={activeProject?.id ?? ''}
        comparisonRows={comparison.rows}
        isDark={isDark}
        onNavigate={setActiveTab}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          pushToast('info', 'Switched active project');
        }}
        onSelectMetric={(row) => setSelectedMetricKey(row.key)}
        onToggleTheme={() => setIsDark((d) => !d)}
        onExportExcel={() => triggerQuickExport('excel')}
        onExportPdf={() => triggerQuickExport('pdf')}
      />

      {/* Toast Notifications */}
      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
export default App;
