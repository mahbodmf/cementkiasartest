import React, { useEffect } from 'react';
import {
  X,
  HelpCircle,
  BookOpen,
  Lightbulb,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { MainTabId } from '../../types';
import {
  TROUBLESHOOTING_ITEMS,
  getHelpGuideForTab,
} from '../../config/helpContent';
import { toPersianDigits } from '../../utils/persianUtils';

interface HelpDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentMainTab: MainTabId;
  onOpenFullHelp: () => void;
}

export const HelpDrawer: React.FC<HelpDrawerProps> = ({
  isOpen,
  onClose,
  currentMainTab,
  onOpenFullHelp,
}) => {
  const guide = getHelpGuideForTab(currentMainTab);
  const relatedFaqs = TROUBLESHOOTING_ITEMS.filter(
    (item) => item.relatedTab && guide.tabIds.includes(item.relatedTab)
  ).slice(0, 3);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-start"
      onClick={onClose}
      dir="rtl"
    >
      <aside
        className="w-full max-w-md h-full bg-[var(--color-bg-card)] border-r border-[var(--color-border)] shadow-2xl flex flex-col overflow-hidden animate-fadeIn"
        onClick={(e) => e.stopPropagation()}
        aria-label="راهنمای سریع صفحه فعال"
      >
        {/* هدر کشو */}
        <div className="px-5 py-4 border-b border-[var(--color-border)] bg-[var(--color-bg-surface)] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] flex items-center justify-center text-[var(--color-primary)] shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-black text-[var(--color-text-primary)] truncate">
                  راهنمای: {guide.title}
                </h2>
              </div>
              <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25">
                {guide.clauseBadge}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] cursor-pointer shrink-0"
            aria-label="بستن راهنما"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* بدنه کشو */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          <p className="text-[var(--color-text-secondary)] leading-relaxed">
            {guide.shortSummary}
          </p>

          {/* گام‌های کار با این صفحه */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 font-bold text-[var(--color-text-primary)]">
              <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)]" />
              <span>مراحل پیشنهادی کار با این بخش</span>
            </div>
            <div className="space-y-2">
              {guide.steps.map((step, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3 flex items-start gap-2.5"
                >
                  <span className="w-5 h-5 rounded-full bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] text-[var(--color-primary)] font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    {toPersianDigits(idx + 1)}
                  </span>
                  <div className="space-y-0.5">
                    <div className="font-bold text-[var(--color-text-primary)]">
                      {step.title}
                    </div>
                    <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                      {step.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* نکات کاربردی */}
          {guide.tips.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
                <Lightbulb className="w-4 h-4 text-amber-500" />
                <span>نکات کلیدی</span>
              </div>
              <ul className="list-disc pr-4 space-y-1 text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                {guide.tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          )}

          {/* خطاهای مرتبط در صورت وجود */}
          {relatedFaqs.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-[var(--color-text-primary)]">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                <span>عیب‌یابی سریع مرتبط با این صفحه</span>
              </div>
              <div className="space-y-2">
                {relatedFaqs.map((faq) => (
                  <div
                    key={faq.id}
                    className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3 space-y-1"
                  >
                    <div className="font-bold text-[var(--color-text-primary)]">
                      {faq.problem}
                    </div>
                    <div className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                      {faq.solution}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* فوتر کشو: دکمه ورود به راهنمای کامل */}
        <div className="p-4 border-t border-[var(--color-border)] bg-[var(--color-bg-surface)] flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullHelp();
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold transition cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span>ورود به راهنمای کامل و دستورالعمل‌ها</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>
    </div>
  );
};

export default HelpDrawer;
