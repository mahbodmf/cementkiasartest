export interface JalaliDate {
  year: number;
  month: number;
  day: number;
}

export interface GregorianDate {
  year: number;
  month: number;
  day: number;
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface HolidayItem {
  date: string; // e.g., '01/01', '1405/01/01'
  title: string;
  isReligious?: boolean;
}

export type CalendarPreset =
  | 'today'
  | 'yesterday'
  | 'thisWeek'
  | 'lastWeek'
  | 'thisMonth'
  | 'lastMonth'
  | 'thisQuarter'
  | 'thisYear'
  | 'custom';

export interface CalendarFormatOptions {
  includeDayName?: boolean;
  persianDigits?: boolean;
  format?: 'short' | 'medium' | 'long' | 'full';
}

export type PeriodMode = 'monthly' | 'seasonal' | 'yearly';

export type JalaliSeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface JalaliMonthMeta {
  code: string; // '01'..'12'
  month: number; // 1..12
  name: string;
}

export interface JalaliSeasonMeta {
  id: JalaliSeasonId;
  label: string;
  rangeLabel: string;
  months: string[];
}

export interface PeriodDataCoverage {
  recordCount: number;
  hasData: boolean;
}

export interface ParsedPeriodKey {
  key: string;
  year: number;
  month: number;
  yearStr: string;
  monthCode: string;
  monthName: string;
}

