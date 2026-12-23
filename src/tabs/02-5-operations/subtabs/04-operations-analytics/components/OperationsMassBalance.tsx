import React, { useState, useMemo } from 'react';
import { formatPeriodKeyLabel, sortPeriodKeys } from '../../../../../services/calendar';
import {
  Flame,
  Zap,
  Truck,
  CheckCircle2,
  TrendingUp,
  Scale,
  AlertTriangle,
  Settings,
  Save,
  RotateCcw,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';
import { toPersianDigits, formatPersianNumber } from '../../../../../utils/persianUtils';
import {
  PeriodSelector,
  PeriodSelectorProps,
  CustomSelectionSubMode,
} from '../../../../../components/common/PeriodSelector';

export interface OperationsMassBalanceProps {
  summary?: any;
  records?: any[];
  externalPeriodKey?: string;
  activePeriodKeys?: string[];
  activePeriodLabel?: string;
  isCustomMultiActive?: boolean;
  customSubMode?: CustomSelectionSubMode;
  selectedMonths?: string[];
  onToggleMonth?: (periodKey: string) => void;
  onResetToSingle?: () => void;
  periodSelectorProps?: PeriodSelectorProps;
  monthNameOverrides?: Record<string, string>;
  loadErrors?: string[];
}

interface ProcessBaselineParams {
  nominalKilnDailyTon: number;
  nominalCementDailyTon: number;
  targetDailyDispatchTon: number;
  defaultTruckPayloadTon: number;
}

const DEFAULT_PROCESS_PARAMS: ProcessBaselineParams = {
  nominalKilnDailyTon: 2000,
  nominalCementDailyTon: 2300,
  targetDailyDispatchTon: 1000,
  defaultTruckPayloadTon: 25,
};

export const OperationsMassBalance: React.FC<OperationsMassBalanceProps> = ({
  records: propRecords = [],
  externalPeriodKey,
  activePeriodKeys = [],
  activePeriodLabel,
  isCustomMultiActive = false,
  customSubMode = 'range',
  selectedMonths = [],
  onToggleMonth,
  onResetToSingle,
  periodSelectorProps,
  monthNameOverrides = {},
  loadErrors = [],
}) => {
  // ۱. پارامترهای پایه فرآیند
  const [params, setParams] = useState<ProcessBaselineParams>(() => {
    try {
      const saved = localStorage.getItem('cement_process_baseline_params');
      return saved ? JSON.parse(saved) : DEFAULT_PROCESS_PARAMS;
    } catch {
      return DEFAULT_PROCESS_PARAMS;
    }
  });

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [tempParams, setTempParams] = useState(params);

  // ۲. مدیریت نمایش خطوط نمودار
  const [visibleLines, setVisibleLines] = useState({
    clinker: true,
    cement: true,
    dispatch: true,
  });

  // ۳. آماده‌سازی داده‌های نمودار بر اساس بازه یکپارچه انتخاب‌شده از داشبورد و تقویم بالای صفحه
  const filteredDailyData = useMemo(() => {
    return (propRecords || []).map((r: any) => ({
      ...r,
      periodKey: r.periodKey || externalPeriodKey || '',
      isKilnCriticalDrop: (r.clinkerTon || 0) < params.nominalKilnDailyTon * 0.5,
    }));
  }, [propRecords, externalPeriodKey, params.nominalKilnDailyTon]);

  const effectiveRangeKeys = useMemo(() => {
    if (activePeriodKeys.length > 0) return sortPeriodKeys(activePeriodKeys);
    const derived = Array.from(
      new Set(filteredDailyData.map((r: any) => r.periodKey).filter(Boolean))
    ) as string[];
    return sortPeriodKeys(derived);
  }, [activePeriodKeys, filteredDailyData]);

  const sortedSelectedMonths = useMemo(
    () => sortPeriodKeys(selectedMonths),
    [selectedMonths]
  );

  // مقادیر تجمیعی دوره انتخابی
  const totalClinker = useMemo(
    () => filteredDailyData.reduce((s, r) => s + (r.clinkerTon || 0), 0),
    [filteredDailyData]
  );
  const totalCement = useMemo(
    () => filteredDailyData.reduce((s, r) => s + (r.cementTon || 0), 0),
    [filteredDailyData]
  );
  const totalDispatch = useMemo(
    () => filteredDailyData.reduce((s, r) => s + (r.dispatchTon || 0), 0),
    [filteredDailyData]
  );
  const totalKilnRun = useMemo(
    () => filteredDailyData.reduce((s, r) => s + (r.kilnRunHours || 0), 0),
    [filteredDailyData]
  );
  const totalKilnStop = useMemo(
    () => filteredDailyData.reduce((s, r) => s + (r.kilnStopHours || 0), 0),
    [filteredDailyData]
  );

  const cementToClinkerRatio = totalClinker > 0 ? (totalCement / totalClinker).toFixed(2) : '۰.۰۰';
  const dispatchToProductionPct = totalCement > 0 ? Math.round((totalDispatch / totalCement) * 100) : 0;
  const truckFleetCount =
    params.defaultTruckPayloadTon > 0 ? Math.round(totalDispatch / params.defaultTruckPayloadTon) : 0;

  const [hoveredData, setHoveredData] = useState<{ data: any; x: number; y: number } | null>(null);

  const maxVal = Math.max(
    params.nominalCementDailyTon * 1.25,
    ...filteredDailyData.map((d: any) =>
      Math.max(d.clinkerTon || 0, d.cementTon || 0, d.dispatchTon || 0, 100)
    )
  );

  const displayPeriodLabel = useMemo(() => {
    if (activePeriodLabel && activePeriodLabel.trim()) {
      return toPersianDigits(activePeriodLabel);
    }
    if (effectiveRangeKeys.length === 1) {
      return formatPeriodKeyLabel(effectiveRangeKeys[0], {
        monthNameOverride: monthNameOverrides[effectiveRangeKeys[0]],
      });
    }
    if (effectiveRangeKeys.length > 1) {
      const first = formatPeriodKeyLabel(effectiveRangeKeys[0], {
        monthNameOverride: monthNameOverrides[effectiveRangeKeys[0]],
      });
      const last = formatPeriodKeyLabel(effectiveRangeKeys[effectiveRangeKeys.length - 1], {
        monthNameOverride: monthNameOverrides[effectiveRangeKeys[effectiveRangeKeys.length - 1]],
      });
      return `${first} تا ${last}`;
    }
    return 'انتخاب دوره';
  }, [activePeriodLabel, effectiveRangeKeys, monthNameOverrides]);

  return (
    <div
      className="enms-card p-5 flex flex-col justify-between shadow-lg select-none w-full"
      dir="rtl"
    >
      {/* سربرگ با همان کامپوننت پاپ‌آور تقویم یکپارچه */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-[var(--color-border)] gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-[var(--color-text-primary)] flex items-center gap-2 flex-wrap">
              <span>موازنه زنجیره تولید و دیسپاچینگ کارخانه (Process Mass Flow Balance)</span>
              <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 font-mono">
                کل زنجیره ارزش | پایش روز به روز
              </span>
            </h3>
            <p className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
              پایش پیوسته همبستگی جریان مواد از خط پخت تا خروجی بارگیرخانه | ظرفیت نامی کوره:{' '}
              {toPersianDigits(formatPersianNumber(params.nominalKilnDailyTon))} تن در روز
            </p>
          </div>
        </div>

        {/* کنترل یکپارچه انتخاب دوره + تنظیم پارامترها */}
        <div className="flex items-center gap-2 flex-wrap">
          <PeriodSelector {...(periodSelectorProps || {})} align="end" />

          <button
            type="button"
            onClick={() => {
              setTempParams(params);
              setIsSettingsOpen(true);
            }}
            className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] hover:bg-[var(--color-bg-card)] text-amber-500 border border-[var(--color-border)] transition cursor-pointer"
            title="تنظیم پارامترهای پایه"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* نمایش چیپ‌های ماه‌های انتخاب‌شده در حالت انتخاب چند ماه دلخواه */}
      {isCustomMultiActive && customSubMode === 'custom' && sortedSelectedMonths.length > 0 && (
        <div className="mt-3 flex items-center gap-1.5 flex-wrap text-[11px] bg-amber-500/5 border border-amber-500/20 rounded-lg px-3 py-2">
          <span className="text-amber-500 font-bold ml-1">ماه‌های انتخابی:</span>
          {sortedSelectedMonths.map((mKey) => (
            <button
              key={mKey}
              type="button"
              onClick={() => onToggleMonth && onToggleMonth(mKey)}
              disabled={sortedSelectedMonths.length <= 1 || !onToggleMonth}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-[var(--color-text-primary)] font-semibold transition hover:bg-amber-500/25 disabled:opacity-75 disabled:cursor-default cursor-pointer"
              title={
                sortedSelectedMonths.length > 1
                  ? `حذف ${formatPeriodKeyLabel(mKey, { monthNameOverride: monthNameOverrides[mKey] })}`
                  : 'حداقل یک ماه باید انتخاب باشد'
              }
            >
              <span>
                {formatPeriodKeyLabel(mKey, { monthNameOverride: monthNameOverrides[mKey] })}
              </span>
              {sortedSelectedMonths.length > 1 && onToggleMonth && (
                <X className="w-3 h-3 text-amber-500" />
              )}
            </button>
          ))}
          {onResetToSingle && (
            <button
              type="button"
              onClick={onResetToSingle}
              className="mr-auto text-[11px] font-bold text-emerald-500 hover:underline cursor-pointer"
            >
              بازگشت به حالت ماهانه
            </button>
          )}
        </div>
      )}

      {/* خطای بارگذاری در صورت وجود */}
      {loadErrors.length > 0 && (
        <div className="mt-3 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{loadErrors.join(' | ')}</span>
        </div>
      )}

      {/* کارت‌های سه‌گانه مقادیر تجمیعی دوره */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 my-4">
        {/* ۱. کوره دوار */}
        <div className="p-4 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] hover:border-amber-700/60 transition">
          <div className="flex items-center justify-between text-[var(--color-text-muted)] text-xs">
            <span className="font-bold text-amber-500 flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-amber-500" />
              ۱. کوره دوار پخت (ورودی کلینکر)
            </span>
            <span className="text-[10px] text-[var(--color-text-muted)] font-mono">SEU-01</span>
          </div>
          <div className="text-2xl font-bold font-mono text-[var(--color-text-primary)] mt-2">
            {toPersianDigits(formatPersianNumber(totalClinker))}{' '}
            <span className="text-xs font-sans text-[var(--color-text-muted)] font-normal">تن کلینکر</span>
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)] mt-2 pt-2 border-t border-[var(--color-border)] font-mono flex justify-between">
            <span>
              کارکرد: <strong className="text-emerald-500">{toPersianDigits(totalKilnRun.toFixed(0))}h</strong>
            </span>
            <span>
              توقف: <strong className="text-rose-500">{toPersianDigits(totalKilnStop.toFixed(0))}h</strong>
            </span>
          </div>
        </div>

        {/* ۲. آسیاب سیمان */}
        <div className="p-4 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] hover:border-cyan-700/60 transition">
          <div className="flex items-center justify-between text-[var(--color-text-muted)] text-xs">
            <span className="font-bold text-cyan-500 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-cyan-500" />
              ۲. آسیاب‌های سیمان ۱ و ۲ (تبدیل به محصول)
            </span>
            <span className="text-[10px] text-[var(--color-text-muted)] font-mono">SEU-04</span>
          </div>
          <div className="text-2xl font-bold font-mono text-[var(--color-text-primary)] mt-2">
            {toPersianDigits(formatPersianNumber(totalCement))}{' '}
            <span className="text-xs font-sans text-[var(--color-text-muted)] font-normal">تن سیمان</span>
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)] mt-2 pt-2 border-t border-[var(--color-border)] font-mono flex justify-between">
            <span>
              نسبت سیمان/کلینکر: <strong className="text-cyan-500 font-bold">{toPersianDigits(cementToClinkerRatio)}</strong>
            </span>
            <span>
              ظرفیت نامی: <strong className="text-[var(--color-text-secondary)]">{toPersianDigits(formatPersianNumber(params.nominalCementDailyTon))} t/d</strong>
            </span>
          </div>
        </div>

        {/* ۳. بارگیرخانه */}
        <div className="p-4 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] hover:border-purple-700/60 transition">
          <div className="flex items-center justify-between text-[var(--color-text-muted)] text-xs">
            <span className="font-bold text-purple-500 flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-purple-500" />
              ۳. بارگیرخانه و دیسپاچینگ (خروجی بازار)
            </span>
            <span className="text-[10px] text-[var(--color-text-muted)] font-mono">Logistics</span>
          </div>
          <div className="text-2xl font-bold font-mono text-[var(--color-text-primary)] mt-2">
            {toPersianDigits(formatPersianNumber(totalDispatch))}{' '}
            <span className="text-xs font-sans text-[var(--color-text-muted)] font-normal">تن تحویل</span>
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)] mt-2 pt-2 border-t border-[var(--color-border)] font-mono flex justify-between">
            <span>
              ناوگان بارگیری: <strong className="text-purple-500">{toPersianDigits(formatPersianNumber(truckFleetCount))} تردد</strong>
            </span>
            <span>
              پوشش فروش: <strong className="text-emerald-500">{toPersianDigits(dispatchToProductionPct)}٪</strong>
            </span>
          </div>
        </div>
      </div>

      {/* نمودار تمام‌عرض جریان مواد */}
      <div className="bg-[var(--color-bg-card-subtle)] p-4 rounded-xl border border-[var(--color-border)] mb-3 flex flex-col justify-between">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 mb-2 border-b border-[var(--color-border)] gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span className="text-xs font-bold text-[var(--color-text-primary)]">
              روند روزانه جریان مواد و نشانگرهای ثابت افت عملکرد
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs select-none flex-wrap">
            <button
              type="button"
              onClick={() => setVisibleLines((p) => ({ ...p, clinker: !p.clinker }))}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer ${
                visibleLines.clinker
                  ? 'text-amber-500 bg-amber-500/10 border border-amber-500/30'
                  : 'text-[var(--color-text-muted)] opacity-50'
              }`}
            >
              {visibleLines.clinker ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>تولید کلینکر</span>
            </button>

            <button
              type="button"
              onClick={() => setVisibleLines((p) => ({ ...p, cement: !p.cement }))}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer ${
                visibleLines.cement
                  ? 'text-cyan-500 bg-cyan-500/10 border border-cyan-500/30'
                  : 'text-[var(--color-text-muted)] opacity-50'
              }`}
            >
              {visibleLines.cement ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>تولید سیمان</span>
            </button>

            <button
              type="button"
              onClick={() => setVisibleLines((p) => ({ ...p, dispatch: !p.dispatch }))}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer ${
                visibleLines.dispatch
                  ? 'text-purple-500 bg-purple-500/10 border border-purple-500/30'
                  : 'text-[var(--color-text-muted)] opacity-50'
              }`}
            >
              {visibleLines.dispatch ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>دیسپاچینگ</span>
            </button>

            <span className="flex items-center gap-1 text-rose-500 text-[11px]">
              <span className="w-2.5 h-2.5 bg-rose-500 rotate-45 inline-block" /> افت بحرانی کوره
            </span>
          </div>
        </div>

        {/* بوم چارت */}
        <div className="w-full h-64 overflow-x-auto overflow-y-hidden">
          {filteredDailyData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[var(--color-text-muted)]">
              رکوردی برای دوره انتخاب‌شده یافت نشد.
            </div>
          ) : (
            <svg
              className="h-full"
              style={{ width: `${Math.max(1050, filteredDailyData.length * 30)}px`, minHeight: '250px' }}
              viewBox={`0 0 ${Math.max(1050, filteredDailyData.length * 30)} 250`}
            >
              <line
                x1="60"
                y1="200"
                x2={Math.max(1030, filteredDailyData.length * 30)}
                y2="200"
                stroke="#374151"
                strokeWidth="1.5"
              />

              {/* گرید افقی Y */}
              {[0, 1000, 2000, 2500].map((val) => {
                const y = 200 - (val / maxVal) * 160;
                return (
                  <g key={`grid-y-${val}`}>
                    <line
                      x1="60"
                      y1={y}
                      x2={Math.max(1030, filteredDailyData.length * 30)}
                      y2={y}
                      stroke="#1f2937"
                      strokeOpacity="0.4"
                      strokeDasharray="3 3"
                    />
                    <text x="50" y={y + 3} textAnchor="end" fill="#6b7280" fontSize="9" fontFamily="monospace">
                      {toPersianDigits(val)} تن
                    </text>
                  </g>
                );
              })}

              {/* خط ظرفیت نامی کوره */}
              {(() => {
                const yNominal = 200 - (params.nominalKilnDailyTon / maxVal) * 160;
                return (
                  <g>
                    <line
                      x1="60"
                      y1={yNominal}
                      x2={Math.max(1030, filteredDailyData.length * 30)}
                      y2={yNominal}
                      stroke="#eab308"
                      strokeWidth="1.5"
                      strokeDasharray="6 4"
                    />
                    <rect x="70" y={yNominal - 18} width="220" height="16" fill="#1e1b0c" rx="4" stroke="#854d0e" />
                    <text x="75" y={yNominal - 6} fill="#facc15" fontSize="10" fontWeight="bold">
                      ظرفیت نامی کوره: {toPersianDigits(formatPersianNumber(params.nominalKilnDailyTon))} تن در روز
                    </text>
                  </g>
                );
              })()}

              {/* خطوط پولی‌لاین */}
              {(() => {
                const step = 30;
                const usableH = 160;
                const baseY = 200;

                const getPt = (val: number, idx: number) => {
                  const x = 70 + idx * step;
                  const y = baseY - (Math.min(maxVal, val) / maxVal) * usableH;
                  return { x, y };
                };

                const clinkerPts = filteredDailyData
                  .map((d, i) => `${getPt(d.clinkerTon, i).x},${getPt(d.clinkerTon, i).y}`)
                  .join(' ');
                const cementPts = filteredDailyData
                  .map((d, i) => `${getPt(d.cementTon, i).x},${getPt(d.cementTon, i).y}`)
                  .join(' ');
                const dispatchPts = filteredDailyData
                  .map((d, i) => `${getPt(d.dispatchTon, i).x},${getPt(d.dispatchTon, i).y}`)
                  .join(' ');

                return (
                  <>
                    {visibleLines.clinker && (
                      <polyline
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={clinkerPts}
                      />
                    )}
                    {visibleLines.cement && (
                      <polyline
                        fill="none"
                        stroke="#06b6d4"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={cementPts}
                      />
                    )}
                    {visibleLines.dispatch && (
                      <polyline
                        fill="none"
                        stroke="#a855f7"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={dispatchPts}
                      />
                    )}

                    {filteredDailyData.map((d, idx) => {
                      const x = 70 + idx * step;
                      const cPt = getPt(d.clinkerTon, idx);
                      const cmPt = getPt(d.cementTon, idx);
                      const dsPt = getPt(d.dispatchTon, idx);
                      const prevPeriodKey = idx > 0 ? filteredDailyData[idx - 1].periodKey : null;
                      const isNewMonth = idx === 0 || (d.periodKey && d.periodKey !== prevPeriodKey);

                      return (
                        <g
                          key={`pt-${d.periodKey || 'p'}-${d.dayNumber}-${idx}`}
                          onMouseEnter={(e) => setHoveredData({ data: d, x: e.clientX, y: e.clientY })}
                          onMouseLeave={() => setHoveredData(null)}
                          className="cursor-pointer group"
                        >
                          {isNewMonth && idx > 0 && (
                            <line
                              x1={x - step / 2}
                              y1="25"
                              x2={x - step / 2}
                              y2={baseY}
                              stroke="#64748b"
                              strokeDasharray="4 4"
                              strokeOpacity="0.6"
                              strokeWidth="1"
                            />
                          )}
                          <line
                            x1={x}
                            y1="25"
                            x2={x}
                            y2={baseY}
                            stroke="#4b5563"
                            strokeDasharray="2 2"
                            strokeWidth="1"
                            className="opacity-0 group-hover:opacity-100 transition"
                          />

                          {visibleLines.clinker && <circle cx={x} cy={cPt.y} r="3.5" fill="#f59e0b" />}
                          {visibleLines.cement && <circle cx={x} cy={cmPt.y} r="3.5" fill="#06b6d4" />}
                          {visibleLines.dispatch && <circle cx={x} cy={dsPt.y} r="3.5" fill="#a855f7" />}

                          {/* نشانگر ثابت لوزی قرمز در افت کوره */}
                          {d.isKilnCriticalDrop && (
                            <g transform={`translate(${x}, ${cPt.y})`}>
                              <rect
                                x="-4.5"
                                y="-4.5"
                                width="9"
                                height="9"
                                fill="#f43f5e"
                                transform="rotate(45)"
                                stroke="#ffffff"
                                strokeWidth="1"
                              />
                            </g>
                          )}

                          <text x={x} y="218" textAnchor="middle" fill="#9ca3af" fontSize="9" fontFamily="monospace">
                            {toPersianDigits(d.dayNumber)}
                          </text>
                          {isNewMonth && effectiveRangeKeys.length > 1 && d.periodKey && (
                            <text
                              x={x}
                              y="235"
                              textAnchor="start"
                              fill="#10b981"
                              fontSize="9"
                              fontWeight="bold"
                            >
                              {formatPeriodKeyLabel(d.periodKey, {
                                monthNameOverride: monthNameOverrides[d.periodKey],
                              })}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          )}
        </div>
      </div>

      {/* نوار وضعیت تراز فیزیکی در پایین */}
      <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-600 dark:text-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>تراز فیزیکی مواد بین کوره، آسیاب و بارگیرخانه در محدوده ظرفیت اسمی کارخانه پایدار است.</span>
        </span>
        <span className="font-bold text-emerald-600 dark:text-emerald-400 text-xs">
          ارزیابی {toPersianDigits(filteredDailyData.length)} روز در دوره {displayPeriodLabel}
        </span>
      </div>

      {/* تولتیپ شناور با ماوس */}
      {hoveredData && (
        <div
          className="fixed z-50 pointer-events-none p-3 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] shadow-2xl text-xs text-[var(--color-text-primary)] transform -translate-x-1/2 -translate-y-full mb-3"
          style={{ left: `${hoveredData.x}px`, top: `${hoveredData.y - 10}px` }}
          dir="rtl"
        >
          <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-[var(--color-border)] gap-4">
            <span className="font-bold text-emerald-500 font-mono">
              تاریخ: {toPersianDigits(hoveredData.data.jalaliDate)} (روز {toPersianDigits(hoveredData.data.dayNumber)})
            </span>
            {hoveredData.data.periodKey && (
              <span className="text-[10px] text-[var(--color-text-muted)] font-semibold">
                {formatPeriodKeyLabel(hoveredData.data.periodKey, {
                  monthNameOverride: monthNameOverrides[hoveredData.data.periodKey],
                })}
              </span>
            )}
          </div>

          <div className="space-y-1 font-mono text-[11px]">
            <div className="flex justify-between gap-4">
              <span className="text-amber-500 font-sans">تولید کلینکر کوره:</span>
              <span className="font-bold">{toPersianDigits(formatPersianNumber(hoveredData.data.clinkerTon))} تن</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-cyan-500 font-sans">تولید آسیاب سیمان:</span>
              <span className="font-bold">{toPersianDigits(formatPersianNumber(hoveredData.data.cementTon))} تن</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-purple-500 font-sans">تحویل بارگیرخانه:</span>
              <span className="font-bold">{toPersianDigits(formatPersianNumber(hoveredData.data.dispatchTon))} تن</span>
            </div>
            <div className="flex justify-between gap-4 pt-1 border-t border-[var(--color-border)]">
              <span className="text-[var(--color-text-muted)] font-sans">انحراف روزانه (تولید - فروش):</span>
              <span
                className={
                  hoveredData.data.cementTon >= hoveredData.data.dispatchTon
                    ? 'text-emerald-500 font-bold'
                    : 'text-rose-500 font-bold'
                }
              >
                {hoveredData.data.cementTon >= hoveredData.data.dispatchTon ? '+' : ''}
                {toPersianDigits(formatPersianNumber(hoveredData.data.cementTon - hoveredData.data.dispatchTon))} تن
              </span>
            </div>
            {hoveredData.data.isKilnCriticalDrop && (
              <div className="text-rose-500 text-[10px] font-sans pt-1 flex items-center gap-1 font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                <span>افت تولید کلینکر زیر ۵۰٪ ظرفیت نامی!</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* مودال تنظیم داده‌های پایه */}
      {isSettingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
          dir="rtl"
        >
          <div className="bg-[var(--color-bg-card)] border border-[var(--color-border)] w-full max-w-lg rounded-2xl p-5 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-border)]">
              <div className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-amber-500" />
                <h4 className="font-bold text-sm text-[var(--color-text-primary)]">
                  تنظیم ظرفیت‌های نامی و داده‌های پایه فرآیند
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="text-[var(--color-text-secondary)] block mb-1">
                  ظرفیت نامی تولید روزانه کوره پخت (تن کلینکر):
                </label>
                <input
                  type="number"
                  value={tempParams.nominalKilnDailyTon}
                  onChange={(e) => setTempParams({ ...tempParams, nominalKilnDailyTon: Number(e.target.value) })}
                  className="enms-input w-full font-mono"
                />
              </div>

              <div>
                <label className="text-[var(--color-text-secondary)] block mb-1">
                  ظرفیت نامی سایش روزانه آسیاب‌های سیمان (تن محصول):
                </label>
                <input
                  type="number"
                  value={tempParams.nominalCementDailyTon}
                  onChange={(e) => setTempParams({ ...tempParams, nominalCementDailyTon: Number(e.target.value) })}
                  className="enms-input w-full font-mono"
                />
              </div>

              <div>
                <label className="text-[var(--color-text-secondary)] block mb-1">
                  کف تعهد بارگیری و دیسپاچینگ روزانه (تن):
                </label>
                <input
                  type="number"
                  value={tempParams.targetDailyDispatchTon}
                  onChange={(e) => setTempParams({ ...tempParams, targetDailyDispatchTon: Number(e.target.value) })}
                  className="enms-input w-full font-mono"
                />
              </div>

              <div>
                <label className="text-[var(--color-text-secondary)] block mb-1">
                  میانگین ظرفیت بارگیری هر کامیون/تریلی ناوگان (تن):
                </label>
                <input
                  type="number"
                  value={tempParams.defaultTruckPayloadTon}
                  onChange={(e) => setTempParams({ ...tempParams, defaultTruckPayloadTon: Number(e.target.value) })}
                  className="enms-input w-full font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[var(--color-border)]">
              <button
                type="button"
                onClick={() => {
                  setTempParams(DEFAULT_PROCESS_PARAMS);
                  setParams(DEFAULT_PROCESS_PARAMS);
                  localStorage.setItem('cement_process_baseline_params', JSON.stringify(DEFAULT_PROCESS_PARAMS));
                  setIsSettingsOpen(false);
                }}
                className="enms-button enms-button-secondary flex items-center gap-1.5 text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>بازنشانی به پیش‌فرض</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setParams(tempParams);
                  localStorage.setItem('cement_process_baseline_params', JSON.stringify(tempParams));
                  setIsSettingsOpen(false);
                }}
                className="enms-button enms-button-primary flex items-center gap-1.5 text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>ذخیره و اعمال پارامترها</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OperationsMassBalance;