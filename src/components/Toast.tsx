import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'warning' | 'error' | 'info';
  text: string;
  link?: { label: string; href: string };
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 no-print">
      {toasts.map((t) => {
        const colors =
          t.tone === 'success'
            ? 'border-emerald-200 bg-white text-slate-900'
            : t.tone === 'warning'
              ? 'border-amber-200 bg-white text-slate-900'
              : t.tone === 'error'
                ? 'border-rose-200 bg-white text-slate-900'
                : 'border-slate-200 bg-white text-slate-900';

        const iconColor =
          t.tone === 'success'
            ? 'text-emerald-600'
            : t.tone === 'warning'
              ? 'text-amber-600'
              : t.tone === 'error'
                ? 'text-rose-600'
                : 'text-slate-600';

        const Icon =
          t.tone === 'success' ? CheckCircle2 : t.tone === 'info' ? Info : AlertCircle;

        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 shadow-lg ${colors}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1 text-sm leading-snug">
              <p>{t.text}</p>
              {t.link && (
                <a
                  href={t.link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-block text-xs font-medium text-emerald-700 underline hover:text-emerald-800"
                >
                  {t.link.label}
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
