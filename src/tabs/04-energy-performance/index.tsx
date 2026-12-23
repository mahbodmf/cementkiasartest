import React, { useEffect } from 'react';
import { LineChart, Zap, Factory, Database, Gauge, ShieldAlert, ArrowUpLeft } from 'lucide-react';
import { MonitoringSubTabId, OperationsSubTabId, DatasetId } from '../../types';
import { useData } from '../../context/DataContext';
import { CusumDeviationsSubTab } from './subtabs/cusum-deviations';
import { ElectricalBreakdownSubTab } from './subtabs/electrical-breakdown';
import { EnpiDashboardView } from './subtabs/enpis/EnpiDashboardView';
import { DeviationsEventsRegister } from './subtabs/deviations-events';
import { DataErrorBanner } from '../../components/common/DataErrorBanner';
import { ParityDiagnosticPanel } from './components/ParityDiagnosticPanel';

interface EnergyPerformanceCoordinatorProps {
  activeSubTab: MonitoringSubTabId;
  onSubTabChange: (subTab: MonitoringSubTabId) => void;
  onNavigateToOperations?: (subTab: OperationsSubTabId) => void;
}

export const EnergyPerformanceCoordinator: React.FC<EnergyPerformanceCoordinatorProps> = ({
  activeSubTab,
  onSubTabChange,
  onNavigateToOperations,
}) => {
  const { loadDataset, loadMultipleDatasets, isDatasetLoading, getDatasetError } = useData();

  const normalizedSubTab: MonitoringSubTabId =
    activeSubTab === 'baseline'
      ? 'cusum'
      : activeSubTab === 'electrical-breakdown'
      ? 'electrical'
      : activeSubTab === 'operations' ||
        activeSubTab === 'operations-downtime' ||
        activeSubTab === 'inventory' ||
        activeSubTab === 'inventory-dispatch'
      ? 'cusum'
      : activeSubTab;

  // نگاشت هر زیرشاخه به دیتاست‌های وابسته به منظور واکشی تنبل (Lazy Load on Demand)
  useEffect(() => {
    switch (normalizedSubTab) {
      case 'cusum':
        loadDataset('enpi-performance');
        break;
      case 'electrical':
        loadDataset('electrical-energy');
        break;
      case 'deviations-events':
        loadMultipleDatasets(['enpi-performance', 'production-operations', 'inventory-silos']);
        break;
      case 'enpis':
        break;
    }
  }, [normalizedSubTab, loadDataset, loadMultipleDatasets]);

  const subTabs: {
    id: MonitoringSubTabId;
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    datasetId?: DatasetId;
  }[] = [
    {
      id: 'cusum',
      title: 'تحلیل انحرافات و CUSUM',
      description: 'پایش تجمعی انحرافات مصرف ویژه برق و حرارت',
      icon: LineChart,
      datasetId: 'enpi-performance',
    },
    {
      id: 'enpis',
      title: 'شاخص‌های عملکرد انرژی (EnPIs)',
      description: 'پایش SEC دپارتمان‌ها در برابر اهداف مرحله اول و مدل رگرسیونی سازمان',
      icon: Gauge,
    },
    {
      id: 'electrical',
      title: 'تفکیک مصارف برق دپارتمان‌ها',
      description: 'سهم ترانس‌ها، الکتروموتورها و بار واحدهای فرایندی',
      icon: Zap,
      datasetId: 'electrical-energy',
    },
    {
      id: 'deviations-events',
      title: 'دفتر ثبت انحرافات و رویدادها',
      description: 'ثبت و پیگیری عدم انطباق‌های انرژی، توقفات و هشدارهای سیلو',
      icon: ShieldAlert,
    },
  ];

  const currentTabDef = subTabs.find((t) => t.id === normalizedSubTab) || subTabs[0];
  const isLoading = currentTabDef.datasetId ? isDatasetLoading(currentTabDef.datasetId) : false;
  const currentDatasetError = currentTabDef.datasetId ? getDatasetError(currentTabDef.datasetId) : null;

  return (
    <div className="flex flex-col gap-6">
      {/* سربرگ بخش پایش بند ۹.۱ استاندارد ISO 50001 با تب‌های یکپارچه و میان‌بر به عملیات */}
      <div className="flex flex-col gap-3 pb-3 border-b border-[var(--color-border)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="enms-badge badge-success font-mono">بند ۹.۱ استاندارد ISO 50001:2018</span>
              <span className="text-xs text-[var(--color-text-muted)] font-medium">پایش، اندازه‌گیری، تحلیل و ارزیابی</span>
            </div>
            <h2 className="text-xl font-extrabold text-[var(--color-text-primary)] mt-1">
              پایش جامع عملکرد انرژی و خطوط مبنا
            </h2>
          </div>

          {/* میان‌برهای مستقیم به زیرتب‌های متناظر در «عملیات تولید و بهره‌برداری» */}
          {onNavigateToOperations && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[var(--color-text-muted)]">میان‌بر به عملیات:</span>
              <button
                type="button"
                onClick={() => onNavigateToOperations('stops')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)] hover:border-[var(--color-warning)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition cursor-pointer"
                title="مشاهده تحلیل توقفات و کارکرد خطوط در بخش عملیات تولید و بهره‌برداری"
              >
                <Factory className="w-3.5 h-3.5 text-amber-500" />
                <span>بهره‌برداری و توقفات خطوط</span>
                <ArrowUpLeft className="w-3 h-3 text-[var(--color-text-muted)]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateToOperations('dispatch')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)] hover:border-[var(--color-primary)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition cursor-pointer"
                title="مشاهده سیلوها، دیسپاچ و تحویل سیمان در بخش عملیات تولید و بهره‌برداری"
              >
                <Database className="w-3.5 h-3.5 text-cyan-500" />
                <span>سیلوها و تحویل سیمان</span>
                <ArrowUpLeft className="w-3 h-3 text-[var(--color-text-muted)]" />
              </button>
            </div>
          )}
        </div>

        {/* نوار داخلی تب‌های پایش عملکرد */}
        <div className="enms-tab-pills" role="tablist">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = normalizedSubTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => onSubTabChange(tab.id)}
                className={`enms-tab-pill ${isActive ? 'active' : ''}`}
                title={tab.description}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* پنل تشخیص تطابق عددی و سلامت منبع بین فایل‌های ریشه و لاگ‌های ۲۵ماهه */}
      <ParityDiagnosticPanel />

      {/* ناحیه رندر محتوای زیرشاخه فعال */}
      {isLoading ? (
        <div className="enms-card p-12 flex flex-col items-center justify-center gap-3 min-h-[300px]">
          <div className="w-8 h-8 rounded-full border-2 border-[var(--color-primary)] border-t-transparent animate-spin" />
          <p className="text-sm text-[var(--color-text-primary)] font-semibold">
            در حال بارگذاری ماژولار داده‌های {currentTabDef.title}...
          </p>
          {currentTabDef.datasetId && (
            <span className="text-xs text-[var(--color-text-muted)] font-mono">
              واکشی مستقیم از public/data/{currentTabDef.datasetId}.json
            </span>
          )}
        </div>
      ) : (
        <>
          {currentDatasetError && currentTabDef.datasetId && (
            <DataErrorBanner
              title={`خطا در بارگذاری داده‌های ${currentTabDef.title}`}
              errors={currentDatasetError}
              onRetry={() => void loadDataset(currentTabDef.datasetId!, true)}
            />
          )}
          {normalizedSubTab === 'cusum' && <CusumDeviationsSubTab />}
          {normalizedSubTab === 'enpis' && <EnpiDashboardView />}
          {normalizedSubTab === 'electrical' && <ElectricalBreakdownSubTab />}
          {normalizedSubTab === 'deviations-events' && <DeviationsEventsRegister />}
        </>
      )}
    </div>
  );
};
export const EnergyPerformance = EnergyPerformanceCoordinator;
export default EnergyPerformanceCoordinator;
