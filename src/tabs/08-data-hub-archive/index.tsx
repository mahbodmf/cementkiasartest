import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Database,
  Upload,
  FileEdit,
  Archive,
  Lock,
  HardDrive,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  FileJson,
  FileSpreadsheet,
  RotateCcw,
  Layers,
  Download,
  FolderArchive,
  Info,
} from 'lucide-react';
import { useAppSettings } from '../../context/AppSettingsContext';
import { usePeriod } from '../../context/PeriodContext';
import {
  formatPeriodDisplayLabel,
  parseJalaliString,
  parsePeriodKey,
} from '../../services/calendar';
import { getSimpleDataBucket } from '../../services/excelMappingService';
import {
  ArchiveVersionRecord,
  DataHubGroup,
  DataHubTargetDescriptor,
  FullBackupPackage,
  GROUP_LABELS_FA,
  MergeStrategy,
  ROLE_LABELS_FA,
  SchemaRegistryPayload,
  StorageUsageInfo,
  TargetStatusSnapshot,
  applyPayloadWithArchive,
  buildDataHubCatalog,
  clearTargetOverrideAsync,
  deleteArchiveVersionAsync,
  exportFullBackupPackage,
  exportPayloadAsExcel,
  exportPayloadAsJson,
  getStorageAdapterInfo,
  listArchiveVersionsAsync,
  loadActiveTargetData,
  loadCatalogStatuses,
  loadSchemaRegistry,
  restoreArchiveVersion,
  restoreFullBackupPackage,
  validateFullBackupPackage,
} from '../../services/dataHubService';
import { BACKEND_LABELS_FA, StorageAdapterStatus } from '../../services/storageAdapter';
import { safeJsonParse } from '../../utils/securityUtils';
import { DataErrorBanner } from '../../components/common/DataErrorBanner';
import { formatPersianNumber, toPersianDigits } from '../../utils/persianUtils';
import ImportPreviewPanel from './components/ImportPreviewPanel';
import SchemaEntryForm from './components/SchemaEntryForm';
import ArchiveVersionsTable from './components/ArchiveVersionsTable';

const DATA_HUB_GROUP_ORDER: DataHubGroup[] = [
  'operations',
  'core',
  'config',
  'context',
  'review',
  'governance',
];

function formatBytesReadable(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${toPersianDigits((bytes / (1024 * 1024)).toFixed(1))} MB`;
  }
  return `${toPersianDigits(Math.round(bytes / 1024))} KB`;
}

type DataHubSubTab = 'import' | 'entry' | 'archive' | 'catalog';

export interface DataHubArchiveTabProps {
  onDataApplied?: (params: {
    targetKey: string;
    storageKey: string;
    syncedPeriodKey?: string;
  }) => void;
}

export const DataHubArchiveTab: React.FC<DataHubArchiveTabProps> = ({ onDataApplied }) => {
  const { settings, isReadOnly } = useAppSettings();
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [activeSubTab, setActiveSubTab] = useState<DataHubSubTab>('import');
  const [activeCatalogGroup, setActiveCatalogGroup] = useState<'all' | DataHubGroup>('all');
  const [schemaRegistry, setSchemaRegistry] = useState<SchemaRegistryPayload | null>(null);
  const [registryError, setRegistryError] = useState<string | null>(null);
  const [selectedTargetKey, setSelectedTargetKey] = useState<string>('cement-excel-bundle');
  const [archiveRecords, setArchiveRecords] = useState<ArchiveVersionRecord[]>([]);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [adapterStatus, setAdapterStatus] = useState<StorageAdapterStatus>({
    backend: 'indexeddb',
    backendLabel: BACKEND_LABELS_FA.indexeddb,
    fallbackActive: false,
    migratedCount: 0,
  });
  const [storageInfo, setStorageInfo] = useState<StorageUsageInfo>({
    totalUsedBytes: 0,
    archiveBytes: 0,
    quotaBytes: 250 * 1024 * 1024,
    usagePct: 0,
    itemCount: 0,
    isNearLimit: false,
    isCritical: false,
  });
  const [statuses, setStatuses] = useState<Record<string, TargetStatusSnapshot>>({});
  const [activeMonthCompletedKeys, setActiveMonthCompletedKeys] = useState<string[]>([]);
  const { selectedMonthKey, latestValidPeriod } = usePeriod();
  const activeMonthKey = selectedMonthKey || latestValidPeriod || '';
  const activeMonthLabel = useMemo(
    () =>
      activeMonthKey
        ? formatPeriodDisplayLabel('monthly', { monthKey: activeMonthKey })
        : '',
    [activeMonthKey]
  );
  const [isLoadingMeta, setIsLoadingMeta] = useState<boolean>(true);
  const [isExportingBackup, setIsExportingBackup] = useState<boolean>(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState<boolean>(false);
  const [pendingBackup, setPendingBackup] = useState<{
    fileName: string;
    pkg: FullBackupPackage;
    overrideCount: number;
    archiveCount: number;
    profilesCount: number;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [resetCandidate, setResetCandidate] = useState<DataHubTargetDescriptor | null>(null);

  const readOnlyReason = useMemo(() => {
    if (settings.auditLockEnabled && settings.userRole === 'auditor') {
      return 'قفل ممیزی فعال و نقش کاربری «ممیز» است؛ ثبت، ویرایش، بازیابی و حذف غیرمجاز می‌باشد.';
    }
    if (settings.auditLockEnabled) {
      return 'قفل ممیزی (Audit Lock) فعال است؛ تغییرات، ورود داده و بازگردانی آرشیو قفل شده‌اند.';
    }
    if (settings.userRole === 'auditor') {
      return 'نقش کاربری «ممیز» فقط‌خواندنی است؛ مجوز ثبت، ویرایش یا بازیابی آرشیو وجود ندارد.';
    }
    return '';
  }, [settings.auditLockEnabled, settings.userRole]);

  const catalog = useMemo(() => buildDataHubCatalog(schemaRegistry), [schemaRegistry]);

  const refreshArchiveAndStorage = useCallback(async (): Promise<ArchiveVersionRecord[]> => {
    const [adapterInfo, listed] = await Promise.all([
      getStorageAdapterInfo(),
      listArchiveVersionsAsync(),
    ]);
    setAdapterStatus(adapterInfo.status);
    setStorageInfo(adapterInfo.usage);
    setArchiveRecords(listed.records);
    setArchiveError(listed.error);
    return listed.records;
  }, []);

  const refreshAll = useCallback(async () => {
    setIsLoadingMeta(true);
    try {
      const [{ registry, error }, currentArchives] = await Promise.all([
        loadSchemaRegistry(),
        refreshArchiveAndStorage(),
      ]);
      setSchemaRegistry(registry);
      setRegistryError(error);
      const nextCatalog = buildDataHubCatalog(registry);
      const nextStatuses = await loadCatalogStatuses(nextCatalog, currentArchives);
      setStatuses(nextStatuses);
    } finally {
      setIsLoadingMeta(false);
    }
  }, [refreshArchiveAndStorage]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const parsedMonth = parsePeriodKey(activeMonthKey);
    if (!parsedMonth || catalog.length === 0) {
      setActiveMonthCompletedKeys([]);
      return;
    }
    const targetPrefixSlash = `${parsedMonth.year}/${String(parsedMonth.month).padStart(2, '0')}`;
    const targetKeyDash = `${parsedMonth.year}_${String(parsedMonth.month).padStart(2, '0')}`;
    const monthlyTargets = catalog.filter(
      (t) =>
        t.importMode !== 'cement-excel-bundle' &&
        getSimpleDataBucket(t) === 'monthly-reports'
    );

    let cancelled = false;
    void (async () => {
      const completed: string[] = [];
      await Promise.all(
        monthlyTargets.map(async (target) => {
          const active = await loadActiveTargetData(target);
          const data = active.data;
          if (!data) return;

          if (
            target.importMode === 'period-log-map' &&
            typeof data === 'object' &&
            !Array.isArray(data)
          ) {
            const entry = (data as Record<string, any>)[targetKeyDash];
            const days = Array.isArray(entry?.days)
              ? entry.days
              : Array.isArray(entry?.dailyRecords)
              ? entry.dailyRecords
              : [];
            if (days.length > 0) completed.push(target.key);
            return;
          }

          if (Array.isArray(data)) {
            const hasMatch = data.some((row) => {
              if (!row || typeof row !== 'object') return false;
              const r = row as Record<string, any>;
              const rawMonthKey = String(r.periodKey || r.monthKey || '').trim();
              if (rawMonthKey === targetKeyDash || rawMonthKey === targetPrefixSlash) {
                return true;
              }
              const rawDate = String(r.dateKey || r.Date || r.jalaliDate || '').trim();
              if (rawDate.startsWith(targetPrefixSlash)) return true;
              const parsedDate = parseJalaliString(rawDate);
              if (
                parsedDate &&
                parsedDate.year === parsedMonth.year &&
                parsedDate.month === parsedMonth.month
              ) {
                return true;
              }
              return (
                Number(r.year || r.Year) === parsedMonth.year &&
                Number(r.month || r.Month) === parsedMonth.month
              );
            });
            if (hasMatch) completed.push(target.key);
          }
        })
      );
      if (!cancelled) {
        setActiveMonthCompletedKeys(completed);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeMonthKey, catalog, statuses]);

  const handleApplyPayload = async (params: {
    target: DataHubTargetDescriptor;
    payload: unknown;
    source: 'excel' | 'json' | 'form';
    mergeStrategy: MergeStrategy;
    notes: string;
    mappingProfileName?: string;
    sourceSheetName?: string;
  }): Promise<boolean> => {
    setFeedback(null);
    if (isReadOnly) {
      setFeedback({ type: 'error', text: readOnlyReason });
      return false;
    }

    const res = await applyPayloadWithArchive({
      target: params.target,
      payload: params.payload,
      source: params.source,
      mergeStrategy: params.mergeStrategy,
      registeredByRole: settings.userRole,
      registeredByName: settings.userName,
      notes: params.notes,
      mappingProfileName: params.mappingProfileName,
      sourceSheetName: params.sourceSheetName,
      schemaRegistry,
    });

    const latestArchives = await refreshArchiveAndStorage();
    const nextStatuses = await loadCatalogStatuses(catalog, latestArchives);
    setStatuses(nextStatuses);

    if (!res.ok) {
      setFeedback({
        type: 'error',
        text: res.error || 'خطا در اعمال و ذخیره‌سازی داده.',
      });
      return false;
    }

    onDataApplied?.({
      targetKey: params.target.key,
      storageKey: params.target.storageKey,
      syncedPeriodKey: res.syncedPeriodKey,
    });

    setFeedback({
      type: 'success',
      text: `داده‌ها برای «${params.target.label}» اعمال شد و نسخه v${toPersianDigits(
        res.archiveRecord?.version ?? 1
      )}${params.mappingProfileName ? ` (پروفایل: ${params.mappingProfileName})` : ''} همراه با اسنپ‌شات پشتیبان قبلی در آرشیو ثبت گردید.`,
    });
    return true;
  };

  const handleApplyBatch = async (
    items: Array<{
      target: DataHubTargetDescriptor;
      payload: unknown;
      source: 'excel' | 'json';
      mergeStrategy: MergeStrategy;
      notes: string;
      mappingProfileName?: string;
      sourceSheetName?: string;
    }>
  ): Promise<boolean> => {
    setFeedback(null);
    if (isReadOnly) {
      setFeedback({ type: 'error', text: readOnlyReason });
      return false;
    }
    const succeeded: string[] = [];
    const failed: string[] = [];

    for (const item of items) {
      const res = await applyPayloadWithArchive({
        target: item.target,
        payload: item.payload,
        source: item.source,
        mergeStrategy: item.mergeStrategy,
        registeredByRole: settings.userRole,
        registeredByName: settings.userName,
        notes: item.notes,
        mappingProfileName: item.mappingProfileName,
        sourceSheetName: item.sourceSheetName,
        schemaRegistry,
      });
      if (res.ok) {
        succeeded.push(
          `${item.sourceSheetName || item.target.label} → ${item.target.label} (v${toPersianDigits(
            res.archiveRecord?.version ?? 1
          )})`
        );
        onDataApplied?.({
          targetKey: item.target.key,
          storageKey: item.target.storageKey,
          syncedPeriodKey: res.syncedPeriodKey,
        });
      } else {
        failed.push(`${item.sourceSheetName || item.target.label}: ${res.error || 'خطای ناشناخته'}`);
      }
    }

    const latestArchives = await refreshArchiveAndStorage();
    const nextStatuses = await loadCatalogStatuses(catalog, latestArchives);
    setStatuses(nextStatuses);

    if (failed.length > 0) {
      setFeedback({
        type: 'error',
        text: `اعمال ${toPersianDigits(failed.length)} شیت ناموفق بود: ${failed.join(' | ')}${
          succeeded.length > 0 ? ` (موفق: ${succeeded.join('، ')})` : ''
        }`,
      });
      return false;
    }

    setFeedback({
      type: 'success',
      text: `${toPersianDigits(succeeded.length)} شیت با موفقیت تفکیک، اعمال و آرشیو شد: ${succeeded.join(' | ')}`,
    });
    return true;
  };

  const handleRestoreVersion = async (record: ArchiveVersionRecord) => {
    setFeedback(null);
    if (isReadOnly) {
      setFeedback({ type: 'error', text: readOnlyReason });
      return;
    }
    const res = await restoreArchiveVersion({
      record,
      catalog,
      registeredByRole: settings.userRole,
      registeredByName: settings.userName,
      schemaRegistry,
    });
    const latestArchives = await refreshArchiveAndStorage();
    const nextStatuses = await loadCatalogStatuses(catalog, latestArchives);
    setStatuses(nextStatuses);

    if (!res.ok) {
      setFeedback({
        type: 'error',
        text: res.error || 'خطا در بازیابی نسخه انتخاب‌شده.',
      });
      return;
    }

    onDataApplied?.({
      targetKey: record.targetKey,
      storageKey: record.storageKey,
      syncedPeriodKey: record.periodKey !== 'global' ? record.periodKey : undefined,
    });

    setFeedback({
      type: 'success',
      text: `نسخه v${toPersianDigits(record.version)} از «${record.targetLabel}» با موفقیت بازیابی و با نسخه جدید v${toPersianDigits(
        res.restoredRecord?.version ?? record.version + 1
      )} آرشیو شد.`,
    });
  };

  const handleDeleteVersion = async (record: ArchiveVersionRecord) => {
    setFeedback(null);
    if (isReadOnly) {
      setFeedback({ type: 'error', text: readOnlyReason });
      return;
    }
    const res = await deleteArchiveVersionAsync(record.id);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'خطا در حذف نسخه آرشیو.' });
      return;
    }
    const latestArchives = await refreshArchiveAndStorage();
    const nextStatuses = await loadCatalogStatuses(catalog, latestArchives);
    setStatuses(nextStatuses);
    setFeedback({
      type: 'success',
      text: `نسخه v${toPersianDigits(record.version)} از «${record.targetLabel}» حذف شد.`,
    });
  };

  const handleConfirmResetTarget = async () => {
    if (!resetCandidate || isReadOnly) return;
    setFeedback(null);
    const res = await clearTargetOverrideAsync(resetCandidate);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'خطا در بازنشانی.' });
      setResetCandidate(null);
      return;
    }
    onDataApplied?.({
      targetKey: resetCandidate.key,
      storageKey: resetCandidate.storageKey,
    });
    const latestArchives = await refreshArchiveAndStorage();
    const nextStatuses = await loadCatalogStatuses(catalog, latestArchives);
    setStatuses(nextStatuses);
    setFeedback({
      type: 'success',
      text: `داده‌های محلی «${resetCandidate.label}» حذف شد و از فایل اصلی داخل public بازخوانی می‌شود.`,
    });
    setResetCandidate(null);
  };

  const handleExportFullBackup = async () => {
    setFeedback(null);
    setIsExportingBackup(true);
    try {
      const res = await exportFullBackupPackage(catalog);
      if (!res.ok || !res.pkg) {
        setFeedback({ type: 'error', text: res.error || 'خطا در تهیه بسته کامل پشتیبان.' });
        return;
      }
      setFeedback({
        type: 'success',
        text: `بسته کامل پشتیبان شامل ${formatPersianNumber(
          Object.keys(res.pkg.overrides).length
        )} مسیر داده محلی، ${formatPersianNumber(
          res.pkg.archive.length
        )} نسخه آرشیو و ${formatPersianNumber(
          res.pkg.mappingProfiles.length
        )} پروفایل نگاشت دانلود شد.`,
      });
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (backupInputRef.current) backupInputRef.current.value = '';
    if (!file) return;
    setFeedback(null);
    if (!file.name.toLowerCase().endsWith('.json')) {
      setFeedback({
        type: 'error',
        text: 'لطفاً یک فایل بسته پشتیبان با پسوند .json انتخاب کنید.',
      });
      return;
    }
    try {
      const text = await file.text();
      const parsed = safeJsonParse<unknown>(text);
      const checked = validateFullBackupPackage(parsed);
      if (!checked.valid || !checked.pkg) {
        setFeedback({
          type: 'error',
          text: checked.error || 'فایل پشتیبان انتخاب‌شده معتبر نیست.',
        });
        return;
      }
      setPendingBackup({
        fileName: file.name,
        pkg: checked.pkg,
        overrideCount: checked.overrideCount,
        archiveCount: checked.archiveCount,
        profilesCount: checked.profilesCount,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `خطا در خواندن فایل پشتیبان: ${err instanceof Error ? err.message : 'فرمت نامعتبر'}`,
      });
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!pendingBackup || isReadOnly) return;
    setIsRestoringBackup(true);
    setFeedback(null);
    try {
      const res = await restoreFullBackupPackage({
        pkg: pendingBackup.pkg,
        catalog,
        registeredByRole: settings.userRole,
        registeredByName: settings.userName,
        schemaRegistry,
      });
      const latestArchives = await refreshArchiveAndStorage();
      const nextStatuses = await loadCatalogStatuses(catalog, latestArchives);
      setStatuses(nextStatuses);

      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: res.error || 'خطا در بازیابی بسته کامل پشتیبان.',
        });
        return;
      }

      onDataApplied?.({
        targetKey: 'cement-excel-bundle',
        storageKey: 'cement_production_logs',
      });
      onDataApplied?.({
        targetKey: 'config-header-kpis',
        storageKey: 'enms_header_kpis',
      });

      setFeedback({
        type: 'success',
        text: `بسته پشتیبان با موفقیت بازیابی شد (${formatPersianNumber(
          res.restoredOverrides
        )} مسیر داده، ${formatPersianNumber(res.restoredArchives)} نسخه آرشیو و ${formatPersianNumber(
          res.restoredProfiles
        )} پروفایل نگاشت). یک اسنپ‌شات پشتیبان از وضعیت قبلی نیز در آرشیو ذخیره گردید.`,
      });
      setPendingBackup(null);
    } finally {
      setIsRestoringBackup(false);
    }
  };

  const handleExportActive = async (target: DataHubTargetDescriptor, format: 'json' | 'excel') => {
    setFeedback(null);
    const active = await loadActiveTargetData(target);
    if (active.data === null) {
      setFeedback({
        type: 'error',
        text: active.error || `داده‌ای برای «${target.label}» یافت نشد.`,
      });
      return;
    }
    try {
      if (format === 'json') {
        exportPayloadAsJson(active.data, target.key);
      } else {
        exportPayloadAsExcel(active.data, target.key, target.key);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `خطا در ایجاد فایل خروجی برای «${target.label}»: ${
          err instanceof Error ? err.message : 'خطای ناشناخته'
        }`,
      });
    }
  };

  const summaryStats = useMemo(() => {
    const overridesCount = Object.values(statuses).filter((s) => s.hasLocalOverride).length;
    const errorCount = Object.values(statuses).filter((s) => s.publicStatus === 'error').length;
    const healthyCount = Object.values(statuses).filter((s) => s.publicStatus === 'ok').length;
    return {
      totalTargets: catalog.length,
      overridesCount,
      errorCount,
      healthyCount,
      archiveCount: archiveRecords.length,
    };
  }, [statuses, catalog.length, archiveRecords.length]);

  const storageBarClass = storageInfo.isCritical
    ? 'bg-rose-500'
    : storageInfo.isNearLimit
    ? 'bg-amber-500'
    : 'bg-emerald-500';

  return (
    <div className="p-5 md:p-6 space-y-5 max-w-[1600px] mx-auto" dir="rtl">
      {/* هدر اصلی تب */}
      <header className="enms-card rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] flex items-center justify-center text-[var(--color-primary)] shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base md:text-lg font-black text-[var(--color-text-primary)]">
                مرکز ورود داده و آرشیو (Data Hub & Archive)
              </h1>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                نقطه مرکزی ثبت، وارد کردن اکسل/JSON، اعتبارسنجی مبتنی بر اسکیما و نگهداری آرشیو نسخه‌دار متصل به فایل‌های /config و /data
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              onChange={(e) => void handleBackupFileSelected(e)}
              className="hidden"
              id="enms-full-backup-input"
            />
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border inline-flex items-center gap-1.5 ${
                adapterStatus.fallbackActive
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : adapterStatus.backend === 'desktop-fs'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>{adapterStatus.backendLabel}</span>
            </span>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)]">
              نقش فعال: {ROLE_LABELS_FA[settings.userRole]}
            </span>
            {schemaRegistry?.registryVersion && (
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                Schema v{schemaRegistry.registryVersion}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleExportFullBackup()}
              disabled={isExportingBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingBackup ? 'در حال تهیه...' : 'خروجی بکاپ کامل'}</span>
            </button>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => backupInputRef.current?.click()}
              title={isReadOnly ? readOnlyReason : 'بازیابی بسته کامل پشتیبان (.json)'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FolderArchive className="w-3.5 h-3.5" />
              <span>بازیابی بکاپ کامل</span>
            </button>
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={isLoadingMeta}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] hover:bg-[var(--color-bg-hover)] text-xs text-[var(--color-text-primary)] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMeta ? 'animate-spin' : ''}`} />
              <span>بروزرسانی</span>
            </button>
          </div>
        </div>

        {/* نوار وضعیت خلاصه و مصرف حافظه محلی */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-[var(--color-border)]">
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
            <div className="text-[10px] text-[var(--color-text-muted)]">منابع متصل (/config و /data)</div>
            <div className="text-lg font-black font-mono text-[var(--color-text-primary)] mt-0.5">
              {formatPersianNumber(summaryStats.totalTargets)}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
            <div className="text-[10px] text-[var(--color-text-muted)]">نسخه‌های آرشیو محلی</div>
            <div className="text-lg font-black font-mono text-[var(--color-primary)] mt-0.5">
              {formatPersianNumber(summaryStats.archiveCount)}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
            <div className="text-[10px] text-[var(--color-text-muted)]">مسیرهای دارای داده محلی</div>
            <div className="text-lg font-black font-mono text-amber-500 mt-0.5">
              {formatPersianNumber(summaryStats.overridesCount)}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
            <div className="text-[10px] text-[var(--color-text-muted)]">سلامت فایل‌های public</div>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs font-bold text-emerald-500">
                {toPersianDigits(summaryStats.healthyCount)} سالم
              </span>
              {summaryStats.errorCount > 0 && (
                <span className="text-xs font-bold text-rose-500">
                  {toPersianDigits(summaryStats.errorCount)} خطا
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] mb-1">
              <span className="inline-flex items-center gap-1">
                <HardDrive className="w-3 h-3" />
                <span>فضای ذخیره‌سازی محلی</span>
              </span>
              <span className="font-mono font-bold text-[var(--color-text-primary)]">
                {toPersianDigits(storageInfo.usagePct.toFixed(1))}٪
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[var(--color-border)] overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${storageBarClass}`}
                style={{ width: `${Math.max(2, storageInfo.usagePct)}%` }}
              />
            </div>
            <div className="text-[10px] text-[var(--color-text-muted)] mt-1 font-mono">
              {formatBytesReadable(storageInfo.totalUsedBytes)} /{' '}
              {formatBytesReadable(storageInfo.quotaBytes)} (آرشیو:{' '}
              {formatBytesReadable(storageInfo.archiveBytes)})
            </div>
          </div>
        </div>
      </header>

      {/* هشدار قفل ممیزی یا نقش ممیز */}
      {isReadOnly && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200"
        >
          <Lock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">حالت محافظت‌شده / فقط‌خواندنی فعال است</div>
            <div>{readOnlyReason} امکان مشاهده آرشیو، پیش‌نمایش اعتبارسنجی و دریافت خروجی JSON/اکسل و بکاپ کامل همچنان باز است.</div>
          </div>
        </div>
      )}

      {/* هشدار fallback به localStorage */}
      {adapterStatus.fallbackActive && adapterStatus.fallbackReason && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">حالت ذخیره‌سازی جایگزین (Fallback) فعال شده است</div>
            <div>{adapterStatus.fallbackReason}</div>
          </div>
        </div>
      )}

      {/* اطلاع‌رسانی انتقال خودکار داده‌های قبلی به IndexedDB */}
      {!adapterStatus.fallbackActive && adapterStatus.migratedCount > 0 && (
        <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 p-3 flex items-center gap-2 text-xs text-sky-800 dark:text-sky-200">
          <Info className="w-4 h-4 text-sky-500 shrink-0" />
          <span>
            {formatPersianNumber(adapterStatus.migratedCount)} کلید داده قبلی به‌صورت خودکار و بدون تغییر مسیرها از localStorage به پایگاه داده IndexedDB منتقل شد.
          </span>
        </div>
      )}

      {/* هشدار نزدیک شدن به سقف حافظه محلی */}
      {storageInfo.isNearLimit && (
        <div
          role="alert"
          className={`rounded-xl border p-3.5 flex items-start gap-2.5 text-xs ${
            storageInfo.isCritical
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              {storageInfo.isCritical
                ? 'هشدار بحرانی: فضای ذخیره‌سازی محلی تقریباً پر است'
                : 'هشدار: مصرف فضای ذخیره‌سازی محلی به بیش از ۷۵٪ رسیده است'}
            </div>
            <div>
              برای جلوگیری از خطای ذخیره‌سازی در ورود داده جدید، از نسخه‌های قدیمی آرشیو خروجی JSON/اکسل گرفته و آن‌ها را حذف کنید.
            </div>
          </div>
        </div>
      )}

      {/* خطاهای بارگذاری اسکیما یا آرشیو */}
      {(registryError || archiveError) && (
        <DataErrorBanner
          title="خطا در خواندن رجیستری اسکیما یا آرشیو محلی"
          errors={[
            ...(registryError ? [{ filePath: '/data/schema-registry.json', message: registryError }] : []),
            ...(archiveError ? [{ message: archiveError }] : []),
          ]}
          onRetry={() => void refreshAll()}
        />
      )}

      {/* پیام نتیجه عملیات (شامل خطای پر شدن فضا) */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 text-xs ${
            feedback.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'error' ? (
              <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-bold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
          >
            بستن
          </button>
        </div>
      )}

      {/* نوار ساب‌تب‌های داخلی */}
      <nav className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border)] pb-3">
        <button
          type="button"
          onClick={() => setActiveSubTab('import')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
            activeSubTab === 'import'
              ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary-border)]'
              : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
          }`}
        >
          <Upload className="w-4 h-4" />
          <span>وارد کردن اکسل / JSON</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('entry')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
            activeSubTab === 'entry'
              ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary-border)]'
              : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
          }`}
        >
          <FileEdit className="w-4 h-4" />
          <span>ثبت دستی بر اساس اسکیما</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('archive')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
            activeSubTab === 'archive'
              ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary-border)]'
              : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
          }`}
        >
          <Archive className="w-4 h-4" />
          <span>آرشیو نسخه‌دار ({toPersianDigits(archiveRecords.length)})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('catalog')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
            activeSubTab === 'catalog'
              ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary-border)]'
              : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>نقشه مسیرها و وضعیت فایل‌ها ({toPersianDigits(catalog.length)})</span>
        </button>
      </nav>

      {/* محتوای هر بخش */}
      {activeSubTab === 'import' && (
        <ImportPreviewPanel
          catalog={catalog}
          schemaRegistry={schemaRegistry}
          selectedTargetKey={selectedTargetKey}
          onSelectTargetKey={setSelectedTargetKey}
          statuses={statuses}
          activeMonthKey={activeMonthKey}
          activeMonthLabel={activeMonthLabel}
          activeMonthCompletedKeys={activeMonthCompletedKeys}
          isReadOnly={isReadOnly}
          readOnlyReason={readOnlyReason}
          onApply={handleApplyPayload}
          onApplyBatch={handleApplyBatch}
        />
      )}

      {activeSubTab === 'entry' && (
        <SchemaEntryForm
          catalog={catalog}
          schemaRegistry={schemaRegistry}
          selectedTargetKey={selectedTargetKey}
          onSelectTargetKey={setSelectedTargetKey}
          isReadOnly={isReadOnly}
          readOnlyReason={readOnlyReason}
          onApply={handleApplyPayload}
        />
      )}

      {activeSubTab === 'archive' && (
        <ArchiveVersionsTable
          records={archiveRecords}
          catalog={catalog}
          isReadOnly={isReadOnly}
          readOnlyReason={readOnlyReason}
          onRestore={handleRestoreVersion}
          onDelete={(rec) => void handleDeleteVersion(rec)}
        />
      )}

      {activeSubTab === 'catalog' && (
        <div className="space-y-4">
          {/* فیلتر ۶ گروه منطقی بدون ادغام فیزیکی فایل‌ها */}
          <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveCatalogGroup('all')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                activeCatalogGroup === 'all'
                  ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary-border)]'
                  : 'bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
              }`}
            >
              همه گروه‌ها ({toPersianDigits(catalog.length)})
            </button>
            {DATA_HUB_GROUP_ORDER.map((groupKey) => {
              const count = catalog.filter((c) => c.group === groupKey).length;
              if (count === 0) return null;
              return (
                <button
                  key={groupKey}
                  type="button"
                  onClick={() => setActiveCatalogGroup(groupKey)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    activeCatalogGroup === groupKey
                      ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary-border)]'
                      : 'bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
                  }`}
                >
                  {GROUP_LABELS_FA[groupKey]} ({toPersianDigits(count)})
                </button>
              );
            })}
          </div>

          <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-[var(--color-bg-surface)] border-b border-[var(--color-border)] text-[var(--color-text-secondary)]">
                  <tr>
                    <th className="px-3 py-2.5 font-bold whitespace-nowrap">عنوان مسیر</th>
                    <th className="px-3 py-2.5 font-bold whitespace-nowrap">گروه</th>
                    <th className="px-3 py-2.5 font-bold whitespace-nowrap">فایل در public</th>
                    <th className="px-3 py-2.5 font-bold whitespace-nowrap">وضعیت فایل اصلی</th>
                    <th className="px-3 py-2.5 font-bold whitespace-nowrap">تعداد رکورد فعال</th>
                    <th className="px-3 py-2.5 font-bold whitespace-nowrap">نسخه‌های آرشیو</th>
                    <th className="px-3 py-2.5 font-bold whitespace-nowrap text-center">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {DATA_HUB_GROUP_ORDER.filter(
                    (g) => activeCatalogGroup === 'all' || activeCatalogGroup === g
                  ).map((groupKey) => {
                    const groupItems = catalog.filter((t) => t.group === groupKey);
                    if (groupItems.length === 0) return null;
                    return (
                      <React.Fragment key={groupKey}>
                        <tr className="bg-[var(--color-bg-surface)]/80">
                          <td
                            colSpan={7}
                            className="px-3 py-2 text-[11px] font-black text-[var(--color-primary)]"
                          >
                            {GROUP_LABELS_FA[groupKey]} ({toPersianDigits(groupItems.length)} مسیر مستقل)
                          </td>
                        </tr>
                        {groupItems.map((target) => {
                          const st = statuses[target.key];
                          return (
                            <tr key={target.key} className="hover:bg-[var(--color-bg-hover)]">
                              <td className="px-3 py-2.5 min-w-[190px]">
                                <div className="font-bold text-[var(--color-text-primary)]">{target.label}</div>
                                <div className="text-[10px] text-[var(--color-text-muted)] line-clamp-1">
                                  {target.description}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-[var(--color-text-secondary)]">
                                {target.groupLabel}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[10px] text-[var(--color-text-muted)]" dir="ltr">
                                {target.filePath}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                {!st ? (
                                  <span className="text-[11px] text-[var(--color-text-muted)]">در حال بررسی...</span>
                                ) : st.publicStatus === 'virtual' ? (
                                  <span className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 text-[10px] font-bold">
                                    مسیر ترکیبی
                                  </span>
                                ) : st.publicStatus === 'ok' ? (
                                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-bold">
                                    سالم
                                  </span>
                                ) : st.publicStatus === 'empty' ? (
                                  <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[10px] font-bold">
                                    بدون داده
                                  </span>
                                ) : (
                                  <span
                                    className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[10px] font-bold"
                                    title={st.publicError}
                                  >
                                    خطا
                                  </span>
                                )}
                                {st?.hasLocalOverride && (
                                  <span className="mr-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                                    محلی
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap font-mono font-bold text-[var(--color-text-primary)]">
                                {st?.activeRecordCount !== null && st?.activeRecordCount !== undefined
                                  ? formatPersianNumber(st.activeRecordCount)
                                  : '—'}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[var(--color-text-secondary)]">
                                {toPersianDigits(st?.archiveCount ?? 0)}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedTargetKey(target.key);
                                      setActiveSubTab('import');
                                    }}
                                    title="ورود فایل برای این مسیر"
                                    className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-[var(--color-primary-bg)] text-[var(--color-primary)] cursor-pointer"
                                  >
                                    <Upload className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleExportActive(target, 'json')}
                                    title="خروجی JSON فعال"
                                    className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 cursor-pointer"
                                  >
                                    <FileJson className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleExportActive(target, 'excel')}
                                    title="خروجی اکسل فعال"
                                    className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                                  >
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                  </button>
                                  {st?.hasLocalOverride && (
                                    <button
                                      type="button"
                                      disabled={isReadOnly}
                                      onClick={() => setResetCandidate(target)}
                                      title={isReadOnly ? readOnlyReason : 'حذف داده محلی و بازنشانی به فایل اصلی public'}
                                      className="p-1.5 rounded-md border border-[var(--color-border)] hover:bg-rose-500/15 text-rose-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* مودال پیش‌نمایش و تأیید بازیابی بسته کامل پشتیبان */}
      {pendingBackup && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingBackup(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-start gap-3">
              <FolderArchive className="w-5 h-5 text-sky-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
                  تأیید بازیابی بسته کامل پشتیبان
                </h3>
                <p className="text-[11px] text-[var(--color-text-muted)] font-mono" dir="ltr">
                  {pendingBackup.fileName}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5">
                <div className="text-[10px] text-[var(--color-text-muted)]">مسیرهای داده</div>
                <div className="text-sm font-black font-mono text-[var(--color-text-primary)]">
                  {formatPersianNumber(pendingBackup.overrideCount)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5">
                <div className="text-[10px] text-[var(--color-text-muted)]">نسخه‌های آرشیو</div>
                <div className="text-sm font-black font-mono text-[var(--color-primary)]">
                  {formatPersianNumber(pendingBackup.archiveCount)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5">
                <div className="text-[10px] text-[var(--color-text-muted)]">پروفایل نگاشت</div>
                <div className="text-sm font-black font-mono text-cyan-600 dark:text-cyan-400">
                  {formatPersianNumber(pendingBackup.profilesCount)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5">
                <div className="text-[10px] text-[var(--color-text-muted)]">تاریخ بکاپ</div>
                <div className="text-[11px] font-bold font-mono text-[var(--color-text-primary)] mt-0.5">
                  {pendingBackup.pkg.jalaliDateTime}
                </div>
              </div>
            </div>

            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              پیش از بازیابی، یک <strong>اسنپ‌شات پشتیبان کامل</strong> از وضعیت فعلی سیستم به‌صورت خودکار در آرشیو ذخیره می‌شود. نسخه‌های آرشیو قبلی با نسخه‌های فایل بکاپ ادغام می‌شوند تا سابقه‌ای حذف نگردد.
            </p>

            {isReadOnly && (
              <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                <Lock className="w-3.5 h-3.5" />
                <span>{readOnlyReason}</span>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingBackup(null)}
                disabled={isRestoringBackup}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] text-xs cursor-pointer disabled:opacity-50"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={isReadOnly || isRestoringBackup}
                onClick={() => void handleConfirmRestoreBackup()}
                className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                {isRestoringBackup ? 'در حال بازیابی...' : 'تأیید و بازیابی کامل'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال تأیید بازنشانی به فایل اصلی public */}
      {resetCandidate && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setResetCandidate(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <h3 className="text-sm font-bold text-[var(--color-text-primary)]">
              بازنشانی به فایل اصلی public
            </h3>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              تغییرات محلی مسیر <strong>{resetCandidate.label}</strong> حذف می‌شود و برنامه مجدداً از{' '}
              <span className="font-mono" dir="ltr">{resetCandidate.filePath}</span> می‌خواند. نسخه‌های ثبت‌شده در آرشیو حفظ می‌شوند.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetCandidate(null)}
                className="px-3.5 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] text-xs cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => void handleConfirmResetTarget()}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                تأیید بازنشانی
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataHubArchiveTab;
