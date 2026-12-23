import { JalaliDate, GregorianDate, DateRange, HolidayItem, CalendarPreset, CalendarFormatOptions } from './types';
import {
  JALALI_MONTH_NAMES,
  gregorianToJalali,
  jalaliToGregorian,
  getDaysInJalaliMonth,
} from './jalaliEngine';
import { DATA_MANIFEST, fetchPublicJson, formatDataLoadError } from '../dataManifest';

const HOLIDAYS_STORAGE_KEY = 'enms_calendar_holidays_v1';

function readCachedHolidays(): HolidayItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(HOLIDAYS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as HolidayItem[];
    }
  } catch {
    localStorage.removeItem(HOLIDAYS_STORAGE_KEY);
  }
  return [];
}

let holidays: HolidayItem[] = readCachedHolidays();
let holidaysLoaded = false;
let holidaysLoadError: string | null = null;

export function getHolidaysLoadError(): string | null {
  return holidaysLoadError;
}

export async function loadHolidaysData(forceRefresh = false): Promise<HolidayItem[]> {
  if (!forceRefresh && holidaysLoaded && holidays.length > 0) return holidays;
  try {
    const loaded = await fetchPublicJson<HolidayItem[]>(DATA_MANIFEST.calendar.holidays, {
      forceRefresh,
      validate: (d) => Array.isArray(d),
    });
    holidays = loaded;
    holidaysLoaded = true;
    holidaysLoadError = null;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(HOLIDAYS_STORAGE_KEY, JSON.stringify(loaded));
      } catch {
        // ignore quota errors
      }
    }
    return holidays;
  } catch (err) {
    holidaysLoadError = formatDataLoadError(DATA_MANIFEST.calendar.holidays, err);
    throw err;
  }
}

// پیش‌بارگذاری غیرمسدودکننده در مرورگر جهت دسترسی همگام getHolidayInfo
if (typeof window !== 'undefined') {
  void loadHolidaysData().catch((err) => {
    console.error(formatDataLoadError(DATA_MANIFEST.calendar.holidays, err));
  });
}

export const PERSIAN_MONTH_NAMES: readonly string[] = JALALI_MONTH_NAMES;

export const PERSIAN_WEEK_DAYS = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنج‌شنبه',
  'جمعه',
];

export const PERSIAN_WEEK_DAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

/**
 * تبدیل ارقام انگلیسی به ارقام فارسی
 */
export function toPersianDigits(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return str.replace(/[0-9]/g, (w) => persianDigits[+w]);
}

/**
 * پد کردن اعداد دو رقمی (مثلاً 5 به '05')
 */
export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/**
 * دریافت تاریخ امروز به فرمت شمسی
 */
export function getTodayJalali(): JalaliDate {
  const now = new Date();
  return gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * فرمت تاریخ جلالی به رشته YYYY/MM/DD
 */
export function formatJalaliToString(j: JalaliDate, usePersianDigits: boolean = false): string {
  const formatted = `${j.year}/${pad2(j.month)}/${pad2(j.day)}`;
  return usePersianDigits ? toPersianDigits(formatted) : formatted;
}

/**
 * پارس کردن رشته YYYY/MM/DD شمسی به آبجکت JalaliDate
 */
export function parseJalaliString(str: string): JalaliDate | null {
  if (!str) return null;
  // تبدیل اعداد فارسی و عربی به انگلیسی قبل از پارس
  const normalized = String(str)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim()
    .replace(/[-–.\s]+/g, '/');

  const match = normalized.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (!match) return null;

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    year < 1200 ||
    year > 1600 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const maxDay = getDaysInJalaliMonth(year, month);
  return { year, month, day: Math.min(day, maxDay) };
}

/**
 * بررسی اینکه آیا تاریخ مشخصی تعطیل رسمی است یا خیر
 */
export function getHolidayInfo(year: number, month: number, day: number): HolidayItem | null {
  const monthDay = `${pad2(month)}/${pad2(day)}`;
  const fullDate = `${year}/${pad2(month)}/${pad2(day)}`;

  // اول بررسی تاریخ‌های سالانه و سپس تاریخ‌های ثابت سال جاری
  const matched = holidays.find((h) => h.date === fullDate || h.date === monthDay);
  return matched || null;
}

/**
 * محاسبه روز هفته در تقویم شمسی (۰ = شنبه، ۶ = جمعه)
 */
export function getDayOfWeekJalali(year: number, month: number, day: number): number {
  const g = jalaliToGregorian(year, month, day);
  const date = new Date(g.year, g.month - 1, g.day);
  // در جاوااسکریپت: 0 = یکشنبه، 6 = شنبه
  // در تقویم ایرانی: 0 = شنبه، 6 = جمعه
  const jsDay = date.getDay();
  return (jsDay + 1) % 7;
}

/**
 * تولید بازه زمانی پیش‌فرض بر اساس Preset
 */
export function getPresetDateRange(preset: CalendarPreset): DateRange {
  const today = getTodayJalali();
  const todayStr = formatJalaliToString(today);

  switch (preset) {
    case 'today':
      return { startDate: todayStr, endDate: todayStr };
    case 'thisMonth': {
      const days = getDaysInJalaliMonth(today.year, today.month);
      return {
        startDate: `${today.year}/${pad2(today.month)}/01`,
        endDate: `${today.year}/${pad2(today.month)}/${pad2(days)}`,
      };
    }
    case 'thisYear': {
      const daysInEsfand = getDaysInJalaliMonth(today.year, 12);
      return {
        startDate: `${today.year}/01/01`,
        endDate: `${today.year}/12/${pad2(daysInEsfand)}`,
      };
    }
    case 'thisQuarter': {
      const q = Math.ceil(today.month / 3);
      const startMonth = (q - 1) * 3 + 1;
      const endMonth = q * 3;
      const endDays = getDaysInJalaliMonth(today.year, endMonth);
      return {
        startDate: `${today.year}/${pad2(startMonth)}/01`,
        endDate: `${today.year}/${pad2(endMonth)}/${pad2(endDays)}`,
      };
    }
    default:
      return { startDate: todayStr, endDate: todayStr };
  }
}
