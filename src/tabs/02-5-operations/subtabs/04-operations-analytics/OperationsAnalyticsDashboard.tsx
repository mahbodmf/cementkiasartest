import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Sparkles, Activity, AlertTriangle } from 'lucide-react';
import { OperationsAnalyticsDashboardProps } from './types';
import { useOperationsData } from './hooks/useOperationsData';
import {
  OperationsSummaryCards,
  OperationsAiPanel,
  OperationsMassBalance,
  OperationsParetoAnalysis,
  OperationsSpcCharts,
  OperationsDailyTable,
} from './components';
import {
  PeriodSelector,
  PeriodSelectorProps,
  CustomSelectionSubMode,
} from '../../../../components/common/PeriodSelector';
import { usePeriod } from '../../../../context/PeriodContext';
import {
  JalaliSeasonId,
  formatPeriodKeyLabel,
  makePeriodKey,
  parsePeriodKey,
  sortPeriodKeys,
  toPersianDigits,
} from '../../../../services/calendar';

function expandJalaliMonthRange(startKey: string, endKey: string): string[] {
  const s = parsePeriodKey(startKey);
  const e = parsePeriodKey(endKey);
  if (!s || !e) return sortPeriodKeys([startKey, endKey].filter(Boolean));

  const startTotal = s.year * 12 + (s.month - 1);
  const endTotal = e.year * 12 + (e.month - 1);
  const minTotal = Math.min(startTotal, endTotal);
  const maxTotal = Math.max(startTotal, endTotal);

  const keys: string[] = [];
  for (let t = minTotal; t <= maxTotal; t += 1) {
    const year = Math.floor(t / 12);
    const month = (t % 12) + 1;
    keys.push(makePeriodKey(year, month));
  }
  return keys;
}

export const OperationsAnalyticsDashboard: React.FC<OperationsAnalyticsDashboardProps> = ({
  externalPeriodKey,
}) => {
  const ctx = usePeriod();

  // وضعیت انتخاب چندماهه / بازه دلخواه (همگام‌سازی‌شده با تقویم بالای صفحه)
  const [isCustomMultiActive, setIsCustomMultiActive] = useState(false);
  const [customSubMode, setCustomSubMode] = useState<CustomSelectionSubMode>('range');
  const [rangeStart, setRangeStart] = useState<string>('');
  const [rangeEnd, setRangeEnd] = useState<string>('');
  const [customSelectedMonths, setCustomSelectedMonths] = useState<string[]>([]);

  // همگام‌سازی با تغییر دوره در نوار تقویم بالای صفحه
  useEffect(() => {
    setIsCustomMultiActive(false);
  }, [
    ctx.mode,
    ctx.selectedMonthKey,
    ctx.selectedSeasonYear,
    ctx.selectedSeason,
    ctx.selectedYear,
  ]);

  // محاسبه کلیدهای فعال بر اساس حالت انتخابی (یکپارچه بین کارت‌ها، هوش مصنوعی، موازنه، پارتو، SPC، جدول و اکسل)
  const effectiveActiveKeys = useMemo(() => {
    if (isCustomMultiActive) {
      if (customSubMode === 'custom') {
        const sorted = sortPeriodKeys(customSelectedMonths);
        if (sorted.length > 0) return sorted;
      }
      if (rangeStart && rangeEnd) {
        return expandJalaliMonthRange(rangeStart, rangeEnd);
      }
    }
    if (ctx.activeCalendarKeys.length > 0) {
      return sortPeriodKeys(ctx.activeCalendarKeys);
    }
    const fallback = externalPeriodKey || ctx.selectedMonthKey;
    return fallback ? [fallback] : [];
  }, [
    isCustomMultiActive,
    customSubMode,
    customSelectedMonths,
    rangeStart,
    rangeEnd,
    ctx.activeCalendarKeys,
    ctx.selectedMonthKey,
    externalPeriodKey,
  ]);

  const primaryMonthKey = useMemo(() => {
    if (effectiveActiveKeys.length > 0) {
      return effectiveActiveKeys[effectiveActiveKeys.length - 1];
    }
    return ctx.selectedMonthKey || externalPeriodKey || '';
  }, [effectiveActiveKeys, ctx.selectedMonthKey, externalPeriodKey]);

  // برچسب دوره موقت قبل از دریافت monthNameOverrides از هوک
  const draftPeriodLabel = useMemo(() => {
    if (!isCustomMultiActive) {
      return ctx.activePeriodLabel;
    }
    if (customSubMode === 'custom') {
      const sorted = sortPeriodKeys(customSelectedMonths);
      if (sorted.length === 1) {
        return formatPeriodKeyLabel(sorted[0], {
          monthNameOverride: ctx.monthNameOverrides[sorted[0]],
        });
      }
      if (sorted.length > 1) {
        return `${toPersianDigits(sorted.length)} ماه انتخابی`;
      }
    }
    if (rangeStart && rangeEnd) {
      const sLabel = formatPeriodKeyLabel(rangeStart, {
        monthNameOverride: ctx.monthNameOverrides[rangeStart],
      });
      const eLabel = formatPeriodKeyLabel(rangeEnd, {
        monthNameOverride: ctx.monthNameOverrides[rangeEnd],
      });
      return rangeStart === rangeEnd ? sLabel : `${sLabel} تا ${eLabel}`;
    }
    return 'انتخاب چند ماهه';
  }, [
    isCustomMultiActive,
    ctx.activePeriodLabel,
    ctx.monthNameOverrides,
    customSubMode,
    customSelectedMonths,
    rangeStart,
    rangeEnd,
  ]);

  const {
    availablePeriods,
    periodCoverage,
    monthNameOverrides,
    isLoading,
    loadErrors,
    integratedDailyRecords,
    analyticsSummary,
    paretoStopCauses,
    handleExportExcel,
    handleGenerateAiDiagnostic,
    isAiLoading,
    aiAnalysis,
  } = useOperationsData({
    externalPeriodKey: primaryMonthKey,
    activePeriodKeys: effectiveActiveKeys,
    activePeriodLabel: draftPeriodLabel,
  });

  const mergedMonthNameOverrides = useMemo(
    () => ({ ...ctx.monthNameOverrides, ...monthNameOverrides }),
    [ctx.monthNameOverrides, monthNameOverrides]
  );

  const mergedAvailableYears = useMemo(() => {
    const years = new Set<string>(ctx.availableYears);
    availablePeriods.forEach((k) => {
      const p = parsePeriodKey(k);
      if (p) years.add(p.yearStr);
    });
    return Array.from(years).filter(Boolean).sort();
  }, [ctx.availableYears, availablePeriods]);

  const effectivePeriodLabel = useMemo(() => {
    if (!isCustomMultiActive) {
      return ctx.activePeriodLabel;
    }
    if (customSubMode === 'custom') {
      const sorted = sortPeriodKeys(customSelectedMonths);
      if (sorted.length === 1) {
        return formatPeriodKeyLabel(sorted[0], {
          monthNameOverride: mergedMonthNameOverrides[sorted[0]],
        });
      }
      if (sorted.length > 1) {
        return `${toPersianDigits(sorted.length)} ماه انتخابی`;
      }
    }
    if (rangeStart && rangeEnd) {
      const sLabel = formatPeriodKeyLabel(rangeStart, {
        monthNameOverride: mergedMonthNameOverrides[rangeStart],
      });
      const eLabel = formatPeriodKeyLabel(rangeEnd, {
        monthNameOverride: mergedMonthNameOverrides[rangeEnd],
      });
      return rangeStart === rangeEnd ? sLabel : `${sLabel} تا ${eLabel}`;
    }
    return 'انتخاب چند ماهه';
  }, [
    isCustomMultiActive,
    ctx.activePeriodLabel,
    mergedMonthNameOverrides,
    customSubMode,
    customSelectedMonths,
    rangeStart,
    rangeEnd,
  ]);

  const handleSelectMonthly = useCallback(
    (periodKey: string) => {
      setIsCustomMultiActive(false);
      ctx.selectMonthly(periodKey);
    },
    [ctx]
  );

  const handleSelectSeasonal = useCallback(
    (year: string, seasonId: JalaliSeasonId | string) => {
      setIsCustomMultiActive(false);
      ctx.selectSeasonal(year, seasonId);
    },
    [ctx]
  );

  const handleSelectYearly = useCallback(
    (year: string) => {
      setIsCustomMultiActive(false);
      ctx.selectYearly(year);
    },
    [ctx]
  );

  const handleJumpToLatest = useCallback(() => {
    setIsCustomMultiActive(false);
    const valid = availablePeriods.filter((k) => periodCoverage[k]?.hasData);
    const latest =
      valid.length > 0 ? valid[valid.length - 1] : ctx.latestValidPeriod;
    if (latest) {
      ctx.selectMonthly(latest);
    } else {
      ctx.jumpToLatest();
    }
  }, [availablePeriods, periodCoverage, ctx]);

  const handleActivateCustom = useCallback(() => {
    const seedKeys = sortPeriodKeys(
      effectiveActiveKeys.length > 0
        ? effectiveActiveKeys
        : availablePeriods.length > 0
        ? [availablePeriods[availablePeriods.length - 1]]
        : []
    );
    if (seedKeys.length > 0) {
      setRangeStart((prev) => prev || seedKeys[0]);
      setRangeEnd((prev) => prev || seedKeys[seedKeys.length - 1]);
      setCustomSelectedMonths((prev) => (prev.length > 0 ? prev : seedKeys));
    }
    setIsCustomMultiActive(true);
  }, [effectiveActiveKeys, availablePeriods]);

  const handleSelectRange = useCallback((startKey: string, endKey: string) => {
    const sorted = sortPeriodKeys([startKey, endKey]);
    const nextStart = sorted[0] || startKey;
    const nextEnd = sorted[sorted.length - 1] || endKey;
    setRangeStart(nextStart);
    setRangeEnd(nextEnd);
    setCustomSubMode('range');
    setIsCustomMultiActive(true);
  }, []);

  const handleToggleMonth = useCallback(
    (periodKey: string) => {
      setCustomSelectedMonths((prev) => {
        const base = prev.length > 0 ? prev : effectiveActiveKeys;
        if (base.includes(periodKey)) {
          if (base.length <= 1) return sortPeriodKeys(base);
          return sortPeriodKeys(base.filter((k) => k !== periodKey));
        }
        return sortPeriodKeys([...base, periodKey]);
      });
      setCustomSubMode('custom');
      setIsCustomMultiActive(true);
    },
    [effectiveActiveKeys]
  );

  const handleSwitchBackToSingle = useCallback(() => {
    setIsCustomMultiActive(false);
    const target = primaryMonthKey || ctx.latestValidPeriod;
    if (target) {
      ctx.selectMonthly(target);
    }
  }, [primaryMonthKey, ctx]);

  const sharedPeriodSelectorProps = useMemo<PeriodSelectorProps>(
    () => ({
      mode: isCustomMultiActive ? 'custom' : ctx.mode,
      value: ctx.selectedMonthKey,
      seasonYear: ctx.selectedSeasonYear,
      season: ctx.selectedSeason,
      year: ctx.selectedYear,
      availableKeys: availablePeriods.length > 0 ? availablePeriods : ctx.availableMonthKeys,
      availableYears: mergedAvailableYears,
      periodCoverage: Object.keys(periodCoverage).length > 0 ? periodCoverage : ctx.periodCoverage,
      monthNameOverrides: mergedMonthNameOverrides,
      latestValidPeriod:
        availablePeriods.filter((k) => periodCoverage[k]?.hasData).slice(-1)[0] ||
        ctx.latestValidPeriod,
      onSelectMonthly: handleSelectMonthly,
      onSelectSeasonal: handleSelectSeasonal,
      onSelectYearly: handleSelectYearly,
      onJumpToLatest: handleJumpToLatest,
      allowCustomMulti: true,
      customSubMode,
      selectedMonths: customSelectedMonths,
      rangeStart,
      rangeEnd,
      onToggleMonth: handleToggleMonth,
      onSelectRange: handleSelectRange,
      onCustomSubModeChange: setCustomSubMode,
      onActivateCustom: handleActivateCustom,
      activeLabelOverride: isCustomMultiActive ? effectivePeriodLabel : undefined,
      showStepButtons: true,
    }),
    [
      isCustomMultiActive,
      ctx.mode,
      ctx.selectedMonthKey,
      ctx.selectedSeasonYear,
      ctx.selectedSeason,
      ctx.selectedYear,
      ctx.availableMonthKeys,
      ctx.periodCoverage,
      ctx.latestValidPeriod,
      availablePeriods,
      mergedAvailableYears,
      periodCoverage,
      mergedMonthNameOverrides,
      handleSelectMonthly,
      handleSelectSeasonal,
      handleSelectYearly,
      handleJumpToLatest,
      customSubMode,
      customSelectedMonths,
      rangeStart,
      rangeEnd,
      handleToggleMonth,
      handleSelectRange,
      handleActivateCustom,
      effectivePeriodLabel,
    ]
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px] text-[var(--color-text-muted)] gap-2">
        <div className="w-5 h-5 border-2 border-[var(--color-primary)] border-t-transparent rounded-full animate-spin" />
        <span>در حال تجمیع و پردازش داده‌های چندگانه عملیات...</span>
      </div>
    );
  }

  return (
    <div className="w-full space-y-5 animate-fadeIn" dir="rtl">
      {/* سربرگ داشبورد، تقویم یکپارچه و دکمه‌های کنترل */}
      <div className="enms-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[var(--color-text-primary)] flex items-center gap-2">
            <Activity className="w-5 h-5 text-[var(--color-primary)]" />
            <span>داشبورد جامع هوش و تحلیل داده‌های عملیات (EnMS Data Fusion & OEE)</span>
          </h2>
          <p className="text-xs text-[var(--color-text-muted)] mt-1">
            ممیزی تقاطعی خطوط تولید، پایش توقفات، تراز جرم و مقایسه پیوسته با معیارهای پذیرش استاندارد
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PeriodSelector {...sharedPeriodSelectorProps} align="end" />

          <button
            type="button"
            onClick={handleGenerateAiDiagnostic}
            disabled={isAiLoading}
            className="enms-button enms-button-secondary text-xs flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--color-warning)]" />
            <span>{isAiLoading ? 'در حال ممیزی...' : 'گزارش تشخیصی AI'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="enms-button enms-button-primary text-xs flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>اکسل تجمیعی</span>
          </button>
        </div>
      </div>

      {loadErrors.length > 0 && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{loadErrors.join(' | ')}</span>
        </div>
      )}

      <OperationsSummaryCards
        summary={analyticsSummary}
        dailyRecords={integratedDailyRecords}
        externalPeriodKey={primaryMonthKey}
      />

      <OperationsAiPanel aiResponse={aiAnalysis} isLoading={isAiLoading} />

      <div className="w-full">
        <OperationsMassBalance
          summary={analyticsSummary}
          records={integratedDailyRecords}
          externalPeriodKey={primaryMonthKey}
          activePeriodKeys={effectiveActiveKeys}
          activePeriodLabel={effectivePeriodLabel}
          isCustomMultiActive={isCustomMultiActive}
          customSubMode={customSubMode}
          selectedMonths={customSelectedMonths}
          onToggleMonth={handleToggleMonth}
          onResetToSingle={handleSwitchBackToSingle}
          periodSelectorProps={sharedPeriodSelectorProps}
          monthNameOverrides={mergedMonthNameOverrides}
          loadErrors={loadErrors}
        />
      </div>

      <div className="w-full">
        <OperationsParetoAnalysis paretoCauses={paretoStopCauses} />
      </div>

      <OperationsSpcCharts records={integratedDailyRecords} />

      <OperationsDailyTable records={integratedDailyRecords} />
    </div>
  );
};

export default OperationsAnalyticsDashboard;