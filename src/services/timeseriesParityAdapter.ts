import { DATA_MANIFEST, fetchPublicJson } from './dataManifest';
import type {
  EnergyPerformanceEnPI,
  ElectricalEnergy,
  ProductionOperations,
  DispatchSales,
  InventorySilos,
} from '../types';

type WithDateKey<T> = T & { dateKey: string };

export type ParityDatasetId =
  | 'enpi-performance'
  | 'electrical-energy'
  | 'production-operations'
  | 'dispatch-sales'
  | 'inventory-silos';

export const PARITY_DATASET_IDS: ParityDatasetId[] = [
  'enpi-performance',
  'electrical-energy',
  'production-operations',
  'dispatch-sales',
  'inventory-silos',
];

export const PARITY_DATASET_LABELS: Record<ParityDatasetId, string> = {
  'enpi-performance': 'شاخص‌های عملکرد انرژی (EnPI & CUSUM)',
  'electrical-energy': 'مصرف برق دپارتمان‌ها',
  'production-operations': 'تولید، کارکرد و توقفات',
  'dispatch-sales': 'ارسال و فروش سیمان',
  'inventory-silos': 'موجودی سیلوها و دپوی کلینکر',
};

export type SourceMode = 'root' | 'derived-fallback' | 'root+derived-supplement';
export type ParityStatus = 'matched' | 'discrepancy' | 'missing-root' | 'root-stale';

export interface FieldParityMetric {
  field: string;
  label: string;
  rootSum: number;
  logSum: number;
  deltaPct: number;
  mae: number;
  maxAbsDiff: number;
  maxDiffDate: string;
  exactMatches: number;
  overlapCount: number;
  unitScaleWarning: boolean;
}

export interface DatasetParityReport {
  datasetId: ParityDatasetId;
  label: string;
  sourceMode: SourceMode;
  status: ParityStatus;
  rootRowCount: number;
  logRowCount: number;
  rootDateRange: { start: string; end: string } | null;
  logDateRange: { start: string; end: string } | null;
  overlapDays: number;
  missingInLogs: number;
  missingInRoot: number;
  supplementedCount: number;
  isStale: boolean;
  totalExactMatchDays: number;
  fields: FieldParityMetric[];
  warnings: string[];
}

export interface FullParityReport {
  generatedAt: string;
  sourceModeSummary: Record<ParityDatasetId, SourceMode>;
  overallStatus: 'ok' | 'warning' | 'critical';
  logCoverage: {
    totalDays: number;
    dateRange: { start: string; end: string } | null;
    nonzeroSubstationDays: number;
    nonzeroTotalPlantDays: number;
    nonzeroGasDays: number;
  };
  datasets: Record<ParityDatasetId, DatasetParityReport>;
  safeToDeleteRootFiles: boolean;
  recommendation: string;
}

export interface DerivedDatasetsBundle {
  'enpi-performance': Array<WithDateKey<EnergyPerformanceEnPI>>;
  'electrical-energy': Array<WithDateKey<ElectricalEnergy>>;
  'production-operations': Array<WithDateKey<ProductionOperations>>;
  'dispatch-sales': Array<WithDateKey<DispatchSales>>;
  'inventory-silos': Array<WithDateKey<InventorySilos>>;
}

interface BaselineConfigRaw {
  target_electric_kwh_ton?: number;
  target_thermal_kcal_kg?: number;
  daily_dispatch_target_ton?: number;
}

interface MonthlyBucket<TDay> {
  year?: number;
  month?: number;
  monthName?: string;
  days?: TDay[];
}

interface ProdDay {
  jalaliDate?: string;
  productionTon?: {
    crusher?: number;
    rawMeal?: number;
    kilnFeed?: number;
    clinker?: number;
    cement?: number;
    cementDispatch?: number;
  };
  specificEnergy?: {
    secThermalKcalKg?: number;
    secElectricKwhTon?: number;
  };
  _year?: number;
  _month?: number;
  _monthName?: string;
}

interface EnergyDay {
  jalaliDate?: string;
  electricityKwh?: {
    totalPlant?: number;
    substation1_Crusher?: number;
    substation2_RawMill?: number;
    substation3_Kiln?: number;
    substation4_EP?: number;
    substation5_CementMill?: number;
    crusherMotor?: number;
    rawMillMainMotor?: number;
    rawMillFanMotor?: number;
    kilnMainDrive?: number;
    kilnIdFan?: number;
    baghouseMotor?: number;
    cementMill1Motor?: number;
    cementMill2Motor?: number;
    cementMillFan?: number;
  };
  fuels?: {
    naturalGasNm3?: number;
    fuelOilLiter?: number;
  };
  kpi?: {
    secElectricKwhTon?: number;
    secThermalKcalKg?: number;
  };
  _year?: number;
  _month?: number;
  _monthName?: string;
}

interface DeptStopEntry {
  name?: string;
  runHours?: string | number;
  stopHours?: string | number;
  stopCauses?: string;
}

interface StopsDay {
  jalaliDate?: string;
  departments?: {
    crusher?: DeptStopEntry;
    rawMill?: DeptStopEntry;
    kiln?: DeptStopEntry;
    cementMill?: DeptStopEntry;
  };
  _year?: number;
  _month?: number;
  _monthName?: string;
}

interface DispatchDay {
  jalaliDate?: string;
  dispatch?: {
    bulkType1_325Ton?: number;
    bagType1_325Ton?: number;
    bulkType2Ton?: number;
    bagType2Ton?: number;
    totalDispatchTon?: number;
  };
  siloLevelsPercent?: {
    rawMealSilo?: number;
    clinkerMainSilo?: number;
    clinkerRejectSilo?: number;
    cementSilo1?: number;
    cementSilo2?: number;
  };
  stocks?: {
    clinkerDepoTon?: number;
  };
  _year?: number;
  _month?: number;
  _monthName?: string;
}

export interface MonthlyLogsBundle {
  baselines: Required<Pick<BaselineConfigRaw, 'target_electric_kwh_ton' | 'target_thermal_kcal_kg' | 'daily_dispatch_target_ton'>>;
  production: ProdDay[];
  energy: EnergyDay[];
  stops: StopsDay[];
  dispatch: DispatchDay[];
}

const JALALI_MONTH_NAMES: Record<number, string> = {
  1: 'فروردین',
  2: 'اردیبهشت',
  3: 'خرداد',
  4: 'تیر',
  5: 'مرداد',
  6: 'شهریور',
  7: 'مهر',
  8: 'آبان',
  9: 'آذر',
  10: 'دی',
  11: 'بهمن',
  12: 'اسفند',
};

function toNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function parseDateParts(dateStr: string): { year: number; month: number } {
  const parts = String(dateStr || '').split('/');
  const year = Number(parts[0]) || 0;
  const month = Number(parts[1]) || 0;
  return { year, month };
}

/** تبدیل رشته زمانی "HH:MM:SS" یا "HH:MM" به ساعت اعشاری */
export function parseHoursString(value: string | number | undefined | null): number {
  if (typeof value === 'number') return Number.isFinite(value) ? round2(value) : 0;
  if (!value || typeof value !== 'string') return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) {
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? round2(parsed) : 0;
  }
  const [h = 0, m = 0, s = 0] = parts;
  return round2(h + m / 60 + s / 3600);
}

function flattenMonthlyObject<TDay extends { jalaliDate?: string }>(
  raw: Record<string, MonthlyBucket<TDay>> | null | undefined
): Array<TDay & { _year: number; _month: number; _monthName: string }> {
  if (!raw || typeof raw !== 'object') return [];
  const rows: Array<TDay & { _year: number; _month: number; _monthName: string }> = [];
  const keys = Object.keys(raw).sort();
  for (const key of keys) {
    const bucket = raw[key];
    if (!bucket || !Array.isArray(bucket.days)) continue;
    const mFallback = Number(bucket.month) || Number(key.split('_')[1]) || 0;
    const yFallback = Number(bucket.year) || Number(key.split('_')[0]) || 0;
    const monthName = bucket.monthName || JALALI_MONTH_NAMES[mFallback] || '';
    for (const day of bucket.days) {
      if (!day || !day.jalaliDate) continue;
      rows.push({
        ...day,
        _year: yFallback || parseDateParts(day.jalaliDate).year,
        _month: mFallback || parseDateParts(day.jalaliDate).month,
        _monthName: monthName,
      });
    }
  }
  rows.sort((a, b) => String(a.jalaliDate).localeCompare(String(b.jalaliDate)));
  return rows;
}

function classifyStopCategory(cause: string): ProductionOperations['Stop_Category'] {
  const text = (cause || '').trim();
  if (!text) return 'عادی';
  if (text.includes('پیک') || text.includes('محدودیت برق')) return 'محدودیت برق';
  if (text.includes('تعمیر') || text.includes('دوره') || text.includes('سرویس')) return 'تعمیرات دوره‌ای';
  if (text.includes('برق') || text.includes('موتور') || text.includes('درایو') || text.includes('سنسور')) {
    return 'عیوب برقی';
  }
  if (text.includes('شوت') || text.includes('گیربکس') || text.includes('یاتاقان') || text.includes('مکانیک') || text.includes('نسوز')) {
    return 'عیوب مکانیکی';
  }
  return 'خطاهای فرایندی و نوار';
}

export async function loadMonthlyLogs(forceRefresh = false): Promise<MonthlyLogsBundle> {
  const [baselinesRaw, prodRaw, engRaw, stopsRaw, dispatchRaw] = await Promise.all([
    fetchPublicJson<BaselineConfigRaw>(DATA_MANIFEST.config.baselines, { forceRefresh }).catch(
      () => ({} as BaselineConfigRaw)
    ),
    fetchPublicJson<Record<string, MonthlyBucket<ProdDay>>>(
      DATA_MANIFEST.operationsLogs.productionReport,
      { forceRefresh }
    ),
    fetchPublicJson<Record<string, MonthlyBucket<EnergyDay>>>(
      DATA_MANIFEST.operationsLogs.energyConsumption,
      { forceRefresh }
    ),
    fetchPublicJson<Record<string, MonthlyBucket<StopsDay>>>(
      DATA_MANIFEST.operationsLogs.departmentStops,
      { forceRefresh }
    ),
    fetchPublicJson<Record<string, MonthlyBucket<DispatchDay>>>(
      DATA_MANIFEST.operationsLogs.cementDispatch,
      { forceRefresh }
    ),
  ]);

  return {
    baselines: {
      target_electric_kwh_ton: toNum(baselinesRaw?.target_electric_kwh_ton) || 104,
      target_thermal_kcal_kg: toNum(baselinesRaw?.target_thermal_kcal_kg) || 888,
      daily_dispatch_target_ton: toNum(baselinesRaw?.daily_dispatch_target_ton) || 4500,
    },
    production: flattenMonthlyObject(prodRaw),
    energy: flattenMonthlyObject(engRaw),
    stops: flattenMonthlyObject(stopsRaw),
    dispatch: flattenMonthlyObject(dispatchRaw),
  };
}

/** مشتق‌سازی ۵ ساختار استاندارد فایل‌های ریشه از روی لاگ‌های ۲۵ماهه */
export function deriveDatasetsFromMonthlyLogs(logs: MonthlyLogsBundle): DerivedDatasetsBundle {
  const { baselines, production, energy, stops, dispatch } = logs;

  const prodByDate = new Map(production.map((d) => [d.jalaliDate!, d]));
  const engByDate = new Map(energy.map((d) => [d.jalaliDate!, d]));
  const stopsByDate = new Map(stops.map((d) => [d.jalaliDate!, d]));
  const dispatchByDate = new Map(dispatch.map((d) => [d.jalaliDate!, d]));

  const allDates = Array.from(
    new Set([
      ...prodByDate.keys(),
      ...engByDate.keys(),
      ...stopsByDate.keys(),
      ...dispatchByDate.keys(),
    ])
  )
    .filter(Boolean)
    .sort();

  let cusumElectric = 0;
  let cusumThermal = 0;

  const enpiRows: Array<WithDateKey<EnergyPerformanceEnPI>> = [];
  const electricalRows: Array<WithDateKey<ElectricalEnergy>> = [];
  const productionRows: Array<WithDateKey<ProductionOperations>> = [];
  const dispatchRows: Array<WithDateKey<DispatchSales>> = [];
  const inventoryRows: Array<WithDateKey<InventorySilos>> = [];

  for (const dateKey of allDates) {
    const p = prodByDate.get(dateKey);
    const e = engByDate.get(dateKey);
    const s = stopsByDate.get(dateKey);
    const d = dispatchByDate.get(dateKey);

    const parsed = parseDateParts(dateKey);
    const year = e?._year || p?._year || s?._year || d?._year || parsed.year;
    const month = e?._month || p?._month || s?._month || d?._month || parsed.month;
    const monthName =
      e?._monthName || p?._monthName || s?._monthName || d?._monthName || JALALI_MONTH_NAMES[month] || '';

    // 1. enpi-performance
    const secElecActual = round2(toNum(e?.kpi?.secElectricKwhTon ?? p?.specificEnergy?.secElectricKwhTon));
    const secThermActual = round2(toNum(e?.kpi?.secThermalKcalKg ?? p?.specificEnergy?.secThermalKcalKg));
    const secElecTarget = baselines.target_electric_kwh_ton;
    const secThermTarget = baselines.target_thermal_kcal_kg;
    const elecDev = secElecActual > 0 ? round2(secElecActual - secElecTarget) : 0;
    const thermDev = secThermActual > 0 ? round2(secThermActual - secThermTarget) : 0;
    cusumElectric = round2(cusumElectric + elecDev);
    cusumThermal = round2(cusumThermal + thermDev);

    enpiRows.push({
      dateKey,
      Date: dateKey,
      Year: year,
      Month: month,
      MonthName: monthName,
      SEC_Electric_Actual: secElecActual,
      SEC_Electric_Target: secElecTarget,
      SEC_Thermal_Actual: secThermActual,
      SEC_Thermal_Target: secThermTarget,
      Natural_Gas_Nm3: round2(toNum(e?.fuels?.naturalGasNm3)),
      Electric_Deviation: elecDev,
      Thermal_Deviation: thermDev,
      CUSUM_Electric: cusumElectric,
      CUSUM_Thermal: cusumThermal,
    });

    // 2. electrical-energy
    const elec = e?.electricityKwh;
    electricalRows.push({
      dateKey,
      Date: dateKey,
      Year: year,
      Month: month,
      Crusher_Total_kWh: round2(toNum(elec?.substation1_Crusher)),
      RawMill_Total_kWh: round2(toNum(elec?.substation2_RawMill)),
      Kiln_Total_kWh: round2(toNum(elec?.substation3_Kiln)),
      CementMill_Total_kWh: round2(toNum(elec?.substation5_CementMill)),
      Factory_Total_kWh: round2(toNum(elec?.totalPlant)),
    });

    // 3. production-operations
    const kilnRun = parseHoursString(s?.departments?.kiln?.runHours);
    const kilnStop = parseHoursString(s?.departments?.kiln?.stopHours);
    const cmRun = parseHoursString(s?.departments?.cementMill?.runHours);
    const cmStop = parseHoursString(s?.departments?.cementMill?.stopHours);

    const deptCandidates = [
      { key: 'کوره', stop: kilnStop, cause: s?.departments?.kiln?.stopCauses || '' },
      { key: 'آسیاب سیمان', stop: cmStop, cause: s?.departments?.cementMill?.stopCauses || '' },
      {
        key: 'آسیاب مواد خام',
        stop: parseHoursString(s?.departments?.rawMill?.stopHours),
        cause: s?.departments?.rawMill?.stopCauses || '',
      },
      {
        key: 'سنگ‌شکن',
        stop: parseHoursString(s?.departments?.crusher?.stopHours),
        cause: s?.departments?.crusher?.stopCauses || '',
      },
    ].sort((a, b) => b.stop - a.stop);
    const topStop = deptCandidates[0];

    productionRows.push({
      dateKey,
      Date: dateKey,
      Year: year,
      Month: month,
      Kiln_Run_Hours: kilnRun,
      Kiln_Stop_Hours: kilnStop,
      CementMill_Run_Hours: cmRun,
      CementMill_Stop_Hours: cmStop,
      Clinker_Prod_ton: round2(toNum(p?.productionTon?.clinker)),
      Cement_Prod_ton: round2(toNum(p?.productionTon?.cement)),
      Stop_Reason: topStop?.cause || 'بدون توقف ثبت‌شده',
      Stop_Category: classifyStopCategory(topStop?.cause || ''),
      Department: topStop?.stop > 0 ? topStop.key : 'نامشخص',
      Downtime_Duration_Hours: topStop?.stop || 0,
    });

    // 4. dispatch-sales
    const bulk425 = round2(toNum(d?.dispatch?.bulkType2Ton));
    const bag425 = round2(toNum(d?.dispatch?.bagType2Ton));
    const bulk325 = round2(toNum(d?.dispatch?.bulkType1_325Ton));
    const bag325 = round2(toNum(d?.dispatch?.bagType1_325Ton));
    const totalDisp = round2(toNum(d?.dispatch?.totalDispatchTon ?? bulk425 + bag425 + bulk325 + bag325));

    dispatchRows.push({
      dateKey,
      Date: dateKey,
      Year: year,
      Month: month,
      Bulk_Type2_42_5: bulk425,
      Bagged_Type2_42_5: bag425,
      Bulk_Type2_32_5: bulk325,
      Bagged_Type2_32_5: bag325,
      Dispatch_Total: totalDisp,
      Daily_Target: baselines.daily_dispatch_target_ton,
    });

    // 5. inventory-silos
    inventoryRows.push({
      dateKey,
      Date: dateKey,
      Year: year,
      Month: month,
      Raw_Meal_Silo_Pct: round2(toNum(d?.siloLevelsPercent?.rawMealSilo)),
      Clinker_Main_Silo_Pct: round2(toNum(d?.siloLevelsPercent?.clinkerMainSilo)),
      Cement_Silo_1_Pct: round2(toNum(d?.siloLevelsPercent?.cementSilo1)),
      Cement_Silo_2_Pct: round2(toNum(d?.siloLevelsPercent?.cementSilo2)),
      Clinker_Depot_Stock_ton: round2(toNum(d?.stocks?.clinkerDepoTon)),
    });
  }

  return {
    'enpi-performance': enpiRows,
    'electrical-energy': electricalRows,
    'production-operations': productionRows,
    'dispatch-sales': dispatchRows,
    'inventory-silos': inventoryRows,
  };
}

const DATASET_COMPARE_FIELDS: Record<ParityDatasetId, Array<{ key: string; label: string }>> = {
  'enpi-performance': [
    { key: 'SEC_Electric_Actual', label: 'SEC برق واقعی (kWh/t)' },
    { key: 'SEC_Thermal_Actual', label: 'SEC حرارتی واقعی (kcal/kg)' },
    { key: 'Natural_Gas_Nm3', label: 'گاز طبیعی (Nm³ / kNm³)' },
  ],
  'electrical-energy': [
    { key: 'Factory_Total_kWh', label: 'برق کل کارخانه (kWh)' },
    { key: 'Crusher_Total_kWh', label: 'سنگ‌شکن (kWh)' },
    { key: 'RawMill_Total_kWh', label: 'آسیاب مواد خام (kWh)' },
    { key: 'Kiln_Total_kWh', label: 'کوره (kWh)' },
    { key: 'CementMill_Total_kWh', label: 'آسیاب سیمان (kWh)' },
  ],
  'production-operations': [
    { key: 'Clinker_Prod_ton', label: 'تولید کلینکر (تن)' },
    { key: 'Cement_Prod_ton', label: 'تولید سیمان (تن)' },
    { key: 'Kiln_Run_Hours', label: 'کارکرد کوره (ساعت)' },
    { key: 'CementMill_Run_Hours', label: 'کارکرد آسیاب سیمان (ساعت)' },
  ],
  'dispatch-sales': [
    { key: 'Dispatch_Total', label: 'تحویل کل سیمان (تن)' },
  ],
  'inventory-silos': [
    { key: 'Raw_Meal_Silo_Pct', label: 'سیلوی مواد خام (٪)' },
    { key: 'Clinker_Main_Silo_Pct', label: 'سیلوی اصلی کلینکر (٪)' },
    { key: 'Cement_Silo_1_Pct', label: 'سیلوی سیمان ۱ (٪)' },
    { key: 'Cement_Silo_2_Pct', label: 'سیلوی سیمان ۲ (٪)' },
    { key: 'Clinker_Depot_Stock_ton', label: 'دپوی کلینکر (تن)' },
  ],
};

function getDateRange(rows: Array<{ dateKey?: string; Date?: string }>): { start: string; end: string } | null {
  const dates = rows.map((r) => String(r.dateKey || r.Date || '')).filter(Boolean).sort();
  if (dates.length === 0) return null;
  return { start: dates[0], end: dates[dates.length - 1] };
}

export function resolveDatasetWithFallback<T extends { dateKey?: string; Date?: string }>(
  rootRows: T[] | null | undefined,
  derivedRows: T[]
): { rows: T[]; sourceMode: SourceMode; supplementedCount: number } {
  const hasRoot = Array.isArray(rootRows) && rootRows.length > 0;
  if (!hasRoot) {
    return {
      rows: derivedRows,
      sourceMode: 'derived-fallback',
      supplementedCount: derivedRows.length,
    };
  }

  const rootRange = getDateRange(rootRows);
  if (!rootRange) {
    return {
      rows: rootRows,
      sourceMode: 'root',
      supplementedCount: 0,
    };
  }

  const newerFromLogs = derivedRows.filter((row) => {
    const d = String(row.dateKey || row.Date || '');
    return Boolean(d && d > rootRange.end);
  });

  if (newerFromLogs.length > 0) {
    return {
      rows: [...rootRows, ...newerFromLogs],
      sourceMode: 'root+derived-supplement',
      supplementedCount: newerFromLogs.length,
    };
  }

  return {
    rows: rootRows,
    sourceMode: 'root',
    supplementedCount: 0,
  };
}

export function computeDatasetParity(
  datasetId: ParityDatasetId,
  rootRows: Array<Record<string, any>> | null | undefined,
  derivedRows: Array<Record<string, any>>,
  sourceModeOverride?: SourceMode,
  supplementedCount = 0
): DatasetParityReport {
  const safeRoot = Array.isArray(rootRows) ? rootRows : [];
  const rootMap = new Map<string, Record<string, any>>();
  for (const r of safeRoot) {
    const k = String(r.dateKey || r.Date || '');
    if (k) rootMap.set(k, r);
  }

  const logMap = new Map<string, Record<string, any>>();
  for (const l of derivedRows) {
    const k = String(l.dateKey || l.Date || '');
    if (k) logMap.set(k, l);
  }

  const overlapKeys: string[] = [];
  let missingInLogs = 0;
  for (const k of rootMap.keys()) {
    if (logMap.has(k)) overlapKeys.push(k);
    else missingInLogs++;
  }
  overlapKeys.sort();

  let missingInRoot = 0;
  for (const k of logMap.keys()) {
    if (!rootMap.has(k)) missingInRoot++;
  }

  const rootDateRange = getDateRange(safeRoot);
  const logDateRange = getDateRange(derivedRows);
  const isStale = Boolean(rootDateRange && logDateRange && logDateRange.end > rootDateRange.end);

  const fieldDefs = DATASET_COMPARE_FIELDS[datasetId];
  const fields: FieldParityMetric[] = fieldDefs.map(({ key, label }) => {
    let rootSum = 0;
    let logSum = 0;
    let absErrSum = 0;
    let maxAbsDiff = 0;
    let maxDiffDate = '';
    let exactMatches = 0;

    for (const dateKey of overlapKeys) {
      const rv = toNum(rootMap.get(dateKey)?.[key]);
      const lv = toNum(logMap.get(dateKey)?.[key]);
      rootSum += rv;
      logSum += lv;
      const diff = Math.abs(lv - rv);
      absErrSum += diff;
      if (diff <= 0.01) exactMatches++;
      if (diff > maxAbsDiff) {
        maxAbsDiff = diff;
        maxDiffDate = dateKey;
      }
    }

    const deltaPct = rootSum !== 0 ? round2(((logSum - rootSum) / Math.abs(rootSum)) * 100) : logSum === 0 ? 0 : 100;
    const mae = overlapKeys.length > 0 ? round2(absErrSum / overlapKeys.length) : 0;
    const ratio = rootSum > 0 && logSum > 0 ? logSum / rootSum : 1;
    const unitScaleWarning = rootSum > 0 && logSum > 0 && (ratio >= 10 || ratio <= 0.1);

    return {
      field: key,
      label,
      rootSum: round2(rootSum),
      logSum: round2(logSum),
      deltaPct,
      mae,
      maxAbsDiff: round2(maxAbsDiff),
      maxDiffDate,
      exactMatches,
      overlapCount: overlapKeys.length,
      unitScaleWarning,
    };
  });

  let totalExactMatchDays = 0;
  for (const dateKey of overlapKeys) {
    const r = rootMap.get(dateKey);
    const l = logMap.get(dateKey);
    const allFieldsMatch = fieldDefs.every(({ key }) => Math.abs(toNum(l?.[key]) - toNum(r?.[key])) <= 0.01);
    if (allFieldsMatch) totalExactMatchDays++;
  }

  const warnings: string[] = [];
  if (safeRoot.length === 0) {
    warnings.push('فایل ریشه موجود نیست یا خالی است؛ تغذیه از لاگ‌های ۲۵ماهه انجام شد.');
  }
  if (missingInLogs > 0) {
    warnings.push(`${missingInLogs} روز موجود در فایل ریشه، در لاگ‌های ۲۵ماهه ثبت نشده است.`);
  }
  if (isStale) {
    warnings.push(`لاگ‌های ۲۵ماهه تا ${logDateRange?.end} جدیدتر از فایل ریشه (${rootDateRange?.end}) هستند.`);
  }
  for (const f of fields) {
    if (f.unitScaleWarning) {
      warnings.push(`عدم تطابق شدید واحد/مقیاس در فیلد ${f.label} (${f.deltaPct > 0 ? '+' : ''}${f.deltaPct}%).`);
    } else if (f.overlapCount > 0 && Math.abs(f.deltaPct) >= 15) {
      warnings.push(`اختلاف معنادار در ${f.label}: ${f.deltaPct > 0 ? '+' : ''}${f.deltaPct}% (MAE=${f.mae}).`);
    }
  }

  let status: ParityStatus = 'matched';
  if (safeRoot.length === 0) {
    status = 'missing-root';
  } else if (isStale) {
    status = 'root-stale';
  } else if (fields.some((f) => Math.abs(f.deltaPct) >= 1 || f.exactMatches < f.overlapCount) || missingInLogs > 0) {
    status = 'discrepancy';
  }

  const effectiveSourceMode: SourceMode =
    sourceModeOverride ?? (safeRoot.length === 0 ? 'derived-fallback' : 'root');

  return {
    datasetId,
    label: PARITY_DATASET_LABELS[datasetId],
    sourceMode: effectiveSourceMode,
    status,
    rootRowCount: safeRoot.length,
    logRowCount: derivedRows.length,
    rootDateRange,
    logDateRange,
    overlapDays: overlapKeys.length,
    missingInLogs,
    missingInRoot,
    supplementedCount,
    isStale,
    totalExactMatchDays,
    fields,
    warnings,
  };
}

export function buildFullParityReport(
  rootDatasets: Partial<Record<ParityDatasetId, Array<Record<string, any>> | null>>,
  derived: DerivedDatasetsBundle,
  logs: MonthlyLogsBundle,
  sourceModes?: Partial<Record<ParityDatasetId, SourceMode>>,
  supplementedCounts?: Partial<Record<ParityDatasetId, number>>
): FullParityReport {
  const datasets = {} as Record<ParityDatasetId, DatasetParityReport>;
  const sourceModeSummary = {} as Record<ParityDatasetId, SourceMode>;

  for (const id of PARITY_DATASET_IDS) {
    const report = computeDatasetParity(
      id,
      rootDatasets[id],
      derived[id] as unknown as Array<Record<string, any>>,
      sourceModes?.[id],
      supplementedCounts?.[id] ?? 0
    );
    datasets[id] = report;
    sourceModeSummary[id] = report.sourceMode;
  }

  const nonzeroSubstationDays = logs.energy.filter(
    (d) => toNum(d.electricityKwh?.substation1_Crusher) > 0
  ).length;
  const nonzeroTotalPlantDays = logs.energy.filter(
    (d) => toNum(d.electricityKwh?.totalPlant) > 0
  ).length;
  const nonzeroGasDays = logs.energy.filter(
    (d) => toNum(d.fuels?.naturalGasNm3) > 0
  ).length;

  const reportsList = Object.values(datasets);
  const hasCritical = reportsList.some(
    (r) => r.status === 'missing-root' || r.fields.some((f) => f.unitScaleWarning)
  );
  const hasWarning = reportsList.some((r) => r.status === 'discrepancy' || r.status === 'root-stale');
  const overallStatus = hasCritical ? 'critical' : hasWarning ? 'warning' : 'ok';

  const safeToDeleteRootFiles =
    reportsList.every((r) => r.status === 'matched' && r.missingInLogs === 0 && r.totalExactMatchDays === r.overlapDays);

  const recommendation = safeToDeleteRootFiles
    ? 'تطابق عددی کامل برقرار است؛ حذف فایل‌های ریشه قابل بررسی است.'
    : 'به‌دلیل اختلاف عددی/واحدی و پوشش ناقص ۳۰ روزه در لاگ‌های ۲۵ماهه، هیچ‌یک از ۵ فایل سری زمانی ریشه نباید حذف شوند. آداپتور تنها در صورت نبود یا قدیمی‌بودن فایل ریشه به‌عنوان پشتیبان عمل می‌کند.';

  return {
    generatedAt: new Date().toISOString(),
    sourceModeSummary,
    overallStatus,
    logCoverage: {
      totalDays: logs.energy.length,
      dateRange: getDateRange(logs.energy.map((d) => ({ Date: d.jalaliDate }))),
      nonzeroSubstationDays,
      nonzeroTotalPlantDays,
      nonzeroGasDays,
    },
    datasets,
    safeToDeleteRootFiles,
    recommendation,
  };
}
