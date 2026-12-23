import React, { useState, useEffect, useMemo, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  Factory,
  Download,
  RefreshCw,
  LayoutList,
  TrendingUp,
  Columns2,
  Target,
  History,
  Info,
  RotateCcw,
} from 'lucide-react';
import { toPersianDigits } from '../../../../utils/persianUtils';
import { useAppSettings } from '../../../../context/AppSettingsContext';
import {
  useEnpiConfig,
  resolveRevisionForDate,
  resolveRevisionForPeriodKeys,
  revisionTargetsToProductionTargets,
} from '../../../../services/enpiConfigService';
import { TargetEvaluationMode } from '../../../04-energy-performance/subtabs/enpis/enpiCalculations';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
} from '../../../../services/dataManifest';
import { DataErrorBanner, DataErrorItem } from '../../../../components/common/DataErrorBanner';
import {
  DailyProductionRecord,
  PeriodProductionData,
  TimeFilterMode,
  DepartmentFilterMode,
  DepartmentalTargetKpi,
  ProductionViewDisplayMode,
} from './types';
import { ProductionSummaryCards } from './components/ProductionSummaryCards';
import { ProductionSecTrendChart } from './components/ProductionSecTrendChart';
import { ProductionDailyTable } from './components/ProductionDailyTable';
import { ProductionEditModal } from './components/ProductionEditModal';
import { ProductionTargetsModal } from './components/ProductionTargetsModal';
import {
  JALALI_MONTHS,
  JALALI_SEASONS,
  JALALI_SEASONS_MAP,
  PeriodDataCoverage,
  formatPeriodKeyLabel,
  getPersianMonthNameByCode,
} from '../../../../services/calendar';
import { PeriodSelector } from '../../../../components/common/PeriodSelector';

interface ProductionManagementViewProps {
  externalPeriodKey?: string;
}

function getRawMonthDays(monthObj: any): any[] {
  if (!monthObj || typeof monthObj !== 'object') return [];
  if (Array.isArray(monthObj.days)) return monthObj.days;
  if (Array.isArray(monthObj.dailyRecords)) return monthObj.dailyRecords;
  return [];
}

export const ProductionManagementView: React.FC<ProductionManagementViewProps> = ({
  externalPeriodKey,
}) => {
  const { settings, isReadOnly } = useAppSettings();
  const {
    config: enpiConfig,
    activeRevision,
    revisions,
    isCustomized: isTargetsCustomized,
    createRevision,
    importArchiveJson,
    resetToDefaultFile,
  } = useEnpiConfig();

  const [targetEvalMode, setTargetEvalMode] = useState<TargetEvaluationMode>('historical');
  const [allData, setAllData] = useState<Record<string, any>>({});
  const [energyData, setEnergyData] = useState<Record<string, any>>({});
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [timeFilterMode, setTimeFilterMode] = useState<TimeFilterMode>('monthly');
  const [activeDept, setActiveDept] = useState<DepartmentFilterMode>('all');
  const [displayMode, setDisplayMode] = useState<ProductionViewDisplayMode>('both');
  const [selectedSeasonYear, setSelectedSeasonYear] = useState<string>('');
  const [selectedSeason, setSelectedSeason] = useState<string>('spring');
  const [selectedYearOnly, setSelectedYearOnly] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [editingRow, setEditingRow] = useState<DailyProductionRecord | null>(null);
  const [isTargetsModalOpen, setIsTargetsModalOpen] = useState<boolean>(false);

  const SEASONS_CONFIG = JALALI_SEASONS_MAP;

  const [loadErrors, setLoadErrors] = useState<DataErrorItem[]>([]);
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    const force = reloadTick > 0;

    const fetchData = async () => {
      setIsLoading(true);
      const nextErrors: DataErrorItem[] = [];
      try {
        // ۱. بارگذاری گزارش تولید روزانه
        let loadedProd: Record<string, any> = {};
        if (!force) {
          const savedProd = localStorage.getItem('cement_production_logs');
          if (savedProd) {
            try {
              loadedProd = JSON.parse(savedProd);
            } catch {
              localStorage.removeItem('cement_production_logs');
            }
          }
        }
        if (!loadedProd || Object.keys(loadedProd).length === 0) {
          try {
            loadedProd = await fetchPublicJson<Record<string, any>>(
              DATA_MANIFEST.operationsLogs.productionReport,
              { forceRefresh: force }
            );
          } catch (err) {
            nextErrors.push({
              filePath: DATA_MANIFEST.operationsLogs.productionReport,
              message: formatDataLoadError(DATA_MANIFEST.operationsLogs.productionReport, err),
            });
          }
        }

        // ۲. بارگذاری لاگ مصرف انرژی تفکیکی پست‌های ۱ تا ۵
        let loadedEnergy: Record<string, any> = {};
        if (!force) {
          const savedEnergy = localStorage.getItem('cement_energy_logs');
          if (savedEnergy) {
            try {
              loadedEnergy = JSON.parse(savedEnergy);
            } catch {
              localStorage.removeItem('cement_energy_logs');
            }
          }
        }
        if (!loadedEnergy || Object.keys(loadedEnergy).length === 0) {
          try {
            loadedEnergy = await fetchPublicJson<Record<string, any>>(
              DATA_MANIFEST.operationsLogs.energyConsumption,
              { forceRefresh: force }
            );
          } catch (err) {
            nextErrors.push({
              filePath: DATA_MANIFEST.operationsLogs.energyConsumption,
              message: formatDataLoadError(DATA_MANIFEST.operationsLogs.energyConsumption, err),
            });
          }
        }

        if (!mounted) return;
        setLoadErrors(nextErrors);

        if (loadedEnergy && Object.keys(loadedEnergy).length > 0) {
          setEnergyData(loadedEnergy);
        }

        if (loadedProd && Object.keys(loadedProd).length > 0) {
          setAllData(loadedProd);
          try {
            localStorage.setItem('cement_production_logs', JSON.stringify(loadedProd));
          } catch {
            // ignore quota
          }

          const validKeys = Object.keys(loadedProd)
            .filter((k) => getRawMonthDays(loadedProd[k]).length > 0)
            .sort();
          const latestKey = validKeys[validKeys.length - 1] || Object.keys(loadedProd).sort().pop() || '';
          if (latestKey) {
            setSelectedPeriod(latestKey);
            const [initialYear, initialMonth] = latestKey.split('_');
            setSelectedSeasonYear(initialYear);
            setSelectedYearOnly(initialYear);
            const matchedSeason =
              JALALI_SEASONS.find((s) => s.months.includes(initialMonth))?.id || 'spring';
            setSelectedSeason(matchedSeason);
          }
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    void fetchData();
    return () => {
      mounted = false;
    };
  }, [reloadTick]);

  // نقشه پوشش داده‌های واقعی برای هر کلید ماه (YYYY_MM)
  const periodCoverage = useMemo<Record<string, PeriodDataCoverage>>(() => {
    const cov: Record<string, PeriodDataCoverage> = {};
    Object.keys(allData).forEach((key) => {
      const days = getRawMonthDays(allData[key]);
      cov[key] = {
        recordCount: days.length,
        hasData: days.length > 0,
      };
    });
    return cov;
  }, [allData]);

  // آخرین دوره ماهانه دارای داده واقعی
  const latestValidPeriod = useMemo<string>(() => {
    const validKeys = Object.keys(periodCoverage)
      .filter((k) => periodCoverage[k].hasData)
      .sort();
    return validKeys.length > 0 ? validKeys[validKeys.length - 1] : '';
  }, [periodCoverage]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    Object.keys(allData).forEach((key) => {
      const parts = key.split('_');
      if (parts[0]) years.add(parts[0]);
    });
    return Array.from(years).sort();
  }, [allData]);

  useEffect(() => {
    if (externalPeriodKey && allData[externalPeriodKey]) {
      setSelectedPeriod(externalPeriodKey);
      setTimeFilterMode('monthly');
      const [yearPart, monthPart] = externalPeriodKey.split('_');
      setSelectedSeasonYear(yearPart);
      setSelectedYearOnly(yearPart);
      const matchedSeason = JALALI_SEASONS.find((s) => s.months.includes(monthPart))?.id;
      if (matchedSeason) setSelectedSeason(matchedSeason);
    }
  }, [externalPeriodKey, allData]);

  // کلیدهای تقویمی بازه انتخاب‌شده (صرف‌نظر از وجود یا عدم وجود داده — جهت انتخاب نسخه هدف تاریخی معتبر همان بازه)
  const selectedCalendarKeys = useMemo<string[]>(() => {
    if (timeFilterMode === 'monthly') {
      return selectedPeriod ? [selectedPeriod] : [];
    }
    if (timeFilterMode === 'seasonal') {
      const seasonMonths = SEASONS_CONFIG[selectedSeason as keyof typeof SEASONS_CONFIG]?.months || [];
      return selectedSeasonYear ? seasonMonths.map((m) => `${selectedSeasonYear}_${m}`) : [];
    }
    return selectedYearOnly ? JALALI_MONTHS.map((m) => `${selectedYearOnly}_${m.code}`) : [];
  }, [timeFilterMode, selectedPeriod, selectedSeasonYear, selectedSeason, selectedYearOnly, SEASONS_CONFIG]);

  // کلیدهای دارای داده واقعی در بازه انتخاب‌شده — مطلقاً بدون Fallback به بازه‌های دیگر در حالت خالی!
  const activePeriodKeys = useMemo<string[]>(() => {
    return selectedCalendarKeys.filter((k) => periodCoverage[k]?.hasData);
  }, [selectedCalendarKeys, periodCoverage]);

  // تعیین نسخه هدف مرجع بر اساس انتخاب کاربر (هدف معتبر همان دوره یا هدف فعال فعلی)
  const evaluatedRevision = useMemo(
    () =>
      resolveRevisionForPeriodKeys(
        enpiConfig,
        activePeriodKeys.length > 0 ? activePeriodKeys : selectedCalendarKeys,
        targetEvalMode
      ),
    [enpiConfig, activePeriodKeys, selectedCalendarKeys, targetEvalMode]
  );

  const targets = useMemo(
    () => revisionTargetsToProductionTargets(evaluatedRevision.targets),
    [evaluatedRevision]
  );

  const resolveTargetsForDate = useCallback(
    (jalaliDate: string) =>
      revisionTargetsToProductionTargets(
        resolveRevisionForDate(enpiConfig, jalaliDate, targetEvalMode).targets
      ),
    [enpiConfig, targetEvalMode]
  );

  const handleSelectMonthly = useCallback((periodKey: string) => {
    setSelectedPeriod(periodKey);
    setTimeFilterMode('monthly');
    const [yr, mo] = periodKey.split('_');
    if (yr) {
      setSelectedSeasonYear(yr);
      setSelectedYearOnly(yr);
    }
    const matchedSeason = JALALI_SEASONS.find((s) => s.months.includes(mo))?.id;
    if (matchedSeason) setSelectedSeason(matchedSeason);
  }, []);

  const handleSelectSeasonal = useCallback((year: string, seasonId: string) => {
    setSelectedSeasonYear(year);
    setSelectedSeason(seasonId);
    setSelectedYearOnly(year);
    setTimeFilterMode('seasonal');
  }, []);

  const handleSelectYearly = useCallback((year: string) => {
    setSelectedYearOnly(year);
    setSelectedSeasonYear(year);
    setTimeFilterMode('yearly');
  }, []);

  const handleJumpToLatest = useCallback(() => {
    if (!latestValidPeriod) return;
    handleSelectMonthly(latestValidPeriod);
  }, [latestValidPeriod, handleSelectMonthly]);

  const currentPeriodData = useMemo<PeriodProductionData>(() => {
    const calcDeptKpi = (
      id: DepartmentalTargetKpi['id'],
      title: string,
      unit: string,
      actual: number,
      target: number,
      prodTon: number,
      energyUsed: number
    ): DepartmentalTargetKpi => {
      const hasVal = actual > 0 && target > 0;
      const varianceValue = hasVal ? actual - target : 0;
      const variancePct = hasVal ? (varianceValue / target) * 100 : 0;
      return {
        id,
        title,
        unit,
        actualValue: Number(actual.toFixed(2)),
        targetValue: target,
        varianceValue: Number(varianceValue.toFixed(2)),
        variancePct: Number(variancePct.toFixed(1)),
        isCompliant: hasVal && actual <= target,
        totalProductionTon: prodTon,
        totalEnergyUsed: energyUsed,
      };
    };

    // محاسبه عنوان خوانای دوره انتخابی حتی برای بازه‌های بدون داده
    let periodTitle = '';
    let resolvedYear = 0;
    let resolvedMonth = 0;
    let resolvedMonthName = '';

    if (timeFilterMode === 'monthly') {
      const [yrStr, moStr] = (selectedPeriod || '').split('_');
      resolvedYear = yrStr ? parseInt(yrStr, 10) : 0;
      resolvedMonth = moStr ? parseInt(moStr, 10) : 0;
      resolvedMonthName =
        allData[selectedPeriod]?.monthName || (moStr ? getPersianMonthNameByCode(moStr) : '');
      periodTitle = selectedPeriod ? formatPeriodKeyLabel(selectedPeriod) : 'دوره انتخابی';
    } else if (timeFilterMode === 'seasonal') {
      resolvedYear = selectedSeasonYear ? parseInt(selectedSeasonYear, 10) : 0;
      const seasonLabel = SEASONS_CONFIG[selectedSeason as keyof typeof SEASONS_CONFIG]?.label || 'فصل';
      periodTitle = `فصل ${seasonLabel} ${toPersianDigits(selectedSeasonYear || '')}`;
    } else {
      resolvedYear = selectedYearOnly ? parseInt(selectedYearOnly, 10) : 0;
      periodTitle = `سال مالی ${toPersianDigits(selectedYearOnly || '')}`;
    }

    const firstMetaKey = activePeriodKeys[0];
    const plantName =
      (firstMetaKey && allData[firstMetaKey]?.plantName) ||
      (latestValidPeriod && allData[latestValidPeriod]?.plantName) ||
      'کارخانه سیمان کیاسر';

    const aggregatedRecords: DailyProductionRecord[] = [];
    let sumClinker = 0;
    let sumCement = 0;
    let sumFeed = 0;
    let sumCrusher = 0;
    let sumRawMeal = 0;

    let sumCrusherKwh = 0;
    let sumRawMillKwh = 0;
    let sumKilnKwh = 0;
    let sumCementMillKwh = 0;

    const secThermValues: number[] = [];
    const secElecValues: number[] = [];

    activePeriodKeys.forEach((key) => {
      const monthObj = allData[key];
      const energyMonthObj = energyData[key];
      if (!monthObj) return;

      const rawDays: any[] = getRawMonthDays(monthObj);
      const energyDays: any[] = Array.isArray(energyMonthObj?.days) ? energyMonthObj.days : [];

      const energyByDay = new Map<number, any>();
      energyDays.forEach((ed) => {
        if (ed.dayNumber) energyByDay.set(ed.dayNumber, ed);
      });

      rawDays.forEach((raw: any, idx: number) => {
        const dayNum = raw.dayNumber || idx + 1;
        const prod = raw.productionTon || {};
        const mats = raw.rawMaterialsConsumptionTon || {};
        const spec = raw.specificEnergy || {};
        const eDay = energyByDay.get(dayNum);
        const elec = eDay?.electricityKwh || {};

        const kilnFeed = Number(raw.kilnFeedTon ?? prod.kilnFeed ?? 0);
        const clinker = Number(raw.clinkerTon ?? prod.clinker ?? 0);
        const cement = Number(raw.totalCementTon ?? prod.cement ?? 0);
        const cement2 = Number(raw.cementType2Ton ?? (cement > 0 ? Math.round(cement * 0.7) : 0));
        const cementPuzz = Number(
          raw.cementPuzzolanicTon ?? (cement > 0 ? Math.round(cement * 0.3) : 0)
        );
        const crusher = Number(prod.crusher ?? 0);
        const rawMeal = Number(prod.rawMeal ?? 0);
        const dispatch = Number(prod.cementDispatch ?? 0);

        const crusherClay = Number(mats.crusherClay ?? 0);
        const rawMillLimestone = Number(mats.rawMillLimestone ?? 0);
        const rawMillClay = Number(mats.rawMillClay ?? 0);
        const gypsum = Number(mats.gypsum ?? 0);

        const crusherKwh = Math.max(
          0,
          Number(elec.substation1_Crusher ?? 0) + Number(elec.crusherMotor ?? 0)
        );
        const rawMillKwh = Math.max(
          0,
          Number(elec.substation2_RawMill ?? 0) +
            Number(elec.rawMillMainMotor ?? 0) +
            Number(elec.rawMillFanMotor ?? 0)
        );
        const kilnKwh = Math.max(
          0,
          Number(elec.substation3_Kiln ?? 0) +
            Number(elec.kilnMainDrive ?? 0) +
            Number(elec.kilnIdFan ?? 0) +
            Number(elec.baghouseMotor ?? 0) +
            Number(elec.substation4_EP ?? 0) +
            Number(elec.epFanMotor ?? 0)
        );
        const cementMillKwh = Math.max(
          0,
          Number(elec.substation5_CementMill ?? 0) +
            Number(elec.cementMill1Motor ?? 0) +
            Number(elec.cementMill2Motor ?? 0) +
            Number(elec.cementMillFan ?? 0)
        );

        const crusherSec = crusher > 0 && crusherKwh > 0 ? crusherKwh / crusher : 0;
        const rawMillSec = rawMeal > 0 && rawMillKwh > 0 ? rawMillKwh / rawMeal : 0;
        const kilnElecSec = clinker > 0 && kilnKwh > 0 ? kilnKwh / clinker : 0;
        const cementMillSec = cement > 0 && cementMillKwh > 0 ? cementMillKwh / cement : 0;

        const secTherm = Number(raw.secThermalKcalKg ?? spec.secThermalKcalKg ?? 0);
        const secElec = Number(raw.secElectricalKwhTon ?? spec.secElectricKwhTon ?? 0);

        const gas =
          raw.fuelGasM3 ??
          (secTherm > 0 && clinker > 0 && settings.gasCalorificValue > 0
            ? Math.round((clinker * 1000 * secTherm) / (settings.gasCalorificValue * 1000))
            : 0);
        const kilnEff =
          raw.kilnEfficiencyPct ?? (clinker > 0 ? Math.min(99, Math.round((clinker / 2000) * 100)) : 0);
        const millEff =
          raw.cementMillEfficiencyPct ??
          (cement > 0 ? Math.min(98, Math.round((cement / 2200) * 100)) : 0);

        let note = raw.notes;
        if (!note && (crusher > 0 || rawMeal > 0)) {
          note = `سنگ‌شکن: ${toPersianDigits(crusher.toFixed(1))} تن | تحویل: ${toPersianDigits(
            dispatch.toFixed(1)
          )} تن`;
        }

        aggregatedRecords.push({
          dayNumber: dayNum,
          jalaliDate: raw.jalaliDate || '',
          crusherTon: Number(crusher.toFixed(1)),
          rawMealTon: Number(rawMeal.toFixed(1)),
          kilnFeedTon: Number(kilnFeed.toFixed(1)),
          clinkerTon: Number(clinker.toFixed(1)),
          cementType2Ton: Number(cement2.toFixed(1)),
          cementPuzzolanicTon: Number(cementPuzz.toFixed(1)),
          totalCementTon: Number(cement.toFixed(1)),
          dispatchTon: Number(dispatch.toFixed(1)),
          crusherClayTon: Number(crusherClay.toFixed(1)),
          rawMillLimestoneTon: Number(rawMillLimestone.toFixed(1)),
          rawMillClayTon: Number(rawMillClay.toFixed(1)),
          gypsumTon: Number(gypsum.toFixed(1)),
          crusherKwh,
          rawMillKwh,
          kilnKwh,
          cementMillKwh,
          crusherSecKwhTon: Number(crusherSec.toFixed(2)),
          rawMillSecKwhTon: Number(rawMillSec.toFixed(2)),
          kilnElecSecKwhTon: Number(kilnElecSec.toFixed(2)),
          cementMillSecKwhTon: Number(cementMillSec.toFixed(2)),
          fuelGasM3: gas,
          secThermalKcalKg: Number(secTherm.toFixed(1)),
          secElectricalKwhTon: Number(secElec.toFixed(1)),
          kilnEfficiencyPct: kilnEff,
          cementMillEfficiencyPct: millEff,
          notes: note,
        });

        sumClinker += clinker;
        sumCement += cement;
        sumFeed += kilnFeed;
        sumCrusher += crusher;
        sumRawMeal += rawMeal;

        sumCrusherKwh += crusherKwh;
        sumRawMillKwh += rawMillKwh;
        sumKilnKwh += kilnKwh;
        sumCementMillKwh += cementMillKwh;

        if (secTherm > 0) secThermValues.push(secTherm);
        if (secElec > 0) secElecValues.push(secElec);
      });
    });

    // در صورت عدم وجود هیچ رکورد واقعی در بازه انتخابی، تمام مقادیر به صورت صریح صفر و بدون Fallback بازگردانده می‌شوند
    const hasData = aggregatedRecords.length > 0;
    const operatingDays = hasData
      ? aggregatedRecords.filter((r) => r.clinkerTon > 0 || r.totalCementTon > 0).length
      : 0;
    const avgDivisor = operatingDays > 0 ? operatingDays : aggregatedRecords.length;
    const avgClinker = hasData && avgDivisor > 0 ? sumClinker / avgDivisor : 0;
    const avgCement = hasData && avgDivisor > 0 ? sumCement / avgDivisor : 0;
    const avgSecTherm =
      hasData && secThermValues.length > 0
        ? secThermValues.reduce((a, b) => a + b, 0) / secThermValues.length
        : 0;
    const avgSecElec =
      hasData && secElecValues.length > 0
        ? secElecValues.reduce((a, b) => a + b, 0) / secElecValues.length
        : 0;

    const actualCrusherSec =
      hasData && sumCrusher > 0 && sumCrusherKwh > 0 ? sumCrusherKwh / sumCrusher : 0;
    const actualRawMillSec =
      hasData && sumRawMeal > 0 && sumRawMillKwh > 0 ? sumRawMillKwh / sumRawMeal : 0;
    const actualKilnElecSec =
      hasData && sumClinker > 0 && sumKilnKwh > 0 ? sumKilnKwh / sumClinker : 0;
    const actualCementMillSec =
      hasData && sumCement > 0 && sumCementMillKwh > 0 ? sumCementMillKwh / sumCement : 0;

    const departmentalKpis: DepartmentalTargetKpi[] = [
      calcDeptKpi(
        'crusher',
        'سنگ‌شکن - کل واحد',
        'kWh/t',
        actualCrusherSec,
        targets.crusher,
        hasData ? sumCrusher : 0,
        hasData ? sumCrusherKwh : 0
      ),
      calcDeptKpi(
        'rawMill',
        'آسیاب مواد خام - کل واحد',
        'kWh/t',
        actualRawMillSec,
        targets.rawMill,
        hasData ? sumRawMeal : 0,
        hasData ? sumRawMillKwh : 0
      ),
      calcDeptKpi(
        'kilnElec',
        'پخت - برق کل واحد',
        'kWh/t',
        actualKilnElecSec,
        targets.kilnElec,
        hasData ? sumClinker : 0,
        hasData ? sumKilnKwh : 0
      ),
      calcDeptKpi(
        'cementMill',
        'آسیاب سیمان - کل واحد',
        'kWh/t',
        actualCementMillSec,
        targets.cementMill,
        hasData ? sumCement : 0,
        hasData ? sumCementMillKwh : 0
      ),
      calcDeptKpi(
        'kilnThermal',
        'پخت - انرژی حرارتی',
        'kcal/kg',
        avgSecTherm,
        targets.kilnThermal,
        hasData ? sumClinker : 0,
        0
      ),
    ];

    const validKilnEff = hasData ? aggregatedRecords.filter((r) => r.kilnEfficiencyPct > 0) : [];
    const avgKilnEff =
      validKilnEff.length > 0
        ? validKilnEff.reduce((s, r) => s + r.kilnEfficiencyPct, 0) / validKilnEff.length
        : 0;

    const validMillEff = hasData
      ? aggregatedRecords.filter((r) => r.cementMillEfficiencyPct > 0)
      : [];
    const avgMillEff =
      validMillEff.length > 0
        ? validMillEff.reduce((s, r) => s + r.cementMillEfficiencyPct, 0) / validMillEff.length
        : 0;

    return {
      period: periodTitle,
      year: resolvedYear,
      month: resolvedMonth,
      monthName: resolvedMonthName,
      plantName,
      summary: {
        hasData,
        recordedDaysCount: aggregatedRecords.length,
        totalClinkerTon: hasData ? Number(sumClinker.toFixed(1)) : 0,
        totalCementTon: hasData ? Number(sumCement.toFixed(1)) : 0,
        totalKilnFeedTon: hasData ? Number(sumFeed.toFixed(1)) : 0,
        totalCrusherTon: hasData ? Number(sumCrusher.toFixed(1)) : 0,
        totalRawMealTon: hasData ? Number(sumRawMeal.toFixed(1)) : 0,
        avgClinkerPerDay: hasData ? Number(avgClinker.toFixed(1)) : 0,
        avgCementPerDay: hasData ? Number(avgCement.toFixed(1)) : 0,
        avgSecThermalKcalKg: hasData ? Number(avgSecTherm.toFixed(1)) : 0,
        avgSecElectricalKwhTon: hasData ? Number(avgSecElec.toFixed(1)) : 0,
        operatingDays,
        feedToClinkerFactor: hasData && sumClinker > 0 ? Number((sumFeed / sumClinker).toFixed(2)) : 0,
        clinkerToCementFactor:
          hasData && sumCement > 0 ? Number((sumClinker / sumCement).toFixed(3)) : 0,
        avgKilnEfficiencyPct: hasData ? Number(avgKilnEff.toFixed(1)) : 0,
        avgMillEfficiencyPct: hasData ? Number(avgMillEff.toFixed(1)) : 0,
        departmentalKpis,
      },
      dailyRecords: aggregatedRecords,
    };
  }, [
    allData,
    energyData,
    activePeriodKeys,
    timeFilterMode,
    selectedPeriod,
    selectedSeasonYear,
    selectedSeason,
    selectedYearOnly,
    latestValidPeriod,
    SEASONS_CONFIG,
    targets,
    settings.gasCalorificValue,
  ]);

  const handleExportExcel = () => {
    if (currentPeriodData.dailyRecords.length === 0) return;

    const rows = currentPeriodData.dailyRecords.map((r) => ({
      روز: r.dayNumber,
      'تاریخ شمسی': r.jalaliDate,
      'سنگ‌شکن (تن)': r.crusherTon,
      'پودر مواد خام (تن)': r.rawMealTon,
      'خوراک کوره (تن)': r.kilnFeedTon,
      'تولید کلینکر (تن)': r.clinkerTon,
      'مجموع سیمان (تن)': r.totalCementTon,
      'SEC سنگ‌شکن (kWh/t)': r.crusherSecKwhTon,
      'SEC آسیاب مواد (kWh/t)': r.rawMillSecKwhTon,
      'SEC برق پخت (kWh/t)': r.kilnElecSecKwhTon,
      'SEC آسیاب سیمان (kWh/t)': r.cementMillSecKwhTon,
      'SEC حرارتی (kcal/kg)': r.secThermalKcalKg,
      'SEC برق کل (kWh/t)': r.secElectricalKwhTon,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    const sheetName = `تولید_و_انرژی_${currentPeriodData.period}`
      .replace(/[\/\*\[\]\:\?]/g, '_')
      .slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, `گزارش_تفکیکی_تولید_و_انرژی_${sheetName}.xlsx`);
  };

  const handleSaveEdit = (updatedRecord: DailyProductionRecord) => {
    if (isReadOnly) return;
    // یافتن کلید ماه مربوط به ردیف ویرایش‌شده از تاریخ جلالی یا کلید انتخابی
    let monthKey = selectedPeriod;
    if (updatedRecord.jalaliDate && updatedRecord.jalaliDate.includes('/')) {
      const [y, m] = updatedRecord.jalaliDate.split('/');
      if (y && m) {
        const candidate = `${y}_${m.padStart(2, '0')}`;
        if (allData[candidate]) monthKey = candidate;
      }
    }
    const currentMonthObj = allData[monthKey];
    if (!currentMonthObj) return;

    const rawDays = getRawMonthDays(currentMonthObj);
    const updatedDays = rawDays.map((r: any) =>
      r.dayNumber === updatedRecord.dayNumber
        ? {
            ...r,
            kilnFeedTon: updatedRecord.kilnFeedTon,
            clinkerTon: updatedRecord.clinkerTon,
            cementType2Ton: updatedRecord.cementType2Ton,
            cementPuzzolanicTon: updatedRecord.cementPuzzolanicTon,
            totalCementTon: updatedRecord.totalCementTon,
            secThermalKcalKg: updatedRecord.secThermalKcalKg,
            secElectricalKwhTon: updatedRecord.secElectricalKwhTon,
            notes: updatedRecord.notes,
          }
        : r
    );

    const updatedMonthObj = { ...currentMonthObj, days: updatedDays };
    const updatedAllData = { ...allData, [monthKey]: updatedMonthObj };

    setAllData(updatedAllData);
    localStorage.setItem('cement_production_logs', JSON.stringify(updatedAllData));
    setEditingRow(null);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-12 text-[var(--color-text-muted)] gap-2">
        <RefreshCw className="w-5 h-5 animate-spin text-[var(--color-primary)]" />
        <span>در حال بارگذاری پایگاه داده جامع تولید و موازنه انرژی...</span>
      </div>
    );
  }

  const hasPeriodData = currentPeriodData.summary.hasData;

  return (
    <div className="flex flex-col gap-5 animate-fadeIn text-xs" dir="rtl">
      {loadErrors.length > 0 && (
        <DataErrorBanner
          title="خطا در بارگذاری گزارش‌های تولید یا مصرف انرژی"
          errors={loadErrors}
          onRetry={() => setReloadTick((prev) => prev + 1)}
        />
      )}
      <div className="enms-card p-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-[var(--color-border)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] flex items-center justify-center text-[var(--color-primary)] shrink-0">
              <Factory className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-[var(--color-text-primary)]">
                  پایش و مدیریت جامع تولید
                </h2>
                <span className="text-[11px] text-[var(--color-text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] text-[var(--color-text-muted)]">
                  {currentPeriodData.plantName}
                </span>
                <span className="text-[11px] text-[var(--color-text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] font-mono text-[var(--color-primary)] font-semibold">
                  {currentPeriodData.period}
                </span>
              </div>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                تولید روزانه، موازنه ورودی/خروجی ۴ دپارتمان عملیاتی و پایش شاخص‌های SEC در برابر نسخه‌های مصوب اهداف انرژی
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* انتخابگر یکپارچه دوره زمانی (ماهانه / فصلی / سالانه) */}
            <PeriodSelector
              mode={timeFilterMode}
              value={selectedPeriod}
              seasonYear={selectedSeasonYear}
              season={selectedSeason}
              year={selectedYearOnly}
              availableYears={availableYears}
              periodCoverage={periodCoverage}
              latestValidPeriod={latestValidPeriod}
              currentHasData={hasPeriodData}
              onSelectMonthly={handleSelectMonthly}
              onSelectSeasonal={handleSelectSeasonal}
              onSelectYearly={handleSelectYearly}
              onJumpToLatest={handleJumpToLatest}
              showStepButtons
            />

            {/* انتخاب حالت نمایش بخش پایین (نمای ترکیبی / نمودار / جدول) */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
              <button
                type="button"
                onClick={() => setDisplayMode('both')}
                className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                  displayMode === 'both'
                    ? 'bg-[var(--color-primary)] text-slate-950'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                }`}
                title="نمایش هم‌زمان نمودار و جدول"
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>نمای ترکیبی</span>
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('chart')}
                className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                  displayMode === 'chart'
                    ? 'bg-[var(--color-primary)] text-slate-950'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                }`}
                title="فقط نمودار روند SEC"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>نمودار SEC</span>
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('table')}
                className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                  displayMode === 'table'
                    ? 'bg-[var(--color-primary)] text-slate-950'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                }`}
                title="فقط جدول موازنه"
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span>جدول</span>
              </button>
            </div>

            {/* انتخابگر مبنای سنجش اهداف: تاریخی همان دوره یا نسخه فعال فعلی */}
            <div
              className="flex items-center gap-1 p-1 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]"
              title="انتخاب مبنای ارزیابی شاخص‌های SEC: هدف معتبر همان دوره تاریخی یا هدف فعال فعلی"
            >
              <History className="w-3.5 h-3.5 text-[var(--color-primary)] mx-1 shrink-0" />
              <button
                type="button"
                onClick={() => setTargetEvalMode('historical')}
                className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer transition whitespace-nowrap ${
                  targetEvalMode === 'historical'
                    ? 'bg-[var(--color-primary)] text-slate-950'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                هدف معتبر دوره
              </button>
              <button
                type="button"
                onClick={() => setTargetEvalMode('active')}
                className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer transition whitespace-nowrap ${
                  targetEvalMode === 'active'
                    ? 'bg-[var(--color-primary)] text-slate-950'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                هدف فعال فعلی
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsTargetsModalOpen(true)}
              className="enms-button enms-button-secondary text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="ثبت بازنگری جدید و مشاهده آرشیو تغییرناپذیر اهداف SEC (بند ۶.۲ و ۷.۵ ISO 50001)"
            >
              <Target className="w-3.5 h-3.5 text-amber-500" />
              <span>
                اهداف SEC ({activeRevision.revisionCode}
                {isTargetsCustomized ? ' · بازنگری‌شده' : ''})
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!hasPeriodData}
              className="enms-button enms-button-secondary text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              title={hasPeriodData ? 'دریافت خروجی اکسل این بازه' : 'برای این بازه رکوردی جهت خروجی اکسل ثبت نشده است'}
            >
              <Download className="w-3.5 h-3.5 text-blue-500" />
              <span>خروجی اکسل</span>
            </button>
          </div>
        </div>

        {/* بنر اطلاع‌رسانی شفاف برای بازه‌های زمانی فاقد داده ثبت‌شده */}
        {!hasPeriodData && (
          <div
            role="status"
            className="mt-4 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start sm:items-center gap-2.5">
              <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
              <div className="text-xs text-[var(--color-text-primary)] leading-relaxed">
                <span className="font-bold">
                  برای بازه زمانی «{currentPeriodData.period}» هنوز هیچ رکورد واقعی ثبت نشده است.
                </span>{' '}
                <span className="text-[var(--color-text-muted)]">
                  جهت جلوگیری از نمایش اعداد تکراری ماه‌های قبل، تمامی مقادیر تولید و مصرف در این بازه صفر و شاخص‌های انحراف بدون داده لحاظ شده‌اند.
                </span>
              </div>
            </div>

            {latestValidPeriod && (
              <button
                type="button"
                onClick={handleJumpToLatest}
                className="enms-button enms-button-secondary text-xs flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap border-amber-500/40"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                <span>بازگشت به آخرین دوره ({formatPeriodKeyLabel(latestValidPeriod)})</span>
              </button>
            )}
          </div>
        )}

        {/* ردیف کارت‌های کلان + کارت‌های SEC تفکیکی دپارتمان‌ها */}
        <ProductionSummaryCards
          summary={currentPeriodData.summary}
          targets={targets}
          revisionCode={evaluatedRevision.revisionCode}
          revisionLabel={`${evaluatedRevision.revisionCode} · ${
            targetEvalMode === 'historical' ? 'هدف معتبر دوره' : 'هدف فعال فعلی'
          } (${evaluatedRevision.title})`}
          activeDept={activeDept}
          onSelectDept={setActiveDept}
          onOpenTargetsModal={() => setIsTargetsModalOpen(true)}
        />
      </div>

      {/* نمودار تحلیلی روند SEC روزانه در مقایسه با هدف مصوب */}
      {(displayMode === 'both' || displayMode === 'chart') && (
        <ProductionSecTrendChart
          records={currentPeriodData.dailyRecords}
          periodTitle={currentPeriodData.period}
          targets={targets}
          revisionCode={evaluatedRevision.revisionCode}
          activeDept={activeDept}
          onDeptChange={setActiveDept}
        />
      )}

      {/* جدول کارنامه جامع و موازنه ورودی/خروجی تفکیکی هر دپارتمان */}
      {(displayMode === 'both' || displayMode === 'table') && (
        <ProductionDailyTable
          records={currentPeriodData.dailyRecords}
          periodTitle={currentPeriodData.period}
          targets={targets}
          resolveTargetsForDate={resolveTargetsForDate}
          activeDept={activeDept}
          onDeptChange={setActiveDept}
          onEditRow={(row) => {
            if (!isReadOnly) setEditingRow(row);
          }}
          isReadOnly={isReadOnly}
        />
      )}

      <ProductionEditModal
        record={editingRow}
        onClose={() => setEditingRow(null)}
        onSave={handleSaveEdit}
      />

      <ProductionTargetsModal
        isOpen={isTargetsModalOpen}
        config={enpiConfig}
        activeRevision={activeRevision}
        revisions={revisions}
        isCustomized={isTargetsCustomized}
        onClose={() => setIsTargetsModalOpen(false)}
        onCreateRevision={createRevision}
        onImportArchiveJson={importArchiveJson}
        onResetToFile={resetToDefaultFile}
      />
    </div>
  );
};

export default ProductionManagementView;