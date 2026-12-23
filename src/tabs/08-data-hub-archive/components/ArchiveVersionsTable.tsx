import React, { useMemo, useState } from 'react';
import {
  Search,
  Eye,
  RotateCcw,
  Trash2,
  FileJson,
  FileSpreadsheet,
  X,
  Lock,
  Archive,
} from 'lucide-react';
import {
  ArchiveVersionRecord,
  ArchiveSourceType,
  DataHubTargetDescriptor,
  ROLE_LABELS_FA,
  SOURCE_LABELS_FA,
  exportPayloadAsExcel,
  exportPayloadAsJson,
} from '../../../services/dataHubService';
import { formatPersianNumber, toPersianDigits } from '../../../utils/persianUtils';

interface ArchiveVersionsTableProps {
  records: ArchiveVersionRecord[];
  catalog: DataHubTargetDescriptor[];
  isReadOnly: boolean;
  readOnlyReason: string;
  onRestore: (record: ArchiveVersionRecord) => Promise<void>;
  onDelete: (record: ArchiveVersionRecord) => void;
}

export const ArchiveVersionsTable: React.FC<ArchiveVersionsTableProps> = ({
  records,
  catalog,
  isReadOnly,
  readOnlyReason,
  onRestore,
  onDelete,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [targetFilter, setTargetFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | ArchiveSourceType>('all');
  const [inspectRecord, setInspectRecord] = useState<ArchiveVersionRecord | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<ArchiveVersionRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ArchiveVersionRecord | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (targetFilter !== 'all' && rec.targetKey !== targetFilter) return false;
      if (sourceFilter !== 'all' && rec.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        rec.targetLabel.toLowerCase().includes(q) ||
        rec.periodLabel.toLowerCase().includes(q) ||
        rec.registeredByName.toLowerCase().includes(q) ||
        (rec.notes || '').toLowerCase().includes(q) ||
        (rec.mappingProfileName || '').toLowerCase().includes(q) ||
        (rec.sourceSheetName || '').toLowerCase().includes(q) ||
        rec.filePath.toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, targetFilter, sourceFilter]);

  const handleConfirmRestore = async () => {
    if (!confirmRestore || isReadOnly) return;
    setIsRestoring(true);
    try {
      await onRestore(confirmRestore);
      setConfirmRestore(null);
    } finally {
      setIsRestoring(false);
    }
  };

  const handleConfirmDelete = () => {
    if (!confirmDelete || isReadOnly) return;
    onDelete(confirmDelete);
    setConfirmDelete(null);
  };

  return (
    <div className="space-y-4">
      {/* نوار فیلتر و جستجو */}
      <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3.5 flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--color-text-muted)] absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجو در نوع داده، دوره، ثبت‌کننده یا یادداشت..."
            className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] pr-9 pl-3 py-2 text-xs text-[var(--color-text-primary)]"
          />
        </div>

        <select
          value={targetFilter}
          onChange={(e) => setTargetFilter(e.target.value)}
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
        >
          <option value="all">همه نوع داده‌ها</option>
          {catalog.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'all' | ArchiveSourceType)}
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-text-primary)]"
        >
          <option value="all">همه منابع</option>
          <option value="excel">{SOURCE_LABELS_FA.excel}</option>
          <option value="json">{SOURCE_LABELS_FA.json}</option>
          <option value="form">{SOURCE_LABELS_FA.form}</option>
          <option value="restore">{SOURCE_LABELS_FA.restore}</option>
          <option value="backup">{SOURCE_LABELS_FA.backup}</option>
        </select>
      </div>

      {/* جدول آرشیو نسخه‌دار */}
      <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Archive className="w-8 h-8 text-[var(--color-text-muted)] mx-auto opacity-50" />
            <div className="text-sm font-bold text-[var(--color-text-secondary)]">
              {records.length === 0
                ? 'هنوز هیچ نسخه‌ای در آرشیو محلی ثبت نشده است.'
                : 'نسخه‌ای مطابق فیلتر انتخاب‌شده یافت نشد.'}
            </div>
            <p className="text-xs text-[var(--color-text-muted)]">
              با وارد کردن فایل اکسل/JSON یا ثبت دستی رکورد، هر تغییر به‌صورت نسخه‌دار و قابل بازیابی در این جدول آرشیو می‌شود.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-[var(--color-bg-surface)] border-b border-[var(--color-border)] text-[var(--color-text-secondary)]">
                <tr>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">نسخه</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">تاریخ و ساعت شمسی</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">نوع داده</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">دوره</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">تعداد رکورد</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">منبع</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">نقش ثبت‌کننده</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">حجم</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {filtered.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[var(--color-bg-hover)] transition-colors">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[var(--color-primary-bg)] text-[var(--color-primary)] border border-[var(--color-primary-border)] font-mono font-bold text-[11px]">
                        v{toPersianDigits(rec.version)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] text-[var(--color-text-primary)]">
                      {rec.jalaliDateTime}
                    </td>
                    <td className="px-3 py-2.5 min-w-[200px]">
                      <div className="font-semibold text-[var(--color-text-primary)]">
                        {rec.targetLabel}
                      </div>
                      {rec.notes && (
                        <div className="text-[10px] text-[var(--color-text-muted)] truncate max-w-[260px]" title={rec.notes}>
                          {rec.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-[var(--color-text-secondary)]">
                      {rec.periodLabel}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono font-bold text-[var(--color-text-primary)]">
                      {formatPersianNumber(rec.recordCount)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] ${
                          rec.source === 'backup'
                            ? 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold'
                            : rec.source === 'restore'
                            ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold'
                            : 'border-[var(--color-border)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)]'
                        }`}
                      >
                        {SOURCE_LABELS_FA[rec.source] || rec.source}
                      </span>
                      {rec.mappingProfileName && (
                        <div
                          className="text-[10px] text-cyan-600 dark:text-cyan-400 font-semibold mt-0.5 max-w-[160px] truncate"
                          title={`پروفایل نگاشت: ${rec.mappingProfileName}${rec.sourceSheetName ? ` | شیت: ${rec.sourceSheetName}` : ''}`}
                        >
                          {rec.mappingProfileName}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="text-[11px] font-semibold text-[var(--color-text-primary)]">
                        {ROLE_LABELS_FA[rec.registeredByRole] || rec.registeredByRole}
                      </div>
                      <div className="text-[10px] text-[var(--color-text-muted)] truncate max-w-[150px]" title={rec.registeredByName}>
                        {rec.registeredByName}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] text-[var(--color-text-muted)]">
                      {toPersianDigits((rec.byteSize / 1024).toFixed(1))} KB
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => setInspectRecord(rec)}
                          title="مشاهده جزئیات و JSON نسخه"
                          className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportPayloadAsJson(rec.payload, `${rec.targetKey}_v${rec.version}`)
                          }
                          title="خروجی JSON"
                          className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 cursor-pointer"
                        >
                          <FileJson className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportPayloadAsExcel(
                              rec.payload,
                              `${rec.targetKey}_v${rec.version}`,
                              rec.targetKey
                            )
                          }
                          title="خروجی اکسل (XLSX)"
                          className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => setConfirmRestore(rec)}
                          title={isReadOnly ? readOnlyReason : 'بازیابی این نسخه به حافظه فعال'}
                          className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-amber-500/15 text-amber-600 dark:text-amber-400 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => setConfirmDelete(rec)}
                          title={isReadOnly ? readOnlyReason : 'حذف از آرشیو محلی'}
                          className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-rose-500/15 text-rose-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* مودال مشاهده نسخه */}
      {inspectRecord && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectRecord(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[85vh] rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-bg-surface)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                  بازرسی نسخه v{toPersianDigits(inspectRecord.version)} — {inspectRecord.targetLabel}
                </h3>
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  {inspectRecord.jalaliDateTime} • {ROLE_LABELS_FA[inspectRecord.registeredByRole]} •{' '}
                  {formatPersianNumber(inspectRecord.recordCount)} رکورد
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectRecord(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 flex-1 overflow-auto space-y-3">
              {(inspectRecord.mappingProfileName || inspectRecord.sourceSheetName) && (
                <div className="text-xs rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-2.5 text-cyan-800 dark:text-cyan-200 flex flex-wrap items-center gap-3">
                  {inspectRecord.mappingProfileName && (
                    <span>
                      <strong>پروفایل نگاشت:</strong> {inspectRecord.mappingProfileName}
                    </span>
                  )}
                  {inspectRecord.sourceSheetName && (
                    <span>
                      <strong>شیت مبدأ اکسل:</strong> {inspectRecord.sourceSheetName}
                    </span>
                  )}
                </div>
              )}
              {inspectRecord.notes && (
                <div className="text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5 text-[var(--color-text-secondary)]">
                  <strong>یادداشت ثبت:</strong> {inspectRecord.notes}
                </div>
              )}
              <pre
                dir="ltr"
                className="text-[11px] font-mono rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-app)] p-3 overflow-auto max-h-[55vh] text-[var(--color-text-primary)]"
              >
                {JSON.stringify(inspectRecord.payload, null, 2)}
              </pre>
            </div>

            <div className="px-4 py-3 border-t border-[var(--color-border)] bg-[var(--color-bg-surface)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportPayloadAsJson(
                      inspectRecord.payload,
                      `${inspectRecord.targetKey}_v${inspectRecord.version}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 text-xs font-bold cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  <span>دانلود JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportPayloadAsExcel(
                      inspectRecord.payload,
                      `${inspectRecord.targetKey}_v${inspectRecord.version}`,
                      inspectRecord.targetKey
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>دانلود اکسل</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setInspectRecord(null)}
                className="px-4 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] text-xs font-semibold cursor-pointer"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال تأیید بازیابی */}
      {confirmRestore && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setConfirmRestore(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-start gap-3">
              <RotateCcw className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                  بازیابی نسخه v{toPersianDigits(confirmRestore.version)}
                </h3>
                <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                  آیا از بازیابی <strong>{confirmRestore.targetLabel}</strong> (ثبت‌شده در{' '}
                  {confirmRestore.jalaliDateTime}) مطمئن هستید؟ این عملیات یک نسخه جدید با برچسب
                  «بازیابی نسخه» نیز ثبت می‌کند.
                </p>
              </div>
            </div>
            {isReadOnly && (
              <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                <Lock className="w-3.5 h-3.5" />
                <span>{readOnlyReason}</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRestore(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] text-xs cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={isReadOnly || isRestoring}
                onClick={() => void handleConfirmRestore()}
                className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                {isRestoring ? 'در حال بازیابی...' : 'تأیید بازیابی'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال تأیید حذف */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-start gap-3">
              <Trash2 className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                  حذف نسخه از آرشیو محلی
                </h3>
                <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                  نسخه v{toPersianDigits(confirmDelete.version)} از{' '}
                  <strong>{confirmDelete.targetLabel}</strong> از آرشیو حذف می‌شود و فضای{' '}
                  {toPersianDigits((confirmDelete.byteSize / 1024).toFixed(1))} کیلوبایت آزاد
                  خواهد شد.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] text-xs cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={handleConfirmDelete}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                تأیید حذف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ArchiveVersionsTable;
