import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  detail?: string;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[320px] max-w-[calc(100vw-2rem)] pointer-events-none no-print">
      {toasts.map((t) => {
        const style =
          t.type === 'success'
            ? 'border-emerald-500/40 bg-surface-elevated text-emerald-600 dark:text-emerald-400'
            : t.type === 'warning'
              ? 'border-amber-500/40 bg-surface-elevated text-amber-600 dark:text-amber-400'
              : t.type === 'error'
                ? 'border-rose-500/40 bg-surface-elevated text-rose-600 dark:text-rose-400'
                : 'border-sky-500/40 bg-surface-elevated text-sky-600 dark:text-sky-400';
        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'warning'
              ? AlertTriangle
              : t.type === 'error'
                ? XCircle
                : Info;
        return (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl border shadow-lg px-3.5 py-2.5 flex items-start gap-2.5 backdrop-blur ${style}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-ink">{t.title}</p>
              {t.detail && <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">{t.detail}</p>}
            </div>
            <button
              onClick={() => onDismiss(t.id)}
              className="text-ink-muted hover:text-ink shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
