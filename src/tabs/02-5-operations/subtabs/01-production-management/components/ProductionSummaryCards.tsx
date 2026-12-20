import React from 'react';
import { ProductionSummary, DepartmentFilterMode, ProductionTargets } from '../types';
import { toPersianDigits, formatPersianNumber } from '../../../../../utils/persianUtils';
import {
  TrendingDown,
  TrendingUp,
  Gauge,
  Cpu,
  Target,
  CheckCircle2,
  AlertTriangle,
  Pencil,
} from 'lucide-react';

interface ProductionSummaryCardsProps {
  summary: ProductionSummary;
  targets: ProductionTargets;
  revisionCode?: string;
  revisionLabel?: string;
  activeDept: DepartmentFilterMode;
  onSelectDept: (dept: DepartmentFilterMode) => void;
  onOpenTargetsModal?: () => void;
}

interface VarianceEvaluation {
  hasValue: boolean;
  isCompliant: boolean;
  delta: number;
  pct: number;
}

function evaluateMetricVariance(
  actual: number,
  target: number,
  direction: 'lower-is-better' | 'higher-is-better',
  periodHasData: boolean
): VarianceEvaluation {
  if (!periodHasData || !Number.isFinite(actual) || actual <= 0 || !Number.isFinite(target) || target <= 0) {
    return { hasValue: false, isCompliant: false, delta: 0, pct: 0 };
  }
  const delta = actual - target;
  const pct = (delta / target) * 100;
  const isCompliant = direction === 'lower-is-better' ? actual <= target : actual >= target;
  return { hasValue: true, isCompliant, delta, pct };
}

function formatSignedPersian(val: number, digits = 1): string {
  const fixed = Math.abs(val).toFixed(digits);
  if (Math.abs(val) < Math.pow(10, -digits) / 2) {
    return toPersianDigits((0).toFixed(digits));
  }
  const sign = val > 0 ? '+' : '-';
  return `${sign}${toPersianDigits(fixed)}`;
}

export const ProductionSummaryCards: React.FC<ProductionSummaryCardsProps> = ({
  summary,
  targets,
  revisionCode,
  revisionLabel,
  activeDept,
  onSelectDept,
  onOpenTargetsModal,
}) => {
  const hasData = summary.hasData;

  const kilnEffEval = evaluateMetricVariance(
    summary.avgKilnEfficiencyPct || 0,
    targets.kilnEfficiencyPct,
    'higher-is-better',
    hasData
  );
  const millEffEval = evaluateMetricVariance(
    summary.avgMillEfficiencyPct || 0,
    targets.millEfficiencyPct,
    'higher-is-better',
    hasData
  );
  const thermalEval = evaluateMetricVariance(
    summary.avgSecThermalKcalKg,
    targets.kilnThermal,
    'lower-is-better',
    hasData
  );
  const electricalEval = evaluateMetricVariance(
    summary.avgSecElectricalKwhTon,
    targets.totalElectricSec,
    'lower-is-better',
    hasData
  );

  const mapKpiToDept = (id: string): DepartmentFilterMode => {
    if (id === 'crusher') return 'crusher';
    if (id === 'rawMill') return 'rawMill';
    if (id === 'kilnElec' || id === 'kilnThermal') return 'kiln';
    if (id === 'cementMill') return 'cementMill';
    return 'all';
  };

  return (
    <div className="space-y-4 mt-4" dir="rtl">
      {/* ردیف اول: شاخص‌های کلان تولید، راندمان و SEC کل کارخانه */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {/* کلینکر */}
        <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex flex-col justify-between">
          <span className="text-[11px] text-[var(--color-text-muted)] block">مجموع کلینکر</span>
          <div className="text-base font-bold font-mono tabular-nums text-amber-500 mt-1">
            {toPersianDigits(formatPersianNumber(hasData ? summary.totalClinkerTon : 0))}
            <span className="text-[10px] text-[var(--color-text-muted)] mr-1 font-sans">تن</span>
          </div>
          <div className="text-[10px] text-[var(--color-text-muted)] mt-1 font-mono tabular-nums">
            {hasData
              ? `میانگین: ${toPersianDigits(formatPersianNumber(summary.avgClinkerPerDay))} تن/روز`
              : 'بدون داده ثبت‌شده'}
          </div>
        </div>

        {/* سیمان */}
        <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex flex-col justify-between">
          <span className="text-[11px] text-[var(--color-text-muted)] block">مجموع تولید سیمان</span>
          <div className="text-base font-bold font-mono tabular-nums text-cyan-500 mt-1">
            {toPersianDigits(formatPersianNumber(hasData ? summary.totalCementTon : 0))}
            <span className="text-[10px] text-[var(--color-text-muted)] mr-1 font-sans">تن</span>
          </div>
          <div className="text-[10px] text-[var(--color-text-muted)] font-mono tabular-nums mt-1">
            {hasData && summary.clinkerToCementFactor > 0
              ? `ضریب کلینکر/سیمان: ${toPersianDigits((summary.clinkerToCementFactor * 100).toFixed(1))}٪`
              : 'ضریب کلینکر/سیمان: —'}
          </div>
        </div>

        {/* خوراک کوره */}
        <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex flex-col justify-between">
          <span className="text-[11px] text-[var(--color-text-muted)] block">خوراک مصرفی کوره</span>
          <div className="text-base font-bold font-mono tabular-nums text-purple-500 mt-1">
            {toPersianDigits(formatPersianNumber(hasData ? summary.totalKilnFeedTon : 0))}
            <span className="text-[10px] text-[var(--color-text-muted)] mr-1 font-sans">تن</span>
          </div>
          <div className="text-[10px] text-[var(--color-text-muted)] font-mono tabular-nums mt-1">
            {hasData && summary.feedToClinkerFactor > 0
              ? `ضریب خوراک/کلینکر: ${toPersianDigits(summary.feedToClinkerFactor.toFixed(2))}`
              : 'ضریب خوراک/کلینکر: —'}
          </div>
        </div>

        {/* روزهای فعال کاری */}
        <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex flex-col justify-between">
          <span className="text-[11px] text-[var(--color-text-muted)] block">روزهای فعال کاری</span>
          <div className="text-base font-bold font-mono tabular-nums text-emerald-500 mt-1">
            {toPersianDigits(hasData ? summary.operatingDays : 0)}
            <span className="text-[10px] text-[var(--color-text-muted)] mr-1 font-sans">روز</span>
          </div>
          <div
            className={`text-[10px] mt-1 ${
              hasData ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--color-text-muted)]'
            }`}
          >
            {hasData
              ? `از ${toPersianDigits(summary.recordedDaysCount)} روز ثبت‌شده`
              : 'بدون داده ثبت‌شده'}
          </div>
        </div>

        {/* راندمان کوره (افزایشی: هرچه بالاتر بهتر) */}
        <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-[var(--color-text-muted)] truncate">راندمان کوره</span>
            <Gauge className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-1 mt-1">
            <div className="text-base font-bold font-mono tabular-nums text-[var(--color-text-primary)]">
              {kilnEffEval.hasValue
                ? `${toPersianDigits((summary.avgKilnEfficiencyPct || 0).toFixed(1))}٪`
                : '—'}
            </div>
            <button
              type="button"
              onClick={onOpenTargetsModal}
              disabled={!onOpenTargetsModal}
              className="inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums text-[var(--color-primary)] hover:underline cursor-pointer disabled:cursor-default"
              title="ویرایش هدف راندمان کوره در مدیریت نسخه‌های اهداف"
            >
              <span>هدف ≥{toPersianDigits(targets.kilnEfficiencyPct)}٪</span>
              {onOpenTargetsModal && <Pencil className="w-2.5 h-2.5 opacity-75" />}
            </button>
          </div>
          <div
            className={`text-[10px] mt-1 flex items-center gap-1 font-mono tabular-nums ${
              !kilnEffEval.hasValue
                ? 'text-[var(--color-text-muted)] font-sans'
                : kilnEffEval.isCompliant
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {kilnEffEval.hasValue ? (
              <>
                {kilnEffEval.isCompliant ? (
                  <TrendingUp className="w-3 h-3 shrink-0" />
                ) : (
                  <TrendingDown className="w-3 h-3 shrink-0" />
                )}
                <span dir="ltr">{formatSignedPersian(kilnEffEval.delta, 1)}</span>
                <span>({formatSignedPersian(kilnEffEval.pct, 1)}٪)</span>
                <span className="font-sans">{kilnEffEval.isCompliant ? 'مطلوب' : 'کسری'}</span>
              </>
            ) : (
              <span>بدون داده ثبت‌شده</span>
            )}
          </div>
        </div>

        {/* راندمان آسیاب (افزایشی: هرچه بالاتر بهتر) */}
        <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-[var(--color-text-muted)] truncate">راندمان آسیاب</span>
            <Cpu className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-1 mt-1">
            <div className="text-base font-bold font-mono tabular-nums text-[var(--color-text-primary)]">
              {millEffEval.hasValue
                ? `${toPersianDigits((summary.avgMillEfficiencyPct || 0).toFixed(1))}٪`
                : '—'}
            </div>
            <button
              type="button"
              onClick={onOpenTargetsModal}
              disabled={!onOpenTargetsModal}
              className="inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums text-[var(--color-primary)] hover:underline cursor-pointer disabled:cursor-default"
              title="ویرایش هدف راندمان آسیاب در مدیریت نسخه‌های اهداف"
            >
              <span>هدف ≥{toPersianDigits(targets.millEfficiencyPct)}٪</span>
              {onOpenTargetsModal && <Pencil className="w-2.5 h-2.5 opacity-75" />}
            </button>
          </div>
          <div
            className={`text-[10px] mt-1 flex items-center gap-1 font-mono tabular-nums ${
              !millEffEval.hasValue
                ? 'text-[var(--color-text-muted)] font-sans'
                : millEffEval.isCompliant
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {millEffEval.hasValue ? (
              <>
                {millEffEval.isCompliant ? (
                  <TrendingUp className="w-3 h-3 shrink-0" />
                ) : (
                  <TrendingDown className="w-3 h-3 shrink-0" />
                )}
                <span dir="ltr">{formatSignedPersian(millEffEval.delta, 1)}</span>
                <span>({formatSignedPersian(millEffEval.pct, 1)}٪)</span>
                <span className="font-sans">{millEffEval.isCompliant ? 'مطلوب' : 'کسری'}</span>
              </>
            ) : (
              <span>بدون داده ثبت‌شده</span>
            )}
          </div>
        </div>

        {/* SEC حرارتی کل (کاهشی: هرچه پایین‌تر بهتر) */}
        <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-[var(--color-text-muted)] truncate">SEC حرارتی کل</span>
            <button
              type="button"
              onClick={onOpenTargetsModal}
              disabled={!onOpenTargetsModal}
              className="inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums text-[var(--color-primary)] hover:underline cursor-pointer disabled:cursor-default"
              title="ویرایش هدف SEC حرارتی در مدیریت نسخه‌های اهداف"
            >
              <span>≤{toPersianDigits(targets.kilnThermal)}</span>
              {onOpenTargetsModal && <Pencil className="w-2.5 h-2.5 opacity-75" />}
            </button>
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-amber-500 mt-1">
            {toPersianDigits(formatPersianNumber(hasData ? summary.avgSecThermalKcalKg : 0))}
            <span className="text-[10px] text-[var(--color-text-muted)] mr-1 font-sans">kcal/kg</span>
          </div>
          <div
            className={`text-[10px] mt-1 flex items-center gap-1 font-mono tabular-nums ${
              !thermalEval.hasValue
                ? 'text-[var(--color-text-muted)] font-sans'
                : thermalEval.isCompliant
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {thermalEval.hasValue ? (
              <>
                {thermalEval.isCompliant ? (
                  <TrendingDown className="w-3 h-3 shrink-0" />
                ) : (
                  <TrendingUp className="w-3 h-3 shrink-0" />
                )}
                <span dir="ltr">{formatSignedPersian(thermalEval.delta, 1)}</span>
                <span>({formatSignedPersian(thermalEval.pct, 1)}٪)</span>
                <span className="font-sans">{thermalEval.isCompliant ? 'بهبود' : 'انحراف'}</span>
              </>
            ) : (
              <span>بدون داده ثبت‌شده</span>
            )}
          </div>
        </div>

        {/* SEC برق کل (کاهشی: هرچه پایین‌تر بهتر) */}
        <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] text-[var(--color-text-muted)] truncate">SEC برق کل</span>
            <button
              type="button"
              onClick={onOpenTargetsModal}
              disabled={!onOpenTargetsModal}
              className="inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums text-[var(--color-primary)] hover:underline cursor-pointer disabled:cursor-default"
              title="ویرایش هدف SEC برق کل در مدیریت نسخه‌های اهداف"
            >
              <span>≤{toPersianDigits(targets.totalElectricSec)}</span>
              {onOpenTargetsModal && <Pencil className="w-2.5 h-2.5 opacity-75" />}
            </button>
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-purple-500 mt-1">
            {toPersianDigits(formatPersianNumber(hasData ? summary.avgSecElectricalKwhTon : 0))}
            <span className="text-[10px] text-[var(--color-text-muted)] mr-1 font-sans">kWh/t</span>
          </div>
          <div
            className={`text-[10px] mt-1 flex items-center gap-1 font-mono tabular-nums ${
              !electricalEval.hasValue
                ? 'text-[var(--color-text-muted)] font-sans'
                : electricalEval.isCompliant
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {electricalEval.hasValue ? (
              <>
                {electricalEval.isCompliant ? (
                  <TrendingDown className="w-3 h-3 shrink-0" />
                ) : (
                  <TrendingUp className="w-3 h-3 shrink-0" />
                )}
                <span dir="ltr">{formatSignedPersian(electricalEval.delta, 1)}</span>
                <span>({formatSignedPersian(electricalEval.pct, 1)}٪)</span>
                <span className="font-sans">{electricalEval.isCompliant ? 'بهبود' : 'انحراف'}</span>
              </>
            ) : (
              <span>بدون داده ثبت‌شده</span>
            )}
          </div>
        </div>
      </div>

      {/* ردیف دوم: پایش شاخص‌های عملکرد انرژی (SEC) تفکیکی واحدهای عملیاتی در برابر هدف معتبر دوره */}
      <div className="pt-3 border-t border-[var(--color-border)]">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-2.5">
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <Target className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
            <span className="font-bold text-[var(--color-text-primary)]">
              شاخص‌های عملکرد انرژی (SEC) تفکیکی واحدها در مقایسه با هدف معتبر دوره
            </span>
            {revisionLabel && (
              <>
                <span className="text-[var(--color-text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] font-mono text-[var(--color-primary)] font-semibold">
                  {revisionLabel}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-[10px] text-[var(--color-text-muted)]">
              برای فیلتر جزئیات واحد، روی کارت کلیک کنید
            </span>
            {onOpenTargetsModal && (
              <button
                type="button"
                onClick={onOpenTargetsModal}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-primary)] hover:underline cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3 h-3" />
                <span>ویرایش و آرشیو اهداف</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {summary.departmentalKpis.map((kpi) => {
            const deptTarget = mapKpiToDept(kpi.id);
            const isSelected = activeDept === deptTarget;
            const hasKpiData = hasData && kpi.actualValue > 0;

            return (
              <div
                key={kpi.id}
                onClick={() => onSelectDept(isSelected ? 'all' : deptTarget)}
                className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-[var(--color-primary-bg)] border-[var(--color-primary)] shadow-sm'
                    : 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary-border)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-[var(--color-text-primary)] truncate">
                    {kpi.title}
                  </span>
                  {hasKpiData ? (
                    kpi.isCompliant ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-label="منطبق با هدف" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" aria-label="انحراف از هدف" />
                    )
                  ) : null}
                </div>

                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-lg font-bold font-mono tabular-nums text-[var(--color-text-primary)]">
                      {!hasData
                        ? toPersianDigits('0')
                        : hasKpiData
                        ? toPersianDigits(kpi.actualValue.toFixed(2))
                        : '—'}
                    </span>
                    <span className="text-[10px] text-[var(--color-text-muted)] mr-1 font-mono">
                      {kpi.unit}
                    </span>
                  </div>

                  <div className="text-left">
                    <span className="text-[10px] text-[var(--color-text-muted)] block">
                      هدف {revisionCode ? `(${revisionCode})` : 'دوره'}:
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        if (!onOpenTargetsModal) return;
                        e.stopPropagation();
                        onOpenTargetsModal();
                      }}
                      disabled={!onOpenTargetsModal}
                      className="inline-flex items-center gap-1 text-xs font-bold font-mono tabular-nums text-[var(--color-primary)] hover:underline cursor-pointer disabled:cursor-default"
                      title="ثبت بازنگری جدید برای اهداف SEC"
                    >
                      <span>{toPersianDigits(kpi.targetValue.toFixed(2))}</span>
                      {onOpenTargetsModal && <Pencil className="w-2.5 h-2.5 opacity-75" />}
                    </button>
                  </div>
                </div>

                <div className="mt-2 pt-1.5 border-t border-[var(--color-border)] flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-[var(--color-text-muted)] font-mono tabular-nums truncate">
                    تولید: {toPersianDigits(formatPersianNumber(Math.round(hasData ? kpi.totalProductionTon : 0)))} تن
                  </span>

                  {hasKpiData ? (
                    <span
                      className={`font-mono tabular-nums font-bold whitespace-nowrap ${
                        kpi.isCompliant
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      <span dir="ltr">{formatSignedPersian(kpi.varianceValue, 2)}</span>
                      <span className="mx-1 opacity-60" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        {formatSignedPersian(kpi.variancePct, 1)}٪{' '}
                        {kpi.isCompliant ? 'بهبود' : 'انحراف'}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[var(--color-text-muted)] whitespace-nowrap">
                      {hasData ? 'بدون کنتور تفکیکی' : 'بدون داده ثبت‌شده'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};