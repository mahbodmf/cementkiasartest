import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
  clearPublicJsonCache,
} from '../../../services/dataManifest';
import { BaselinesConfig } from '../../../services/configService';
import { useAppSettings, UserRole } from '../../../context/AppSettingsContext';
import { usePeriod } from '../../../context/PeriodContext';
import {
  formatJalaliToString,
  getTodayJalali,
  parseJalaliString,
  parsePeriodKey,
  sortPeriodKeys,
} from '../../../services/calendar';
import { safeJsonParse } from '../../../utils/securityUtils';
import { MainTabId } from '../../../types';

export interface DashboardDrillDownTarget {
  mainTab: MainTabId;
  subTab?: string;
}

export type DataSourceHealthState = 'loading' | 'ok' | 'empty' | 'error';

export interface DataSourceHealthItem {
  key: string;
  label: string;
  category: 'config' | 'operations' | 'performance' | 'projects' | 'context' | 'committee';
  filePath: string;
  status: DataSourceHealthState;
  recordCount: number;
  errorMessage?: string;
}

export interface DeviatedDaySummary {
  jalaliDate: string;
  periodKey: string;
  thermalActual: number | null;
  thermalTarget: number | null;
  thermalPct: number | null;
  electricalActual: number | null;
  electricalTarget: number | null;
  electricalPct: number | null;
  worstPct: number;
  kind: 'thermal' | 'electrical' | 'both';
  stopCause?: string;
  stopHours: number;
}

export interface SiloLevelSummary {
  key: string;
  label: string;
  percent: number;
  status: 'normal' | 'warning' | 'critical-high' | 'critical-low';
}

export interface ProjectSummaryItem {
  id: string;
  title: string;
  department: string;
  priority: string;
  status: string;
  phase: string;
  progressPct: number;
  capexBudget: number;
  capexSpent: number;
  projectManager?: string;
  plannedEndDate?: string;
}

export interface TargetVsActualItem {
  id: string;
  label: string;
  shortLabel: string;
  actual: number | null;
  target: number | null;
  unit: string;
  /** مقدار نرمال‌شده درصد نسبت به هدف (هدف = 100) برای رسم نمودار مقایسه‌ای یکپارچه */
  actualPctOfTarget: number | null;
  deviationPct: number | null;
  lowerIsBetter: boolean;
  isFavorable: boolean | null;
}

export interface CascadedTargetSummary {
  id: string;
  department: string;
  targetSeu: string;
  kpiTitle: string;
  baselineValue: number;
  targetValue: number;
  unit: string;
  expectedSavingPct: number;
  deadline: string;
  responsible: string;
}

export interface ProjectStatusBreakdown {
  completed: number;
  inProgress: number;
  delayed: number;
  underReview: number;
}

export interface CommitteeMinuteSummary {
  id: string;
  meetingNumber: string;
  title: string;
  date: string;
  chairperson: string;
  secretary: string;
  decisionsCount: number;
  attendeesCount: number;
}

export interface CommitteeActionSummary {
  id: string;
  title: string;
  department: string;
  responsible: string;
  deadline: string;
  priority: string;
  status: string;
  progressPct: number;
  isCompleted: boolean;
  isOverdue: boolean;
  delayDays: number;
}

export interface LegalHighlightItem {
  key: string;
  reference: string;
  category: string;
  complianceStatus: string;
  responsible: string;
  rpn: number;
  riskText: string;
}

export interface ThreatHighlightItem {
  code: string;
  description: string;
  score: number;
  weightedScore: number;
}

export interface PriorityActionItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  moduleLabel: string;
  title: string;
  evidence: string;
  target: DashboardDrillDownTarget;
  weight: number;
}

export interface ExecutiveCommandData {
  isLoading: boolean;
  periodLabel: string;
  activePeriodKeys: string[];
  realDaysInPeriod: number;
  sources: DataSourceHealthItem[];
  healthySourcesCount: number;
  totalSourcesCount: number;
  errorSources: DataSourceHealthItem[];

  // نقش و قفل ممیزی از تنظیمات سامانه
  audit: {
    userRole: UserRole;
    auditLockEnabled: boolean;
    isReadOnly: boolean;
    deviationThresholdPct: number;
    maxDemandKw: number;
  };

  // KPIها با مقایسه واقعی نسبت به خط مبنا و هدف (null = بدون داده واقعی)
  kpis: {
    secThermal: {
      actual: number | null;
      target: number | null;
      delta: number | null;
      deltaPct: number | null;
      criticalHigh: number | null;
      unit: string;
      status: 'no-data' | 'good' | 'warning' | 'critical';
    };
    secElectrical: {
      actual: number | null;
      target: number | null;
      delta: number | null;
      deltaPct: number | null;
      criticalHigh: number | null;
      unit: string;
      status: 'no-data' | 'good' | 'warning' | 'critical';
    };
    cusum: {
      hasData: boolean;
      thermalCumulativeMcal: number | null;
      electricalCumulativeMwh: number | null;
      activeDeviationsCount: number;
      thermalDeviatedDays: number;
      electricalDeviatedDays: number;
      tolerancePct: number;
      status: 'no-data' | 'good' | 'warning' | 'critical';
    };
    kilnOperations: {
      availabilityPct: number | null;
      availabilityTargetPct: number | null;
      availabilityDeltaPct: number | null;
      avgOeePct: number | null;
      oeeDaysCount: number;
      status: 'no-data' | 'good' | 'warning' | 'critical';
    };
    depotDispatch: {
      latestClinkerDepoTon: number | null;
      minSafeStockTon: number | null;
      depotDeltaTon: number | null;
      runwayDays: number | null;
      totalDispatchTon: number | null;
      expectedDispatchTon: number | null;
      dispatchRealizationPct: number | null;
      status: 'no-data' | 'good' | 'warning' | 'critical';
    };
  };

  // خلاصه عملیات و دپو
  operations: {
    hasData: boolean;
    totalClinkerTon: number | null;
    totalCementTon: number | null;
    totalDispatchTon: number | null;
    kilnStopHours: number | null;
    cementMillStopHours: number | null;
    rawMillStopHours: number | null;
    crusherStopHours: number | null;
    stopDaysCount: number;
    latestDate: string | null;
    silos: SiloLevelSummary[];
  };

  // انحرافات برتر EnPI / CUSUM
  deviations: {
    hasData: boolean;
    topDays: DeviatedDaySummary[];
    totalAnalyzedDays: number;
    deviatedDaysCount: number;
    activeRevisionCode: string | null;
  };

  // اهداف در برابر تحقق (برای بخش بصری دولایه)
  targetsComparison: {
    hasData: boolean;
    items: TargetVsActualItem[];
    cascadedTargets: CascadedTargetSummary[];
  };

  // اهداف و پروژه‌های انرژی و طرح‌های اقدام
  projects: {
    hasData: boolean;
    opportunitiesCount: number;
    targetsCount: number;
    totalProjectsCount: number;
    activeProjectsCount: number;
    completedProjectsCount: number;
    avgProgressPct: number | null;
    totalCapexBudgetMR: number | null;
    totalCapexSpentMR: number | null;
    capexBurnPct: number | null;
    totalAnnualSavingMR: number | null;
    topProjects: ProjectSummaryItem[];
    allProjects: ProjectSummaryItem[];
    statusBreakdown: ProjectStatusBreakdown;
    actionPlansCount: number;
    actionPlansAvgProgressPct: number | null;
  };

  // ریسک‌های بحرانی و الزامات قانونی
  governance: {
    hasLegalData: boolean;
    legalTotalCount: number;
    compliantCount: number;
    monitoringCount: number;
    inProgressCount: number;
    nonCompliantCount: number;
    complianceRatioPct: number | null;
    maxRpn: number | null;
    criticalLegalItems: LegalHighlightItem[];
    hasSwotData: boolean;
    weaknessesCount: number;
    threatsCount: number;
    topThreats: ThreatHighlightItem[];
  };

  // وضعیت کمیته انرژی و آمادگی ممیزی
  committee: {
    hasActionsData: boolean;
    totalActionsCount: number;
    openActionsCount: number;
    completedActionsCount: number;
    criticalOpenCount: number;
    overdueActionsCount: number;
    realizationRatePct: number | null;
    avgActionsProgressPct: number | null;
    hasMinutesData: boolean;
    meetingsCount: number;
    latestMeetingNumber: string | null;
    latestMeetingTitle: string | null;
    latestMeetingDate: string | null;
    latestMeetingChairperson: string | null;
    latestMeetingDecisionsCount: number;
    recentMinutes: CommitteeMinuteSummary[];
    actionItemsSummary: CommitteeActionSummary[];
  };

  // اقدامات اولویت‌دار تولیدشده صرفاً از داده‌های واقعی JSON
  priorityActions: PriorityActionItem[];

  refreshAll: () => void;
}

const PERSIAN_DIGIT_MAP: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

function toAscii(val?: string | number | null): string {
  if (val === undefined || val === null) return '';
  return String(val).replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_DIGIT_MAP[ch] ?? ch);
}

function parseHours(val?: string | number | null): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (!val || typeof val !== 'string') return 0;
  const s = toAscii(val).trim();
  if (!s) return 0;
  if (s.includes(':')) {
    const parts = s.split(':').map((p) => Number(p) || 0);
    return (parts[0] || 0) + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function countMapDays(mapObj: Record<string, any> | null): number {
  if (!mapObj || typeof mapObj !== 'object') return 0;
  let total = 0;
  for (const val of Object.values(mapObj)) {
    const days = Array.isArray(val?.days)
      ? val.days
      : Array.isArray(val?.dailyRecords)
      ? val.dailyRecords
      : [];
    total += days.length;
  }
  return total;
}

function readLocalLogOverride(storageKey: string): Record<string, any> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = safeJsonParse<Record<string, any>>(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
      return parsed;
    }
  } catch {
    localStorage.removeItem(storageKey);
  }
  return null;
}

interface RawPayload {
  baselines: BaselinesConfig | null;
  enpiConfig: Record<string, any> | null;
  productionLogs: Record<string, any> | null;
  energyLogs: Record<string, any> | null;
  stopsLogs: Record<string, any> | null;
  dispatchLogs: Record<string, any> | null;
  energyProjects: Record<string, any> | null;
  actionPlans: Record<string, any> | null;
  legalRequirements: any[] | null;
  orgContext: Record<string, any> | null;
  orgProfile: Record<string, any> | null;
  committeeActions: any[] | null;
  committeeMinutes: any[] | null;
}

const EMPTY_PAYLOAD: RawPayload = {
  baselines: null,
  enpiConfig: null,
  productionLogs: null,
  energyLogs: null,
  stopsLogs: null,
  dispatchLogs: null,
  energyProjects: null,
  actionPlans: null,
  legalRequirements: null,
  orgContext: null,
  orgProfile: null,
  committeeActions: null,
  committeeMinutes: null,
};

function classifyLegalStatus(statusRaw: string): 'compliant' | 'monitoring' | 'in-progress' | 'non-compliant' {
  const s = (statusRaw || '').trim();
  if (s.includes('عدم انطباق') || s.includes('غیرمنطبق')) return 'non-compliant';
  if (s.includes('نیازمند پایش')) return 'monitoring';
  if (s.includes('در حال') || s.includes('در دست') || s.includes('بررسی') || s.includes('اقدام')) {
    return 'in-progress';
  }
  if (s.includes('منطبق')) return 'compliant';
  return 'in-progress';
}

export function useExecutiveCommandData(): ExecutiveCommandData {
  const { settings, isReadOnly } = useAppSettings();
  const periodCtx = usePeriod();

  const [payload, setPayload] = useState<RawPayload>(EMPTY_PAYLOAD);
  const [sources, setSources] = useState<DataSourceHealthItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const loadAll = useCallback(async (forceRefresh: boolean) => {
    setIsLoading(true);
    if (forceRefresh) {
      clearPublicJsonCache();
    }

    const tracked: DataSourceHealthItem[] = [];

    const loadObject = async <T extends Record<string, any>>(
      key: string,
      label: string,
      category: DataSourceHealthItem['category'],
      filePath: string,
      countFn: (d: T) => number,
      localOverrideKey?: string
    ): Promise<T | null> => {
      if (!forceRefresh && localOverrideKey) {
        const localData = readLocalLogOverride(localOverrideKey) as T | null;
        if (localData) {
          const count = countFn(localData);
          tracked.push({
            key,
            label,
            category,
            filePath,
            status: count > 0 ? 'ok' : 'empty',
            recordCount: count,
          });
          return localData;
        }
      }

      try {
        const data = await fetchPublicJson<T>(filePath, {
          forceRefresh,
          validate: (d) => Boolean(d && typeof d === 'object' && !Array.isArray(d)),
        });
        const count = countFn(data);
        tracked.push({
          key,
          label,
          category,
          filePath,
          status: count > 0 ? 'ok' : 'empty',
          recordCount: count,
        });
        return data;
      } catch (err) {
        tracked.push({
          key,
          label,
          category,
          filePath,
          status: 'error',
          recordCount: 0,
          errorMessage: formatDataLoadError(filePath, err),
        });
        return null;
      }
    };

    const loadArray = async <T = any>(
      key: string,
      label: string,
      category: DataSourceHealthItem['category'],
      filePath: string
    ): Promise<T[] | null> => {
      try {
        const data = await fetchPublicJson<T[]>(filePath, {
          forceRefresh,
          validate: (d) => Array.isArray(d),
        });
        tracked.push({
          key,
          label,
          category,
          filePath,
          status: data.length > 0 ? 'ok' : 'empty',
          recordCount: data.length,
        });
        return data;
      } catch (err) {
        tracked.push({
          key,
          label,
          category,
          filePath,
          status: 'error',
          recordCount: 0,
          errorMessage: formatDataLoadError(filePath, err),
        });
        return null;
      }
    };

    const [
      baselines,
      enpiConfig,
      productionLogs,
      energyLogs,
      stopsLogs,
      dispatchLogs,
      energyProjects,
      actionPlans,
      legalRequirements,
      orgContext,
      orgProfile,
      committeeActions,
      committeeMinutes,
    ] = await Promise.all([
      loadObject<BaselinesConfig>(
        'baselines',
        'تنظیمات خطوط مبنا',
        'config',
        DATA_MANIFEST.config.baselines,
        (d) => (typeof d.target_electric_kwh_ton === 'number' ? Object.keys(d).length : 0)
      ),
      loadObject<Record<string, any>>(
        'enpi-config',
        'پیکربندی EnPI',
        'performance',
        DATA_MANIFEST.energyPerformance.enpiConfig,
        (d) => (Array.isArray(d.stage1DepartmentTargets) ? d.stage1DepartmentTargets.length : 0)
      ),
      loadObject<Record<string, any>>(
        'production',
        'گزارش روزانه تولید',
        'operations',
        DATA_MANIFEST.operationsLogs.productionReport,
        countMapDays,
        'cement_production_logs'
      ),
      loadObject<Record<string, any>>(
        'energy-log',
        'لاگ مصرف انرژی',
        'operations',
        DATA_MANIFEST.operationsLogs.energyConsumption,
        countMapDays,
        'cement_energy_logs'
      ),
      loadObject<Record<string, any>>(
        'stops',
        'توقفات دپارتمان‌ها',
        'operations',
        DATA_MANIFEST.operationsLogs.departmentStops,
        countMapDays,
        'cement_stops_logs'
      ),
      loadObject<Record<string, any>>(
        'dispatch',
        'تحویل و سیلوها',
        'operations',
        DATA_MANIFEST.operationsLogs.cementDispatch,
        countMapDays,
        'cement_dispatch_logs'
      ),
      loadObject<Record<string, any>>(
        'energy-projects',
        'اهداف و پروژه‌های انرژی',
        'projects',
        DATA_MANIFEST.objectivesProjects.energyProjects,
        (d) =>
          (Array.isArray(d.projects) ? d.projects.length : 0) +
          (Array.isArray(d.opportunities) ? d.opportunities.length : 0) +
          (Array.isArray(d.targetsCascade) ? d.targetsCascade.length : 0)
      ),
      loadObject<Record<string, any>>(
        'action-plans',
        'طرح‌های اقدام (EnOPs)',
        'projects',
        DATA_MANIFEST.energyReview.actionPlans,
        (d) => (Array.isArray(d.actionPlans) ? d.actionPlans.length : 0)
      ),
      loadArray(
        'legal',
        'الزامات قانونی و مقرراتی',
        'context',
        DATA_MANIFEST.organizationContext.legalRequirements
      ),
      loadObject<Record<string, any>>(
        'org-context',
        'بافت سازمان و SWOT',
        'context',
        DATA_MANIFEST.organizationContext.context,
        (d) =>
          (Array.isArray(d.swotAnalysis?.externalThreats) ? d.swotAnalysis.externalThreats.length : 0) +
          (Array.isArray(d.swotAnalysis?.internalWeaknesses) ? d.swotAnalysis.internalWeaknesses.length : 0)
      ),
      loadObject<Record<string, any>>(
        'org-profile',
        'شناسنامه و ظرفیت کارخانه',
        'context',
        DATA_MANIFEST.organizationContext.profile,
        (d) => (typeof d.clinkerCapacityTpd === 'number' && d.clinkerCapacityTpd > 0 ? 1 : 0)
      ),
      loadArray(
        'committee-actions',
        'مصوبات کمیته انرژی',
        'committee',
        DATA_MANIFEST.committee.actionItems
      ),
      loadArray(
        'committee-minutes',
        'صورت‌جلسات کمیته',
        'committee',
        DATA_MANIFEST.committee.meetingMinutes
      ),
    ]);

    setPayload({
      baselines,
      enpiConfig,
      productionLogs,
      energyLogs,
      stopsLogs,
      dispatchLogs,
      energyProjects,
      actionPlans,
      legalRequirements,
      orgContext,
      orgProfile,
      committeeActions,
      committeeMinutes,
    });
    setSources(tracked);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadAll(reloadTick > 0);
  }, [loadAll, reloadTick]);

  const refreshAll = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  return useMemo<ExecutiveCommandData>(() => {
    const {
      baselines,
      enpiConfig,
      productionLogs,
      energyLogs,
      stopsLogs,
      dispatchLogs,
      energyProjects,
      actionPlans,
      legalRequirements,
      orgContext,
      orgProfile,
      committeeActions,
      committeeMinutes,
    } = payload;

    // تعیین کلیدهای دوره فعال همگام با هدر (یا آخرین ماه دارای داده)
    const fallbackKeys = sortPeriodKeys([
      ...Object.keys(productionLogs || {}),
      ...Object.keys(energyLogs || {}),
      ...Object.keys(stopsLogs || {}),
      ...Object.keys(dispatchLogs || {}),
    ]).filter((k) => Boolean(parsePeriodKey(k)));

    const activePeriodKeys =
      periodCtx.activeCalendarKeys.length > 0
        ? sortPeriodKeys(periodCtx.activeCalendarKeys)
        : fallbackKeys.length > 0
        ? [fallbackKeys[fallbackKeys.length - 1]]
        : [];

    const periodLabel =
      periodCtx.activePeriodLabel &&
      periodCtx.activePeriodLabel.trim() &&
      periodCtx.activePeriodLabel.trim() !== '—'
        ? periodCtx.activePeriodLabel
        : activePeriodKeys.length > 0
        ? activePeriodKeys[activePeriodKeys.length - 1]
        : 'دوره‌ای انتخاب نشده';

    // مقادیر هدف از config/baselines.json و در صورت نبود از enpi-config.json (بدون عدد هاردکد)
    const targetThermal =
      typeof baselines?.target_thermal_kcal_kg === 'number' && baselines.target_thermal_kcal_kg > 0
        ? baselines.target_thermal_kcal_kg
        : typeof enpiConfig?.plantTargets?.totalThermalSecKcalKg === 'number'
        ? enpiConfig.plantTargets.totalThermalSecKcalKg
        : null;

    const targetElectrical =
      typeof baselines?.target_electric_kwh_ton === 'number' && baselines.target_electric_kwh_ton > 0
        ? baselines.target_electric_kwh_ton
        : typeof enpiConfig?.plantTargets?.totalElectricSecKwhTon === 'number'
        ? enpiConfig.plantTargets.totalElectricSecKwhTon
        : null;

    const tolerancePct =
      settings.deviationThreshold > 0
        ? settings.deviationThreshold
        : Math.max(baselines?.tolerance_electric_pct ?? 0, baselines?.tolerance_thermal_pct ?? 0, 5);

    const minSafeDepot =
      typeof baselines?.clinker_depot_min_safe_stock_ton === 'number'
        ? baselines.clinker_depot_min_safe_stock_ton
        : null;

    const dailyDispatchTarget =
      typeof baselines?.daily_dispatch_target_ton === 'number'
        ? baselines.daily_dispatch_target_ton
        : null;

    const kilnAvailabilityTarget =
      typeof baselines?.kiln_availability_target_pct === 'number'
        ? baselines.kiln_availability_target_pct
        : null;

    const siloHighThresh = baselines?.critical_alert_thresholds?.silo_critical_high_pct ?? 92;
    const siloLowThresh = baselines?.critical_alert_thresholds?.silo_critical_low_pct ?? 20;

    // تجمیع روزانه دوره فعال از ۴ لاگ عملیاتی
    interface MergedDay {
      key: string;
      periodKey: string;
      jalaliDate: string;
      clinker: number;
      cement: number;
      dispatchTon: number;
      hasDispatch: boolean;
      secThermal: number;
      secElectrical: number;
      elecKwh: number;
      gasNm3: number;
      fuelOilLiter: number;
      kilnRunHours: number;
      kilnStopHours: number;
      cementMillStopHours: number;
      rawMillStopHours: number;
      crusherStopHours: number;
      hasStops: boolean;
      stopCause: string;
      clinkerDepoTon: number | null;
      silos: Record<string, number> | null;
    }

    const dayMap = new Map<string, MergedDay>();
    const ensureDay = (periodKey: string, d: any): MergedDay | null => {
      const rawDate = String(d?.jalaliDate || d?.date || '').trim();
      const dayNum = Number(d?.dayNumber || 0);
      const id = rawDate || (dayNum > 0 ? `${periodKey}_${String(dayNum).padStart(2, '0')}` : '');
      if (!id) return null;
      let rec = dayMap.get(id);
      if (!rec) {
        rec = {
          key: id,
          periodKey,
          jalaliDate: rawDate || id,
          clinker: 0,
          cement: 0,
          dispatchTon: 0,
          hasDispatch: false,
          secThermal: 0,
          secElectrical: 0,
          elecKwh: 0,
          gasNm3: 0,
          fuelOilLiter: 0,
          kilnRunHours: 0,
          kilnStopHours: 0,
          cementMillStopHours: 0,
          rawMillStopHours: 0,
          crusherStopHours: 0,
          hasStops: false,
          stopCause: '',
          clinkerDepoTon: null,
          silos: null,
        };
        dayMap.set(id, rec);
      }
      return rec;
    };

    activePeriodKeys.forEach((pk) => {
      const pEntry = productionLogs?.[pk];
      const pDays: any[] = Array.isArray(pEntry?.days)
        ? pEntry.days
        : Array.isArray(pEntry?.dailyRecords)
        ? pEntry.dailyRecords
        : [];
      pDays.forEach((d) => {
        const rec = ensureDay(pk, d);
        if (!rec) return;
        rec.clinker += Number(d?.productionTon?.clinker ?? d?.clinkerTon ?? 0) || 0;
        rec.cement += Number(d?.productionTon?.cement ?? d?.totalCementTon ?? 0) || 0;
        const st = Number(d?.specificEnergy?.secThermalKcalKg ?? d?.secThermalKcalKg ?? 0);
        const se = Number(
          d?.specificEnergy?.secElectricKwhTon ??
            d?.specificEnergy?.secElectricalKwhTon ??
            d?.secElectricalKwhTon ??
            0
        );
        if (st > 0) rec.secThermal = st;
        if (se > 0) rec.secElectrical = se;
      });

      const eEntry = energyLogs?.[pk];
      const eDays: any[] = Array.isArray(eEntry?.days) ? eEntry.days : [];
      eDays.forEach((d) => {
        const rec = ensureDay(pk, d);
        if (!rec) return;
        rec.elecKwh += Number(d?.electricityKwh?.totalPlant ?? 0) || 0;
        rec.gasNm3 += Number(d?.fuels?.naturalGasNm3 ?? 0) || 0;
        rec.fuelOilLiter += Number(d?.fuels?.fuelOilLiter ?? 0) || 0;
        const kpiT = Number(d?.kpi?.secThermalKcalKg ?? 0);
        const kpiE = Number(d?.kpi?.secElectricKwhTon ?? 0);
        if (rec.secThermal <= 0 && kpiT > 0) rec.secThermal = kpiT;
        if (rec.secElectrical <= 0 && kpiE > 0) rec.secElectrical = kpiE;
      });

      const sEntry = stopsLogs?.[pk];
      const sDays: any[] = Array.isArray(sEntry?.days) ? sEntry.days : [];
      sDays.forEach((d) => {
        const rec = ensureDay(pk, d);
        if (!rec) return;
        const depts = d?.departments || {};
        rec.hasStops = true;
        rec.kilnRunHours = parseHours(depts?.kiln?.runHours);
        rec.kilnStopHours = parseHours(depts?.kiln?.stopHours);
        rec.cementMillStopHours = parseHours(depts?.cementMill?.stopHours);
        rec.rawMillStopHours = parseHours(depts?.rawMill?.stopHours);
        rec.crusherStopHours = parseHours(depts?.crusher?.stopHours);
        const causes = [depts?.kiln?.stopCauses, depts?.cementMill?.stopCauses]
          .filter((c): c is string => Boolean(c && String(c).trim() && String(c).trim() !== '-'))
          .join(' | ');
        if (causes) rec.stopCause = causes;
      });

      const dEntry = dispatchLogs?.[pk];
      const dDays: any[] = Array.isArray(dEntry?.days) ? dEntry.days : [];
      dDays.forEach((d) => {
        const rec = ensureDay(pk, d);
        if (!rec) return;
        rec.hasDispatch = true;
        rec.dispatchTon += Number(d?.dispatch?.totalDispatchTon ?? 0) || 0;
        const depo = Number(d?.stocks?.clinkerDepoTon ?? 0);
        if (depo > 0) rec.clinkerDepoTon = depo;
        if (d?.siloLevelsPercent && typeof d.siloLevelsPercent === 'object') {
          rec.silos = d.siloLevelsPercent as Record<string, number>;
        }
      });
    });

    const days = Array.from(dayMap.values()).sort((a, b) =>
      toAscii(a.jalaliDate).localeCompare(toAscii(b.jalaliDate))
    );
    const realDaysInPeriod = days.length;

    // محاسبه SEC واقعی حرارتی و الکتریکی دوره فعال
    const gasCV = settings.gasCalorificValue;
    const mazutCV = settings.mazutCalorificValue;

    let totalClinker = 0;
    let totalCement = 0;
    let totalDispatch = 0;
    let dispatchDaysCount = 0;

    let totalGas = 0;
    let totalFuelOil = 0;
    let totalElecKwh = 0;

    let thermalWeightedSum = 0;
    let thermalWeight = 0;
    let elecWeightedSum = 0;
    let elecWeight = 0;

    let kilnRunSum = 0;
    let kilnStopSum = 0;
    let cementMillStopSum = 0;
    let rawMillStopSum = 0;
    let crusherStopSum = 0;
    let stopDaysCount = 0;
    let oeeSum = 0;
    let oeeDaysCount = 0;

    let thermalCusumMcal = 0;
    let hasThermalCusum = false;
    let elecCusumKwh = 0;
    let hasElecCusum = false;

    const deviatedDayList: DeviatedDaySummary[] = [];
    let thermalDeviatedDays = 0;
    let electricalDeviatedDays = 0;

    const factor = 1 + tolerancePct / 100;

    let latestClinkerDepoTon: number | null = null;
    let latestSilosRaw: Record<string, number> | null = null;
    let latestDate: string | null = null;

    days.forEach((d) => {
      totalClinker += d.clinker;
      totalCement += d.cement;
      totalGas += d.gasNm3;
      totalFuelOil += d.fuelOilLiter;
      totalElecKwh += d.elecKwh;

      if (d.hasDispatch) {
        totalDispatch += d.dispatchTon;
        dispatchDaysCount += 1;
      }
      if (d.clinkerDepoTon !== null) {
        latestClinkerDepoTon = d.clinkerDepoTon;
      }
      if (d.silos) {
        latestSilosRaw = d.silos;
      }
      latestDate = d.jalaliDate;

      // محاسبه SEC حرارتی روزانه (اگر سوخت و کلینکر وجود دارد یا مقدار ثبت‌شده داریم)
      const dayThermalSec =
        d.secThermal > 0
          ? d.secThermal
          : d.clinker > 0 && (d.gasNm3 > 0 || d.fuelOilLiter > 0)
          ? (d.gasNm3 * gasCV + d.fuelOilLiter * mazutCV) / (d.clinker * 1000)
          : 0;

      const dayElecSec =
        d.secElectrical > 0
          ? d.secElectrical
          : d.cement > 0 && d.elecKwh > 0
          ? d.elecKwh / d.cement
          : 0;

      if (dayThermalSec > 0 && dayThermalSec < 5000) {
        const w = d.clinker > 0 ? d.clinker : 1;
        thermalWeightedSum += dayThermalSec * w;
        thermalWeight += w;

        if (targetThermal !== null && targetThermal > 0 && d.clinker > 0) {
          // (kcal/kg - target) * clinker_ton = Mcal
          thermalCusumMcal += (dayThermalSec - targetThermal) * d.clinker;
          hasThermalCusum = true;
        }
      }

      if (dayElecSec > 0 && dayElecSec < 500) {
        const w = d.cement > 0 ? d.cement : 1;
        elecWeightedSum += dayElecSec * w;
        elecWeight += w;

        if (targetElectrical !== null && targetElectrical > 0 && d.cement > 0) {
          elecCusumKwh += (dayElecSec - targetElectrical) * d.cement;
          hasElecCusum = true;
        }
      }

      // بررسی انحراف روزانه نسبت به آستانه
      const tDev =
        targetThermal !== null && targetThermal > 0 && dayThermalSec > 0 && dayThermalSec > targetThermal * factor;
      const eDev =
        targetElectrical !== null && targetElectrical > 0 && dayElecSec > 0 && dayElecSec > targetElectrical * factor;

      if (tDev) thermalDeviatedDays += 1;
      if (eDev) electricalDeviatedDays += 1;

      if (tDev || eDev) {
        const tPct =
          targetThermal !== null && targetThermal > 0 && dayThermalSec > 0
            ? ((dayThermalSec - targetThermal) / targetThermal) * 100
            : null;
        const ePct =
          targetElectrical !== null && targetElectrical > 0 && dayElecSec > 0
            ? ((dayElecSec - targetElectrical) / targetElectrical) * 100
            : null;

        deviatedDayList.push({
          jalaliDate: d.jalaliDate,
          periodKey: d.periodKey,
          thermalActual: dayThermalSec > 0 ? dayThermalSec : null,
          thermalTarget: targetThermal,
          thermalPct: tPct,
          electricalActual: dayElecSec > 0 ? dayElecSec : null,
          electricalTarget: targetElectrical,
          electricalPct: ePct,
          worstPct: Math.max(tPct ?? -Infinity, ePct ?? -Infinity),
          kind: tDev && eDev ? 'both' : tDev ? 'thermal' : 'electrical',
          stopCause: d.stopCause || undefined,
          stopHours: d.kilnStopHours + d.cementMillStopHours + d.rawMillStopHours + d.crusherStopHours,
        });
      }

      // توقفات و OEE کوره
      if (d.hasStops) {
        stopDaysCount += 1;
        kilnRunSum += d.kilnRunHours;
        kilnStopSum += d.kilnStopHours;
        cementMillStopSum += d.cementMillStopHours;
        rawMillStopSum += d.rawMillStopHours;
        crusherStopSum += d.crusherStopHours;

        if (d.kilnRunHours > 0) {
          const avail = Math.min(100, (d.kilnRunHours / 24) * 100);
          // ظرفیت اسمی کوره: برگرفته از profile.json کارخانه
          const clinkerCapTpd = Number(orgProfile?.clinkerCapacityTpd ?? orgContext?.profile?.clinkerCapacityTpd ?? 0);
          if (clinkerCapTpd > 0 && d.clinker > 0) {
            const perf = Math.min(100, (d.clinker / d.kilnRunHours / (clinkerCapTpd / 24)) * 100);
            oeeSum += (avail * perf) / 100;
            oeeDaysCount += 1;
          }
        }
      }
    });

    // مقادیر نهایی SEC
    const actualSecThermal =
      thermalWeight > 0
        ? thermalWeightedSum / thermalWeight
        : totalClinker > 0 && (totalGas > 0 || totalFuelOil > 0)
        ? (totalGas * gasCV + totalFuelOil * mazutCV) / (totalClinker * 1000)
        : null;

    const actualSecElectrical =
      elecWeight > 0
        ? elecWeightedSum / elecWeight
        : totalCement > 0 && totalElecKwh > 0
        ? totalElecKwh / totalCement
        : null;

    const thermalDelta =
      actualSecThermal !== null && targetThermal !== null ? actualSecThermal - targetThermal : null;
    const thermalDeltaPct =
      thermalDelta !== null && targetThermal !== null && targetThermal > 0
        ? (thermalDelta / targetThermal) * 100
        : null;
    const thermalCriticalHigh = baselines?.critical_alert_thresholds?.thermal_high_kcal_kg ?? null;

    const thermalStatus: ExecutiveCommandData['kpis']['secThermal']['status'] =
      actualSecThermal === null || targetThermal === null
        ? 'no-data'
        : (thermalCriticalHigh !== null && actualSecThermal >= thermalCriticalHigh) ||
          (thermalDeltaPct !== null && thermalDeltaPct > tolerancePct)
        ? 'critical'
        : thermalDeltaPct !== null && thermalDeltaPct > 0
        ? 'warning'
        : 'good';

    const elecDelta =
      actualSecElectrical !== null && targetElectrical !== null ? actualSecElectrical - targetElectrical : null;
    const elecDeltaPct =
      elecDelta !== null && targetElectrical !== null && targetElectrical > 0
        ? (elecDelta / targetElectrical) * 100
        : null;
    const elecCriticalHigh = baselines?.critical_alert_thresholds?.electric_high_kwh_ton ?? null;

    const elecStatus: ExecutiveCommandData['kpis']['secElectrical']['status'] =
      actualSecElectrical === null || targetElectrical === null
        ? 'no-data'
        : (elecCriticalHigh !== null && actualSecElectrical >= elecCriticalHigh) ||
          (elecDeltaPct !== null && elecDeltaPct > tolerancePct)
        ? 'critical'
        : elecDeltaPct !== null && elecDeltaPct > 0
        ? 'warning'
        : 'good';

    // CUSUM وضعیت
    const elecCusumMwh = hasElecCusum ? elecCusumKwh / 1000 : null;
    const cusumHasData = hasThermalCusum || hasElecCusum;
    const activeDeviationsCount = deviatedDayList.length;
    const cusumStatus: ExecutiveCommandData['kpis']['cusum']['status'] = !cusumHasData
      ? 'no-data'
      : activeDeviationsCount >= 5
      ? 'critical'
      : activeDeviationsCount > 0 || (thermalCusumMcal > 0 && hasThermalCusum) || ((elecCusumMwh ?? 0) > 0)
      ? 'warning'
      : 'good';

    // آماده‌به‌کاری کوره و OEE
    const kilnTotalHours = kilnRunSum + kilnStopSum;
    const kilnAvailabilityPct = kilnTotalHours > 0 ? (kilnRunSum / kilnTotalHours) * 100 : null;
    const kilnAvailDelta =
      kilnAvailabilityPct !== null && kilnAvailabilityTarget !== null
        ? kilnAvailabilityPct - kilnAvailabilityTarget
        : null;
    const avgOeePct = oeeDaysCount > 0 ? oeeSum / oeeDaysCount : null;
    const kilnStatus: ExecutiveCommandData['kpis']['kilnOperations']['status'] =
      kilnAvailabilityPct === null
        ? 'no-data'
        : kilnAvailDelta !== null && kilnAvailDelta < -5
        ? 'critical'
        : kilnAvailDelta !== null && kilnAvailDelta < 0
        ? 'warning'
        : 'good';

    // دپو و تحویل
    const avgDailyDispatch = dispatchDaysCount > 0 ? totalDispatch / dispatchDaysCount : null;
    const runwayDays =
      latestClinkerDepoTon !== null && avgDailyDispatch !== null && avgDailyDispatch > 0
        ? Math.round(latestClinkerDepoTon / avgDailyDispatch)
        : null;
    const expectedDispatchTon =
      dailyDispatchTarget !== null && dispatchDaysCount > 0
        ? dailyDispatchTarget * dispatchDaysCount
        : null;
    const dispatchRealizationPct =
      expectedDispatchTon !== null && expectedDispatchTon > 0
        ? (totalDispatch / expectedDispatchTon) * 100
        : null;
    const depotDeltaTon =
      latestClinkerDepoTon !== null && minSafeDepot !== null ? latestClinkerDepoTon - minSafeDepot : null;
    const depotStatus: ExecutiveCommandData['kpis']['depotDispatch']['status'] =
      latestClinkerDepoTon === null && totalDispatch === 0
        ? 'no-data'
        : (depotDeltaTon !== null && depotDeltaTon < 0) || (runwayDays !== null && runwayDays < 7)
        ? 'critical'
        : (dispatchRealizationPct !== null && dispatchRealizationPct < 80) ||
          (runwayDays !== null && runwayDays < 14)
        ? 'warning'
        : 'good';

    // سیلوهای آخرین روز دارای داده
    const siloLabels: Array<{ key: string; label: string }> = [
      { key: 'rawMealSilo', label: 'سیلوی مواد خام' },
      { key: 'clinkerMainSilo', label: 'سیلوی اصلی کلینکر' },
      { key: 'cementSilo1', label: 'سیلوی سیمان ۱' },
      { key: 'cementSilo2', label: 'سیلوی سیمان ۲' },
    ];
    const silos: SiloLevelSummary[] = latestSilosRaw
      ? siloLabels
          .filter((s) => typeof latestSilosRaw?.[s.key] === 'number')
          .map((s) => {
            const pct = Number(latestSilosRaw?.[s.key] ?? 0);
            const status: SiloLevelSummary['status'] =
              pct >= siloHighThresh
                ? 'critical-high'
                : pct <= siloLowThresh
                ? 'critical-low'
                : pct >= siloHighThresh - 8 || pct <= siloLowThresh + 8
                ? 'warning'
                : 'normal';
            return { key: s.key, label: s.label, percent: pct, status };
          })
      : [];

    // مرتب‌سازی انحرافات برتر
    const topDeviatedDays = [...deviatedDayList]
      .sort((a, b) => b.worstPct - a.worstPct)
      .slice(0, 4);

    // پروژه‌ها، اهداف و طرح‌های اقدام
    const projList: any[] = Array.isArray(energyProjects?.projects) ? energyProjects.projects : [];
    const oppList: any[] = Array.isArray(energyProjects?.opportunities) ? energyProjects.opportunities : [];
    const tgtList: any[] = Array.isArray(energyProjects?.targetsCascade) ? energyProjects.targetsCascade : [];
    const apList: any[] = Array.isArray(actionPlans?.actionPlans) ? actionPlans.actionPlans : [];

    const hasProjectsData = projList.length > 0 || oppList.length > 0 || tgtList.length > 0 || apList.length > 0;

    const statusBreakdown: ProjectStatusBreakdown = {
      completed: 0,
      inProgress: 0,
      delayed: 0,
      underReview: 0,
    };

    const allProjects: ProjectSummaryItem[] = projList.map((p) => {
      const statusText = String(p?.status || '');
      const pct = Number(p?.progressPct) || 0;
      if (statusText.includes('پایان‌یافته') || pct >= 100) {
        statusBreakdown.completed += 1;
      } else if (statusText.includes('معوق') || statusText.includes('تأخیر') || statusText.includes('تاخیر')) {
        statusBreakdown.delayed += 1;
      } else if (statusText.includes('بررسی') || statusText.includes('تعلیق') || statusText.includes('در انتظار')) {
        statusBreakdown.underReview += 1;
      } else {
        statusBreakdown.inProgress += 1;
      }

      return {
        id: String(p?.id || ''),
        title: String(p?.title || ''),
        department: String(p?.department || ''),
        priority: String(p?.priority || 'متوسط'),
        status: statusText,
        phase: String(p?.phase || ''),
        progressPct: pct,
        capexBudget: Number(p?.capexBudgetMillionRials) || 0,
        capexSpent: Number(p?.capexSpentMillionRials) || 0,
        projectManager: p?.projectManager ? String(p.projectManager) : undefined,
        plannedEndDate: p?.plannedEndDate ? String(p.plannedEndDate) : undefined,
      };
    });

    const completedProjectsCount = statusBreakdown.completed;
    const activeProjectsCount = Math.max(0, projList.length - completedProjectsCount);
    const avgProgressPct =
      projList.length > 0
        ? projList.reduce((acc, p) => acc + (Number(p?.progressPct) || 0), 0) / projList.length
        : null;
    const totalCapexBudgetMR =
      projList.length > 0
        ? projList.reduce((acc, p) => acc + (Number(p?.capexBudgetMillionRials) || 0), 0)
        : null;
    const totalCapexSpentMR =
      projList.length > 0
        ? projList.reduce((acc, p) => acc + (Number(p?.capexSpentMillionRials) || 0), 0)
        : null;
    const capexBurnPct =
      totalCapexBudgetMR !== null && totalCapexBudgetMR > 0 && totalCapexSpentMR !== null
        ? (totalCapexSpentMR / totalCapexBudgetMR) * 100
        : null;
    const totalAnnualSavingMR =
      typeof energyProjects?.summary?.totalAnnualFinancialSavingMillionRials === 'number'
        ? energyProjects.summary.totalAnnualFinancialSavingMillionRials
        : null;

    const topProjects: ProjectSummaryItem[] = [...allProjects]
      .sort((a, b) => {
        const score = (p: ProjectSummaryItem) => {
          if (p.priority.includes('فوق بحرانی')) return 3;
          if (p.priority.includes('بالا')) return 2;
          return 1;
        };
        const diff = score(b) - score(a);
        if (diff !== 0) return diff;
        return a.progressPct - b.progressPct;
      })
      .slice(0, 4);

    const cascadedTargets: CascadedTargetSummary[] = tgtList.map((t) => ({
      id: String(t?.id || ''),
      department: String(t?.department || ''),
      targetSeu: String(t?.targetSeu || ''),
      kpiTitle: String(t?.kpiTitle || ''),
      baselineValue: Number(t?.baselineValue) || 0,
      targetValue: Number(t?.targetValue) || 0,
      unit: String(t?.targetUnit || t?.baselineUnit || ''),
      expectedSavingPct: Number(t?.expectedSavingPct) || 0,
      deadline: String(t?.deadline || ''),
      responsible: String(t?.responsible || ''),
    }));

    const buildComparisonItem = (
      id: string,
      label: string,
      shortLabel: string,
      actual: number | null,
      target: number | null,
      unit: string,
      lowerIsBetter: boolean
    ): TargetVsActualItem => {
      const hasBoth = actual !== null && target !== null && target > 0;
      const actualPctOfTarget = hasBoth ? (actual / target) * 100 : null;
      const deviationPct = hasBoth ? ((actual - target) / target) * 100 : null;
      const isFavorable =
        deviationPct === null ? null : lowerIsBetter ? deviationPct <= 0 : deviationPct >= 0;
      return {
        id,
        label,
        shortLabel,
        actual,
        target,
        unit,
        actualPctOfTarget,
        deviationPct,
        lowerIsBetter,
        isFavorable,
      };
    };

    const targetsComparisonItems: TargetVsActualItem[] = [
      buildComparisonItem(
        'sec-thermal',
        'مصرف ویژه حرارتی کوره',
        'SEC حرارتی',
        actualSecThermal,
        targetThermal,
        baselines?.units?.thermal || 'kcal/kg.cl',
        true
      ),
      buildComparisonItem(
        'sec-electrical',
        'مصرف ویژه الکتریکی کارخانه',
        'SEC الکتریکی',
        actualSecElectrical,
        targetElectrical,
        baselines?.units?.electric || 'kWh/t',
        true
      ),
      buildComparisonItem(
        'kiln-avail',
        'آماده‌به‌کاری خط پخت',
        'آماده‌به‌کاری کوره',
        kilnAvailabilityPct,
        kilnAvailabilityTarget,
        '٪',
        false
      ),
      buildComparisonItem(
        'daily-dispatch',
        'میانگین تحویل روزانه سیمان',
        'تحویل روزانه',
        avgDailyDispatch,
        dailyDispatchTarget,
        'تن/روز',
        false
      ),
    ];

    const targetsComparisonHasData = targetsComparisonItems.some(
      (item) => item.actual !== null && item.target !== null
    );

    const actionPlansAvgProgressPct =
      apList.length > 0
        ? apList.reduce((acc, p) => acc + (Number(p?.progressPct) || 0), 0) / apList.length
        : null;

    // الزامات قانونی و ریسک‌های بحرانی SWOT
    const legalArr: any[] = Array.isArray(legalRequirements) ? legalRequirements : [];
    let compliantCount = 0;
    let monitoringCount = 0;
    let inProgressCount = 0;
    let nonCompliantCount = 0;
    let maxRpn: number | null = null;

    const criticalLegalItems: LegalHighlightItem[] = [];
    legalArr.forEach((item, idx) => {
      const st = classifyLegalStatus(String(item?.complianceStatus || ''));
      if (st === 'compliant') compliantCount += 1;
      else if (st === 'monitoring') monitoringCount += 1;
      else if (st === 'in-progress') inProgressCount += 1;
      else nonCompliantCount += 1;

      const rpnVal = Number(item?.rpn) || (Number(item?.severity) || 0) * (Number(item?.probability) || 0);
      if (rpnVal > 0) {
        maxRpn = maxRpn === null ? rpnVal : Math.max(maxRpn, rpnVal);
      }

      if (st === 'non-compliant' || rpnVal >= 12) {
        criticalLegalItems.push({
          key: String(item?.row ?? item?.id ?? idx),
          reference: String(item?.reference || item?.title || 'الزام قانونی'),
          category: String(item?.category || ''),
          complianceStatus: String(item?.complianceStatus || ''),
          responsible: String(item?.responsible || ''),
          rpn: rpnVal,
          riskText: String(item?.nonComplianceRisk || ''),
        });
      }
    });

    criticalLegalItems.sort((a, b) => {
      const aNon = classifyLegalStatus(a.complianceStatus) === 'non-compliant' ? 1 : 0;
      const bNon = classifyLegalStatus(b.complianceStatus) === 'non-compliant' ? 1 : 0;
      if (bNon !== aNon) return bNon - aNon;
      return b.rpn - a.rpn;
    });

    const complianceRatioPct =
      legalArr.length > 0 ? ((compliantCount + monitoringCount) / legalArr.length) * 100 : null;

    const weaknessesArr: any[] = Array.isArray(orgContext?.swotAnalysis?.internalWeaknesses)
      ? orgContext.swotAnalysis.internalWeaknesses
      : [];
    const threatsArr: any[] = Array.isArray(orgContext?.swotAnalysis?.externalThreats)
      ? orgContext.swotAnalysis.externalThreats
      : [];

    const topThreats: ThreatHighlightItem[] = [...threatsArr]
      .filter((t) => Number(t?.score) >= 4 || Number(t?.weightedScore) >= 0.17)
      .sort((a, b) => (Number(b?.weightedScore) || 0) - (Number(a?.weightedScore) || 0))
      .slice(0, 3)
      .map((t) => ({
        code: String(t?.code || ''),
        description: String(t?.description || ''),
        score: Number(t?.score) || 0,
        weightedScore: Number(t?.weightedScore) || 0,
      }));

    // کمیته انرژی و آمادگی ممیزی
    const todayJalaliStr = formatJalaliToString(getTodayJalali());
    const actArr: any[] = Array.isArray(committeeActions) ? committeeActions : [];

    const actionItemsSummary: CommitteeActionSummary[] = actArr.map((a) => {
      const statusText = String(a?.status || '');
      const progressPct = Number(a?.progressPct) || 0;
      const isCompleted =
        statusText.includes('انجام‌شده') || statusText.includes('خاتمه') || progressPct >= 100;
      const delayDays = Number(a?.delayDays) || 0;
      const parsedDeadline = a?.deadline ? parseJalaliString(String(a.deadline)) : null;
      const normalizedDeadline = parsedDeadline ? formatJalaliToString(parsedDeadline) : '';
      const isOverdue =
        !isCompleted &&
        (delayDays > 0 || (normalizedDeadline !== '' && normalizedDeadline < todayJalaliStr));

      return {
        id: String(a?.id || ''),
        title: String(a?.title || ''),
        department: String(a?.department || ''),
        responsible: String(a?.responsible || ''),
        deadline: String(a?.deadline || ''),
        priority: String(a?.priority || ''),
        status: statusText,
        progressPct,
        isCompleted,
        isOverdue,
        delayDays,
      };
    });

    const completedActionsCount = actionItemsSummary.filter((a) => a.isCompleted).length;
    const openActionsCount = Math.max(0, actionItemsSummary.length - completedActionsCount);
    const criticalOpenCount = actionItemsSummary.filter(
      (a) => !a.isCompleted && a.priority.includes('بحرانی')
    ).length;
    const overdueActionsCount = actionItemsSummary.filter((a) => a.isOverdue).length;
    const realizationRatePct =
      actionItemsSummary.length > 0
        ? (completedActionsCount / actionItemsSummary.length) * 100
        : null;
    const avgActionsProgressPct =
      actionItemsSummary.length > 0
        ? actionItemsSummary.reduce((acc, a) => acc + a.progressPct, 0) / actionItemsSummary.length
        : null;

    const minArr: any[] = Array.isArray(committeeMinutes) ? committeeMinutes : [];
    const recentMinutes: CommitteeMinuteSummary[] = [...minArr]
      .sort((a, b) => {
        const da = parseJalaliString(String(a?.date || ''));
        const db = parseJalaliString(String(b?.date || ''));
        const sa = da ? formatJalaliToString(da) : '';
        const sb = db ? formatJalaliToString(db) : '';
        return sb.localeCompare(sa);
      })
      .map((m) => ({
        id: String(m?.id || ''),
        meetingNumber: String(m?.meetingNumber || ''),
        title: String(m?.title || ''),
        date: String(m?.date || ''),
        chairperson: String(m?.chairperson || ''),
        secretary: String(m?.secretary || ''),
        decisionsCount: Array.isArray(m?.decisions) ? m.decisions.length : 0,
        attendeesCount: Array.isArray(m?.attendees) ? m.attendees.length : 0,
      }));
    const latestMinute = recentMinutes.length > 0 ? recentMinutes[0] : null;

    // ساخت پویا و بدون هاردکد فهرست اقدامات اولویت‌دار
    const priorityActions: PriorityActionItem[] = [];

    const errorSources = sources.filter((s) => s.status === 'error');
    if (errorSources.length > 0) {
      priorityActions.push({
        id: 'data-errors',
        severity: 'critical',
        moduleLabel: 'سلامت داده',
        title: `بررسی و رفع خطای بارگذاری ${errorSources.length} فایل JSON`,
        evidence: errorSources.map((s) => s.label).slice(0, 2).join('، '),
        target: { mainTab: '01-executive-dashboard' },
        weight: 1000,
      });
    }

    criticalLegalItems.slice(0, 2).forEach((item) => {
      const isNonCompliant = classifyLegalStatus(item.complianceStatus) === 'non-compliant';
      priorityActions.push({
        id: `legal-${item.key}`,
        severity: isNonCompliant ? 'critical' : 'warning',
        moduleLabel: 'الزامات قانونی',
        title: item.reference,
        evidence: `${item.complianceStatus}${item.rpn > 0 ? ` · RPN ${item.rpn}` : ''}`,
        target: { mainTab: '02-organization-context', subTab: 'legal-requirements' },
        weight: (isNonCompliant ? 900 : 650) + item.rpn,
      });
    });

    if (activeDeviationsCount > 0) {
      const worst = topDeviatedDays[0];
      priorityActions.push({
        id: 'sec-deviations',
        severity: activeDeviationsCount >= 5 ? 'critical' : 'warning',
        moduleLabel: 'انحرافات SEC / CUSUM',
        title: `بررسی علل ${activeDeviationsCount} روز انحراف از خط مبنا در دوره فعال`,
        evidence: worst ? `بیشترین انحراف: +${worst.worstPct.toFixed(1)}% (${worst.jalaliDate})` : `آستانه ±${tolerancePct}%`,
        target: { mainTab: '04-energy-performance', subTab: 'deviations-events' },
        weight: 850 + activeDeviationsCount,
      });
    }

    const criticalSilos = silos.filter((s) => s.status === 'critical-high' || s.status === 'critical-low');
    if (depotDeltaTon !== null && depotDeltaTon < 0) {
      priorityActions.push({
        id: 'depot-low',
        severity: 'critical',
        moduleLabel: 'تاب‌آوری دپو',
        title: 'موجودی دپوی کلینکر پایین‌تر از حد ایمن است',
        evidence: `${Math.round(latestClinkerDepoTon ?? 0).toLocaleString('en-US')} / ${Math.round(minSafeDepot ?? 0).toLocaleString('en-US')} تن`,
        target: { mainTab: '02-5-operations', subTab: 'dispatch' },
        weight: 820,
      });
    } else if (criticalSilos.length > 0) {
      const firstSilo = criticalSilos[0];
      priorityActions.push({
        id: `silo-${firstSilo.key}`,
        severity: 'warning',
        moduleLabel: 'سیلوها و بارگیرخانه',
        title: `${firstSilo.label} در سطح بحرانی قرار دارد`,
        evidence: `${firstSilo.percent.toFixed(0)}%`,
        target: { mainTab: '02-5-operations', subTab: 'dispatch' },
        weight: 600,
      });
    }

    if (kilnAvailabilityPct !== null && kilnAvailabilityTarget !== null && kilnAvailabilityPct < kilnAvailabilityTarget) {
      priorityActions.push({
        id: 'kiln-avail',
        severity: kilnAvailabilityTarget - kilnAvailabilityPct >= 10 ? 'critical' : 'warning',
        moduleLabel: 'توقفات و کارکرد',
        title: 'آماده‌به‌کاری خط پخت پایین‌تر از هدف برنامه‌ریزی‌شده است',
        evidence: `${kilnAvailabilityPct.toFixed(1)}% در برابر هدف ${kilnAvailabilityTarget.toFixed(0)}%`,
        target: { mainTab: '02-5-operations', subTab: 'stops' },
        weight: 760,
      });
    }

    const criticalProject = topProjects.find(
      (p) => p.priority.includes('فوق بحرانی') && p.progressPct < 100
    );
    if (criticalProject) {
      priorityActions.push({
        id: `prj-${criticalProject.id}`,
        severity: 'warning',
        moduleLabel: 'پروژه‌های انرژی',
        title: criticalProject.title,
        evidence: `پیشرفت ${criticalProject.progressPct}% · ${criticalProject.phase}`,
        target: { mainTab: '06-energy-objectives-projects', subTab: 'tracker' },
        weight: 700,
      });
    }

    if (criticalOpenCount > 0) {
      priorityActions.push({
        id: 'committee-actions',
        severity: 'warning',
        moduleLabel: 'کمیته عالی انرژی',
        title: `پیگیری ${criticalOpenCount} مصوبه بحرانی باز کمیته انرژی`,
        evidence: `${openActionsCount} اقدام باز از ${actArr.length}`,
        target: { mainTab: '05-energy-committee', subTab: 'actions' },
        weight: 680,
      });
    }

    priorityActions.sort((a, b) => b.weight - a.weight);

    return {
      isLoading,
      periodLabel,
      activePeriodKeys,
      realDaysInPeriod,
      sources,
      healthySourcesCount: sources.filter((s) => s.status === 'ok').length,
      totalSourcesCount: sources.length,
      errorSources,

      audit: {
        userRole: settings.userRole,
        auditLockEnabled: settings.auditLockEnabled,
        isReadOnly,
        deviationThresholdPct: tolerancePct,
        maxDemandKw: settings.maxDemandKw,
      },

      kpis: {
        secThermal: {
          actual: actualSecThermal,
          target: targetThermal,
          delta: thermalDelta,
          deltaPct: thermalDeltaPct,
          criticalHigh: thermalCriticalHigh,
          unit: baselines?.units?.thermal || 'kcal/kg.cl',
          status: thermalStatus,
        },
        secElectrical: {
          actual: actualSecElectrical,
          target: targetElectrical,
          delta: elecDelta,
          deltaPct: elecDeltaPct,
          criticalHigh: elecCriticalHigh,
          unit: baselines?.units?.electric || 'kWh/t',
          status: elecStatus,
        },
        cusum: {
          hasData: cusumHasData,
          thermalCumulativeMcal: hasThermalCusum ? thermalCusumMcal : null,
          electricalCumulativeMwh: elecCusumMwh,
          activeDeviationsCount,
          thermalDeviatedDays,
          electricalDeviatedDays,
          tolerancePct,
          status: cusumStatus,
        },
        kilnOperations: {
          availabilityPct: kilnAvailabilityPct,
          availabilityTargetPct: kilnAvailabilityTarget,
          availabilityDeltaPct: kilnAvailDelta,
          avgOeePct,
          oeeDaysCount,
          status: kilnStatus,
        },
        depotDispatch: {
          latestClinkerDepoTon,
          minSafeStockTon: minSafeDepot,
          depotDeltaTon,
          runwayDays,
          totalDispatchTon: dispatchDaysCount > 0 ? totalDispatch : null,
          expectedDispatchTon,
          dispatchRealizationPct,
          status: depotStatus,
        },
      },

      operations: {
        hasData: realDaysInPeriod > 0,
        totalClinkerTon: realDaysInPeriod > 0 ? totalClinker : null,
        totalCementTon: realDaysInPeriod > 0 ? totalCement : null,
        totalDispatchTon: dispatchDaysCount > 0 ? totalDispatch : null,
        kilnStopHours: stopDaysCount > 0 ? kilnStopSum : null,
        cementMillStopHours: stopDaysCount > 0 ? cementMillStopSum : null,
        rawMillStopHours: stopDaysCount > 0 ? rawMillStopSum : null,
        crusherStopHours: stopDaysCount > 0 ? crusherStopSum : null,
        stopDaysCount,
        latestDate,
        silos,
      },

      deviations: {
        hasData: thermalWeight > 0 || elecWeight > 0,
        topDays: topDeviatedDays,
        totalAnalyzedDays: realDaysInPeriod,
        deviatedDaysCount: activeDeviationsCount,
        activeRevisionCode: enpiConfig?.targetRevisions?.[0]?.revisionCode || null,
      },

      targetsComparison: {
        hasData: targetsComparisonHasData,
        items: targetsComparisonItems,
        cascadedTargets,
      },

      projects: {
        hasData: hasProjectsData,
        opportunitiesCount: oppList.length,
        targetsCount: tgtList.length,
        totalProjectsCount: projList.length,
        activeProjectsCount,
        completedProjectsCount,
        avgProgressPct,
        totalCapexBudgetMR,
        totalCapexSpentMR,
        capexBurnPct,
        totalAnnualSavingMR,
        topProjects,
        allProjects,
        statusBreakdown,
        actionPlansCount: apList.length,
        actionPlansAvgProgressPct,
      },

      governance: {
        hasLegalData: legalArr.length > 0,
        legalTotalCount: legalArr.length,
        compliantCount,
        monitoringCount,
        inProgressCount,
        nonCompliantCount,
        complianceRatioPct,
        maxRpn,
        criticalLegalItems: criticalLegalItems.slice(0, 3),
        hasSwotData: weaknessesArr.length > 0 || threatsArr.length > 0,
        weaknessesCount: weaknessesArr.length,
        threatsCount: threatsArr.length,
        topThreats,
      },

      committee: {
        hasActionsData: actionItemsSummary.length > 0,
        totalActionsCount: actionItemsSummary.length,
        openActionsCount,
        completedActionsCount,
        criticalOpenCount,
        overdueActionsCount,
        realizationRatePct,
        avgActionsProgressPct,
        hasMinutesData: recentMinutes.length > 0,
        meetingsCount: recentMinutes.length,
        latestMeetingNumber: latestMinute?.meetingNumber || null,
        latestMeetingTitle: latestMinute?.title || null,
        latestMeetingDate: latestMinute?.date || null,
        latestMeetingChairperson: latestMinute?.chairperson || null,
        latestMeetingDecisionsCount: latestMinute?.decisionsCount ?? 0,
        recentMinutes,
        actionItemsSummary,
      },

      priorityActions: priorityActions.slice(0, 6),
      refreshAll,
    };
  }, [payload, sources, isLoading, periodCtx.activeCalendarKeys, periodCtx.activePeriodLabel, settings, isReadOnly, refreshAll]);
}
