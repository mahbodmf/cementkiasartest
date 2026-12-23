import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  MainTabId,
  MonitoringSubTabId,
  EnergyReviewSubTabId,
  ContextSubTabId,
  CommitteeSubTabId,
  EnergyObjectivesSubTabId,
  OperationsSubTabId,
  EnMSMasterDataset,
} from './types';
import { AppSettingsProvider, useAppSettings } from './context/AppSettingsContext';
import { DataProvider, useData } from './context/DataContext';
import { PeriodProvider, usePeriod } from './context/PeriodContext';
import { AIProvider } from './context/AIContext';
import Header from './layout/Header';
import Sidebar from './layout/Sidebar';
import ExecutiveDashboard from './tabs/01-executive-dashboard';
import OrganizationContext from './tabs/02-organization-context';
import OperationsTab from './tabs/02-5-operations';
import EnergyReview from './tabs/03-energy-review';
import EnergyPerformance from './tabs/04-energy-performance';
import EnergyCommitteeTab from './tabs/05-energy-committee';
import { EnergyObjectivesLayout } from './tabs/06-energy-objectives-projects';
import GoogleDriveTab from './tabs/07-google-drive';
import DataHubArchiveTab from './tabs/08-data-hub-archive';
import HelpGuideTab from './tabs/09-help-guide';
import DatasetViewerModal from './shared/Modal';
import { DataErrorBanner, DataErrorItem } from './components/common/DataErrorBanner';
import { PeriodSelector } from './components/common/PeriodSelector';
import { toPersianDigits, formatPersianNumber } from './utils/persianUtils';
import { NAVIGATION_CONFIG } from './config/navigation';
import { parseCementExcel, MonthDataBundle } from './utils/excelParser';
import {
  PeriodMode,
  detectJalaliMonthFromFileName,
  formatPeriodDisplayLabel,
} from './services/calendar';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
  clearPublicJsonCache,
} from './services/dataManifest';
import {
  safeJsonParse,
  validateUploadFile,
  MAX_EXCEL_IMPORT_BYTES,
} from './utils/securityUtils';
import {
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Activity,
  Database,
  Upload,
  Edit3,
  Check,
  Flame,
  Zap,
  Wind,
  Gauge,
  Layers,
} from 'lucide-react';

interface HeaderKpiItem {
  id: string;
  title: string;
  value: string;
  unit: string;
  subtitle: string;
  alertStatus?: 'normal' | 'warning' | 'critical';
  alertText?: string;
}

export type TimeFilterMode = PeriodMode;

const AppInner: React.FC = () => {
  const [currentMainTab, setCurrentMainTab] = useState<MainTabId>('executive');
  const [monitoringSubTab, setMonitoringSubTab] = useState<MonitoringSubTabId>('cusum');
  const [energyReviewSubTab, setEnergyReviewSubTab] = useState<EnergyReviewSubTabId>('departments');
  const [operationsSubTab, setOperationsSubTab] = useState<OperationsSubTabId>('production');
  const [contextSubTab, setContextSubTab] = useState<ContextSubTabId>('org-profile');
  const [committeeSubTab, setCommitteeSubTab] = useState<CommitteeSubTabId>('charter');
  const [energyObjectivesSubTab, setEnergyObjectivesSubTab] = useState<EnergyObjectivesSubTabId>('opportunities');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isDatasetModalOpen, setIsDatasetModalOpen] = useState<boolean>(false);
  const [isKpisCollapsed, setIsKpisCollapsed] = useState<boolean>(false);

  // وضعیت ویرایش و نگهداری کارت‌های کلان هدر
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [headerKpis, setHeaderKpis] = useState<HeaderKpiItem[]>([]);

  // وضعیت لاگ‌های داده و آپلود اکسل
  const [dispatchLogs, setDispatchLogs] = useState<Record<string, any>>({});
  const [productionLogs, setProductionLogs] = useState<Record<string, any>>({});
  const [stopsLogs, setStopsLogs] = useState<Record<string, any>>({});
  const [energyLogs, setEnergyLogs] = useState<Record<string, any>>({});
  const [appDataErrors, setAppDataErrors] = useState<DataErrorItem[]>([]);
  const [uploadStatus, setUploadStatus] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [logsReloadTick, setLogsReloadTick] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const { getFilteredData, dataErrors, refreshData } = useData();
  const { settings, isReadOnly } = useAppSettings();
  const {
    mode: timeFilterMode,
    selectedMonthKey,
    selectedSeasonYear,
    selectedSeason,
    selectedYear: selectedYearOnly,
    activeCalendarKeys,
    monthNameOverrides,
    registerPeriodMaps,
    syncUploadedPeriod,
  } = usePeriod();

  useEffect(() => {
    if (isReadOnly && isEditMode) {
      setIsEditMode(false);
    }
  }, [isReadOnly, isEditMode]);

  // ۱. بارگذاری سخت‌گیرانه کارت‌های کلان و دیتابیس از مسیرهای استاندارد /config و /data داخل public
  useEffect(() => {
    let mounted = true;
    const force = logsReloadTick > 0;
    const nextErrors: DataErrorItem[] = [];

    const loadAllInitial = async () => {
      // کارت‌های کلان هدر: ابتدا تنظیم ذخیره‌شده کاربر (اگر موجود و معتبر است)، وگرنه /config/headerKpiConfig.json
      const savedKpis = localStorage.getItem('enms_header_kpis');
      let loadedKpisFromStorage = false;
      if (savedKpis && !force) {
        try {
          const parsed = safeJsonParse<HeaderKpiItem[]>(savedKpis);
          if (Array.isArray(parsed) && parsed.length > 0) {
            if (mounted) setHeaderKpis(parsed);
            loadedKpisFromStorage = true;
          }
        } catch {
          localStorage.removeItem('enms_header_kpis');
        }
      }
      if (!loadedKpisFromStorage) {
        try {
          const data = await fetchPublicJson<HeaderKpiItem[]>(DATA_MANIFEST.config.headerKpis, {
            forceRefresh: force,
            validate: (d) => Array.isArray(d),
          });
          if (mounted) setHeaderKpis(data);
        } catch (err) {
          nextErrors.push({
            filePath: DATA_MANIFEST.config.headerKpis,
            message: formatDataLoadError(DATA_MANIFEST.config.headerKpis, err),
          });
        }
      }

      const loadLog = async (
        storageKey: string,
        fetchUrl: string,
        setter: (d: Record<string, any>) => void
      ) => {
        const saved = localStorage.getItem(storageKey);
        if (saved && !force) {
          try {
            const parsed = safeJsonParse<Record<string, any>>(saved);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              if (mounted) setter(parsed);
              return;
            }
          } catch {
            localStorage.removeItem(storageKey);
          }
        }
        try {
          const data = await fetchPublicJson<Record<string, any>>(fetchUrl, {
            forceRefresh: force,
            validate: (d) => Boolean(d && typeof d === 'object' && !Array.isArray(d)),
          });
          if (mounted) setter(data);
          try {
            localStorage.setItem(storageKey, JSON.stringify(data));
          } catch {
            // ignore quota errors
          }
        } catch (err) {
          nextErrors.push({
            filePath: fetchUrl,
            message: formatDataLoadError(fetchUrl, err),
          });
        }
      };

      await Promise.all([
        loadLog('cement_dispatch_logs', DATA_MANIFEST.operationsLogs.cementDispatch, setDispatchLogs),
        loadLog('cement_production_logs', DATA_MANIFEST.operationsLogs.productionReport, setProductionLogs),
        loadLog('cement_stops_logs', DATA_MANIFEST.operationsLogs.departmentStops, setStopsLogs),
        loadLog('cement_energy_logs', DATA_MANIFEST.operationsLogs.energyConsumption, setEnergyLogs),
      ]);

      if (mounted) {
        setAppDataErrors(nextErrors);
      }
    };

    void loadAllInitial();
    return () => {
      mounted = false;
    };
  }, [logsReloadTick]);

  // همگام‌سازی خودکار فهرست دوره‌های واقعی با PeriodContext
  useEffect(() => {
    const maps = [dispatchLogs, productionLogs, stopsLogs, energyLogs].filter(
      (m) => m && Object.keys(m).length > 0
    );
    if (maps.length > 0) {
      registerPeriodMaps(maps);
    }
  }, [dispatchLogs, productionLogs, stopsLogs, energyLogs, registerPeriodMaps]);

  // عنوان خوانای بازه انتخابی بر اساس ماژول مرکزی تقویم
  const activePeriodHeaderLabel = formatPeriodDisplayLabel(
    timeFilterMode,
    {
      monthKey: selectedMonthKey,
      monthNameOverride: monthNameOverrides[selectedMonthKey],
      seasonYear: selectedSeasonYear,
      seasonId: selectedSeason,
      year: selectedYearOnly,
    },
    { persianDigits: true, includeModePrefix: true }
  );

  // ۲. مدیریت ویرایش کارت‌های شاخص کلان
  const handleKpiChange = (id: string, field: 'value' | 'subtitle', val: string) => {
    const updated = headerKpis.map((kpi) => (kpi.id === id ? { ...kpi, [field]: val } : kpi));
    setHeaderKpis(updated);
    localStorage.setItem('enms_header_kpis', JSON.stringify(updated));
  };

  // محاسبه ارقام شاخص‌های کلان به صورت کاملاً پویا از فایل‌های JSON کارخانه
  const calculatedKpis = useMemo(() => {
    let totalClinkerTon = 0;
    let totalCementTon = 0;
    let totalElectricityKwh = 0;
    let totalGasNm3 = 0;
    let totalFuelOilLiter = 0;

    let daysCount = 0;

    const gasCV = settings.gasCalorificValue;
    const mazutCV = settings.mazutCalorificValue;

    activeCalendarKeys.forEach((key) => {
      const prod = productionLogs[key];
      const energy = energyLogs[key];
      if (Array.isArray(energy?.days)) daysCount += energy.days.length;

      if (prod?.totals?.clinkerTon) {
        totalClinkerTon += prod.totals.clinkerTon;
        totalCementTon += prod.totals.cementTon || 0;
      } else if (prod?.days) {
        prod.days.forEach((d: any) => {
          totalClinkerTon += d.productionTon?.clinker || 0;
          totalCementTon += d.productionTon?.cement || 0;
        });
      }

      if (energy?.totalElectricityKwh) {
        totalElectricityKwh += energy.totalElectricityKwh;
        totalGasNm3 += energy.totalGasNm3 || 0;
        totalFuelOilLiter += energy.totalFuelOilLiter || 0;
      } else if (energy?.days) {
        energy.days.forEach((d: any) => {
          totalElectricityKwh += d.electricityKwh?.totalPlant || 0;
          totalGasNm3 += d.fuels?.naturalGasNm3 || 0;
          totalFuelOilLiter += d.fuels?.fuelOilLiter || 0;
        });
      }
    });

    // بدون جایگزینی داده ساختگی در صورت نبود رکورد واقعی یا خطای بارگذاری فایل

    // فرمول تبدیل انرژی حرارتی به گیگاژول:
    // kcal = (گاز Nm³ * ارزش حرارتی) + (لیتر مازوت * ارزش حرارتی)
    // گیگاژول = kcal / 238,846
    const totalKcal = totalGasNm3 * gasCV + totalFuelOilLiter * mazutCV;
    const thermalEnergyGJ = Math.round(totalKcal / 238846);

    // برق کل تبدیل‌شده به MWh
    const electricityMWh = Math.round(totalElectricityKwh / 1000);

    // برآورد هوای فشرده تولیدی کمپرسورخانه بر اساس مصرف ویژه کارخانه سیمان (~27.2 Nm³ بر تن کلینکر)
    const compressedAirNm3 = Math.round(totalClinkerTon * 27.2);

    const effectiveDays = daysCount > 0 ? daysCount : timeFilterMode === 'monthly' ? 30 : timeFilterMode === 'seasonal' ? 90 : 365;
    const estimatedDemandKw = Math.round(totalElectricityKwh / (effectiveDays * 24));
    const maxDemand = settings.maxDemandKw;
    const thresholdPct = settings.deviationThreshold;
    const upperLimit = maxDemand * (1 + thresholdPct / 100);
    const warningLimit = maxDemand * (1 - thresholdPct / 100);
    const demandAlertStatus: 'normal' | 'warning' | 'critical' =
      estimatedDemandKw > upperLimit ? 'critical' : estimatedDemandKw >= warningLimit ? 'warning' : 'normal';
    const demandDeltaPct = maxDemand > 0 ? ((estimatedDemandKw - maxDemand) / maxDemand) * 100 : 0;

    return {
      totalClinkerTon,
      totalCementTon,
      totalElectricityKwh,
      electricityMWh,
      totalGasNm3,
      totalFuelOilLiter,
      thermalEnergyGJ,
      compressedAirNm3,
      estimatedDemandKw,
      demandAlertStatus,
      demandDeltaPct,
    };
  }, [
    timeFilterMode,
    activeCalendarKeys,
    productionLogs,
    energyLogs,
    settings,
  ]);

  // ساخت ۵ کارت شاخص با مقادیر داینامیک و استخراج‌شده از لاگ‌های دیتابیس کارخانه
  const dynamicKpis: HeaderKpiItem[] = useMemo(() => {
    return [
      {
        id: 'thermal_energy',
        title: 'کل مصرف انرژی حرارتی',
        value: formatPersianNumber(calculatedKpis.thermalEnergyGJ),
        unit: 'GJ',
        subtitle:
          calculatedKpis.totalFuelOilLiter > 0
            ? `ارزش گاز ${formatPersianNumber(settings.gasCalorificValue)} / مازوت ${formatPersianNumber(settings.mazutCalorificValue)}`
            : `بر مبنای ارزش حرارتی ${formatPersianNumber(settings.gasCalorificValue)} kcal/Nm³`,
      },
      {
        id: 'electrical_energy',
        title: 'کل مصرف برق',
        value: formatPersianNumber(calculatedKpis.electricityMWh),
        unit: 'MWh',
        subtitle: `میانگین بار: ${formatPersianNumber(calculatedKpis.estimatedDemandKw)} / ${formatPersianNumber(settings.maxDemandKw)} kW`,
        alertStatus: calculatedKpis.demandAlertStatus,
        alertText:
          calculatedKpis.demandAlertStatus === 'critical'
            ? `تجاوز +${toPersianDigits(Math.abs(calculatedKpis.demandDeltaPct).toFixed(1))}٪ (آستانه ±${toPersianDigits(settings.deviationThreshold)}٪)`
            : calculatedKpis.demandAlertStatus === 'warning'
            ? `نزدیک به سقف دیماند (آستانه ±${toPersianDigits(settings.deviationThreshold)}٪)`
            : `دیماند نرمال (آستانه ±${toPersianDigits(settings.deviationThreshold)}٪)`,
      },
      {
        id: 'gas_quota',
        title: 'مصرف گاز طبیعی',
        value:
          calculatedKpis.totalGasNm3 >= 1_000_000
            ? toPersianDigits((calculatedKpis.totalGasNm3 / 1_000_000).toFixed(2))
            : formatPersianNumber(Math.round(calculatedKpis.totalGasNm3)),
        unit: calculatedKpis.totalGasNm3 >= 1_000_000 ? 'میلیون Nm³' : 'Nm³',
        subtitle: 'ایستگاه تقلیل فشار CGS کارخانه',
      },
      {
        id: 'compressed_air',
        title: 'هوای فشرده تولیدی',
        value:
          calculatedKpis.compressedAirNm3 >= 1_000_000
            ? toPersianDigits((calculatedKpis.compressedAirNm3 / 1_000_000).toFixed(2))
            : formatPersianNumber(Math.round(calculatedKpis.compressedAirNm3)),
        unit: calculatedKpis.compressedAirNm3 >= 1_000_000 ? 'میلیون Nm³' : 'Nm³',
        subtitle: 'فشار کاری ۷.۵ بار کمپرسورخانه',
      },
      {
        id: 'clinker_target',
        title: 'تولید کلینکر خط کوره',
        value: formatPersianNumber(Math.round(calculatedKpis.totalClinkerTon)),
        unit: 'تن',
        subtitle: `تولید سیمان: ${formatPersianNumber(Math.round(calculatedKpis.totalCementTon))} تن`,
      },
    ];
  }, [calculatedKpis, settings.gasCalorificValue, settings.mazutCalorificValue, settings.maxDemandKw, settings.deviationThreshold]);

  const activeKpis = isEditMode ? headerKpis : dynamicKpis;

  // ۳. مدیریت آپلود فایل اکسل توسط کاربر
  const handleExcelUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const validation = validateUploadFile(file, {
      maxBytes: MAX_EXCEL_IMPORT_BYTES,
      allowedExtensions: ['.xlsx', '.xls'],
      label: 'فایل اکسل',
    });
    if (!validation.valid) {
      setUploadStatus(validation.error || 'فایل اکسل انتخاب‌شده مجاز نیست.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsUploading(true);
    setUploadStatus('در حال خواندن و اعتبارسنجی داده‌های فایل اکسل...');

    try {
      const detected = detectJalaliMonthFromFileName(file.name, 1405);
      const year = detected.year;
      const month = detected.monthIndex;
      const monthName = detected.monthName;

      const result: MonthDataBundle = await parseCementExcel(file, year, month, monthName);

      const newDispatch = { ...dispatchLogs, [result.monthKey]: result.dispatchData };
      const newProd = { ...productionLogs, [result.monthKey]: result.productionData };
      const newStops = { ...stopsLogs, [result.monthKey]: result.stopsData };
      const newEnergy = { ...energyLogs, [result.monthKey]: result.energyData };

      setDispatchLogs(newDispatch);
      setProductionLogs(newProd);
      setStopsLogs(newStops);
      setEnergyLogs(newEnergy);

      localStorage.setItem('cement_dispatch_logs', JSON.stringify(newDispatch));
      localStorage.setItem('cement_production_logs', JSON.stringify(newProd));
      localStorage.setItem('cement_stops_logs', JSON.stringify(newStops));
      localStorage.setItem('cement_energy_logs', JSON.stringify(newEnergy));

      const uploadedDaysCount = Array.isArray(result.productionData?.days)
        ? result.productionData.days.length
        : 30;
      syncUploadedPeriod(result.monthKey, monthName, uploadedDaysCount);

      setUploadStatus(`گزارش ماه ${monthName} ${toPersianDigits(year)} با موفقیت بارگذاری شد.`);
      setTimeout(() => setUploadStatus(''), 4500);
    } catch (error) {
      console.error(error);
      setUploadStatus('خطا در پردازش شیت‌های اکسل. لطفاً از تطابق فرمت گزارش کارخانه اطمینان حاصل کنید.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const mainTabs = NAVIGATION_CONFIG.mainTabs;
  const currentTabIndex = mainTabs.findIndex(
    (t) =>
      t.id === currentMainTab ||
      (t.id === 'operations' && (currentMainTab === 'operations' || currentMainTab === '02-5-operations')) ||
      (t.id === '02-5-operations' && currentMainTab === 'operations') ||
      (t.id === 'energy-objectives' && currentMainTab === '06-energy-objectives-projects') ||
      (t.id === '06-energy-objectives-projects' && currentMainTab === 'energy-objectives') ||
      (t.id === 'energy-committee' && currentMainTab === '05-energy-committee') ||
      (t.id === 'energy-review' && currentMainTab === '03-energy-review') ||
      (t.id === '03-energy-review' && currentMainTab === 'energy-review') ||
      (t.id === 'context' && currentMainTab === '02-organization-context') ||
      (t.id === '02-organization-context' && currentMainTab === 'context') ||
      (t.id === 'monitoring' && currentMainTab === '04-energy-performance') ||
      (t.id === '04-energy-performance' && currentMainTab === 'monitoring') ||
      (t.id === '07-google-drive' && currentMainTab === 'google-drive') ||
      (t.id === '08-data-hub-archive' && (currentMainTab === 'data-hub' || currentMainTab === '08-data-hub-archive')) ||
      (t.id === '09-help-guide' && (currentMainTab === 'help' || currentMainTab === '09-help-guide'))
  );

  const handlePrevTab = () => {
    if (currentTabIndex > 0) {
      setCurrentMainTab(mainTabs[currentTabIndex - 1].id as MainTabId);
    }
  };

  const handleNextTab = () => {
    if (currentTabIndex < mainTabs.length - 1) {
      setCurrentMainTab(mainTabs[currentTabIndex + 1].id as MainTabId);
    }
  };

  const fullDataset: EnMSMasterDataset = {
    energyPerformance: getFilteredData('enpi-performance'),
    electricalEnergy: getFilteredData('electrical-energy'),
    productionOperations: getFilteredData('production-operations'),
    dispatchSales: getFilteredData('dispatch-sales'),
    inventorySilos: getFilteredData('inventory-silos'),
  };

  const getKpiIcon = (id: string) => {
    switch (id) {
      case 'thermal_energy':
        return <Flame className="w-4 h-4 text-amber-500" />;
      case 'electrical_energy':
        return <Zap className="w-4 h-4 text-emerald-400" />;
      case 'gas_quota':
        return <Gauge className="w-4 h-4 text-cyan-400" />;
      case 'compressed_air':
        return <Wind className="w-4 h-4 text-blue-400" />;
      default:
        return <Layers className="w-4 h-4 text-purple-400" />;
    }
  };

  return (
    <div className="w-full min-h-screen bg-[var(--color-bg-viewport)] text-[var(--color-text-primary)] flex flex-row overflow-x-hidden" dir="rtl">
      {/* سایدبار کرکره‌ای عمودی سمت راست با تفکیک سربرگ عملیات */}
      <Sidebar
        currentMainTab={currentMainTab}
        onMainTabChange={setCurrentMainTab}
        operationsSubTab={operationsSubTab}
        onOperationsSubTabChange={setOperationsSubTab}
        monitoringSubTab={monitoringSubTab}
        onMonitoringSubTabChange={setMonitoringSubTab}
        energyReviewSubTab={energyReviewSubTab}
        onEnergyReviewSubTabChange={setEnergyReviewSubTab}
        contextSubTab={contextSubTab}
        onContextSubTabChange={setContextSubTab}
        committeeSubTab={committeeSubTab}
        onCommitteeSubTabChange={setCommitteeSubTab}
        energyObjectivesSubTab={energyObjectivesSubTab}
        onEnergyObjectivesSubTabChange={setEnergyObjectivesSubTab}
        onOpenDataset={() => setIsDatasetModalOpen(true)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />

      {/* ناحیه محتوا - تمام‌عرض بدون حاشیه خالی اضافه */}
      <div className="flex-1 w-full min-w-0 flex flex-col min-h-screen transition-all duration-300">
        {/* نوار ابزار بالای صفحه */}
        <Header
          currentMainTab={currentMainTab}
          monitoringSubTab={monitoringSubTab}
          energyReviewSubTab={energyReviewSubTab}
          contextSubTab={contextSubTab}
          committeeSubTab={committeeSubTab}
          energyObjectivesSubTab={energyObjectivesSubTab}
          onOpenDataset={() => setIsDatasetModalOpen(true)}
          onOpenGoogleDrive={() => setCurrentMainTab('07-google-drive')}
          onOpenFullHelp={() => setCurrentMainTab('09-help-guide')}
          onSidebarToggle={() => setIsSidebarCollapsed((prev) => !prev)}
        />

        {/* نوار ابزار تعاملی: فیلتر زمان، بارگذاری فایل اکسل و کنترل حالت ویرایش */}
        <section className="w-full bg-[var(--color-bg-surface)] border-b border-[var(--color-border)] px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          {/* سمت راست: انتخابگر یکپارچه بازه زمانی متصل به تقویم مرکزی */}
          <div className="flex items-center gap-3 flex-wrap" title={activePeriodHeaderLabel}>
            <PeriodSelector showModeToggle showStepButtons />
          </div>

          {/* سمت چپ: دکمه‌های آپلود اکسل و حالت ویرایش */}
          <div className="flex items-center gap-3">
            {uploadStatus && (
              <span className="text-xs text-amber-500 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded">
                {uploadStatus}
              </span>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleExcelUpload}
              className="hidden"
              id="excel-file-upload-input"
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading || isReadOnly}
              className="bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-hover)] disabled:opacity-45 disabled:cursor-not-allowed text-[var(--color-text-primary)] border border-[var(--color-border)] text-xs px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer"
              title={
                isReadOnly
                  ? 'آپلود در حالت قفل ممیزی یا نقش ممیز (فقط‌خواندنی) غیرفعال است'
                  : 'آپلود فایل اکسل روزانه ماه جدید'
              }
            >
              <Upload className="w-3.5 h-3.5 text-cyan-500" />
              <span>{isUploading ? 'در حال خواندن اکسل...' : 'بارگذاری فایل اکسل'}</span>
            </button>

            <button
              onClick={() => {
                if (isReadOnly) return;
                if (!isEditMode) {
                  setHeaderKpis(dynamicKpis);
                }
                setIsEditMode(!isEditMode);
              }}
              disabled={isReadOnly}
              className={`text-xs px-3.5 py-1.5 rounded-md border flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                isEditMode
                  ? 'bg-amber-600 border-amber-500 text-white font-bold ring-2 ring-amber-500/30'
                  : 'bg-[var(--color-bg-card)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
              title={
                isReadOnly
                  ? 'ویرایش در حالت قفل ممیزی یا نقش ممیز (فقط‌خواندنی) غیرفعال است'
                  : 'فعال‌سازی حالت ویرایش کارت‌ها'
              }
            >
              {isEditMode ? <Check className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5 text-amber-500" />}
              <span>{isEditMode ? 'ذخیره ویرایش' : 'حالت ویرایش'}</span>
            </button>
          </div>
        </section>

        {/* نمایش شفاف خطاهای بارگذاری فایل‌های JSON از public/ */}
        {(dataErrors.length > 0 || appDataErrors.length > 0) && (
          <div className="px-6 pt-3">
            <DataErrorBanner
              title="برخی از فایل‌های JSON داشبورد بارگذاری نشدند یا نامعتبر هستند"
              errors={[
                ...dataErrors.map((e) => ({ filePath: e.filePath, message: e.message })),
                ...appDataErrors,
              ]}
              onRetry={() => {
                clearPublicJsonCache();
                setLogsReloadTick((prev) => prev + 1);
                void refreshData();
              }}
            />
          </div>
        )}

        {/* بخش کارت‌های شاخص کلان (۵ باکس بالای صفحه با ارقام داینامیک متصل به دیتابیس) - فقط در تب داشبورد کلان */}
        {currentMainTab === 'executive' && (
          <section className="w-full bg-[var(--color-bg-surface-elevated)] px-6 py-3.5 border-b border-[var(--color-border)] transition-all">
            {/* نوار سربرگ شاخص‌های کلان با دکمه جمع‌کردن / بازکردن */}
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 font-bold text-xs text-[var(--color-text-primary)]">
                  <Activity className="w-4 h-4 text-amber-500" />
                  <span>شاخص‌های کلان پایش انرژی و تولید کارخانه سیمان</span>
                </div>
                <span className="text-[10px] font-bold text-[var(--color-primary)] bg-[var(--color-primary-bg)] px-2.5 py-0.5 rounded-md border border-[var(--color-primary-border)]">
                  {activePeriodHeaderLabel}
                </span>
              </div>

              <button
                onClick={() => setIsKpisCollapsed((prev) => !prev)}
                className="px-2.5 py-1 rounded-md text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] border border-[var(--color-border)] flex items-center gap-1.5 transition-colors cursor-pointer"
                title={isKpisCollapsed ? 'نمایش کارت‌های شاخص کلان' : 'جمع‌کردن کارت‌های شاخص کلان'}
              >
                <span>{isKpisCollapsed ? 'نمایش شاخص‌ها' : 'جمع‌کردن'}</span>
                {isKpisCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* شبکه ۵ کارت شاخص کلان - مشروط به باز بودن */}
            {!isKpisCollapsed && (
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 animate-fadeIn">
                {activeKpis.map((kpi) => (
                  <div
                    key={kpi.id}
                    className={`enms-card relative flex flex-col justify-between p-3.5 rounded-lg border transition-all ${
                      isEditMode
                        ? 'border-amber-500/80 bg-[var(--color-bg-surface)] shadow-md shadow-amber-950/20'
                        : 'border-[var(--color-border)] bg-[var(--color-bg-card)] hover:border-[var(--color-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[var(--color-text-muted)] mb-1.5">
                      <span className="text-[11px] font-medium leading-tight">{kpi.title}</span>
                      {getKpiIcon(kpi.id)}
                    </div>

                    <div className="my-1">
                      {isEditMode ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={kpi.value}
                            onChange={(e) => handleKpiChange(kpi.id, 'value', e.target.value)}
                            className="w-full bg-[var(--color-bg-card-subtle)] text-amber-500 font-bold px-2 py-0.5 rounded border border-amber-500 text-sm focus:outline-none focus:ring-1 focus:ring-amber-400 font-mono"
                            placeholder="مقدار"
                          />
                          <span className="text-[11px] text-[var(--color-text-muted)] shrink-0">{kpi.unit}</span>
                        </div>
                      ) : (
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xl font-black text-[var(--color-text-primary)] tracking-tight font-mono">
                            {kpi.value}
                          </span>
                          <span className="text-[11px] text-[var(--color-text-muted)]">{kpi.unit}</span>
                        </div>
                      )}
                    </div>

                    <div className="mt-1">
                      {isEditMode ? (
                        <input
                          type="text"
                          value={kpi.subtitle}
                          onChange={(e) => handleKpiChange(kpi.id, 'subtitle', e.target.value)}
                          className="w-full bg-[var(--color-bg-card-subtle)] text-[var(--color-text-secondary)] text-[10px] px-1.5 py-0.5 rounded border border-[var(--color-border)] focus:outline-none"
                          placeholder="توضیح تکمیلی"
                        />
                      ) : (
                        <>
                          <span className="text-[10px] text-[var(--color-text-muted)] truncate block">{kpi.subtitle}</span>
                          {kpi.alertText && (
                            <span
                              className={`text-[10px] font-bold block mt-0.5 truncate ${
                                kpi.alertStatus === 'critical'
                                  ? 'text-rose-500'
                                  : kpi.alertStatus === 'warning'
                                  ? 'text-amber-500'
                                  : 'text-emerald-500'
                              }`}
                              title={kpi.alertText}
                            >
                              {kpi.alertText}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ناحیه نمایش صفحات با پهنای کامل */}
        <main className="enms-main-content w-full flex-1 overflow-y-auto">
          {/* صفحه ۱: داشبورد کلان شاخص‌های مصرف و تولید */}
          {currentMainTab === 'executive' && (
            <ExecutiveDashboard
              onNavigate={({ mainTab, subTab }) => {
                setCurrentMainTab(mainTab);
                if (!subTab) return;
                if (mainTab === '02-organization-context' || mainTab === 'context') {
                  setContextSubTab(subTab as ContextSubTabId);
                } else if (mainTab === '02-5-operations' || mainTab === 'operations') {
                  setOperationsSubTab(subTab as OperationsSubTabId);
                } else if (mainTab === '03-energy-review' || mainTab === 'energy-review') {
                  setEnergyReviewSubTab(subTab as EnergyReviewSubTabId);
                } else if (mainTab === '04-energy-performance' || mainTab === 'monitoring') {
                  setMonitoringSubTab(subTab as MonitoringSubTabId);
                } else if (mainTab === '05-energy-committee' || mainTab === 'energy-committee') {
                  setCommitteeSubTab(subTab as CommitteeSubTabId);
                } else if (
                  mainTab === '06-energy-objectives-projects' ||
                  mainTab === 'energy-objectives'
                ) {
                  setEnergyObjectivesSubTab(subTab as EnergyObjectivesSubTabId);
                }
              }}
            />
          )}

          {/* صفحه ۲: بافت سازمان و دامنه کاربرد سیستم (بند ۴ ایزو ۵۰۰۰۱) */}
          {(currentMainTab === 'context' || currentMainTab === '02-organization-context') && (
            <OrganizationContext activeSubTab={contextSubTab} onSubTabChange={setContextSubTab} />
          )}

          {/* صفحه ۲.۵: مدیریت عملیات و تولید کارخانه (بند ۸ ایزو ۵۰۰۰۱) */}
          {(currentMainTab === 'operations' || currentMainTab === '02-5-operations') && (
            <OperationsTab
              activeSubTab={operationsSubTab}
              onSubTabChange={setOperationsSubTab}
              externalPeriodKey={selectedMonthKey}
            />
          )}

          {/* صفحه ۳: بازنگری انرژی و SEUها (بند ۶.۳ ایزو ۵۰۰۰۱) */}
          {(currentMainTab === 'energy-review' || currentMainTab === '03-energy-review') && (
            <EnergyReview activeSubSection={energyReviewSubTab} onSubSectionChange={setEnergyReviewSubTab} />
          )}

          {/* صفحه ۴: پایش جامع عملکرد انرژی و تولید (بند ۹.۱ ایزو ۵۰۰۰۱) */}
          {(currentMainTab === 'monitoring' || currentMainTab === '04-energy-performance') && (
            <EnergyPerformance
              activeSubTab={monitoringSubTab}
              onSubTabChange={setMonitoringSubTab}
              onNavigateToOperations={(subTab) => {
                setOperationsSubTab(subTab);
                setCurrentMainTab('02-5-operations');
              }}
            />
          )}

          {/* صفحه ۵: کمیته عالی انرژی (بند ۵.۳ و ۹.۳ ایزو ۵۰۰۰۱) */}
          {(currentMainTab === 'energy-committee' || currentMainTab === '05-energy-committee') && (
            <EnergyCommitteeTab activeSubTab={committeeSubTab} onSubTabChange={setCommitteeSubTab} />
          )}

          {/* صفحه ۶: اهداف، فرصت‌ها و پروژه‌های انرژی (بند ۶.۲ ایزو ۵۰۰۰۱) */}
          {(currentMainTab === 'energy-objectives' || currentMainTab === '06-energy-objectives-projects') && (
            <EnergyObjectivesLayout activeSubTab={energyObjectivesSubTab} onSubTabChange={setEnergyObjectivesSubTab} />
          )}

          {/* صفحه ۷: مدیریت اسناد ابری و یکپارچه‌سازی Google Drive */}
          {(currentMainTab === 'google-drive' || currentMainTab === '07-google-drive') && (
            <GoogleDriveTab />
          )}

          {/* صفحه ۸: مرکز ورود داده و آرشیو نسخه‌دار */}
          {(currentMainTab === 'data-hub' || currentMainTab === '08-data-hub-archive') && (
            <DataHubArchiveTab
              onDataApplied={({ targetKey, syncedPeriodKey }) => {
                if (
                  targetKey === 'cement-excel-bundle' ||
                  targetKey.startsWith('ops-')
                ) {
                  const syncLog = async (
                    storageKey: string,
                    fetchUrl: string,
                    setter: (d: Record<string, any>) => void
                  ) => {
                    try {
                      const raw = localStorage.getItem(storageKey);
                      if (raw) {
                        const parsed = safeJsonParse<Record<string, any>>(raw);
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                          setter(parsed);
                          return;
                        }
                      }
                    } catch {
                      // ignore invalid cached log
                    }
                    try {
                      const fresh = await fetchPublicJson<Record<string, any>>(fetchUrl, {
                        forceRefresh: true,
                        validate: (d) => Boolean(d && typeof d === 'object' && !Array.isArray(d)),
                      });
                      setter(fresh);
                    } catch {
                      // surfaced by DataHub status table
                    }
                  };

                  void syncLog('cement_dispatch_logs', DATA_MANIFEST.operationsLogs.cementDispatch, setDispatchLogs);
                  void syncLog('cement_production_logs', DATA_MANIFEST.operationsLogs.productionReport, setProductionLogs);
                  void syncLog('cement_stops_logs', DATA_MANIFEST.operationsLogs.departmentStops, setStopsLogs);
                  void syncLog('cement_energy_logs', DATA_MANIFEST.operationsLogs.energyConsumption, setEnergyLogs);
                  if (syncedPeriodKey && /^\d{4}_\d{2}$/.test(syncedPeriodKey)) {
                    syncUploadedPeriod(syncedPeriodKey);
                  }
                } else if (targetKey === 'config-header-kpis') {
                  try {
                    const raw = localStorage.getItem('enms_header_kpis');
                    if (raw) {
                      const parsed = safeJsonParse<HeaderKpiItem[]>(raw);
                      if (Array.isArray(parsed)) setHeaderKpis(parsed);
                    } else {
                      void fetchPublicJson<HeaderKpiItem[]>(DATA_MANIFEST.config.headerKpis, {
                        forceRefresh: true,
                        validate: (d) => Array.isArray(d),
                      }).then(setHeaderKpis).catch(() => {});
                    }
                  } catch {
                    // ignore
                  }
                }
                void refreshData();
              }}
            />
          )}

          {(currentMainTab === 'help' || currentMainTab === '09-help-guide') && (
            <HelpGuideTab onNavigateTab={(tabId) => setCurrentMainTab(tabId)} />
          )}
        </main>

        {/* نوار فوتر استاندارد صنعتی با درج رسمی حقوق مالکیت معنوی */}
        <footer className="w-full flex flex-col sm:flex-row items-center justify-between gap-3 py-2 px-6 border-t border-[var(--color-border)] bg-[var(--color-bg-surface)] text-xs text-[var(--color-text-muted)]">
          {/* سمت راست: مالکیت معنوی، مشاور و ارتباط با توسعه‌دهنده */}
          <div className="flex items-center gap-2 flex-wrap justify-center sm:justify-start">
            <span className="font-semibold text-[var(--color-text-secondary)]">
              طراحی، پیاده‌سازی و کلیه حقوق مالکیت فکری متعلق به{' '}
              <strong className="text-amber-500 font-bold">مهبد فرحی ایروانی</strong> می‌باشد.
            </span>
            <span className="opacity-40 hidden md:inline text-[var(--color-text-muted)]">•</span>
            <span className="flex items-center gap-1">
              <span>ارتباط و پشتیبانی:</span>
              <a
                href="tel:09121932500"
                className="font-mono font-bold text-[var(--color-text-primary)] hover:text-amber-500 transition-colors"
                dir="ltr"
              >
                ۰۹۱۲۱۹۳۲۵۰۰
              </a>
            </span>
            <span className="opacity-40 hidden lg:inline text-[var(--color-text-muted)]">•</span>
            <span className="text-[11px] opacity-75 hidden lg:inline font-mono">
              EnMS Platform - ISO 50001:2018
            </span>
          </div>

          {/* سمت چپ: دکمه‌های جابجایی تب‌ها و بازرسی دیتابیس */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsDatasetModalOpen(true)}
              className="px-2.5 py-1 rounded bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-hover)] text-[11px] flex items-center gap-1 font-mono text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] border border-[var(--color-border)] transition"
              title="مشاهده ساختار داده‌ها"
            >
              <Database className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden xl:inline">پایگاه داده</span>
            </button>

            <button
              onClick={handlePrevTab}
              disabled={currentTabIndex <= 0}
              className="px-2.5 py-1 rounded bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-hover)] text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] border border-[var(--color-border)] disabled:opacity-30 disabled:pointer-events-none transition flex items-center gap-1"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span>صفحه قبلی</span>
            </button>

            <span className="px-2.5 py-1 rounded-md bg-[var(--color-bg-card-subtle)] text-amber-500 font-mono font-bold text-xs border border-[var(--color-border)]">
              صفحه {toPersianDigits(currentTabIndex + 1)} از {toPersianDigits(mainTabs.length)}:{' '}
              {mainTabs[currentTabIndex]?.shortTitle}
            </span>

            <button
              onClick={handleNextTab}
              disabled={currentTabIndex >= mainTabs.length - 1}
              className="px-2.5 py-1 rounded bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-hover)] text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] border border-[var(--color-border)] disabled:opacity-30 disabled:pointer-events-none transition flex items-center gap-1"
            >
              <span>صفحه بعدی</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </footer>
      </div>

      {/* مودال مشاهده و بازرسی شیت‌ها با تم داینامیک */}
      <DatasetViewerModal
        isOpen={isDatasetModalOpen}
        onClose={() => setIsDatasetModalOpen(false)}
        dataset={fullDataset}
        theme={settings.theme === 'light' ? 'light' : 'dark'}
      />
    </div>
  );
};

export default function App() {
  return (
    <AppSettingsProvider>
      <DataProvider>
        <PeriodProvider>
          <AIProvider>
            <AppInner />
          </AIProvider>
        </PeriodProvider>
      </DataProvider>
    </AppSettingsProvider>
  );
}