import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  Maximize2,
  Target,
  X,
} from 'lucide-react';
import {
  DashboardDrillDownTarget,
  ExecutiveCommandData,
} from '../hooks/useExecutiveCommandData';
import { formatPersianNumber, toPersianDigits } from '../../../utils/persianUtils';

interface ExecutiveInsightsSectionProps {
  data: ExecutiveCommandData;
  onNavigate?: (target: DashboardDrillDownTarget) => void;
}

type DrawerMode = 'targets' | 'projects' | 'committee' | null;

const EmptyState: React.FC<{ label: string }> = ({ label }) => (
  <div className="h-[175px] rounded-xl bg-[var(--color-bg-card-subtle)] border border-dashed border-[var(--color-border)] flex items-center justify-center text-[11px] text-[var(--color-text-muted)] text-center px-3">
    {label}
  </div>
);

const PROJECT_SLICE_COLORS = {
  completed: '#10b981', // emerald
  inProgress: '#06b6d4', // cyan
  delayed: '#f43f5e', // rose
  underReview: '#f59e0b', // amber
};

function formatSignedPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '−' : '';
  return `${sign}${formatPersianNumber(Math.abs(val), 1)}٪`;
}

export const ExecutiveInsightsSection: React.FC<ExecutiveInsightsSectionProps> = ({
  data,
  onNavigate,
}) => {
  const [drawerMode, setDrawerMode] = useState<DrawerMode>(null);

  useEffect(() => {
    if (!drawerMode) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerMode(null);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [drawerMode]);

  const { targetsComparison, projects, committee } = data;

  // داده نمودار میله‌ای هدف در برابر تحقق (نرمال‌شده نسبت به هدف = ۱۰۰٪)
  const targetChartData = useMemo(() => {
    return targetsComparison.items
      .filter((item) => item.actualPctOfTarget !== null)
      .map((item) => ({
        id: item.id,
        name: item.shortLabel,
        label: item.label,
        pctOfTarget: Number((item.actualPctOfTarget ?? 0).toFixed(1)),
        deviationPct: item.deviationPct,
        actual: item.actual,
        target: item.target,
        unit: item.unit,
        isFavorable: item.isFavorable,
        lowerIsBetter: item.lowerIsBetter,
      }));
  }, [targetsComparison.items]);

  // داده نمودار حلقه‌ای وضعیت پروژه‌ها
  const projectDonutData = useMemo(() => {
    const sb = projects.statusBreakdown;
    return [
      { key: 'completed', name: 'پایان‌یافته', value: sb.completed, color: PROJECT_SLICE_COLORS.completed },
      { key: 'inProgress', name: 'در حال پیشرفت', value: sb.inProgress, color: PROJECT_SLICE_COLORS.inProgress },
      { key: 'delayed', name: 'معوق / تأخیر', value: sb.delayed, color: PROJECT_SLICE_COLORS.delayed },
      { key: 'underReview', name: 'تحت بررسی', value: sb.underReview, color: PROJECT_SLICE_COLORS.underReview },
    ].filter((slice) => slice.value > 0);
  }, [projects.statusBreakdown]);

  const hasCommitteeData = committee.hasMinutesData || committee.hasActionsData;
  const realizationPct = committee.realizationRatePct;

  const navigateAndClose = (target: DashboardDrillDownTarget) => {
    setDrawerMode(null);
    onNavigate?.(target);
  };

  return (
    <>
      {/* لایه اول: ۳ کارت بصری جمع‌وجور و کلیک‌پذیر */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* ۱. نمودار مقایسه‌ای هدف در برابر تحقق با درصد انحراف */}
        <button
          type="button"
          onClick={() => setDrawerMode('targets')}
          className="enms-card p-4 text-right flex flex-col gap-2.5 transition-all cursor-pointer hover:border-[var(--color-primary)]/60 group"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-border-subtle)]">
            <div className="flex items-center gap-2 min-w-0">
              <Target className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-[var(--color-text-primary)] truncate">
                  اهداف و انحراف از برنامه
                </h3>
                <span className="text-[10px] text-[var(--color-text-muted)]">
                  تحقق در برابر هدف (خط مبنا = ۱۰۰٪)
                </span>
              </div>
            </div>
            <Maximize2 className="w-3.5 h-3.5 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors shrink-0" />
          </div>

          {!targetsComparison.hasData || targetChartData.length === 0 ? (
            <EmptyState label="بدون داده کافی در JSON برای مقایسه هدف و تحقق دوره فعال." />
          ) : (
            <div className="space-y-2.5 w-full">
              <div className="h-[145px] w-full min-w-0" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={targetChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                    barSize={14}
                  >
                    <XAxis
                      type="number"
                      domain={[0, (dataMax: number) => Math.max(120, Math.ceil(dataMax / 10) * 10)]}
                      tick={{ fontSize: 10, fill: 'var(--color-text-muted)' }}
                      tickFormatter={(v) => `${v}%`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={92}
                      tick={{ fontSize: 10, fill: 'var(--color-text-secondary)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      x={100}
                      stroke="#f59e0b"
                      strokeDasharray="4 3"
                      strokeWidth={1.5}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--color-bg-hover)', opacity: 0.35 }}
                      contentStyle={{
                        background: 'var(--color-bg-card)',
                        border: '1px solid var(--color-border)',
                        borderRadius: '0.5rem',
                        fontSize: '11px',
                        direction: 'rtl',
                        textAlign: 'right',
                      }}
                      formatter={(_value: unknown, _name: unknown, props: any) => {
                        const row = props?.payload;
                        if (!row) return ['', ''];
                        return [
                          `${formatPersianNumber(row.actual, 1)} / ${formatPersianNumber(row.target, 1)} ${row.unit} (${formatSignedPct(row.deviationPct)})`,
                          'تحقق / هدف',
                        ];
                      }}
                    />
                    <Bar dataKey="pctOfTarget" radius={[0, 4, 4, 0]}>
                      {targetChartData.map((entry) => (
                        <Cell
                          key={entry.id}
                          fill={entry.isFavorable ? '#10b981' : '#f43f5e'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* برچسب‌های خلاصه درصد انحراف */}
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[var(--color-border-subtle)]">
                {targetChartData.map((item) => (
                  <span
                    key={item.id}
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${
                      item.isFavorable
                        ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                        : 'bg-rose-500/10 text-rose-500 border-rose-500/30'
                    }`}
                  >
                    {item.name}: {formatSignedPct(item.deviationPct)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </button>

        {/* ۲. نمودار حلقه‌ای وضعیت پروژه‌های انرژی */}
        <button
          type="button"
          onClick={() => setDrawerMode('projects')}
          className="enms-card p-4 text-right flex flex-col gap-2.5 transition-all cursor-pointer hover:border-[var(--color-primary)]/60 group"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-border-subtle)]">
            <div className="flex items-center gap-2 min-w-0">
              <FolderKanban className="w-4 h-4 text-cyan-500 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-[var(--color-text-primary)] truncate">
                  پیشرفت پروژه‌های انرژی
                </h3>
                <span className="text-[10px] text-[var(--color-text-muted)]">
                  تفکیک وضعیت {toPersianDigits(projects.totalProjectsCount)} پروژه ثبت‌شده
                </span>
              </div>
            </div>
            <Maximize2 className="w-3.5 h-3.5 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors shrink-0" />
          </div>

          {projects.totalProjectsCount === 0 || projectDonutData.length === 0 ? (
            <EmptyState label="بدون داده پروژه در فایل energy-projects.json." />
          ) : (
            <div className="flex flex-col gap-2 w-full">
              <div className="relative h-[140px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={projectDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={62}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {projectDonutData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: 'var(--color-bg-card)',
                        border: '1px solid var(--color-border)',
                        borderRadius: '0.5rem',
                        fontSize: '11px',
                        direction: 'rtl',
                      }}
                      formatter={(val: unknown, name: unknown) => [
                        `${toPersianDigits(Number(val) || 0)} پروژه`,
                        String(name || ''),
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-black font-mono text-[var(--color-text-primary)] leading-none">
                    {projects.avgProgressPct !== null
                      ? `${formatPersianNumber(projects.avgProgressPct, 0)}٪`
                      : '—'}
                  </span>
                  <span className="text-[9px] text-[var(--color-text-muted)] mt-1">
                    میانگین پیشرفت
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 border-t border-[var(--color-border-subtle)] text-[10px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-[var(--color-text-secondary)]">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    پایان‌یافته
                  </span>
                  <span className="font-mono font-bold text-[var(--color-text-primary)]">
                    {toPersianDigits(projects.statusBreakdown.completed)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-[var(--color-text-secondary)]">
                    <span className="w-2 h-2 rounded-full bg-cyan-500" />
                    در حال اجرا
                  </span>
                  <span className="font-mono font-bold text-[var(--color-text-primary)]">
                    {toPersianDigits(projects.statusBreakdown.inProgress)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-[var(--color-text-secondary)]">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                    معوق / تأخیر
                  </span>
                  <span className="font-mono font-bold text-[var(--color-text-primary)]">
                    {toPersianDigits(projects.statusBreakdown.delayed)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-[var(--color-text-secondary)]">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    تحت بررسی
                  </span>
                  <span className="font-mono font-bold text-[var(--color-text-primary)]">
                    {toPersianDigits(projects.statusBreakdown.underReview)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </button>

        {/* ۳. کارت خلاصه صورتجلسات کمیته انرژی */}
        <button
          type="button"
          onClick={() => setDrawerMode('committee')}
          className="enms-card p-4 text-right flex flex-col justify-between gap-3 transition-all cursor-pointer hover:border-[var(--color-primary)]/60 group"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-border-subtle)]">
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardList className="w-4 h-4 text-purple-500 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-[var(--color-text-primary)] truncate">
                  صورتجلسات کمیته انرژی
                </h3>
                <span className="text-[10px] text-[var(--color-text-muted)]">
                  پایش جلسات، نرخ تحقق و مصوبات عقب‌افتاده
                </span>
              </div>
            </div>
            <Maximize2 className="w-3.5 h-3.5 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors shrink-0" />
          </div>

          {!hasCommitteeData ? (
            <EmptyState label="بدون داده صورتجلسات یا مصوبات در فایل‌های کمیته انرژی." />
          ) : (
            <div className="flex flex-col justify-between flex-1 gap-3">
              {/* تاریخ آخرین جلسه */}
              <div className="p-2.5 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] text-[var(--color-text-muted)] inline-flex items-center gap-1">
                    <CalendarClock className="w-3 h-3 text-purple-500" /> تاریخ آخرین جلسه
                  </span>
                  <div className="text-sm font-black font-mono text-[var(--color-text-primary)] mt-0.5">
                    {committee.latestMeetingDate
                      ? toPersianDigits(committee.latestMeetingDate)
                      : 'بدون داده'}
                  </div>
                </div>
                {committee.latestMeetingNumber && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-purple-500/12 border border-purple-500/30 text-purple-500 shrink-0">
                    {committee.latestMeetingNumber}
                  </span>
                )}
              </div>

              {/* نرخ تحقق مصوبات */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--color-text-secondary)] font-semibold">
                    نرخ تحقق مصوبات
                  </span>
                  <span className="font-mono font-black text-[var(--color-text-primary)]">
                    {realizationPct !== null
                      ? `${formatPersianNumber(realizationPct, 0)}٪`
                      : 'بدون داده'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--color-bg-app)] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      (realizationPct ?? 0) >= 70
                        ? 'bg-emerald-500'
                        : (realizationPct ?? 0) >= 40
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, realizationPct ?? 0))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] font-mono">
                  <span>
                    انجام‌شده: {toPersianDigits(committee.completedActionsCount)} از{' '}
                    {toPersianDigits(committee.totalActionsCount)}
                  </span>
                  <span>
                    جلسات ثبت‌شده: {toPersianDigits(committee.meetingsCount)}
                  </span>
                </div>
              </div>

              {/* نشانگر مصوبات عقب‌افتاده */}
              <div
                className={`p-2 rounded-lg border flex items-center justify-between text-[11px] ${
                  !committee.hasActionsData
                    ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] text-[var(--color-text-muted)]'
                    : committee.overdueActionsCount > 0
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-500'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  {committee.overdueActionsCount > 0 ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>موارد عقب‌افتاده از سررسید</span>
                </span>
                <span className="font-mono font-black text-xs">
                  {committee.hasActionsData
                    ? `${toPersianDigits(committee.overdueActionsCount)} مورد`
                    : 'بدون داده'}
                </span>
              </div>
            </div>
          )}
        </button>
      </div>

      {/* لایه دوم: Drawer خلاصه با جزئیات و دکمه ورود مستقیم به تب مربوطه */}
      {drawerMode && (
        <div
          className="fixed inset-0 z-50 flex justify-start bg-slate-950/55 backdrop-blur-xs animate-fadeIn"
          dir="rtl"
          onClick={() => setDrawerMode(null)}
        >
          <aside
            className="w-full max-w-lg h-full bg-[var(--color-bg-card)] border-l border-[var(--color-border)] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* هدر دراور */}
            <div className="p-4 border-b border-[var(--color-border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {drawerMode === 'targets' && <Target className="w-5 h-5 text-[var(--color-primary)] shrink-0" />}
                {drawerMode === 'projects' && <FolderKanban className="w-5 h-5 text-cyan-500 shrink-0" />}
                {drawerMode === 'committee' && <ClipboardList className="w-5 h-5 text-purple-500 shrink-0" />}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[var(--color-text-primary)] truncate">
                    {drawerMode === 'targets' && 'جزئیات اهداف و انحراف از برنامه'}
                    {drawerMode === 'projects' && 'جزئیات پیشرفت پروژه‌های انرژی'}
                    {drawerMode === 'committee' && 'خلاصه صورتجلسات و مصوبات کمیته انرژی'}
                  </h3>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    نمای تکمیلی لایه دوم — متصل به فایل‌های JSON در پوشه public
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerMode(null)}
                className="p-1.5 rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-card-subtle)] cursor-pointer"
                title="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* محتوای قابل اسکرول */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {drawerMode === 'targets' && (
                <>
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-[var(--color-text-primary)]">
                      مقایسه عملکرد دوره فعال با هدف خط مبنا
                    </h4>
                    {targetsComparison.items.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-xs text-[var(--color-text-primary)]">
                            {item.label}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--color-text-muted)] mt-0.5">
                            تحقق:{' '}
                            {item.actual !== null
                              ? `${formatPersianNumber(item.actual, 1)} ${item.unit}`
                              : 'بدون داده'}{' '}
                            · هدف:{' '}
                            {item.target !== null
                              ? `${formatPersianNumber(item.target, 1)} ${item.unit}`
                              : 'نامشخص'}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold shrink-0 ${
                            item.deviationPct === null
                              ? 'bg-[var(--color-bg-card)] text-[var(--color-text-muted)] border-[var(--color-border)]'
                              : item.isFavorable
                              ? 'bg-emerald-500/12 text-emerald-500 border-emerald-500/30'
                              : 'bg-rose-500/12 text-rose-500 border-rose-500/30'
                          }`}
                        >
                          {item.deviationPct !== null ? formatSignedPct(item.deviationPct) : 'بدون داده'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {targetsComparison.cascadedTargets.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-[var(--color-border-subtle)]">
                      <h4 className="text-xs font-bold text-[var(--color-text-primary)]">
                        اهداف آبشاری ثبت‌شده ({toPersianDigits(targetsComparison.cascadedTargets.length)} مورد)
                      </h4>
                      {targetsComparison.cascadedTargets.map((t) => (
                        <div
                          key={t.id}
                          className="p-2.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border-subtle)] space-y-1 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--color-text-primary)]">
                              {t.kpiTitle}
                            </span>
                            <span className="font-mono text-emerald-500 font-bold shrink-0">
                              −{formatPersianNumber(t.expectedSavingPct, 1)}٪
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] font-mono">
                            <span>
                              مبنا: {formatPersianNumber(t.baselineValue, 1)} ← هدف: {formatPersianNumber(t.targetValue, 1)} {t.unit}
                            </span>
                            <span>{t.department}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {drawerMode === 'projects' && (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                      <span className="block text-[10px] text-[var(--color-text-muted)]">بودجه CAPEX</span>
                      <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] mt-0.5">
                        {projects.totalCapexBudgetMR !== null
                          ? formatPersianNumber(projects.totalCapexBudgetMR, 0)
                          : '—'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                      <span className="block text-[10px] text-[var(--color-text-muted)]">هزینه‌شده</span>
                      <span className="block text-xs font-bold font-mono text-cyan-500 mt-0.5">
                        {projects.totalCapexSpentMR !== null
                          ? formatPersianNumber(projects.totalCapexSpentMR, 0)
                          : '—'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                      <span className="block text-[10px] text-[var(--color-text-muted)]">جذب بودجه</span>
                      <span className="block text-xs font-bold font-mono text-[var(--color-primary)] mt-0.5">
                        {projects.capexBurnPct !== null
                          ? `${formatPersianNumber(projects.capexBurnPct, 0)}٪`
                          : '—'}
                      </span>
                    </div>
                  </div>
                  <p className="text-[10px] text-[var(--color-text-muted)]">
                    مبالغ بر حسب میلیون ریال است.
                  </p>

                  {projects.allProjects.length === 0 ? (
                    <EmptyState label="بدون داده پروژه برای نمایش." />
                  ) : (
                    <div className="space-y-2">
                      {projects.allProjects.map((p) => (
                        <div
                          key={p.id}
                          className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono text-[10px] text-[var(--color-text-muted)]">
                                {p.id}
                              </span>
                              <div className="text-xs font-bold text-[var(--color-text-primary)]">
                                {p.title}
                              </div>
                            </div>
                            <span className="font-mono text-xs font-black text-[var(--color-primary)] shrink-0">
                              {toPersianDigits(p.progressPct)}٪
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[var(--color-bg-app)] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                p.progressPct >= 100
                                  ? 'bg-emerald-500'
                                  : p.priority.includes('فوق بحرانی')
                                  ? 'bg-rose-500'
                                  : 'bg-cyan-500'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, p.progressPct))}%` }}
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-text-muted)]">
                            <span>
                              {p.department} · {p.phase}
                              {p.projectManager ? ` · ${p.projectManager}` : ''}
                            </span>
                            <span className="font-semibold text-[var(--color-text-secondary)]">
                              {p.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {drawerMode === 'committee' && (
                <>
                  {/* آمار خلاصه کمیته */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                      <span className="block text-[10px] text-[var(--color-text-muted)]">نرخ تحقق</span>
                      <span className="block text-xs font-bold font-mono text-emerald-500 mt-0.5">
                        {realizationPct !== null
                          ? `${formatPersianNumber(realizationPct, 0)}٪`
                          : 'بدون داده'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                      <span className="block text-[10px] text-[var(--color-text-muted)]">عقب‌افتاده</span>
                      <span
                        className={`block text-xs font-bold font-mono mt-0.5 ${
                          committee.overdueActionsCount > 0 ? 'text-rose-500' : 'text-emerald-500'
                        }`}
                      >
                        {committee.hasActionsData
                          ? `${toPersianDigits(committee.overdueActionsCount)} مورد`
                          : '—'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                      <span className="block text-[10px] text-[var(--color-text-muted)]">جلسات ثبت‌شده</span>
                      <span className="block text-xs font-bold font-mono text-purple-500 mt-0.5">
                        {toPersianDigits(committee.meetingsCount)}
                      </span>
                    </div>
                  </div>

                  {/* صورتجلسات اخیر */}
                  {committee.recentMinutes.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-[var(--color-text-primary)]">
                        صورتجلسات ثبت‌شده
                      </h4>
                      {committee.recentMinutes.map((m) => (
                        <div
                          key={m.id}
                          className="p-3 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--color-text-muted)]">
                            <span className="font-bold text-purple-500">{m.meetingNumber}</span>
                            <span>{toPersianDigits(m.date)}</span>
                          </div>
                          <div className="text-xs font-semibold text-[var(--color-text-primary)] leading-snug">
                            {m.title}
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] pt-1">
                            <span>{m.chairperson}</span>
                            <span className="font-mono">
                              {toPersianDigits(m.decisionsCount)} مصوبه · {toPersianDigits(m.attendeesCount)} حاضر
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* وضعیت مصوبات کمیته */}
                  {committee.actionItemsSummary.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-[var(--color-border-subtle)]">
                      <h4 className="text-xs font-bold text-[var(--color-text-primary)]">
                        مصوبات و پیگیری اقدامات ({toPersianDigits(committee.actionItemsSummary.length)} مورد)
                      </h4>
                      {committee.actionItemsSummary.map((a) => (
                        <div
                          key={a.id}
                          className={`p-2.5 rounded-lg border space-y-1 text-[11px] ${
                            a.isOverdue
                              ? 'bg-rose-500/5 border-rose-500/35'
                              : 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border-subtle)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-[var(--color-text-primary)] leading-snug">
                              {a.title}
                            </span>
                            <span className="font-mono font-bold text-[10px] shrink-0">
                              {toPersianDigits(a.progressPct)}٪
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-text-muted)]">
                            <span>
                              {a.responsible} · سررسید:{' '}
                              <span className="font-mono">{toPersianDigits(a.deadline)}</span>
                            </span>
                            <span
                              className={`font-bold ${
                                a.isCompleted
                                  ? 'text-emerald-500'
                                  : a.isOverdue
                                  ? 'text-rose-500'
                                  : 'text-amber-500'
                              }`}
                            >
                              {a.isCompleted ? 'تکمیل‌شده' : a.isOverdue ? 'عقب‌افتاده' : a.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* فوتر با دکمه ورود به تب مربوطه */}
            <div className="p-4 border-t border-[var(--color-border)] bg-[var(--color-bg-card-subtle)] flex flex-wrap items-center justify-between gap-2">
              {drawerMode === 'targets' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigateAndClose({
                        mainTab: '04-energy-performance',
                        subTab: 'enpis',
                      })
                    }
                    className="enms-button enms-button-primary text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>ورود به شاخص‌های EnPI</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigateAndClose({
                        mainTab: '06-energy-objectives-projects',
                        subTab: 'targets',
                      })
                    }
                    className="enms-button enms-button-secondary text-xs cursor-pointer"
                  >
                    آبشار اهداف
                  </button>
                </>
              )}

              {drawerMode === 'projects' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigateAndClose({
                        mainTab: '06-energy-objectives-projects',
                        subTab: 'tracker',
                      })
                    }
                    className="enms-button enms-button-primary text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>ورود به کارتابل پروژه‌های انرژی</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigateAndClose({
                        mainTab: '06-energy-objectives-projects',
                        subTab: 'opportunities',
                      })
                    }
                    className="enms-button enms-button-secondary text-xs cursor-pointer"
                  >
                    بانک فرصت‌ها
                  </button>
                </>
              )}

              {drawerMode === 'committee' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigateAndClose({
                        mainTab: '05-energy-committee',
                        subTab: 'minutes',
                      })
                    }
                    className="enms-button enms-button-primary text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>ورود به صورتجلسات کمیته</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigateAndClose({
                        mainTab: '05-energy-committee',
                        subTab: 'actions',
                      })
                    }
                    className="enms-button enms-button-secondary text-xs cursor-pointer"
                  >
                    پیگیری مصوبات
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
