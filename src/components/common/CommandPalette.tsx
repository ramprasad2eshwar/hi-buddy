import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Download,
  FileBarChart2,
  FolderKanban,
  GitCompareArrows,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UploadCloud,
} from 'lucide-react';
import type { ActiveTab, ComparisonRow, Project } from '../../types.ts';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  activeProjectId: string;
  comparisonRows: ComparisonRow[];
  isDark: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onSelectProject: (id: string) => void;
  onSelectMetric: (row: ComparisonRow) => void;
  onToggleTheme: () => void;
  onExportExcel: () => void;
  onExportPdf: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: typeof Search;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  projects,
  activeProjectId,
  comparisonRows,
  isDark,
  onNavigate,
  onSelectProject,
  onSelectMetric,
  onToggleTheme,
  onExportExcel,
  onExportPdf,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      { id: 'nav-dashboard', group: 'Navigate', title: 'Dashboard', subtitle: 'KPIs, trend & heatmap', icon: BarChart3, action: () => onNavigate('dashboard') },
      { id: 'nav-comparison', group: 'Navigate', title: '3-Way Compare', subtitle: 'Baseline vs Previous vs Current', icon: GitCompareArrows, action: () => onNavigate('comparison') },
      { id: 'nav-analysis', group: 'Navigate', title: 'Analysis & Evidence', subtitle: 'Regressions, thresholds & summary', icon: Activity, action: () => onNavigate('analysis') },
      { id: 'nav-import', group: 'Navigate', title: 'Data Import', subtitle: 'Upload CSV/Excel benchmark reports', icon: UploadCloud, action: () => onNavigate('import') },
      { id: 'nav-projects', group: 'Navigate', title: 'Projects & FW', subtitle: 'Variants, hosts & firmware history', icon: FolderKanban, action: () => onNavigate('projects') },
      { id: 'nav-reports', group: 'Navigate', title: 'Reports & Retests', subtitle: 'Exports & retest ticket queue', icon: FileBarChart2, action: () => onNavigate('reports') },
      { id: 'nav-admin', group: 'Navigate', title: 'Users & Audit', subtitle: 'RBAC preview & security audit log', icon: ShieldCheck, action: () => onNavigate('admin') },
      { id: 'act-excel', group: 'Actions', title: 'Export Excel Workbook (.xlsx)', subtitle: 'Download multi-sheet report', icon: Download, action: onExportExcel },
      { id: 'act-pdf', group: 'Actions', title: 'Open Printable PDF Report', subtitle: 'Executive validation sign-off view', icon: Download, action: onExportPdf },
      { id: 'act-theme', group: 'Actions', title: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode', subtitle: 'Toggle UI theme', icon: isDark ? Sun : Moon, action: onToggleTheme },
      ...projects.map((p) => ({
        id: `proj-${p.id}`,
        group: 'Projects',
        title: `${p.code} — ${p.name}`,
        subtitle: p.id === activeProjectId ? 'Active project' : p.status,
        icon: FolderKanban,
        action: () => onSelectProject(p.id),
      })),
      ...comparisonRows.map((r) => ({
        id: `metric-${r.key}`,
        group: 'Metrics (Inspect Runs)',
        title: `${r.benchmark_tool} · ${r.parameter_name}`,
        subtitle: `${r.workload_name} · ${r.primary_status.toUpperCase()}`,
        icon: Activity,
        action: () => onSelectMetric(r),
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return base.slice(0, 18);
    return base
      .filter((it) => `${it.group} ${it.title} ${it.subtitle ?? ''}`.toLowerCase().includes(q))
      .slice(0, 20);
  }, [query, projects, activeProjectId, comparisonRows, isDark, onNavigate, onSelectProject, onSelectMetric, onToggleTheme, onExportExcel, onExportPdf]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const runItem = (it: PaletteItem) => {
    it.action();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4 bg-slate-950/60 backdrop-blur-sm no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-borderc bg-surface-elevated shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-borderc">
          <Search className="w-4 h-4 text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[selectedIndex]) {
                e.preventDefault();
                runItem(items[selectedIndex]);
              }
            }}
            placeholder="Jump to view, project, metric, or action..."
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-muted border border-borderc text-ink-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-muted">No matching commands or metrics.</p>
          ) : (
            items.map((it, idx) => {
              const Icon = it.icon;
              const prevGroup = idx > 0 ? items[idx - 1].group : null;
              const showGroup = it.group !== prevGroup;
              const selected = idx === selectedIndex;
              return (
                <div key={it.id}>
                  {showGroup && (
                    <div className="px-2.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      {it.group}
                    </div>
                  )}
                  <button
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => runItem(it)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition ${
                      selected ? 'bg-brand/15 text-ink' : 'text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${selected ? 'text-brand' : 'text-ink-muted'}`} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium truncate">{it.title}</div>
                      {it.subtitle && <div className="text-[10.5px] text-ink-muted truncate">{it.subtitle}</div>}
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
