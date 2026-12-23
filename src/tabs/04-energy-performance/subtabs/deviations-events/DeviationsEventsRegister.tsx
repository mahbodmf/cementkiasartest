import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Database,
  Download,
  Filter,
  Flame,
  RotateCcw,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  formatJalaliToString,
  formatPeriodKeyLabel,
  formatSeasonLabel,
  getDaysInJalaliMonth,
  getSeasonForMonth,
  getSeasonMonths,
  makePeriodKey,
  pad2,
  parseJalaliString,
  parsePeriodKey,
  sortPeriodKeys,
  toPersianDigits,
} from '../../../../services/calendar';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
} from '../../../../services/dataManifest';
import { useBaselinesConfig } from '../../../../services/configService';
import { useAppSettings } from '../../../../context/AppSettingsContext';
import { usePeriod } from '../../../../context/PeriodContext';
import { DataErrorBanner } from '../../../../components/common/DataErrorBanner';
import { EnmsDatePicker } from '../../../../components/common/datepicker';

export interface DailyDeviationSourceRecord {
  dayNumber?: number;
  jalaliDate?: string;
  periodKey?: string;
  secThermalKcalKg?: number;
  secThermalTarget?: number;
  secElectricalKwhTon?: number;
  secElectricalTarget?: number;
  kilnStopHours?: number;
  millStopHours?: number;
  rawMillStopHours?: number;
  crusherStopHours?: number;
  kilnStopCauses?: string;
  millStopCauses?: string;
  rawMillStopCauses?: string;
  crusherStopCauses?: string;
  processEvents?: string;
}

export interface DeviationsEventsRegisterProps {
  records?: DailyDeviationSourceRecord[];
  periodTitle?: string;
  thermalTarget?: number;
  electricalTarget?: number;
  tolerancePct?: number;
  onSelectDay?: (dayNumber?: number, jalaliDate?: string) => void;
}

type DeviationFilter = 'all_deviated' | 'thermal_only' | 'electrical_only' | 'both';
type RangeMode = 'header' | 'last30' | 'season' | 'all' | 'custom';

interface NormalizedSourceRecord extends DailyDeviationSourceRecord {
  normalizedDate: string; // YYYY/MM/DD ASCII
  dateNum: number; // YYYYMMDD numeric
  canonicalPeriodKey: string; // YYYY_MM
}

interface DeviationRow {
  id: string;
  dayNumber?: number;
  jalaliDate: string;
  dateNum: number;
  periodKey: string;
  thermalActual: number;
  thermalTarget: number;
  thermalDiff: number;
  thermalPct: number;
  thermalDeviated: boolean;
  electricalActual: number;
  electricalTarget: number;
  electricalDiff: number;
  electricalPct: number;
  electricalDeviated: boolean;
  events: string[];
  totalStopHours: number;
}

const PERSIAN_DIGIT_MAP: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

function toAsciiDigits(input?: string | number | null): string {
  if (input === undefined || input === null) return '';
  return String(input).replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_DIGIT_MAP[ch] ?? ch);
}

/**
 * نرمال‌سازی یکپارچه تاریخ شمسی به فرم استاندارد YYYY/MM/DD و مقدار عددی YYYYMMDD
 */
export function normalizeJalaliDate(
  rawDate?: string,
  periodKey?: string,
  dayNumber?: number
): { date: string; num: number; periodKey: string } | null {
  const parsedFull = rawDate ? parseJalaliString(rawDate) : null;
  if (parsedFull) {
    return {
      date: formatJalaliToString(parsedFull),
      num: parsedFull.year * 10000 + parsedFull.month * 100 + parsedFull.day,
      periodKey: makePeriodKey(parsedFull.year, parsedFull.month),
    };
  }

  const cleaned = toAsciiDigits(rawDate).trim().replace(/[-–.\s]+/g, '/');
  const parsedPeriod = parsePeriodKey(periodKey || '');
  const numericDay =
    typeof dayNumber === 'number' && Number.isFinite(dayNumber)
      ? Math.trunc(dayNumber)
      : (() => {
          const dm = cleaned.match(/^(\d{1,2})$/);
          return dm ? parseInt(dm[1], 10) : NaN;
        })();

  if (parsedPeriod && numericDay >= 1 && numericDay <= 31) {
    const safeDay = Math.min(numericDay, getDaysInJalaliMonth(parsedPeriod.year, parsedPeriod.month));
    return {
      date: formatJalaliToString({ year: parsedPeriod.year, month: parsedPeriod.month, day: safeDay }),
      num: parsedPeriod.year * 10000 + parsedPeriod.month * 100 + safeDay,
      periodKey: parsedPeriod.key,
    };
  }

  return null;
}

function parseHoursValue(val?: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (!val || typeof val !== 'string') return 0;
  const ascii = toAsciiDigits(val).trim();
  if (!ascii) return 0;
  if (ascii.includes(':')) {
    const parts = ascii.split(':').map((p) => Number(p) || 0);
    return (parts[0] || 0) + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600;
  }
  const n = Number(ascii);
  return Number.isFinite(n) ? n : 0;
}

function collectEvents(rec: DailyDeviationSourceRecord): string[] {
  const parts = [
    rec.processEvents,
    rec.kilnStopCauses ? `کوره: ${rec.kilnStopCauses}` : '',
    rec.millStopCauses ? `آسیاب سیمان: ${rec.millStopCauses}` : '',
    rec.rawMillStopCauses ? `آسیاب مواد: ${rec.rawMillStopCauses}` : '',
    rec.crusherStopCauses ? `سنگ‌شکن: ${rec.crusherStopCauses}` : '',
  ]
    .filter((x): x is string => Boolean(x && x.trim() && x.trim() !== '-'))
    .flatMap((x) => x.split(/[|؛\n]+/).map((s) => s.trim()).filter(Boolean));

  return Array.from(new Set(parts));
}

function formatReadableJalaliDate(normalizedDate: string): string {
  const parts = normalizedDate.split('/');
  if (parts.length !== 3) return toPersianDigits(normalizedDate);
  const pk = makePeriodKey(Number(parts[0]), Number(parts[1]));
  const monthLabel = formatPeriodKeyLabel(pk);
  return `${toPersianDigits(Number(parts[2]))} ${monthLabel}`;
}

export const DeviationsEventsRegister: React.FC<DeviationsEventsRegisterProps> = ({
  records: recordsProp,
  periodTitle: periodTitleProp,
  thermalTarget: thermalTargetProp,
  electricalTarget: electricalTargetProp,
  tolerancePct: tolerancePctProp,
  onSelectDay,
}) => {
  const isControlled = Array.isArray(recordsProp);

  const periodCtx = usePeriod();
  const { settings } = useAppSettings();
  const {
    baselines,
    error: baselinesError,
    reload: reloadBaselines,
  } = useBaselinesConfig();

  // بارگذاری مستقیم از فایل‌های JSON پوشه public وقتی کامپوننت به شکل ساب‌تب مستقل استفاده می‌شود
  const [fetchedRecords, setFetchedRecords] = useState<DailyDeviationSourceRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(!isControlled);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);

  const loadStandaloneData = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    const errors: string[] = [];
    try {
      const readFile = async (path: string): Promise<Record<string, any>> => {
        try {
          return await fetchPublicJson<Record<string, any>>(path, {
            forceRefresh,
            validate: (d) => Boolean(d && typeof d === 'object' && !Array.isArray(d)),
          });
        } catch (err) {
          errors.push(formatDataLoadError(path, err));
          return {};
        }
      };

      const [prodLogs, stopLogs] = await Promise.all([
        readFile(DATA_MANIFEST.operationsLogs.productionReport),
        readFile(DATA_MANIFEST.operationsLogs.departmentStops),
      ]);

      const mergedByDate = new Map<string, DailyDeviationSourceRecord>();

      const upsertPeriodMap = (
        mapObj: Record<string, any>,
        kind: 'prod' | 'stops'
      ) => {
        Object.entries(mapObj || {}).forEach(([rawKey, entry]) => {
          const parsedKey = parsePeriodKey(rawKey);
          const canonicalKey = parsedKey?.key || rawKey;
          const days: any[] = Array.isArray(entry?.days)
            ? entry.days
            : Array.isArray(entry?.dailyRecords)
            ? entry.dailyRecords
            : [];

          days.forEach((d) => {
            const norm = normalizeJalaliDate(
              d?.jalaliDate || d?.date || d?.Date,
              canonicalKey,
              Number(d?.dayNumber)
            );
            if (!norm) return;

            const existing = mergedByDate.get(norm.date) || {
              dayNumber: Number(norm.date.split('/')[2]),
              jalaliDate: norm.date,
              periodKey: norm.periodKey,
            };

            if (kind === 'prod') {
              const spec = d?.specificEnergy || {};
              existing.secThermalKcalKg = Number(
                d?.secThermalKcalKg ?? spec?.secThermalKcalKg ?? existing.secThermalKcalKg ?? 0
              );
              existing.secElectricalKwhTon = Number(
                d?.secElectricalKwhTon ??
                  spec?.secElectricKwhTon ??
                  spec?.secElectricalKwhTon ??
                  existing.secElectricalKwhTon ??
                  0
              );
              if (d?.processEvents) {
                existing.processEvents = String(d.processEvents);
              }
            } else {
              const depts = d?.departments || {};
              existing.kilnStopHours = parseHoursValue(depts?.kiln?.stopHours);
              existing.millStopHours = parseHoursValue(depts?.cementMill?.stopHours);
              existing.rawMillStopHours = parseHoursValue(depts?.rawMill?.stopHours);
              existing.crusherStopHours = parseHoursValue(depts?.crusher?.stopHours);
              existing.kilnStopCauses = depts?.kiln?.stopCauses || '';
              existing.millStopCauses = depts?.cementMill?.stopCauses || '';
              existing.rawMillStopCauses = depts?.rawMill?.stopCauses || '';
              existing.crusherStopCauses = depts?.crusher?.stopCauses || '';
            }

            mergedByDate.set(norm.date, existing);
          });
        });
      };

      upsertPeriodMap(prodLogs, 'prod');
      upsertPeriodMap(stopLogs, 'stops');

      setFetchedRecords(Array.from(mergedByDate.values()));
      setLoadErrors(errors);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isControlled) {
      void loadStandaloneData(false);
    }
  }, [isControlled, loadStandaloneData]);

  // مقادیر هدف و تلرانس از props یا config/baselines.json + تنظیمات سامانه
  const effectiveThermalTarget =
    thermalTargetProp !== undefined && thermalTargetProp > 0
      ? thermalTargetProp
      : baselines?.target_thermal_kcal_kg ?? 0;

  const effectiveElectricalTarget =
    electricalTargetProp !== undefined && electricalTargetProp > 0
      ? electricalTargetProp
      : baselines?.target_electric_kwh_ton ?? 0;

  const effectiveTolerancePct =
    tolerancePctProp !== undefined
      ? tolerancePctProp
      : settings.deviationThreshold > 0
      ? settings.deviationThreshold
      : Math.max(
          baselines?.tolerance_electric_pct ?? 0,
          baselines?.tolerance_thermal_pct ?? 0
        );

  // نرمال‌سازی و مرتب‌سازی یکپارچه تمام رکوردهای موجود
  const normalizedAllRecords = useMemo<NormalizedSourceRecord[]>(() => {
    const rawList = isControlled ? recordsProp || [] : fetchedRecords;
    const result: NormalizedSourceRecord[] = [];

    rawList.forEach((rec, idx) => {
      const norm = normalizeJalaliDate(
        rec.jalaliDate,
        rec.periodKey,
        rec.dayNumber
      );
      if (!norm) return;
      result.push({
        ...rec,
        dayNumber: rec.dayNumber ?? Number(norm.date.split('/')[2]) ?? idx + 1,
        jalaliDate: norm.date,
        periodKey: norm.periodKey,
        normalizedDate: norm.date,
        dateNum: norm.num,
        canonicalPeriodKey: norm.periodKey,
      });
    });

    return result.sort((a, b) => a.dateNum - b.dateNum);
  }, [isControlled, recordsProp, fetchedRecords]);

  // حدود واقعی داده‌های موجود در JSON
  const dataBounds = useMemo(() => {
    if (normalizedAllRecords.length === 0) {
      return { minDate: '', maxDate: '', minNum: 0, maxNum: 0 };
    }
    const first = normalizedAllRecords[0];
    const last = normalizedAllRecords[normalizedAllRecords.length - 1];
    return {
      minDate: first.normalizedDate,
      maxDate: last.normalizedDate,
      minNum: first.dateNum,
      maxNum: last.dateNum,
    };
  }, [normalizedAllRecords]);

  // کنترل بازه زمانی مستقل در هدر این زیرتب
  const [rangeMode, setRangeMode] = useState<RangeMode>('header');
  const [draftFrom, setDraftFrom] = useState<string>('');
  const [draftTo, setDraftTo] = useState<string>('');
  const [appliedFrom, setAppliedFrom] = useState<string>('');
  const [appliedTo, setAppliedTo] = useState<string>('');
  const [rangeError, setRangeError] = useState<string>('');
  const [rangeNotice, setRangeNotice] = useState<string>('');

  const [filterMode, setFilterMode] = useState<DeviationFilter>('all_deviated');
  const [searchText, setSearchText] = useState('');

  // همگام‌سازی خودکار ورودی‌های تاریخ وقتی کاربر در حالت «همگام با هدر» است یا داده تازه لود می‌شود
  const headerRangeInfo = useMemo(() => {
    const keys = sortPeriodKeys(periodCtx.activeCalendarKeys || []);
    if (keys.length === 0) return { fromDate: '', toDate: '', keys: [] as string[] };
    const first = parsePeriodKey(keys[0]);
    const last = parsePeriodKey(keys[keys.length - 1]);
    if (!first || !last) return { fromDate: '', toDate: '', keys };
    const maxDay = getDaysInJalaliMonth(last.year, last.month);
    return {
      fromDate: `${first.year}/${pad2(first.month)}/01`,
      toDate: `${last.year}/${pad2(last.month)}/${pad2(maxDay)}`,
      keys,
    };
  }, [periodCtx.activeCalendarKeys]);

  // محاسبه بازه عددی و برچسب خوانای بازه فعال (بدون نمایش «—»)
  const activeRange = useMemo<{
    fromNum: number;
    toNum: number;
    fromDate: string;
    toDate: string;
    label: string;
  }>(() => {
    if (rangeMode === 'all' && dataBounds.minDate && dataBounds.maxDate) {
      return {
        fromNum: dataBounds.minNum,
        toNum: dataBounds.maxNum,
        fromDate: dataBounds.minDate,
        toDate: dataBounds.maxDate,
        label: `کل داده‌های موجود (${formatReadableJalaliDate(dataBounds.minDate)} تا ${formatReadableJalaliDate(dataBounds.maxDate)})`,
      };
    }

    if (rangeMode === 'last30' && normalizedAllRecords.length > 0) {
      const sliceStart = Math.max(0, normalizedAllRecords.length - 30);
      const startRec = normalizedAllRecords[sliceStart];
      const endRec = normalizedAllRecords[normalizedAllRecords.length - 1];
      return {
        fromNum: startRec.dateNum,
        toNum: endRec.dateNum,
        fromDate: startRec.normalizedDate,
        toDate: endRec.normalizedDate,
        label: `۳۰ روز اخیر دارای داده (${formatReadableJalaliDate(startRec.normalizedDate)} تا ${formatReadableJalaliDate(endRec.normalizedDate)})`,
      };
    }

    if (rangeMode === 'season') {
      const refKey =
        periodCtx.selectedMonthKey ||
        normalizedAllRecords[normalizedAllRecords.length - 1]?.canonicalPeriodKey ||
        '';
      const parsed = parsePeriodKey(refKey);
      if (parsed) {
        const season = getSeasonForMonth(parsed.month);
        const months = getSeasonMonths(season.id);
        const firstM = parseInt(months[0], 10);
        const lastM = parseInt(months[months.length - 1], 10);
        const maxDay = getDaysInJalaliMonth(parsed.year, lastM);
        const fromDate = `${parsed.year}/${pad2(firstM)}/01`;
        const toDate = `${parsed.year}/${pad2(lastM)}/${pad2(maxDay)}`;
        return {
          fromNum: parsed.year * 10000 + firstM * 100 + 1,
          toNum: parsed.year * 10000 + lastM * 100 + maxDay,
          fromDate,
          toDate,
          label: formatSeasonLabel(parsed.yearStr, season.id, { persianDigits: true }),
        };
      }
    }

    if (rangeMode === 'custom' && appliedFrom && appliedTo) {
      const nf = normalizeJalaliDate(appliedFrom);
      const nt = normalizeJalaliDate(appliedTo);
      if (nf && nt) {
        const lo = nf.num <= nt.num ? nf : nt;
        const hi = nf.num <= nt.num ? nt : nf;
        return {
          fromNum: lo.num,
          toNum: hi.num,
          fromDate: lo.date,
          toDate: hi.date,
          label:
            lo.date === hi.date
              ? formatReadableJalaliDate(lo.date)
              : `${formatReadableJalaliDate(lo.date)} تا ${formatReadableJalaliDate(hi.date)}`,
        };
      }
    }

    // حالت پیش‌فرض: همگام با هدر (تقویم سراسری یا عنوان ارسالی از والد)
    if (isControlled && periodTitleProp) {
      return {
        fromNum: 0,
        toNum: 99999999,
        fromDate: dataBounds.minDate,
        toDate: dataBounds.maxDate,
        label: periodTitleProp,
      };
    }

    if (headerRangeInfo.fromDate && headerRangeInfo.toDate) {
      const nf = normalizeJalaliDate(headerRangeInfo.fromDate);
      const nt = normalizeJalaliDate(headerRangeInfo.toDate);
      if (nf && nt) {
        const headerLabel =
          periodCtx.activePeriodLabel &&
          periodCtx.activePeriodLabel.trim() &&
          periodCtx.activePeriodLabel.trim() !== '—' &&
          periodCtx.activePeriodLabel.trim() !== 'انتخاب دوره'
            ? periodCtx.activePeriodLabel
            : headerRangeInfo.keys.length === 1
            ? formatPeriodKeyLabel(headerRangeInfo.keys[0])
            : `${formatPeriodKeyLabel(headerRangeInfo.keys[0])} تا ${formatPeriodKeyLabel(headerRangeInfo.keys[headerRangeInfo.keys.length - 1])}`;

        return {
          fromNum: nf.num,
          toNum: nt.num,
          fromDate: nf.date,
          toDate: nt.date,
          label: headerLabel,
        };
      }
    }

    if (dataBounds.minDate && dataBounds.maxDate) {
      return {
        fromNum: dataBounds.minNum,
        toNum: dataBounds.maxNum,
        fromDate: dataBounds.minDate,
        toDate: dataBounds.maxDate,
        label: `${formatReadableJalaliDate(dataBounds.minDate)} تا ${formatReadableJalaliDate(dataBounds.maxDate)}`,
      };
    }

    return {
      fromNum: 0,
      toNum: 0,
      fromDate: '',
      toDate: '',
      label: 'در حال تعیین بازه زمانی',
    };
  }, [
    rangeMode,
    dataBounds,
    normalizedAllRecords,
    periodCtx.selectedMonthKey,
    periodCtx.activePeriodLabel,
    appliedFrom,
    appliedTo,
    headerRangeInfo,
    isControlled,
    periodTitleProp,
  ]);

  // پرکردن خودکار فیلدهای «از تاریخ» / «تا تاریخ» مطابق بازه فعال وقتی کاربر در حال انتخاب دستی نیست
  useEffect(() => {
    if (rangeMode !== 'custom') {
      if (activeRange.fromDate) setDraftFrom(activeRange.fromDate);
      if (activeRange.toDate) setDraftTo(activeRange.toDate);
      setRangeError('');
      setRangeNotice('');
    }
  }, [rangeMode, activeRange.fromDate, activeRange.toDate]);

  // رکوردهای خام واقع در بازه فعال (برای تفکیک دقیق «بدون داده در JSON» از «بدون انحراف»)
  const recordsInRange = useMemo(() => {
    if (activeRange.fromNum === 0 && activeRange.toNum === 0) return [];
    return normalizedAllRecords.filter(
      (rec) => rec.dateNum >= activeRange.fromNum && rec.dateNum <= activeRange.toNum
    );
  }, [normalizedAllRecords, activeRange.fromNum, activeRange.toNum]);

  const realDaysCount = useMemo(
    () => new Set(recordsInRange.map((r) => r.normalizedDate)).size,
    [recordsInRange]
  );

  // استخراج ردیف‌های دارای انحراف در بازه فعال
  const deviatedRows = useMemo<DeviationRow[]>(() => {
    const factor = 1 + Math.max(0, effectiveTolerancePct) / 100;

    return recordsInRange
      .map((rec, idx) => {
        const tTarget = Number(rec.secThermalTarget ?? effectiveThermalTarget ?? 0);
        const eTarget = Number(rec.secElectricalTarget ?? effectiveElectricalTarget ?? 0);
        const tActual = Number(rec.secThermalKcalKg ?? 0);
        const eActual = Number(rec.secElectricalKwhTon ?? 0);

        const thermalDeviated = tTarget > 0 && tActual > tTarget * factor;
        const electricalDeviated = eTarget > 0 && eActual > eTarget * factor;

        const thermalDiff = tActual - tTarget;
        const electricalDiff = eActual - eTarget;

        const thermalPct = tTarget > 0 ? (thermalDiff / tTarget) * 100 : 0;
        const electricalPct = eTarget > 0 ? (electricalDiff / eTarget) * 100 : 0;

        const totalStopHours =
          Number(rec.kilnStopHours ?? 0) +
          Number(rec.millStopHours ?? 0) +
          Number(rec.rawMillStopHours ?? 0) +
          Number(rec.crusherStopHours ?? 0);

        return {
          id: `${rec.canonicalPeriodKey}-${rec.normalizedDate}-${idx}`,
          dayNumber: rec.dayNumber,
          jalaliDate: rec.normalizedDate,
          dateNum: rec.dateNum,
          periodKey: rec.canonicalPeriodKey,
          thermalActual: tActual,
          thermalTarget: tTarget,
          thermalDiff,
          thermalPct,
          thermalDeviated,
          electricalActual: eActual,
          electricalTarget: eTarget,
          electricalDiff,
          electricalPct,
          electricalDeviated,
          events: collectEvents(rec),
          totalStopHours,
        };
      })
      .filter((r) => r.thermalDeviated || r.electricalDeviated);
  }, [recordsInRange, effectiveThermalTarget, effectiveElectricalTarget, effectiveTolerancePct]);

  // اعمال فیلتر نوع انحراف و جستجو برای جدول و خروجی CSV
  const filteredRows = useMemo(() => {
    const q = toAsciiDigits(searchText).trim().toLowerCase();
    return deviatedRows.filter((r) => {
      if (filterMode === 'thermal_only' && !r.thermalDeviated) return false;
      if (filterMode === 'electrical_only' && !r.electricalDeviated) return false;
      if (filterMode === 'both' && !(r.thermalDeviated && r.electricalDeviated)) return false;

      if (!q) return true;
      const haystack = toAsciiDigits(`${r.jalaliDate} ${r.events.join(' ')}`).toLowerCase();
      return haystack.includes(q);
    });
  }, [deviatedRows, filterMode, searchText]);

  // کارت‌های آماری دقیقاً همگام با بازه زمانی فعال
  const summary = useMemo(() => {
    const thermalCount = deviatedRows.filter((r) => r.thermalDeviated).length;
    const electricalCount = deviatedRows.filter((r) => r.electricalDeviated).length;
    const bothCount = deviatedRows.filter((r) => r.thermalDeviated && r.electricalDeviated).length;
    const withEventsCount = deviatedRows.filter((r) => r.events.length > 0).length;
    return { thermalCount, electricalCount, bothCount, withEventsCount };
  }, [deviatedRows]);

  const clampNormalizedToBounds = useCallback(
    (norm: { date: string; num: number; periodKey: string }) => {
      if (!dataBounds.minDate || !dataBounds.maxDate) return { norm, clamped: false };
      if (norm.num < dataBounds.minNum) {
        const minNorm = normalizeJalaliDate(dataBounds.minDate);
        return { norm: minNorm || norm, clamped: true };
      }
      if (norm.num > dataBounds.maxNum) {
        const maxNorm = normalizeJalaliDate(dataBounds.maxDate);
        return { norm: maxNorm || norm, clamped: true };
      }
      return { norm, clamped: false };
    },
    [dataBounds]
  );

  const commitCustomDatePair = useCallback(
    (rawFrom: string, rawTo: string) => {
      const parsedFrom = normalizeJalaliDate(rawFrom);
      const parsedTo = normalizeJalaliDate(rawTo);
      if (!parsedFrom || !parsedTo) {
        setRangeError('لطفاً تاریخ شروع و پایان معتبر شمسی انتخاب کنید.');
        setRangeNotice('');
        return;
      }

      const clampedFrom = clampNormalizedToBounds(parsedFrom);
      const clampedTo = clampNormalizedToBounds(parsedTo);
      const isReversed = clampedFrom.norm.num > clampedTo.norm.num;
      const lo = isReversed ? clampedTo.norm.date : clampedFrom.norm.date;
      const hi = isReversed ? clampedFrom.norm.date : clampedTo.norm.date;

      setDraftFrom(lo);
      setDraftTo(hi);
      setAppliedFrom(lo);
      setAppliedTo(hi);
      setRangeMode('custom');
      setRangeError('');

      if (isReversed) {
        setRangeNotice('تاریخ شروع از تاریخ پایان بزرگ‌تر بود؛ بازه به‌صورت خودکار مرتب شد.');
      } else if (clampedFrom.clamped || clampedTo.clamped) {
        setRangeNotice(
          `تاریخ انتخابی به بازه داده‌های موجود (${toPersianDigits(dataBounds.minDate)} تا ${toPersianDigits(dataBounds.maxDate)}) محدود شد.`
        );
      } else {
        setRangeNotice('');
      }
    },
    [clampNormalizedToBounds, dataBounds.minDate, dataBounds.maxDate]
  );

  const handlePickFromDate = useCallback(
    (nextFrom: string) => {
      if (!nextFrom) {
        setDraftFrom('');
        setRangeError('');
        setRangeNotice('');
        return;
      }
      const fallbackTo = draftTo || appliedTo || activeRange.toDate || dataBounds.maxDate || nextFrom;
      commitCustomDatePair(nextFrom, fallbackTo);
    },
    [draftTo, appliedTo, activeRange.toDate, dataBounds.maxDate, commitCustomDatePair]
  );

  const handlePickToDate = useCallback(
    (nextTo: string) => {
      if (!nextTo) {
        setDraftTo('');
        setRangeError('');
        setRangeNotice('');
        return;
      }
      const fallbackFrom = draftFrom || appliedFrom || activeRange.fromDate || dataBounds.minDate || nextTo;
      commitCustomDatePair(fallbackFrom, nextTo);
    },
    [draftFrom, appliedFrom, activeRange.fromDate, dataBounds.minDate, commitCustomDatePair]
  );

  const handleApplyCustomRange = () => {
    commitCustomDatePair(draftFrom, draftTo);
  };

  const handleResetToHeader = () => {
    setRangeMode('header');
    setAppliedFrom('');
    setAppliedTo('');
    setRangeError('');
    setRangeNotice('');
  };

  const handleExportCsv = () => {
    if (filteredRows.length === 0) return;
    const headers = [
      'تاریخ شمسی',
      'بازه فعال',
      'SEC حرارتی واقعی',
      'هدف حرارتی',
      'انحراف حرارتی (%)',
      'SEC الکتریکی واقعی',
      'هدف الکتریکی',
      'انحراف الکتریکی (%)',
      'مجموع توقف (ساعت)',
      'رویدادهای فرایندی',
    ];
    const lines = filteredRows.map((r) =>
      [
        r.jalaliDate,
        `"${activeRange.label.replace(/"/g, '""')}"`,
        r.thermalActual.toFixed(2),
        r.thermalTarget.toFixed(2),
        r.thermalPct.toFixed(1),
        r.electricalActual.toFixed(2),
        r.electricalTarget.toFixed(2),
        r.electricalPct.toFixed(1),
        r.totalStopHours.toFixed(1),
        `"${r.events.join(' | ').replace(/"/g, '""')}"`,
      ].join(',')
    );
    const bom = '\uFEFF';
    const blob = new Blob([bom + [headers.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTag = `${activeRange.fromDate || 'all'}_to_${activeRange.toDate || 'all'}`.replace(/\//g, '-');
    a.download = `انحرافات_SEC_و_رویدادها_${safeTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const combinedErrors = useMemo(
    () => [baselinesError, ...loadErrors].filter(Boolean) as string[],
    [baselinesError, loadErrors]
  );

  return (
    <div className="enms-card p-4 space-y-4" dir="rtl">
      {/* هدر اصلی + برچسب خوانای بازه فعال و شمارش روزهای واقعی */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[var(--color-border)]">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h3 className="font-bold text-sm text-[var(--color-text-primary)] flex items-center gap-2 flex-wrap">
              <span>دفترچه جامع انحرافات SEC (حرارتی و الکتریکی) و رویدادهای فرایندی</span>
              <span className="px-2 py-0.5 rounded-md text-[11px] bg-[var(--color-primary-bg)] text-[var(--color-primary)] border border-[var(--color-primary)]/30 font-semibold">
                {activeRange.label}
              </span>
            </h3>
            <p className="text-[11px] text-[var(--color-text-muted)] mt-1 flex items-center gap-2 flex-wrap">
              <span>
                روزهای واقعی دارای داده در بازه:{' '}
                <strong className="font-mono text-[var(--color-text-primary)]">
                  {toPersianDigits(realDaysCount)} روز
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                آستانه مجاز:{' '}
                <strong className="font-mono text-[var(--color-text-secondary)]">
                  {toPersianDigits(effectiveTolerancePct)}٪
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                هدف حرارتی: {toPersianDigits(effectiveThermalTarget)} | هدف الکتریکی: {toPersianDigits(effectiveElectricalTarget)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="جستجو در تاریخ یا رویداد..."
            className="enms-input text-xs py-1.5 px-3 w-48"
          />
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="enms-button enms-button-secondary text-xs flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>خروجی CSV</span>
          </button>
        </div>
      </div>

      {/* نوار کنترل بازه زمانی مستقل در هدر بخش */}
      <div className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] space-y-2.5 overflow-visible">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* انتخابگرهای یکپارچه تقویم شمسی از تاریخ / تا تاریخ + اعمال و ریست */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--color-text-primary)] ml-1">
              <Calendar className="w-4 h-4 text-[var(--color-primary)]" />
              <span>بازه زمانی مستقل:</span>
            </span>

            <div className="inline-flex items-center gap-1.5">
              <span className="text-[var(--color-text-muted)]">از تاریخ:</span>
              <EnmsDatePicker
                mode="single"
                compact
                align="start"
                value={draftFrom}
                onChange={handlePickFromDate}
                minDate={dataBounds.minDate || undefined}
                maxDate={dataBounds.maxDate || undefined}
                placeholder="انتخاب تاریخ شروع"
                className="w-36"
              />
            </div>

            <div className="inline-flex items-center gap-1.5">
              <span className="text-[var(--color-text-muted)]">تا تاریخ:</span>
              <EnmsDatePicker
                mode="single"
                compact
                align="start"
                value={draftTo}
                onChange={handlePickToDate}
                minDate={dataBounds.minDate || undefined}
                maxDate={dataBounds.maxDate || undefined}
                placeholder="انتخاب تاریخ پایان"
                className="w-36"
              />
            </div>

            <button
              type="button"
              onClick={handleApplyCustomRange}
              className="enms-button enms-button-primary text-xs py-1 px-3"
            >
              اعمال بازه
            </button>

            <button
              type="button"
              onClick={handleResetToHeader}
              className="enms-button enms-button-secondary text-xs py-1 px-2.5 inline-flex items-center gap-1"
              title="بازگشت به بازه تقویم سراسری هدر"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>ریست به تقویم سراسری</span>
            </button>
          </div>

          {/* میانبرهای سریع بازه */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: 'header', label: 'همگام با هدر' },
                { id: 'last30', label: '۳۰ روز اخیر' },
                { id: 'season', label: 'فصل' },
                { id: 'all', label: 'کل داده‌های موجود' },
              ] as const
            ).map((btn) => {
              const active = rangeMode === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    setRangeMode(btn.id);
                    setRangeError('');
                    setRangeNotice('');
                  }}
                  className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--color-primary)] text-slate-950 border-[var(--color-primary)] font-bold'
                      : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:border-[var(--color-primary)]'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        </div>

        {rangeError && (
          <div className="text-[11px] text-rose-500 font-semibold">
            {rangeError}
          </div>
        )}

        {rangeNotice && !rangeError && (
          <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
            {rangeNotice}
          </div>
        )}
      </div>

      {/* بنر خطای بارگذاری فایل‌های JSON */}
      {combinedErrors.length > 0 && (
        <DataErrorBanner
          title="خطا در دریافت داده‌های پایش انحرافات"
          errors={combinedErrors}
          onRetry={() => {
            reloadBaselines();
            if (!isControlled) void loadStandaloneData(true);
          }}
        />
      )}

      {/* کارت‌های آماری همگام با بازه فعال */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-2.5 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex items-center justify-between">
          <span className="text-[var(--color-text-muted)] flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-rose-500" /> انحراف حرارتی
          </span>
          <strong className="font-mono text-rose-500">
            {toPersianDigits(summary.thermalCount)} روز
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex items-center justify-between">
          <span className="text-[var(--color-text-muted)] flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-amber-500" /> انحراف الکتریکی
          </span>
          <strong className="font-mono text-amber-500">
            {toPersianDigits(summary.electricalCount)} روز
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex items-center justify-between">
          <span className="text-[var(--color-text-muted)]">تلاقی هر دو انحراف</span>
          <strong className="font-mono text-[var(--color-primary)]">
            {toPersianDigits(summary.bothCount)} روز
          </strong>
        </div>
        <div className="p-2.5 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex items-center justify-between">
          <span className="text-[var(--color-text-muted)] flex items-center gap-1">
            <Wrench className="w-3.5 h-3.5 text-sky-500" /> دارای رویداد ثبت‌شده
          </span>
          <strong className="font-mono text-[var(--color-text-primary)]">
            {toPersianDigits(summary.withEventsCount)} روز
          </strong>
        </div>
      </div>

      {/* فیلترهای نوع انحراف */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-[var(--color-text-muted)] flex items-center gap-1 ml-1">
          <Filter className="w-3.5 h-3.5" /> فیلتر:
        </span>
        {(
          [
            ['all_deviated', `همه انحراف‌ها (${toPersianDigits(deviatedRows.length)})`],
            ['thermal_only', `فقط حرارتی (${toPersianDigits(summary.thermalCount)})`],
            ['electrical_only', `فقط الکتریکی (${toPersianDigits(summary.electricalCount)})`],
            ['both', `هم‌زمان هر دو (${toPersianDigits(summary.bothCount)})`],
          ] as [DeviationFilter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterMode(key)}
            className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
              filterMode === key
                ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary)] font-bold'
                : 'bg-[var(--color-bg-card-subtle)] text-[var(--color-text-muted)] border-[var(--color-border)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* وضعیت بارگذاری / تفکیک دقیق وضعیت‌های خالی / جدول */}
      {isLoading ? (
        <div className="p-10 flex items-center justify-center gap-2 text-xs text-[var(--color-text-muted)] border border-dashed border-[var(--color-border)] rounded-xl">
          <div className="w-5 h-5 border-2 border-[var(--color-primary)] border-t-transparent rounded-full animate-spin" />
          <span>در حال بارگذاری و نرمال‌سازی داده‌های روزانه از فایل‌های JSON...</span>
        </div>
      ) : realDaysCount === 0 ? (
        <div className="p-8 text-center space-y-2 border border-dashed border-amber-500/40 bg-amber-500/5 rounded-xl">
          <Database className="w-7 h-7 text-amber-500 mx-auto" />
          <p className="text-sm font-bold text-[var(--color-text-primary)]">
            بدون داده در فایل‌های JSON برای بازه انتخاب‌شده
          </p>
          <p className="text-xs text-[var(--color-text-muted)]">
            در بازه <strong>{activeRange.label}</strong> هیچ رکورد روزانه‌ای در فایل‌های{' '}
            <span className="font-mono" dir="ltr">daily-production-report.json</span> و{' '}
            <span className="font-mono" dir="ltr">department-stops-log.json</span> ثبت نشده است.
          </p>
          {dataBounds.minDate && dataBounds.maxDate && (
            <button
              type="button"
              onClick={() => setRangeMode('all')}
              className="enms-button enms-button-secondary text-xs mt-2"
            >
              نمایش کل داده‌های موجود ({toPersianDigits(dataBounds.minDate)} تا {toPersianDigits(dataBounds.maxDate)})
            </button>
          )}
        </div>
      ) : deviatedRows.length === 0 ? (
        <div className="p-8 text-center space-y-2 border border-dashed border-emerald-500/40 bg-emerald-500/5 rounded-xl">
          <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
          <p className="text-sm font-bold text-[var(--color-text-primary)]">
            بدون انحراف در بازه انتخاب‌شده
          </p>
          <p className="text-xs text-[var(--color-text-muted)]">
            تمام {toPersianDigits(realDaysCount)} روز دارای داده در بازه{' '}
            <strong>{activeRange.label}</strong> در محدوده هدف و تلرانس مجاز ({toPersianDigits(effectiveTolerancePct)}٪) قرار دارند.
          </p>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="p-6 text-center text-xs text-[var(--color-text-muted)] border border-dashed border-[var(--color-border)] rounded-xl">
          هیچ روزی مطابق با فیلتر نوع انحراف یا عبارت جستجوی واردشده یافت نشد.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="enms-table text-xs w-full">
            <thead>
              <tr>
                <th className="text-right py-2.5 px-2">تاریخ</th>
                <th className="text-right py-2.5 px-2">SEC حرارتی</th>
                <th className="text-right py-2.5 px-2">انحراف حرارتی</th>
                <th className="text-right py-2.5 px-2">SEC الکتریکی</th>
                <th className="text-right py-2.5 px-2">انحراف الکتریکی</th>
                <th className="text-center py-2.5 px-2">توقف (ساعت)</th>
                <th className="text-right py-2.5 px-2 min-w-[260px]">رویدادها و علل فرایندی مرتبط</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => onSelectDay?.(r.dayNumber, r.jalaliDate)}
                  className={onSelectDay ? 'cursor-pointer hover:bg-[var(--color-bg-card-subtle)]/70' : ''}
                >
                  <td className="py-2.5 px-2 font-mono font-bold whitespace-nowrap">
                    {toPersianDigits(r.jalaliDate)}
                  </td>
                  <td className="py-2.5 px-2 font-mono whitespace-nowrap">
                    <span className={r.thermalDeviated ? 'text-rose-500 font-bold' : 'text-[var(--color-text-secondary)]'}>
                      {toPersianDigits(r.thermalActual.toFixed(1))}
                    </span>
                    <span className="text-[10px] text-[var(--color-text-muted)] mr-1">
                      / {toPersianDigits(r.thermalTarget)}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 font-mono whitespace-nowrap">
                    {r.thermalDeviated ? (
                      <span className="enms-badge badge-danger">
                        +{toPersianDigits(r.thermalDiff.toFixed(1))} ({toPersianDigits(r.thermalPct.toFixed(1))}٪)
                      </span>
                    ) : (
                      <span className="text-[var(--color-text-muted)]">مطابق هدف</span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 font-mono whitespace-nowrap">
                    <span className={r.electricalDeviated ? 'text-amber-500 font-bold' : 'text-[var(--color-text-secondary)]'}>
                      {toPersianDigits(r.electricalActual.toFixed(1))}
                    </span>
                    <span className="text-[10px] text-[var(--color-text-muted)] mr-1">
                      / {toPersianDigits(r.electricalTarget)}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 font-mono whitespace-nowrap">
                    {r.electricalDeviated ? (
                      <span className="enms-badge badge-warning">
                        +{toPersianDigits(r.electricalDiff.toFixed(1))} ({toPersianDigits(r.electricalPct.toFixed(1))}٪)
                      </span>
                    ) : (
                      <span className="text-[var(--color-text-muted)]">مطابق هدف</span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 font-mono text-center">
                    {toPersianDigits(r.totalStopHours.toFixed(1))}
                  </td>
                  <td className="py-2.5 px-2 leading-relaxed text-[var(--color-text-secondary)]">
                    {r.events.length > 0 ? r.events.join(' | ') : 'رویداد توقف ثبت نشده (احتمال افت بار/راندمان)'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default DeviationsEventsRegister;