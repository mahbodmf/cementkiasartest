import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useData } from '../../../context/DataContext';
import {
  PARITY_DATASET_IDS,
  ParityDatasetId,
  ParityStatus,
  SourceMode,
} from '../../../services/timeseriesParityAdapter';
import { toPersianDigits } from '../../../utils/persianUtils';

function formatNum(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return toPersianDigits(rounded.toLocaleString('en-US'));
}

function getStatusBadge(status: ParityStatus): { label: string; className: string } {
  switch (status) {
    case 'matched':
      return { label: 'تطابق کامل', className: 'badge-success' };
    case 'root-stale':
      return { label: 'فایل ریشه قدیمی', className: 'badge-warning' };
    case 'missing-root':
      return { label: 'ریشه مفقود (پشتیبان فعال)', className: 'badge-danger' };
    case 'discrepancy':
    default:
      return { label: 'اختلاف عددی', className: 'badge-warning' };
  }
}

function getSourceLabel(mode: SourceMode): string {
  switch (mode) {
    case 'derived-fallback':
      return 'لاگ ۲۵ماهه (جایگزین)';
    case 'root+derived-supplement':
      return 'ریشه + تکمیل از لاگ';
    case 'root':
    default:
      return 'فایل ریشه (Root)';
  }
}

export const ParityDiagnosticPanel: React.FC = () => {
  const { parityReport, parityLoading, refreshParityReport } = useData();
  const [isOpen, setIsOpen] = useState(false);
  const [expandedDataset, setExpandedDataset] = useState<ParityDatasetId | null>('enpi-performance');

  const overallBadge =
    parityReport?.overallStatus === 'critical'
      ? { label: 'ناسازگاری واحد / مفقودی ریشه', cls: 'text-red-500 border-red-500/30 bg-red-500/10' }
      : parityReport?.overallStatus === 'warning'
      ? { label: 'اختلاف عددی شناسایی‌شده', cls: 'text-amber-500 border-amber-500/30 bg-amber-500/10' }
      : parityReport?.overallStatus === 'ok'
      ? { label: 'تطابق کامل', cls: 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10' }
      : { label: 'در حال پایش', cls: 'text-[var(--color-text-muted)] border-[var(--color-border)] bg-[var(--color-bg-card-subtle)]' };

  return (
    <div className="enms-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[var(--color-bg-card-subtle)]">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex flex-1 min-w-[260px] items-center justify-between gap-3 text-right cursor-pointer"
          aria-expanded={isOpen}
        >
          <div className="flex items-center gap-2.5">
            <Activity className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
            <div>
              <div className="text-xs sm:text-sm font-bold text-[var(--color-text-primary)]">
                گزارش تطابق عددی و سلامت منبع (Root در برابر لاگ‌های ۲۵ماهه)
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                بررسی هم‌خوانی ۵ سری زمانی ۹۰روزه ریشه با لاگ‌های ۲۵ماهه و وضعیت آداپتور پشتیبان
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${overallBadge.cls}`}>
              {parityReport?.overallStatus === 'ok' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>{parityLoading ? 'در حال محاسبه...' : overallBadge.label}</span>
            </span>
            {isOpen ? (
              <ChevronUp className="w-4 h-4 text-[var(--color-text-muted)]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[var(--color-text-muted)]" />
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => void refreshParityReport(true)}
          disabled={parityLoading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] hover:border-[var(--color-primary)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition cursor-pointer disabled:opacity-50"
          title="بازمحاسبه تطابق عددی بین فایل‌های ریشه و لاگ‌های ۲۵ماهه"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${parityLoading ? 'animate-spin' : ''}`} />
          <span>بازبینی</span>
        </button>
      </div>

      {isOpen && (
        <div className="p-4 flex flex-col gap-4 border-t border-[var(--color-border)]">
          {!parityReport ? (
            <div className="text-center py-6 text-xs text-[var(--color-text-muted)]">
              {parityLoading
                ? 'در حال بارگذاری لاگ‌های ۲۵ماهه و محاسبه تطابق عددی...'
                : 'گزارش تطابق هنوز آماده نشده است. روی دکمه «بازبینی» کلیک کنید.'}
            </div>
          ) : (
            <>
              {/* هشدار امنیتی و توصیه ممیزی */}
              <div
                className={`flex items-start gap-2.5 p-3 rounded-lg border text-xs leading-6 ${
                  parityReport.safeToDeleteRootFiles
                    ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/5 text-[var(--color-text-primary)]'
                }`}
              >
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-1" />
                <div>
                  <span className="font-bold">وضعیت نگهداری فایل‌های ریشه: </span>
                  <span>{parityReport.recommendation}</span>
                  <div className="text-[11px] text-[var(--color-text-muted)] mt-1">
                    هیچ‌یک از ۵ فایل سری زمانی ریشه و ۲ فایل deprecated (
                    <span className="font-mono">seu-registry.json</span> و{' '}
                    <span className="font-mono">organization-context.json</span>) از دیسک حذف نشده‌اند.
                  </div>
                </div>
              </div>

              {/* خلاصه پوشش لاگ‌های ۲۵ماهه */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)]">
                  <div className="text-[11px] text-[var(--color-text-muted)]">کل روزهای لاگ ۲۵ماهه</div>
                  <div className="text-base font-extrabold text-[var(--color-text-primary)] mt-1">
                    {formatNum(parityReport.logCoverage.totalDays)} روز
                  </div>
                  <div className="text-[10px] text-[var(--color-text-muted)] font-mono mt-0.5">
                    {parityReport.logCoverage.dateRange
                      ? `${parityReport.logCoverage.dateRange.start} تا ${parityReport.logCoverage.dateRange.end}`
                      : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)]">
                  <div className="text-[11px] text-[var(--color-text-muted)]">روزهای دارای برق کل (totalPlant)</div>
                  <div className="text-base font-extrabold text-[var(--color-text-primary)] mt-1">
                    {formatNum(parityReport.logCoverage.nonzeroTotalPlantDays)} /{' '}
                    {formatNum(parityReport.logCoverage.totalDays)}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)]">
                  <div className="text-[11px] text-[var(--color-text-muted)]">روزهای دارای تفکیک ترانس/پست</div>
                  <div className="text-base font-extrabold text-amber-500 mt-1">
                    {formatNum(parityReport.logCoverage.nonzeroSubstationDays)} /{' '}
                    {formatNum(parityReport.logCoverage.totalDays)}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)]">
                  <div className="text-[11px] text-[var(--color-text-muted)]">روزهای دارای مصرف گاز</div>
                  <div className="text-base font-extrabold text-[var(--color-text-primary)] mt-1">
                    {formatNum(parityReport.logCoverage.nonzeroGasDays)} /{' '}
                    {formatNum(parityReport.logCoverage.totalDays)}
                  </div>
                </div>
              </div>

              {/* جزئیات هر یک از ۵ دیتاست */}
              <div className="flex flex-col gap-2">
                {PARITY_DATASET_IDS.map((id) => {
                  const ds = parityReport.datasets[id];
                  const badge = getStatusBadge(ds.status);
                  const isExpanded = expandedDataset === id;

                  return (
                    <div
                      key={id}
                      className="rounded-lg border border-[var(--color-border)] overflow-hidden bg-[var(--color-bg-card)]"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedDataset(isExpanded ? null : id)}
                        className="w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-right hover:bg-[var(--color-bg-card-subtle)] transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <Database className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                          <span className="text-xs font-bold text-[var(--color-text-primary)]">{ds.label}</span>
                          <span className="text-[11px] font-mono text-[var(--color-text-muted)]">({id}.json)</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="px-2 py-0.5 rounded border border-[var(--color-border)] bg-[var(--color-bg-card-subtle)] text-[var(--color-text-secondary)]">
                            منبع فعال: {getSourceLabel(ds.sourceMode)}
                          </span>
                          <span className="text-[var(--color-text-muted)]">
                            هم‌پوشانی: {formatNum(ds.overlapDays)} روز • تطابق دقیق:{' '}
                            {formatNum(ds.totalExactMatchDays)}
                          </span>
                          {ds.missingInLogs > 0 && (
                            <span className="text-amber-500 font-semibold">
                              کسری در لاگ: {formatNum(ds.missingInLogs)} روز
                            </span>
                          )}
                          <span className={`enms-badge ${badge.className}`}>{badge.label}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="p-3 border-t border-[var(--color-border)] flex flex-col gap-3">
                          <div className="flex flex-wrap gap-4 text-[11px] text-[var(--color-text-muted)]">
                            <span>
                              بازه ریشه:{' '}
                              <span className="font-mono text-[var(--color-text-secondary)]">
                                {ds.rootDateRange ? `${ds.rootDateRange.start} .. ${ds.rootDateRange.end}` : 'ناموجود'}
                              </span>{' '}
                              ({formatNum(ds.rootRowCount)} رکورد)
                            </span>
                            <span>
                              بازه لاگ ۲۵ماهه:{' '}
                              <span className="font-mono text-[var(--color-text-secondary)]">
                                {ds.logDateRange ? `${ds.logDateRange.start} .. ${ds.logDateRange.end}` : 'ناموجود'}
                              </span>{' '}
                              ({formatNum(ds.logRowCount)} رکورد)
                            </span>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-[11px] border-collapse">
                              <thead>
                                <tr className="border-b border-[var(--color-border)] text-[var(--color-text-muted)] bg-[var(--color-bg-card-subtle)]">
                                  <th className="py-2 px-2.5 text-right font-semibold">فیلد</th>
                                  <th className="py-2 px-2.5 text-left font-semibold">مجموع ریشه</th>
                                  <th className="py-2 px-2.5 text-left font-semibold">مجموع لاگ</th>
                                  <th className="py-2 px-2.5 text-left font-semibold">اختلاف (٪)</th>
                                  <th className="py-2 px-2.5 text-left font-semibold">MAE</th>
                                  <th className="py-2 px-2.5 text-left font-semibold">بیشترین اختلاف</th>
                                  <th className="py-2 px-2.5 text-center font-semibold">تطابق دقیق</th>
                                </tr>
                              </thead>
                              <tbody>
                                {ds.fields.map((f) => (
                                  <tr
                                    key={f.field}
                                    className={`border-b border-[var(--color-border)] last:border-b-0 ${
                                      f.unitScaleWarning ? 'bg-red-500/5' : ''
                                    }`}
                                  >
                                    <td className="py-2 px-2.5 text-right">
                                      <div className="font-semibold text-[var(--color-text-primary)]">{f.label}</div>
                                      <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                                        {f.field}
                                        {f.unitScaleWarning && (
                                          <span className="mr-1.5 text-red-500 font-sans font-bold">
                                            • اختلاف واحد/مقیاس
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2 px-2.5 text-left font-mono" dir="ltr">
                                      {formatNum(f.rootSum)}
                                    </td>
                                    <td className="py-2 px-2.5 text-left font-mono" dir="ltr">
                                      {formatNum(f.logSum)}
                                    </td>
                                    <td
                                      className={`py-2 px-2.5 text-left font-mono font-bold ${
                                        f.unitScaleWarning
                                          ? 'text-red-500'
                                          : Math.abs(f.deltaPct) >= 15
                                          ? 'text-amber-500'
                                          : 'text-[var(--color-text-primary)]'
                                      }`}
                                      dir="ltr"
                                    >
                                      {f.deltaPct > 0 ? '+' : ''}
                                      {formatNum(f.deltaPct)}%
                                    </td>
                                    <td className="py-2 px-2.5 text-left font-mono" dir="ltr">
                                      {formatNum(f.mae)}
                                    </td>
                                    <td className="py-2 px-2.5 text-left font-mono" dir="ltr">
                                      {formatNum(f.maxAbsDiff)}
                                      {f.maxDiffDate && (
                                        <span className="block text-[10px] text-[var(--color-text-muted)]">
                                          @{f.maxDiffDate}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2 px-2.5 text-center font-mono">
                                      {formatNum(f.exactMatches)} / {formatNum(f.overlapCount)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {ds.warnings.length > 0 && (
                            <ul className="list-disc list-inside text-[11px] text-amber-600 dark:text-amber-400 space-y-0.5 pt-1">
                              {ds.warnings.map((w, idx) => (
                                <li key={idx}>{w}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
