import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Check,
  AlertCircle,
} from 'lucide-react';
import { TimeFilterMode } from '../types';
import { toPersianDigits } from '../../../../../utils/persianUtils';

export interface JalaliMonthMeta {
  code: string;
  name: string;
}

export const JALALI_MONTHS: JalaliMonthMeta[] = [
  { code: '01', name: 'فروردین' },
  { code: '02', name: 'اردیبهشت' },
  { code: '03', name: 'خرداد' },
  { code: '04', name: 'تیر' },
  { code: '05', name: 'مرداد' },
  { code: '06', name: 'شهریور' },
  { code: '07', name: 'مهر' },
  { code: '08', name: 'آبان' },
  { code: '09', name: 'آذر' },
  { code: '10', name: 'دی' },
  { code: '11', name: 'بهمن' },
  { code: '12', name: 'اسفند' },
];

export const JALALI_SEASONS: {
  id: 'spring' | 'summer' | 'autumn' | 'winter';
  label: string;
  rangeLabel: string;
  months: string[];
}[] = [
  { id: 'spring', label: 'بهار', rangeLabel: 'فروردین تا خرداد', months: ['01', '02', '03'] },
  { id: 'summer', label: 'تابستان', rangeLabel: 'تیر تا شهریور', months: ['04', '05', '06'] },
  { id: 'autumn', label: 'پاییز', rangeLabel: 'مهر تا آذر', months: ['07', '08', '09'] },
  { id: 'winter', label: 'زمستان', rangeLabel: 'دی تا اسفند', months: ['10', '11', '12'] },
];

export function getPersianMonthNameByCode(monthCode: string): string {
  const normalized = monthCode.padStart(2, '0');
  return JALALI_MONTHS.find((m) => m.code === normalized)?.name || `ماه ${toPersianDigits(monthCode)}`;
}

export function formatPeriodKeyReadable(periodKey: string): string {
  if (!periodKey || !periodKey.includes('_')) return 'دوره نامشخص';
  const [yr, mo] = periodKey.split('_');
  return `${getPersianMonthNameByCode(mo)} ${toPersianDigits(yr)}`;
}

export interface PeriodDataCoverage {
  recordCount: number;
  hasData: boolean;
}

interface ProductionPeriodPickerProps {
  mode: TimeFilterMode;
  selectedPeriod: string;
  selectedSeasonYear: string;
  selectedSeason: string;
  selectedYear: string;
  availableYears: string[];
  periodCoverage: Record<string, PeriodDataCoverage>;
  latestValidPeriod: string;
  currentHasData: boolean;
  onSelectMonthly: (periodKey: string) => void;
  onSelectSeasonal: (year: string, seasonId: string) => void;
  onSelectYearly: (year: string) => void;
  onJumpToLatest: () => void;
}

export const ProductionPeriodPicker: React.FC<ProductionPeriodPickerProps> = ({
  mode,
  selectedPeriod,
  selectedSeasonYear,
  selectedSeason,
  selectedYear,
  availableYears,
  periodCoverage,
  latestValidPeriod,
  currentHasData,
  onSelectMonthly,
  onSelectSeasonal,
  onSelectYearly,
  onJumpToLatest,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [draftMode, setDraftMode] = useState<TimeFilterMode>(mode);
  const [browsingYear, setBrowsingYear] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);

  const sortedYears = useMemo(() => {
    const set = new Set<string>(availableYears);
    if (selectedPeriod && selectedPeriod.includes('_')) set.add(selectedPeriod.split('_')[0]);
    if (selectedSeasonYear) set.add(selectedSeasonYear);
    if (selectedYear) set.add(selectedYear);
    return Array.from(set).filter(Boolean).sort();
  }, [availableYears, selectedPeriod, selectedSeasonYear, selectedYear]);

  // همگام‌سازی سال و حالت پیش‌نمایش هنگام باز شدن پنل
  useEffect(() => {
    if (!isOpen) return;
    setDraftMode(mode);
    if (mode === 'monthly' && selectedPeriod.includes('_')) {
      setBrowsingYear(selectedPeriod.split('_')[0]);
    } else if (mode === 'seasonal' && selectedSeasonYear) {
      setBrowsingYear(selectedSeasonYear);
    } else if (mode === 'yearly' && selectedYear) {
      setBrowsingYear(selectedYear);
    } else if (sortedYears.length > 0) {
      setBrowsingYear(sortedYears[sortedYears.length - 1]);
    }
  }, [isOpen, mode, selectedPeriod, selectedSeasonYear, selectedYear, sortedYears]);

  // بستن با کلیک بیرون یا کلید Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activeBrowsingYear =
    browsingYear || (sortedYears.length > 0 ? sortedYears[sortedYears.length - 1] : '1405');

  const currentYearIdx = sortedYears.indexOf(activeBrowsingYear);

  const triggerLabel = useMemo(() => {
    if (mode === 'monthly') {
      return selectedPeriod ? formatPeriodKeyReadable(selectedPeriod) : 'انتخاب ماه';
    }
    if (mode === 'seasonal') {
      const season = JALALI_SEASONS.find((s) => s.id === selectedSeason);
      return `${season?.label || 'فصل'} ${toPersianDigits(selectedSeasonYear || '')}`;
    }
    return `سال ${toPersianDigits(selectedYear || '')}`;
  }, [mode, selectedPeriod, selectedSeason, selectedSeasonYear, selectedYear]);

  const modeCaption = mode === 'monthly' ? 'ماهانه' : mode === 'seasonal' ? 'فصلی' : 'سالانه';

  const yearStats = useMemo(() => {
    const map: Record<string, { monthsWithData: number; totalDays: number }> = {};
    sortedYears.forEach((yr) => {
      let monthsWithData = 0;
      let totalDays = 0;
      JALALI_MONTHS.forEach((m) => {
        const cov = periodCoverage[`${yr}_${m.code}`];
        if (cov?.hasData) {
          monthsWithData += 1;
          totalDays += cov.recordCount;
        }
      });
      map[yr] = { monthsWithData, totalDays };
    });
    return map;
  }, [sortedYears, periodCoverage]);

  const handlePickMonth = (monthCode: string) => {
    onSelectMonthly(`${activeBrowsingYear}_${monthCode}`);
    setIsOpen(false);
  };

  const handlePickSeason = (seasonId: string) => {
    onSelectSeasonal(activeBrowsingYear, seasonId);
    setIsOpen(false);
  };

  const handlePickYear = (yr: string) => {
    onSelectYearly(yr);
    setIsOpen(false);
  };

  const handleJumpLatestClick = () => {
    onJumpToLatest();
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative" dir="rtl">
      {/* دکمه باز کردن انتخابگر حرفه‌ای دوره */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
          isOpen
            ? 'bg-[var(--color-primary-bg)] border-[var(--color-primary)] text-[var(--color-text-primary)]'
            : currentHasData
            ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary-border)] text-[var(--color-text-primary)]'
            : 'bg-amber-500/10 border-amber-500/40 text-[var(--color-text-primary)]'
        }`}
        title="انتخاب دوره گزارش‌گیری (ماهانه، فصلی یا سالانه)"
      >
        <Calendar
          className={`w-3.5 h-3.5 shrink-0 ${
            currentHasData ? 'text-[var(--color-primary)]' : 'text-amber-500'
          }`}
        />
        <span className="text-xs font-bold">{triggerLabel}</span>
        <span className="text-[10px] text-[var(--color-text-muted)]" aria-hidden="true">
          ·
        </span>
        <span className="text-[11px] text-[var(--color-text-muted)]">{modeCaption}</span>
        {!currentHasData && (
          <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-label="بدون داده ثبت‌شده" />
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--color-text-muted)] transition-transform shrink-0 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* پنل پاپ‌اور انتخابگر دوره */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="انتخابگر دوره گزارش‌گیری تولید و انرژی"
          className="absolute left-0 sm:left-auto sm:right-0 mt-2 z-50 w-[min(22rem,calc(100vw-2rem))] max-h-[75vh] overflow-y-auto rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] shadow-2xl p-3.5 space-y-3"
        >
          {/* نوار سوییچ سریع حالت: ماهانه / فصلی / سالانه */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
            {(
              [
                { id: 'monthly', label: 'ماهانه' },
                { id: 'seasonal', label: 'فصلی' },
                { id: 'yearly', label: 'سالانه' },
              ] as { id: TimeFilterMode; label: string }[]
            ).map((tab) => {
              const active = draftMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDraftMode(tab.id)}
                  className={`py-1.5 px-2 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--color-primary)] text-slate-950 shadow-xs'
                      : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* نوار انتخاب سال شمسی (برای حالت‌های ماهانه و فصلی) */}
          {(draftMode === 'monthly' || draftMode === 'seasonal') && sortedYears.length > 0 && (
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-border)]">
              <button
                type="button"
                disabled={currentYearIdx <= 0}
                onClick={() => {
                  if (currentYearIdx > 0) setBrowsingYear(sortedYears[currentYearIdx - 1]);
                }}
                className="p-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition"
                title="سال قبل"
                aria-label="سال قبل"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1 flex-wrap justify-center">
                {sortedYears.map((yr) => {
                  const isActiveYear = yr === activeBrowsingYear;
                  const stat = yearStats[yr];
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setBrowsingYear(yr)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer ${
                        isActiveYear
                          ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border border-[var(--color-primary)]'
                          : 'bg-[var(--color-bg-card-subtle)] text-[var(--color-text-secondary)] border border-transparent hover:border-[var(--color-border)]'
                      }`}
                      title={`سال ${toPersianDigits(yr)} · ${toPersianDigits(stat?.monthsWithData || 0)} ماه دارای داده`}
                    >
                      {toPersianDigits(yr)}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={currentYearIdx < 0 || currentYearIdx >= sortedYears.length - 1}
                onClick={() => {
                  if (currentYearIdx >= 0 && currentYearIdx < sortedYears.length - 1) {
                    setBrowsingYear(sortedYears[currentYearIdx + 1]);
                  }
                }}
                className="p-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition"
                title="سال بعد"
                aria-label="سال بعد"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* شبکه ۱۲ ماهه برای حالت ماهانه */}
          {draftMode === 'monthly' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--color-text-muted)]">
                <span>ماههای سال {toPersianDigits(activeBrowsingYear)}</span>
                <span className="font-mono tabular-nums">
                  {toPersianDigits(yearStats[activeBrowsingYear]?.monthsWithData || 0)} از ۱۲ ماه دارای داده
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {JALALI_MONTHS.map((m) => {
                  const key = `${activeBrowsingYear}_${m.code}`;
                  const cov = periodCoverage[key];
                  const hasData = Boolean(cov?.hasData);
                  const isSelected = mode === 'monthly' && selectedPeriod === key;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handlePickMonth(m.code)}
                      title={`${m.name} ${toPersianDigits(activeBrowsingYear)} (${key})`}
                      className={`p-2 rounded-lg border text-right transition-colors cursor-pointer flex flex-col gap-0.5 ${
                        isSelected
                          ? 'bg-[var(--color-primary)] text-slate-950 border-[var(--color-primary)]'
                          : hasData
                          ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary)] text-[var(--color-text-primary)]'
                          : 'bg-transparent border-dashed border-[var(--color-border)] hover:border-amber-500/50 text-[var(--color-text-muted)] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold truncate">{m.name}</span>
                        {isSelected ? (
                          <Check className="w-3 h-3 shrink-0" />
                        ) : (
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              hasData ? 'bg-emerald-500' : 'bg-slate-400/50'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-mono tabular-nums truncate ${
                          isSelected
                            ? 'text-slate-900/80'
                            : hasData
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {hasData ? `${toPersianDigits(cov.recordCount)} روز` : 'بدون داده'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* شبکه ۴ فصله برای حالت فصلی */}
          {draftMode === 'seasonal' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--color-text-muted)]">
                <span>فصلهای سال {toPersianDigits(activeBrowsingYear)}</span>
                <span className="font-mono tabular-nums">تجمیع فصلی</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {JALALI_SEASONS.map((season) => {
                  const monthsWithData = season.months.filter(
                    (mc) => periodCoverage[`${activeBrowsingYear}_${mc}`]?.hasData
                  );
                  const totalDays = monthsWithData.reduce(
                    (sum, mc) => sum + (periodCoverage[`${activeBrowsingYear}_${mc}`]?.recordCount || 0),
                    0
                  );
                  const hasData = monthsWithData.length > 0;
                  const isSelected =
                    mode === 'seasonal' &&
                    selectedSeasonYear === activeBrowsingYear &&
                    selectedSeason === season.id;

                  return (
                    <button
                      key={season.id}
                      type="button"
                      onClick={() => handlePickSeason(season.id)}
                      className={`p-2.5 rounded-lg border text-right transition-colors cursor-pointer flex flex-col gap-1 ${
                        isSelected
                          ? 'bg-[var(--color-primary)] text-slate-950 border-[var(--color-primary)]'
                          : hasData
                          ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary)] text-[var(--color-text-primary)]'
                          : 'bg-transparent border-dashed border-[var(--color-border)] hover:border-amber-500/50 text-[var(--color-text-muted)] opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold">
                          {season.label} {toPersianDigits(activeBrowsingYear)}
                        </span>
                        {isSelected ? (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              hasData ? 'bg-emerald-500' : 'bg-slate-400/50'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <span
                        className={`text-[10px] ${
                          isSelected ? 'text-slate-900/75' : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {season.rangeLabel}
                      </span>
                      <span
                        className={`text-[10px] font-mono tabular-nums ${
                          isSelected
                            ? 'text-slate-950 font-bold'
                            : hasData
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {hasData
                          ? `${toPersianDigits(monthsWithData.length)} از ۳ ماه · ${toPersianDigits(totalDays)} روز`
                          : 'بدون داده ثبت‌شده'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* انتخاب سال برای حالت سالانه */}
          {draftMode === 'yearly' && (
            <div className="space-y-2">
              <div className="text-[11px] text-[var(--color-text-muted)]">
                انتخاب سال مالی جهت تجمیع عملکرد کل سال
              </div>
              <div className="space-y-1.5">
                {sortedYears.map((yr) => {
                  const stat = yearStats[yr] || { monthsWithData: 0, totalDays: 0 };
                  const hasData = stat.monthsWithData > 0;
                  const isSelected = mode === 'yearly' && selectedYear === yr;

                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => handlePickYear(yr)}
                      className={`w-full p-2.5 rounded-lg border text-right transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-[var(--color-primary)] text-slate-950 border-[var(--color-primary)]'
                          : hasData
                          ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary)] text-[var(--color-text-primary)]'
                          : 'bg-transparent border-dashed border-[var(--color-border)] text-[var(--color-text-muted)]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isSelected
                              ? 'bg-slate-950'
                              : hasData
                              ? 'bg-emerald-500'
                              : 'bg-slate-400/50'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-bold">
                          عملکرد سال {toPersianDigits(yr)}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          isSelected
                            ? 'text-slate-900 font-bold'
                            : hasData
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {hasData
                          ? `${toPersianDigits(stat.monthsWithData)} ماه · ${toPersianDigits(stat.totalDays)} روز`
                          : 'بدون داده'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* پاورقی پنل: راهنمای وضعیت + دکمه بازگشت سریع به آخرین دوره دارای داده */}
          <div className="pt-2.5 border-t border-[var(--color-border)] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5 text-[10px] text-[var(--color-text-muted)]">
              <span className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                <span>دارای داده</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400/50" aria-hidden="true" />
                <span>بدون داده</span>
              </span>
            </div>

            {latestValidPeriod && (
              <button
                type="button"
                onClick={handleJumpLatestClick}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold text-[var(--color-primary)] hover:bg-[var(--color-primary-bg)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>آخرین دوره ({formatPeriodKeyReadable(latestValidPeriod)})</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductionPeriodPicker;
