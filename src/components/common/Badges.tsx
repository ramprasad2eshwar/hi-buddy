import type { ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  HelpCircle,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import type { ComparisonStatus, MetricDirection } from '../../types.ts';

export function StatusBadge({ status }: { status: ComparisonStatus }) {
  const styles: Record<ComparisonStatus, { bg: string; text: string; icon: ReactNode; label: string }> = {
    improved: {
      bg: 'bg-emerald-500/15 border-emerald-500/30',
      text: 'text-emerald-600 dark:text-emerald-400',
      icon: <TrendingUp className="w-3.5 h-3.5" />,
      label: 'Improved',
    },
    pass: {
      bg: 'bg-sky-500/15 border-sky-500/30',
      text: 'text-sky-600 dark:text-sky-400',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      label: 'Pass',
    },
    warning: {
      bg: 'bg-amber-500/15 border-amber-500/30',
      text: 'text-amber-700 dark:text-amber-400',
      icon: <AlertTriangle className="w-3.5 h-3.5" />,
      label: 'Warning',
    },
    fail: {
      bg: 'bg-rose-500/15 border-rose-500/30',
      text: 'text-rose-600 dark:text-rose-400',
      icon: <XCircle className="w-3.5 h-3.5" />,
      label: 'Fail',
    },
    missing: {
      bg: 'bg-slate-500/15 border-slate-500/30',
      text: 'text-slate-600 dark:text-slate-400',
      icon: <HelpCircle className="w-3.5 h-3.5" />,
      label: 'Missing',
    },
  };
  const s = styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold tracking-wide ${s.bg} ${s.text}`}
    >
      {s.icon}
      {s.label}
    </span>
  );
}

export function DeltaPill({
  rawDelta,
  direction,
}: {
  rawDelta: number | null;
  direction: MetricDirection;
}) {
  if (rawDelta === null) {
    return <span className="text-ink-muted text-xs tabular-nums">—</span>;
  }
  const health = direction === 'lower_is_better' ? -rawDelta : rawDelta;
  const cls =
    health >= 3
      ? 'text-emerald-600 dark:text-emerald-400'
      : health <= -7
        ? 'text-rose-600 dark:text-rose-400'
        : health <= -3
          ? 'text-amber-700 dark:text-amber-400'
          : 'text-ink-secondary';
  const sign = rawDelta > 0 ? '+' : '';
  return (
    <span className={`inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums ${cls}`}>
      {rawDelta > 0 ? (
        <ArrowUpRight className="w-3.5 h-3.5" />
      ) : rawDelta < 0 ? (
        <ArrowDownRight className="w-3.5 h-3.5" />
      ) : null}
      {sign}
      {rawDelta.toFixed(2)}%
    </span>
  );
}

export function DirectionBadge({ direction }: { direction: MetricDirection }) {
  return (
    <span
      title={
        direction === 'higher_is_better'
          ? 'Higher values indicate better performance'
          : 'Lower values indicate better performance (e.g. latency, power, temp)'
      }
      className="inline-flex items-center px-1.5 py-0.5 rounded bg-surface-muted border border-borderc text-[10px] font-medium text-ink-muted whitespace-nowrap"
    >
      {direction === 'higher_is_better' ? '↑ Higher Better' : '↓ Lower Better'}
    </span>
  );
}

export function MetricCard({
  label,
  value,
  sub,
  icon,
  accent = 'default',
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: ReactNode;
  accent?: 'default' | 'emerald' | 'amber' | 'rose' | 'sky';
}) {
  const accentRing: Record<string, string> = {
    default: 'bg-surface-muted text-ink-secondary',
    sky: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    emerald: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    amber: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    rose: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  };
  return (
    <div className="panel p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink-muted uppercase tracking-wider truncate">{label}</p>
        <p className="mt-1.5 text-2xl font-bold text-ink tabular-nums leading-none">{value}</p>
        {sub && <p className="mt-1.5 text-xs text-ink-muted truncate">{sub}</p>}
      </div>
      <div className={`p-2.5 rounded-lg shrink-0 ${accentRing[accent]}`}>{icon}</div>
    </div>
  );
}

export function formatMetricValue(value: number | null | undefined, unit = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  let formatted: string;
  if (Math.abs(value) >= 100000) {
    formatted = Math.round(value).toLocaleString();
  } else if (Math.abs(value) >= 100) {
    formatted = value.toLocaleString(undefined, { maximumFractionDigits: 1 });
  } else if (Math.abs(value) >= 1) {
    formatted = value.toFixed(2);
  } else {
    formatted = value.toFixed(3);
  }
  return unit ? `${formatted} ${unit}` : formatted;
}
