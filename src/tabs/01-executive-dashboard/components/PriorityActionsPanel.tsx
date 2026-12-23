import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ListChecks,
} from 'lucide-react';
import {
  DashboardDrillDownTarget,
  ExecutiveCommandData,
} from '../hooks/useExecutiveCommandData';
import { toPersianDigits } from '../../../utils/persianUtils';

interface PriorityActionsPanelProps {
  data: ExecutiveCommandData;
  onNavigate?: (target: DashboardDrillDownTarget) => void;
}

export const PriorityActionsPanel: React.FC<PriorityActionsPanelProps> = ({
  data,
  onNavigate,
}) => {
  const actions = data.priorityActions;

  return (
    <section className="enms-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--color-border-subtle)]">
        <div className="flex items-center gap-2">
          <ListChecks className="w-4 h-4 text-[var(--color-primary)]" />
          <h3 className="text-xs font-bold text-[var(--color-text-primary)]">
            فهرست کوتاه اقدامات اولویت‌دار
          </h3>
          <span className="text-[10px] text-[var(--color-text-muted)]">
            (استخراج‌شده از داده‌های فعال JSON بدون مورد ثابت)
          </span>
        </div>
        {actions.length > 0 && (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold font-mono bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)]">
            {toPersianDigits(actions.length)} مورد
          </span>
        )}
      </div>

      {actions.length === 0 ? (
        <div className="p-4 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <div>
            <div className="font-bold">اقدام بحرانی یا هشدار فعالی شناسایی نشد</div>
            <div className="text-[11px] opacity-85 mt-0.5">
              داده‌های فعلی دوره انتخاب‌شده در وضعیت پایدار هستند یا نیازمند تکمیل فایل‌های JSON می‌باشند.
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {actions.map((action) => {
            const isCritical = action.severity === 'critical';
            const isWarning = action.severity === 'warning';
            return (
              <div
                key={action.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                  isCritical
                    ? 'bg-rose-500/5 border-rose-500/30 hover:border-rose-500/55'
                    : isWarning
                    ? 'bg-amber-500/5 border-amber-500/30 hover:border-amber-500/55'
                    : 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)]'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {isCritical ? (
                    <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                          isCritical
                            ? 'bg-rose-500/12 text-rose-500 border-rose-500/30'
                            : 'bg-amber-500/12 text-amber-500 border-amber-500/30'
                        }`}
                      >
                        {isCritical ? 'بحرانی' : 'هشدار'}
                      </span>
                      <span className="text-[10px] text-[var(--color-text-muted)] font-medium">
                        {action.moduleLabel}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[var(--color-text-primary)] mt-1 leading-snug">
                      {action.title}
                    </p>
                    <p className="text-[10px] font-mono text-[var(--color-text-muted)] mt-0.5 truncate">
                      {toPersianDigits(action.evidence)}
                    </p>
                  </div>
                </div>

                {action.target.mainTab === '01-executive-dashboard' ? (
                  <button
                    type="button"
                    onClick={data.refreshAll}
                    className="enms-button enms-button-secondary text-[11px] py-1 px-2.5 shrink-0 cursor-pointer"
                  >
                    تلاش مجدد
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate?.(action.target)}
                    className="enms-button enms-button-secondary text-[11px] py-1 px-2.5 shrink-0 inline-flex items-center gap-1 cursor-pointer hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
                  >
                    <span>بررسی</span>
                    <ArrowLeft className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
