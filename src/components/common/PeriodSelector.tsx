import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Check,
  AlertCircle,
  ListChecks,
  SlidersHorizontal,
} from 'lucide-react';
import {
  JALALI_MONTHS,
  JALALI_SEASONS,
  JalaliSeasonId,
  PeriodDataCoverage,
  PeriodMode,
  formatPeriodDisplayLabel,
  formatPeriodKeyLabel,
  parsePeriodKey,
  sortPeriodKeys,
  stepPeriodKey,
  toPersianDigits,
} from '../../services/calendar';
import { usePeriod } from '../../context/PeriodContext';

export type ExtendedPeriodMode = PeriodMode | 'all' | 'custom';
export type CustomSelectionSubMode = 'range' | 'custom';

export interface PeriodSelectorProps {
  /** در صورت ارسال، کنترل به شکل محلی (Controlled) کار می‌کند؛ در غیر این صورت از PeriodContext سراسری استفاده می‌شود */
  mode?: ExtendedPeriodMode;
  value?: string;
  seasonYear?: string;
  season?: JalaliSeasonId | string;
  year?: string;
  availableKeys?: string[];
  availableYears?: string[];
  periodCoverage?: Record<string, PeriodDataCoverage>;
  monthNameOverrides?: Record<string, string>;
  latestValidPeriod?: string;
  currentHasData?: boolean;
  onSelectMonthly?: (periodKey: string) => void;
  onSelectSeasonal?: (year: string, seasonId: JalaliSeasonId | string) => void;
  onSelectYearly?: (year: string) => void;
  onSelectAll?: () => void;
  onJumpToLatest?: () => void;
  /** پشتیبانی از انتخاب چندماهه / بازه دلخواه داخل همان پاپ‌آور تقویم */
  allowCustomMulti?: boolean;
  customSubMode?: CustomSelectionSubMode;
  selectedMonths?: string[];
  rangeStart?: string;
  rangeEnd?: string;
  onToggleMonth?: (periodKey: string) => void;
  onSelectRange?: (startKey: string, endKey: string) => void;
  onCustomSubModeChange?: (subMode: CustomSelectionSubMode) => void;
  onActivateCustom?: () => void;
  /** برچسب جایگزین روی دکمه اصلی (مثلاً برای حالت چند ماهه / بازه دلخواه) */
  activeLabelOverride?: string;
  /** نمایش دکمه‌های حالت ماهانه / فصلی / سالانه در کنار دکمه */
  showModeToggle?: boolean;
  /** نمایش گزینه «کل دوره» در کنار ماهانه/فصلی/سالانه */
  showAllOption?: boolean;
  /** نمایش دکمه‌های قبلی / بعدی کنار انتخابگر دوره */
  showStepButtons?: boolean;
  /** نمایش فشرده مخصوص نوار عنوان ساب‌تب‌ها */
  compact?: boolean;
  /** فقط امکان انتخاب ماهانه (مخفی‌کردن تب‌های فصلی/سالانه در پاپ‌اور) */
  monthlyOnly?: boolean;
  /** برچسب کوتاه اختیاری قبل از نام دوره (مثلاً «دوره مالی:») */
  prefixLabel?: string;
  /** تراز افقی پاپ‌اور */
  align?: 'start' | 'end';
  className?: string;
}

export const PeriodSelector: React.FC<PeriodSelectorProps> = ({
  mode: modeProp,
  value: valueProp,
  seasonYear: seasonYearProp,
  season: seasonProp,
  year: yearProp,
  availableKeys: availableKeysProp,
  availableYears: availableYearsProp,
  periodCoverage: periodCoverageProp,
  monthNameOverrides: monthNameOverridesProp,
  latestValidPeriod: latestValidPeriodProp,
  currentHasData: currentHasDataProp,
  onSelectMonthly: onSelectMonthlyProp,
  onSelectSeasonal: onSelectSeasonalProp,
  onSelectYearly: onSelectYearlyProp,
  onSelectAll: onSelectAllProp,
  onJumpToLatest: onJumpToLatestProp,
  allowCustomMulti = false,
  customSubMode: customSubModeProp = 'range',
  selectedMonths: selectedMonthsProp,
  rangeStart: rangeStartProp,
  rangeEnd: rangeEndProp,
  onToggleMonth,
  onSelectRange,
  onCustomSubModeChange,
  onActivateCustom,
  activeLabelOverride,
  showModeToggle = false,
  showAllOption = false,
  showStepButtons = true,
  compact = false,
  monthlyOnly = false,
  prefixLabel,
  align = 'start',
  className = '',
}) => {
  const ctx = usePeriod();

  const isControlledMonthly = Boolean(onSelectMonthlyProp && valueProp !== undefined);
  const mode: ExtendedPeriodMode = modeProp ?? (monthlyOnly ? 'monthly' : ctx.mode);
  const selectedMonthKey = valueProp ?? ctx.selectedMonthKey;
  const selectedSeasonYear = seasonYearProp ?? ctx.selectedSeasonYear;
  const selectedSeason = (seasonProp ?? ctx.selectedSeason) as JalaliSeasonId;
  const selectedYear = yearProp ?? ctx.selectedYear;

  const effectiveOverrides = monthNameOverridesProp ?? ctx.monthNameOverrides;

  const effectiveCoverage = useMemo<Record<string, PeriodDataCoverage>>(() => {
    if (periodCoverageProp) {
      return periodCoverageProp;
    }
    if (availableKeysProp) {
      const map: Record<string, PeriodDataCoverage> = { ...ctx.periodCoverage };
      availableKeysProp.forEach((k) => {
        if (!map[k]) {
          map[k] = { recordCount: 0, hasData: true };
        }
      });
      return map;
    }
    return ctx.periodCoverage;
  }, [periodCoverageProp, availableKeysProp, ctx.periodCoverage]);

  const effectiveKeys = useMemo(() => {
    const raw = availableKeysProp ?? ctx.availableMonthKeys;
    return sortPeriodKeys(raw);
  }, [availableKeysProp, ctx.availableMonthKeys]);

  const sortedYears = useMemo(() => {
    const set = new Set<string>(availableYearsProp ?? ctx.availableYears);
    effectiveKeys.forEach((k) => {
      const p = parsePeriodKey(k);
      if (p) set.add(p.yearStr);
    });
    const sp = parsePeriodKey(selectedMonthKey);
    if (sp) set.add(sp.yearStr);
    if (selectedSeasonYear) set.add(selectedSeasonYear);
    if (selectedYear) set.add(selectedYear);
    if (rangeStartProp) {
      const ps = parsePeriodKey(rangeStartProp);
      if (ps) set.add(ps.yearStr);
    }
    if (rangeEndProp) {
      const pe = parsePeriodKey(rangeEndProp);
      if (pe) set.add(pe.yearStr);
    }
    return Array.from(set).filter(Boolean).sort();
  }, [
    availableYearsProp,
    ctx.availableYears,
    effectiveKeys,
    selectedMonthKey,
    selectedSeasonYear,
    selectedYear,
    rangeStartProp,
    rangeEndProp,
  ]);

  const effectiveLatestValid = useMemo(() => {
    if (latestValidPeriodProp) return latestValidPeriodProp;
    const valid = effectiveKeys.filter((k) => effectiveCoverage[k]?.hasData);
    return valid.length > 0
      ? valid[valid.length - 1]
      : effectiveKeys[effectiveKeys.length - 1] || ctx.latestValidPeriod;
  }, [latestValidPeriodProp, effectiveKeys, effectiveCoverage, ctx.latestValidPeriod]);

  const canUseCustomMulti = Boolean(allowCustomMulti && (onToggleMonth || onSelectRange));
  const [localSubMode, setLocalSubMode] = useState<CustomSelectionSubMode>(customSubModeProp);
  const customSubMode = onCustomSubModeChange ? customSubModeProp : localSubMode;
  const setCustomSubMode = (next: CustomSelectionSubMode) => {
    setLocalSubMode(next);
    if (onCustomSubModeChange) onCustomSubModeChange(next);
  };

  const [rangePickTarget, setRangePickTarget] = useState<'start' | 'end'>('start');

  const handleSelectMonthly = (key: string) => {
    if (onSelectMonthlyProp) {
      onSelectMonthlyProp(key);
    } else {
      ctx.selectMonthly(key);
    }
  };

  const handleSelectSeasonal = (yr: string, seasonId: JalaliSeasonId) => {
    if (onSelectSeasonalProp) {
      onSelectSeasonalProp(yr, seasonId);
    } else {
      ctx.selectSeasonal(yr, seasonId);
    }
  };

  const handleSelectYearly = (yr: string) => {
    if (onSelectYearlyProp) {
      onSelectYearlyProp(yr);
    } else {
      ctx.selectYearly(yr);
    }
  };

  const handleSelectAll = () => {
    if (onSelectAllProp) {
      onSelectAllProp();
    }
  };

  const handleJumpLatest = () => {
    if (onJumpToLatestProp) {
      onJumpToLatestProp();
    } else if (effectiveLatestValid) {
      handleSelectMonthly(effectiveLatestValid);
    }
  };

  const [isOpen, setIsOpen] = useState(false);
  const [draftMode, setDraftMode] = useState<ExtendedPeriodMode>(mode);
  const [browsingYear, setBrowsingYear] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDraftMode(monthlyOnly ? 'monthly' : mode);
    const parsedMonth = parsePeriodKey(selectedMonthKey);
    const parsedRangeEnd = parsePeriodKey(rangeEndProp);
    if (mode === 'custom' && parsedRangeEnd) {
      setBrowsingYear(parsedRangeEnd.yearStr);
    } else if (mode === 'monthly' && parsedMonth) {
      setBrowsingYear(parsedMonth.yearStr);
    } else if (mode === 'seasonal' && selectedSeasonYear) {
      setBrowsingYear(selectedSeasonYear);
    } else if (mode === 'yearly' && selectedYear) {
      setBrowsingYear(selectedYear);
    } else if (sortedYears.length > 0) {
      setBrowsingYear(sortedYears[sortedYears.length - 1]);
    }
  }, [
    isOpen,
    mode,
    monthlyOnly,
    selectedMonthKey,
    rangeEndProp,
    selectedSeasonYear,
    selectedYear,
    sortedYears,
  ]);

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
    browsingYear || (sortedYears.length > 0 ? sortedYears[sortedYears.length - 1] : '');
  const currentYearIdx = sortedYears.indexOf(activeBrowsingYear);

  const yearStats = useMemo(() => {
    const map: Record<string, { monthsWithData: number; totalDays: number }> = {};
    sortedYears.forEach((yr) => {
      let monthsWithData = 0;
      let totalDays = 0;
      JALALI_MONTHS.forEach((m) => {
        const cov = effectiveCoverage[`${yr}_${m.code}`];
        if (cov?.hasData) {
          monthsWithData += 1;
          totalDays += cov.recordCount;
        }
      });
      map[yr] = { monthsWithData, totalDays };
    });
    return map;
  }, [sortedYears, effectiveCoverage]);

  const sortedCustomMonths = useMemo(
    () => sortPeriodKeys(selectedMonthsProp || []),
    [selectedMonthsProp]
  );

  const triggerLabel = useMemo(() => {
    if (activeLabelOverride && activeLabelOverride.trim()) {
      return toPersianDigits(activeLabelOverride);
    }
    if (mode === 'custom') {
      if (customSubMode === 'custom' && sortedCustomMonths.length > 0) {
        if (sortedCustomMonths.length === 1) {
          return formatPeriodKeyLabel(sortedCustomMonths[0], {
            monthNameOverride: effectiveOverrides[sortedCustomMonths[0]],
          });
        }
        return `${toPersianDigits(sortedCustomMonths.length)} ماه انتخابی`;
      }
      if (rangeStartProp && rangeEndProp) {
        const sLabel = formatPeriodKeyLabel(rangeStartProp, {
          monthNameOverride: effectiveOverrides[rangeStartProp],
        });
        const eLabel = formatPeriodKeyLabel(rangeEndProp, {
          monthNameOverride: effectiveOverrides[rangeEndProp],
        });
        return rangeStartProp === rangeEndProp ? sLabel : `${sLabel} تا ${eLabel}`;
      }
      return 'انتخاب چند ماهه';
    }
    return formatPeriodDisplayLabel(
      mode,
      {
        monthKey: selectedMonthKey,
        monthNameOverride: effectiveOverrides[selectedMonthKey],
        seasonYear: selectedSeasonYear,
        seasonId: selectedSeason,
        year: selectedYear,
        totalMonths: effectiveKeys.length,
      },
      { persianDigits: true }
    );
  }, [
    activeLabelOverride,
    mode,
    customSubMode,
    sortedCustomMonths,
    rangeStartProp,
    rangeEndProp,
    selectedMonthKey,
    effectiveOverrides,
    selectedSeasonYear,
    selectedSeason,
    selectedYear,
    effectiveKeys.length,
  ]);

  const modeCaption =
    mode === 'monthly'
      ? 'ماهانه'
      : mode === 'seasonal'
      ? 'فصلی'
      : mode === 'yearly'
      ? 'سالانه'
      : mode === 'custom'
      ? customSubMode === 'range'
        ? 'بازه دلخواه'
        : 'چند ماهه'
      : 'کل دوره';

  const hasDataForCurrent = useMemo(() => {
    if (typeof currentHasDataProp === 'boolean') return currentHasDataProp;
    if (mode === 'all') return effectiveKeys.length > 0;
    if (mode === 'custom') {
      if (customSubMode === 'custom') {
        return sortedCustomMonths.some((k) => effectiveCoverage[k]?.hasData);
      }
      if (rangeStartProp && rangeEndProp) {
        const sNum = Number(rangeStartProp.replace('_', ''));
        const eNum = Number(rangeEndProp.replace('_', ''));
        if (!sNum || !eNum) return false;
        const minNum = Math.min(sNum, eNum);
        const maxNum = Math.max(sNum, eNum);
        return effectiveKeys.some((k) => {
          const n = Number(k.replace('_', ''));
          return n >= minNum && n <= maxNum && Boolean(effectiveCoverage[k]?.hasData);
        });
      }
      return false;
    }
    if (mode === 'monthly') {
      if (!selectedMonthKey) return false;
      const cov = effectiveCoverage[selectedMonthKey];
      return cov ? cov.hasData : effectiveKeys.includes(selectedMonthKey);
    }
    if (mode === 'seasonal') {
      const season = JALALI_SEASONS.find((s) => s.id === selectedSeason);
      if (!season || !selectedSeasonYear) return false;
      return season.months.some((mc) => effectiveCoverage[`${selectedSeasonYear}_${mc}`]?.hasData);
    }
    return Boolean(selectedYear && (yearStats[selectedYear]?.monthsWithData || 0) > 0);
  }, [
    currentHasDataProp,
    mode,
    customSubMode,
    sortedCustomMonths,
    rangeStartProp,
    rangeEndProp,
    selectedMonthKey,
    selectedSeasonYear,
    selectedSeason,
    selectedYear,
    effectiveCoverage,
    effectiveKeys,
    yearStats,
  ]);

  const canPrev = useMemo(() => {
    if (mode === 'all' || mode === 'custom') return false;
    if (isControlledMonthly || mode === 'monthly') {
      return Boolean(stepPeriodKey(selectedMonthKey, effectiveKeys, -1));
    }
    if (mode === 'seasonal') {
      const seasonsOrder: JalaliSeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
      const currentSeasonIdx = seasonsOrder.indexOf(selectedSeason);
      const yrNum = parseInt(selectedSeasonYear, 10);
      if (!Number.isFinite(yrNum)) return false;
      const prevYear = String(Math.floor((yrNum * 4 + currentSeasonIdx - 1) / 4));
      return sortedYears.includes(prevYear);
    }
    return sortedYears.indexOf(selectedYear) > 0;
  }, [
    mode,
    isControlledMonthly,
    selectedMonthKey,
    effectiveKeys,
    selectedSeason,
    selectedSeasonYear,
    sortedYears,
    selectedYear,
  ]);

  const canNext = useMemo(() => {
    if (mode === 'all' || mode === 'custom') return false;
    if (isControlledMonthly || mode === 'monthly') {
      return Boolean(stepPeriodKey(selectedMonthKey, effectiveKeys, 1));
    }
    if (mode === 'seasonal') {
      const seasonsOrder: JalaliSeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
      const currentSeasonIdx = seasonsOrder.indexOf(selectedSeason);
      const yrNum = parseInt(selectedSeasonYear, 10);
      if (!Number.isFinite(yrNum)) return false;
      const nextYear = String(Math.floor((yrNum * 4 + currentSeasonIdx + 1) / 4));
      return sortedYears.includes(nextYear);
    }
    const idx = sortedYears.indexOf(selectedYear);
    return idx >= 0 && idx < sortedYears.length - 1;
  }, [
    mode,
    isControlledMonthly,
    selectedMonthKey,
    effectiveKeys,
    selectedSeason,
    selectedSeasonYear,
    sortedYears,
    selectedYear,
  ]);

  const handleStep = (delta: -1 | 1) => {
    if (mode === 'all' || mode === 'custom') return;
    if (isControlledMonthly || mode === 'monthly') {
      const nextKey = stepPeriodKey(selectedMonthKey, effectiveKeys, delta);
      if (nextKey) handleSelectMonthly(nextKey);
      return;
    }
    if (mode === 'seasonal') {
      const seasonsOrder: JalaliSeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
      const currentSeasonIdx = seasonsOrder.indexOf(selectedSeason);
      const yrNum = parseInt(selectedSeasonYear, 10);
      if (!Number.isFinite(yrNum)) return;
      const total = yrNum * 4 + currentSeasonIdx + delta;
      const nextYear = String(Math.floor(total / 4));
      const nextSeason = seasonsOrder[((total % 4) + 4) % 4];
      if (sortedYears.includes(nextYear)) {
        handleSelectSeasonal(nextYear, nextSeason);
      }
      return;
    }
    const idx = sortedYears.indexOf(selectedYear);
    const nextYr = sortedYears[idx + delta];
    if (nextYr) handleSelectYearly(nextYr);
  };

  const handleSwitchModeQuick = (nextMode: ExtendedPeriodMode) => {
    if (nextMode === 'all') {
      handleSelectAll();
      return;
    }
    if (nextMode === 'custom') {
      if (onActivateCustom) onActivateCustom();
      setIsOpen(true);
      setDraftMode('custom');
      return;
    }
    if (nextMode === 'monthly') {
      const fallback = selectedMonthKey || effectiveLatestValid;
      if (fallback) handleSelectMonthly(fallback);
      return;
    }
    if (nextMode === 'seasonal') {
      const yr =
        selectedSeasonYear ||
        parsePeriodKey(selectedMonthKey)?.yearStr ||
        sortedYears[sortedYears.length - 1] ||
        '';
      if (yr) handleSelectSeasonal(yr, selectedSeason || 'spring');
      return;
    }
    const yr =
      selectedYear ||
      selectedSeasonYear ||
      parsePeriodKey(selectedMonthKey)?.yearStr ||
      sortedYears[sortedYears.length - 1] ||
      '';
    if (yr) handleSelectYearly(yr);
  };

  const handlePickMonthInCustom = (key: string) => {
    if (customSubMode === 'custom') {
      if (onToggleMonth) onToggleMonth(key);
      return;
    }
    if (!onSelectRange) return;
    if (!rangeStartProp || !rangeEndProp) {
      onSelectRange(key, key);
      setRangePickTarget('end');
      return;
    }
    if (rangePickTarget === 'start') {
      onSelectRange(key, rangeEndProp);
      setRangePickTarget('end');
    } else {
      onSelectRange(rangeStartProp, key);
      setRangePickTarget('start');
    }
  };

  const popoverAlignClass =
    align === 'end' ? 'left-0 right-auto' : 'left-0 sm:left-auto sm:right-0';

  const modeTabs: { id: ExtendedPeriodMode; label: string }[] = [
    { id: 'monthly', label: 'ماهانه' },
    { id: 'seasonal', label: 'فصلی' },
    { id: 'yearly', label: 'سالانه' },
    ...(canUseCustomMulti ? [{ id: 'custom' as const, label: 'چند ماهه' }] : []),
    ...(showAllOption && onSelectAllProp ? [{ id: 'all' as const, label: 'کل دوره' }] : []),
  ];

  const rangeStartNum = rangeStartProp ? Number(rangeStartProp.replace('_', '')) : 0;
  const rangeEndNum = rangeEndProp ? Number(rangeEndProp.replace('_', '')) : 0;
  const rangeMinNum = rangeStartNum && rangeEndNum ? Math.min(rangeStartNum, rangeEndNum) : 0;
  const rangeMaxNum = rangeStartNum && rangeEndNum ? Math.max(rangeStartNum, rangeEndNum) : 0;

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center gap-1.5 flex-wrap ${className}`}
      dir="rtl"
    >
      {showModeToggle && !monthlyOnly && (
        <div className="inline-flex items-center p-1 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-xs">
          {modeTabs.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSwitchModeQuick(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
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
      )}

      <div className="inline-flex items-center gap-1">
        {showStepButtons && mode !== 'all' && mode !== 'custom' && (
          <button
            type="button"
            disabled={!canPrev}
            onClick={() => handleStep(-1)}
            className={`${
              compact ? 'p-1' : 'p-1.5'
            } rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-primary-border)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors`}
            title="دوره قبلی"
            aria-label="دوره قبلی"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className={`flex items-center gap-2 ${
            compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
          } rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
            isOpen
              ? 'bg-[var(--color-primary-bg)] border-[var(--color-primary)] text-[var(--color-text-primary)]'
              : hasDataForCurrent
              ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary-border)] text-[var(--color-text-primary)]'
              : 'bg-amber-500/10 border-amber-500/40 text-[var(--color-text-primary)]'
          }`}
          title="انتخاب دوره گزارش‌گیری"
        >
          <Calendar
            className={`w-3.5 h-3.5 shrink-0 ${
              hasDataForCurrent ? 'text-[var(--color-primary)]' : 'text-amber-500'
            }`}
          />
          {prefixLabel && (
            <span className="text-[11px] text-[var(--color-text-muted)]">{prefixLabel}</span>
          )}
          <span className="text-xs font-bold">{triggerLabel}</span>
          {!compact && !monthlyOnly && (
            <>
              <span className="text-[10px] text-[var(--color-text-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="text-[11px] text-[var(--color-text-muted)]">{modeCaption}</span>
            </>
          )}
          {!hasDataForCurrent && (
            <AlertCircle
              className="w-3.5 h-3.5 text-amber-500 shrink-0"
              aria-label="بدون داده ثبت‌شده"
            />
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-[var(--color-text-muted)] transition-transform shrink-0 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showStepButtons && mode !== 'all' && mode !== 'custom' && (
          <button
            type="button"
            disabled={!canNext}
            onClick={() => handleStep(1)}
            className={`${
              compact ? 'p-1' : 'p-1.5'
            } rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-primary-border)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors`}
            title="دوره بعدی"
            aria-label="دوره بعدی"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isOpen && (
        <div
          role="dialog"
          aria-label="انتخابگر دوره تقویمی"
          className={`absolute top-full ${popoverAlignClass} mt-2 z-50 w-[min(24rem,calc(100vw-2rem))] max-h-[75vh] overflow-y-auto rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] shadow-2xl p-3.5 space-y-3`}
        >
          {!monthlyOnly && (
            <div
              className={`grid ${
                modeTabs.length >= 5
                  ? 'grid-cols-5'
                  : modeTabs.length === 4
                  ? 'grid-cols-4'
                  : 'grid-cols-3'
              } gap-1 p-1 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]`}
            >
              {modeTabs.map((tab) => {
                const active = draftMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      if (tab.id === 'all') {
                        handleSelectAll();
                        setIsOpen(false);
                      } else {
                        setDraftMode(tab.id);
                        if (tab.id === 'custom' && onActivateCustom) {
                          onActivateCustom();
                        }
                      }
                    }}
                    className={`py-1.5 px-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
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
          )}

          {/* انتخابگر سال شمسی برای ماهانه، فصلی و چندماهه */}
          {(draftMode === 'monthly' || draftMode === 'seasonal' || draftMode === 'custom') &&
            sortedYears.length > 0 && (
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
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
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

          {/* ماتریس ۱۲ ماهه شمسی — حالت ماهانه */}
          {draftMode === 'monthly' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--color-text-muted)]">
                <span>ماه‌های سال {toPersianDigits(activeBrowsingYear)}</span>
                <span className="tabular-nums">
                  {toPersianDigits(yearStats[activeBrowsingYear]?.monthsWithData || 0)} از ۱۲ ماه دارای داده
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {JALALI_MONTHS.map((m) => {
                  const key = `${activeBrowsingYear}_${m.code}`;
                  const cov = effectiveCoverage[key];
                  const hasData = Boolean(cov?.hasData);
                  const isSelected = mode === 'monthly' && selectedMonthKey === key;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        handleSelectMonthly(key);
                        setIsOpen(false);
                      }}
                      title={formatPeriodKeyLabel(key, {
                        monthNameOverride: effectiveOverrides[key],
                      })}
                      className={`p-2 rounded-lg border text-right transition-colors cursor-pointer flex flex-col gap-0.5 ${
                        isSelected
                          ? 'bg-[var(--color-primary)] text-slate-950 border-[var(--color-primary)]'
                          : hasData
                          ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary)] text-[var(--color-text-primary)]'
                          : 'bg-transparent border-dashed border-[var(--color-border)] hover:border-amber-500/50 text-[var(--color-text-muted)] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold truncate">
                          {effectiveOverrides[key] || m.name}
                        </span>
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
                        className={`text-[10px] tabular-nums truncate ${
                          isSelected
                            ? 'text-slate-900/80'
                            : hasData
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {hasData
                          ? cov?.recordCount
                            ? `${toPersianDigits(cov.recordCount)} روز`
                            : 'دارای داده'
                          : 'بدون داده'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ماتریس ۱۲ ماهه شمسی — حالت چند ماهه / بازه دلخواه */}
          {draftMode === 'custom' && canUseCustomMulti && (
            <div className="space-y-2.5">
              {/* سوئیچ داخلی بین بازه پیوسته و انتخاب چندماه دلخواه */}
              {onSelectRange && onToggleMonth && (
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCustomSubMode('range')}
                    className={`py-1 px-2 rounded-md font-bold flex items-center justify-center gap-1 cursor-pointer transition ${
                      customSubMode === 'range'
                        ? 'bg-emerald-600 text-white'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>بازه پیوسته (از / تا)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomSubMode('custom')}
                    className={`py-1 px-2 rounded-md font-bold flex items-center justify-center gap-1 cursor-pointer transition ${
                      customSubMode === 'custom'
                        ? 'bg-amber-600 text-white'
                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    <ListChecks className="w-3 h-3" />
                    <span>چند ماه دلخواه</span>
                  </button>
                </div>
              )}

              {customSubMode === 'range' ? (
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setRangePickTarget('start')}
                    className={`p-1.5 rounded-lg border text-right cursor-pointer transition ${
                      rangePickTarget === 'start'
                        ? 'bg-emerald-500/10 border-emerald-500 text-emerald-500'
                        : 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                    }`}
                  >
                    <span className="text-[10px] block opacity-80">از ماه:</span>
                    <span className="font-bold">
                      {rangeStartProp ? formatPeriodKeyLabel(rangeStartProp) : 'انتخاب...'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRangePickTarget('end')}
                    className={`p-1.5 rounded-lg border text-right cursor-pointer transition ${
                      rangePickTarget === 'end'
                        ? 'bg-emerald-500/10 border-emerald-500 text-emerald-500'
                        : 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                    }`}
                  >
                    <span className="text-[10px] block opacity-80">تا ماه:</span>
                    <span className="font-bold">
                      {rangeEndProp ? formatPeriodKeyLabel(rangeEndProp) : 'انتخاب...'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="text-[11px] text-[var(--color-text-muted)] bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                  <span>ماه‌های موردنظر را انتخاب کنید.</span>
                  <span className="font-bold text-amber-500 tabular-nums shrink-0">
                    {toPersianDigits(sortedCustomMonths.length)} ماه
                  </span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5">
                {JALALI_MONTHS.map((m) => {
                  const key = `${activeBrowsingYear}_${m.code}`;
                  const cov = effectiveCoverage[key];
                  const hasData = Boolean(cov?.hasData);
                  const numKey = Number(`${activeBrowsingYear}${m.code}`);

                  const isCustomChecked =
                    customSubMode === 'custom' && sortedCustomMonths.includes(key);
                  const isRangeEndpoint =
                    customSubMode === 'range' && (key === rangeStartProp || key === rangeEndProp);
                  const isInRange =
                    customSubMode === 'range' &&
                    rangeMinNum > 0 &&
                    rangeMaxNum > 0 &&
                    numKey > rangeMinNum &&
                    numKey < rangeMaxNum;

                  const isHighlighted = isCustomChecked || isRangeEndpoint;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handlePickMonthInCustom(key)}
                      title={formatPeriodKeyLabel(key, {
                        monthNameOverride: effectiveOverrides[key],
                      })}
                      className={`p-2 rounded-lg border text-right transition-colors cursor-pointer flex flex-col gap-0.5 ${
                        isHighlighted
                          ? customSubMode === 'range'
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-amber-500/20 text-amber-500 border-amber-500'
                          : isInRange
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                          : hasData
                          ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary)] text-[var(--color-text-primary)]'
                          : 'bg-transparent border-dashed border-[var(--color-border)] hover:border-amber-500/50 text-[var(--color-text-muted)] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold truncate">
                          {effectiveOverrides[key] || m.name}
                        </span>
                        {customSubMode === 'custom' ? (
                          <span
                            className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                              isCustomChecked
                                ? 'bg-amber-500 border-amber-500 text-white'
                                : 'border-[var(--color-border)]'
                            }`}
                          >
                            {isCustomChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                        ) : isRangeEndpoint ? (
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
                        className={`text-[10px] tabular-nums truncate ${
                          isHighlighted
                            ? customSubMode === 'range'
                              ? 'text-white/85'
                              : 'text-amber-500/90'
                            : hasData
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {hasData
                          ? cov?.recordCount
                            ? `${toPersianDigits(cov.recordCount)} روز`
                            : 'دارای داده'
                          : 'بدون داده'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* شبکه ۴ فصله */}
          {draftMode === 'seasonal' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--color-text-muted)]">
                <span>فصل‌های سال {toPersianDigits(activeBrowsingYear)}</span>
                <span>تجمیع فصلی</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {JALALI_SEASONS.map((seasonItem) => {
                  const monthsWithData = seasonItem.months.filter(
                    (mc) => effectiveCoverage[`${activeBrowsingYear}_${mc}`]?.hasData
                  );
                  const totalDays = monthsWithData.reduce(
                    (sum, mc) =>
                      sum + (effectiveCoverage[`${activeBrowsingYear}_${mc}`]?.recordCount || 0),
                    0
                  );
                  const hasData = monthsWithData.length > 0;
                  const isSelected =
                    mode === 'seasonal' &&
                    selectedSeasonYear === activeBrowsingYear &&
                    selectedSeason === seasonItem.id;

                  return (
                    <button
                      key={seasonItem.id}
                      type="button"
                      onClick={() => {
                        handleSelectSeasonal(activeBrowsingYear, seasonItem.id);
                        setIsOpen(false);
                      }}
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
                          {seasonItem.label} {toPersianDigits(activeBrowsingYear)}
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
                        {seasonItem.rangeLabel}
                      </span>
                      <span
                        className={`text-[10px] tabular-nums ${
                          isSelected
                            ? 'text-slate-950 font-bold'
                            : hasData
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {hasData
                          ? totalDays > 0
                            ? `${toPersianDigits(monthsWithData.length)} از ۳ ماه · ${toPersianDigits(totalDays)} روز`
                            : `${toPersianDigits(monthsWithData.length)} از ۳ ماه دارای داده`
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
                      onClick={() => {
                        handleSelectYearly(yr);
                        setIsOpen(false);
                      }}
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
                        className={`text-[11px] tabular-nums ${
                          isSelected
                            ? 'text-slate-900 font-bold'
                            : hasData
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--color-text-muted)]'
                        }`}
                      >
                        {hasData
                          ? stat.totalDays > 0
                            ? `${toPersianDigits(stat.monthsWithData)} ماه · ${toPersianDigits(stat.totalDays)} روز`
                            : `${toPersianDigits(stat.monthsWithData)} ماه`
                          : 'بدون داده'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* پاورقی پنل */}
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

            <div className="flex items-center gap-1.5">
              {effectiveLatestValid && (
                <button
                  type="button"
                  onClick={() => {
                    handleJumpLatest();
                    setIsOpen(false);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold text-[var(--color-primary)] hover:bg-[var(--color-primary-bg)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>
                    آخرین دوره (
                    {formatPeriodKeyLabel(effectiveLatestValid, {
                      monthNameOverride: effectiveOverrides[effectiveLatestValid],
                    })}
                    )
                  </span>
                </button>
              )}

              {draftMode === 'custom' && (
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="enms-button enms-button-primary text-[11px] px-2.5 py-1 flex items-center gap-1"
                >
                  <Check className="w-3 h-3" />
                  <span>تأیید</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PeriodSelector;
