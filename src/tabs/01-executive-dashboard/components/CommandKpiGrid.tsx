import React from 'react';
import {
  Activity,
  ArrowLeft,
  Flame,
  Gauge,
  TrendingDown,
  Truck,
  Zap,
} from 'lucide-react';
import {
  DashboardDrillDownTarget,
  ExecutiveCommandData,
} from '../hooks/useExecutiveCommandData';
import { formatPersianNumber, toPersianDigits } from '../../../utils/persianUtils';

interface CommandKpiGridProps {
  data: ExecutiveCommandData;
  onNavigate?: (target: DashboardDrillDownTarget) => void;
}

type StatusKind = 'no-data' | 'good' | 'warning' | 'critical';

function statusClasses(status: StatusKind): string {
  switch (status) {
    case 'critical':
      return 'border-rose-500/40 hover:border-rose-500/70';
    case 'warning':
      return 'border-amber-500/40 hover:border-amber-500/70';
    case 'good':
      return 'border-emerald-500/35 hover:border-emerald-500/70';
    default:
      return 'border-[var(--color-border)] hover:border-[var(--color-border-strong)]';
  }
}

function deltaBadgeClasses(isWorse: boolean, isGood: boolean): string {
  if (isWorse) return 'bg-rose-500/12 text-rose-500 border-rose-500/30';
  if (isGood) return 'bg-emerald-500/12 text-emerald-500 border-emerald-500/30';
  return 'bg-[var(--color-bg-card-subtle)] text-[var(--color-text-muted)] border-[var(--color-border)]';
}

export const CommandKpiGrid: React.FC<CommandKpiGridProps> = ({ data, onNavigate }) => {
  const { secThermal, secElectrical, cusum, kilnOperations, depotDispatch } = data.kpis;

  const formatSigned = (num: number, decimals = 1): string => {
    const sign = num > 0 ? '+' : num < 0 ? '−' : '';
    return `${sign}${formatPersianNumber(Math.abs(num), decimals)}`;
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
      {/* ۱. مصرف ویژه حرارتی نسبت به هدف */}
      <button
        type="button"
        onClick={() => onNavigate?.({ mainTab: '04-energy-performance', subTab: 'enpis' })}
        className={`enms-card p-3.5 text-right flex flex-col justify-between gap-2.5 transition-all cursor-pointer group ${statusClasses(secThermal.status)}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
            مصرف ویژه حرارتی (SEC)
          </span>
          <Flame className="w-4 h-4 text-amber-500 shrink-0" />
        </div>

        <div>
          {secThermal.actual !== null ? (
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-black font-mono text-[var(--color-text-primary)]">
                {formatPersianNumber(secThermal.actual, 1)}
              </span>
              <span className="text-[10px] text-[var(--color-text-muted)] font-mono">
                {secThermal.unit}
              </span>
            </div>
          ) : (
            <div className="text-sm font-bold text-[var(--color-text-muted)]">بدون داده</div>
          )}

          <div className="text-[10px] text-[var(--color-text-muted)] mt-1 font-mono">
            هدف خط مبنا:{' '}
            {secThermal.target !== null
              ? `${formatPersianNumber(secThermal.target, 0)} ${secThermal.unit}`
              : 'نامشخص'}
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--color-border-subtle)]">
          {secThermal.delta !== null && secThermal.deltaPct !== null ? (
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono ${deltaBadgeClasses(
                secThermal.delta > 0,
                secThermal.delta <= 0
              )}`}
            >
              {formatSigned(secThermal.delta, 1)} ({formatSigned(secThermal.deltaPct, 1)}٪)
            </span>
          ) : (
            <span className="text-[10px] text-[var(--color-text-muted)]">بدون مقایسه</span>
          )}
          <ArrowLeft className="w-3.5 h-3.5 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors" />
        </div>
      </button>

      {/* ۲. مصرف ویژه الکتریکی نسبت به هدف */}
      <button
        type="button"
        onClick={() => onNavigate?.({ mainTab: '04-energy-performance', subTab: 'enpis' })}
        className={`enms-card p-3.5 text-right flex flex-col justify-between gap-2.5 transition-all cursor-pointer group ${statusClasses(secElectrical.status)}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
            مصرف ویژه الکتریکی (SEC)
          </span>
          <Zap className="w-4 h-4 text-emerald-500 shrink-0" />
        </div>

        <div>
          {secElectrical.actual !== null ? (
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-black font-mono text-[var(--color-text-primary)]">
                {formatPersianNumber(secElectrical.actual, 1)}
              </span>
              <span className="text-[10px] text-[var(--color-text-muted)] font-mono">
                {secElectrical.unit}
              </span>
            </div>
          ) : (
            <div className="text-sm font-bold text-[var(--color-text-muted)]">بدون داده</div>
          )}

          <div className="text-[10px] text-[var(--color-text-muted)] mt-1 font-mono">
            هدف خط مبنا:{' '}
            {secElectrical.target !== null
              ? `${formatPersianNumber(secElectrical.target, 0)} ${secElectrical.unit}`
              : 'نامشخص'}
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--color-border-subtle)]">
          {secElectrical.delta !== null && secElectrical.deltaPct !== null ? (
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono ${deltaBadgeClasses(
                secElectrical.delta > 0,
                secElectrical.delta <= 0
              )}`}
            >
              {formatSigned(secElectrical.delta, 1)} ({formatSigned(secElectrical.deltaPct, 1)}٪)
            </span>
          ) : (
            <span className="text-[10px] text-[var(--color-text-muted)]">بدون مقایسه</span>
          )}
          <ArrowLeft className="w-3.5 h-3.5 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors" />
        </div>
      </button>

      {/* ۳. انحراف تجمعی CUSUM */}
      <button
        type="button"
        onClick={() => onNavigate?.({ mainTab: '04-energy-performance', subTab: 'cusum' })}
        className={`enms-card p-3.5 text-right flex flex-col justify-between gap-2.5 transition-all cursor-pointer group ${statusClasses(cusum.status)}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
            انحراف تجمعی CUSUM
          </span>
          <TrendingDown className="w-4 h-4 text-rose-500 shrink-0" />
        </div>

        <div className="space-y-1">
          {cusum.hasData ? (
            <>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[10px] text-[var(--color-text-muted)]">حرارتی:</span>
                <span
                  className={`text-sm font-black font-mono ${
                    (cusum.thermalCumulativeMcal ?? 0) > 0 ? 'text-rose-500' : 'text-emerald-500'
                  }`}
                >
                  {cusum.thermalCumulativeMcal !== null
                    ? `${formatSigned(cusum.thermalCumulativeMcal / 1000, 1)} Gcal`
                    : '—'}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[10px] text-[var(--color-text-muted)]">الکتریکی:</span>
                <span
                  className={`text-sm font-black font-mono ${
                    (cusum.electricalCumulativeMwh ?? 0) > 0 ? 'text-rose-500' : 'text-emerald-500'
                  }`}
                >
                  {cusum.electricalCumulativeMwh !== null
                    ? `${formatSigned(cusum.electricalCumulativeMwh, 1)} MWh`
                    : '—'}
                </span>
              </div>
            </>
          ) : (
            <div className="text-sm font-bold text-[var(--color-text-muted)]">بدون داده</div>
          )}
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--color-border-subtle)]">
          <span
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono ${deltaBadgeClasses(
              cusum.activeDeviationsCount > 0,
              cusum.hasData && cusum.activeDeviationsCount === 0
            )}`}
          >
            {cusum.hasData
              ? `${toPersianDigits(cusum.activeDeviationsCount)} روز انحراف`
              : 'بدون مقایسه'}
          </span>
          <ArrowLeft className="w-3.5 h-3.5 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors" />
        </div>
      </button>

      {/* ۴. آماده‌به‌کاری و اثربخشی خط پخت */}
      <button
        type="button"
        onClick={() => onNavigate?.({ mainTab: '02-5-operations', subTab: 'stops' })}
        className={`enms-card p-3.5 text-right flex flex-col justify-between gap-2.5 transition-all cursor-pointer group ${statusClasses(kilnOperations.status)}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
            آماده‌به‌کاری خط پخت
          </span>
          <Gauge className="w-4 h-4 text-cyan-500 shrink-0" />
        </div>

        <div>
          {kilnOperations.availabilityPct !== null ? (
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-black font-mono text-[var(--color-text-primary)]">
                {formatPersianNumber(kilnOperations.availabilityPct, 1)}٪
              </span>
              {kilnOperations.avgOeePct !== null && (
                <span className="text-[10px] text-[var(--color-text-muted)] font-mono">
                  (OEE: {formatPersianNumber(kilnOperations.avgOeePct, 0)}٪)
                </span>
              )}
            </div>
          ) : (
            <div className="text-sm font-bold text-[var(--color-text-muted)]">بدون داده</div>
          )}

          <div className="text-[10px] text-[var(--color-text-muted)] mt-1 font-mono">
            هدف آماده‌به‌کاری:{' '}
            {kilnOperations.availabilityTargetPct !== null
              ? `${formatPersianNumber(kilnOperations.availabilityTargetPct, 0)}٪`
              : 'نامشخص'}
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--color-border-subtle)]">
          {kilnOperations.availabilityDeltaPct !== null ? (
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono ${deltaBadgeClasses(
                kilnOperations.availabilityDeltaPct < 0,
                kilnOperations.availabilityDeltaPct >= 0
              )}`}
            >
              {formatSigned(kilnOperations.availabilityDeltaPct, 1)} واحد٪
            </span>
          ) : (
            <span className="text-[10px] text-[var(--color-text-muted)]">بدون مقایسه</span>
          )}
          <ArrowLeft className="w-3.5 h-3.5 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors" />
        </div>
      </button>

      {/* ۵. دپوی کلینکر و تحقق تحویل */}
      <button
        type="button"
        onClick={() => onNavigate?.({ mainTab: '02-5-operations', subTab: 'dispatch' })}
        className={`enms-card p-3.5 text-right flex flex-col justify-between gap-2.5 transition-all cursor-pointer group ${statusClasses(depotDispatch.status)}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
            دپوی کلینکر و تحویل
          </span>
          <Truck className="w-4 h-4 text-purple-500 shrink-0" />
        </div>

        <div>
          {depotDispatch.latestClinkerDepoTon !== null ? (
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-black font-mono text-[var(--color-text-primary)]">
                {formatPersianNumber(Math.round(depotDispatch.latestClinkerDepoTon))}
              </span>
              <span className="text-[10px] text-[var(--color-text-muted)]">تن</span>
            </div>
          ) : (
            <div className="text-sm font-bold text-[var(--color-text-muted)]">بدون داده</div>
          )}

          <div className="text-[10px] text-[var(--color-text-muted)] mt-1 flex items-center gap-1.5 font-mono">
            <span>
              پایداری:{' '}
              {depotDispatch.runwayDays !== null
                ? `${toPersianDigits(depotDispatch.runwayDays)} روز`
                : 'بدون داده'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              تحقق:{' '}
              {depotDispatch.dispatchRealizationPct !== null
                ? `${formatPersianNumber(depotDispatch.dispatchRealizationPct, 0)}٪`
                : '—'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--color-border-subtle)]">
          {depotDispatch.depotDeltaTon !== null ? (
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono ${deltaBadgeClasses(
                depotDispatch.depotDeltaTon < 0,
                depotDispatch.depotDeltaTon >= 0
              )}`}
            >
              {depotDispatch.depotDeltaTon >= 0 ? 'بالای حد ایمن' : 'زیر حد ایمن'} ({formatSigned(depotDispatch.depotDeltaTon, 0)} تن)
            </span>
          ) : (
            <span className="text-[10px] text-[var(--color-text-muted)] flex items-center gap-1">
              <Activity className="w-3 h-3" /> مشاهده بارگیرخانه
            </span>
          )}
          <ArrowLeft className="w-3.5 h-3.5 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors" />
        </div>
      </button>
    </div>
  );
};
