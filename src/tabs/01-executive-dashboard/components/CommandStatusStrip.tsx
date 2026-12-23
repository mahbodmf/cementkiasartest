import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlock,
  XCircle,
  Scale,
} from 'lucide-react';
import {
  DashboardDrillDownTarget,
  ExecutiveCommandData,
} from '../hooks/useExecutiveCommandData';
import { toPersianDigits } from '../../../utils/persianUtils';

interface CommandStatusStripProps {
  data: ExecutiveCommandData;
  onNavigate?: (target: DashboardDrillDownTarget) => void;
}

const ROLE_LABELS: Record<ExecutiveCommandData['audit']['userRole'], string> = {
  manager: 'مدیر انرژی',
  operator: 'اپراتور',
  auditor: 'ممیز (فقط‌خواندنی)',
};

export const CommandStatusStrip: React.FC<CommandStatusStripProps> = ({ data, onNavigate }) => {
  const [showHealthDetails, setShowHealthDetails] = useState(false);
  const { healthySourcesCount, totalSourcesCount, errorSources, sources, audit, kpis, governance } = data;

  const hasErrors = errorSources.length > 0;
  const coveragePct = totalSourcesCount > 0 ? Math.round((healthySourcesCount / totalSourcesCount) * 100) : 0;

  return (
    <div className="enms-card p-3.5 space-y-3">
      {/* ردیف اصلی وضعیت فرماندهی */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-9 h-9 rounded-lg bg-[var(--color-primary-bg)] border border-[var(--color-primary)]/30 flex items-center justify-center text-[var(--color-primary)] shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-[var(--color-text-primary)]">
                مرکز فرماندهی یکپارچه ISO 50001:2018
              </h2>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)]">
                {data.periodLabel}
              </span>
              {data.realDaysInPeriod > 0 && (
                <span className="text-[10px] text-[var(--color-text-muted)] font-mono">
                  ({toPersianDigits(data.realDaysInPeriod)} روز دارای داده)
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
              تجمیع زنده داده‌های عملیات، پایش EnPI/CUSUM، اهداف و پروژه‌ها، الزامات قانونی و آمادگی ممیزی
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={data.refreshAll}
          disabled={data.isLoading}
          className="enms-button enms-button-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5 self-start lg:self-auto shrink-0 cursor-pointer disabled:opacity-50"
          title="بازخوانی تمام فایل‌های JSON از /config و /data"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${data.isLoading ? 'animate-spin' : ''}`} />
          <span>بروزرسانی داده‌ها</span>
        </button>
      </div>

      {/* نوار شاخص‌های وضعیت داده و انطباق */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2.5 border-t border-[var(--color-border-subtle)]">
        {/* ۱. پوشش و سلامت فایل‌های JSON */}
        <button
          type="button"
          onClick={() => setShowHealthDetails((prev) => !prev)}
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-right transition-colors cursor-pointer ${
            hasErrors
              ? 'bg-rose-500/10 border-rose-500/35 hover:border-rose-500/60'
              : 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)] hover:border-[var(--color-primary)]/50'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Database className={`w-4 h-4 shrink-0 ${hasErrors ? 'text-rose-500' : 'text-emerald-500'}`} />
            <div className="min-w-0">
              <span className="block text-[10px] text-[var(--color-text-muted)]">پوشش منابع JSON</span>
              <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] truncate">
                {toPersianDigits(healthySourcesCount)} از {toPersianDigits(totalSourcesCount)} ({toPersianDigits(coveragePct)}٪)
              </span>
            </div>
          </div>
          {showHealthDetails ? (
            <ChevronUp className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
          )}
        </button>

        {/* ۲. انحرافات فعال */}
        <button
          type="button"
          onClick={() => onNavigate?.({ mainTab: '04-energy-performance', subTab: 'deviations-events' })}
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-right transition-colors cursor-pointer ${
            !kpis.cusum.hasData
              ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)]'
              : kpis.cusum.activeDeviationsCount > 0
              ? 'bg-amber-500/10 border-amber-500/35 hover:border-amber-500/60'
              : 'bg-emerald-500/10 border-emerald-500/30 hover:border-emerald-500/60'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                !kpis.cusum.hasData
                  ? 'text-[var(--color-text-muted)]'
                  : kpis.cusum.activeDeviationsCount > 0
                  ? 'text-amber-500'
                  : 'text-emerald-500'
              }`}
            />
            <div className="min-w-0">
              <span className="block text-[10px] text-[var(--color-text-muted)]">انحرافات فعال دوره</span>
              <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] truncate">
                {!kpis.cusum.hasData
                  ? 'بدون داده'
                  : kpis.cusum.activeDeviationsCount > 0
                  ? `${toPersianDigits(kpis.cusum.activeDeviationsCount)} روز (آستانه ±${toPersianDigits(audit.deviationThresholdPct)}٪)`
                  : 'بدون انحراف از آستانه'}
              </span>
            </div>
          </div>
        </button>

        {/* ۳. وضعیت انطباق قانونی */}
        <button
          type="button"
          onClick={() => onNavigate?.({ mainTab: '02-organization-context', subTab: 'legal-requirements' })}
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-right transition-colors cursor-pointer ${
            !governance.hasLegalData
              ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)]'
              : governance.nonCompliantCount > 0
              ? 'bg-rose-500/10 border-rose-500/30 hover:border-rose-500/60'
              : 'bg-emerald-500/10 border-emerald-500/30 hover:border-emerald-500/60'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Scale
              className={`w-4 h-4 shrink-0 ${
                !governance.hasLegalData
                  ? 'text-[var(--color-text-muted)]'
                  : governance.nonCompliantCount > 0
                  ? 'text-rose-500'
                  : 'text-emerald-500'
              }`}
            />
            <div className="min-w-0">
              <span className="block text-[10px] text-[var(--color-text-muted)]">انطباق الزامات قانونی</span>
              <span className="block text-xs font-bold font-mono text-[var(--color-text-primary)] truncate">
                {!governance.hasLegalData
                  ? 'بدون داده'
                  : governance.nonCompliantCount > 0
                  ? `${toPersianDigits(governance.nonCompliantCount)} عدم انطباق از ${toPersianDigits(governance.legalTotalCount)}`
                  : `${toPersianDigits(Math.round(governance.complianceRatioPct ?? 0))}٪ منطبق`}
              </span>
            </div>
          </div>
        </button>

        {/* ۴. نقش کاربر و قفل ممیزی */}
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
            audit.isReadOnly
              ? 'bg-purple-500/10 border-purple-500/35'
              : 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {audit.isReadOnly ? (
              <Lock className="w-4 h-4 text-purple-500 shrink-0" />
            ) : (
              <Unlock className="w-4 h-4 text-emerald-500 shrink-0" />
            )}
            <div className="min-w-0">
              <span className="block text-[10px] text-[var(--color-text-muted)]">نقش / قفل ممیزی</span>
              <span className="block text-xs font-bold text-[var(--color-text-primary)] truncate">
                {ROLE_LABELS[audit.userRole]} · {audit.auditLockEnabled ? 'قفل فعال' : 'باز'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ماتریس سلامت تک‌تک منابع JSON (قابل باز و بسته شدن) */}
      {showHealthDetails && (
        <div className="pt-3 border-t border-[var(--color-border-subtle)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 animate-fadeIn">
          {sources.map((src) => {
            const isOk = src.status === 'ok';
            const isEmpty = src.status === 'empty';
            return (
              <div
                key={src.key}
                className={`p-2 rounded-lg border text-[11px] flex items-start gap-2 ${
                  isOk
                    ? 'bg-[var(--color-bg-card-subtle)] border-[var(--color-border)]'
                    : isEmpty
                    ? 'bg-amber-500/5 border-amber-500/30'
                    : 'bg-rose-500/5 border-rose-500/30'
                }`}
                title={src.errorMessage || src.filePath}
              >
                {isOk ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                ) : isEmpty ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-[var(--color-text-primary)] truncate">
                      {src.label}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--color-text-muted)] shrink-0">
                      {isOk
                        ? `${toPersianDigits(src.recordCount)} رکورد`
                        : isEmpty
                        ? 'خالی'
                        : 'خطا'}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-[var(--color-text-muted)] truncate mt-0.5" dir="ltr">
                    {src.filePath}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
