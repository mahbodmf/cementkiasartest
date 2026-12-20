import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Target,
  PlusCircle,
  History,
  RotateCcw,
  Download,
  Upload,
  Flame,
  Zap,
  Hammer,
  Factory,
  Gauge,
  Cpu,
  CheckCircle2,
  AlertCircle,
  Lock,
  ShieldCheck,
  Calendar,
  UserCheck,
  FileText,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  EnpiConfig,
  RevisionTargetValues,
  TargetRevision,
} from '../../../../04-energy-performance/subtabs/enpis/enpiCalculations';
import {
  CreateRevisionPayload,
  downloadEnpiConfigJson,
  getNextRevisionCode,
  getPreviousJalaliDate,
  isValidJalaliDate,
  normalizeJalaliDate,
} from '../../../../../services/enpiConfigService';
import { formatJalaliToString, getTodayJalali } from '../../../../../services/calendar/dateUtils';
import { toPersianDigits } from '../../../../../utils/persianUtils';

interface ProductionTargetsModalProps {
  isOpen: boolean;
  config: EnpiConfig;
  activeRevision: TargetRevision;
  revisions: TargetRevision[];
  isCustomized: boolean;
  onClose: () => void;
  onCreateRevision: (payload: CreateRevisionPayload) => EnpiConfig;
  onImportArchiveJson: (rawJsonText: string) => EnpiConfig;
  onResetToFile: () => Promise<EnpiConfig>;
}

type ModalTab = 'new-revision' | 'audit-trail';

interface MetricFieldMeta {
  key: keyof RevisionTargetValues;
  label: string;
  shortLabel: string;
  unit: string;
  step: string;
  min: number;
  max?: number;
  group: 'departmental' | 'macro';
  /** برای شاخص‌های SEC کاهش عدد یعنی بهبود، ولی برای راندمان افزایش عدد یعنی بهبود */
  lowerIsBetter: boolean;
  icon: React.ReactNode;
}

const METRIC_FIELDS: MetricFieldMeta[] = [
  {
    key: 'crusher',
    label: 'سنگ‌شکن (SEC برق)',
    shortLabel: 'سنگ‌شکن',
    unit: 'kWh/t',
    step: '0.01',
    min: 0.01,
    group: 'departmental',
    lowerIsBetter: true,
    icon: <Hammer className="w-4 h-4 text-emerald-500" />,
  },
  {
    key: 'rawMill',
    label: 'آسیاب مواد خام (SEC برق)',
    shortLabel: 'آسیاب مواد',
    unit: 'kWh/t',
    step: '0.1',
    min: 0.1,
    group: 'departmental',
    lowerIsBetter: true,
    icon: <Factory className="w-4 h-4 text-cyan-500" />,
  },
  {
    key: 'kilnElec',
    label: 'پخت - برق کل واحد',
    shortLabel: 'برق پخت',
    unit: 'kWh/t',
    step: '0.1',
    min: 0.1,
    group: 'departmental',
    lowerIsBetter: true,
    icon: <Zap className="w-4 h-4 text-purple-500" />,
  },
  {
    key: 'cementMill',
    label: 'آسیاب سیمان (SEC برق)',
    shortLabel: 'آسیاب سیمان',
    unit: 'kWh/t',
    step: '0.1',
    min: 0.1,
    group: 'departmental',
    lowerIsBetter: true,
    icon: <Zap className="w-4 h-4 text-amber-500" />,
  },
  {
    key: 'kilnThermal',
    label: 'پخت - انرژی حرارتی',
    shortLabel: 'حرارتی پخت',
    unit: 'kcal/kg',
    step: '1',
    min: 1,
    group: 'departmental',
    lowerIsBetter: true,
    icon: <Flame className="w-4 h-4 text-rose-500" />,
  },
  {
    key: 'totalElec',
    label: 'هدف SEC برق کل کارخانه',
    shortLabel: 'برق کل',
    unit: 'kWh/t',
    step: '0.5',
    min: 1,
    group: 'macro',
    lowerIsBetter: true,
    icon: <Zap className="w-4 h-4 text-indigo-500" />,
  },
  {
    key: 'kilnEfficiency',
    label: 'هدف راندمان بهره‌برداری کوره',
    shortLabel: 'راندمان کوره',
    unit: '%',
    step: '0.5',
    min: 1,
    max: 100,
    group: 'macro',
    lowerIsBetter: false,
    icon: <Gauge className="w-4 h-4 text-amber-500" />,
  },
  {
    key: 'millEfficiency',
    label: 'هدف راندمان آسیاب سیمان',
    shortLabel: 'راندمان آسیاب',
    unit: '%',
    step: '0.5',
    min: 1,
    max: 100,
    group: 'macro',
    lowerIsBetter: false,
    icon: <Cpu className="w-4 h-4 text-cyan-500" />,
  },
];

function computePctDelta(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function formatCreatedAtPersian(isoString?: string): string {
  if (!isoString) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export const ProductionTargetsModal: React.FC<ProductionTargetsModalProps> = ({
  isOpen,
  config,
  activeRevision,
  revisions,
  isCustomized,
  onClose,
  onCreateRevision,
  onImportArchiveJson,
  onResetToFile,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('new-revision');

  // فیلدهای ممیزی نسخه جدید
  const [title, setTitle] = useState<string>('');
  const [effectiveFrom, setEffectiveFrom] = useState<string>('');
  const [approvedBy, setApprovedBy] = useState<string>('');
  const [changeReason, setChangeReason] = useState<string>('');

  // پیش‌نویس عددی شاخص‌های نسخه جدید
  const [draftTargets, setDraftTargets] = useState<Record<keyof RevisionTargetValues, string>>({
    crusher: String(activeRevision.targets.crusher),
    rawMill: String(activeRevision.targets.rawMill),
    kilnElec: String(activeRevision.targets.kilnElec),
    cementMill: String(activeRevision.targets.cementMill),
    kilnThermal: String(activeRevision.targets.kilnThermal),
    totalElec: String(activeRevision.targets.totalElec),
    kilnEfficiency: String(activeRevision.targets.kilnEfficiency),
    millEfficiency: String(activeRevision.targets.millEfficiency),
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState<boolean>(false);

  const importFileRef = useRef<HTMLInputElement>(null);

  const nextRevMeta = useMemo(() => getNextRevisionCode(revisions), [revisions]);

  useEffect(() => {
    if (isOpen) {
      const todayJalali = formatJalaliToString(getTodayJalali(), false);
      setDraftTargets({
        crusher: String(activeRevision.targets.crusher),
        rawMill: String(activeRevision.targets.rawMill),
        kilnElec: String(activeRevision.targets.kilnElec),
        cementMill: String(activeRevision.targets.cementMill),
        kilnThermal: String(activeRevision.targets.kilnThermal),
        totalElec: String(activeRevision.targets.totalElec),
        kilnEfficiency: String(activeRevision.targets.kilnEfficiency),
        millEfficiency: String(activeRevision.targets.millEfficiency),
      });
      setTitle('');
      setEffectiveFrom(todayJalali);
      setApprovedBy(activeRevision.approvedBy || 'کمیته عالی انرژی کارخانه سیمان کیاسر');
      setChangeReason('');
      setErrorMsg(null);
      setStatusMsg(null);
    }
  }, [isOpen, activeRevision]);

  if (!isOpen) return null;

  const archivedCount = revisions.filter((r) => r.status === 'ARCHIVED').length;
  const departmentalFields = METRIC_FIELDS.filter((f) => f.group === 'departmental');
  const macroFields = METRIC_FIELDS.filter((f) => f.group === 'macro');

  const normalizedPreviewDate = normalizeJalaliDate(effectiveFrom);
  const previewPrevEffectiveTo = normalizedPreviewDate
    ? getPreviousJalaliDate(normalizedPreviewDate)
    : null;

  const handleSubmitNewRevision = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!title.trim()) {
      setErrorMsg('وارد کردن «عنوان مرحله / بازنگری» جهت ثبت در پرونده ممیزی الزامی است.');
      return;
    }
    if (!isValidJalaliDate(effectiveFrom)) {
      setErrorMsg('تاریخ شمسی شروع اعتبار معتبر نیست. لطفاً با قالب YYYY/MM/DD (مثلاً 1405/06/01) وارد کنید.');
      return;
    }
    if (!approvedBy.trim()) {
      setErrorMsg('ذکر «مرجع تصویب» (مثلاً کمیته انرژی کارخانه) جهت رعایت بند ۶.۲ و ۷.۵ الزامی است.');
      return;
    }
    if (!changeReason.trim()) {
      setErrorMsg('ثبت «علت فنی بازنگری هدف» جهت ردیابی ممیزی ISO 50001 الزامی است.');
      return;
    }

    const parsedTargets: Partial<RevisionTargetValues> = {};
    for (const field of METRIC_FIELDS) {
      const val = Number(draftTargets[field.key]);
      if (!Number.isFinite(val) || val < field.min || (field.max !== undefined && val > field.max)) {
        const rangeHint =
          field.max !== undefined
            ? `بین ${toPersianDigits(field.min)} تا ${toPersianDigits(field.max)}`
            : `بزرگ‌تر یا مساوی ${toPersianDigits(field.min)}`;
        setErrorMsg(`مقدار «${field.label}» نامعتبر است (باید عددی ${rangeHint} باشد).`);
        return;
      }
      parsedTargets[field.key] = Number(val.toFixed(2));
    }

    try {
      const updated = onCreateRevision({
        title: title.trim(),
        effectiveFrom: normalizeJalaliDate(effectiveFrom),
        approvedBy: approvedBy.trim(),
        changeReason: changeReason.trim(),
        targets: parsedTargets as RevisionTargetValues,
      });
      const newRev = updated.targetRevisions?.[updated.targetRevisions.length - 1];
      setStatusMsg(
        `نسخه جدید ${newRev?.revisionCode || nextRevMeta.revisionCode} با موفقیت ثبت و فعال شد و نسخه قبلی (${activeRevision.revisionCode}) در آرشیو تغییرناپذیر بایگانی گردید.`
      );
      setActiveTab('audit-trail');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ثبت نسخه جدید اهداف.');
    }
  };

  const handleExportFullArchive = () => {
    const todayStamp = new Date().toISOString().slice(0, 10);
    downloadEnpiConfigJson(config, `enpi-config-audit-archive-${todayStamp}.json`);
    setStatusMsg('خروجی کامل JSON (شامل کل تاریخچه آرشیو نسخه‌ها) آماده و دانلود شد.');
    setErrorMsg(null);
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const MAX_JSON_BYTES = 10 * 1024 * 1024;
    if (file.size <= 0 || file.size > MAX_JSON_BYTES || !file.name.toLowerCase().endsWith('.json')) {
      setErrorMsg('فایل انتخاب‌شده باید با پسوند .json و حداکثر حجم ۱۰ مگابایت باشد.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const restored = onImportArchiveJson(text);
        const revCount = restored.targetRevisions?.length || 1;
        setStatusMsg(
          `آرشیو اهداف با موفقیت از فایل «${file.name}» بازگردانی شد (${toPersianDigits(revCount)} نسخه ثبت‌شده).`
        );
        setErrorMsg(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'خطا در خواندن فایل JSON آرشیو.');
      }
    };
    reader.onerror = () => {
      setErrorMsg('خواندن فایل انتخاب‌شده ناموفق بود.');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleResetToBaseFile = async () => {
    setIsResetting(true);
    setErrorMsg(null);
    try {
      await onResetToFile();
      setStatusMsg('پیکربندی به نسخه پایه فایل public/data/04-energy-performance/enpi-config.json بازنشانی شد.');
    } catch {
      setErrorMsg('خطا در خواندن فایل پیکربندی پایه.');
    } finally {
      setIsResetting(false);
    }
  };

  // نمایش تایم‌لاین از جدیدترین به قدیمی‌ترین، با محاسبه درصد تغییر نسبت به نسخه قبلی خود در ترتیب زمانی
  const chronologicalRevisions = [...revisions];
  const displayTimeline = chronologicalRevisions
    .map((rev, idx) => ({
      revision: rev,
      previousRevision: idx > 0 ? chronologicalRevisions[idx - 1] : null,
      orderIndex: idx + 1,
    }))
    .reverse();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="targets-revision-modal-title"
      dir="rtl"
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] shadow-2xl overflow-hidden animate-fadeIn">
        {/* سربرگ مودال */}
        <div className="px-5 py-4 border-b border-[var(--color-border)] bg-[var(--color-bg-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] flex items-center justify-center text-[var(--color-primary)] shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3
                  id="targets-revision-modal-title"
                  className="text-sm font-bold text-[var(--color-text-primary)]"
                >
                  مدیریت نسخه‌گذاری اهداف SEC و آرشیو تغییرناپذیر (ISO 50001:2018)
                </h3>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  نسخه فعال: {activeRevision.revisionCode}
                </span>
                {isCustomized && (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 font-semibold">
                    ذخیره‌شده در حافظه مرورگر
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--color-text-muted)] mt-1">
                بندهای ۶.۲ (اهداف و مقاصد انرژی) و ۷.۵ (اطلاعات مدون تغییرناپذیر) • تعداد کل نسخه‌ها:{' '}
                <strong className="font-mono text-[var(--color-text-primary)]">{toPersianDigits(revisions.length)}</strong>{' '}
                ({toPersianDigits(archivedCount)} نسخه آرشیوشده)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="self-end sm:self-center p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition cursor-pointer"
            aria-label="بستن پنجره مدیریت اهداف"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* نوار دو تب اصلی */}
        <div className="px-5 pt-3 border-b border-[var(--color-border)] bg-[var(--color-bg-card)] flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setActiveTab('new-revision');
              setErrorMsg(null);
            }}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'new-revision'
                ? 'border-[var(--color-primary)] text-[var(--color-primary)] bg-[var(--color-primary-bg)]/40 rounded-t-lg'
                : 'border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            <span>ثبت بازنگری جدید اهداف (New Revision)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('audit-trail');
              setErrorMsg(null);
            }}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'audit-trail'
                ? 'border-[var(--color-primary)] text-[var(--color-primary)] bg-[var(--color-primary-bg)]/40 rounded-t-lg'
                : 'border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            <History className="w-4 h-4" />
            <span>آرشیو و تاریخچه سیر تحول اهداف (Audit Trail)</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--color-bg-surface)] border border-[var(--color-border)] text-[var(--color-text-primary)]">
              {toPersianDigits(revisions.length)}
            </span>
          </button>
        </div>

        {/* محتوای تب فعال */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="flex items-center gap-2 p-3 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-500">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-500">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMsg(null)}
                className="p-0.5 hover:opacity-75 cursor-pointer"
                aria-label="بستن اعلان"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'new-revision' ? (
            <form id="new-revision-form" onSubmit={handleSubmitNewRevision} className="space-y-5">
              {/* راهنمای قانون عدم بازنویسی */}
              <div className="p-3.5 rounded-xl border border-[var(--color-primary-border)] bg-[var(--color-primary-bg)] flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[var(--color-primary)] shrink-0 mt-0.5" />
                <div className="space-y-1 leading-5">
                  <div className="font-bold text-[var(--color-text-primary)]">
                    ثبت نسخه جدید <span className="font-mono text-[var(--color-primary)]">{nextRevMeta.revisionCode}</span> بدون حذف تاریخچه قبلی
                  </div>
                  <p className="text-[11px] text-[var(--color-text-secondary)]">
                    با ثبت این بازنگری، نسخه فعال کنونی (<strong className="font-mono">{activeRevision.revisionCode}</strong> — {activeRevision.title}) به صورت خودکار به وضعیت{' '}
                    <strong className="font-mono">ARCHIVED</strong> با تاریخ پایان اعتبار{' '}
                    <strong className="font-mono">{previewPrevEffectiveTo ? toPersianDigits(previewPrevEffectiveTo) : 'روز قبل از شروع جدید'}</strong>{' '}
                    منتقل شده و به عنوان سند ممیزی تغییرناپذیر حفظ می‌شود.
                  </p>
                </div>
              </div>

              {/* بخش ۱: فیلدهای الزامی ممیزی ISO 50001 */}
              <div className="p-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] space-y-3.5">
                <div className="flex items-center justify-between pb-2 border-b border-[var(--color-border)]">
                  <h4 className="font-bold text-[var(--color-text-primary)] flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[var(--color-primary)]" />
                    <span>اطلاعات شناسنامه‌ای و ممیزی بازنگری (الزامی — بند ۷.۵)</span>
                  </h4>
                  <span className="text-[10px] font-mono text-[var(--color-text-muted)]">
                    کد نسخه جدید: {nextRevMeta.revisionCode}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label htmlFor="rev-title" className="block font-bold text-[var(--color-text-primary)]">
                      عنوان مرحله / بازنگری <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="rev-title"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="مثال: اهداف مرحله دوم - برنامه کاهش مصرف نیمه دوم ۱۴۰۵"
                      className="enms-input w-full text-xs"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="rev-effective-from" className="block font-bold text-[var(--color-text-primary)]">
                      تاریخ شروع اعتبار (شمسی) <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Calendar className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="rev-effective-from"
                        type="text"
                        dir="ltr"
                        value={effectiveFrom}
                        onChange={(e) => setEffectiveFrom(e.target.value)}
                        placeholder="1405/06/01"
                        className="enms-input w-full pr-8 font-mono text-left text-xs"
                        required
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="rev-approved-by" className="block font-bold text-[var(--color-text-primary)]">
                      مرجع تصویب <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <UserCheck className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="rev-approved-by"
                        type="text"
                        value={approvedBy}
                        onChange={(e) => setApprovedBy(e.target.value)}
                        placeholder="کمیته عالی انرژی کارخانه"
                        className="enms-input w-full pr-8 text-xs"
                        required
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2 space-y-1.5">
                    <label htmlFor="rev-reason" className="block font-bold text-[var(--color-text-primary)]">
                      علت فنی و مستندات بازنگری هدف <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      id="rev-reason"
                      rows={2}
                      value={changeReason}
                      onChange={(e) => setChangeReason(e.target.value)}
                      placeholder="مثال: نصب درایو VFD روی فن اگزاست پری‌هیتر، بهبود عایق‌کاری پیش‌گرمکن و مصوبه صورتجلسه شماره ۱۴ کمیته انرژی..."
                      className="enms-input w-full text-xs leading-5"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* بخش ۲: مقادیر ۵ شاخص دپارتمانی */}
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--color-border)]">
                  <h4 className="font-bold text-[var(--color-text-primary)]">
                    مقادیر جدید اهداف SEC دپارتمان‌های عملیاتی (مقایسه زنده با {activeRevision.revisionCode})
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {departmentalFields.map((field) => {
                    const currentVal = activeRevision.targets[field.key];
                    const draftNum = Number(draftTargets[field.key]);
                    const delta = computePctDelta(draftNum, currentVal);
                    const isImproved =
                      delta !== null && delta !== 0
                        ? field.lowerIsBetter
                          ? delta < 0
                          : delta > 0
                        : null;

                    return (
                      <div
                        key={field.key}
                        className="p-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {field.icon}
                            <label
                              htmlFor={`new-target-${field.key}`}
                              className="font-bold text-[var(--color-text-primary)] truncate"
                            >
                              {field.label}
                            </label>
                          </div>
                          <span className="text-[10px] font-mono text-[var(--color-text-muted)] shrink-0">
                            {field.unit}
                          </span>
                        </div>

                        <input
                          id={`new-target-${field.key}`}
                          type="number"
                          step={field.step}
                          min={field.min}
                          max={field.max}
                          dir="ltr"
                          value={draftTargets[field.key]}
                          onChange={(e) =>
                            setDraftTargets((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="enms-input w-full font-mono font-bold text-left text-sm"
                        />

                        <div className="flex items-center justify-between text-[10px] pt-0.5">
                          <span className="text-[var(--color-text-muted)] font-mono">
                            فعلی: {toPersianDigits(currentVal)}
                          </span>
                          {delta !== null && Math.abs(delta) >= 0.05 ? (
                            <span
                              className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                                isImproved
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : 'bg-amber-500/15 text-amber-500'
                              }`}
                            >
                              {delta > 0 ? '+' : ''}
                              {toPersianDigits(delta.toFixed(1))}٪ {isImproved ? '(بهبود هدف)' : '(افزایش سقف)'}
                            </span>
                          ) : (
                            <span className="text-[var(--color-text-muted)]">بدون تغییر</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* بخش ۳: شاخص‌های کلان کارخانه */}
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--color-border)]">
                  <h4 className="font-bold text-[var(--color-text-primary)]">
                    مقادیر جدید شاخص‌های کلان کارخانه و راندمان خطوط
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {macroFields.map((field) => {
                    const currentVal = activeRevision.targets[field.key];
                    const draftNum = Number(draftTargets[field.key]);
                    const delta = computePctDelta(draftNum, currentVal);
                    const isImproved =
                      delta !== null && delta !== 0
                        ? field.lowerIsBetter
                          ? delta < 0
                          : delta > 0
                        : null;

                    return (
                      <div
                        key={field.key}
                        className="p-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {field.icon}
                            <label
                              htmlFor={`new-target-${field.key}`}
                              className="font-bold text-[var(--color-text-primary)] text-[11px] truncate"
                            >
                              {field.label}
                            </label>
                          </div>
                          <span className="text-[10px] font-mono text-[var(--color-text-muted)] shrink-0">
                            {field.unit}
                          </span>
                        </div>

                        <input
                          id={`new-target-${field.key}`}
                          type="number"
                          step={field.step}
                          min={field.min}
                          max={field.max}
                          dir="ltr"
                          value={draftTargets[field.key]}
                          onChange={(e) =>
                            setDraftTargets((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="enms-input w-full font-mono font-bold text-left text-sm"
                        />

                        <div className="flex items-center justify-between text-[10px] pt-0.5">
                          <span className="text-[var(--color-text-muted)] font-mono">
                            فعلی: {toPersianDigits(currentVal)}
                          </span>
                          {delta !== null && Math.abs(delta) >= 0.05 ? (
                            <span
                              className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                                isImproved
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : 'bg-amber-500/15 text-amber-500'
                              }`}
                            >
                              {delta > 0 ? '+' : ''}
                              {toPersianDigits(delta.toFixed(1))}٪
                            </span>
                          ) : (
                            <span className="text-[var(--color-text-muted)]">بدون تغییر</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </form>
          ) : (
            /* تب دوم: آرشیو و تاریخچه سیر تحول اهداف (Audit Trail) */
            <div className="space-y-5">
              {/* نوار ابزار بایگانی و بازیابی JSON */}
              <div className="p-3.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[11px] text-[var(--color-text-secondary)]">
                  <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>
                    کلیه نسخه‌های آرشیوشده مطابق بند ۷.۵ استاندارد ISO 50001 به صورت <strong>فقط‌خواندنی و غیرقابل حذف</strong> نگهداری می‌شوند.
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleImportFileChange}
                    className="hidden"
                    id="import-enpi-archive-json"
                  />
                  <button
                    type="button"
                    onClick={handleExportFullArchive}
                    className="px-3 py-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-500 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>دریافت خروجی کامل JSON آرشیو</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => importFileRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>بازگردانی از فایل JSON آرشیو</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetToBaseFile}
                    disabled={isResetting}
                    className="px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
                    <span>بازنشانی به فایل پایه</span>
                  </button>
                </div>
              </div>

              {/* خط زمانی سیر تحول اهداف (Timeline) */}
              <div className="space-y-3">
                <h4 className="font-bold text-[var(--color-text-primary)] flex items-center gap-2">
                  <History className="w-4 h-4 text-[var(--color-primary)]" />
                  <span>خط زمانی نسخه‌های تصویب‌شده و درصد تغییرات بهبود مستمر</span>
                </h4>

                <div className="relative pr-5 space-y-4 border-r-2 border-[var(--color-border)] mr-2">
                  {displayTimeline.map(({ revision, previousRevision }) => {
                    const isActiveRev = revision.status === 'ACTIVE';

                    return (
                      <div
                        key={revision.revisionId}
                        className={`relative p-4 rounded-xl border transition ${
                          isActiveRev
                            ? 'border-emerald-500/45 bg-emerald-500/5'
                            : 'border-[var(--color-border)] bg-[var(--color-bg-card)]'
                        }`}
                      >
                        {/* نقطه روی خط زمانی */}
                        <span
                          className={`w-3.5 h-3.5 rounded-full border-2 absolute -right-[28px] top-5 ${
                            isActiveRev
                              ? 'bg-emerald-500 border-[var(--color-bg-surface)]'
                              : 'bg-[var(--color-text-muted)] border-[var(--color-bg-surface)]'
                          }`}
                        />

                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-2 pb-3 border-b border-[var(--color-border)]">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-black text-xs px-2 py-0.5 rounded bg-[var(--color-primary-bg)] text-[var(--color-primary)] border border-[var(--color-primary-border)]">
                                {revision.revisionCode}
                              </span>
                              <span className="font-bold text-sm text-[var(--color-text-primary)]">
                                {revision.title}
                              </span>
                              {isActiveRev ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                                  فعال (ACTIVE)
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[var(--color-bg-surface)] text-[var(--color-text-muted)] border border-[var(--color-border)] inline-flex items-center gap-1">
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>آرشیوشده · غیرقابل حذف (ARCHIVED)</span>
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-3 flex-wrap text-[11px] text-[var(--color-text-muted)]">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                <span>
                                  بازه اعتبار:{' '}
                                  <strong className="font-mono text-[var(--color-text-secondary)]">
                                    {toPersianDigits(revision.effectiveFrom)}
                                  </strong>{' '}
                                  تا{' '}
                                  <strong className="font-mono text-[var(--color-text-secondary)]">
                                    {revision.effectiveTo ? toPersianDigits(revision.effectiveTo) : 'ادامه دارد'}
                                  </strong>
                                </span>
                              </span>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1">
                                <UserCheck className="w-3 h-3" />
                                <span>مصوب: {revision.approvedBy}</span>
                              </span>
                            </div>
                          </div>

                          <div className="text-[10px] text-[var(--color-text-muted)] font-mono shrink-0">
                            ثبت: {formatCreatedAtPersian(revision.createdAt)}
                          </div>
                        </div>

                        {/* علت بازنگری */}
                        <p className="text-[11px] text-[var(--color-text-secondary)] leading-5 my-2.5">
                          <strong className="text-[var(--color-text-primary)]">علت بازنگری: </strong>
                          {revision.changeReason}
                        </p>

                        {/* گرید ۸ شاخص با درصد تغییر نسبت به نسخه قبلی */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                          {METRIC_FIELDS.map((field) => {
                            const val = revision.targets[field.key];
                            const prevVal = previousRevision ? previousRevision.targets[field.key] : null;
                            const delta = prevVal !== null ? computePctDelta(val, prevVal) : null;
                            const isImproved =
                              delta !== null && Math.abs(delta) >= 0.05
                                ? field.lowerIsBetter
                                  ? delta < 0
                                  : delta > 0
                                : null;

                            return (
                              <div
                                key={field.key}
                                className="p-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)]"
                              >
                                <div className="text-[10px] text-[var(--color-text-muted)] truncate">
                                  {field.shortLabel}
                                </div>
                                <div className="flex items-baseline justify-between gap-1 mt-1">
                                  <span className="font-mono font-bold text-xs text-[var(--color-text-primary)] tabular-nums">
                                    {toPersianDigits(val)}{' '}
                                    <span className="text-[9px] font-normal text-[var(--color-text-muted)]">
                                      {field.unit}
                                    </span>
                                  </span>

                                  {delta !== null && Math.abs(delta) >= 0.05 ? (
                                    <span
                                      className={`inline-flex items-center gap-0.5 text-[10px] font-mono font-bold ${
                                        isImproved ? 'text-emerald-500' : 'text-rose-500'
                                      }`}
                                      title={`تغییر نسبت به ${previousRevision?.revisionCode}: از ${prevVal} به ${val}`}
                                    >
                                      {delta < 0 ? (
                                        <TrendingDown className="w-3 h-3" />
                                      ) : (
                                        <TrendingUp className="w-3 h-3" />
                                      )}
                                      <span>
                                        {delta > 0 ? '+' : ''}
                                        {toPersianDigits(delta.toFixed(1))}٪
                                      </span>
                                    </span>
                                  ) : prevVal !== null ? (
                                    <span className="text-[9px] text-[var(--color-text-muted)]">۰٪</span>
                                  ) : (
                                    <span className="text-[9px] text-[var(--color-text-muted)]">مبنا</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* جدول مقایسه‌ای خلاصه کل نسخه‌ها */}
              <div className="space-y-2">
                <h4 className="font-bold text-[var(--color-text-primary)]">
                  جدول تطبیقی سیر تحول نسخه‌های هدف‌گذاری (Audit Summary Matrix)
                </h4>
                <div className="overflow-x-auto rounded-xl border border-[var(--color-border)]">
                  <table className="w-full text-right text-[11px]">
                    <thead className="bg-[var(--color-bg-card)] border-b border-[var(--color-border)] text-[var(--color-text-muted)]">
                      <tr>
                        <th className="p-2.5">نسخه</th>
                        <th className="p-2.5">بازه اعتبار</th>
                        <th className="p-2.5 text-center">سنگ‌شکن</th>
                        <th className="p-2.5 text-center">آسیاب مواد</th>
                        <th className="p-2.5 text-center">برق پخت</th>
                        <th className="p-2.5 text-center">آسیاب سیمان</th>
                        <th className="p-2.5 text-center">حرارتی پخت</th>
                        <th className="p-2.5 text-center">برق کل</th>
                        <th className="p-2.5 text-center">راندمان کوره/آسیاب</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)] font-mono tabular-nums">
                      {chronologicalRevisions.map((rev) => (
                        <tr key={rev.revisionId} className="hover:bg-[var(--color-bg-hover)]">
                          <td className="p-2.5 font-bold whitespace-nowrap">
                            <span className={rev.status === 'ACTIVE' ? 'text-emerald-500' : 'text-[var(--color-text-primary)]'}>
                              {rev.revisionCode}
                            </span>
                          </td>
                          <td className="p-2.5 whitespace-nowrap text-[var(--color-text-secondary)]">
                            {toPersianDigits(rev.effectiveFrom)} ←{' '}
                            {rev.effectiveTo ? toPersianDigits(rev.effectiveTo) : 'فعال'}
                          </td>
                          <td className="p-2.5 text-center">{toPersianDigits(rev.targets.crusher)}</td>
                          <td className="p-2.5 text-center">{toPersianDigits(rev.targets.rawMill)}</td>
                          <td className="p-2.5 text-center">{toPersianDigits(rev.targets.kilnElec)}</td>
                          <td className="p-2.5 text-center">{toPersianDigits(rev.targets.cementMill)}</td>
                          <td className="p-2.5 text-center">{toPersianDigits(rev.targets.kilnThermal)}</td>
                          <td className="p-2.5 text-center">{toPersianDigits(rev.targets.totalElec)}</td>
                          <td className="p-2.5 text-center">
                            {toPersianDigits(rev.targets.kilnEfficiency)}٪ / {toPersianDigits(rev.targets.millEfficiency)}٪
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* فوتر مودال */}
        <div className="px-5 py-3.5 border-t border-[var(--color-border)] bg-[var(--color-bg-card)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-[11px] text-[var(--color-text-muted)]">
            {activeTab === 'new-revision'
              ? `همگام‌سازی آنی با تب پایش تولید و تب EnPIs از طریق کلید مشترک enms_enpi_config_v1`
              : `برای بایگانی بلندمدت در Google Drive، از دکمه خروجی کامل JSON آرشیو استفاده کنید.`}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] hover:bg-[var(--color-bg-hover)] text-[var(--color-text-secondary)] text-xs font-medium transition cursor-pointer"
            >
              بستن
            </button>
            {activeTab === 'new-revision' && (
              <button
                type="submit"
                form="new-revision-form"
                className="px-4 py-2 rounded-lg bg-[var(--color-primary)] hover:opacity-90 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>ثبت نسخه {nextRevMeta.revisionCode} و آرشیو قبلی</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProductionTargetsModal;
