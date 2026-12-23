import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  Layers,
  CheckCircle2,
  Info,
  RotateCcw,
  FileSpreadsheet,
  SlidersHorizontal,
  Archive,
  HardDriveDownload,
  Lock,
} from 'lucide-react';
import { MainTabId } from '../../types';
import {
  SECTION_GUIDES,
  WORKFLOW_GUIDES,
  ROLE_PERMISSIONS,
  TROUBLESHOOTING_ITEMS,
  HelpWorkflowGuide,
} from '../../config/helpContent';
import { toPersianDigits } from '../../utils/persianUtils';

interface HelpGuideTabProps {
  onNavigateTab: (tabId: MainTabId) => void;
}

type HelpCategoryFilter = 'all' | 'workflows' | 'sections' | 'roles' | 'troubleshooting';

const WORKFLOW_ICONS: Record<HelpWorkflowGuide['category'], React.ReactNode> = {
  'excel-batch': <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />,
  mapping: <SlidersHorizontal className="w-4 h-4 text-sky-500 shrink-0" />,
  archive: <Archive className="w-4 h-4 text-violet-500 shrink-0" />,
  roles: <Lock className="w-4 h-4 text-amber-500 shrink-0" />,
  backup: <HardDriveDownload className="w-4 h-4 text-cyan-500 shrink-0" />,
};

function normalizeQuery(value: string): string {
  return value.trim().toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
}

function matchesSearch(query: string, parts: (string | undefined)[]): boolean {
  if (!query) return true;
  const normalized = normalizeQuery(query);
  return parts.some((part) => part && normalizeQuery(part).includes(normalized));
}

export const HelpGuideTab: React.FC<HelpGuideTabProps> = ({ onNavigateTab }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<HelpCategoryFilter>('all');
  const [expandedWorkflowIds, setExpandedWorkflowIds] = useState<string[]>([
    WORKFLOW_GUIDES[0]?.id ?? 'sop-batch-excel',
  ]);
  const [expandedSectionIds, setExpandedSectionIds] = useState<string[]>([]);

  const isSearching = searchQuery.trim().length > 0;

  const filteredWorkflows = useMemo(() => {
    return WORKFLOW_GUIDES.filter((wf) =>
      matchesSearch(searchQuery, [
        wf.title,
        wf.summary,
        wf.badge,
        wf.note,
        ...wf.keywords,
        ...wf.steps.flatMap((s) => [s.title, s.detail]),
      ])
    );
  }, [searchQuery]);

  const filteredSections = useMemo(() => {
    return SECTION_GUIDES.filter((sec) =>
      matchesSearch(searchQuery, [
        sec.title,
        sec.clauseBadge,
        sec.shortSummary,
        ...sec.keywords,
        ...sec.tips,
        ...sec.steps.flatMap((s) => [s.title, s.detail]),
      ])
    );
  }, [searchQuery]);

  const filteredRoles = useMemo(() => {
    return ROLE_PERMISSIONS.filter((role) =>
      matchesSearch(searchQuery, [
        role.roleLabel,
        role.roleKey,
        role.viewAndExport,
        role.importAndEdit,
        role.archiveRestore,
        role.auditLockEffect,
      ])
    );
  }, [searchQuery]);

  const filteredTroubleshooting = useMemo(() => {
    return TROUBLESHOOTING_ITEMS.filter((item) =>
      matchesSearch(searchQuery, [
        item.problem,
        item.cause,
        item.solution,
        ...item.keywords,
      ])
    );
  }, [searchQuery]);

  const totalMatches =
    filteredWorkflows.length +
    filteredSections.length +
    filteredRoles.length +
    filteredTroubleshooting.length;

  const showWorkflows = activeCategory === 'all' || activeCategory === 'workflows';
  const showRoles = activeCategory === 'all' || activeCategory === 'roles';
  const showSections = activeCategory === 'all' || activeCategory === 'sections';
  const showTroubleshooting = activeCategory === 'all' || activeCategory === 'troubleshooting';

  const visibleMatchCount =
    (showWorkflows ? filteredWorkflows.length : 0) +
    (showRoles ? filteredRoles.length : 0) +
    (showSections ? filteredSections.length : 0) +
    (showTroubleshooting ? filteredTroubleshooting.length : 0);

  const toggleWorkflow = (id: string) => {
    setExpandedWorkflowIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSection = (id: string) => {
    setExpandedSectionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const resetFilters = () => {
    setSearchQuery('');
    setActiveCategory('all');
  };

  const filterButtons: { id: HelpCategoryFilter; label: string; count: number }[] = [
    { id: 'all', label: 'همه', count: totalMatches },
    { id: 'workflows', label: 'دستورالعمل‌های گام‌به‌گام', count: filteredWorkflows.length },
    { id: 'sections', label: 'راهنمای صفحات سامانه', count: filteredSections.length },
    { id: 'roles', label: 'نقش‌ها و قفل ممیزی', count: filteredRoles.length },
    { id: 'troubleshooting', label: 'عیب‌یابی خطاهای رایج', count: filteredTroubleshooting.length },
  ];

  return (
    <div className="w-full space-y-6 pb-8" dir="rtl">
      {/* هدر اصلی صفحه راهنما */}
      <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] flex items-center justify-center text-[var(--color-primary)] shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-bold text-[var(--color-text-primary)]">
                  راهنمای کاربری و دستورالعمل‌ها
                </h1>
                <p className="text-xs text-[var(--color-text-muted)]">
                  مرجع یکپارچه آموزش عملیاتی، ورود دسته‌ای اکسل، آرشیو نسخه‌دار، نقش‌های دسترسی و عیب‌یابی آفلاین
                </p>
              </div>
            </div>
          </div>

          {/* کادر جستجوی لحظه‌ای */}
          <div className="w-full lg:w-96 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--color-text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در دستورالعمل‌ها، خطاها، نگاشت، بکاپ..."
                className="w-full pr-9 pl-9 py-2.5 rounded-xl text-xs bg-[var(--color-bg-surface)] border border-[var(--color-border)] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-[var(--color-primary)] transition"
                aria-label="جستجو در راهنمای کاربری"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition"
                  aria-label="پاک کردن جستجو"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {isSearching && (
              <p className="text-[11px] text-[var(--color-text-muted)] mt-1.5 pr-1">
                {toPersianDigits(visibleMatchCount)} نتیجه مرتبط با «{searchQuery.trim()}» یافت شد.
              </p>
            )}
          </div>
        </div>

        {/* فیلترهای موضوعی */}
        <div className="mt-5 pt-4 border-t border-[var(--color-border)] flex flex-wrap items-center gap-2">
          {filterButtons.map((btn) => {
            const isActive = activeCategory === btn.id;
            return (
              <button
                key={btn.id}
                onClick={() => setActiveCategory(btn.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-[var(--color-primary-bg)] border-[var(--color-primary-border)] text-[var(--color-primary)]'
                    : 'bg-[var(--color-bg-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                <span>{btn.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded tabular-nums ${
                    isActive
                      ? 'bg-[var(--color-primary)]/15 text-[var(--color-primary)]'
                      : 'bg-[var(--color-bg-card)] text-[var(--color-text-muted)]'
                  }`}
                >
                  {toPersianDigits(btn.count)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* حالت بدون نتیجه */}
      {visibleMatchCount === 0 && (
        <section className="rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg-card)] p-10 text-center space-y-3">
          <Search className="w-8 h-8 text-[var(--color-text-muted)] mx-auto opacity-60" />
          <h2 className="text-sm font-bold text-[var(--color-text-primary)]">
            موردی مطابق جستجوی شما پیدا نشد
          </h2>
          <p className="text-xs text-[var(--color-text-muted)] max-w-md mx-auto">
            عبارت دیگری را امتحان کنید یا فیلتر دسته‌بندی را روی «همه» قرار دهید.
          </p>
          <button
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--color-primary)] text-white hover:opacity-90 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>بازنشانی جستجو و فیلتر</span>
          </button>
        </section>
      )}

      {/* بخش ۱: دستورالعمل‌های گام‌به‌گام عملیاتی */}
      {showWorkflows && filteredWorkflows.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-bold text-[var(--color-text-primary)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)]" />
              <span>دستورالعمل‌های گام‌به‌گام کار با سامانه</span>
            </h2>
            <span className="text-[11px] text-[var(--color-text-muted)]">
              {toPersianDigits(filteredWorkflows.length)} دستورالعمل
            </span>
          </div>

          <div className="space-y-2.5">
            {filteredWorkflows.map((wf) => {
              const isExpanded = isSearching || expandedWorkflowIds.includes(wf.id);
              return (
                <article
                  key={wf.id}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] overflow-hidden transition"
                >
                  <button
                    onClick={() => toggleWorkflow(wf.id)}
                    className="w-full p-4 flex items-start justify-between gap-3 text-right hover:bg-[var(--color-bg-hover)]/50 transition"
                    aria-expanded={isExpanded}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[var(--color-bg-surface)] border border-[var(--color-border)] flex items-center justify-center shrink-0 mt-0.5">
                        {WORKFLOW_ICONS[wf.category]}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                            {wf.title}
                          </h3>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[var(--color-bg-surface)] border border-[var(--color-border)] text-[var(--color-text-secondary)]">
                            {wf.badge}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                          {wf.summary}
                        </p>
                      </div>
                    </div>
                    <span className="p-1 text-[var(--color-text-muted)] shrink-0 mt-1">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-[var(--color-border)] bg-[var(--color-bg-surface)]/40 space-y-3">
                      <ol className="space-y-2.5">
                        {wf.steps.map((step, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-3 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] p-3"
                          >
                            <span className="w-6 h-6 rounded-md bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] text-[var(--color-primary)] text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                              {toPersianDigits(idx + 1)}
                            </span>
                            <div className="min-w-0">
                              <h4 className="text-xs font-bold text-[var(--color-text-primary)]">
                                {step.title}
                              </h4>
                              <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed mt-0.5">
                                {step.detail}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ol>

                      {wf.note && (
                        <div className="flex items-start gap-2 rounded-lg bg-sky-500/10 border border-sky-500/25 p-3 text-xs text-[var(--color-text-secondary)]">
                          <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                          <p className="leading-relaxed">{wf.note}</p>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* بخش ۲: ماتریس نقش‌ها و قفل ممیزی */}
      {showRoles && filteredRoles.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-bold text-[var(--color-text-primary)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-500" />
              <span>ماتریس نقش‌های کاربری و قفل ممیزی (Audit Lock)</span>
            </h2>
          </div>

          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="bg-[var(--color-bg-surface)] border-b border-[var(--color-border)] text-[var(--color-text-secondary)]">
                    <th className="py-3 px-4 font-bold whitespace-nowrap">نقش کاربری</th>
                    <th className="py-3 px-4 font-bold whitespace-nowrap">مشاهده و خروجی</th>
                    <th className="py-3 px-4 font-bold whitespace-nowrap">ثبت، ویرایش و ایمپورت</th>
                    <th className="py-3 px-4 font-bold whitespace-nowrap">بازیابی آرشیو</th>
                    <th className="py-3 px-4 font-bold whitespace-nowrap">اثر قفل ممیزی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {filteredRoles.map((role) => (
                    <tr
                      key={role.roleKey}
                      className="hover:bg-[var(--color-bg-hover)]/40 transition"
                    >
                      <td className="py-3 px-4 font-bold text-[var(--color-text-primary)] whitespace-nowrap">
                        {role.roleLabel}
                      </td>
                      <td className="py-3 px-4 text-[var(--color-text-secondary)]">
                        {role.viewAndExport}
                      </td>
                      <td className="py-3 px-4 text-[var(--color-text-secondary)]">
                        {role.importAndEdit}
                      </td>
                      <td className="py-3 px-4 text-[var(--color-text-secondary)]">
                        {role.archiveRestore}
                      </td>
                      <td className="py-3 px-4 text-amber-600 dark:text-amber-400">
                        {role.auditLockEffect}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* بخش ۳: راهنمای سریع صفحات سامانه */}
      {showSections && filteredSections.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-bold text-[var(--color-text-primary)] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--color-primary)]" />
              <span>راهنمای صفحات و تب‌های سامانه</span>
            </h2>
            <span className="text-[11px] text-[var(--color-text-muted)]">
              {toPersianDigits(filteredSections.length)} بخش
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredSections.map((sec) => {
              const isExpanded = isSearching || expandedSectionIds.includes(sec.id);
              const isSelfTab = sec.id === 'help-guide';
              return (
                <article
                  key={sec.id}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] text-[var(--color-primary)]">
                        {sec.clauseBadge}
                      </span>
                      <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                        {sec.title}
                      </h3>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                    {sec.shortSummary}
                  </p>

                  {isExpanded && (
                    <div className="space-y-2.5 pt-2 border-t border-[var(--color-border)]">
                      <ol className="space-y-1.5">
                        {sec.steps.map((step, idx) => (
                          <li key={idx} className="text-xs text-[var(--color-text-secondary)] flex items-start gap-2">
                            <span className="font-bold text-[var(--color-primary)] tabular-nums shrink-0">
                              {toPersianDigits(idx + 1)}.
                            </span>
                            <span>
                              <strong className="text-[var(--color-text-primary)]">{step.title}: </strong>
                              {step.detail}
                            </span>
                          </li>
                        ))}
                      </ol>
                      {sec.tips.length > 0 && (
                        <div className="rounded-lg bg-[var(--color-bg-surface)] border border-[var(--color-border)] p-2.5 space-y-1">
                          {sec.tips.map((tip, idx) => (
                            <p key={idx} className="text-[11px] text-[var(--color-text-muted)] leading-relaxed flex items-start gap-1.5">
                              <Info className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
                              <span>{tip}</span>
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-auto pt-2 border-t border-[var(--color-border)] flex items-center justify-between gap-2">
                    <button
                      onClick={() => toggleSection(sec.id)}
                      className="text-[11px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition inline-flex items-center gap-1"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>بستن جزئیات</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>مشاهده مراحل و نکات</span>
                        </>
                      )}
                    </button>

                    {!isSelfTab && (
                      <button
                        onClick={() => onNavigateTab(sec.primaryTabId)}
                        className="text-[11px] font-semibold text-[var(--color-primary)] hover:underline inline-flex items-center gap-1"
                      >
                        <span>رفتن به این صفحه</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* بخش ۴: عیب‌یابی خطاهای رایج */}
      {showTroubleshooting && filteredTroubleshooting.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-bold text-[var(--color-text-primary)] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              <span>عیب‌یابی خطاهای رایج و راه‌حل‌های سریع</span>
            </h2>
            <span className="text-[11px] text-[var(--color-text-muted)]">
              {toPersianDigits(filteredTroubleshooting.length)} مورد
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredTroubleshooting.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 flex flex-col gap-2.5"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--color-text-primary)] leading-snug">
                    {item.problem}
                  </h3>
                </div>

                <div className="space-y-1.5 text-xs leading-relaxed">
                  <p className="text-[var(--color-text-muted)]">
                    <strong className="text-[var(--color-text-secondary)]">علت احتمالی: </strong>
                    {item.cause}
                  </p>
                  <p className="text-[var(--color-text-secondary)] rounded-lg bg-[var(--color-bg-surface)] border border-[var(--color-border)] p-2.5">
                    <strong className="text-[var(--color-primary)]">راه‌حل: </strong>
                    {item.solution}
                  </p>
                </div>

                {item.relatedTab && (
                  <div className="mt-auto pt-1 flex justify-end">
                    <button
                      onClick={() => onNavigateTab(item.relatedTab as MainTabId)}
                      className="text-[11px] font-semibold text-[var(--color-primary)] hover:underline inline-flex items-center gap-1"
                    >
                      <span>بررسی در صفحه مرتبط</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default HelpGuideTab;
