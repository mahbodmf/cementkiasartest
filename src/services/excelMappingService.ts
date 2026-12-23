import * as XLSX from 'xlsx';
import {
  DataHubTargetDescriptor,
  SchemaRegistryPayload,
  StorageWriteResult,
  loadActiveTargetData,
  safeLocalStorageSet,
} from './dataHubService';
import {
  formatJalaliToString,
  parseJalaliString,
} from './calendar';
import {
  MAX_EXCEL_IMPORT_BYTES,
  isSafeObjectKey,
  safeJsonParse,
  validateUploadFile,
} from '../utils/securityUtils';
import { toPersianDigits } from '../utils/persianUtils';

export const MAPPING_PROFILES_STORAGE_KEY = 'enms_data_hub_mapping_profiles_v1';

export type UnitTransformType =
  | 'none'
  | 'persian-digits'
  | 'to-number'
  | 'minutes-to-hours'
  | 'hours-to-minutes'
  | 'kwh-to-mwh'
  | 'mwh-to-kwh'
  | 'kg-to-ton'
  | 'ton-to-kg'
  | 'jalali-date'
  | 'trim-text';

export const TRANSFORM_LABELS_FA: Record<UnitTransformType, string> = {
  none: 'بدون تبدیل',
  'persian-digits': 'تبدیل ارقام فارسی/عربی',
  'to-number': 'تبدیل به عدد استاندارد',
  'minutes-to-hours': 'دقیقه ← ساعت (÷۶۰)',
  'hours-to-minutes': 'ساعت ← دقیقه (×۶۰)',
  'kwh-to-mwh': 'kWh ← MWh (÷۱۰۰۰)',
  'mwh-to-kwh': 'MWh ← kWh (×۱۰۰۰)',
  'kg-to-ton': 'کیلوگرم ← تن (÷۱۰۰۰)',
  'ton-to-kg': 'تن ← کیلوگرم (×۱۰۰۰)',
  'jalali-date': 'نرمال‌سازی تاریخ شمسی',
  'trim-text': 'پاکسازی متن فارسی',
};

export interface ColumnMappingRule {
  sourceHeader: string;
  targetField: string; // '' means ignore this column
  transform: UnitTransformType;
}

export type SimpleDataBucket = 'monthly-reports' | 'governance-config';

export const SIMPLE_BUCKET_LABELS_FA: Record<SimpleDataBucket, string> = {
  'monthly-reports': 'گزارش‌های دوره‌ای / ماهانه',
  'governance-config': 'اسناد و تنظیمات دوره‌ای / ممیزی',
};

export function getSimpleDataBucket(target?: DataHubTargetDescriptor): SimpleDataBucket {
  if (!target) return 'governance-config';
  if (
    target.group === 'operations' ||
    target.importMode === 'period-log-map' ||
    target.key === 'core-daily-enpi-dataset' ||
    target.key === 'core-monthly-enpi-summary' ||
    target.key === 'core-deviations-events' ||
    target.key === 'core-cusum-series'
  ) {
    return 'monthly-reports';
  }
  return 'governance-config';
}

export interface MappingProfile {
  id: string;
  name: string;
  targetKey: string;
  targetLabel: string;
  sheetNamePattern?: string;
  sourceFileNamePattern?: string;
  rules: ColumnMappingRule[];
  createdAtIso: string;
  updatedAtIso: string;
}

export interface TargetFieldOption {
  key: string;
  label: string;
  type?: string;
  unit?: string;
  description?: string;
}

export interface SheetMatchCandidate {
  targetKey: string;
  targetLabel: string;
  filePath: string;
  scorePct: number;
  matchedColumns: number;
  totalTargetFields: number;
  matchedProfileId?: string;
  matchedProfileName?: string;
  reasons: string[];
}

export interface ParsedExcelSheet {
  sheetName: string;
  headerRowIndex: number; // 0-indexed
  headers: string[];
  rawRows: Record<string, unknown>[];
  rowCount: number;
  candidates: SheetMatchCandidate[];
  bestMatch: SheetMatchCandidate | null;
}

export interface ExcelWorkbookAnalysis {
  fileName: string;
  fileSizeBytes: number;
  sheets: ParsedExcelSheet[];
  isMultiSheet: boolean;
}

export interface MultiWorkbookBatchAnalysis {
  analyses: ExcelWorkbookAnalysis[];
  errors: Array<{ fileName: string; error: string }>;
  totalSheets: number;
}

export interface MappingApplyResult {
  mappedRows: Record<string, unknown>[];
  errors: string[];
  warnings: string[];
  transformedCellsCount: number;
}

/**
 * تبدیل ارقام فارسی و عربی به انگلیسی و استانداردسازی متن
 */
export function normalizePersianDigitsAndText(input: unknown): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/\u200c/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/٬/g, '')
    .trim();
}

export function normalizeMatchToken(raw: string): string {
  return normalizePersianDigitsAndText(raw)
    .toLowerCase()
    .replace(/[_\-./()[\]{}:،,;'"\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumericValue(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = normalizePersianDigitsAndText(raw)
    .replace(/،/g, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * اعمال تبدیل واحد یا فرمت روی یک سلول
 */
export function applyColumnTransform(
  rawValue: unknown,
  transform: UnitTransformType
): { value: unknown; error?: string; changed: boolean } {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return { value: '', changed: false };
  }

  switch (transform) {
    case 'none':
      return { value: rawValue, changed: false };

    case 'trim-text': {
      const next = normalizePersianDigitsAndText(rawValue).replace(/\s+/g, ' ');
      return { value: next, changed: next !== rawValue };
    }

    case 'persian-digits': {
      const next = normalizePersianDigitsAndText(rawValue);
      return { value: next, changed: next !== String(rawValue) };
    }

    case 'jalali-date': {
      const normalized = normalizePersianDigitsAndText(rawValue);
      const parsed = parseJalaliString(normalized);
      if (!parsed) {
        return {
          value: normalized,
          error: `تاریخ شمسی نامعتبر: «${String(rawValue)}»`,
          changed: false,
        };
      }
      const canonical = formatJalaliToString(parsed);
      return { value: canonical, changed: canonical !== String(rawValue) };
    }

    case 'to-number':
    case 'minutes-to-hours':
    case 'hours-to-minutes':
    case 'kwh-to-mwh':
    case 'mwh-to-kwh':
    case 'kg-to-ton':
    case 'ton-to-kg': {
      const num = parseNumericValue(rawValue);
      if (num === null) {
        return {
          value: rawValue,
          error: `مقدار غیرعددی: «${String(rawValue)}»`,
          changed: false,
        };
      }
      let out = num;
      if (transform === 'minutes-to-hours') out = Math.round((num / 60) * 1000) / 1000;
      else if (transform === 'hours-to-minutes') out = Math.round(num * 60 * 1000) / 1000;
      else if (transform === 'kwh-to-mwh') out = Math.round((num / 1000) * 10000) / 10000;
      else if (transform === 'mwh-to-kwh') out = Math.round(num * 1000 * 1000) / 1000;
      else if (transform === 'kg-to-ton') out = Math.round((num / 1000) * 10000) / 10000;
      else if (transform === 'ton-to-kg') out = Math.round(num * 1000 * 1000) / 1000;
      return { value: out, changed: out !== rawValue };
    }

    default:
      return { value: rawValue, changed: false };
  }
}

// =============================================================================
// مدیریت پروفایل‌های نگاشت ستون‌ها در localStorage
// =============================================================================

export function listMappingProfiles(): {
  profiles: MappingProfile[];
  error: string | null;
} {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { profiles: [], error: null };
  }
  try {
    const raw = localStorage.getItem(MAPPING_PROFILES_STORAGE_KEY);
    if (!raw) return { profiles: [], error: null };
    const parsed = safeJsonParse<unknown>(raw);
    if (!Array.isArray(parsed)) {
      return { profiles: [], error: 'ساختار پروفایل‌های نگاشت نامعتبر است.' };
    }
    return {
      profiles: (parsed as MappingProfile[]).sort((a, b) =>
        (b.updatedAtIso || '').localeCompare(a.updatedAtIso || '')
      ),
      error: null,
    };
  } catch (err) {
    return {
      profiles: [],
      error: `خطا در خواندن پروفایل‌های نگاشت: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
    };
  }
}

export function saveMappingProfile(params: {
  id?: string;
  name: string;
  targetKey: string;
  targetLabel: string;
  sheetNamePattern?: string;
  sourceFileNamePattern?: string;
  rules: ColumnMappingRule[];
}): { result: StorageWriteResult; profile?: MappingProfile } {
  const trimmedName = params.name.trim();
  if (!trimmedName) {
    return { result: { ok: false, error: 'نام پروفایل نگاشت نمی‌تواند خالی باشد.' } };
  }

  const { profiles } = listMappingProfiles();
  const nowIso = new Date().toISOString();
  const existingIdx = params.id
    ? profiles.findIndex((p) => p.id === params.id)
    : profiles.findIndex(
        (p) => p.name === trimmedName && p.targetKey === params.targetKey
      );

  const savedProfile: MappingProfile = {
    id:
      existingIdx >= 0
        ? profiles[existingIdx].id
        : `map_${params.targetKey}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    name: trimmedName,
    targetKey: params.targetKey,
    targetLabel: params.targetLabel,
    sheetNamePattern: params.sheetNamePattern?.trim() || undefined,
    sourceFileNamePattern: params.sourceFileNamePattern?.trim() || undefined,
    rules: params.rules.map((r) => ({ ...r })),
    createdAtIso: existingIdx >= 0 ? profiles[existingIdx].createdAtIso : nowIso,
    updatedAtIso: nowIso,
  };

  const next =
    existingIdx >= 0
      ? profiles.map((p, idx) => (idx === existingIdx ? savedProfile : p))
      : [savedProfile, ...profiles];

  const writeRes = safeLocalStorageSet(MAPPING_PROFILES_STORAGE_KEY, JSON.stringify(next));
  if (!writeRes.ok) {
    return { result: writeRes };
  }
  return { result: { ok: true }, profile: savedProfile };
}

/**
 * ذخیره یا به‌روزرسانی خودکار پروفایل تشخیص پس از تأیید صف ورود دسته‌ای
 */
export function upsertAutoDetectionProfile(params: {
  fileName: string;
  sheetName: string;
  target: DataHubTargetDescriptor;
  rules: ColumnMappingRule[];
  preferredProfileId?: string;
  preferredProfileName?: string;
}): { result: StorageWriteResult; profile?: MappingProfile } {
  const activeRules = params.rules.filter((r) => Boolean(r.targetField));
  if (activeRules.length === 0) {
    return { result: { ok: false, error: 'هیچ نگاشت فعالی برای ذخیره پروفایل وجود ندارد.' } };
  }
  const cleanFileBase = params.fileName.replace(/\.(xlsx|xls)$/i, '').trim();
  const profileName =
    params.preferredProfileName?.trim() ||
    `${params.target.label} (${params.sheetName || cleanFileBase})`;

  return saveMappingProfile({
    id: params.preferredProfileId || undefined,
    name: profileName,
    targetKey: params.target.key,
    targetLabel: params.target.label,
    sheetNamePattern: params.sheetName,
    sourceFileNamePattern: cleanFileBase,
    rules: params.rules,
  });
}

export function deleteMappingProfile(id: string): StorageWriteResult {
  const { profiles, error } = listMappingProfiles();
  if (error) return { ok: false, error };
  const next = profiles.filter((p) => p.id !== id);
  return safeLocalStorageSet(MAPPING_PROFILES_STORAGE_KEY, JSON.stringify(next));
}

// =============================================================================
// استخراج پویای فیلدهای استاندارد مقصد از schema-registry و فایل‌های واقعی
// =============================================================================

function flattenFieldKeys(
  obj: unknown,
  prefix = '',
  depth = 0,
  maxDepth = 2
): string[] {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (!isSafeObjectKey(k)) continue;
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && depth < maxDepth) {
      keys.push(...flattenFieldKeys(v, full, depth + 1, maxDepth));
    } else {
      keys.push(full);
    }
  }
  return keys;
}

export function getSchemaFieldsSync(
  target: DataHubTargetDescriptor,
  schemaRegistry?: SchemaRegistryPayload | null
): TargetFieldOption[] {
  if (!target.schemaKey) return [];
  const entry = schemaRegistry?.datasets?.[target.schemaKey];
  if (!entry?.schema) return [];
  return Object.entries(entry.schema).map(([key, def]) => ({
    key,
    label: def.description ? `${def.description} (${key})` : key,
    type: def.type,
    unit: def.unit,
    description: def.description,
  }));
}

export async function loadTargetFieldOptions(
  target: DataHubTargetDescriptor,
  schemaRegistry?: SchemaRegistryPayload | null
): Promise<TargetFieldOption[]> {
  const schemaFields = getSchemaFieldsSync(target, schemaRegistry);
  if (schemaFields.length > 0) return schemaFields;

  if (target.importMode === 'cement-excel-bundle') return [];

  const active = await loadActiveTargetData(target);
  const data = active.data;
  if (!data) return [];

  if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'object' && data[0]) {
    return flattenFieldKeys(data[0]).map((k) => ({
      key: k,
      label: k,
      type: typeof (data[0] as Record<string, unknown>)[k],
    }));
  }

  if (typeof data === 'object') {
    const obj = data as Record<string, any>;
    if (target.importMode === 'period-log-map') {
      const firstPeriod = Object.values(obj).find(
        (v) => v && typeof v === 'object' && Array.isArray(v.days) && v.days.length > 0
      ) as { days: any[] } | undefined;
      if (firstPeriod) {
        return flattenFieldKeys(firstPeriod.days[0], '', 0, 2).map((k) => ({
          key: k,
          label: k,
        }));
      }
    }
    return flattenFieldKeys(obj, '', 0, 1).map((k) => ({
      key: k,
      label: k,
    }));
  }

  return [];
}

// =============================================================================
// موتور تشخیص خودکار درصد تطابق شیت‌ها و هدرها با مسیرهای /config و /data
// =============================================================================

function headerTokensOverlap(header: string, candidateText: string): number {
  const h = normalizeMatchToken(header);
  const c = normalizeMatchToken(candidateText);
  if (!h || !c) return 0;
  if (h === c) return 1;
  if (h.includes(c) || c.includes(h)) {
    const minLen = Math.min(h.length, c.length);
    return minLen >= 3 ? 0.8 : 0.4;
  }
  const hWords = h.split(' ').filter((w) => w.length >= 2);
  const cWords = c.split(' ').filter((w) => w.length >= 2);
  if (hWords.length === 0 || cWords.length === 0) return 0;
  let shared = 0;
  for (const hw of hWords) {
    if (cWords.some((cw) => cw === hw || (cw.length >= 4 && hw.includes(cw)) || (hw.length >= 4 && cw.includes(hw)))) {
      shared++;
    }
  }
  return shared > 0 ? Math.min(0.75, shared / Math.max(hWords.length, cWords.length)) : 0;
}

function guessTransformForPair(
  sourceHeader: string,
  targetField?: TargetFieldOption
): UnitTransformType {
  const h = normalizeMatchToken(sourceHeader);
  const k = normalizeMatchToken(targetField?.key || '');
  const u = normalizeMatchToken(targetField?.unit || '');

  if (k.includes('date') || h.includes('تاریخ') || h === 'date') {
    return 'jalali-date';
  }
  if ((h.includes('دقیقه') || h.includes('min')) && (u === 'h' || k.includes('hour'))) {
    return 'minutes-to-hours';
  }
  if ((h.includes('ساعت') || h.includes('hour')) && (u.includes('min') || k.includes('minute'))) {
    return 'hours-to-minutes';
  }
  if ((h.includes('kwh') || h.includes('کیلووات')) && (u === 'mwh' || k.includes('mwh'))) {
    return 'kwh-to-mwh';
  }
  if ((h.includes('mwh') || h.includes('مگاوات')) && (u === 'kwh' || k.includes('kwh'))) {
    return 'mwh-to-kwh';
  }
  if ((h.includes('kg') || h.includes('کیلوگرم')) && (u === 'ton' || k.includes('ton'))) {
    return 'kg-to-ton';
  }
  if (targetField?.type === 'number') {
    return 'to-number';
  }
  return 'none';
}

function scoreSheetAgainstTarget(
  sheetName: string,
  headers: string[],
  target: DataHubTargetDescriptor,
  targetFields: TargetFieldOption[],
  profiles: MappingProfile[],
  sourceFileName = ''
): SheetMatchCandidate {
  const reasons: string[] = [];
  const normalizedSheet = normalizeMatchToken(sheetName);
  const normalizedFileName = normalizeMatchToken(
    sourceFileName.replace(/\.(xlsx|xls|json)$/i, '')
  );
  const fileBase = normalizeMatchToken(
    (target.filePath.split('/').pop() || '').replace(/\.(json|xlsx|xls)$/i, '')
  );

  // ۱. تطابق با پروفایل‌های نگاشت و تشخیص ذخیره‌شده
  let bestProfile: MappingProfile | undefined;
  let bestProfileHitRatio = 0;
  const targetProfiles = profiles.filter((p) => p.targetKey === target.key);
  const normalizedHeaders = headers.map((h) => normalizeMatchToken(h));

  for (const prof of targetProfiles) {
    const ruleHeaders = prof.rules.filter((r) => r.targetField).map((r) => normalizeMatchToken(r.sourceHeader));
    if (ruleHeaders.length === 0) continue;
    const hits = ruleHeaders.filter((rh) => normalizedHeaders.includes(rh)).length;
    const ratio = hits / ruleHeaders.length;
    const sheetPatternMatch =
      Boolean(prof.sheetNamePattern) &&
      normalizedSheet.includes(normalizeMatchToken(prof.sheetNamePattern || ''));
    const filePatternMatch =
      Boolean(prof.sourceFileNamePattern) &&
      Boolean(normalizedFileName) &&
      headerTokensOverlap(normalizedFileName, prof.sourceFileNamePattern || '') >= 0.65;
    const bonus = (sheetPatternMatch ? 0.12 : 0) + (filePatternMatch ? 0.1 : 0);
    const adjusted = Math.min(1, ratio + bonus);
    if (adjusted > bestProfileHitRatio && hits > 0) {
      bestProfileHitRatio = adjusted;
      bestProfile = prof;
    }
  }

  // ۲. تطابق نام شیت و نام فایل با عنوان / کلیدواژه / نام فایل مسیر
  let nameScore = 0;
  if (fileBase && normalizedSheet && headerTokensOverlap(normalizedSheet, fileBase) >= 0.6) {
    nameScore = 1;
    reasons.push('تطابق نام شیت با نام فایل مقصد');
  } else if (headerTokensOverlap(normalizedSheet, target.label) >= 0.45) {
    nameScore = 0.8;
    reasons.push('تطابق نام شیت با عنوان بخش');
  } else {
    for (const kw of target.matchKeywords) {
      if (headerTokensOverlap(normalizedSheet, kw) >= 0.7) {
        nameScore = Math.max(nameScore, 0.75);
        reasons.push(`تطابق کلیدواژه «${kw}» در نام شیت`);
        break;
      }
    }
  }

  // کمک نام فایل هنگام ورود چندفایلی دسته‌ای
  if (normalizedFileName) {
    let fileScore = 0;
    if (fileBase && headerTokensOverlap(normalizedFileName, fileBase) >= 0.6) {
      fileScore = 0.95;
      reasons.push('تطابق نام فایل با مسیر مقصد');
    } else if (headerTokensOverlap(normalizedFileName, target.label) >= 0.45) {
      fileScore = 0.78;
      reasons.push('تطابق نام فایل با عنوان بخش');
    } else {
      for (const kw of target.matchKeywords) {
        if (headerTokensOverlap(normalizedFileName, kw) >= 0.7) {
          fileScore = 0.7;
          reasons.push(`تطابق کلیدواژه «${kw}» در نام فایل`);
          break;
        }
      }
    }
    nameScore = Math.max(nameScore, fileScore);
  }

  // ۳. تطابق هدر ستون‌ها با فیلدهای پویای اسکیما یا فایل JSON
  let matchedColumns = 0;
  let columnScoreSum = 0;
  const matchedFieldKeys = new Set<string>();

  if (targetFields.length > 0) {
    for (const h of headers) {
      let bestColScore = 0;
      let bestFieldKey = '';
      for (const field of targetFields) {
        const s1 = headerTokensOverlap(h, field.key);
        const s2 = field.description ? headerTokensOverlap(h, field.description) : 0;
        const s = Math.max(s1, s2);
        if (s > bestColScore) {
          bestColScore = s;
          bestFieldKey = field.key;
        }
      }
      if (bestColScore >= 0.55 && bestFieldKey) {
        matchedColumns++;
        columnScoreSum += bestColScore;
        matchedFieldKeys.add(bestFieldKey);
      }
    }
  } else {
    for (const h of headers) {
      for (const kw of target.matchKeywords) {
        const s = headerTokensOverlap(h, kw);
        if (s >= 0.65) {
          matchedColumns++;
          columnScoreSum += s;
          break;
        }
      }
    }
  }

  const denom = Math.max(1, targetFields.length || Math.min(headers.length, 6));
  const fieldCoverage = Math.min(1, (matchedFieldKeys.size || matchedColumns) / denom);
  const headerPrecision = headers.length > 0 ? Math.min(1, columnScoreSum / headers.length) : 0;
  const headerScore = fieldCoverage * 0.7 + headerPrecision * 0.3;

  if (matchedColumns > 0) {
    reasons.push(
      `${toPersianDigits(matchedColumns)} ستون هم‌نام با فیلدهای مقصد`
    );
  }

  let totalPct = Math.round((headerScore * 0.7 + nameScore * 0.3) * 100);
  if (bestProfile && bestProfileHitRatio >= 0.4) {
    const profilePct = Math.round(bestProfileHitRatio * 100);
    totalPct = Math.max(totalPct, Math.min(100, Math.round(profilePct * 0.9 + nameScore * 10)));
    reasons.unshift(`تطابق با پروفایل ذخیره‌شده «${bestProfile.name}»`);
  }

  return {
    targetKey: target.key,
    targetLabel: target.label,
    filePath: target.filePath,
    scorePct: Math.min(100, Math.max(0, totalPct)),
    matchedColumns,
    totalTargetFields: targetFields.length,
    matchedProfileId: bestProfile?.id,
    matchedProfileName: bestProfile?.name,
    reasons,
  };
}

function detectHeaderRowIndex(matrix: unknown[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const limit = Math.min(matrix.length, 10);

  for (let i = 0; i < limit; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const nonEmpty = row
      .map((cell) => String(cell ?? '').trim())
      .filter((v) => v.length > 0);
    if (nonEmpty.length < 2) continue;
    const textLike = nonEmpty.filter((v) => parseNumericValue(v) === null).length;
    const uniqueCount = new Set(nonEmpty).size;
    const score = uniqueCount * 2 + textLike * 1.5;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * تحلیل جامع تمام شیت‌های یک فایل اکسل با پشتیبانی از کش فیلدها برای حالت دسته‌ای
 */
export async function analyzeExcelWorkbook(
  file: File,
  catalog: DataHubTargetDescriptor[],
  schemaRegistry: SchemaRegistryPayload | null,
  savedProfiles: MappingProfile[],
  preloadedFieldMap?: Map<string, TargetFieldOption[]>
): Promise<{ ok: true; analysis: ExcelWorkbookAnalysis } | { ok: false; error: string }> {
  const check = validateUploadFile(file, {
    maxBytes: MAX_EXCEL_IMPORT_BYTES,
    allowedExtensions: ['.xlsx', '.xls'],
    label: 'فایل اکسل',
  });
  if (!check.valid) {
    return { ok: false, error: check.error || 'فایل اکسل معتبر نیست.' };
  }

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    if (workbook.SheetNames.length === 0) {
      return { ok: false, error: 'فایل اکسل هیچ شیتی ندارد.' };
    }

    // فقط مقصدهای جدول‌پذیر/قابل‌نگاشت به‌عنوان کاندیدای شیت در نظر گرفته می‌شوند
    const routableTargets = catalog.filter(
      (t) => t.importMode !== 'cement-excel-bundle'
    );

    // پیش‌بارگذاری پویای فیلدهای هر مقصد از اسکیما یا فایل‌های واقعی (یک‌بار در حالت دسته‌ای)
    const targetFieldMap = preloadedFieldMap || new Map<string, TargetFieldOption[]>();
    if (!preloadedFieldMap) {
      await Promise.all(
        routableTargets.map(async (target) => {
          const fields = await loadTargetFieldOptions(target, schemaRegistry);
          targetFieldMap.set(target.key, fields);
        })
      );
    }

    const parsedSheets: ParsedExcelSheet[] = [];

    for (const sheetName of workbook.SheetNames) {
      const ws = workbook.Sheets[sheetName];
      if (!ws) continue;

      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: '',
        blankrows: false,
      });
      if (matrix.length === 0) continue;

      const headerRowIndex = detectHeaderRowIndex(matrix);
      const rawHeaderRow = (matrix[headerRowIndex] || []) as unknown[];
      const headers: string[] = [];
      const colIndexes: number[] = [];
      const seenHeaders = new Map<string, number>();

      rawHeaderRow.forEach((cell, idx) => {
        let name = String(cell ?? '').trim();
        if (!name || !isSafeObjectKey(name)) return;
        const count = seenHeaders.get(name) || 0;
        seenHeaders.set(name, count + 1);
        if (count > 0) name = `${name}_${count + 1}`;
        headers.push(name);
        colIndexes.push(idx);
      });

      if (headers.length === 0) continue;

      const rawRows: Record<string, unknown>[] = [];
      for (let r = headerRowIndex + 1; r < matrix.length; r++) {
        const rowArr = matrix[r];
        if (!Array.isArray(rowArr)) continue;
        let hasValue = false;
        const rowObj: Record<string, unknown> = {};
        headers.forEach((h, i) => {
          const val = rowArr[colIndexes[i]];
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            hasValue = true;
          }
          rowObj[h] = val ?? '';
        });
        if (hasValue) rawRows.push(rowObj);
      }

      if (rawRows.length === 0) continue;

      const candidates = routableTargets
        .map((t) =>
          scoreSheetAgainstTarget(
            sheetName,
            headers,
            t,
            targetFieldMap.get(t.key) || [],
            savedProfiles,
            file.name
          )
        )
        .sort((a, b) => b.scorePct - a.scorePct);

      parsedSheets.push({
        sheetName,
        headerRowIndex,
        headers,
        rawRows,
        rowCount: rawRows.length,
        candidates,
        bestMatch: candidates[0] || null,
      });
    }

    if (parsedSheets.length === 0) {
      return {
        ok: false,
        error: 'هیچ شیت دارای هدر و ردیف داده معتبر در فایل اکسل یافت نشد.',
      };
    }

    return {
      ok: true,
      analysis: {
        fileName: file.name,
        fileSizeBytes: file.size,
        sheets: parsedSheets,
        isMultiSheet: parsedSheets.length > 1,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: `خطا در تحلیل فایل اکسل: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
    };
  }
}

/**
 * تحلیل دسته‌ای چندین فایل اکسل هم‌زمان با یک‌بار بارگذاری اسکیمای مسیرهای /config و /data
 */
export async function analyzeMultipleExcelWorkbooks(
  files: File[],
  catalog: DataHubTargetDescriptor[],
  schemaRegistry: SchemaRegistryPayload | null,
  savedProfiles: MappingProfile[]
): Promise<{ batch: MultiWorkbookBatchAnalysis; fieldMap: Map<string, TargetFieldOption[]> }> {
  const routableTargets = catalog.filter((t) => t.importMode !== 'cement-excel-bundle');
  const fieldMap = new Map<string, TargetFieldOption[]>();

  await Promise.all(
    routableTargets.map(async (target) => {
      const fields = await loadTargetFieldOptions(target, schemaRegistry);
      fieldMap.set(target.key, fields);
    })
  );

  const analyses: ExcelWorkbookAnalysis[] = [];
  const errors: Array<{ fileName: string; error: string }> = [];
  let totalSheets = 0;

  for (const file of files) {
    const res = await analyzeExcelWorkbook(file, catalog, schemaRegistry, savedProfiles, fieldMap);
    if (res.ok) {
      analyses.push(res.analysis);
      totalSheets += res.analysis.sheets.length;
    } else {
      errors.push({ fileName: file.name, error: res.error });
    }
  }

  return {
    batch: {
      analyses,
      errors,
      totalSheets,
    },
    fieldMap,
  };
}

/**
 * تولید خودکار نگاشت ستون‌ها بر اساس پروفایل ذخیره‌شده یا تطابق هوشمند با فیلدهای مقصد
 */
export function buildInitialMappingRules(
  headers: string[],
  targetFields: TargetFieldOption[],
  matchedProfile?: MappingProfile | null
): ColumnMappingRule[] {
  const profileMap = new Map<string, ColumnMappingRule>();
  if (matchedProfile) {
    for (const r of matchedProfile.rules) {
      profileMap.set(normalizeMatchToken(r.sourceHeader), r);
    }
  }

  return headers.map((header) => {
    const saved = profileMap.get(normalizeMatchToken(header));
    if (saved) {
      return {
        sourceHeader: header,
        targetField: saved.targetField,
        transform: saved.transform,
      };
    }

    let bestField: TargetFieldOption | undefined;
    let bestScore = 0;
    for (const field of targetFields) {
      const s1 = headerTokensOverlap(header, field.key);
      const s2 = field.description ? headerTokensOverlap(header, field.description) : 0;
      const score = Math.max(s1, s2);
      if (score > bestScore) {
        bestScore = score;
        bestField = field;
      }
    }

    if (bestField && bestScore >= 0.5) {
      return {
        sourceHeader: header,
        targetField: bestField.key,
        transform: guessTransformForPair(header, bestField),
      };
    }

    return {
      sourceHeader: header,
      targetField: '',
      transform: 'none',
    };
  });
}

function setNestedProperty(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.').filter((p) => isSafeObjectKey(p));
  if (parts.length === 0) return;
  let curr: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (!curr[key] || typeof curr[key] !== 'object' || Array.isArray(curr[key])) {
      curr[key] = {};
    }
    curr = curr[key] as Record<string, unknown>;
  }
  curr[parts[parts.length - 1]] = value;
}

/**
 * اجرای نگاشت ستون‌ها و تبدیل واحدها روی تمام ردیف‌های شیت پیش از اعتبارسنجی و ذخیره
 */
export function applyMappingToSheetRows(
  rawRows: Record<string, unknown>[],
  rules: ColumnMappingRule[]
): MappingApplyResult {
  const activeRules = rules.filter((r) => Boolean(r.targetField));
  const errors: string[] = [];
  const warnings: string[] = [];
  let transformedCellsCount = 0;
  let cellErrorCount = 0;

  if (activeRules.length === 0) {
    return {
      mappedRows: [],
      errors: ['حداقل یک ستون باید به فیلد استاندارد مقصد نگاشت شود.'],
      warnings: [],
      transformedCellsCount: 0,
    };
  }

  const mappedRows: Record<string, unknown>[] = rawRows.map((row, rowIdx) => {
    const out: Record<string, unknown> = {};
    for (const rule of activeRules) {
      const rawVal = row[rule.sourceHeader];
      const transformed = applyColumnTransform(rawVal, rule.transform);
      if (transformed.changed) transformedCellsCount++;
      if (transformed.error) {
        cellErrorCount++;
        if (errors.length < 8) {
          warnings.push(
            `ردیف ${toPersianDigits(rowIdx + 1)} (${rule.sourceHeader}): ${transformed.error}`
          );
        }
      }

      if (rule.targetField.includes('.')) {
        setNestedProperty(out, rule.targetField, transformed.value);
      } else {
        out[rule.targetField] = transformed.value;
      }

      // استخراج خودکار سال و ماه از تاریخ شمسی نرمال‌شده
      if (
        (rule.targetField === 'dateKey' || rule.targetField === 'Date') &&
        typeof transformed.value === 'string'
      ) {
        const j = parseJalaliString(transformed.value);
        if (j) {
          out.dateKey = formatJalaliToString(j);
          out.Date = out.dateKey;
          if (out.year === undefined) out.year = j.year;
          if (out.month === undefined) out.month = j.month;
          if (out.Year === undefined) out.Year = j.year;
          if (out.Month === undefined) out.Month = j.month;
        }
      }
    }
    return out;
  });

  if (cellErrorCount > 8) {
    warnings.push(
      `مجموعاً ${toPersianDigits(cellErrorCount)} خطای تبدیل مقدار/واحد در ستون‌های نگاشت‌شده مشاهده شد.`
    );
  }

  return {
    mappedRows,
    errors,
    warnings,
    transformedCellsCount,
  };
}
