import * as XLSX from 'xlsx';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
  clearPublicJsonCache,
} from './dataManifest';
import {
  parseJalaliString,
  formatJalaliToString,
  formatPeriodKeyLabel,
  parsePeriodKey,
  getTodayJalali,
  pad2,
} from './calendar';
import { getCurrentPersianDateTime, toPersianDigits } from '../utils/persianUtils';
import {
  safeJsonParse,
  sanitizeFileName,
  isSafeObjectKey,
  validateUploadFile,
  MAX_EXCEL_IMPORT_BYTES,
  MAX_JSON_IMPORT_BYTES,
} from '../utils/securityUtils';
import { parseCementExcel, MonthDataBundle } from '../utils/excelParser';
import type { UserRole } from '../context/AppSettingsContext';
import { storageAdapter, StorageAdapterStatus, StorageBackendKind } from './storageAdapter';

export const ARCHIVE_STORAGE_KEY = 'enms_data_hub_archive_v1';
export const MAPPING_PROFILES_KEY_REF = 'enms_data_hub_mapping_profiles_v1';
export const ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // 5 MB typical localStorage limit

export type DataHubGroup =
  | 'operations'
  | 'core'
  | 'config'
  | 'context'
  | 'review'
  | 'governance';
export type DataHubImportMode =
  | 'cement-excel-bundle'
  | 'period-log-map'
  | 'json-array'
  | 'json-object';

export type ArchiveSourceType = 'excel' | 'json' | 'form' | 'restore' | 'backup';
export type MergeStrategy = 'merge' | 'replace';

export interface SchemaFieldDef {
  type?: string;
  description?: string;
  unit?: string;
  example?: string | number;
  default?: string | number;
  enum?: string[];
}

export interface SchemaDatasetEntry {
  id: string;
  title: string;
  description?: string;
  filePath: string;
  primaryKey?: string;
  indexedFields?: string[];
  updateFrequency?: string;
  unit?: string;
  schema?: Record<string, SchemaFieldDef>;
  deprecated?: boolean;
  replacedBy?: string | string[];
}

export interface SchemaRegistryPayload {
  registryVersion?: string;
  standard?: string;
  primaryKeyGlobal?: string;
  dateKeyFormat?: string;
  calendarType?: string;
  datasets?: Record<string, SchemaDatasetEntry>;
}

export interface DataHubTargetDescriptor {
  key: string;
  group: DataHubGroup;
  groupLabel: string;
  label: string;
  description: string;
  filePath: string;
  storageKey: string;
  schemaKey?: string;
  importMode: DataHubImportMode;
  supportsExcel: boolean;
  /** نشانگر مسیر قدیمی که جایگزین ماژولار دارد (بدون حذف فیزیکی) */
  deprecated?: boolean;
  deprecatedReason?: string;
  /** کلیدهای راهنما برای مسیریابی خودکار فایل آپلودشده */
  matchKeywords: string[];
  /** در صورت داشتن چند فایل مرتبط (مثل بسته جامع اکسل کارخانه) */
  bundleKeys?: Record<
    'dispatch' | 'production' | 'stops' | 'energy',
    { storageKey: string; filePath: string }
  >;
}

export interface StorageWriteResult {
  ok: boolean;
  isQuotaError?: boolean;
  error?: string;
}

export interface StorageUsageInfo {
  totalUsedBytes: number;
  archiveBytes: number;
  quotaBytes: number;
  usagePct: number;
  itemCount: number;
  isNearLimit: boolean;
  isCritical: boolean;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  recordCount: number;
  detectedPeriodKey: string;
  detectedPeriodLabel: string;
  sampleRows: Record<string, unknown>[];
  byteSize: number;
}

export interface ArchiveVersionRecord {
  id: string;
  version: number;
  createdAtIso: string;
  jalaliDateTime: string;
  targetKey: string;
  targetLabel: string;
  filePath: string;
  storageKey: string;
  source: ArchiveSourceType;
  periodKey: string;
  periodLabel: string;
  recordCount: number;
  byteSize: number;
  registeredByRole: UserRole;
  registeredByName: string;
  notes?: string;
  mappingProfileName?: string;
  sourceSheetName?: string;
  payload: unknown;
}

export interface TargetStatusSnapshot {
  key: string;
  hasLocalOverride: boolean;
  localOverrideBytes: number;
  archiveCount: number;
  latestArchive?: ArchiveVersionRecord;
  publicStatus: 'ok' | 'empty' | 'error' | 'virtual';
  publicRecordCount: number | null;
  publicError?: string;
  activeRecordCount: number | null;
}

export const ROLE_LABELS_FA: Record<UserRole, string> = {
  manager: 'مدیر انرژی',
  operator: 'اپراتور ثبت داده',
  auditor: 'ممیز (فقط‌خواندنی)',
};

export const SOURCE_LABELS_FA: Record<ArchiveSourceType, string> = {
  excel: 'اکسل',
  json: 'فایل JSON',
  form: 'فرم دستی',
  restore: 'بازیابی نسخه',
  backup: 'اسنپ‌شات پشتیبان',
};

export const GROUP_LABELS_FA: Record<DataHubGroup, string> = {
  operations: 'عملیات و گزارش‌های ماهانه',
  core: 'دیتاست‌های هسته و EnPI',
  config: 'پیکربندی، خطوط مبنا و تقویم',
  context: 'بافت سازمان و الزامات قانونی',
  review: 'بازنگری انرژی، SEU و اقدامات',
  governance: 'کمیته انرژی، اهداف و پروژه‌ها',
};

/**
 * ساخت پویای کاتالوگ تمام مسیرهای متصل به DATA_MANIFEST (بدون داده هاردکدشده)
 */
export function buildDataHubCatalog(
  schemaRegistry?: SchemaRegistryPayload | null
): DataHubTargetDescriptor[] {
  const schemaDatasets = schemaRegistry?.datasets || {};

  const catalog: DataHubTargetDescriptor[] = [
    {
      key: 'cement-excel-bundle',
      group: 'operations',
      groupLabel: GROUP_LABELS_FA.operations,
      label: 'بسته جامع ماهانه اکسل کارخانه',
      description: 'تجزیه خودکار فایل اکسل گزارش روزانه و به‌روزرسانی همزمان تولید، انرژی، توقفات و بارگیرخانه',
      filePath: 'بسته ۴گانه /data/02-5-operations & 03-energy-review',
      storageKey: 'cement_bundle_virtual',
      importMode: 'cement-excel-bundle',
      supportsExcel: true,
      matchKeywords: ['گزارش', 'روزانه', 'تولید', 'کارخانه', 'سیمان', 'bundle', 'dispatch', 'production'],
      bundleKeys: {
        dispatch: {
          storageKey: 'cement_dispatch_logs',
          filePath: DATA_MANIFEST.operationsLogs.cementDispatch,
        },
        production: {
          storageKey: 'cement_production_logs',
          filePath: DATA_MANIFEST.operationsLogs.productionReport,
        },
        stops: {
          storageKey: 'cement_stops_logs',
          filePath: DATA_MANIFEST.operationsLogs.departmentStops,
        },
        energy: {
          storageKey: 'cement_energy_logs',
          filePath: DATA_MANIFEST.operationsLogs.energyConsumption,
        },
      },
    },
    {
      key: 'ops-production-report',
      group: 'operations',
      groupLabel: GROUP_LABELS_FA.operations,
      label: 'گزارش روزانه تولید (Production Log)',
      description: 'نگاشت ماهانه تولید کلینکر، سیمان، خوراک کوره و مصرف ویژه',
      filePath: DATA_MANIFEST.operationsLogs.productionReport,
      storageKey: 'cement_production_logs',
      importMode: 'period-log-map',
      supportsExcel: false,
      matchKeywords: ['daily-production-report', 'production_logs', 'clinkerTon', 'rawMealTon'],
    },
    {
      key: 'ops-energy-consumption',
      group: 'operations',
      groupLabel: GROUP_LABELS_FA.operations,
      label: 'لاگ مصرف حامل‌های انرژی (Energy Log)',
      description: 'نگاشت ماهانه برق دپارتمان‌ها، گاز طبیعی و سوخت مایع',
      filePath: DATA_MANIFEST.operationsLogs.energyConsumption,
      storageKey: 'cement_energy_logs',
      importMode: 'period-log-map',
      supportsExcel: false,
      matchKeywords: ['energy-consumption-log', 'energy_logs', 'totalElectricityKwh', 'naturalGasNm3'],
    },
    {
      key: 'ops-department-stops',
      group: 'operations',
      groupLabel: GROUP_LABELS_FA.operations,
      label: 'لاگ ساعات کارکرد و توقفات (Stops Log)',
      description: 'نگاشت ماهانه کارکرد، توقف و علل توقف واحدها',
      filePath: DATA_MANIFEST.operationsLogs.departmentStops,
      storageKey: 'cement_stops_logs',
      importMode: 'period-log-map',
      supportsExcel: false,
      matchKeywords: ['department-stops-log', 'stops_logs', 'runHours', 'stopHours'],
    },
    {
      key: 'ops-cement-dispatch',
      group: 'operations',
      groupLabel: GROUP_LABELS_FA.operations,
      label: 'لاگ تحویل و بارگیرخانه (Dispatch Log)',
      description: 'نگاشت ماهانه تحویل فله، پاکتی و موجودی سیلوها',
      filePath: DATA_MANIFEST.operationsLogs.cementDispatch,
      storageKey: 'cement_dispatch_logs',
      importMode: 'period-log-map',
      supportsExcel: false,
      matchKeywords: ['cement-dispatch-log', 'dispatch_logs', 'bulk', 'bagged'],
    },
    {
      key: 'config-baselines',
      group: 'config',
      groupLabel: GROUP_LABELS_FA.config,
      label: 'تنظیمات خطوط مبنا و آستانه‌های هشدار',
      description: 'اهداف SEC حرارتی/الکتریکی، حد ایمن دپو و بنچمارک دپارتمان‌ها',
      filePath: DATA_MANIFEST.config.baselines,
      storageKey: 'enms_hub_override_config_baselines',
      importMode: 'json-object',
      supportsExcel: false,
      matchKeywords: ['baselines', 'target_thermal_kcal_kg', 'target_electric_kwh_ton'],
    },
    {
      key: 'config-header-kpis',
      group: 'config',
      groupLabel: GROUP_LABELS_FA.config,
      label: 'پیکربندی کارت‌های شاخص کلان هدر',
      description: 'عناوین، مقادیر پایه و واحدهای ۵ کارت شاخص بالای داشبورد',
      filePath: DATA_MANIFEST.config.headerKpis,
      storageKey: 'enms_header_kpis',
      importMode: 'json-array',
      supportsExcel: true,
      matchKeywords: ['headerKpiConfig', 'header_kpis', 'thermal_energy', 'clinker_target'],
    },
  ];

  // دیتاست‌های هسته بر اساس DATA_MANIFEST.coreDatasets و schema-registry.json
  const coreOrder = Object.keys(DATA_MANIFEST.coreDatasets) as Array<
    keyof typeof DATA_MANIFEST.coreDatasets
  >;
  for (const key of coreOrder) {
    const filePath = DATA_MANIFEST.coreDatasets[key];
    const schemaEntry = schemaDatasets[key];
    const isObjectSchema =
      key === 'organization-context' || key === 'seu-registry';
    const isDeprecatedCore = isObjectSchema || Boolean(schemaEntry?.deprecated);
    const deprecatedReason =
      key === 'organization-context'
        ? 'منسوخ (Deprecated): در رابط کاربری مصرف نمی‌شود. از مسیرهای ماژولار 02-organization-context/ استفاده کنید.'
        : key === 'seu-registry'
        ? 'منسوخ (Deprecated): جایگزین‌شده با 03-energy-review/seu-inventory.json و 03-energy-review/action-plans.json.'
        : undefined;
    const baseLabel = schemaEntry?.title || key;
    const baseDescription = schemaEntry?.description || `دیتاست هسته متصل به ${filePath}`;
    catalog.push({
      key: `core-${key}`,
      group: 'core',
      groupLabel: GROUP_LABELS_FA.core,
      label: isDeprecatedCore ? `${baseLabel} (منسوخ / Deprecated)` : baseLabel,
      description: deprecatedReason ? `${deprecatedReason} — ${baseDescription}` : baseDescription,
      filePath: schemaEntry?.filePath || filePath,
      storageKey: `enms_hub_override_core_${key}`,
      schemaKey: key,
      importMode: isObjectSchema ? 'json-object' : 'json-array',
      supportsExcel: !isObjectSchema,
      deprecated: isDeprecatedCore || undefined,
      deprecatedReason,
      matchKeywords: [
        key,
        ...(schemaEntry?.schema ? Object.keys(schemaEntry.schema) : []),
      ],
    });
  }

  // ماژول‌های ISO 50001 از DATA_MANIFEST (تقسیم‌شده به ۴ گروه منطقی بدون هیچ ادغام فیزیکی یا حذف filePath)
  const moduleDefs: Array<{
    key: string;
    group: DataHubGroup;
    label: string;
    description: string;
    filePath: string;
    importMode: DataHubImportMode;
    supportsExcel: boolean;
    keywords: string[];
  }> = [
    {
      key: 'mod-org-profile',
      group: 'context',
      label: 'شناسنامه و محدوده سازمان',
      description: 'مشخصات کارخانه و دامنه کاربرد EnMS',
      filePath: DATA_MANIFEST.organizationContext.profile,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['profile', 'organization'],
    },
    {
      key: 'mod-legal-requirements',
      group: 'context',
      label: 'الزامات قانونی و مقرراتی انرژی',
      description: 'ثبت و پایش قوانین، استانداردها و وضعیت انطباق',
      filePath: DATA_MANIFEST.organizationContext.legalRequirements,
      importMode: 'json-array',
      supportsExcel: true,
      keywords: ['legal-requirements', 'compliance'],
    },
    {
      key: 'mod-stakeholders',
      group: 'context',
      label: 'ماتریس ذینفعان انرژی',
      description: 'انتظارات و نیازهای ذینفعان داخلی و خارجی',
      filePath: DATA_MANIFEST.organizationContext.stakeholders,
      importMode: 'json-array',
      supportsExcel: true,
      keywords: ['stakeholders'],
    },
    {
      key: 'mod-seu-inventory',
      group: 'review',
      label: 'فهرست تجهیزات و مصارف بارز (SEU Inventory)',
      description: 'جزئیات فنی و مصرف تجهیزات بارز در بازنگری انرژی',
      filePath: DATA_MANIFEST.energyReview.seuInventory,
      importMode: 'json-array',
      supportsExcel: true,
      keywords: ['seu-inventory', 'seuInventory'],
    },
    {
      key: 'mod-action-plans',
      group: 'review',
      label: 'برنامه‌های اقدام بهبود انرژی',
      description: 'ماتریس اقدامات اصلاحی و بهبود عملکرد انرژی',
      filePath: DATA_MANIFEST.energyReview.actionPlans,
      importMode: 'json-array',
      supportsExcel: true,
      keywords: ['action-plans', 'actionPlans'],
    },
    {
      key: 'mod-enpi-config',
      group: 'core',
      label: 'پیکربندی EnPI و مدل‌های رگرسیون',
      description: 'تنظیمات شاخص‌های عملکرد انرژی و خطوط مبنای آماری',
      filePath: DATA_MANIFEST.energyPerformance.enpiConfig,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['enpi-config'],
    },
    {
      key: 'mod-meeting-minutes',
      group: 'governance',
      label: 'صورتجلسات کمیته عالی انرژی',
      description: 'تاریخچه جلسات، حاضرین و خلاصه مذاکرات کمیته',
      filePath: DATA_MANIFEST.committee.meetingMinutes,
      importMode: 'json-array',
      supportsExcel: true,
      keywords: ['meeting-minutes', 'minutes'],
    },
    {
      key: 'mod-committee-actions',
      group: 'governance',
      label: 'مصوبات و اقدامات کمیته انرژی',
      description: 'وضعیت پیگیری و نرخ تحقق مصوبات کمیته',
      filePath: DATA_MANIFEST.committee.actionItems,
      importMode: 'json-array',
      supportsExcel: true,
      keywords: ['action-items', 'committee'],
    },
    {
      key: 'mod-energy-projects',
      group: 'governance',
      label: 'اهداف، فرصت‌ها و پروژه‌های انرژی',
      description: 'بانک فرصت‌ها، پروژه‌های CAPEX/OPEX و درصد پیشرفت',
      filePath: DATA_MANIFEST.objectivesProjects.energyProjects,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['energy-projects', 'opportunities', 'projects'],
    },
    {
      key: 'mod-org-context-swot',
      group: 'context',
      label: 'بافت سازمان و تحلیل SWOT',
      description: 'منبع اصلی تحلیل SWOT و مسائل درون/برون‌سازمانی در تب بافت سازمان',
      filePath: DATA_MANIFEST.organizationContext.context,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['swotAnalysis', 'organization-context', 'swot'],
    },
    {
      key: 'mod-energy-policy',
      group: 'context',
      label: 'خط‌مشی جامع انرژی',
      description: 'بیانیه خط‌مشی انرژی سازمان، تعهدات و تاریخچه بازنگری',
      filePath: DATA_MANIFEST.organizationContext.energyPolicy,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['energy-policy', 'policy'],
    },
    {
      key: 'mod-strategies-bsc',
      group: 'context',
      label: 'استراتژی‌ها و کارت امتیازی متوازن (BSC)',
      description: 'اهداف راهبردی انرژی متصل به آبشار اهداف در تب پروژه‌ها و BSC',
      filePath: DATA_MANIFEST.organizationContext.strategiesBsc,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['strategies-bsc', 'bsc', 'strategies'],
    },
    {
      key: 'mod-boundary-matrix',
      group: 'context',
      label: 'ماتریس محدوده و مرزهای فرآیندی',
      description: 'تعریف مرزهای فرآیندی و تجهیزات کلیدی هر دپارتمان',
      filePath: DATA_MANIFEST.organizationContext.boundaryMatrix,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['boundary-matrix', 'processBoundaries'],
    },
    {
      key: 'mod-energy-review-advanced',
      group: 'review',
      label: 'داده‌های تکمیلی بازنگری انرژی',
      description: 'افراد کلیدی، سهم انرژی دپارتمان‌ها، راندمان تجهیزات و پیش‌بینی سالانه',
      filePath: DATA_MANIFEST.energyReview.advanced,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['energy-review-advanced', 'keyPersonnel', 'energyBreakdown', 'equipmentEfficiency'],
    },
    {
      key: 'mod-departments-equipment',
      group: 'review',
      label: 'فهرست دپارتمان‌ها و تجهیزات بازنگری انرژی',
      description: 'ساختار دپارتمان‌ها و شناسنامه تجهیزات فرآیندی در تب بازنگری انرژی',
      filePath: DATA_MANIFEST.energyReview.departmentsEquipment,
      importMode: 'json-array',
      supportsExcel: true,
      keywords: ['departments-equipment', 'equipments'],
    },
    {
      key: 'mod-relevant-variables',
      group: 'review',
      label: 'بانک متغیرهای مرتبط و عوامل استاتیک (v3.0.0)',
      description: 'کاتالوگ جامع متغیرهای پویا/ثابت، حساسیت، کنتور آنلاین و بازه کالیبراسیون',
      filePath: DATA_MANIFEST.energyReview.relevantVariables,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['relevant-variables', 'variables', 'sensitivityFactor'],
    },
    {
      key: 'mod-equipment-benchmarks',
      group: 'review',
      label: 'بنچ‌مارک راندمان تجهیزات',
      description: 'شاخص‌های مقایسه و معیار راندمان تجهیزات کلیدی کارخانه',
      filePath: DATA_MANIFEST.energyReview.equipmentBenchmarks,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['equipment-benchmarks', 'benchmarks'],
    },
    {
      key: 'mod-efficiency-kpis-config',
      group: 'review',
      label: 'پیکربندی کارت‌های KPI راندمان',
      description: 'تنظیمات کارت‌های شاخص راندمان در بخش فرصت‌های بهینه‌سازی',
      filePath: DATA_MANIFEST.energyReview.efficiencyKpisConfig,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['efficiency-kpis-config', 'kpiCards'],
    },
    {
      key: 'mod-energy-flow-data',
      group: 'review',
      label: 'ترازنامه و جریان انرژی کارخانه',
      description: 'اطلاعات جریان انرژی کل کارخانه و تفکیک دپارتمان‌ها (نمودار جریان)',
      filePath: DATA_MANIFEST.energyReview.energyFlowData,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['energy-flow-data', 'plantTotalFlow', 'departmentFlows'],
    },
    {
      key: 'mod-cement-departments-catalog',
      group: 'review',
      label: 'کاتالوگ استاندارد دپارتمان‌های صنعت سیمان',
      description: 'مرجع افزودن دپارتمان جدید و تجهیزات پیش‌فرض در فرم مدیریت دپارتمان',
      filePath: DATA_MANIFEST.energyReview.cementDepartmentsCatalog,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['cement-departments-catalog', 'catalogDepartments'],
    },
    {
      key: 'mod-committee-charter',
      group: 'governance',
      label: 'نظام‌نامه و آیین‌نامه کمیته عالی انرژی',
      description: 'مقررات، اهداف، اختیارات و ساختار برگزاری جلسات کمیته انرژی',
      filePath: DATA_MANIFEST.committee.charter,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['committee-charter', 'charter'],
    },
    {
      key: 'mod-committee-members',
      group: 'governance',
      label: 'اعضای کمیته انرژی و ماتریس مسئولیت',
      description: 'فهرست اعضا، سمت سازمانی و نقش در کمیته عالی انرژی',
      filePath: DATA_MANIFEST.committee.members,
      importMode: 'json-object',
      supportsExcel: false,
      keywords: ['committee-members', 'members'],
    },
    {
      key: 'mod-calendar-holidays',
      group: 'config',
      label: 'تقویم تعطیلات رسمی',
      description: 'داده تعطیلات برای تقویم یکپارچه شمسی',
      filePath: DATA_MANIFEST.calendar.holidays,
      importMode: 'json-array',
      supportsExcel: true,
      keywords: ['holidaysData', 'holidays'],
    },
  ];

  for (const mod of moduleDefs) {
    catalog.push({
      key: mod.key,
      group: mod.group,
      groupLabel: GROUP_LABELS_FA[mod.group],
      label: mod.label,
      description: mod.description,
      filePath: mod.filePath,
      storageKey: `enms_hub_override_${mod.key.replace(/-/g, '_')}`,
      importMode: mod.importMode,
      supportsExcel: mod.supportsExcel,
      matchKeywords: mod.keywords,
    });
  }

  return catalog;
}

export async function loadSchemaRegistry(): Promise<{
  registry: SchemaRegistryPayload | null;
  error: string | null;
}> {
  try {
    const registry = await fetchPublicJson<SchemaRegistryPayload>(DATA_MANIFEST.schemaRegistry, {
      validate: (d) => Boolean(d && typeof d === 'object' && 'datasets' in (d as object)),
    });
    return { registry, error: null };
  } catch (err) {
    return {
      registry: null,
      error: formatDataLoadError(DATA_MANIFEST.schemaRegistry, err),
    };
  }
}

export function estimateByteSize(value: unknown): number {
  try {
    const str = typeof value === 'string' ? value : JSON.stringify(value);
    return new Blob([str]).size;
  } catch {
    return 0;
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    Boolean(e.message && /quota|storage|full/i.test(e.message))
  );
}

/**
 * نوشتن امن در localStorage همراه با تشخیص صریح خطای پر شدن فضا
 */
export function safeLocalStorageSet(key: string, value: string): StorageWriteResult {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      ok: false,
      error: 'دسترسی به ذخیره‌سازی محلی مرورگر (localStorage) در این محیط ممکن نیست.',
    };
  }
  try {
    localStorage.setItem(key, value);
    return { ok: true };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      const sizeKb = Math.round(estimateByteSize(value) / 1024);
      return {
        ok: false,
        isQuotaError: true,
        error: `فضای ذخیره‌سازی محلی مرورگر پر شده است (حجم درخواستی: ${toPersianDigits(
          sizeKb
        )} کیلوبایت). لطفاً برخی نسخه‌های قدیمی آرشیو را پس از دریافت خروجی JSON/اکسل حذف کرده و دوباره تلاش کنید.`,
      };
    }
    const detail = err instanceof Error ? err.message : 'خطای ناشناخته';
    return {
      ok: false,
      error: `خطا در ذخیره اطلاعات در حافظه محلی مرورگر: ${detail}`,
    };
  }
}

export function getStorageUsageInfo(): StorageUsageInfo {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      totalUsedBytes: 0,
      archiveBytes: 0,
      quotaBytes: ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES,
      usagePct: 0,
      itemCount: 0,
      isNearLimit: false,
      isCritical: false,
    };
  }
  let totalUsedBytes = 0;
  let archiveBytes = 0;
  const itemCount = localStorage.length;
  for (let i = 0; i < itemCount; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    const v = localStorage.getItem(k) || '';
    const bytes = (k.length + v.length) * 2; // UTF-16 approximation
    totalUsedBytes += bytes;
    if (k === ARCHIVE_STORAGE_KEY) {
      archiveBytes = bytes;
    }
  }
  const usagePct = Math.min(
    100,
    Math.round((totalUsedBytes / ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES) * 1000) / 10
  );
  return {
    totalUsedBytes,
    archiveBytes,
    quotaBytes: ESTIMATED_LOCAL_STORAGE_QUOTA_BYTES,
    usagePct,
    itemCount,
    isNearLimit: usagePct >= 75,
    isCritical: usagePct >= 90,
  };
}

export function listArchiveVersions(): {
  records: ArchiveVersionRecord[];
  error: string | null;
} {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { records: [], error: null };
  }
  try {
    const raw = localStorage.getItem(ARCHIVE_STORAGE_KEY);
    if (!raw) return { records: [], error: null };
    const parsed = safeJsonParse<unknown>(raw);
    if (!Array.isArray(parsed)) {
      return {
        records: [],
        error: 'ساختار آرشیو محلی نامعتبر بود و نیاز به بررسی یا پاک‌سازی دارد.',
      };
    }
    return {
      records: (parsed as ArchiveVersionRecord[]).sort((a, b) =>
        b.createdAtIso.localeCompare(a.createdAtIso)
      ),
      error: null,
    };
  } catch (err) {
    return {
      records: [],
      error: `خطا در خواندن آرشیو نسخه‌ها: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
    };
  }
}

function buildJalaliTimestamp(): string {
  const today = formatJalaliToString(getTodayJalali(), true);
  const { time } = getCurrentPersianDateTime();
  return `${today} - ${time}`;
}

export function saveArchiveVersion(params: {
  target: DataHubTargetDescriptor;
  source: ArchiveSourceType;
  periodKey: string;
  periodLabel: string;
  recordCount: number;
  registeredByRole: UserRole;
  registeredByName: string;
  notes?: string;
  mappingProfileName?: string;
  sourceSheetName?: string;
  payload: unknown;
}): { result: StorageWriteResult; record?: ArchiveVersionRecord } {
  const { records } = listArchiveVersions();
  const sameTarget = records.filter((r) => r.targetKey === params.target.key);
  const nextVersion = sameTarget.reduce((max, r) => Math.max(max, r.version || 0), 0) + 1;
  const serialized = JSON.stringify(params.payload);
  const byteSize = new Blob([serialized]).size;

  const newRecord: ArchiveVersionRecord = {
    id: `arc_${params.target.key}_v${nextVersion}_${Date.now()}`,
    version: nextVersion,
    createdAtIso: new Date().toISOString(),
    jalaliDateTime: buildJalaliTimestamp(),
    targetKey: params.target.key,
    targetLabel: params.target.label,
    filePath: params.target.filePath,
    storageKey: params.target.storageKey,
    source: params.source,
    periodKey: params.periodKey || '—',
    periodLabel: params.periodLabel || 'سراسری / عمومی',
    recordCount: params.recordCount,
    byteSize,
    registeredByRole: params.registeredByRole,
    registeredByName: params.registeredByName,
    notes: params.notes?.trim() || undefined,
    mappingProfileName: params.mappingProfileName?.trim() || undefined,
    sourceSheetName: params.sourceSheetName?.trim() || undefined,
    payload: params.payload,
  };

  const nextRecords = [newRecord, ...records];
  let serializedList: string;
  try {
    serializedList = JSON.stringify(nextRecords);
  } catch (err) {
    return {
      result: {
        ok: false,
        error: `خطا در سریال‌سازی نسخه جدید آرشیو: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
      },
    };
  }

  const writeRes = safeLocalStorageSet(ARCHIVE_STORAGE_KEY, serializedList);
  if (!writeRes.ok) {
    return { result: writeRes };
  }
  return { result: { ok: true }, record: newRecord };
}

export async function getStorageAdapterInfo(): Promise<{
  status: StorageAdapterStatus;
  usage: StorageUsageInfo;
}> {
  const status = await storageAdapter.init();
  const info = await storageAdapter.getUsageInfo();
  const rawArchive = await storageAdapter.getItem(ARCHIVE_STORAGE_KEY);
  const archiveBytes = rawArchive ? rawArchive.length * 2 : 0;
  return {
    status,
    usage: {
      totalUsedBytes: info.usedBytes,
      archiveBytes,
      quotaBytes: info.quotaBytes,
      usagePct: info.usagePct,
      itemCount: info.itemCount,
      isNearLimit: info.usagePct >= 75,
      isCritical: info.usagePct >= 90,
    },
  };
}

export async function listArchiveVersionsAsync(): Promise<{
  records: ArchiveVersionRecord[];
  error: string | null;
}> {
  try {
    const raw = await storageAdapter.getItem(ARCHIVE_STORAGE_KEY);
    if (!raw) return { records: [], error: null };
    const parsed = safeJsonParse<unknown>(raw);
    if (!Array.isArray(parsed)) {
      return {
        records: [],
        error: 'ساختار آرشیو نسخه‌دار نامعتبر بود و نیاز به بررسی یا بازگردانی بکاپ دارد.',
      };
    }
    return {
      records: (parsed as ArchiveVersionRecord[]).sort((a, b) =>
        b.createdAtIso.localeCompare(a.createdAtIso)
      ),
      error: null,
    };
  } catch (err) {
    return {
      records: [],
      error: `خطا در خواندن آرشیو نسخه‌ها: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
    };
  }
}

export async function saveArchiveVersionAsync(params: {
  target: DataHubTargetDescriptor;
  source: ArchiveSourceType;
  periodKey: string;
  periodLabel: string;
  recordCount: number;
  registeredByRole: UserRole;
  registeredByName: string;
  notes?: string;
  mappingProfileName?: string;
  sourceSheetName?: string;
  payload: unknown;
}): Promise<{ result: StorageWriteResult; record?: ArchiveVersionRecord }> {
  const { records } = await listArchiveVersionsAsync();
  const sameTarget = records.filter((r) => r.targetKey === params.target.key);
  const nextVersion = sameTarget.reduce((max, r) => Math.max(max, r.version || 0), 0) + 1;
  const serialized = JSON.stringify(params.payload);
  const byteSize = new Blob([serialized]).size;

  const newRecord: ArchiveVersionRecord = {
    id: `arc_${params.target.key}_v${nextVersion}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    version: nextVersion,
    createdAtIso: new Date().toISOString(),
    jalaliDateTime: buildJalaliTimestamp(),
    targetKey: params.target.key,
    targetLabel: params.target.label,
    filePath: params.target.filePath,
    storageKey: params.target.storageKey,
    source: params.source,
    periodKey: params.periodKey || '—',
    periodLabel: params.periodLabel || 'سراسری / عمومی',
    recordCount: params.recordCount,
    byteSize,
    registeredByRole: params.registeredByRole,
    registeredByName: params.registeredByName,
    notes: params.notes?.trim() || undefined,
    mappingProfileName: params.mappingProfileName?.trim() || undefined,
    sourceSheetName: params.sourceSheetName?.trim() || undefined,
    payload: params.payload,
  };

  const nextRecords = [newRecord, ...records];
  let serializedList: string;
  try {
    serializedList = JSON.stringify(nextRecords);
  } catch (err) {
    return {
      result: {
        ok: false,
        error: `خطا در سریال‌سازی نسخه جدید آرشیو: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
      },
    };
  }

  const writeRes = await storageAdapter.setItem(ARCHIVE_STORAGE_KEY, serializedList);
  if (!writeRes.ok) {
    return { result: writeRes };
  }
  return { result: { ok: true }, record: newRecord };
}

export async function deleteArchiveVersionAsync(id: string): Promise<StorageWriteResult> {
  const { records, error } = await listArchiveVersionsAsync();
  if (error) {
    return { ok: false, error };
  }
  const next = records.filter((r) => r.id !== id);
  return storageAdapter.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(next));
}

export function deleteArchiveVersion(id: string): StorageWriteResult {
  const { records, error } = listArchiveVersions();
  if (error) {
    return { ok: false, error };
  }
  const next = records.filter((r) => r.id !== id);
  return safeLocalStorageSet(ARCHIVE_STORAGE_KEY, JSON.stringify(next));
}

/**
 * شمارش تعداد رکوردهای هر ساختار داده
 */
export function countPayloadRecords(
  payload: unknown,
  importMode?: DataHubImportMode
): number {
  if (payload === null || payload === undefined) return 0;
  if (importMode === 'cement-excel-bundle' && typeof payload === 'object') {
    const bundle = payload as Partial<MonthDataBundle>;
    const prodDays = Array.isArray((bundle.productionData as any)?.days)
      ? (bundle.productionData as any).days.length
      : 0;
    const energyDays = Array.isArray((bundle.energyData as any)?.days)
      ? (bundle.energyData as any).days.length
      : 0;
    const stopDays = Array.isArray((bundle.stopsData as any)?.days)
      ? (bundle.stopsData as any).days.length
      : 0;
    const dispDays = Array.isArray((bundle.dispatchData as any)?.days)
      ? (bundle.dispatchData as any).days.length
      : 0;
    return Math.max(prodDays, energyDays, stopDays, dispDays);
  }
  if (Array.isArray(payload)) return payload.length;
  if (typeof payload === 'object') {
    const obj = payload as Record<string, any>;
    if (importMode === 'period-log-map') {
      let total = 0;
      for (const entry of Object.values(obj)) {
        if (entry && typeof entry === 'object') {
          if (Array.isArray(entry.days)) total += entry.days.length;
          else if (Array.isArray(entry.dailyRecords)) total += entry.dailyRecords.length;
        }
      }
      return total || Object.keys(obj).length;
    }
    // اگر آبجکت شامل آرایه‌های اصلی باشد، مجموع رکوردهای آرایه‌ها را برگردان
    const arrayCounts = Object.values(obj)
      .filter((v) => Array.isArray(v))
      .map((arr) => (arr as unknown[]).length);
    if (arrayCounts.length > 0) {
      return arrayCounts.reduce((a, b) => a + b, 0);
    }
    return Object.keys(obj).length;
  }
  return 0;
}

/**
 * استخراج دوره شمسی از نام فایل یا داده‌ها
 */
function detectPeriodFromPayload(
  payload: unknown,
  importMode: DataHubImportMode
): { periodKey: string; periodLabel: string } {
  if (importMode === 'cement-excel-bundle' && payload && typeof payload === 'object') {
    const bundle = payload as Partial<MonthDataBundle>;
    const key = bundle.monthKey || '';
    const parsed = parsePeriodKey(key);
    if (parsed) {
      return {
        periodKey: parsed.key,
        periodLabel: formatPeriodKeyLabel(parsed.key, { persianDigits: true }),
      };
    }
  }

  if (importMode === 'period-log-map' && payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const keys = Object.keys(payload as Record<string, unknown>)
      .map((k) => parsePeriodKey(k)?.key)
      .filter((k): k is string => Boolean(k))
      .sort();
    if (keys.length === 1) {
      return {
        periodKey: keys[0],
        periodLabel: formatPeriodKeyLabel(keys[0], { persianDigits: true }),
      };
    }
    if (keys.length > 1) {
      return {
        periodKey: `${keys[0]}..${keys[keys.length - 1]}`,
        periodLabel: `${formatPeriodKeyLabel(keys[0], { persianDigits: true })} تا ${formatPeriodKeyLabel(
          keys[keys.length - 1],
          { persianDigits: true }
        )} (${toPersianDigits(keys.length)} ماه)`,
      };
    }
  }

  if (Array.isArray(payload) && payload.length > 0) {
    const dates = payload
      .map((row: any) => row?.dateKey || row?.Date || row?.jalaliDate || row?.date)
      .map((d) => (typeof d === 'string' ? parseJalaliString(d) : null))
      .filter((j): j is NonNullable<typeof j> => Boolean(j))
      .map((j) => formatJalaliToString(j))
      .sort();
    if (dates.length > 0) {
      const first = dates[0];
      const last = dates[dates.length - 1];
      if (first === last) {
        return { periodKey: first, periodLabel: toPersianDigits(first) };
      }
      const p1 = `${first.slice(0, 4)}_${first.slice(5, 7)}`;
      const p2 = `${last.slice(0, 4)}_${last.slice(5, 7)}`;
      return {
        periodKey: p1 === p2 ? p1 : `${p1}..${p2}`,
        periodLabel: `${toPersianDigits(first)} تا ${toPersianDigits(last)}`,
      };
    }
  }

  return { periodKey: 'global', periodLabel: 'سراسری / عمومی' };
}

/**
 * مسیریابی خودکار فایل آپلودشده بر اساس نام فایل، کلیدهای آبجکت و Schema Registry
 */
export function autoDetectTargetKey(
  catalog: DataHubTargetDescriptor[],
  fileName: string,
  payload: unknown
): string | null {
  const lowerName = (fileName || '').toLowerCase();
  const isExcel = lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls');

  if (isExcel && payload && typeof payload === 'object' && 'dispatchData' in (payload as object)) {
    return 'cement-excel-bundle';
  }

  // تطابق مستقیم با نام فایل در filePath
  for (const item of catalog) {
    const baseName = item.filePath.split('/').pop()?.toLowerCase() || '';
    if (baseName && baseName.endsWith('.json') && lowerName.includes(baseName.replace('.json', ''))) {
      return item.key;
    }
  }

  // تطابق بر اساس کلیدهای داده (period-log-map یا schema fields)
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const keys = Object.keys(payload as Record<string, unknown>);
    const periodKeys = keys.filter((k) => Boolean(parsePeriodKey(k)));
    if (periodKeys.length > 0 && periodKeys.length >= Math.floor(keys.length * 0.5)) {
      const sample = (payload as Record<string, any>)[periodKeys[0]];
      const sampleDay = Array.isArray(sample?.days) ? sample.days[0] : null;
      if (sampleDay?.productionTon) return 'ops-production-report';
      if (sampleDay?.electricityKwh || sample?.totalElectricityKwh !== undefined)
        return 'ops-energy-consumption';
      if (sampleDay?.stops || sampleDay?.crusher?.stopHours !== undefined || sampleDay?.kiln?.stopHours !== undefined)
        return 'ops-department-stops';
      if (sampleDay?.bulk || sampleDay?.bagged || sample?.totals?.totalDispatchTon !== undefined)
        return 'ops-cement-dispatch';
    }

    let bestKey: string | null = null;
    let bestScore = 0;
    for (const item of catalog) {
      let score = 0;
      for (const kw of item.matchKeywords) {
        if (keys.includes(kw)) score += 3;
        else if (lowerName.includes(kw.toLowerCase())) score += 2;
      }
      if (score > bestScore) {
        bestScore = score;
        bestKey = item.key;
      }
    }
    if (bestScore >= 2) return bestKey;
  }

  if (Array.isArray(payload) && payload.length > 0 && typeof payload[0] === 'object' && payload[0]) {
    const rowKeys = Object.keys(payload[0] as Record<string, unknown>);
    let bestKey: string | null = null;
    let bestScore = 0;
    for (const item of catalog) {
      let score = 0;
      for (const kw of item.matchKeywords) {
        if (rowKeys.includes(kw)) score += 2;
        else if (lowerName.includes(kw.toLowerCase())) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestKey = item.key;
      }
    }
    if (bestScore >= 2) return bestKey;
  }

  return null;
}

/**
 * اعتبارسنجی دقیق داده قبل از اعمال بر اساس importMode و schema-registry.json
 */
export function validatePayloadForTarget(
  target: DataHubTargetDescriptor,
  payload: unknown,
  schemaRegistry?: SchemaRegistryPayload | null
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sampleRows: Record<string, unknown>[] = [];
  const byteSize = estimateByteSize(payload);

  if (payload === null || payload === undefined) {
    return {
      valid: false,
      errors: ['داده ورودی خالی است و قابل اعمال نیست.'],
      warnings: [],
      recordCount: 0,
      detectedPeriodKey: '—',
      detectedPeriodLabel: 'نامشخص',
      sampleRows: [],
      byteSize: 0,
    };
  }

  const schemaEntry = target.schemaKey ? schemaRegistry?.datasets?.[target.schemaKey] : undefined;
  const schemaFields = schemaEntry?.schema;
  const primaryKey = schemaEntry?.primaryKey;

  if (target.importMode === 'cement-excel-bundle') {
    const bundle = payload as Partial<MonthDataBundle>;
    if (!bundle || typeof bundle !== 'object' || !bundle.monthKey) {
      errors.push('ساختار بسته ماهانه اکسل نامعتبر است (کلید monthKey یافت نشد).');
    } else {
      const pDays = Array.isArray((bundle.productionData as any)?.days)
        ? (bundle.productionData as any).days
        : [];
      const eDays = Array.isArray((bundle.energyData as any)?.days)
        ? (bundle.energyData as any).days
        : [];
      const sDays = Array.isArray((bundle.stopsData as any)?.days)
        ? (bundle.stopsData as any).days
        : [];
      const dDays = Array.isArray((bundle.dispatchData as any)?.days)
        ? (bundle.dispatchData as any).days
        : [];

      if (pDays.length === 0 && eDays.length === 0 && sDays.length === 0 && dDays.length === 0) {
        errors.push('هیچ رکورد روزانه‌ای در شیت‌های اکسل شناسایی نشد.');
      }
      if (pDays.length === 0) warnings.push('شیت تولید روزانه بدون رکورد است.');
      if (eDays.length === 0) warnings.push('شیت مصرف انرژی بدون رکورد است.');
      if (sDays.length === 0) warnings.push('شیت توقفات دپارتمان‌ها بدون رکورد است.');
      if (dDays.length === 0) warnings.push('شیت دیسپاچینگ و بارگیرخانه بدون رکورد است.');

      pDays.slice(0, 6).forEach((d: any) => {
        sampleRows.push({
          تاریخ: d.jalaliDate || d.dateKey || `روز ${d.dayNumber ?? '—'}`,
          کلینکر: d.productionTon?.clinker ?? '—',
          سیمان: d.productionTon?.cement ?? '—',
          'SEC حرارتی': d.specificEnergy?.secThermalKcalKg ?? '—',
          'SEC برقی': d.specificEnergy?.secElectricKwhTon ?? '—',
        });
      });
    }
  } else if (target.importMode === 'period-log-map') {
    if (typeof payload !== 'object' || Array.isArray(payload)) {
      errors.push('ساختار این فایل باید آبجکت با کلیدهای دوره ماهانه (مثل 1405_06) باشد.');
    } else {
      const obj = payload as Record<string, any>;
      const entries = Object.entries(obj);
      if (entries.length === 0) {
        errors.push('هیچ دوره ماهانه‌ای در فایل یافت نشد.');
      }
      let validPeriods = 0;
      for (const [k, v] of entries) {
        if (!isSafeObjectKey(k)) {
          errors.push(`کلید ناامن «${k}» شناسایی شد.`);
          continue;
        }
        const parsedKey = parsePeriodKey(k);
        if (!parsedKey) {
          warnings.push(`کلید «${k}» با قالب استاندارد YYYY_MM مطابقت ندارد.`);
        } else {
          validPeriods++;
        }
        const days = Array.isArray(v?.days)
          ? v.days
          : Array.isArray(v?.dailyRecords)
          ? v.dailyRecords
          : [];
        if (sampleRows.length < 6) {
          sampleRows.push({
            'کلید دوره': k,
            'نام ماه': v?.monthName || parsedKey?.monthName || '—',
            'تعداد روز': days.length,
            خلاصه: v?.totals ? Object.keys(v.totals).length + ' شاخص جمع' : '—',
          });
        }
      }
      if (validPeriods === 0 && entries.length > 0) {
        errors.push('هیچ کلید دوره معتبری با فرمت YYYY_MM در فایل پیدا نشد.');
      }
    }
  } else if (target.importMode === 'json-array') {
    if (!Array.isArray(payload)) {
      errors.push('ساختار داده برای این مسیر باید آرایه (List/Array) باشد.');
    } else if (payload.length === 0) {
      warnings.push('آرایه انتخاب‌شده خالی است (۰ رکورد).');
    } else {
      const seenKeys = new Set<string>();
      let duplicateCount = 0;
      let invalidDateCount = 0;
      let typeMismatchCount = 0;
      let missingPkCount = 0;

      payload.forEach((row, idx) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) {
          errors.push(`ردیف ${toPersianDigits(idx + 1)} ساختار آبجکت معتبر ندارد.`);
          return;
        }
        const r = row as Record<string, unknown>;
        if (primaryKey) {
          const pkVal = r[primaryKey] ?? (primaryKey === 'dateKey' ? r.Date : undefined);
          if (pkVal === undefined || pkVal === null || String(pkVal).trim() === '') {
            missingPkCount++;
          } else {
            const pkStr = String(pkVal).trim();
            if (seenKeys.has(pkStr)) duplicateCount++;
            else seenKeys.add(pkStr);
          }
        }

        const dateCandidate = r.dateKey ?? r.Date ?? r.jalaliDate;
        if (typeof dateCandidate === 'string' && dateCandidate.trim() && !parseJalaliString(dateCandidate)) {
          invalidDateCount++;
        }

        if (schemaFields) {
          for (const [fieldName, def] of Object.entries(schemaFields)) {
            const val = r[fieldName];
            if (val === undefined || val === null || val === '') continue;
            if (def.type === 'number' && (typeof val !== 'number' || !Number.isFinite(val))) {
              const asNum = Number(val);
              if (!Number.isFinite(asNum)) typeMismatchCount++;
            }
            if (def.enum && def.enum.length > 0 && typeof val === 'string' && !def.enum.includes(val)) {
              warnings.push(
                `ردیف ${toPersianDigits(idx + 1)}: مقدار «${val}» برای فیلد ${fieldName} خارج از لیست مجاز است.`
              );
            }
          }
        }
      });

      if (missingPkCount > 0) {
        warnings.push(
          `${toPersianDigits(missingPkCount)} رکورد فاقد کلید اصلی «${primaryKey}» است.`
        );
      }
      if (duplicateCount > 0) {
        warnings.push(
          `${toPersianDigits(duplicateCount)} رکورد دارای کلید تکراری است (در حالت ادغام، آخرین مقدار جایگزین می‌شود).`
        );
      }
      if (invalidDateCount > 0) {
        warnings.push(
          `${toPersianDigits(invalidDateCount)} رکورد دارای تاریخ شمسی نامعتبر است (قالب مورد انتظار: YYYY/MM/DD).`
        );
      }
      if (typeMismatchCount > 0) {
        warnings.push(
          `${toPersianDigits(typeMismatchCount)} مقدار عددی با نوع تعریف‌شده در اسکیما مطابقت ندارد.`
        );
      }

      if (schemaFields) {
        const expectedCols = Object.keys(schemaFields);
        const firstRowKeys = Object.keys(payload[0] as Record<string, unknown>);
        const matchedCols = expectedCols.filter((c) => firstRowKeys.includes(c));
        if (matchedCols.length === 0) {
          errors.push(
            `هیچ‌کدام از فیلدهای اسکیمای ${target.label} (${expectedCols.slice(0, 4).join(', ')}...) در فایل یافت نشد.`
          );
        } else if (matchedCols.length < Math.ceil(expectedCols.length * 0.4)) {
          warnings.push(
            `تنها ${toPersianDigits(matchedCols.length)} از ${toPersianDigits(
              expectedCols.length
            )} فیلد تعریف‌شده در اسکیما در ردیف اول وجود دارد.`
          );
        }
      }

      payload.slice(0, 6).forEach((row) => {
        if (row && typeof row === 'object' && !Array.isArray(row)) {
          const preview: Record<string, unknown> = {};
          Object.entries(row as Record<string, unknown>)
            .slice(0, 6)
            .forEach(([k, v]) => {
              preview[k] = typeof v === 'object' && v !== null ? JSON.stringify(v) : v;
            });
          sampleRows.push(preview);
        }
      });
    }
  } else if (target.importMode === 'json-object') {
    if (typeof payload !== 'object' || Array.isArray(payload)) {
      errors.push('ساختار داده برای این مسیر باید آبجکت (JSON Object) باشد.');
    } else {
      const obj = payload as Record<string, unknown>;
      const keys = Object.keys(obj);
      if (keys.length === 0) {
        errors.push('آبجکت ورودی خالی است.');
      }
      if (schemaFields) {
        const expectedKeys = Object.keys(schemaFields);
        const matched = expectedKeys.filter((k) => k in obj);
        if (matched.length === 0) {
          errors.push(
            `کلیدهای اصلی اسکیما (${expectedKeys.join(', ')}) در فایل یافت نشد.`
          );
        } else {
          for (const [k, def] of Object.entries(schemaFields)) {
            const v = obj[k];
            if (v === undefined) {
              warnings.push(`کلید «${k}» مطابق اسکیما در فایل وجود ندارد.`);
              continue;
            }
            if (def.type === 'array' && !Array.isArray(v)) {
              errors.push(`کلید «${k}» باید آرایه باشد.`);
            }
            if (def.type === 'object' && (typeof v !== 'object' || v === null || Array.isArray(v))) {
              errors.push(`کلید «${k}» باید آبجکت باشد.`);
            }
          }
        }
      }

      keys.slice(0, 6).forEach((k) => {
        const v = obj[k];
        sampleRows.push({
          کلید: k,
          نوع: Array.isArray(v) ? `آرایه (${toPersianDigits(v.length)})` : typeof v,
          نمونه:
            typeof v === 'object' && v !== null
              ? `${JSON.stringify(v).slice(0, 60)}${JSON.stringify(v).length > 60 ? '...' : ''}`
              : String(v ?? '—'),
        });
      });
    }
  }

  const recordCount = countPayloadRecords(payload, target.importMode);
  const { periodKey, periodLabel } = detectPeriodFromPayload(payload, target.importMode);

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    recordCount,
    detectedPeriodKey: periodKey,
    detectedPeriodLabel: periodLabel,
    sampleRows,
    byteSize,
  };
}

/**
 * خواندن و پارس کردن فایل اکسل یا JSON آپلودشده
 */
export async function parseUploadedHubFile(
  file: File,
  target: DataHubTargetDescriptor,
  overrideYear?: number,
  overrideMonth?: number
): Promise<{ ok: true; payload: unknown; source: 'excel' | 'json' } | { ok: false; error: string }> {
  const lower = file.name.toLowerCase();
  const isExcel = lower.endsWith('.xlsx') || lower.endsWith('.xls');
  const isJson = lower.endsWith('.json');

  if (!isExcel && !isJson) {
    return {
      ok: false,
      error: 'فرمت فایل پشتیبانی نمی‌شود. لطفاً فایل با پسوند .xlsx، .xls یا .json انتخاب کنید.',
    };
  }

  const check = validateUploadFile(file, {
    maxBytes: isExcel ? MAX_EXCEL_IMPORT_BYTES : MAX_JSON_IMPORT_BYTES,
    allowedExtensions: isExcel ? ['.xlsx', '.xls'] : ['.json'],
    label: isExcel ? 'فایل اکسل' : 'فایل JSON',
  });
  if (!check.valid) {
    return { ok: false, error: check.error || 'فایل انتخاب‌شده معتبر نیست.' };
  }

  if (isJson) {
    try {
      const text = await file.text();
      if (!text.trim()) {
        return { ok: false, error: 'فایل JSON خالی است.' };
      }
      const parsed = safeJsonParse<unknown>(text);
      return { ok: true, payload: parsed, source: 'json' };
    } catch (err) {
      return {
        ok: false,
        error: `خطا در خواندن ساختار JSON: ${err instanceof Error ? err.message : 'فرمت نامعتبر'}`,
      };
    }
  }

  // Excel handling
  if (target.importMode === 'cement-excel-bundle') {
    try {
      const today = getTodayJalali();
      const lowerName = file.name;
      let year = overrideYear || today.year;
      let month = overrideMonth || today.month;
      let monthName = '';
      if (!overrideYear || !overrideMonth) {
        const { detectJalaliMonthFromFileName } = await import('./calendar');
        const detected = detectJalaliMonthFromFileName(lowerName, today.year);
        year = overrideYear || detected.year;
        month = overrideMonth || detected.monthIndex;
        monthName = detected.monthName;
      } else {
        const { getJalaliMonthName } = await import('./calendar');
        monthName = getJalaliMonthName(month);
      }
      const bundle = await parseCementExcel(file, year, month, monthName);
      return { ok: true, payload: bundle, source: 'excel' };
    } catch (err) {
      return {
        ok: false,
        error: `خطا در پردازش شیت‌های اکسل کارخانه: ${
          err instanceof Error ? err.message : 'فرمت نامعتبر'
        }`,
      };
    }
  }

  // Generic single-sheet Excel -> array of objects
  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return { ok: false, error: 'فایل اکسل هیچ شیتی ندارد.' };
    }
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    if (rows.length === 0) {
      return { ok: false, error: 'شیت اول فایل اکسل هیچ ردیف داده‌ای ندارد.' };
    }
    const sanitized = rows.map((row) => {
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        const trimmedKey = String(k).trim();
        if (isSafeObjectKey(trimmedKey)) {
          clean[trimmedKey] = v;
        }
      }
      return clean;
    });
    return { ok: true, payload: sanitized, source: 'excel' };
  } catch (err) {
    return {
      ok: false,
      error: `خطا در خواندن فایل اکسل: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
    };
  }
}

async function readAdapterObject<T>(storageKey: string): Promise<T | null> {
  try {
    const raw = await storageAdapter.getItem(storageKey);
    if (!raw) return null;
    return safeJsonParse<T>(raw);
  } catch {
    return null;
  }
}

function shouldMirrorToLocalStorage(storageKey: string): boolean {
  return (
    storageKey.startsWith('cement_') ||
    storageKey === 'enms_header_kpis' ||
    storageKey === MAPPING_PROFILES_KEY_REF
  );
}

/**
 * دریافت داده فعال برای یک هدف (ابتدا override از Storage Adapter/IndexedDB، در غیر این صورت fetch از public)
 */
export async function loadActiveTargetData(
  target: DataHubTargetDescriptor
): Promise<{ data: unknown; source: 'local' | 'public' | 'empty'; error?: string }> {
  if (target.importMode === 'cement-excel-bundle' && target.bundleKeys) {
    const [dispatch, production, stops, energy] = await Promise.all([
      readAdapterObject<Record<string, any>>(target.bundleKeys.dispatch.storageKey),
      readAdapterObject<Record<string, any>>(target.bundleKeys.production.storageKey),
      readAdapterObject<Record<string, any>>(target.bundleKeys.stops.storageKey),
      readAdapterObject<Record<string, any>>(target.bundleKeys.energy.storageKey),
    ]);
    return {
      data: { dispatchData: dispatch, productionData: production, stopsData: stops, energyData: energy },
      source: dispatch || production || stops || energy ? 'local' : 'empty',
    };
  }

  const localData = await readAdapterObject<unknown>(target.storageKey);
  if (localData !== null) {
    return { data: localData, source: 'local' };
  }

  try {
    const publicData = await fetchPublicJson<unknown>(target.filePath);
    return { data: publicData, source: 'public' };
  } catch (err) {
    return {
      data: null,
      source: 'empty',
      error: formatDataLoadError(target.filePath, err),
    };
  }
}

/**
 * ادغام ایمن داده جدید با داده موجود (بر اساس کلید اصلی یا کلید دوره)
 */
export function mergeTargetPayloads(
  target: DataHubTargetDescriptor,
  existing: unknown,
  incoming: unknown,
  primaryKey?: string
): unknown {
  if (target.importMode === 'period-log-map') {
    const base =
      existing && typeof existing === 'object' && !Array.isArray(existing)
        ? (existing as Record<string, any>)
        : {};
    const next =
      incoming && typeof incoming === 'object' && !Array.isArray(incoming)
        ? (incoming as Record<string, any>)
        : {};
    return { ...base, ...next };
  }

  if (target.importMode === 'json-array') {
    const base = Array.isArray(existing) ? [...existing] : [];
    const next = Array.isArray(incoming) ? incoming : [];
    if (!primaryKey) {
      return [...base, ...next];
    }
    const map = new Map<string, any>();
    const unkeyed: any[] = [];
    for (const row of base) {
      const k = row && typeof row === 'object' ? (row[primaryKey] ?? row.Date) : undefined;
      if (k !== undefined && k !== null && String(k).trim() !== '') {
        map.set(String(k).trim(), row);
      } else {
        unkeyed.push(row);
      }
    }
    for (const row of next) {
      const k = row && typeof row === 'object' ? (row[primaryKey] ?? row.Date) : undefined;
      if (k !== undefined && k !== null && String(k).trim() !== '') {
        map.set(String(k).trim(), row);
      } else {
        unkeyed.push(row);
      }
    }
    const merged = [...map.values(), ...unkeyed];
    if (primaryKey === 'dateKey') {
      merged.sort((a, b) =>
        String(a?.dateKey || a?.Date || '').localeCompare(String(b?.dateKey || b?.Date || ''))
      );
    }
    return merged;
  }

  if (target.importMode === 'json-object') {
    const base =
      existing && typeof existing === 'object' && !Array.isArray(existing)
        ? (existing as Record<string, unknown>)
        : {};
    const next =
      incoming && typeof incoming === 'object' && !Array.isArray(incoming)
        ? (incoming as Record<string, unknown>)
        : {};
    return { ...base, ...next };
  }

  return incoming;
}

/**
 * ثبت خودکار اسنپ‌شات پشتیبان از وضعیت فعلی پیش از تغییر، جایگزینی یا بازیابی
 */
async function createPreChangeBackupSnapshot(params: {
  target: DataHubTargetDescriptor;
  registeredByRole: UserRole;
  registeredByName: string;
  reason: string;
  schemaRegistry?: SchemaRegistryPayload | null;
}): Promise<void> {
  const { target, registeredByRole, registeredByName, reason, schemaRegistry } = params;
  try {
    const active = await loadActiveTargetData(target);
    if (!active.data || active.source === 'empty') return;
    const prevValidation = validatePayloadForTarget(target, active.data, schemaRegistry);
    if (prevValidation.recordCount === 0 && target.importMode !== 'json-object') return;
    await saveArchiveVersionAsync({
      target,
      source: 'backup',
      periodKey: prevValidation.detectedPeriodKey,
      periodLabel: prevValidation.detectedPeriodLabel,
      recordCount: prevValidation.recordCount,
      registeredByRole,
      registeredByName,
      notes: reason,
      payload: active.data,
    });
  } catch {
    // عدم مسدودیت عملیات اصلی در صورت خطای اسنپ‌شات ثانویه
  }
}

/**
 * اعمال داده به مسیر ذخیره‌سازی واقعی (IndexedDB / Desktop FS / fallback localStorage)
 * همراه با ثبت اسنپ‌شات پشتیبان قبل از تغییر و نسخه جدید در آرشیو
 */
export async function applyPayloadWithArchive(params: {
  target: DataHubTargetDescriptor;
  payload: unknown;
  source: ArchiveSourceType;
  mergeStrategy: MergeStrategy;
  registeredByRole: UserRole;
  registeredByName: string;
  notes?: string;
  mappingProfileName?: string;
  sourceSheetName?: string;
  schemaRegistry?: SchemaRegistryPayload | null;
  skipBackupSnapshot?: boolean;
}): Promise<{
  ok: boolean;
  isQuotaError?: boolean;
  error?: string;
  archiveRecord?: ArchiveVersionRecord;
  syncedPeriodKey?: string;
  storageBackend?: StorageBackendKind;
}> {
  const {
    target,
    payload,
    source,
    mergeStrategy,
    registeredByRole,
    registeredByName,
    notes,
    mappingProfileName,
    sourceSheetName,
    schemaRegistry,
    skipBackupSnapshot = false,
  } = params;

  const schemaEntry = target.schemaKey ? schemaRegistry?.datasets?.[target.schemaKey] : undefined;
  let finalPayloadToSave: unknown = payload;

  if (!skipBackupSnapshot && source !== 'backup') {
    await createPreChangeBackupSnapshot({
      target,
      registeredByRole,
      registeredByName,
      reason:
        source === 'restore'
          ? `پشتیبان خودکار قبل از بازیابی نسخه`
          : mergeStrategy === 'replace'
          ? `پشتیبان خودکار قبل از جایگزینی کامل`
          : `پشتیبان خودکار قبل از ادغام داده جدید`,
      schemaRegistry,
    });
  }

  if (target.importMode === 'cement-excel-bundle' && target.bundleKeys) {
    const bundle = payload as MonthDataBundle;
    const keys = target.bundleKeys;
    const readMap = async (k: string) =>
      (await readAdapterObject<Record<string, any>>(k)) || {};
    const [curDisp, curProd, curStops, curEnergy] = await Promise.all([
      readMap(keys.dispatch.storageKey),
      readMap(keys.production.storageKey),
      readMap(keys.stops.storageKey),
      readMap(keys.energy.storageKey),
    ]);

    const nextDispatch =
      mergeStrategy === 'replace'
        ? { [bundle.monthKey]: bundle.dispatchData }
        : { ...curDisp, [bundle.monthKey]: bundle.dispatchData };
    const nextProd =
      mergeStrategy === 'replace'
        ? { [bundle.monthKey]: bundle.productionData }
        : { ...curProd, [bundle.monthKey]: bundle.productionData };
    const nextStops =
      mergeStrategy === 'replace'
        ? { [bundle.monthKey]: bundle.stopsData }
        : { ...curStops, [bundle.monthKey]: bundle.stopsData };
    const nextEnergy =
      mergeStrategy === 'replace'
        ? { [bundle.monthKey]: bundle.energyData }
        : { ...curEnergy, [bundle.monthKey]: bundle.energyData };

    const writes: Array<[string, unknown]> = [
      [keys.dispatch.storageKey, nextDispatch],
      [keys.production.storageKey, nextProd],
      [keys.stops.storageKey, nextStops],
      [keys.energy.storageKey, nextEnergy],
    ];
    let lastBackend: StorageBackendKind = 'indexeddb';
    for (const [k, v] of writes) {
      const res = await storageAdapter.setItem(k, JSON.stringify(v), {
        mirrorToLocalStorage: true,
      });
      if (!res.ok) return res;
      lastBackend = res.backend;
    }

    const validation = validatePayloadForTarget(target, bundle, schemaRegistry);
    const saved = await saveArchiveVersionAsync({
      target,
      source,
      periodKey: validation.detectedPeriodKey,
      periodLabel: validation.detectedPeriodLabel,
      recordCount: validation.recordCount,
      registeredByRole,
      registeredByName,
      notes,
      mappingProfileName,
      sourceSheetName,
      payload: bundle,
    });
    if (!saved.result.ok) {
      return {
        ok: false,
        isQuotaError: saved.result.isQuotaError,
        error: `داده‌ها در لاگ‌های ماهانه اعمال شد، اما ثبت نسخه آرشیو ناموفق بود: ${saved.result.error}`,
      };
    }
    return {
      ok: true,
      archiveRecord: saved.record,
      syncedPeriodKey: bundle.monthKey,
      storageBackend: lastBackend,
    };
  }

  if (mergeStrategy === 'merge') {
    const active = await loadActiveTargetData(target);
    finalPayloadToSave = mergeTargetPayloads(target, active.data, payload, schemaEntry?.primaryKey);
  }

  const writeRes = await storageAdapter.setItem(
    target.storageKey,
    JSON.stringify(finalPayloadToSave),
    { mirrorToLocalStorage: shouldMirrorToLocalStorage(target.storageKey) }
  );
  if (!writeRes.ok) {
    return writeRes;
  }

  const validation = validatePayloadForTarget(target, finalPayloadToSave, schemaRegistry);
  const saved = await saveArchiveVersionAsync({
    target,
    source,
    periodKey: validation.detectedPeriodKey,
    periodLabel: validation.detectedPeriodLabel,
    recordCount: validation.recordCount,
    registeredByRole,
    registeredByName,
    notes,
    mappingProfileName,
    sourceSheetName,
    payload: finalPayloadToSave,
  });

  if (!saved.result.ok) {
    return {
      ok: false,
      isQuotaError: saved.result.isQuotaError,
      error: `داده اعمال شد، اما ثبت نسخه در آرشیو ناموفق بود: ${saved.result.error}`,
    };
  }

  return {
    ok: true,
    archiveRecord: saved.record,
    syncedPeriodKey: validation.detectedPeriodKey,
    storageBackend: writeRes.backend,
  };
}

/**
 * بازگردانی یک نسخه از آرشیو به حافظه فعال همراه با ثبت اسنپ‌شات پشتیبان قبل از بازگردانی
 */
export async function restoreArchiveVersion(params: {
  record: ArchiveVersionRecord;
  catalog: DataHubTargetDescriptor[];
  registeredByRole: UserRole;
  registeredByName: string;
  schemaRegistry?: SchemaRegistryPayload | null;
}): Promise<{ ok: boolean; isQuotaError?: boolean; error?: string; restoredRecord?: ArchiveVersionRecord }> {
  const { record, catalog, registeredByRole, registeredByName, schemaRegistry } = params;
  const target = catalog.find((c) => c.key === record.targetKey);
  if (!target) {
    return { ok: false, error: `مسیر هدف (${record.targetKey}) در کاتالوگ یافت نشد.` };
  }

  const res = await applyPayloadWithArchive({
    target,
    payload: record.payload,
    source: 'restore',
    mergeStrategy: target.importMode === 'cement-excel-bundle' ? 'merge' : 'replace',
    registeredByRole,
    registeredByName,
    notes: `بازیابی از نسخه v${toPersianDigits(record.version)} (${record.jalaliDateTime})`,
    mappingProfileName: record.mappingProfileName,
    sourceSheetName: record.sourceSheetName,
    schemaRegistry,
  });

  return {
    ok: res.ok,
    isQuotaError: res.isQuotaError,
    error: res.error,
    restoredRecord: res.archiveRecord,
  };
}

/**
 * حذف override محلی (از IndexedDB / Desktop FS / localStorage) و بازنشانی به فایل اصلی داخل public
 */
export async function clearTargetOverrideAsync(
  target: DataHubTargetDescriptor
): Promise<StorageWriteResult> {
  if (target.importMode === 'cement-excel-bundle' && target.bundleKeys) {
    const keys = [
      target.bundleKeys.dispatch.storageKey,
      target.bundleKeys.production.storageKey,
      target.bundleKeys.stops.storageKey,
      target.bundleKeys.energy.storageKey,
    ];
    for (const k of keys) {
      const r = await storageAdapter.removeItem(k);
      if (!r.ok) return r;
    }
  } else {
    const r = await storageAdapter.removeItem(target.storageKey);
    if (!r.ok) return r;
  }
  clearPublicJsonCache(target.filePath);
  return { ok: true };
}

export function clearTargetOverride(target: DataHubTargetDescriptor): StorageWriteResult {
  try {
    if (target.importMode === 'cement-excel-bundle' && target.bundleKeys) {
      localStorage.removeItem(target.bundleKeys.dispatch.storageKey);
      localStorage.removeItem(target.bundleKeys.production.storageKey);
      localStorage.removeItem(target.bundleKeys.stops.storageKey);
      localStorage.removeItem(target.bundleKeys.energy.storageKey);
    } else {
      localStorage.removeItem(target.storageKey);
    }
    clearPublicJsonCache(target.filePath);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: `خطا در بازنشانی داده محلی: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
    };
  }
}

/**
 * محاسبه وضعیت سلامت و پوشش تمام منابع کاتالوگ از Storage Adapter و public/
 */
export async function loadCatalogStatuses(
  catalog: DataHubTargetDescriptor[],
  archiveRecords: ArchiveVersionRecord[]
): Promise<Record<string, TargetStatusSnapshot>> {
  const result: Record<string, TargetStatusSnapshot> = {};

  await Promise.all(
    catalog.map(async (target) => {
      const targetArchives = archiveRecords.filter((r) => r.targetKey === target.key);
      const latestArchive = targetArchives[0];

      if (target.importMode === 'cement-excel-bundle' && target.bundleKeys) {
        const vals = await Promise.all([
          storageAdapter.getItem(target.bundleKeys.dispatch.storageKey),
          storageAdapter.getItem(target.bundleKeys.production.storageKey),
          storageAdapter.getItem(target.bundleKeys.stops.storageKey),
          storageAdapter.getItem(target.bundleKeys.energy.storageKey),
        ]);
        const bytes = vals.reduce((acc, v) => acc + (v ? v.length * 2 : 0), 0);
        result[target.key] = {
          key: target.key,
          hasLocalOverride: bytes > 0,
          localOverrideBytes: bytes,
          archiveCount: targetArchives.length,
          latestArchive,
          publicStatus: 'virtual',
          publicRecordCount: null,
          activeRecordCount: latestArchive?.recordCount ?? null,
        };
        return;
      }

      const rawOverride = await storageAdapter.getItem(target.storageKey);
      const hasLocalOverride = rawOverride !== null;
      const localOverrideBytes = rawOverride ? rawOverride.length * 2 : 0;

      let activeRecordCount: number | null = null;
      if (rawOverride) {
        try {
          activeRecordCount = countPayloadRecords(safeJsonParse(rawOverride), target.importMode);
        } catch {
          activeRecordCount = null;
        }
      }

      try {
        const publicData = await fetchPublicJson<unknown>(target.filePath);
        const pubCount = countPayloadRecords(publicData, target.importMode);
        result[target.key] = {
          key: target.key,
          hasLocalOverride,
          localOverrideBytes,
          archiveCount: targetArchives.length,
          latestArchive,
          publicStatus: pubCount > 0 ? 'ok' : 'empty',
          publicRecordCount: pubCount,
          activeRecordCount: activeRecordCount ?? pubCount,
        };
      } catch (err) {
        result[target.key] = {
          key: target.key,
          hasLocalOverride,
          localOverrideBytes,
          archiveCount: targetArchives.length,
          latestArchive,
          publicStatus: 'error',
          publicRecordCount: null,
          publicError: formatDataLoadError(target.filePath, err),
          activeRecordCount,
        };
      }
    })
  );

  return result;
}

// =============================================================================
// بسته کامل پشتیبان و بازیابی بین سیستم‌ها (Portable Full Backup Package)
// =============================================================================

export interface FullBackupOverrideItem {
  targetKey: string;
  filePath: string;
  storageKey: string;
  data: unknown;
}

export interface FullBackupPackage {
  format: 'enms-full-backup';
  schemaVersion: '1.0';
  exportedAtIso: string;
  jalaliDateTime: string;
  storageBackend: StorageBackendKind;
  overrides: Record<string, FullBackupOverrideItem>;
  archive: ArchiveVersionRecord[];
  mappingProfiles: unknown[];
}

export async function buildFullBackupPackage(
  catalog: DataHubTargetDescriptor[]
): Promise<FullBackupPackage> {
  const status = await storageAdapter.init();
  const overrides: Record<string, FullBackupOverrideItem> = {};

  for (const target of catalog) {
    if (target.importMode === 'cement-excel-bundle' && target.bundleKeys) {
      for (const part of Object.values(target.bundleKeys)) {
        const raw = await storageAdapter.getItem(part.storageKey);
        if (raw !== null) {
          try {
            overrides[part.storageKey] = {
              targetKey: target.key,
              filePath: part.filePath,
              storageKey: part.storageKey,
              data: safeJsonParse(raw),
            };
          } catch {
            // skip malformed key
          }
        }
      }
      continue;
    }

    const raw = await storageAdapter.getItem(target.storageKey);
    if (raw !== null) {
      try {
        overrides[target.storageKey] = {
          targetKey: target.key,
          filePath: target.filePath,
          storageKey: target.storageKey,
          data: safeJsonParse(raw),
        };
      } catch {
        // skip malformed key
      }
    }
  }

  const { records } = await listArchiveVersionsAsync();
  let mappingProfiles: unknown[] = [];
  const rawProfiles = await storageAdapter.getItem(MAPPING_PROFILES_KEY_REF);
  if (rawProfiles) {
    try {
      const parsed = safeJsonParse<unknown>(rawProfiles);
      if (Array.isArray(parsed)) mappingProfiles = parsed;
    } catch {
      mappingProfiles = [];
    }
  }

  return {
    format: 'enms-full-backup',
    schemaVersion: '1.0',
    exportedAtIso: new Date().toISOString(),
    jalaliDateTime: buildJalaliTimestamp(),
    storageBackend: status.backend,
    overrides,
    archive: records,
    mappingProfiles,
  };
}

export async function exportFullBackupPackage(
  catalog: DataHubTargetDescriptor[]
): Promise<{ ok: boolean; error?: string; pkg?: FullBackupPackage }> {
  try {
    const pkg = await buildFullBackupPackage(catalog);
    const stamp = formatJalaliToString(getTodayJalali()).replace(/\//g, '-');
    exportPayloadAsJson(pkg, `enms_full_backup_${stamp}`);
    return { ok: true, pkg };
  } catch (err) {
    return {
      ok: false,
      error: `خطا در تهیه بسته کامل پشتیبان: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
    };
  }
}

export function validateFullBackupPackage(raw: unknown): {
  valid: boolean;
  error?: string;
  pkg?: FullBackupPackage;
  overrideCount: number;
  archiveCount: number;
  profilesCount: number;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      error: 'فایل انتخاب‌شده ساختار بسته پشتیبان معتبر ندارد.',
      overrideCount: 0,
      archiveCount: 0,
      profilesCount: 0,
    };
  }
  const obj = raw as Partial<FullBackupPackage>;
  if (obj.format !== 'enms-full-backup') {
    return {
      valid: false,
      error: 'این فایل با فرمت بسته کامل پشتیبان EnMS (enms-full-backup) مطابقت ندارد.',
      overrideCount: 0,
      archiveCount: 0,
      profilesCount: 0,
    };
  }
  if (!obj.overrides || typeof obj.overrides !== 'object' || Array.isArray(obj.overrides)) {
    return {
      valid: false,
      error: 'بخش داده‌های محلی (overrides) در فایل پشتیبان نامعتبر است.',
      overrideCount: 0,
      archiveCount: 0,
      profilesCount: 0,
    };
  }
  if (!Array.isArray(obj.archive)) {
    return {
      valid: false,
      error: 'بخش آرشیو نسخه‌ها (archive) در فایل پشتیبان نامعتبر است.',
      overrideCount: 0,
      archiveCount: 0,
      profilesCount: 0,
    };
  }
  const profiles = Array.isArray(obj.mappingProfiles) ? obj.mappingProfiles : [];
  return {
    valid: true,
    pkg: {
      format: 'enms-full-backup',
      schemaVersion: '1.0',
      exportedAtIso: String(obj.exportedAtIso || new Date().toISOString()),
      jalaliDateTime: String(obj.jalaliDateTime || '—'),
      storageBackend: (obj.storageBackend as StorageBackendKind) || 'indexeddb',
      overrides: obj.overrides,
      archive: obj.archive,
      mappingProfiles: profiles,
    },
    overrideCount: Object.keys(obj.overrides).length,
    archiveCount: obj.archive.length,
    profilesCount: profiles.length,
  };
}

export async function restoreFullBackupPackage(params: {
  pkg: FullBackupPackage;
  catalog: DataHubTargetDescriptor[];
  registeredByRole: UserRole;
  registeredByName: string;
  schemaRegistry?: SchemaRegistryPayload | null;
}): Promise<{
  ok: boolean;
  error?: string;
  restoredOverrides: number;
  restoredArchives: number;
  restoredProfiles: number;
}> {
  const { pkg, catalog, registeredByRole, registeredByName, schemaRegistry } = params;

  try {
    // ثبت اسنپ‌شات پشتیبان از وضعیت فعلی قبل از بازگردانی کامل
    const preSnapshot = await buildFullBackupPackage(catalog);
    const snapshotTarget: DataHubTargetDescriptor = {
      key: 'full-backup-snapshot',
      group: 'config',
      groupLabel: GROUP_LABELS_FA.config,
      label: 'اسنپ‌شات کامل قبل از بازیابی بکاپ',
      description: 'نسخه پشتیبان خودکار پیش از بازگردانی بسته یکپارچه',
      filePath: 'internal://full-backup-snapshot',
      storageKey: '__internal_full_backup_snapshot',
      importMode: 'json-object',
      supportsExcel: false,
      matchKeywords: [],
    };
    await saveArchiveVersionAsync({
      target: snapshotTarget,
      source: 'backup',
      periodKey: 'global',
      periodLabel: 'بسته کامل سیستم',
      recordCount: Object.keys(preSnapshot.overrides).length,
      registeredByRole,
      registeredByName,
      notes: `پشتیبان خودکار قبل از بازیابی بکاپ (${pkg.jalaliDateTime})`,
      payload: {
        overrides: preSnapshot.overrides,
        mappingProfiles: preSnapshot.mappingProfiles,
      },
    });

    // بازگردانی overrideها با حفظ دقیق کلیدها و مسیرها
    let restoredOverrides = 0;
    for (const [storageKey, item] of Object.entries(pkg.overrides)) {
      if (!isSafeObjectKey(storageKey) || !item) continue;
      const res = await storageAdapter.setItem(storageKey, JSON.stringify(item.data), {
        mirrorToLocalStorage: shouldMirrorToLocalStorage(storageKey),
      });
      if (!res.ok) {
        return {
          ok: false,
          error: res.error || `خطا در بازیابی کلید ${storageKey}`,
          restoredOverrides,
          restoredArchives: 0,
          restoredProfiles: 0,
        };
      }
      restoredOverrides++;
    }

    // ادغام امن آرشیو فعلی (شامل اسنپ‌شات پشتیبان بالا) با آرشیو بسته بکاپ
    const { records: currentArchives } = await listArchiveVersionsAsync();
    const byId = new Map<string, ArchiveVersionRecord>();
    for (const rec of currentArchives) byId.set(rec.id, rec);
    for (const rec of pkg.archive) {
      if (rec && rec.id) byId.set(rec.id, rec);
    }
    const mergedArchives = Array.from(byId.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
    const arcWrite = await storageAdapter.setItem(
      ARCHIVE_STORAGE_KEY,
      JSON.stringify(mergedArchives)
    );
    if (!arcWrite.ok) {
      return {
        ok: false,
        error: arcWrite.error || 'خطا در بازیابی آرشیو نسخه‌ها.',
        restoredOverrides,
        restoredArchives: 0,
        restoredProfiles: 0,
      };
    }

    // بازگردانی پروفایل‌های نگاشت اکسل
    let restoredProfiles = 0;
    if (Array.isArray(pkg.mappingProfiles) && pkg.mappingProfiles.length > 0) {
      const profRes = await storageAdapter.setItem(
        MAPPING_PROFILES_KEY_REF,
        JSON.stringify(pkg.mappingProfiles),
        { mirrorToLocalStorage: true }
      );
      if (profRes.ok) {
        restoredProfiles = pkg.mappingProfiles.length;
      }
    }

    clearPublicJsonCache();
    void schemaRegistry;
    return {
      ok: true,
      restoredOverrides,
      restoredArchives: pkg.archive.length,
      restoredProfiles,
    };
  } catch (err) {
    return {
      ok: false,
      error: `خطا در بازیابی بسته کامل پشتیبان: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
      restoredOverrides: 0,
      restoredArchives: 0,
      restoredProfiles: 0,
    };
  }
}

/**
 * خروجی JSON امن
 */
export function exportPayloadAsJson(payload: unknown, baseFileName: string): void {
  const safeName = sanitizeFileName(baseFileName, 'enms_data');
  const fileName = safeName.endsWith('.json') ? safeName : `${safeName}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const EXCEL_MAX_CELL_TEXT_LENGTH = 32767;
const EXCEL_TRUNCATION_SUFFIX = ' …[کوتاه‌شده]';

function clampExcelCellValue(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (typeof value === 'boolean') return value;
  let str: string;
  if (typeof value === 'string') {
    str = value;
  } else {
    try {
      str = JSON.stringify(value) ?? '';
    } catch {
      str = String(value);
    }
  }
  if (str.length > EXCEL_MAX_CELL_TEXT_LENGTH) {
    return (
      str.slice(0, EXCEL_MAX_CELL_TEXT_LENGTH - EXCEL_TRUNCATION_SUFFIX.length) +
      EXCEL_TRUNCATION_SUFFIX
    );
  }
  return str;
}

function flattenRecordForExcel(
  input: unknown,
  prefix = '',
  depth = 0,
  maxDepth = 3
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    out[prefix || 'مقدار'] = clampExcelCellValue(input);
    return out;
  }
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    const colKey = prefix ? `${prefix}.${key}` : key;
    if (
      val !== null &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      depth < maxDepth
    ) {
      Object.assign(out, flattenRecordForExcel(val, colKey, depth + 1, maxDepth));
    } else {
      out[colKey] = clampExcelCellValue(val);
    }
  }
  return out;
}

function extractPeriodMapRows(data: unknown): Record<string, string | number | boolean>[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const obj = data as Record<string, any>;

  // حالت تک‌ماه ({ days: [...] })
  if (Array.isArray(obj.days)) {
    return obj.days.map((d: any) => ({
      ...(obj.year && obj.month ? { دوره: `${obj.year}_${pad2(obj.month)}` } : {}),
      ...flattenRecordForExcel(d),
    }));
  }

  // حالت چندماهه ({ "1403_05": { days: [...] }, ... })
  const periodKeys = Object.keys(obj).filter((k) => Boolean(parsePeriodKey(k)));
  if (periodKeys.length > 0) {
    const rows: Record<string, string | number | boolean>[] = [];
    for (const pk of periodKeys.sort()) {
      const entry = obj[pk];
      const days = Array.isArray(entry?.days)
        ? entry.days
        : Array.isArray(entry?.dailyRecords)
        ? entry.dailyRecords
        : [];
      for (const d of days) {
        rows.push({
          دوره: pk,
          ...flattenRecordForExcel(d),
        });
      }
    }
    return rows;
  }

  return [];
}

function arrayToExcelRows(arr: unknown[]): Record<string, string | number | boolean>[] {
  return arr.map((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return flattenRecordForExcel(item);
    }
    return { مقدار: clampExcelCellValue(item) };
  });
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = (raw || 'EnMS_Data').replace(/[\\/?*[\]:]/g, '_').trim() || 'EnMS_Data';
  let base = cleaned.slice(0, 31);
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let idx = 2;
  while (idx < 100) {
    const suffix = `_${idx}`;
    const candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    idx++;
  }
  return `Sheet_${used.size + 1}`;
}

/**
 * تبدیل هر ساختار داده به یک یا چند شیت اکسل تخت و ایمن (بدون عبور از سقف ۳۲٬۷۶۷ کاراکتر هر سلول)
 */
function buildExcelSheets(
  payload: unknown,
  defaultSheetTitle: string
): Array<{ name: string; rows: Record<string, string | number | boolean>[] }> {
  if (Array.isArray(payload)) {
    return [{ name: defaultSheetTitle, rows: arrayToExcelRows(payload) }];
  }

  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, any>;

    // بسته ۴گانه اکسل کارخانه (تک‌ماه یا چندماهه)
    const bundleParts: Array<[string, string]> = [
      ['productionData', 'production'],
      ['energyData', 'energy'],
      ['stopsData', 'stops'],
      ['dispatchData', 'dispatch'],
    ];
    if (bundleParts.some(([key]) => key in obj)) {
      const sheets: Array<{ name: string; rows: Record<string, string | number | boolean>[] }> = [];
      for (const [key, sheetName] of bundleParts) {
        const part = obj[key];
        if (!part) continue;
        const rows = extractPeriodMapRows(part);
        if (rows.length > 0) {
          sheets.push({ name: sheetName, rows });
        } else if (Array.isArray(part) && part.length > 0) {
          sheets.push({ name: sheetName, rows: arrayToExcelRows(part) });
        }
      }
      if (sheets.length > 0) return sheets;
    }

    // نگاشت دوره‌ای (YYYY_MM)
    const periodRows = extractPeriodMapRows(obj);
    if (periodRows.length > 0) {
      return [{ name: defaultSheetTitle, rows: periodRows }];
    }

    // آبجکت‌های ترکیبی دارای آرایه (مثل پروژه‌ها، بافت سازمان، شناسنامه SEU)
    const entries = Object.entries(obj);
    const arrayEntries = entries.filter(([, v]) => Array.isArray(v));
    if (arrayEntries.length > 0) {
      const sheets: Array<{ name: string; rows: Record<string, string | number | boolean>[] }> = [];
      const scalarEntries = entries.filter(([, v]) => !Array.isArray(v));
      if (scalarEntries.length > 0) {
        const summaryRows: Record<string, string | number | boolean>[] = [];
        for (const [k, v] of scalarEntries) {
          if (v && typeof v === 'object') {
            const flat = flattenRecordForExcel(v, k, 0, 3);
            for (const [fk, fv] of Object.entries(flat)) {
              summaryRows.push({ کلید: fk, مقدار: fv });
            }
          } else {
            summaryRows.push({ کلید: k, مقدار: clampExcelCellValue(v) });
          }
        }
        sheets.push({ name: 'summary', rows: summaryRows });
      }
      for (const [k, arr] of arrayEntries) {
        sheets.push({
          name: k,
          rows: arrayToExcelRows(arr as unknown[]),
        });
      }
      return sheets;
    }

    // آبجکت کلید-مقدار ساده/تودرتو
    const flatObj = flattenRecordForExcel(obj, '', 0, 4);
    return [
      {
        name: defaultSheetTitle,
        rows: Object.entries(flatObj).map(([k, v]) => ({ کلید: k, مقدار: v })),
      },
    ];
  }

  return [{ name: defaultSheetTitle, rows: [{ مقدار: clampExcelCellValue(payload) }] }];
}

/**
 * خروجی Excel (XLSX) با جهت راست‌به‌چپ، تفکیک چندشیتی و محدودیت ایمن طول متن سلول‌ها
 */
export function exportPayloadAsExcel(payload: unknown, baseFileName: string, sheetTitle = 'EnMS_Data'): void {
  const safeName = sanitizeFileName(baseFileName, 'enms_data');
  const fileName = safeName.endsWith('.xlsx') ? safeName : `${safeName}.xlsx`;
  const sheets = buildExcelSheets(payload, sheetTitle);

  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    const safeRows = sheet.rows.length > 0 ? sheet.rows : [{ پیام: 'بدون داده' }];
    const worksheet = XLSX.utils.json_to_sheet(safeRows);

    const colSet = new Set<string>();
    for (const r of safeRows.slice(0, 50)) {
      for (const k of Object.keys(r)) colSet.add(k);
    }
    const keys = Array.from(colSet);
    worksheet['!cols'] = keys.map((k) => ({ wch: Math.min(48, Math.max(14, k.length + 6)) }));

    const sheetName = sanitizeSheetName(sheet.name, usedNames);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  }

  XLSX.writeFile(workbook, fileName);
}

/**
 * سازنده کلید استاندارد دوره جاری
 */
export function getCurrentPeriodKey(): string {
  const t = getTodayJalali();
  return `${t.year}_${pad2(t.month)}`;
}
