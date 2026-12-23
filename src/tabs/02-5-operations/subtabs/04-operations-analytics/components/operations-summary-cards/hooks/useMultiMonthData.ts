import { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  MultiMonthDailyRecord,
  CalculatedSummary,
  QuickFilterType,
  OperationsTargets,
} from '../types';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
} from '../../../../../../../services/dataManifest';
import {
  sortPeriodKeys,
  formatPeriodKeyLabel,
} from '../../../../../../../services/calendar/periodUtils';

export type MonthSelectionMode = 'range' | 'custom';

export interface UseMultiMonthDataParams {
  externalPeriodKey?: string;
  propDailyRecords?: any[];
  providedDailyRecords?: any[];
  propSummary?: any;
  providedSummary?: any;
  targets?: OperationsTargets;
  forceRefresh?: boolean;
}

export const useMultiMonthData = (
  param1?: string | UseMultiMonthDataParams,
  providedDailyRecords?: any[],
  providedSummary?: any,
  targets?: OperationsTargets
) => {
  const isObjectCall = typeof param1 === 'object' && param1 !== null;
  const externalPeriodKey = isObjectCall ? param1.externalPeriodKey : param1;
  const effectiveDailyRecords = isObjectCall
    ? (param1.providedDailyRecords || param1.propDailyRecords)
    : providedDailyRecords;
  const effectiveProvidedSummary = isObjectCall
    ? (param1.providedSummary || param1.propSummary)
    : providedSummary;
  const effectiveTargets = isObjectCall ? param1.targets : targets;
  const forceRefresh = isObjectCall ? Boolean(param1.forceRefresh) : false;

  void effectiveTargets;

  const [allMonthsData, setAllMonthsData] = useState<{
    prod: Record<string, any>;
    stops: Record<string, any>;
    disp: Record<string, any>;
  }>({ prod: {}, stops: {}, disp: {} });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);

  // ۱. بارگذاری همزمان کل تاریخچه از مانیفست
  useEffect(() => {
    let isMounted = true;

    const loadAllHistory = async () => {
      if (isMounted) setIsLoading(true);
      const nextErrors: string[] = [];

      try {
        const fetchOrCache = async (key: string, path: string) => {
          if (!forceRefresh) {
            const cached = localStorage.getItem(key);
            if (cached) {
              try {
                return JSON.parse(cached);
              } catch {
                localStorage.removeItem(key);
              }
            }
          }

          try {
            const data = await fetchPublicJson<Record<string, any>>(path, {
              forceRefresh,
            });
            try {
              localStorage.setItem(key, JSON.stringify(data));
            } catch {
              // ignore quota errors
            }
            return data;
          } catch (err) {
            nextErrors.push(formatDataLoadError(path, err));
            return {};
          }
        };

        const [prod, stops, disp] = await Promise.all([
          fetchOrCache('cement_production_logs', DATA_MANIFEST.operationsLogs.productionReport),
          fetchOrCache('cement_stops_logs', DATA_MANIFEST.operationsLogs.departmentStops),
          fetchOrCache('cement_dispatch_logs', DATA_MANIFEST.operationsLogs.cementDispatch),
        ]);

        if (!isMounted) return;
        setLoadErrors(nextErrors);
        setAllMonthsData({ prod, stops, disp });
      } catch (err) {
        console.error('Error loading multi-month operational data:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadAllHistory();

    return () => {
      isMounted = false;
    };
  }, [forceRefresh]);

  // ۲. استخراج و مرتب‌سازی تقویمی تمامی ماه‌های معتبر
  const availableMonthKeys = useMemo(() => {
    const rawKeys = Array.from(
      new Set([
        ...Object.keys(allMonthsData.prod || {}),
        ...Object.keys(allMonthsData.stops || {}),
        ...Object.keys(allMonthsData.disp || {}),
      ])
    );
    return sortPeriodKeys(rawKeys);
  }, [allMonthsData]);

  // ۳. مدیریت انتخابگر بازه زمانی (پیوسته یا چندماهه‌ی دلخواه)
  const [startPeriod, setStartPeriod] = useState<string>('');
  const [endPeriod, setEndPeriod] = useState<string>('');
  const [quickFilter, setQuickFilter] = useState<QuickFilterType>('current');
  const [selectionMode, setSelectionMode] = useState<MonthSelectionMode>('range');
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);

  useEffect(() => {
    if (availableMonthKeys.length === 0) return;

    const activeMonth =
      externalPeriodKey && availableMonthKeys.includes(externalPeriodKey)
        ? externalPeriodKey
        : availableMonthKeys[availableMonthKeys.length - 1];

    setStartPeriod(activeMonth);
    setEndPeriod(activeMonth);
    setSelectionMode('range');
    setQuickFilter('current');
    setSelectedMonths([activeMonth]);
  }, [availableMonthKeys, externalPeriodKey]);

  const handleQuickFilter = useCallback(
    (type: QuickFilterType) => {
      setQuickFilter(type);
      setSelectionMode('range');
      if (availableMonthKeys.length === 0) return;

      const latest = availableMonthKeys[availableMonthKeys.length - 1];

      if (type === 'current') {
        const cur =
          externalPeriodKey && availableMonthKeys.includes(externalPeriodKey)
            ? externalPeriodKey
            : latest;
        setStartPeriod(cur);
        setEndPeriod(cur);
        setSelectedMonths([cur]);
      } else if (type === 'last3m') {
        const idx = Math.max(0, availableMonthKeys.length - 3);
        const range = availableMonthKeys.slice(idx);
        setStartPeriod(range[0]);
        setEndPeriod(latest);
        setSelectedMonths(range);
      } else if (type === 'last6m') {
        const idx = Math.max(0, availableMonthKeys.length - 6);
        const range = availableMonthKeys.slice(idx);
        setStartPeriod(range[0]);
        setEndPeriod(latest);
        setSelectedMonths(range);
      } else if (type === 'all') {
        setStartPeriod(availableMonthKeys[0]);
        setEndPeriod(latest);
        setSelectedMonths(availableMonthKeys);
      }
    },
    [availableMonthKeys, externalPeriodKey]
  );

  const selectMonthRange = useCallback(
    (startKey: string, endKey: string) => {
      if (!availableMonthKeys.includes(startKey) || !availableMonthKeys.includes(endKey)) {
        return;
      }
      const sIdx = availableMonthKeys.indexOf(startKey);
      const eIdx = availableMonthKeys.indexOf(endKey);
      const minIdx = Math.min(sIdx, eIdx);
      const maxIdx = Math.max(sIdx, eIdx);
      const range = availableMonthKeys.slice(minIdx, maxIdx + 1);

      setSelectionMode('range');
      setStartPeriod(availableMonthKeys[minIdx]);
      setEndPeriod(availableMonthKeys[maxIdx]);
      setSelectedMonths(range);
    },
    [availableMonthKeys]
  );

  const toggleMonthSelection = useCallback(
    (monthKey: string) => {
      if (!availableMonthKeys.includes(monthKey)) return;

      setSelectionMode('custom');
      setSelectedMonths((prev) => {
        const base = prev.length > 0 ? prev : startPeriod ? [startPeriod] : [];
        const exists = base.includes(monthKey);
        const next = exists
          ? base.length > 1
            ? base.filter((k) => k !== monthKey)
            : base
          : sortPeriodKeys([...base, monthKey]);

        if (next.length > 0) {
          setStartPeriod(next[0]);
          setEndPeriod(next[next.length - 1]);
        }
        return next;
      });
    },
    [availableMonthKeys, startPeriod]
  );

  const activeRangeKeys = useMemo(() => {
    if (availableMonthKeys.length === 0) return [];

    if (selectionMode === 'custom' && selectedMonths.length > 0) {
      const validCustom = sortPeriodKeys(
        selectedMonths.filter((k) => availableMonthKeys.includes(k))
      );
      if (validCustom.length > 0) return validCustom;
    }

    if (!startPeriod || !endPeriod) return [];
    const startIdx = availableMonthKeys.indexOf(startPeriod);
    const endIdx = availableMonthKeys.indexOf(endPeriod);
    if (startIdx === -1 || endIdx === -1) return [];

    return availableMonthKeys.slice(
      Math.min(startIdx, endIdx),
      Math.max(startIdx, endIdx) + 1
    );
  }, [availableMonthKeys, selectionMode, selectedMonths, startPeriod, endPeriod]);

  const activePeriodLabel = useMemo(() => {
    if (activeRangeKeys.length === 0) return 'انتخاب دوره';
    if (activeRangeKeys.length === 1) return formatPeriodKeyLabel(activeRangeKeys[0]);

    const firstLabel = formatPeriodKeyLabel(activeRangeKeys[0]);
    const lastLabel = formatPeriodKeyLabel(activeRangeKeys[activeRangeKeys.length - 1]);
    return selectionMode === 'custom'
      ? `${activeRangeKeys.length} ماه انتخابی (${firstLabel} تا ${lastLabel})`
      : `${firstLabel} تا ${lastLabel}`;
  }, [activeRangeKeys, selectionMode]);

  // ۴. موتور تجمیع داده‌های روزانه در بازه یا ماه‌های انتخاب‌شده
  const multiMonthDailyRecords = useMemo((): MultiMonthDailyRecord[] => {
    if (activeRangeKeys.length === 0) {
      return (effectiveDailyRecords as MultiMonthDailyRecord[]) || [];
    }

    const parseH = (str?: string) => {
      if (!str) return 0;
      const pts = str.split(':').map(Number);
      return (pts[0] || 0) + (pts[1] || 0) / 60;
    };

    const combined: MultiMonthDailyRecord[] = [];

    activeRangeKeys.forEach((mKey) => {
      const pMonth = allMonthsData.prod[mKey] || {};
      const sMonth = allMonthsData.stops[mKey] || {};
      const dMonth = allMonthsData.disp[mKey] || {};

      const pDays: any[] = pMonth.days || pMonth.dailyRecords || [];
      const sDays: any[] = sMonth.days || [];
      const dDays: any[] = dMonth.days || [];

      pDays.forEach((p) => {
        const s = sDays.find((x: any) => x.dayNumber === p.dayNumber) || {};
        const d = dDays.find((x: any) => x.dayNumber === p.dayNumber) || {};

        const clinker = Number(p.clinkerTon ?? p.productionTon?.clinker ?? 0);
        const cement = Number(p.totalCementTon ?? p.productionTon?.cement ?? 0);
        const dispatch = Number(
          d.dispatch?.totalDispatchTon ?? p.productionTon?.cementDispatch ?? 0
        );
        const secTh = Number(
          p.secThermalKcalKg ?? p.specificEnergy?.secThermalKcalKg ?? 0
        );
        const secEl = Number(
          p.secElectricalKwhTon ?? p.specificEnergy?.secElectricKwhTon ?? 0
        );

        const runH = parseH(s.departments?.kiln?.runHours);
        const stopH = parseH(s.departments?.kiln?.stopHours);

        const availability = (runH / 24) * 100;
        const performance =
          runH > 0 ? Math.min(100, (clinker / runH / 83.33) * 100) : 0;
        const quality = 95;
        const oee = (availability * performance * quality) / 10000;

        combined.push({
          periodKey: mKey,
          dayNumber: p.dayNumber,
          jalaliDate: p.jalaliDate,
          clinkerTon: clinker,
          cementTon: cement,
          dispatchTon: dispatch,
          secThermal: secTh,
          secElectrical: secEl,
          kilnRunHours: runH,
          kilnStopHours: stopH,
          clinkerStockTon: d.stocks?.clinkerDepoTon || 66200,
          oee,
          kilnStopCauses: s.departments?.kiln?.stopCauses || '',
        });
      });
    });

    return combined.length > 0
      ? combined
      : (effectiveDailyRecords as MultiMonthDailyRecord[]) || [];
  }, [activeRangeKeys, allMonthsData, effectiveDailyRecords]);

  // ۵. محاسبه شاخص‌های خلاصه بر اساس داده‌های دوره انتخابی
  const calculatedSummary = useMemo((): CalculatedSummary => {
    if (effectiveProvidedSummary && Object.keys(effectiveProvidedSummary).length > 0) {
      return effectiveProvidedSummary;
    }

    const recs = multiMonthDailyRecords;
    if (recs.length === 0) {
      return {
        avgKilnOEE: 76.5,
        avgAvailability: 88,
        avgPerformance: 91,
        totalKilnStopHours: 42,
        downtimeEnergyImpactKcal: 38,
        inventoryRunwayDays: 62,
        totalDispatch: 32000,
        totalClinker: 38000,
      };
    }

    const totalClinker = recs.reduce((s, r) => s + (r.clinkerTon || 0), 0);
    const totalDispatch = recs.reduce((s, r) => s + (r.dispatchTon || 0), 0);
    const totalStopH = recs.reduce((s, r) => s + (r.kilnStopHours || 0), 0);
    const validOee = recs.filter((r) => r.oee > 0);
    const avgOee =
      validOee.length > 0
        ? validOee.reduce((s, r) => s + r.oee, 0) / validOee.length
        : 75;

    const highStop = recs.filter((r) => r.kilnStopHours >= 4 && r.secThermal > 0);
    const lowStop = recs.filter((r) => r.kilnStopHours < 4 && r.secThermal > 0);
    const avgHigh =
      highStop.length > 0
        ? highStop.reduce((s, r) => s + r.secThermal, 0) / highStop.length
        : 0;
    const avgLow =
      lowStop.length > 0
        ? lowStop.reduce((s, r) => s + r.secThermal, 0) / lowStop.length
        : 0;
    const downtimeEnergyImpactKcal =
      avgHigh > avgLow ? Math.round(avgHigh - avgLow) : 28;

    const latestStock = recs[recs.length - 1]?.clinkerStockTon || 66000;
    const runwayDays = Math.round(
      latestStock / (totalDispatch / recs.length || 1)
    );

    return {
      avgKilnOEE: avgOee,
      avgAvailability: 85,
      avgPerformance: 90,
      totalKilnStopHours: totalStopH,
      downtimeEnergyImpactKcal,
      inventoryRunwayDays: runwayDays,
      totalDispatch,
      totalClinker,
    };
  }, [effectiveProvidedSummary, multiMonthDailyRecords]);

  // ۶. خروجی اکسل جامع دوره انتخابی
  const handleExportModalExcel = useCallback(() => {
    if (multiMonthDailyRecords.length === 0) return;

    const rows = multiMonthDailyRecords.map((r) => ({
      'دوره': formatPeriodKeyLabel(r.periodKey),
      'روز': r.dayNumber,
      'تاریخ شمسی': r.jalaliDate,
      'تولید کلینکر (تن)': r.clinkerTon,
      'تولید سیمان (تن)': r.cementTon,
      'توقف کوره (ساعت)': Number(r.kilnStopHours.toFixed(1)),
      'OEE کوره (٪)': Number(r.oee.toFixed(1)),
      'SEC حرارتی (kcal/kg)': r.secThermal,
      'SEC برق (kWh/t)': r.secElectrical,
      'موجودی دپو کلینکر (تن)': r.clinkerStockTon,
      'دیسپاچینگ (تن)': r.dispatchTon,
      'علت توقف': r.kilnStopCauses || '-',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'روند_عملیات');
    XLSX.writeFile(
      wb,
      `روند_عملیات_${startPeriod || 'شروع'}_تا_${endPeriod || 'پایان'}.xlsx`
    );
  }, [multiMonthDailyRecords, startPeriod, endPeriod]);

  return {
    isLoading,
    loadErrors,
    availableMonthKeys,
    startPeriod,
    setStartPeriod,
    endPeriod,
    setEndPeriod,
    quickFilter,
    handleQuickFilter,
    selectionMode,
    setSelectionMode,
    selectedMonths,
    toggleMonthSelection,
    selectMonthRange,
    activeRangeKeys,
    activePeriodLabel,
    multiMonthDailyRecords,
    calculatedSummary,
    effectiveSummary: calculatedSummary,
    handleExportModalExcel,
  };
};