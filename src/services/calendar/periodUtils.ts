import {
  JalaliMonthMeta,
  JalaliSeasonId,
  JalaliSeasonMeta,
  ParsedPeriodKey,
  PeriodMode,
} from './types';
import { JALALI_MONTH_NAMES, getJalaliMonthName } from './jalaliEngine';
import { pad2, toPersianDigits } from './dateUtils';

/**
 * فهرست رسمی ماه‌های شمسی به همراه کد دو‌رقمی (منبع واحد در کل سامانه)
 */
export const JALALI_MONTHS: JalaliMonthMeta[] = JALALI_MONTH_NAMES.map((name, idx) => ({
  code: pad2(idx + 1),
  month: idx + 1,
  name,
}));

/**
 * فهرست رسمی فصول چهارگانه تقویم شمسی (منبع واحد در کل سامانه)
 */
export const JALALI_SEASONS: JalaliSeasonMeta[] = [
  { id: 'spring', label: 'بهار', rangeLabel: 'فروردین تا خرداد', months: ['01', '02', '03'] },
  { id: 'summer', label: 'تابستان', rangeLabel: 'تیر تا شهریور', months: ['04', '05', '06'] },
  { id: 'autumn', label: 'پاییز', rangeLabel: 'مهر تا آذر', months: ['07', '08', '09'] },
  { id: 'winter', label: 'زمستان', rangeLabel: 'دی تا اسفند', months: ['10', '11', '12'] },
];

/**
 * نقشه فصول بر اساس شناسه فصل
 */
export const JALALI_SEASONS_MAP: Record<JalaliSeasonId, JalaliSeasonMeta> = {
  spring: JALALI_SEASONS[0],
  summer: JALALI_SEASONS[1],
  autumn: JALALI_SEASONS[2],
  winter: JALALI_SEASONS[3],
};

/**
 * ساخت کلید استاندارد دوره ماهانه به قالب YYYY_MM (مثلاً 1405_05)
 */
export function makePeriodKey(year: number | string, month: number | string): string {
  const y = String(year).trim();
  const m = pad2(parseInt(String(month), 10) || 1);
  return `${y}_${m}`;
}

/**
 * دریافت نام فارسی ماه از روی کد ماه (مثلاً '05' یا 5 -> 'مرداد')
 */
export function getPersianMonthNameByCode(monthCode: string | number): string {
  const mNum = typeof monthCode === 'number' ? monthCode : parseInt(String(monthCode), 10);
  const name = getJalaliMonthName(mNum);
  if (name) return name;
  return `ماه ${toPersianDigits(String(monthCode))}`;
}

/**
 * تجزیه کلید استاندارد دوره ماهانه (YYYY_MM) به اجزای ساختاریافته
 */
export function parsePeriodKey(periodKey?: string | null): ParsedPeriodKey | null {
  if (!periodKey || typeof periodKey !== 'string') return null;
  const trimmed = periodKey.trim();
  const normalized = trimmed.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const match = normalized.match(/^(\d{4})[_/-](\d{1,2})$/);
  if (!match) return null;

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }

  const monthCode = pad2(month);
  const yearStr = String(year);
  return {
    key: `${yearStr}_${monthCode}`,
    year,
    month,
    yearStr,
    monthCode,
    monthName: getJalaliMonthName(month),
  };
}

/**
 * استخراج فصل متناظر با شماره یا کد ماه
 */
export function getSeasonForMonth(monthCodeOrNum: string | number): JalaliSeasonMeta {
  const mNum =
    typeof monthCodeOrNum === 'number'
      ? monthCodeOrNum
      : parseInt(String(monthCodeOrNum), 10);
  const code = Number.isFinite(mNum) ? pad2(mNum) : '01';
  return JALALI_SEASONS.find((s) => s.months.includes(code)) || JALALI_SEASONS[0];
}

/**
 * دریافت کد ماه‌های یک فصل
 */
export function getSeasonMonths(seasonId: string): string[] {
  const found = JALALI_SEASONS_MAP[seasonId as JalaliSeasonId];
  return found ? found.months : JALALI_SEASONS[0].months;
}

/**
 * مرتب‌سازی صعودی کلیدهای دوره YYYY_MM
 */
export function sortPeriodKeys(keys: string[]): string[] {
  return Array.from(new Set(keys.filter((k) => Boolean(parsePeriodKey(k))))).sort((a, b) => {
    const pa = parsePeriodKey(a);
    const pb = parsePeriodKey(b);
    if (!pa || !pb) return a.localeCompare(b);
    if (pa.year !== pb.year) return pa.year - pb.year;
    return pa.month - pb.month;
  });
}

/**
 * تبدیل کلید خام دوره (مثل 1405_05) به برچسب خوانای فارسی (مثل «مرداد ۱۴۰۵»)
 */
export function formatPeriodKeyLabel(
  periodKey?: string | null,
  options?: { monthNameOverride?: string; persianDigits?: boolean }
): string {
  const parsed = parsePeriodKey(periodKey);
  if (!parsed) {
    return periodKey && periodKey.trim() ? 'دوره نامشخص' : 'انتخاب دوره';
  }
  const usePersian = options?.persianDigits !== false;
  const monthLabel = options?.monthNameOverride?.trim() || parsed.monthName;
  const yearLabel = usePersian ? toPersianDigits(parsed.yearStr) : parsed.yearStr;
  return `${monthLabel} ${yearLabel}`;
}

/**
 * برچسب خوانای فصل و سال (مثل «تابستان ۱۴۰۵»)
 */
export function formatSeasonLabel(
  year: string | number,
  seasonId: string,
  options?: { persianDigits?: boolean; prefix?: string }
): string {
  const usePersian = options?.persianDigits !== false;
  const season = JALALI_SEASONS_MAP[seasonId as JalaliSeasonId] || JALALI_SEASONS[0];
  const yrStr = String(year || '').trim();
  const yearLabel = yrStr ? (usePersian ? toPersianDigits(yrStr) : yrStr) : '';
  const prefix = options?.prefix ? `${options.prefix} ` : '';
  return `${prefix}${season.label}${yearLabel ? ` ${yearLabel}` : ''}`.trim();
}

/**
 * برچسب خوانای سال (مثل «سال ۱۴۰۵»)
 */
export function formatYearlyLabel(
  year: string | number,
  options?: { persianDigits?: boolean; prefix?: string }
): string {
  const usePersian = options?.persianDigits !== false;
  const yrStr = String(year || '').trim();
  const yearLabel = yrStr ? (usePersian ? toPersianDigits(yrStr) : yrStr) : '';
  const prefix = options?.prefix ?? 'سال';
  return yearLabel ? `${prefix} ${yearLabel}`.trim() : prefix;
}

/**
 * برچسب یکپارچه بر اساس حالت انتخابی دوره
 */
export function formatPeriodDisplayLabel(
  mode: PeriodMode | 'all',
  params: {
    monthKey?: string;
    monthNameOverride?: string;
    seasonYear?: string;
    seasonId?: string;
    year?: string;
    totalMonths?: number;
  },
  options?: { persianDigits?: boolean; includeModePrefix?: boolean }
): string {
  const usePersian = options?.persianDigits !== false;
  const withPrefix = options?.includeModePrefix ?? false;

  if (mode === 'monthly') {
    const label = formatPeriodKeyLabel(params.monthKey, {
      monthNameOverride: params.monthNameOverride,
      persianDigits: usePersian,
    });
    return withPrefix ? `دوره مالی: ${label}` : label;
  }

  if (mode === 'seasonal') {
    return formatSeasonLabel(params.seasonYear || '', params.seasonId || 'spring', {
      persianDigits: usePersian,
      prefix: withPrefix ? 'دوره عملکرد: فصل' : undefined,
    });
  }

  if (mode === 'yearly') {
    return formatYearlyLabel(params.year || '', {
      persianDigits: usePersian,
      prefix: withPrefix ? 'عملکرد سال مالی' : 'سال',
    });
  }

  const count = params.totalMonths ?? 0;
  return count > 0
    ? `کل دوره پایش (${usePersian ? toPersianDigits(count) : count} ماه)`
    : 'کل دوره پایش';
}

/**
 * تولید فهرست کلیدهای تقویمی YYYY_MM متناظر با انتخاب فعلی
 */
export function getPeriodKeysForSelection(
  mode: PeriodMode,
  params: {
    monthKey?: string;
    seasonYear?: string;
    seasonId?: string;
    year?: string;
  }
): string[] {
  if (mode === 'monthly') {
    return params.monthKey ? [params.monthKey] : [];
  }
  if (mode === 'seasonal') {
    if (!params.seasonYear) return [];
    return getSeasonMonths(params.seasonId || 'spring').map(
      (mc) => `${params.seasonYear}_${mc}`
    );
  }
  if (!params.year) return [];
  return JALALI_MONTHS.map((m) => `${params.year}_${m.code}`);
}

/**
 * جابه‌جایی به دوره قبلی یا بعدی در فهرست کلیدهای مرتب‌شده
 */
export function stepPeriodKey(
  currentKey: string,
  availableKeys: string[],
  delta: -1 | 1
): string | null {
  const sorted = sortPeriodKeys(availableKeys);
  if (sorted.length === 0) return null;
  const idx = sorted.indexOf(currentKey);
  if (idx === -1) {
    return delta < 0 ? sorted[0] : sorted[sorted.length - 1];
  }
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= sorted.length) return null;
  return sorted[nextIdx];
}

/**
 * جابه‌جایی تقویمی ماه شمسی به ماه قبل یا بعد (بدون وابستگی به وجود داده)
 */
export function shiftJalaliMonthKey(periodKey: string, delta: number): string | null {
  const parsed = parsePeriodKey(periodKey);
  if (!parsed) return null;
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + delta;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return makePeriodKey(nextYear, nextMonth);
}
