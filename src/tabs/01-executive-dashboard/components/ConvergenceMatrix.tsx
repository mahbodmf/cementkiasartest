import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Factory,
  Flame,
  Scale,
  ShieldAlert,
  Target,
  TrendingDown,
  Users2,
  Zap,
} from 'lucide-react';
import {
  DashboardDrillDownTarget,
  ExecutiveCommandData,
} from '../hooks/useExecutiveCommandData';
import { formatPersianNumber, toPersianDigits } from '../../../utils/persianUtils';

interface ConvergenceMatrixProps {
  data: ExecutiveCommandData;
  onNavigate?: (target: DashboardDrillDownTarget) => void;
}

const EmptyBlock: React.FC<{ text: string }> = ({ text }) => (
  <div className="p-4 rounded-xl bg-[var(--color-bg-card-subtle)] border border-dashed border-[var(--color-border)] text-center text-[11px] text-[var(--color-text-muted)]">
    {text}
  </div>
);

export const ConvergenceMatrix: React.FC<ConvergenceMatrixProps> = ({ data, onNavigate }) => {
  const { operations, deviations, projects, governance, committee } = data;

  const legalTotal = governance.legalTotalCount || 1;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* ۱. خلاصه عملیات، توقفات و دپو */}
      <section className="enms-card p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--color-border-subtle)]">
          <div className="flex items-center gap-2">
            <Factory className="w-4 h-4 text-cyan-500" />
            <h3 className="text-xs font-bold text-[var(--color-text-primary)]">
              خلاصه عملیات، توقفات و دپو
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate?.({ mainTab: '02-5-operations', subTab: 'stops' })}
              className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 transition-colors cursor-pointer"
            >
              توقفات
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.({ mainTab: '02-5-operations', subTab: 'dispatch' })}
              className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 transition-colors cursor-pointer inline-flex items-center gap-1"
            >
              <span>دپو و سیلوها</span>
              <ArrowLeft className="w-3 h-3" />
            </button>
          </div>
        </div>

        {!operations.hasData ? (
          <EmptyBlock text="بدون داده عملیاتی در فایل‌های JSON برای دوره انتخاب‌شده." />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                <span className="block text-[10px] text-[var(--color-text-muted)]">تولید کلینکر</span>
                <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] mt-0.5">
                  {operations.totalClinkerTon !== null
                    ? `${formatPersianNumber(Math.round(operations.totalClinkerTon))} تن`
                    : 'بدون داده'}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                <span className="block text-[10px] text-[var(--color-text-muted)]">تولید سیمان</span>
                <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] mt-0.5">
                  {operations.totalCementTon !== null
                    ? `${formatPersianNumber(Math.round(operations.totalCementTon))} تن`
                    : 'بدون داده'}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                <span className="block text-[10px] text-[var(--color-text-muted)]">تحویل کل</span>
                <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] mt-0.5">
                  {operations.totalDispatchTon !== null
                    ? `${formatPersianNumber(Math.round(operations.totalDispatchTon))} تن`
                    : 'بدون داده'}
                </span>
              </div>
            </div>

            {/* توقفات کلیدی دپارتمان‌ها */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border-subtle)]">
              <span className="text-[var(--color-text-secondary)] font-semibold">ساعات توقف ثبت‌شده:</span>
              {operations.stopDaysCount > 0 ? (
                <div className="flex flex-wrap items-center gap-3 font-mono">
                  <span>
                    کوره:{' '}
                    <strong className="text-rose-500">
                      {formatPersianNumber(operations.kilnStopHours ?? 0, 1)} س
                    </strong>
                  </span>
                  <span>
                    آسیاب سیمان:{' '}
                    <strong className="text-amber-500">
                      {formatPersianNumber(operations.cementMillStopHours ?? 0, 1)} س
                    </strong>
                  </span>
                  <span>
                    آسیاب مواد:{' '}
                    <strong className="text-[var(--color-text-primary)]">
                      {formatPersianNumber(operations.rawMillStopHours ?? 0, 1)} س
                    </strong>
                  </span>
                </div>
              ) : (
                <span className="text-[var(--color-text-muted)]">بدون داده توقف</span>
              )}
            </div>

            {/* وضعیت سیلوها */}
            {operations.silos.length > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)]">
                  <span>آخرین سطح پرشدگی سیلوها</span>
                  {operations.latestDate && (
                    <span className="font-mono">{toPersianDigits(operations.latestDate)}</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {operations.silos.map((s) => {
                    const barColor =
                      s.status === 'critical-high' || s.status === 'critical-low'
                        ? 'bg-rose-500'
                        : s.status === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';
                    return (
                      <div key={s.key} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-[var(--color-text-secondary)]">{s.label}</span>
                          <span className="font-mono font-bold text-[var(--color-text-primary)]">
                            {formatPersianNumber(s.percent, 0)}٪
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--color-bg-app)] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${Math.min(100, Math.max(0, s.percent))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="text-[10px] text-[var(--color-text-muted)] text-center py-1">
                داده سطح سیلوها برای این دوره ثبت نشده است.
              </div>
            )}
          </div>
        )}
      </section>

      {/* ۲. انحرافات برتر EnPI / CUSUM */}
      <section className="enms-card p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--color-border-subtle)]">
          <div className="flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-rose-500" />
            <h3 className="text-xs font-bold text-[var(--color-text-primary)]">
              انحرافات برتر EnPI و CUSUM
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate?.({ mainTab: '04-energy-performance', subTab: 'cusum' })}
              className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 transition-colors cursor-pointer"
            >
              CUSUM
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.({ mainTab: '04-energy-performance', subTab: 'deviations-events' })}
              className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 transition-colors cursor-pointer inline-flex items-center gap-1"
            >
              <span>دفتر انحرافات</span>
              <ArrowLeft className="w-3 h-3" />
            </button>
          </div>
        </div>

        {!deviations.hasData ? (
          <EmptyBlock text="بدون داده SEC در فایل‌های JSON برای تحلیل انحراف در این دوره." />
        ) : deviations.topDays.length === 0 ? (
          <div className="p-4 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <div>
              <div className="font-bold">بدون انحراف فراتر از آستانه مجاز</div>
              <div className="text-[11px] opacity-85 mt-0.5">
                از {toPersianDigits(deviations.totalAnalyzedDays)} روز پایش‌شده، موردی بالاتر از آستانه ±{toPersianDigits(data.audit.deviationThresholdPct)}٪ ثبت نشده است.
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)]">
              <span>
                نمایش {toPersianDigits(deviations.topDays.length)} روز بحرانی از مجموع{' '}
                <strong className="font-mono text-[var(--color-text-primary)]">
                  {toPersianDigits(deviations.deviatedDaysCount)}
                </strong>{' '}
                روز انحراف
              </span>
              {deviations.activeRevisionCode && (
                <span className="font-mono">مبنا: {deviations.activeRevisionCode}</span>
              )}
            </div>

            <div className="space-y-1.5">
              {deviations.topDays.map((day) => (
                <button
                  key={`${day.periodKey}-${day.jalaliDate}`}
                  type="button"
                  onClick={() => onNavigate?.({ mainTab: '04-energy-performance', subTab: 'deviations-events' })}
                  className="w-full p-2.5 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] hover:border-rose-500/45 transition-colors text-right flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-xs text-[var(--color-text-primary)]">
                        {toPersianDigits(day.jalaliDate)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                          day.kind === 'both'
                            ? 'bg-rose-500/12 text-rose-500 border-rose-500/30'
                            : day.kind === 'thermal'
                            ? 'bg-amber-500/12 text-amber-500 border-amber-500/30'
                            : 'bg-cyan-500/12 text-cyan-500 border-cyan-500/30'
                        }`}
                      >
                        {day.kind === 'both' ? (
                          <>
                            <Flame className="w-2.5 h-2.5" />
                            <Zap className="w-2.5 h-2.5" />
                            <span>حرارتی و برقی</span>
                          </>
                        ) : day.kind === 'thermal' ? (
                          <>
                            <Flame className="w-2.5 h-2.5" />
                            <span>حرارتی</span>
                          </>
                        ) : (
                          <>
                            <Zap className="w-2.5 h-2.5" />
                            <span>الکتریکی</span>
                          </>
                        )}
                      </span>
                    </div>
                    {day.stopCause && (
                      <p className="text-[10px] text-[var(--color-text-muted)] truncate mt-0.5">
                        {day.stopCause}
                      </p>
                    )}
                  </div>
                  <div className="text-left shrink-0 font-mono">
                    <span className="text-xs font-black text-rose-500">
                      +{formatPersianNumber(day.worstPct, 1)}٪
                    </span>
                    {day.stopHours > 0 && (
                      <span className="block text-[10px] text-[var(--color-text-muted)]">
                        {formatPersianNumber(day.stopHours, 1)} س توقف
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ۳. پیشرفت اهداف، پروژه‌های انرژی و طرح‌های اقدام */}
      <section className="enms-card p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--color-border-subtle)]">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[var(--color-primary)]" />
            <h3 className="text-xs font-bold text-[var(--color-text-primary)]">
              پیشرفت اهداف و پروژه‌های انرژی
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate?.({ mainTab: '06-energy-objectives-projects', subTab: 'targets' })}
              className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 transition-colors cursor-pointer"
            >
              اهداف
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.({ mainTab: '06-energy-objectives-projects', subTab: 'tracker' })}
              className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 transition-colors cursor-pointer inline-flex items-center gap-1"
            >
              <span>پروژه‌ها</span>
              <ArrowLeft className="w-3 h-3" />
            </button>
          </div>
        </div>

        {!projects.hasData ? (
          <EmptyBlock text="بدون داده در فایل‌های اهداف و پروژه‌های انرژی (energy-projects.json)." />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                <span className="block text-[10px] text-[var(--color-text-muted)]">پروژه‌های فعال / کل</span>
                <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] mt-0.5">
                  {toPersianDigits(projects.activeProjectsCount)} / {toPersianDigits(projects.totalProjectsCount)}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                <span className="block text-[10px] text-[var(--color-text-muted)]">میانگین پیشرفت</span>
                <span className="block text-xs font-bold font-mono text-[var(--color-primary)] mt-0.5">
                  {projects.avgProgressPct !== null
                    ? `${formatPersianNumber(projects.avgProgressPct, 0)}٪`
                    : 'بدون داده'}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)]">
                <span className="block text-[10px] text-[var(--color-text-muted)]">جذب بودجه CAPEX</span>
                <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] mt-0.5">
                  {projects.capexBurnPct !== null
                    ? `${formatPersianNumber(projects.capexBurnPct, 0)}٪`
                    : 'بدون داده'}
                </span>
              </div>
            </div>

            {projects.topProjects.length > 0 && (
              <div className="space-y-2">
                {projects.topProjects.map((p) => {
                  const isCrit = p.priority.includes('فوق بحرانی');
                  const barClass =
                    p.progressPct >= 100
                      ? 'bg-emerald-500'
                      : isCrit
                      ? 'bg-rose-500'
                      : 'bg-[var(--color-primary)]';
                  return (
                    <div
                      key={p.id}
                      className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border-subtle)] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[var(--color-text-primary)] truncate">
                          {p.title}
                        </span>
                        <span className="font-mono font-bold text-[var(--color-text-primary)] shrink-0">
                          {toPersianDigits(p.progressPct)}٪
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--color-bg-app)] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barClass}`}
                          style={{ width: `${Math.min(100, Math.max(0, p.progressPct))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)]">
                        <span>{p.department} · {p.phase}</span>
                        <span className={isCrit ? 'text-rose-500 font-bold' : ''}>{p.priority}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] pt-1 border-t border-[var(--color-border-subtle)]">
              <span>
                فرصت‌ها: {toPersianDigits(projects.opportunitiesCount)} · اهداف آبشاری: {toPersianDigits(projects.targetsCount)}
              </span>
              {projects.actionPlansCount > 0 && (
                <span>
                  EnOPs: {toPersianDigits(projects.actionPlansCount)} مورد ({formatPersianNumber(projects.actionPlansAvgProgressPct ?? 0, 0)}٪)
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ۴. ریسک‌های بحرانی، الزامات قانونی و آمادگی ممیزی */}
      <section className="enms-card p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--color-border-subtle)]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500" />
            <h3 className="text-xs font-bold text-[var(--color-text-primary)]">
              ریسک‌های بحرانی، الزامات قانونی و کمیته
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate?.({ mainTab: '02-organization-context', subTab: 'legal-requirements' })}
              className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 transition-colors cursor-pointer"
            >
              قوانین
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.({ mainTab: '05-energy-committee', subTab: 'actions' })}
              className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 transition-colors cursor-pointer inline-flex items-center gap-1"
            >
              <span>مصوبات کمیته</span>
              <ArrowLeft className="w-3 h-3" />
            </button>
          </div>
        </div>

        {!governance.hasLegalData && !governance.hasSwotData && !committee.hasActionsData ? (
          <EmptyBlock text="بدون داده برای الزامات قانونی، ریسک‌ها و مصوبات کمیته." />
        ) : (
          <div className="space-y-3">
            {/* نوار توزیع وضعیت انطباق قانونی */}
            {governance.hasLegalData && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-[var(--color-text-secondary)] font-semibold inline-flex items-center gap-1">
                    <Scale className="w-3 h-3" /> توزیع انطباق الزامات قانونی ({toPersianDigits(governance.legalTotalCount)} مورد)
                  </span>
                  {governance.maxRpn !== null && (
                    <span className="font-mono text-rose-500 font-bold">
                      بیشترین RPN: {toPersianDigits(governance.maxRpn)}
                    </span>
                  )}
                </div>
                <div className="h-2 rounded-full overflow-hidden flex bg-[var(--color-bg-app)]">
                  {governance.compliantCount > 0 && (
                    <div
                      className="bg-emerald-500"
                      style={{ width: `${(governance.compliantCount / legalTotal) * 100}%` }}
                      title={`منطبق: ${governance.compliantCount}`}
                    />
                  )}
                  {governance.monitoringCount > 0 && (
                    <div
                      className="bg-cyan-500"
                      style={{ width: `${(governance.monitoringCount / legalTotal) * 100}%` }}
                      title={`نیازمند پایش: ${governance.monitoringCount}`}
                    />
                  )}
                  {governance.inProgressCount > 0 && (
                    <div
                      className="bg-amber-500"
                      style={{ width: `${(governance.inProgressCount / legalTotal) * 100}%` }}
                      title={`در حال پیاده‌سازی: ${governance.inProgressCount}`}
                    />
                  )}
                  {governance.nonCompliantCount > 0 && (
                    <div
                      className="bg-rose-500"
                      style={{ width: `${(governance.nonCompliantCount / legalTotal) * 100}%` }}
                      title={`عدم انطباق: ${governance.nonCompliantCount}`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[var(--color-text-muted)]">
                  <span className="text-emerald-500 font-semibold">منطبق: {toPersianDigits(governance.compliantCount)}</span>
                  <span className="text-cyan-500 font-semibold">پایش: {toPersianDigits(governance.monitoringCount)}</span>
                  <span className="text-amber-500 font-semibold">در حال اجرا: {toPersianDigits(governance.inProgressCount)}</span>
                  <span className="text-rose-500 font-bold">عدم انطباق: {toPersianDigits(governance.nonCompliantCount)}</span>
                </div>
              </div>
            )}

            {/* مهم‌ترین الزامات دارای ریسک بالا */}
            {governance.criticalLegalItems.length > 0 && (
              <div className="space-y-1.5">
                {governance.criticalLegalItems.map((item) => (
                  <div
                    key={item.key}
                    className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border-subtle)] flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--color-text-primary)] truncate">
                        {item.reference}
                      </div>
                      <div className="text-[10px] text-[var(--color-text-muted)] truncate">
                        {item.complianceStatus} · {item.responsible}
                      </div>
                    </div>
                    {item.rpn > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/12 border border-rose-500/30 text-rose-500 font-mono font-bold text-[10px] shrink-0">
                        RPN {toPersianDigits(item.rpn)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* تهدیدهای برتر استخراج‌شده از SWOT واقعی */}
            {governance.topThreats.length > 0 && (
              <div className="pt-1.5 border-t border-[var(--color-border-subtle)] space-y-1">
                <div className="text-[10px] text-[var(--color-text-muted)] font-semibold flex items-center justify-between">
                  <span className="inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 text-amber-500" /> تهدیدهای کلیدی بافت سازمان (SWOT)
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate?.({ mainTab: '02-organization-context', subTab: 'scope' })}
                    className="text-[var(--color-primary)] hover:underline cursor-pointer"
                  >
                    مشاهده تحلیل
                  </button>
                </div>
                {governance.topThreats.slice(0, 2).map((t) => (
                  <div
                    key={t.code}
                    className="flex items-center justify-between gap-2 text-[10px] text-[var(--color-text-secondary)]"
                  >
                    <span className="truncate">
                      <strong className="font-mono text-amber-500">{t.code}:</strong> {t.description}
                    </span>
                    <span className="font-mono text-[var(--color-text-muted)] shrink-0">
                      {formatPersianNumber(t.weightedScore, 2)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* خلاصه مصوبات کمیته و آخرین جلسه */}
            <div className="p-2 rounded-lg bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex items-center justify-between gap-2 text-[10px]">
              <span className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                <Users2 className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                {committee.hasActionsData ? (
                  <span>
                    مصوبات کمیته: <strong className="font-mono text-[var(--color-text-primary)]">{toPersianDigits(committee.openActionsCount)} باز</strong> از {toPersianDigits(committee.totalActionsCount)}
                    {committee.criticalOpenCount > 0 && (
                      <span className="text-rose-500 font-bold"> ({toPersianDigits(committee.criticalOpenCount)} بحرانی)</span>
                    )}
                  </span>
                ) : (
                  <span>بدون داده مصوبات کمیته</span>
                )}
              </span>
              {committee.latestMeetingNumber && (
                <span className="font-mono text-[var(--color-text-muted)] shrink-0">
                  آخرین جلسه: {committee.latestMeetingNumber}
                </span>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
