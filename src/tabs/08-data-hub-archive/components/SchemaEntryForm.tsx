import React, { useEffect, useMemo, useState } from 'react';
import {
  FileCode2,
  ListChecks,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Lock,
  RefreshCw,
} from 'lucide-react';
import {
  DataHubTargetDescriptor,
  SchemaRegistryPayload,
  ValidationResult,
  loadActiveTargetData,
  validatePayloadForTarget,
} from '../../../services/dataHubService';
import { EnmsDatePicker } from '../../../components/common/datepicker';
import { parseJalaliString, formatJalaliToString, getTodayJalali } from '../../../services/calendar';
import { safeJsonParse } from '../../../utils/securityUtils';
import { toPersianDigits } from '../../../utils/persianUtils';

interface SchemaEntryFormProps {
  catalog: DataHubTargetDescriptor[];
  schemaRegistry: SchemaRegistryPayload | null;
  selectedTargetKey: string;
  onSelectTargetKey: (key: string) => void;
  isReadOnly: boolean;
  readOnlyReason: string;
  onApply: (params: {
    target: DataHubTargetDescriptor;
    payload: unknown;
    source: 'form';
    mergeStrategy: 'merge' | 'replace';
    notes: string;
  }) => Promise<boolean>;
}

export const SchemaEntryForm: React.FC<SchemaEntryFormProps> = ({
  catalog,
  schemaRegistry,
  selectedTargetKey,
  onSelectTargetKey,
  isReadOnly,
  readOnlyReason,
  onApply,
}) => {
  const selectableCatalog = useMemo(
    () => catalog.filter((c) => c.importMode !== 'cement-excel-bundle'),
    [catalog]
  );

  const selectedTarget = useMemo(
    () => selectableCatalog.find((c) => c.key === selectedTargetKey) || selectableCatalog[0],
    [selectableCatalog, selectedTargetKey]
  );

  const schemaEntry = selectedTarget?.schemaKey
    ? schemaRegistry?.datasets?.[selectedTarget.schemaKey]
    : undefined;

  const hasFlatSchemaForm = Boolean(
    schemaEntry?.schema && selectedTarget?.importMode === 'json-array'
  );

  const [entryMode, setEntryMode] = useState<'form' | 'json'>(
    hasFlatSchemaForm ? 'form' : 'json'
  );
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [isLoadingExisting, setIsLoadingExisting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewPayload, setPreviewPayload] = useState<unknown | null>(null);

  // همگام‌سازی حالت فرم و مقادیر پیش‌فرض هنگام تغییر هدف
  useEffect(() => {
    setPreviewPayload(null);
    setJsonError(null);
    if (!selectedTarget) return;

    if (schemaEntry?.schema && selectedTarget.importMode === 'json-array') {
      setEntryMode('form');
      const defaults: Record<string, string> = {};
      const today = getTodayJalali();
      for (const [k, def] of Object.entries(schemaEntry.schema)) {
        if (k === 'dateKey') {
          defaults[k] = formatJalaliToString(today);
        } else if (k === 'year') {
          defaults[k] = String(today.year);
        } else if (k === 'month') {
          defaults[k] = String(today.month);
        } else if (def.default !== undefined) {
          defaults[k] = String(def.default);
        } else if (def.enum && def.enum.length > 0) {
          defaults[k] = def.enum[0];
        } else {
          defaults[k] = '';
        }
      }
      setFormValues(defaults);
    } else {
      setEntryMode('json');
      void loadCurrentIntoJsonEditor(selectedTarget);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTarget?.key]);

  const loadCurrentIntoJsonEditor = async (target: DataHubTargetDescriptor) => {
    setIsLoadingExisting(true);
    setJsonError(null);
    try {
      const active = await loadActiveTargetData(target);
      if (active.data !== null) {
        setJsonText(JSON.stringify(active.data, null, 2));
      } else {
        setJsonText(target.importMode === 'json-array' ? '[]' : '{}');
        if (active.error) setJsonError(active.error);
      }
    } finally {
      setIsLoadingExisting(false);
    }
  };

  const buildPayloadFromInputs = (): { ok: true; payload: unknown } | { ok: false; error: string } => {
    if (!selectedTarget) return { ok: false, error: 'مسیر مقصد انتخاب نشده است.' };

    if (entryMode === 'json') {
      try {
        if (!jsonText.trim()) return { ok: false, error: 'محتوای JSON خالی است.' };
        return { ok: true, payload: safeJsonParse<unknown>(jsonText) };
      } catch (err) {
        return {
          ok: false,
          error: `ساختار JSON نامعتبر است: ${err instanceof Error ? err.message : 'خطای نحوی'}`,
        };
      }
    }

    if (!schemaEntry?.schema) {
      return { ok: false, error: 'برای این مسیر اسکیمای فرمی تعریف نشده است. از ویرایشگر JSON استفاده کنید.' };
    }

    const row: Record<string, unknown> = {};
    for (const [field, def] of Object.entries(schemaEntry.schema)) {
      const raw = (formValues[field] ?? '').trim();
      if (raw === '') continue;

      if (field === 'dateKey') {
        const parsed = parseJalaliString(raw);
        if (!parsed) {
          return { ok: false, error: 'تاریخ شمسی واردشده معتبر نیست (فرمت: YYYY/MM/DD).' };
        }
        const canonical = formatJalaliToString(parsed);
        row.dateKey = canonical;
        row.Date = canonical;
        row.year = parsed.year;
        row.month = parsed.month;
        row.Year = parsed.year;
        row.Month = parsed.month;
      } else if (def.type === 'number') {
        const normalized = raw
          .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
          .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
          .replace(/,/g, '');
        const num = Number(normalized);
        if (!Number.isFinite(num)) {
          return { ok: false, error: `مقدار فیلد «${def.description || field}» باید عدد معتبر باشد.` };
        }
        row[field] = num;
      } else {
        row[field] = raw;
      }
    }

    if (Object.keys(row).length === 0) {
      return { ok: false, error: 'حداقل یک فیلد را تکمیل کنید.' };
    }

    return { ok: true, payload: [row] };
  };

  const handlePreview = () => {
    setJsonError(null);
    const built = buildPayloadFromInputs();
    if (!built.ok) {
      setJsonError(built.error);
      setPreviewPayload(null);
      return;
    }
    setPreviewPayload(built.payload);
  };

  const validation: ValidationResult | null = useMemo(() => {
    if (previewPayload === null || !selectedTarget) return null;
    return validatePayloadForTarget(selectedTarget, previewPayload, schemaRegistry);
  }, [previewPayload, selectedTarget, schemaRegistry]);

  const handleSubmit = async () => {
    if (isReadOnly || !selectedTarget || previewPayload === null || !validation?.valid) return;
    setIsSubmitting(true);
    try {
      const ok = await onApply({
        target: selectedTarget,
        payload: previewPayload,
        source: 'form',
        mergeStrategy: entryMode === 'form' ? 'merge' : 'replace',
        notes,
      });
      if (ok) {
        setNotes('');
        setPreviewPayload(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="flex-1">
            <label className="block text-[11px] font-bold text-[var(--color-text-secondary)] mb-1.5">
              انتخاب دیتاست یا فایل پیکربندی
            </label>
            <select
              value={selectedTarget?.key || ''}
              onChange={(e) => onSelectTargetKey(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
            >
              {selectableCatalog.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label} — ({item.filePath})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 bg-[var(--color-bg-surface)] p-1 rounded-lg border border-[var(--color-border)] shrink-0">
            <button
              type="button"
              disabled={!hasFlatSchemaForm}
              onClick={() => {
                setEntryMode('form');
                setPreviewPayload(null);
                setJsonError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                entryMode === 'form'
                  ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] font-bold'
                  : 'text-[var(--color-text-muted)]'
              }`}
              title={hasFlatSchemaForm ? 'ثبت رکورد با فرم اسکیما' : 'برای این ساختار از ویرایشگر JSON استفاده کنید'}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>فرم فیلدها</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryMode('json');
                setPreviewPayload(null);
                if (selectedTarget && !jsonText) {
                  void loadCurrentIntoJsonEditor(selectedTarget);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition cursor-pointer ${
                entryMode === 'json'
                  ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] font-bold'
                  : 'text-[var(--color-text-muted)]'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>ویرایشگر JSON</span>
            </button>
          </div>
        </div>

        {/* فرم پویا بر اساس schema-registry.json */}
        {entryMode === 'form' && schemaEntry?.schema && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-[var(--color-border)]">
            {Object.entries(schemaEntry.schema).map(([field, def]) => (
              <div key={field} className="space-y-1">
                <label className="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--color-text-secondary)]">
                  <span className="truncate" title={def.description || field}>
                    {def.description || field}
                    {schemaEntry.primaryKey === field && (
                      <span className="text-rose-500 mr-1">*</span>
                    )}
                  </span>
                  {def.unit && (
                    <span className="text-[10px] font-mono text-[var(--color-text-muted)] shrink-0">
                      {def.unit}
                    </span>
                  )}
                </label>

                {field === 'dateKey' ? (
                  <EnmsDatePicker
                    mode="single"
                    value={formValues[field] || ''}
                    onChange={(dateStr) => {
                      const parsed = parseJalaliString(dateStr);
                      setFormValues((prev) => ({
                        ...prev,
                        dateKey: dateStr,
                        ...(parsed ? { year: String(parsed.year), month: String(parsed.month) } : {}),
                      }));
                    }}
                    disabled={isReadOnly}
                    compact
                  />
                ) : def.enum && def.enum.length > 0 ? (
                  <select
                    value={formValues[field] ?? ''}
                    disabled={isReadOnly}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-xs text-[var(--color-text-primary)] disabled:opacity-50"
                  >
                    {def.enum.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={def.type === 'number' ? 'number' : 'text'}
                    step="any"
                    value={formValues[field] ?? ''}
                    disabled={isReadOnly}
                    placeholder={
                      def.example !== undefined
                        ? `نمونه: ${def.example}`
                        : def.default !== undefined
                        ? `پیش‌فرض: ${def.default}`
                        : field
                    }
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-2.5 py-2 text-xs font-mono text-[var(--color-text-primary)] disabled:opacity-50"
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {/* ویرایشگر JSON ساختاریافته */}
        {entryMode === 'json' && (
          <div className="space-y-2 pt-2 border-t border-[var(--color-border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[var(--color-text-secondary)]">
                محتوای JSON فعال برای مسیر{' '}
                <span className="font-mono text-[var(--color-primary)]" dir="ltr">
                  {selectedTarget?.filePath}
                </span>
              </span>
              <button
                type="button"
                disabled={isLoadingExisting || !selectedTarget}
                onClick={() => selectedTarget && void loadCurrentIntoJsonEditor(selectedTarget)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-surface)] hover:bg-[var(--color-bg-hover)] text-[11px] text-[var(--color-text-secondary)] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingExisting ? 'animate-spin' : ''}`} />
                <span>بارگذاری مجدد مقدار فعال</span>
              </button>
            </div>

            <textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                setPreviewPayload(null);
              }}
              readOnly={isReadOnly}
              dir="ltr"
              rows={12}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-app)] p-3 text-xs font-mono text-[var(--color-text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)] read-only:opacity-75"
              placeholder={isLoadingExisting ? 'در حال خواندن فایل...' : '{ ... }'}
            />
          </div>
        )}

        {jsonError && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
            <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <span>{jsonError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--color-border)]">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={isReadOnly}
            placeholder="یادداشت ثبت نسخه (اختیاری)"
            className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-text-primary)] disabled:opacity-50"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handlePreview}
              className="px-4 py-2 rounded-lg border border-[var(--color-primary-border)] bg-[var(--color-primary-bg)] text-[var(--color-primary)] text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              اعتبارسنجی و پیش‌نمایش
            </button>
          </div>
        </div>
      </div>

      {/* نتیجه اعتبارسنجی قبل از ثبت */}
      {validation && (
        <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              {validation.valid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500" />
              )}
              <span>
                پیش‌نمایش ثبت: {toPersianDigits(validation.recordCount)} رکورد | دوره:{' '}
                {validation.detectedPeriodLabel} | حجم:{' '}
                {toPersianDigits((validation.byteSize / 1024).toFixed(1))} KB
              </span>
            </div>

            {validation.warnings.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" />
                {toPersianDigits(validation.warnings.length)} هشدار
              </span>
            )}
          </div>

          {validation.errors.length > 0 && (
            <ul className="list-disc pr-5 text-xs text-rose-600 dark:text-rose-300 space-y-0.5">
              {validation.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}

          {validation.warnings.length > 0 && (
            <ul className="list-disc pr-5 text-xs text-amber-700 dark:text-amber-300 space-y-0.5">
              {validation.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--color-border)]">
            <span className="text-[11px] text-[var(--color-text-muted)]">
              {isReadOnly ? (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                  <Lock className="w-3.5 h-3.5" />
                  {readOnlyReason}
                </span>
              ) : entryMode === 'form' ? (
                'این رکورد بر اساس کلید اصلی با داده‌های موجود ادغام و نسخه جدید در آرشیو ثبت می‌شود.'
              ) : (
                'محتوای ویرایش‌شده جایگزین مقدار محلی فعلی شده و نسخه جدید در آرشیو ثبت می‌شود.'
              )}
            </span>

            <button
              type="button"
              disabled={isReadOnly || !validation.valid || isSubmitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'در حال ثبت...' : 'تأیید و ثبت در آرشیو'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SchemaEntryForm;
