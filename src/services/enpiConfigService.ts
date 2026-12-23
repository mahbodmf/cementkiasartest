import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_ENPI_CONFIG,
  EnpiConfig,
  PlantMacroTargets,
  RevisionTargetValues,
  TargetEvaluationMode,
  TargetRevision,
} from '../tabs/04-energy-performance/subtabs/enpis/enpiCalculations';
import { getDaysInJalaliMonth } from './calendar/jalaliEngine';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
} from './dataManifest';
import { safeJsonParse } from '../utils/securityUtils';

export const ENPI_CONFIG_URL = DATA_MANIFEST.energyPerformance.enpiConfig;
export const ENPI_CONFIG_STORAGE_KEY = 'enms_enpi_config_v1';
export const ENPI_CONFIG_CUSTOM_FLAG_KEY = 'enms_enpi_config_custom_v1';
export const ENPI_CONFIG_UPDATED_EVENT = 'enms:enpi-config-updated';

export interface ProductionTargets {
  crusher: number;
  rawMill: number;
  kilnElec: number;
  cementMill: number;
  kilnThermal: number;
  totalElectricSec: number;
  kilnEfficiencyPct: number;
  millEfficiencyPct: number;
}

export interface CreateRevisionPayload {
  title: string;
  effectiveFrom: string;
  approvedBy: string;
  changeReason: string;
  targets: RevisionTargetValues;
}

function getFiniteNumber(val: unknown, fallback: number): number {
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

/**
 * نرمال‌سازی تاریخ شمسی (تبدیل ارقام فارسی و فرمت YYYY/MM/DD جهت مقایسه دقیق)
 */
export function normalizeJalaliDate(input: string): string {
  if (!input) return '';
  const english = input
    .trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/-/g, '/');
  const parts = english.split('/').map((p) => p.trim());
  if (parts.length !== 3) return '';
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return '';
  if (y < 1300 || y > 1500 || m < 1 || m > 12) return '';
  const maxDay = getDaysInJalaliMonth(y, m);
  if (d < 1 || d > maxDay) return '';
  const mm = m < 10 ? `0${m}` : String(m);
  const dd = d < 10 ? `0${d}` : String(d);
  return `${y}/${mm}/${dd}`;
}

export function isValidJalaliDate(input: string): boolean {
  return normalizeJalaliDate(input) !== '';
}

/**
 * محاسبه دقیق تاریخ شمسی یک روز قبل (برای ثبت effectiveTo نسخه آرشیو شده)
 */
export function getPreviousJalaliDate(jalaliDate: string): string {
  const norm = normalizeJalaliDate(jalaliDate);
  if (!norm) return jalaliDate;
  const [y, m, d] = norm.split('/').map(Number);
  if (d > 1) {
    return `${y}/${String(m).padStart(2, '0')}/${String(d - 1).padStart(2, '0')}`;
  }
  if (m > 1) {
    const prevM = m - 1;
    const prevD = getDaysInJalaliMonth(y, prevM);
    return `${y}/${String(prevM).padStart(2, '0')}/${String(prevD).padStart(2, '0')}`;
  }
  const prevY = y - 1;
  const prevD = getDaysInJalaliMonth(prevY, 12);
  return `${prevY}/12/${String(prevD).padStart(2, '0')}`;
}

/**
 * تبدیل RevisionTargetValues به ساختار ProductionTargets مورد استفاده کامپوننت‌های پایش تولید
 */
export function revisionTargetsToProductionTargets(t: RevisionTargetValues): ProductionTargets {
  return {
    crusher: getFiniteNumber(t.crusher, 0),
    rawMill: getFiniteNumber(t.rawMill, 0),
    kilnElec: getFiniteNumber(t.kilnElec, 0),
    cementMill: getFiniteNumber(t.cementMill, 0),
    kilnThermal: getFiniteNumber(t.kilnThermal, 0),
    totalElectricSec: getFiniteNumber(t.totalElec, 0),
    kilnEfficiencyPct: getFiniteNumber(t.kilnEfficiency, 0),
    millEfficiencyPct: getFiniteNumber(t.millEfficiency, 0),
  };
}

export function productionTargetsToRevisionTargets(t: ProductionTargets): RevisionTargetValues {
  return {
    crusher: getFiniteNumber(t.crusher, 0),
    rawMill: getFiniteNumber(t.rawMill, 0),
    kilnElec: getFiniteNumber(t.kilnElec, 0),
    cementMill: getFiniteNumber(t.cementMill, 0),
    kilnThermal: getFiniteNumber(t.kilnThermal, 0),
    totalElec: getFiniteNumber(t.totalElectricSec, 0),
    kilnEfficiency: getFiniteNumber(t.kilnEfficiencyPct, 0),
    millEfficiency: getFiniteNumber(t.millEfficiencyPct, 0),
  };
}

function buildFallbackRevisionFromFlatConfig(cfg: EnpiConfig): TargetRevision {
  const findDept = (id: string, fallback: number): number => {
    const found = cfg.stage1DepartmentTargets?.find((d) => d.id === id);
    return getFiniteNumber(found?.targetSec, fallback);
  };
  const defRev = DEFAULT_ENPI_CONFIG.targetRevisions![0];
  return {
    revisionId: 'rev-01',
    revisionCode: 'REV-01',
    title: defRev.title,
    effectiveFrom: defRev.effectiveFrom,
    effectiveTo: null,
    approvedBy: defRev.approvedBy,
    changeReason: defRev.changeReason,
    createdAt: defRev.createdAt,
    status: 'ACTIVE',
    targets: {
      crusher: findDept('crusher', defRev.targets.crusher),
      rawMill: findDept('rawMill', defRev.targets.rawMill),
      kilnElec: findDept('kilnElectric', defRev.targets.kilnElec),
      cementMill: findDept('cementMill', defRev.targets.cementMill),
      kilnThermal: findDept('kilnThermal', defRev.targets.kilnThermal),
      totalElec: getFiniteNumber(cfg.plantTargets?.totalElectricSecKwhTon, defRev.targets.totalElec),
      kilnEfficiency: getFiniteNumber(cfg.plantTargets?.kilnEfficiencyPct, defRev.targets.kilnEfficiency),
      millEfficiency: getFiniteNumber(cfg.plantTargets?.cementMillEfficiencyPct, defRev.targets.millEfficiency),
    },
  };
}

function sanitizeRevision(raw: Partial<TargetRevision>, index: number): TargetRevision | null {
  if (!raw || typeof raw !== 'object' || !raw.targets || typeof raw.targets !== 'object') {
    return null;
  }
  const t = raw.targets as Partial<RevisionTargetValues>;
  const defT = DEFAULT_ENPI_CONFIG.targetRevisions![0].targets;
  const numCode = String(index + 1).padStart(2, '0');
  const normFrom = normalizeJalaliDate(raw.effectiveFrom || '') || '1403/05/01';
  const normTo = raw.effectiveTo ? normalizeJalaliDate(raw.effectiveTo) || raw.effectiveTo : null;

  return {
    revisionId: raw.revisionId?.trim() || `rev-${numCode}`,
    revisionCode: raw.revisionCode?.trim() || `REV-${numCode}`,
    title: raw.title?.trim() || `نسخه اهداف ${numCode}`,
    effectiveFrom: normFrom,
    effectiveTo: normTo,
    approvedBy: raw.approvedBy?.trim() || 'کمیته انرژی کارخانه',
    changeReason: raw.changeReason?.trim() || 'بازنگری دوره‌ای اهداف انرژی',
    createdAt: raw.createdAt || new Date().toISOString(),
    status: raw.status === 'ACTIVE' ? 'ACTIVE' : 'ARCHIVED',
    targets: {
      crusher: getFiniteNumber(t.crusher, defT.crusher),
      rawMill: getFiniteNumber(t.rawMill, defT.rawMill),
      kilnElec: getFiniteNumber(t.kilnElec, defT.kilnElec),
      cementMill: getFiniteNumber(t.cementMill, defT.cementMill),
      kilnThermal: getFiniteNumber(t.kilnThermal, defT.kilnThermal),
      totalElec: getFiniteNumber(t.totalElec, defT.totalElec),
      kilnEfficiency: getFiniteNumber(t.kilnEfficiency, defT.kilnEfficiency),
      millEfficiency: getFiniteNumber(t.millEfficiency, defT.millEfficiency),
    },
  };
}

/**
 * همگام‌سازی فیلدهای تخت (stage1DepartmentTargets و plantTargets) با یک نسخه مشخص
 * تا موتور محاسبات EnPI و نمودارها مستقیماً با همان نسخه محاسبه کنند.
 */
export function applyRevisionToEnpiConfig(
  baseConfig: EnpiConfig,
  revision: TargetRevision
): EnpiConfig {
  const t = revision.targets;
  const targetByDeptId: Record<string, number> = {
    crusher: t.crusher,
    rawMill: t.rawMill,
    kilnElectric: t.kilnElec,
    cementMill: t.cementMill,
    kilnThermal: t.kilnThermal,
  };

  const updatedStage1 = (baseConfig.stage1DepartmentTargets || DEFAULT_ENPI_CONFIG.stage1DepartmentTargets).map(
    (dept) =>
      dept.id in targetByDeptId
        ? { ...dept, targetSec: targetByDeptId[dept.id] }
        : dept
  );

  const plantTargets: PlantMacroTargets = {
    totalElectricSecKwhTon: t.totalElec,
    totalThermalSecKcalKg: t.kilnThermal,
    kilnEfficiencyPct: t.kilnEfficiency,
    cementMillEfficiencyPct: t.millEfficiency,
  };

  return {
    ...baseConfig,
    plantTargets,
    stage1DepartmentTargets: updatedStage1,
  };
}

/**
 * نرمال‌سازی و ادغام ایمن ساختار پیکربندی نسخه ۲ (شامل targetRevisions و activeRevisionId)
 */
export function normalizeEnpiConfig(
  base: EnpiConfig,
  override?: Partial<EnpiConfig> | null
): EnpiConfig {
  const mergedBase: EnpiConfig = {
    ...DEFAULT_ENPI_CONFIG,
    ...base,
    dataSources: {
      ...DEFAULT_ENPI_CONFIG.dataSources,
      ...(base.dataSources || {}),
    },
    calorificFactors: {
      ...DEFAULT_ENPI_CONFIG.calorificFactors,
      ...(base.calorificFactors || {}),
    },
    regressionModels: base.regressionModels || DEFAULT_ENPI_CONFIG.regressionModels,
    stage1DepartmentTargets:
      Array.isArray(base.stage1DepartmentTargets) && base.stage1DepartmentTargets.length > 0
        ? base.stage1DepartmentTargets
        : DEFAULT_ENPI_CONFIG.stage1DepartmentTargets,
  };

  const sourceRevisionsRaw =
    Array.isArray(override?.targetRevisions) && override!.targetRevisions!.length > 0
      ? override!.targetRevisions!
      : Array.isArray(mergedBase.targetRevisions) && mergedBase.targetRevisions.length > 0
      ? mergedBase.targetRevisions
      : null;

  let revisions: TargetRevision[] = [];
  if (sourceRevisionsRaw) {
    revisions = sourceRevisionsRaw
      .map((r, i) => sanitizeRevision(r, i))
      .filter((r): r is TargetRevision => r !== null);
  }

  if (revisions.length === 0) {
    // مهاجرت خودکار از ساختار قدیمی بدون targetRevisions
    const flatSource = override
      ? {
          ...mergedBase,
          ...override,
          plantTargets: { ...mergedBase.plantTargets, ...(override.plantTargets || {}) } as PlantMacroTargets,
          stage1DepartmentTargets: override.stage1DepartmentTargets || mergedBase.stage1DepartmentTargets,
        }
      : mergedBase;
    revisions = [buildFallbackRevisionFromFlatConfig(flatSource)];
  }

  // تضمین وجود دقیقاً یک نسخه ACTIVE
  const requestedActiveId = override?.activeRevisionId || mergedBase.activeRevisionId;
  let activeRev =
    revisions.find((r) => r.revisionId === requestedActiveId) ||
    revisions.find((r) => r.status === 'ACTIVE') ||
    revisions[revisions.length - 1];

  revisions = revisions.map((r) => ({
    ...r,
    status: r.revisionId === activeRev.revisionId ? 'ACTIVE' : 'ARCHIVED',
    effectiveTo: r.revisionId === activeRev.revisionId ? null : r.effectiveTo,
  }));

  activeRev = revisions.find((r) => r.revisionId === activeRev.revisionId) || revisions[revisions.length - 1];

  const synced = applyRevisionToEnpiConfig(
    {
      ...mergedBase,
      version: '2.0.0',
      activeRevisionId: activeRev.revisionId,
      targetRevisions: revisions,
    },
    activeRev
  );

  return synced;
}

/**
 * استخراج نسخه فعال فعلی (ACTIVE)
 */
export function getActiveRevision(config: EnpiConfig): TargetRevision {
  const revisions = config.targetRevisions || [];
  if (revisions.length === 0) {
    return buildFallbackRevisionFromFlatConfig(config);
  }
  return (
    revisions.find((r) => r.revisionId === config.activeRevisionId) ||
    revisions.find((r) => r.status === 'ACTIVE') ||
    revisions[revisions.length - 1]
  );
}

/**
 * دریافت لیست نسخه‌ها مرتب‌شده بر اساس ترتیب ثبت/اعتبار
 */
export function getAllRevisions(config: EnpiConfig): TargetRevision[] {
  const revisions = config.targetRevisions || [];
  if (revisions.length === 0) {
    return [buildFallbackRevisionFromFlatConfig(config)];
  }
  return revisions;
}

/**
 * بازیابی نسخه معتبر اهداف برای یک تاریخ شمسی مشخص (حالت Historical یا Active)
 */
export function resolveRevisionForDate(
  config: EnpiConfig,
  jalaliDate: string,
  mode: TargetEvaluationMode = 'active'
): TargetRevision {
  const activeRev = getActiveRevision(config);
  if (mode === 'active') {
    return activeRev;
  }

  const normDate = normalizeJalaliDate(jalaliDate);
  const revisions = getAllRevisions(config);
  if (!normDate || revisions.length <= 1) {
    return activeRev;
  }

  // جستجو در بازه [effectiveFrom, effectiveTo] با اولویت جدیدترین نسخه منطبق
  const sortedByFromDesc = [...revisions].sort((a, b) =>
    b.effectiveFrom.localeCompare(a.effectiveFrom)
  );

  const exactMatch = sortedByFromDesc.find((rev) => {
    const afterStart = normDate >= rev.effectiveFrom;
    const beforeEnd = !rev.effectiveTo || normDate <= rev.effectiveTo;
    return afterStart && beforeEnd;
  });

  if (exactMatch) {
    return exactMatch;
  }

  // اگر تاریخ بین بازه‌ها باشد، آخرین نسخه شروع‌شده قبل از آن تاریخ
  const latestStartedBefore = sortedByFromDesc.find((rev) => normDate >= rev.effectiveFrom);
  if (latestStartedBefore) {
    return latestStartedBefore;
  }

  // اگر تاریخ قدیمی‌تر از اولین نسخه ثبت‌شده باشد، قدیمی‌ترین نسخه (REV-01)
  return sortedByFromDesc[sortedByFromDesc.length - 1];
}

/**
 * بازیابی نسخه معتبر اهداف برای مجموعه‌ای از کلیدهای دوره (مثلاً ['1405_05'] یا فصل/سال)
 */
export function resolveRevisionForPeriodKeys(
  config: EnpiConfig,
  periodKeys: string[],
  mode: TargetEvaluationMode = 'active'
): TargetRevision {
  if (mode === 'active' || periodKeys.length === 0) {
    return getActiveRevision(config);
  }
  // استفاده از آخرین ماه دوره انتخابی به عنوان تاریخ مرجع دوره (روز ۱۵ ماه)
  const sortedKeys = [...periodKeys].sort();
  const latestKey = sortedKeys[sortedKeys.length - 1];
  const [yStr, mStr] = latestKey.split('_');
  if (!yStr || !mStr) {
    return getActiveRevision(config);
  }
  const refDate = `${yStr}/${mStr.padStart(2, '0')}/15`;
  return resolveRevisionForDate(config, refDate, 'historical');
}

export function extractProductionTargets(config: EnpiConfig): ProductionTargets {
  const activeRev = getActiveRevision(config);
  return revisionTargetsToProductionTargets(activeRev.targets);
}

/**
 * تولید کد نسخه بعدی (REV-01 -> REV-02 -> ...)
 */
export function getNextRevisionCode(revisions: TargetRevision[]): {
  revisionId: string;
  revisionCode: string;
} {
  let maxNum = revisions.length;
  for (const rev of revisions) {
    const match = rev.revisionCode.match(/(\d+)$/) || rev.revisionId.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  const nextNum = String(maxNum + 1).padStart(2, '0');
  return {
    revisionId: `rev-${nextNum}`,
    revisionCode: `REV-${nextNum}`,
  };
}

/**
 * ثبت بازنگری جدید به صورت تغییرناپذیر (Immutable Append-Only):
 * نسخه فعال قبلی به ARCHIVED تغییر وضعیت داده و effectiveTo دریافت می‌کند و نسخه جدید به انتهای آرایه اضافه می‌شود.
 */
export function appendNewTargetRevision(
  currentConfig: EnpiConfig,
  payload: CreateRevisionPayload
): EnpiConfig {
  const normalized = normalizeEnpiConfig(currentConfig);
  const existingRevisions = getAllRevisions(normalized);
  const normEffectiveFrom = normalizeJalaliDate(payload.effectiveFrom);

  if (!normEffectiveFrom) {
    throw new Error('فرمت تاریخ شمسی شروع اعتبار نامعتبر است (مثال معتبر: 1405/06/01).');
  }

  const { revisionId, revisionCode } = getNextRevisionCode(existingRevisions);
  const prevEffectiveTo = getPreviousJalaliDate(normEffectiveFrom);

  const archivedRevisions: TargetRevision[] = existingRevisions.map((rev) => {
    if (rev.status === 'ACTIVE' || rev.revisionId === normalized.activeRevisionId) {
      const safeEnd =
        prevEffectiveTo >= rev.effectiveFrom ? prevEffectiveTo : rev.effectiveFrom;
      return {
        ...rev,
        status: 'ARCHIVED',
        effectiveTo: rev.effectiveTo || safeEnd,
      };
    }
    return rev;
  });

  const newRevision: TargetRevision = {
    revisionId,
    revisionCode,
    title: payload.title.trim(),
    effectiveFrom: normEffectiveFrom,
    effectiveTo: null,
    approvedBy: payload.approvedBy.trim(),
    changeReason: payload.changeReason.trim(),
    createdAt: new Date().toISOString(),
    status: 'ACTIVE',
    targets: {
      crusher: Number(payload.targets.crusher.toFixed(2)),
      rawMill: Number(payload.targets.rawMill.toFixed(2)),
      kilnElec: Number(payload.targets.kilnElec.toFixed(2)),
      cementMill: Number(payload.targets.cementMill.toFixed(2)),
      kilnThermal: Number(payload.targets.kilnThermal.toFixed(2)),
      totalElec: Number(payload.targets.totalElec.toFixed(2)),
      kilnEfficiency: Number(payload.targets.kilnEfficiency.toFixed(2)),
      millEfficiency: Number(payload.targets.millEfficiency.toFixed(2)),
    },
  };

  const nextRevisions = [...archivedRevisions, newRevision];
  const updatedConfig = normalizeEnpiConfig({
    ...normalized,
    activeRevisionId: newRevision.revisionId,
    targetRevisions: nextRevisions,
  });

  return saveEnpiConfigOverride(updatedConfig);
}

export function hasCustomEnpiConfigOverride(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      localStorage.getItem(ENPI_CONFIG_CUSTOM_FLAG_KEY) === '1' &&
      Boolean(localStorage.getItem(ENPI_CONFIG_STORAGE_KEY))
    );
  } catch {
    return false;
  }
}

export function readStoredEnpiConfig(): EnpiConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ENPI_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EnpiConfig;
    if (parsed && (Array.isArray(parsed.targetRevisions) || Array.isArray(parsed.stage1DepartmentTargets))) {
      return normalizeEnpiConfig(DEFAULT_ENPI_CONFIG, parsed);
    }
  } catch {
    // ignore malformed storage data
  }
  return null;
}

/**
 * بارگذاری پیکربندی مرکزی از public/data/04-energy-performance/enpi-config.json
 * با حفظ تاریخچه نسخه‌های ثبت‌شده در localStorage
 */
export async function loadEnpiConfig(forceServer = false): Promise<EnpiConfig> {
  const fileConfig = await fetchPublicJson<EnpiConfig>(ENPI_CONFIG_URL, {
    forceRefresh: forceServer,
    validate: (d) =>
      Boolean(
        d &&
          typeof d === 'object' &&
          (Array.isArray((d as EnpiConfig).targetRevisions) ||
            Array.isArray((d as EnpiConfig).stage1DepartmentTargets))
      ),
  });

  const normalizedFileConfig = normalizeEnpiConfig(fileConfig);

  if (!forceServer && hasCustomEnpiConfigOverride()) {
    const storedOverride = readStoredEnpiConfig();
    if (storedOverride) {
      return normalizeEnpiConfig(normalizedFileConfig, storedOverride);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ENPI_CONFIG_STORAGE_KEY, JSON.stringify(normalizedFileConfig));
    } catch {
      // ignore quota errors
    }
  }

  return normalizedFileConfig;
}

/**
 * ذخیره پیکربندی به‌روزشده در localStorage با کلید مشترک و انتشار رویداد همگام‌سازی زنده
 */
export function saveEnpiConfigOverride(updatedConfig: EnpiConfig): EnpiConfig {
  const normalized = normalizeEnpiConfig(DEFAULT_ENPI_CONFIG, updatedConfig);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ENPI_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
      localStorage.setItem(ENPI_CONFIG_CUSTOM_FLAG_KEY, '1');
      window.dispatchEvent(new CustomEvent<EnpiConfig>(ENPI_CONFIG_UPDATED_EVENT, { detail: normalized }));
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

/**
 * بازگردانی کل آرشیو و پیکربندی از یک فایل JSON پشتیبان
 */
export function restoreEnpiConfigFromArchiveJson(rawJsonText: string): EnpiConfig {
  let parsed: any;
  try {
    parsed = safeJsonParse(rawJsonText);
  } catch {
    throw new Error('فایل انتخاب‌شده دارای ساختار معتبر JSON نیست.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (!Array.isArray(parsed.targetRevisions) && !Array.isArray(parsed.stage1DepartmentTargets))
  ) {
    throw new Error('فایل JSON انتخاب‌شده فاقد آرایه معتبر targetRevisions یا ساختار enpi-config.json است.');
  }

  if (Array.isArray(parsed.targetRevisions) && parsed.targetRevisions.length === 0) {
    throw new Error('آرایه targetRevisions در فایل آرشیو خالی است.');
  }

  const normalized = normalizeEnpiConfig(DEFAULT_ENPI_CONFIG, parsed as Partial<EnpiConfig>);
  return saveEnpiConfigOverride(normalized);
}

/**
 * بازنشانی کامل به فایل پایه public/data/04-energy-performance/enpi-config.json
 */
export async function resetEnpiConfigToFile(): Promise<EnpiConfig> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(ENPI_CONFIG_CUSTOM_FLAG_KEY);
      localStorage.removeItem(ENPI_CONFIG_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  const freshConfig = await loadEnpiConfig(true);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<EnpiConfig>(ENPI_CONFIG_UPDATED_EVENT, { detail: freshConfig }));
  }
  return freshConfig;
}

/**
 * دانلود خروجی کامل JSON شامل کل تاریخچه آرشیو نسخه‌ها جهت بایگانی در سیستم یا Google Drive
 */
export function downloadEnpiConfigJson(config: EnpiConfig, customFileName?: string): void {
  const normalized = normalizeEnpiConfig(DEFAULT_ENPI_CONFIG, config);
  const cleanJson = JSON.stringify(normalized, null, 2);
  const blob = new Blob([cleanJson], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = customFileName || 'enpi-config.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * هوک React یکپارچه برای دسترسی زنده به نسخه‌های هدف، تاریخچه ممیزی و عملیات نسخه‌گذاری
 */
export function useEnpiConfig() {
  const [config, setConfig] = useState<EnpiConfig>(
    () => readStoredEnpiConfig() ?? normalizeEnpiConfig(DEFAULT_ENPI_CONFIG)
  );
  const [isCustomized, setIsCustomized] = useState<boolean>(() => hasCustomEnpiConfigOverride());
  const [isLoadingConfig, setIsLoadingConfig] = useState<boolean>(true);
  const [configError, setConfigError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setConfigError(null);
    loadEnpiConfig()
      .then((loaded) => {
        if (!mounted) return;
        setConfig(loaded);
        setIsCustomized(hasCustomEnpiConfigOverride());
      })
      .catch((err) => {
        if (!mounted) return;
        setConfigError(formatDataLoadError(ENPI_CONFIG_URL, err));
      })
      .finally(() => {
        if (mounted) setIsLoadingConfig(false);
      });

    const handleCustomEvent = (event: Event) => {
      const customEv = event as CustomEvent<EnpiConfig>;
      if (customEv.detail) {
        setConfig(customEv.detail);
        setIsCustomized(hasCustomEnpiConfigOverride());
      }
    };

    const handleStorageEvent = (event: StorageEvent) => {
      if (
        event.key === ENPI_CONFIG_STORAGE_KEY ||
        event.key === ENPI_CONFIG_CUSTOM_FLAG_KEY
      ) {
        const stored = readStoredEnpiConfig();
        if (stored) {
          setConfig(stored);
          setIsCustomized(hasCustomEnpiConfigOverride());
        }
      }
    };

    window.addEventListener(ENPI_CONFIG_UPDATED_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      mounted = false;
      window.removeEventListener(ENPI_CONFIG_UPDATED_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  const createRevision = useCallback(
    (payload: CreateRevisionPayload) => {
      const updated = appendNewTargetRevision(config, payload);
      setConfig(updated);
      setIsCustomized(true);
      return updated;
    },
    [config]
  );

  const importArchiveJson = useCallback((rawText: string) => {
    const restored = restoreEnpiConfigFromArchiveJson(rawText);
    setConfig(restored);
    setIsCustomized(true);
    return restored;
  }, []);

  const resetToDefaultFile = useCallback(async () => {
    const fresh = await resetEnpiConfigToFile();
    setConfig(fresh);
    setIsCustomized(false);
    return fresh;
  }, []);

  const activeRevision = useMemo(() => getActiveRevision(config), [config]);
  const revisions = useMemo(() => getAllRevisions(config), [config]);
  const targets = useMemo(() => revisionTargetsToProductionTargets(activeRevision.targets), [activeRevision]);

  return {
    config,
    activeRevision,
    revisions,
    targets,
    isCustomized,
    isLoadingConfig,
    configError,
    createRevision,
    importArchiveJson,
    resetToDefaultFile,
    downloadConfigJson: downloadEnpiConfigJson,
  };
}
