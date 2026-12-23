import React from 'react';
import {
  CommandStatusStrip,
  CommandKpiGrid,
  ExecutiveInsightsSection,
  ConvergenceMatrix,
  PriorityActionsPanel,
} from './components';
import {
  DashboardDrillDownTarget,
  useExecutiveCommandData,
} from './hooks/useExecutiveCommandData';
import { DataErrorBanner } from '../../components/common/DataErrorBanner';

export interface ExecutiveDashboardViewProps {
  onNavigate?: (target: DashboardDrillDownTarget) => void;
}

export const ExecutiveDashboardView: React.FC<ExecutiveDashboardViewProps> = ({
  onNavigate,
}) => {
  const data = useExecutiveCommandData();

  return (
    <div className="w-full flex flex-col space-y-4 animate-fadeIn text-xs" dir="rtl">
      {/* خطاهای شفاف بارگذاری فایل‌های JSON (در صورت وجود) */}
      {data.errorSources.length > 0 && (
        <DataErrorBanner
          title="برخی از منابع JSON داشبورد فرماندهی بارگذاری نشدند"
          errors={data.errorSources.map((s) => ({
            filePath: s.filePath,
            message: s.errorMessage || `خطا در خواندن ${s.filePath}`,
          }))}
          onRetry={data.refreshAll}
        />
      )}

      {/* ۱. نوار وضعیت داده، انحرافات فعال، انطباق قانونی و نقش/قفل ممیزی */}
      <CommandStatusStrip data={data} onNavigate={onNavigate} />

      {/* ۲. KPIهای کلیدی همراه با اختلاف واقعی نسبت به خط مبنا و هدف */}
      <CommandKpiGrid data={data} onNavigate={onNavigate} />

      {/* ۳. بخش بصری دولایه: اهداف و انحراف، پیشرفت پروژه‌ها و صورتجلسات کمیته (کلیک‌پذیر با Drawer) */}
      <ExecutiveInsightsSection data={data} onNavigate={onNavigate} />

      {/* ۴. ماتریس هم‌گرایی ۲×۲ (عملیات/دپو، انحرافات EnPI/CUSUM، پروژه‌ها و ریسک‌ها/قوانین) */}
      <ConvergenceMatrix data={data} onNavigate={onNavigate} />

      {/* ۴. فهرست کوتاه اقدامات اولویت‌دار با لینک مستقیم به تب مقصد */}
      <PriorityActionsPanel data={data} onNavigate={onNavigate} />
    </div>
  );
};

export type { DashboardDrillDownTarget };
export default ExecutiveDashboardView;