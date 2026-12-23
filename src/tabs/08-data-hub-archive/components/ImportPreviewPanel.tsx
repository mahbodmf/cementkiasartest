import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  FileJson,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Sparkles,
  Trash2,
  ShieldAlert,
  ArrowLeftRight,
  Lock,
  Save,
  Layers,
  SlidersHorizontal,
  CalendarCheck2,
  FileStack,
  CheckSquare,
  Square,
  X,
  Download,
  ChevronDown,
  FileText,
  Info,
} from 'lucide-react';
import {
  DataHubTargetDescriptor,
  GROUP_LABELS_FA,
  DataHubGroup,
  SchemaRegistryPayload,
  MergeStrategy,
  TargetStatusSnapshot,
  ValidationResult,
  autoDetectTargetKey,
  parseUploadedHubFile,
  validatePayloadForTarget,
} from '../../../services/dataHubService';
import {
  ColumnMappingRule,
  MappingProfile,
  ParsedExcelSheet,
  SIMPLE_BUCKET_LABELS_FA,
  SimpleDataBucket,
  TRANSFORM_LABELS_FA,
  TargetFieldOption,
  UnitTransformType,
  analyzeMultipleExcelWorkbooks,
  applyColumnTransform,
  applyMappingToSheetRows,
  buildInitialMappingRules,
  deleteMappingProfile,
  getSimpleDataBucket,
  listMappingProfiles,
  loadTargetFieldOptions,
  saveMappingProfile,
  upsertAutoDetectionProfile,
} from '../../../services/excelMappingService';
import {
  TemplateFileFormat,
  downloadTargetTemplate,
} from '../../../services/templateGeneratorService';
import { JALALI_MONTHS, getTodayJalali } from '../../../services/calendar';
import { formatPersianNumber, toPersianDigits } from '../../../utils/persianUtils';

export interface ApplyItemPayload {
  target: DataHubTargetDescriptor;
  payload: unknown;
  source: 'excel' | 'json';
  mergeStrategy: MergeStrategy;
  notes: string;
  mappingProfileName?: string;
  sourceSheetName?: string;
}

interface ImportPreviewPanelProps {
  catalog: DataHubTargetDescriptor[];
  schemaRegistry: SchemaRegistryPayload | null;
  selectedTargetKey: string;
  onSelectTargetKey: (key: string) => void;
  statuses?: Record<string, TargetStatusSnapshot>;
  activeMonthKey?: string;
  activeMonthLabel?: string;
  activeMonthCompletedKeys?: string[];
  isReadOnly: boolean;
  readOnlyReason: string;
  onApply: (params: ApplyItemPayload) => Promise<boolean>;
  onApplyBatch?: (items: ApplyItemPayload[]) => Promise<boolean>;
}

interface ParsedStagedJsonOrBundle {
  fileName: string;
  fileSizeBytes: number;
  source: 'excel' | 'json';
  payload: unknown;
  autoDetectedKey: string | null;
}

interface QueuedExcelItem {
  id: string; // unique: fileName::sheetName::counter
  fileName: string;
  fileSizeBytes: number;
  sheet: ParsedExcelSheet;
  included: boolean;
  targetKey: string;
  rules: ColumnMappingRule[];
  profileId: string;
  profileName: string;
  mergeStrategy: MergeStrategy;
}

export const ImportPreviewPanel: React.FC<ImportPreviewPanelProps> = ({
  catalog,
  schemaRegistry,
  selectedTargetKey,
  onSelectTargetKey,
  statuses = {},
  activeMonthKey = '',
  activeMonthLabel = '',
  activeMonthCompletedKeys = [],
  isReadOnly,
  readOnlyReason,
  onApply,
  onApplyBatch,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queueCounterRef = useRef(0);
  const today = getTodayJalali();

  const [autoRoute, setAutoRoute] = useState(true);
  const [autoSaveProfiles, setAutoSaveProfiles] = useState(true);
  const [bucketFilter, setBucketFilter] = useState<'all' | SimpleDataBucket>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [parseProgressText, setParseProgressText] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [fileErrors, setFileErrors] = useState<Array<{ fileName: string; error: string }>>([]);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const templateMenuRef = useRef<HTMLDivElement>(null);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!templateMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        templateMenuRef.current &&
        !templateMenuRef.current.contains(event.target as Node)
      ) {
        setTemplateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [templateMenuOpen]);

  // حالت JSON یا بسته کلاسیک اکسل ۴گانه
  const [staged, setStaged] = useState<ParsedStagedJsonOrBundle | null>(null);
  const [mergeStrategy, setMergeStrategy] = useState<MergeStrategy>('merge');
  const [notes, setNotes] = useState('');
  const [excelYear, setExcelYear] = useState<number>(today.year);
  const [excelMonth, setExcelMonth] = useState<number>(today.month);
  const [useManualExcelPeriod, setUseManualExcelPeriod] = useState(false);

  // صف ورود دسته‌ای چندفایلی / چندشیتی
  const [uploadedExcelFiles, setUploadedExcelFiles] = useState<File[]>([]);
  const [queueItems, setQueueItems] = useState<QueuedExcelItem[]>([]);
  const [activeQueueId, setActiveQueueId] = useState<string>('');
  const [savedProfiles, setSavedProfiles] = useState<MappingProfile[]>([]);
  const [targetFieldsCache, setTargetFieldsCache] = useState<Record<string, TargetFieldOption[]>>({});

  useEffect(() => {
    const { profiles } = listMappingProfiles();
    setSavedProfiles(profiles);
  }, []);

  const groupedCatalog = useMemo(() => {
    const groups: Record<DataHubGroup, DataHubTargetDescriptor[]> = {
      operations: [],
      core: [],
      config: [],
      context: [],
      review: [],
      governance: [],
    };
    for (const item of catalog) {
      groups[item.group].push(item);
    }
    return groups;
  }, [catalog]);

  const routableCatalog = useMemo(
    () => catalog.filter((c) => c.importMode !== 'cement-excel-bundle'),
    [catalog]
  );

  const selectedTarget = useMemo(
    () => catalog.find((c) => c.key === selectedTargetKey) || catalog[0],
    [catalog, selectedTargetKey]
  );

  const activeSchema = selectedTarget?.schemaKey
    ? schemaRegistry?.datasets?.[selectedTarget.schemaKey]
    : undefined;

  // خلاصه دوگروهی ساده (گزارش‌های دوره‌ای/ماهانه vs اسناد و تنظیمات دوره‌ای/ممیزی)
  const twoBucketSummary = useMemo(() => {
    const monthlyTargets = routableCatalog.filter((t) => getSimpleDataBucket(t) === 'monthly-reports');
    const governanceTargets = routableCatalog.filter((t) => getSimpleDataBucket(t) === 'governance-config');
    const completedSet = new Set(activeMonthCompletedKeys);

    const monthlyCompleted = monthlyTargets.filter((t) => completedSet.has(t.key)).length;
    const monthlyWithData = monthlyTargets.filter(
      (t) => statuses[t.key]?.publicStatus === 'ok' || statuses[t.key]?.hasLocalOverride
    ).length;
    const monthlyErrors = monthlyTargets.filter((t) => statuses[t.key]?.publicStatus === 'error').length;

    const govHealthy = governanceTargets.filter(
      (t) => statuses[t.key]?.publicStatus === 'ok' || statuses[t.key]?.hasLocalOverride
    ).length;
    const govOverrides = governanceTargets.filter((t) => statuses[t.key]?.hasLocalOverride).length;
    const govErrors = governanceTargets.filter((t) => statuses[t.key]?.publicStatus === 'error').length;

    return {
      monthlyTotal: monthlyTargets.length,
      monthlyCompleted,
      monthlyPct:
        monthlyTargets.length > 0 ? Math.round((monthlyCompleted / monthlyTargets.length) * 100) : 0,
      monthlyWithData,
      monthlyErrors,
      govTotal: governanceTargets.length,
      govHealthy,
      govOverrides,
      govErrors,
    };
  }, [routableCatalog, statuses, activeMonthCompletedKeys]);

  const ensureTargetFields = async (targetKey: string): Promise<TargetFieldOption[]> => {
    if (targetFieldsCache[targetKey]) return targetFieldsCache[targetKey];
    const target = catalog.find((c) => c.key === targetKey);
    if (!target) return [];
    const fields = await loadTargetFieldOptions(target, schemaRegistry);
    setTargetFieldsCache((prev) => ({ ...prev, [targetKey]: fields }));
    return fields;
  };

  const resetAllStaged = () => {
    setStaged(null);
    setQueueItems([]);
    setUploadedExcelFiles([]);
    setActiveQueueId('');
    setParseError(null);
    setFileErrors([]);
    setProfileFeedback(null);
    setParseProgressText('');
  };

  const handleDownloadTemplate = async (format: TemplateFileFormat) => {
    if (!selectedTarget) return;
    setTemplateMenuOpen(false);
    setIsDownloadingTemplate(true);
    setParseError(null);
    setProfileFeedback(null);
    try {
      const res = await downloadTargetTemplate({
        target: selectedTarget,
        format,
        schemaRegistry,
      });
      if (!res.ok) {
        setProfileFeedback({
          type: 'error',
          text: res.error || 'خطا در تولید فایل قالب نمونه.',
        });
        return;
      }
      setProfileFeedback({
        type: 'success',
        text: `قالب نمونه «${res.fileName}» به‌صورت محلی (بدون نیاز به اینترنت) همراه با ردیف مثال و راهنمای ستون‌ها و واحدها دانلود شد.`,
      });
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const appendExcelFilesToQueue = async (files: File[]) => {
    const { profiles } = listMappingProfiles();
    setSavedProfiles(profiles);
    setParseProgressText(`در حال تحلیل ${toPersianDigits(files.length)} فایل اکسل...`);

    const { batch, fieldMap } = await analyzeMultipleExcelWorkbooks(
      files,
      catalog,
      schemaRegistry,
      profiles
    );

    const nextCache: Record<string, TargetFieldOption[]> = { ...targetFieldsCache };
    fieldMap.forEach((fields, key) => {
      nextCache[key] = fields;
    });
    setTargetFieldsCache(nextCache);
    setFileErrors((prev) => [...prev, ...batch.errors]);

    const newItems: QueuedExcelItem[] = [];
    for (const analysis of batch.analyses) {
      for (const sheet of analysis.sheets) {
        const best = sheet.bestMatch;
        const defaultTargetKey =
          autoRoute && best && best.scorePct > 0
            ? best.targetKey
            : selectedTarget?.importMode !== 'cement-excel-bundle'
            ? selectedTarget.key
            : routableCatalog[0]?.key || '';

        const matchedProfile = best?.matchedProfileId
          ? profiles.find((p) => p.id === best.matchedProfileId)
          : undefined;

        const rules = buildInitialMappingRules(
          sheet.headers,
          nextCache[defaultTargetKey] || [],
          matchedProfile
        );

        queueCounterRef.current += 1;
        newItems.push({
          id: `q_${queueCounterRef.current}_${analysis.fileName}_${sheet.sheetName}`,
          fileName: analysis.fileName,
          fileSizeBytes: analysis.fileSizeBytes,
          sheet,
          included: Boolean(best && best.scorePct >= 30) || files.length === 1,
          targetKey: defaultTargetKey,
          rules,
          profileId: matchedProfile?.id || '',
          profileName: matchedProfile?.name || '',
          mergeStrategy: 'merge',
        });
      }
    }

    if (newItems.length > 0) {
      setStaged(null);
      setUploadedExcelFiles((prev) => [...prev, ...files]);
      setQueueItems((prev) => [...prev, ...newItems]);
      setActiveQueueId((prev) => prev || newItems[0].id);
      if (autoRoute && newItems[0].targetKey) {
        onSelectTargetKey(newItems[0].targetKey);
      }
    } else if (batch.errors.length > 0) {
      setParseError('هیچ شیت معتبری از فایل‌های انتخاب‌شده استخراج نشد. جزئیات خطا در کادر زیر آمده است.');
    }
    setParseProgressText('');
  };

  const processLegacyBundleExcel = async (file: File) => {
    setParseError(null);
    setIsParsing(true);
    try {
      const bundleTarget = catalog.find((c) => c.key === 'cement-excel-bundle');
      if (!bundleTarget) return;
      const parsed = await parseUploadedHubFile(
        file,
        bundleTarget,
        useManualExcelPeriod ? excelYear : undefined,
        useManualExcelPeriod ? excelMonth : undefined
      );
      if (!parsed.ok) {
        setParseError(parsed.error);
        return;
      }
      setQueueItems([]);
      setActiveQueueId('');
      onSelectTargetKey(bundleTarget.key);
      setStaged({
        fileName: file.name,
        fileSizeBytes: file.size,
        source: 'excel',
        payload: parsed.payload,
        autoDetectedKey: bundleTarget.key,
      });
    } finally {
      setIsParsing(false);
    }
  };

  const processFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return;
    setParseError(null);
    setProfileFeedback(null);
    setIsParsing(true);

    try {
      const excelFiles = fileList.filter((f) => {
        const lower = f.name.toLowerCase();
        return lower.endsWith('.xlsx') || lower.endsWith('.xls');
      });
      const jsonFiles = fileList.filter((f) => f.name.toLowerCase().endsWith('.json'));
      const unsupported = fileList.filter((f) => {
        const lower = f.name.toLowerCase();
        return !lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.json');
      });

      if (unsupported.length > 0) {
        setFileErrors((prev) => [
          ...prev,
          ...unsupported.map((f) => ({
            fileName: f.name,
            error: 'فرمت فایل پشتیبانی نمی‌شود (فقط .xlsx، .xls و .json مجاز است).',
          })),
        ]);
      }

      if (excelFiles.length > 0) {
        await appendExcelFilesToQueue(excelFiles);
        return;
      }

      if (jsonFiles.length > 0) {
        const file = jsonFiles[0];
        setQueueItems([]);
        setUploadedExcelFiles([]);
        setActiveQueueId('');
        const parsed = await parseUploadedHubFile(file, selectedTarget);
        if (!parsed.ok) {
          setParseError(parsed.error);
          return;
        }
        const detectedKey = autoDetectTargetKey(catalog, file.name, parsed.payload);
        if (autoRoute && detectedKey) {
          onSelectTargetKey(detectedKey);
        }
        setStaged({
          fileName: file.name,
          fileSizeBytes: file.size,
          source: parsed.source,
          payload: parsed.payload,
          autoDetectedKey: detectedKey,
        });
      }
    } finally {
      setIsParsing(false);
      setParseProgressText('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) void processFiles(files);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    if (files.length > 0) void processFiles(files);
  };

  const handleRemoveQueueItem = (itemId: string) => {
    setQueueItems((prev) => {
      const next = prev.filter((item) => item.id !== itemId);
      if (activeQueueId === itemId) {
        setActiveQueueId(next[0]?.id || '');
      }
      return next;
    });
  };

  // تغییر دستی مقصد یک ردیف صف و بازسازی هوشمند نگاشت ستون‌ها
  const handleQueueTargetChange = async (itemId: string, newTargetKey: string) => {
    const item = queueItems.find((q) => q.id === itemId);
    if (!item) return;
    const fields = await ensureTargetFields(newTargetKey);
    const matchingProfiles = savedProfiles.filter((p) => p.targetKey === newTargetKey);
    const matchedProfile = matchingProfiles[0] || null;
    const rules = buildInitialMappingRules(item.sheet.headers, fields, matchedProfile);

    setQueueItems((prev) =>
      prev.map((q) =>
        q.id === itemId
          ? {
              ...q,
              targetKey: newTargetKey,
              rules,
              profileId: matchedProfile?.id || '',
              profileName: matchedProfile?.name || '',
            }
          : q
      )
    );
  };

  const handleApplySavedProfile = (itemId: string, profileId: string) => {
    const item = queueItems.find((q) => q.id === itemId);
    if (!item) return;

    if (!profileId) {
      setQueueItems((prev) =>
        prev.map((q) => (q.id === itemId ? { ...q, profileId: '', profileName: '' } : q))
      );
      return;
    }

    const prof = savedProfiles.find((p) => p.id === profileId);
    if (!prof) return;
    const fields = targetFieldsCache[prof.targetKey] || [];
    const rules = buildInitialMappingRules(item.sheet.headers, fields, prof);

    setQueueItems((prev) =>
      prev.map((q) =>
        q.id === itemId
          ? {
              ...q,
              targetKey: prof.targetKey,
              rules,
              profileId: prof.id,
              profileName: prof.name,
            }
          : q
      )
    );
    setProfileFeedback({
      type: 'success',
      text: `پروفایل نگاشت «${prof.name}» روی شیت «${item.sheet.sheetName}» اعمال شد.`,
    });
  };

  const handleSaveCurrentProfile = () => {
    setProfileFeedback(null);
    if (isReadOnly) {
      setProfileFeedback({ type: 'error', text: readOnlyReason });
      return;
    }
    const curr = queueItems.find((q) => q.id === activeQueueId);
    if (!curr) return;
    const target = catalog.find((c) => c.key === curr.targetKey);
    if (!target) return;
    const nameToSave =
      curr.profileName.trim() || `${target.label} - ${curr.sheet.sheetName}`;

    const res = saveMappingProfile({
      id: curr.profileId || undefined,
      name: nameToSave,
      targetKey: target.key,
      targetLabel: target.label,
      sheetNamePattern: curr.sheet.sheetName,
      sourceFileNamePattern: curr.fileName.replace(/\.(xlsx|xls)$/i, '').trim(),
      rules: curr.rules,
    });
    if (!res.result.ok) {
      setProfileFeedback({
        type: 'error',
        text: res.result.error || 'خطا در ذخیره پروفایل نگاشت.',
      });
      return;
    }
    const { profiles } = listMappingProfiles();
    setSavedProfiles(profiles);
    setQueueItems((prev) =>
      prev.map((q) =>
        q.id === curr.id
          ? {
              ...q,
              profileId: res.profile?.id || '',
              profileName: res.profile?.name || nameToSave,
            }
          : q
      )
    );
    setProfileFeedback({
      type: 'success',
      text: `پروفایل تشخیص و نگاشت «${nameToSave}» در حافظه محلی ذخیره شد.`,
    });
  };

  const handleDeleteCurrentProfile = () => {
    setProfileFeedback(null);
    if (isReadOnly) return;
    const curr = queueItems.find((q) => q.id === activeQueueId);
    if (!curr?.profileId) return;
    const res = deleteMappingProfile(curr.profileId);
    if (!res.ok) {
      setProfileFeedback({ type: 'error', text: res.error || 'خطا در حذف پروفایل.' });
      return;
    }
    const { profiles } = listMappingProfiles();
    setSavedProfiles(profiles);
    setQueueItems((prev) =>
      prev.map((q) => (q.id === curr.id ? { ...q, profileId: '', profileName: '' } : q))
    );
    setProfileFeedback({ type: 'success', text: 'پروفایل نگاشت حذف شد.' });
  };

  const updateRule = (itemId: string, ruleIndex: number, patch: Partial<ColumnMappingRule>) => {
    setQueueItems((prev) =>
      prev.map((q) => {
        if (q.id !== itemId) return q;
        return {
          ...q,
          rules: q.rules.map((r, i) => (i === ruleIndex ? { ...r, ...patch } : r)),
        };
      })
    );
  };

  // اعتبارسنجی زنده تمام آیتم‌های صف دسته‌ای
  const queuePreviews = useMemo(() => {
    const map: Record<
      string,
      {
        target?: DataHubTargetDescriptor;
        bucket: SimpleDataBucket;
        confidencePct: number;
        mappedRows: Record<string, unknown>[];
        mappingErrors: string[];
        mappingWarnings: string[];
        transformedCellsCount: number;
        validation: ValidationResult | null;
        isValid: boolean;
      }
    > = {};

    for (const item of queueItems) {
      const target = catalog.find((c) => c.key === item.targetKey);
      const selectedCand = item.sheet.candidates.find((c) => c.targetKey === item.targetKey);
      const applied = applyMappingToSheetRows(item.sheet.rawRows, item.rules);
      const validation = target
        ? validatePayloadForTarget(target, applied.mappedRows, schemaRegistry)
        : null;
      const isValid =
        Boolean(target) &&
        applied.errors.length === 0 &&
        Boolean(validation?.valid);

      map[item.id] = {
        target,
        bucket: getSimpleDataBucket(target),
        confidencePct: selectedCand?.scorePct ?? 0,
        mappedRows: applied.mappedRows,
        mappingErrors: applied.errors,
        mappingWarnings: applied.warnings,
        transformedCellsCount: applied.transformedCellsCount,
        validation,
        isValid,
      };
    }
    return map;
  }, [queueItems, catalog, schemaRegistry]);

  const filteredQueueItems = useMemo(() => {
    if (bucketFilter === 'all') return queueItems;
    return queueItems.filter((item) => queuePreviews[item.id]?.bucket === bucketFilter);
  }, [queueItems, bucketFilter, queuePreviews]);

  const queueStats = useMemo(() => {
    const monthlyCount = queueItems.filter(
      (q) => queuePreviews[q.id]?.bucket === 'monthly-reports'
    ).length;
    const govCount = queueItems.filter(
      (q) => queuePreviews[q.id]?.bucket === 'governance-config'
    ).length;
    const includedValid = queueItems.filter(
      (q) => q.included && queuePreviews[q.id]?.isValid
    );
    const totalIncluded = queueItems.filter((q) => q.included).length;
    const invalidCount = queueItems.filter((q) => !queuePreviews[q.id]?.isValid).length;
    const totalRecords = includedValid.reduce(
      (acc, q) => acc + (queuePreviews[q.id]?.mappedRows.length || 0),
      0
    );
    return {
      total: queueItems.length,
      monthlyCount,
      govCount,
      includedValid,
      totalIncluded,
      invalidCount,
      totalRecords,
    };
  }, [queueItems, queuePreviews]);

  const handleSelectHighConfidence = () => {
    setQueueItems((prev) =>
      prev.map((item) => {
        const pv = queuePreviews[item.id];
        return { ...item, included: Boolean(pv && pv.confidencePct >= 50 && pv.isValid) };
      })
    );
  };

  const handleSelectAllValid = () => {
    setQueueItems((prev) =>
      prev.map((item) => ({ ...item, included: Boolean(queuePreviews[item.id]?.isValid) }))
    );
  };

  const handleDropInvalidItems = () => {
    setQueueItems((prev) => {
      const next = prev.filter((item) => queuePreviews[item.id]?.isValid);
      if (!next.some((q) => q.id === activeQueueId)) {
        setActiveQueueId(next[0]?.id || '');
      }
      return next;
    });
  };

  const handleConfirmBatchApply = async () => {
    if (isReadOnly || queueStats.includedValid.length === 0) return;
    setIsApplying(true);
    setProfileFeedback(null);
    try {
      const batch: ApplyItemPayload[] = [];
      for (const item of queueStats.includedValid) {
        const pv = queuePreviews[item.id];
        if (!pv?.target) continue;
        const payloadToSave =
          pv.target.importMode === 'json-object' && pv.mappedRows.length === 1
            ? pv.mappedRows[0]
            : pv.mappedRows;
        batch.push({
          target: pv.target,
          payload: payloadToSave,
          source: 'excel',
          mergeStrategy: item.mergeStrategy,
          notes:
            notes.trim() ||
            `ورود دسته‌ای از فایل «${item.fileName}» / شیت «${item.sheet.sheetName}»`,
          mappingProfileName:
            item.profileName.trim() ||
            (item.profileId
              ? savedProfiles.find((p) => p.id === item.profileId)?.name
              : 'تشخیص خودکار دسته‌ای'),
          sourceSheetName: `${item.fileName} :: ${item.sheet.sheetName}`,
        });
      }

      let ok = false;
      if (onApplyBatch) {
        ok = await onApplyBatch(batch);
      } else {
        ok = true;
        for (const payload of batch) {
          const res = await onApply(payload);
          if (!res) ok = false;
        }
      }

      if (ok) {
        let savedProfilesCount = 0;
        if (autoSaveProfiles) {
          for (const item of queueStats.includedValid) {
            const pv = queuePreviews[item.id];
            if (!pv?.target) continue;
            const res = upsertAutoDetectionProfile({
              fileName: item.fileName,
              sheetName: item.sheet.sheetName,
              target: pv.target,
              rules: item.rules,
              preferredProfileId: item.profileId || undefined,
              preferredProfileName: item.profileName || undefined,
            });
            if (res.result.ok) savedProfilesCount++;
          }
          const { profiles } = listMappingProfiles();
          setSavedProfiles(profiles);
        }

        // پاکسازی فقط آیتم‌های اعمال‌شده از صف (آیتم‌های انتخاب‌نشده حفظ می‌شوند)
        const appliedIds = new Set(queueStats.includedValid.map((x) => x.id));
        const remaining = queueItems.filter((q) => !appliedIds.has(q.id));
        setQueueItems(remaining);
        setActiveQueueId(remaining[0]?.id || '');
        if (remaining.length === 0) {
          setUploadedExcelFiles([]);
          setFileErrors([]);
        }
        setNotes('');
        if (savedProfilesCount > 0) {
          setProfileFeedback({
            type: 'success',
            text: `${toPersianDigits(savedProfilesCount)} پروفایل تشخیص خودکار برای ورودهای آینده ذخیره/به‌روزرسانی شد.`,
          });
        }
      }
    } finally {
      setIsApplying(false);
    }
  };

  // اعتبارسنجی JSON / بسته کلاسیک اکسل
  const validation: ValidationResult | null = useMemo(() => {
    if (!staged || !selectedTarget) return null;
    return validatePayloadForTarget(selectedTarget, staged.payload, schemaRegistry);
  }, [staged, selectedTarget, schemaRegistry]);

  const handleConfirmLegacyApply = async () => {
    if (isReadOnly || !staged || !selectedTarget || !validation?.valid) return;
    setIsApplying(true);
    try {
      const ok = await onApply({
        target: selectedTarget,
        payload: staged.payload,
        source: staged.source,
        mergeStrategy,
        notes,
        mappingProfileName:
          staged.source === 'excel' ? 'پارسر جامع ۴گانه کارخانه' : undefined,
      });
      if (ok) {
        resetAllStaged();
        setNotes('');
      }
    } finally {
      setIsApplying(false);
    }
  };

  const activeQueueItem = queueItems.find((q) => q.id === activeQueueId);
  const activePreview = activeQueueItem ? queuePreviews[activeQueueItem.id] : undefined;
  const activeTargetFields = activeQueueItem
    ? targetFieldsCache[activeQueueItem.targetKey] || []
    : [];

  const activeMappedColumns = useMemo(() => {
    const rows = activePreview?.mappedRows || [];
    if (rows.length === 0) return [];
    const cols = new Set<string>();
    rows.slice(0, 6).forEach((r) => Object.keys(r).forEach((k) => cols.add(k)));
    return Array.from(cols).slice(0, 7);
  }, [activePreview]);

  const jsonPreviewColumns = useMemo(() => {
    if (!validation || validation.sampleRows.length === 0) return [];
    const colSet = new Set<string>();
    validation.sampleRows.forEach((row) => Object.keys(row).forEach((k) => colSet.add(k)));
    return Array.from(colSet).slice(0, 7);
  }, [validation]);

  return (
    <div className="space-y-4">
      {/* خلاصه ساده ۲گروهی و وضعیت تکمیل ماه فعال */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
                <CalendarCheck2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-black text-[var(--color-text-primary)]">
                  {SIMPLE_BUCKET_LABELS_FA['monthly-reports']}
                </h3>
                <p className="text-[10px] text-[var(--color-text-muted)]">
                  {activeMonthLabel
                    ? `ماه فعال: ${activeMonthLabel}`
                    : activeMonthKey
                    ? `ماه فعال: ${toPersianDigits(activeMonthKey)}`
                    : 'داده ماهانه فعال در سیستم'}
                </p>
              </div>
            </div>
            <span className="text-xs font-black font-mono text-cyan-600 dark:text-cyan-400">
              {toPersianDigits(twoBucketSummary.monthlyPct)}٪ تکمیل
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--color-border)] overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                twoBucketSummary.monthlyPct >= 80
                  ? 'bg-emerald-500'
                  : twoBucketSummary.monthlyPct >= 40
                  ? 'bg-amber-500'
                  : 'bg-cyan-500'
              }`}
              style={{ width: `${Math.max(twoBucketSummary.monthlyPct, 2)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-text-secondary)]">
            <span>
              تکمیل‌شده برای ماه فعال:{' '}
              <strong className="font-mono text-[var(--color-text-primary)]">
                {formatPersianNumber(twoBucketSummary.monthlyCompleted)} از{' '}
                {formatPersianNumber(twoBucketSummary.monthlyTotal)}
              </strong>{' '}
              مسیر
            </span>
            <span className="text-[10px] text-[var(--color-text-muted)]">
              دارای داده کلی: {toPersianDigits(twoBucketSummary.monthlyWithData)}
              {twoBucketSummary.monthlyErrors > 0 && (
                <span className="text-rose-500 mr-1.5">
                  • {toPersianDigits(twoBucketSummary.monthlyErrors)} خطا
                </span>
              )}
            </span>
          </div>
        </div>

        <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <FileStack className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-black text-[var(--color-text-primary)]">
                  {SIMPLE_BUCKET_LABELS_FA['governance-config']}
                </h3>
                <p className="text-[10px] text-[var(--color-text-muted)]">
                  بافت سازمان، الزامات قانونی، SEU، کمیته انرژی، پروژه‌ها و خطوط مبنا
                </p>
              </div>
            </div>
            <span className="text-xs font-black font-mono text-emerald-600 dark:text-emerald-400">
              {toPersianDigits(twoBucketSummary.govHealthy)}/{toPersianDigits(twoBucketSummary.govTotal)}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--color-border)] overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{
                width: `${
                  twoBucketSummary.govTotal > 0
                    ? Math.max(2, Math.round((twoBucketSummary.govHealthy / twoBucketSummary.govTotal) * 100))
                    : 2
                }%`,
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-text-secondary)]">
            <span>
              پروفایل‌های تشخیص ذخیره‌شده:{' '}
              <strong className="font-mono text-[var(--color-text-primary)]">
                {formatPersianNumber(savedProfiles.length)}
              </strong>
            </span>
            <span className="text-[10px] text-[var(--color-text-muted)]">
              به‌روزرسانی محلی: {toPersianDigits(twoBucketSummary.govOverrides)}
              {twoBucketSummary.govErrors > 0 && (
                <span className="text-rose-500 mr-1.5">
                  • {toPersianDigits(twoBucketSummary.govErrors)} خطا
                </span>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* ردیف تنظیم مسیر هدف پیش‌فرض و مسیریابی خودکار */}
      <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label className="block text-[11px] font-bold text-[var(--color-text-secondary)] mb-1.5">
              مسیر مقصد پیش‌فرض (برای فایل‌های JSON یا زمانی که تشخیص خودکار خاموش است)
            </label>
            <select
              value={selectedTargetKey}
              onChange={(e) => onSelectTargetKey(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
            >
              {(Object.keys(groupedCatalog) as DataHubGroup[]).map((groupKey) =>
                groupedCatalog[groupKey].length > 0 ? (
                  <optgroup key={groupKey} label={GROUP_LABELS_FA[groupKey]}>
                    {groupedCatalog[groupKey].map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label} — ({item.filePath})
                      </option>
                    ))}
                  </optgroup>
                ) : null
              )}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0 pt-2 md:pt-5">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--color-text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoRoute}
                onChange={(e) => setAutoRoute(e.target.checked)}
                className="rounded border-[var(--color-border)] accent-[var(--color-primary)]"
              />
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>تشخیص خودکار مقصد برای تمام فایل‌ها و شیت‌ها</span>
            </label>
          </div>
        </div>

        {selectedTarget && (
          <div className="space-y-2.5 pt-2.5 border-t border-[var(--color-border)]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-text-muted)]">
                <span className="font-mono bg-[var(--color-bg-surface)] border border-[var(--color-border)] px-2 py-0.5 rounded" dir="ltr">
                  {selectedTarget.filePath}
                </span>
                <span className="px-2 py-0.5 rounded bg-[var(--color-bg-surface)] border border-[var(--color-border)]">
                  {SIMPLE_BUCKET_LABELS_FA[getSimpleDataBucket(selectedTarget)]}
                </span>
                {activeSchema?.primaryKey && (
                  <span className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 font-mono">
                    PK: {activeSchema.primaryKey}
                  </span>
                )}
              </div>

              {/* دکمه دانلود قالب نمونه محلی */}
              <div className="relative shrink-0" ref={templateMenuRef}>
                <button
                  type="button"
                  disabled={isDownloadingTemplate}
                  onClick={() => setTemplateMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-xs font-bold text-cyan-700 dark:text-cyan-300 transition disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {isDownloadingTemplate
                      ? 'در حال تولید قالب...'
                      : selectedTarget.importMode === 'cement-excel-bundle'
                      ? 'دانلود قالب نمونه (بسته جامع)'
                      : 'دانلود قالب نمونه'}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      templateMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {templateMenuOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 mt-1.5 w-60 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] shadow-xl z-30 p-1.5 space-y-1 text-xs"
                  >
                    <div className="px-2.5 py-1 text-[10px] font-bold text-[var(--color-text-muted)] border-b border-[var(--color-border)]">
                      تولید محلی (آفلاین) همراه با ردیف مثال و راهنما
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleDownloadTemplate('xlsx')}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-[var(--color-bg-hover)] text-right text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div>
                        <div className="font-bold">فایل اکسل (.xlsx)</div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          همراه شیت راهنمای ستون‌ها و واحدها
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleDownloadTemplate('csv')}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-[var(--color-bg-hover)] text-right text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-sky-500 shrink-0" />
                      <div>
                        <div className="font-bold">فایل CSV (UTF-8)</div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          ردیف مثال + ردیف راهنمای نوع و واحد
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleDownloadTemplate('json')}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-[var(--color-bg-hover)] text-right text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <FileJson className="w-4 h-4 text-cyan-500 shrink-0" />
                      <div>
                        <div className="font-bold">فایل JSON (.json)</div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          ساختار استاندارد مطابق اسکیمای مقصد
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 px-3 py-2 flex items-start gap-2 text-[11px] text-[var(--color-text-secondary)]">
              <Info className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
              <span>
                قالب نمونه برای <strong>موارد جدید یا عیب‌یابی</strong> ارائه شده است؛ فایل‌های ثابت و جاری شرکت همچنان{' '}
                <strong>بدون نیاز به تغییر فرمت</strong> از طریق <strong>پروفایل نگاشت</strong> و تشخیص خودکار پذیرفته می‌شوند.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ناحیه بارگذاری چندفایلی دسته‌ای */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed p-7 text-center transition-colors ${
          isDragging
            ? 'border-[var(--color-primary)] bg-[var(--color-primary-bg)]'
            : 'border-[var(--color-border-strong)] bg-[var(--color-bg-card)] hover:border-[var(--color-primary)]/60'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.json"
          onChange={handleFileChange}
          className="hidden"
          id="data-hub-file-input"
        />

        <div className="flex justify-center items-center gap-3 mb-2.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
          </div>
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
            <FileJson className="w-5 h-5 text-cyan-500" />
          </div>
        </div>

        <h3 className="text-sm font-bold text-[var(--color-text-primary)] mb-1">
          {isParsing
            ? parseProgressText || 'در حال تحلیل فایل‌ها، شیت‌ها و امتیازدهی تطابق اسکیما...'
            : 'یک یا چند فایل اکسل (یا JSON) را هم‌زمان اینجا رها کنید'}
        </h3>
        <p className="text-xs text-[var(--color-text-muted)] mb-4">
          سیستم تمام فایل‌ها و شیت‌های داخل آن‌ها را به‌صورت دسته‌ای اسکن کرده، امتیاز تطابق با مسیرهای /config و /data را محاسبه و در صف ورود قرار می‌دهد.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={isParsing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>انتخاب چند فایل اکسل / JSON</span>
          </button>

          {uploadedExcelFiles.length === 1 && queueItems.length > 0 && (
            <button
              type="button"
              disabled={isParsing}
              onClick={() => void processLegacyBundleExcel(uploadedExcelFiles[0])}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-xs font-semibold text-cyan-700 dark:text-cyan-300 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>تجزیه با پارسر جامع ۴گانه کارخانه</span>
            </button>
          )}

          {(staged || queueItems.length > 0 || fileErrors.length > 0) && (
            <button
              type="button"
              onClick={resetAllStaged}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] hover:bg-[var(--color-bg-hover)] text-xs text-[var(--color-text-secondary)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>پاکسازی کامل صف</span>
            </button>
          )}
        </div>

        {uploadedExcelFiles.length === 1 && (
          <div className="flex flex-wrap items-center justify-center gap-2 mt-3 pt-3 border-t border-[var(--color-border)] text-[11px]">
            <label className="inline-flex items-center gap-1.5 text-[var(--color-text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={useManualExcelPeriod}
                onChange={(e) => setUseManualExcelPeriod(e.target.checked)}
                className="accent-[var(--color-primary)]"
              />
              <span>دوره دستی برای پارسر ۴گانه:</span>
            </label>
            {useManualExcelPeriod && (
              <>
                <input
                  type="number"
                  value={excelYear}
                  onChange={(e) => setExcelYear(parseInt(e.target.value, 10) || today.year)}
                  className="w-20 rounded border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs font-mono"
                />
                <select
                  value={excelMonth}
                  onChange={(e) => setExcelMonth(parseInt(e.target.value, 10) || 1)}
                  className="rounded border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs"
                >
                  {JALALI_MONTHS.map((m) => (
                    <option key={m.month} value={m.month}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}
      </div>

      {/* خطای کلی خواندن فایل */}
      {parseError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-200"
        >
          <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold mb-0.5">خطا در خواندن فایل ورودی</div>
            <div>{parseError}</div>
          </div>
        </div>
      )}

      {/* خطای فایل‌های ناموفق در بارگذاری دسته‌ای */}
      {fileErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-1.5 text-xs text-amber-800 dark:text-amber-200"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span>{toPersianDigits(fileErrors.length)} فایل قابل تحلیل نبود (بقیه فایل‌ها در صف فعال هستند)</span>
            </div>
            <button
              type="button"
              onClick={() => setFileErrors([])}
              className="p-0.5 rounded hover:bg-amber-500/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="list-disc pr-5 space-y-0.5 max-h-24 overflow-y-auto text-[11px]">
            {fileErrors.map((fe, idx) => (
              <li key={idx}>
                <strong dir="ltr">{fe.fileName}</strong>: {fe.error}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* بازخورد ذخیره پروفایل */}
      {profileFeedback && queueItems.length === 0 && (
        <div
          className={`rounded-xl border p-3 text-xs flex items-center gap-2 ${
            profileFeedback.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
          }`}
        >
          {profileFeedback.type === 'error' ? (
            <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          )}
          <span>{profileFeedback.text}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* جدول «صف ورود دسته‌ای» چندفایلی و چندشیتی */}
      {/* ================================================================= */}
      {queueItems.length > 0 && (
        <div className="space-y-4">
          <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] overflow-hidden">
            {/* هدر صف و فیلتر دوگروهی */}
            <div className="px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-bg-surface)] space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--color-text-primary)]">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>
                    صف ورود دسته‌ای ({toPersianDigits(queueStats.total)} آیتم •{' '}
                    {formatPersianNumber(queueStats.totalRecords)} رکورد آماده اعمال)
                  </span>
                </div>

                {/* دکمه‌های انتخاب سریع */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={handleSelectHighConfidence}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer hover:bg-emerald-500/20"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>اطمینان ≥ ۵۰٪</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectAllValid}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] font-semibold cursor-pointer hover:bg-[var(--color-bg-hover)]"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>همه معتبرها</span>
                  </button>
                  {queueStats.invalidCount > 0 && (
                    <button
                      type="button"
                      onClick={handleDropInvalidItems}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300 font-semibold cursor-pointer hover:bg-rose-500/20"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف خطادارها ({toPersianDigits(queueStats.invalidCount)})</span>
                    </button>
                  )}
                </div>
              </div>

              {/* فیلتر ساده ۲گروهی */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBucketFilter('all')}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    bucketFilter === 'all'
                      ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary-border)]'
                      : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
                  }`}
                >
                  همه موارد ({toPersianDigits(queueStats.total)})
                </button>
                <button
                  type="button"
                  onClick={() => setBucketFilter('monthly-reports')}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    bucketFilter === 'monthly-reports'
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/40'
                      : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
                  }`}
                >
                  {SIMPLE_BUCKET_LABELS_FA['monthly-reports']} ({toPersianDigits(queueStats.monthlyCount)})
                </button>
                <button
                  type="button"
                  onClick={() => setBucketFilter('governance-config')}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    bucketFilter === 'governance-config'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                      : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
                  }`}
                >
                  {SIMPLE_BUCKET_LABELS_FA['governance-config']} ({toPersianDigits(queueStats.govCount)})
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-[var(--color-bg-surface)] border-b border-[var(--color-border)] text-[var(--color-text-secondary)] sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2 font-bold w-10 text-center">اعمال</th>
                    <th className="px-3 py-2 font-bold whitespace-nowrap">فایل و شیت</th>
                    <th className="px-3 py-2 font-bold min-w-[230px]">مقصد پیشنهادی (قابل تغییر)</th>
                    <th className="px-3 py-2 font-bold whitespace-nowrap">درصد اطمینان</th>
                    <th className="px-3 py-2 font-bold whitespace-nowrap">تعداد رکورد</th>
                    <th className="px-3 py-2 font-bold whitespace-nowrap">هشدار اسکیما</th>
                    <th className="px-3 py-2 font-bold whitespace-nowrap text-center">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {filteredQueueItems.map((item) => {
                    const pv = queuePreviews[item.id];
                    const score = pv?.confidencePct ?? 0;
                    const barColor =
                      score >= 70 ? 'bg-emerald-500' : score >= 40 ? 'bg-amber-500' : 'bg-rose-500';
                    const isActive = activeQueueId === item.id;
                    const selectedMatch = item.sheet.candidates.find(
                      (c) => c.targetKey === item.targetKey
                    );
                    const warningTotal =
                      (pv?.mappingWarnings.length || 0) + (pv?.validation?.warnings.length || 0);
                    const errorTotal =
                      (pv?.mappingErrors.length || 0) + (pv?.validation?.errors.length || 0);

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isActive
                            ? 'bg-[var(--color-primary-bg)]/40'
                            : 'hover:bg-[var(--color-bg-hover)]'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={item.included}
                            onChange={(e) =>
                              setQueueItems((prev) =>
                                prev.map((q) =>
                                  q.id === item.id ? { ...q, included: e.target.checked } : q
                                )
                              )
                            }
                            className="accent-[var(--color-primary)] cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2.5 min-w-[180px]">
                          <button
                            type="button"
                            onClick={() => setActiveQueueId(item.id)}
                            className="text-right cursor-pointer group"
                          >
                            <div className="font-bold text-[var(--color-text-primary)] group-hover:text-[var(--color-primary)] truncate max-w-[220px]" title={item.fileName}>
                              {item.fileName}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--color-text-muted)] mt-0.5">
                              <span>شیت: {item.sheet.sheetName}</span>
                              <span
                                className={`px-1.5 py-0.2 rounded font-semibold ${
                                  pv?.bucket === 'monthly-reports'
                                    ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400'
                                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {pv?.bucket === 'monthly-reports' ? 'ماهانه' : 'اسناد/ممیزی'}
                              </span>
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <select
                            value={item.targetKey}
                            onChange={(e) => void handleQueueTargetChange(item.id, e.target.value)}
                            className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--color-text-primary)]"
                          >
                            {item.sheet.candidates.map((cand) => (
                              <option key={cand.targetKey} value={cand.targetKey}>
                                {cand.targetLabel} ({toPersianDigits(cand.scorePct)}٪)
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2.5 min-w-[140px]">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-2 rounded-full bg-[var(--color-border)] overflow-hidden shrink-0">
                              <div
                                className={`h-full ${barColor}`}
                                style={{ width: `${Math.max(4, score)}%` }}
                              />
                            </div>
                            <span className="font-mono font-bold text-[11px]">
                              {toPersianDigits(score)}٪
                            </span>
                          </div>
                          {item.profileName ? (
                            <div className="text-[10px] text-cyan-600 dark:text-cyan-400 truncate max-w-[160px]" title={item.profileName}>
                              پروفایل: {item.profileName}
                            </div>
                          ) : selectedMatch?.reasons?.[0] ? (
                            <div
                              className="text-[10px] text-[var(--color-text-muted)] truncate max-w-[160px]"
                              title={selectedMatch.reasons.join(' • ')}
                            >
                              {selectedMatch.reasons[0]}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="font-mono font-bold text-[var(--color-text-primary)]">
                            {formatPersianNumber(pv?.mappedRows.length ?? item.sheet.rowCount)}
                          </div>
                          <div className="text-[10px] text-[var(--color-text-muted)] truncate max-w-[120px]">
                            {pv?.validation?.detectedPeriodLabel || '—'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {pv?.isValid ? (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                warningTotal > 0
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                              title={[
                                ...(pv?.mappingWarnings || []),
                                ...(pv?.validation?.warnings || []),
                              ].join('\n')}
                            >
                              {warningTotal > 0 ? (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {warningTotal > 0
                                  ? `معتبر (${toPersianDigits(warningTotal)} هشدار)`
                                  : 'معتبر'}
                              </span>
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-500"
                              title={[
                                ...(pv?.mappingErrors || []),
                                ...(pv?.validation?.errors || []),
                              ].join('\n')}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{toPersianDigits(Math.max(1, errorTotal))} خطای اسکیما</span>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => setActiveQueueId(item.id)}
                              className={`px-2 py-1 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                                isActive
                                  ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)]'
                                  : 'bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:bg-[var(--color-bg-hover)]'
                              }`}
                            >
                              ستون‌ها
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveQueueItem(item.id)}
                              title="حذف از صف"
                              className="p-1 rounded-md border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* نوار تأیید نهایی صف ورود دسته‌ای */}
            <div className="px-4 py-3.5 border-t border-[var(--color-border)] bg-[var(--color-bg-surface)] space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-end">
                <div className="space-y-2">
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    disabled={isReadOnly}
                    placeholder="یادداشت ثبت در آرشیو نسخه‌دار برای این دسته (اختیاری)..."
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-3 py-2 text-xs text-[var(--color-text-primary)] disabled:opacity-50"
                  />
                  <label className="inline-flex items-center gap-2 text-[11px] text-[var(--color-text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoSaveProfiles}
                      disabled={isReadOnly}
                      onChange={(e) => setAutoSaveProfiles(e.target.checked)}
                      className="accent-[var(--color-primary)]"
                    />
                    <span>
                      ذخیره خودکار پروفایل تشخیص برای استفاده‌های بعدی (تشخیص سریع‌تر همین فایل‌ها در ماه‌های آینده)
                    </span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {isReadOnly && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                      <Lock className="w-3.5 h-3.5" />
                      <span>{readOnlyReason}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={isReadOnly || isApplying || queueStats.includedValid.length === 0}
                    onClick={() => void handleConfirmBatchApply()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isApplying
                        ? 'در حال اعمال صف دسته‌ای و ثبت اسنپ‌شات...'
                        : `تأیید و اعمال ${toPersianDigits(
                            queueStats.includedValid.length
                          )} از ${toPersianDigits(queueStats.totalIncluded)} مورد انتخاب‌شده`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* جزئیات نگاشت ستون‌ها و تبدیل واحد برای آیتم فعال صف */}
          {activeQueueItem && activePreview && (
            <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-bg-surface)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[var(--color-primary)]" />
                  <span className="text-xs font-bold text-[var(--color-text-primary)]">
                    نگاشت ستون‌ها: {activeQueueItem.fileName} / {activeQueueItem.sheet.sheetName}
                  </span>
                  <span className="text-[11px] text-[var(--color-text-muted)]">
                    ← {activePreview.target?.label}
                  </span>
                </div>

                {/* کنترل‌های پروفایل نگاشت */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeQueueItem.profileId}
                    onChange={(e) => handleApplySavedProfile(activeQueueItem.id, e.target.value)}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-1.5 text-[11px] text-[var(--color-text-primary)]"
                  >
                    <option value="">بارگذاری پروفایل ذخیره‌شده...</option>
                    {savedProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.targetLabel})
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={activeQueueItem.profileName}
                    onChange={(e) =>
                      setQueueItems((prev) =>
                        prev.map((q) =>
                          q.id === activeQueueItem.id
                            ? { ...q, profileName: e.target.value }
                            : q
                        )
                      )
                    }
                    disabled={isReadOnly}
                    placeholder="نام پروفایل برای ذخیره..."
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2.5 py-1.5 text-[11px] text-[var(--color-text-primary)] w-44 disabled:opacity-50"
                  />

                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={handleSaveCurrentProfile}
                    title={isReadOnly ? readOnlyReason : 'ذخیره پروفایل تشخیص در مرورگر'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--color-primary-bg)] border border-[var(--color-primary-border)] text-[var(--color-primary)] text-[11px] font-bold hover:opacity-90 disabled:opacity-40 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>ذخیره پروفایل</span>
                  </button>

                  {activeQueueItem.profileId && (
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={handleDeleteCurrentProfile}
                      title={isReadOnly ? readOnlyReason : 'حذف پروفایل انتخاب‌شده'}
                      className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-500 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 space-y-4">
                {profileFeedback && (
                  <div
                    className={`rounded-lg border p-2.5 text-xs flex items-center gap-2 ${
                      profileFeedback.type === 'error'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                    }`}
                  >
                    {profileFeedback.type === 'error' ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    )}
                    <span>{profileFeedback.text}</span>
                  </div>
                )}

                <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] max-h-[300px] overflow-y-auto">
                  <table className="w-full text-[11px] text-right">
                    <thead className="bg-[var(--color-bg-surface)] border-b border-[var(--color-border)] text-[var(--color-text-secondary)] sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2 font-bold">ستون اکسل شرکت</th>
                        <th className="px-3 py-2 font-bold min-w-[220px]">فیلد استاندارد نرم‌افزار</th>
                        <th className="px-3 py-2 font-bold min-w-[180px]">تبدیل واحد / فرمت</th>
                        <th className="px-3 py-2 font-bold">نمونه خام</th>
                        <th className="px-3 py-2 font-bold">خروجی پس از تبدیل</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {activeQueueItem.rules.map((rule, idx) => {
                        const sampleRaw = activeQueueItem.sheet.rawRows[0]?.[rule.sourceHeader];
                        const sampleConverted = applyColumnTransform(sampleRaw, rule.transform);
                        return (
                          <tr
                            key={`${activeQueueItem.id}-${rule.sourceHeader}-${idx}`}
                            className={rule.targetField ? 'hover:bg-[var(--color-bg-hover)]' : 'opacity-65'}
                          >
                            <td className="px-3 py-2 font-bold text-[var(--color-text-primary)] whitespace-nowrap">
                              {rule.sourceHeader}
                            </td>
                            <td className="px-3 py-1.5">
                              <select
                                value={rule.targetField}
                                onChange={(e) =>
                                  updateRule(activeQueueItem.id, idx, {
                                    targetField: e.target.value,
                                  })
                                }
                                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-2 py-1 text-[11px] text-[var(--color-text-primary)]"
                              >
                                <option value="">— نادیده گرفتن ستون —</option>
                                {activeTargetFields.map((f) => (
                                  <option key={f.key} value={f.key}>
                                    {f.label}
                                    {f.unit ? ` [${f.unit}]` : ''}
                                  </option>
                                ))}
                                {rule.targetField &&
                                  !activeTargetFields.some((f) => f.key === rule.targetField) && (
                                    <option value={rule.targetField}>
                                      {rule.targetField} (سفارشی)
                                    </option>
                                  )}
                              </select>
                            </td>
                            <td className="px-3 py-1.5">
                              <select
                                value={rule.transform}
                                disabled={!rule.targetField}
                                onChange={(e) =>
                                  updateRule(activeQueueItem.id, idx, {
                                    transform: e.target.value as UnitTransformType,
                                  })
                                }
                                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-2 py-1 text-[11px] text-[var(--color-text-primary)] disabled:opacity-45"
                              >
                                {(Object.keys(TRANSFORM_LABELS_FA) as UnitTransformType[]).map(
                                  (tKey) => (
                                    <option key={tKey} value={tKey}>
                                      {TRANSFORM_LABELS_FA[tKey]}
                                    </option>
                                  )
                                )}
                              </select>
                            </td>
                            <td
                              className="px-3 py-2 font-mono text-[var(--color-text-muted)] max-w-[140px] truncate"
                              title={String(sampleRaw ?? '')}
                            >
                              {sampleRaw === undefined || sampleRaw === null || sampleRaw === ''
                                ? '—'
                                : String(sampleRaw)}
                            </td>
                            <td className="px-3 py-2 font-mono max-w-[160px] truncate">
                              {sampleConverted.error ? (
                                <span className="text-rose-500" title={sampleConverted.error}>
                                  {sampleConverted.error}
                                </span>
                              ) : (
                                <span
                                  className={
                                    sampleConverted.changed
                                      ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                                      : 'text-[var(--color-text-primary)]'
                                  }
                                >
                                  {sampleConverted.value === undefined ||
                                  sampleConverted.value === null ||
                                  sampleConverted.value === ''
                                    ? '—'
                                    : String(sampleConverted.value)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* متریک‌ها و نحوه اعمال آیتم فعال */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5">
                    <div className="text-[10px] text-[var(--color-text-muted)]">رکوردهای آماده</div>
                    <div className="text-sm font-black font-mono text-[var(--color-text-primary)]">
                      {formatPersianNumber(activePreview.mappedRows.length)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5">
                    <div className="text-[10px] text-[var(--color-text-muted)]">دوره شمسی تشخیص‌داده‌شده</div>
                    <div className="text-xs font-bold text-[var(--color-text-primary)] truncate">
                      {activePreview.validation?.detectedPeriodLabel || '—'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5">
                    <div className="text-[10px] text-[var(--color-text-muted)]">سلول‌های تبدیل‌شده</div>
                    <div className="text-sm font-black font-mono text-emerald-500">
                      {formatPersianNumber(activePreview.transformedCellsCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-2.5">
                    <div className="text-[10px] text-[var(--color-text-muted)]">نحوه اعمال این آیتم</div>
                    <select
                      value={activeQueueItem.mergeStrategy}
                      onChange={(e) =>
                        setQueueItems((prev) =>
                          prev.map((q) =>
                            q.id === activeQueueItem.id
                              ? { ...q, mergeStrategy: e.target.value as MergeStrategy }
                              : q
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded border border-[var(--color-border)] bg-[var(--color-bg-card)] px-2 py-0.5 text-[11px]"
                    >
                      <option value="merge">ادغام هوشمند (پیش‌فرض)</option>
                      <option value="replace">جایگزینی کامل مقصد</option>
                    </select>
                  </div>
                </div>

                {(activePreview.mappingErrors.length > 0 ||
                  (activePreview.validation?.errors.length || 0) > 0) && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-300">
                      <ShieldAlert className="w-4 h-4" />
                      <span>خطاهای مسدودکننده اسکیما</span>
                    </div>
                    <ul className="list-disc pr-5 text-xs text-rose-700 dark:text-rose-200 space-y-0.5">
                      {[
                        ...activePreview.mappingErrors,
                        ...(activePreview.validation?.errors || []),
                      ].map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {(activePreview.mappingWarnings.length > 0 ||
                  (activePreview.validation?.warnings.length || 0) > 0) && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4" />
                      <span>هشدارهای تبدیل واحد و کنترل کیفیت</span>
                    </div>
                    <ul className="list-disc pr-5 text-xs text-amber-800 dark:text-amber-200 space-y-0.5 max-h-28 overflow-y-auto">
                      {[
                        ...activePreview.mappingWarnings,
                        ...(activePreview.validation?.warnings || []),
                      ].map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {activePreview.mappedRows.length > 0 && activeMappedColumns.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[var(--color-text-secondary)]">
                      پیش‌نمایش رکوردهای استاندارد پس از نگاشت (۵ ردیف نخست)
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
                      <table className="w-full text-[11px] text-right">
                        <thead className="bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-b border-[var(--color-border)]">
                          <tr>
                            {activeMappedColumns.map((col) => (
                              <th key={col} className="px-3 py-1.5 font-bold whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--color-border)]">
                          {activePreview.mappedRows.slice(0, 5).map((row, idx) => (
                            <tr key={idx}>
                              {activeMappedColumns.map((col) => {
                                const val = row[col];
                                return (
                                  <td
                                    key={col}
                                    className="px-3 py-1.5 font-mono whitespace-nowrap max-w-[180px] truncate text-[var(--color-text-primary)]"
                                  >
                                    {val === undefined || val === null || val === ''
                                      ? '—'
                                      : typeof val === 'object'
                                      ? JSON.stringify(val)
                                      : String(val)}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* بخش JSON یا پارسر کلاسیک اکسل ۴گانه کارخانه */}
      {/* ================================================================= */}
      {staged && validation && (
        <div className="enms-card rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-card)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-bg-surface)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {validation.valid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
              )}
              <span className="text-xs font-bold text-[var(--color-text-primary)] truncate">
                پیش‌نمایش قبل از اعمال: {staged.fileName}
              </span>
              {staged.autoDetectedKey && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-semibold">
                  مسیریابی خودکار
                </span>
              )}
            </div>

            <span
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded border ${
                validation.valid
                  ? validation.warnings.length > 0
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
              }`}
            >
              {!validation.valid
                ? `${toPersianDigits(validation.errors.length)} خطای مسدودکننده`
                : validation.warnings.length > 0
                ? `معتبر با ${toPersianDigits(validation.warnings.length)} هشدار`
                : 'معتبر و آماده اعمال'}
            </span>
          </div>

          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
                <div className="text-[10px] text-[var(--color-text-muted)] mb-1">تعداد رکورد شناسایی‌شده</div>
                <div className="text-base font-black font-mono text-[var(--color-text-primary)]">
                  {formatPersianNumber(validation.recordCount)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
                <div className="text-[10px] text-[var(--color-text-muted)] mb-1">دوره شمسی تشخیص‌داده‌شده</div>
                <div className="text-xs font-bold text-[var(--color-text-primary)] truncate" title={validation.detectedPeriodLabel}>
                  {validation.detectedPeriodLabel}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
                <div className="text-[10px] text-[var(--color-text-muted)] mb-1">حجم داده (JSON)</div>
                <div className="text-sm font-bold font-mono text-[var(--color-text-primary)]">
                  {toPersianDigits((validation.byteSize / 1024).toFixed(1))} KB
                </div>
              </div>
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] p-3">
                <div className="text-[10px] text-[var(--color-text-muted)] mb-1">مسیر مقصد</div>
                <div className="text-xs font-bold text-[var(--color-primary)] truncate" title={selectedTarget?.label}>
                  {selectedTarget?.label}
                </div>
              </div>
            </div>

            {validation.errors.length > 0 && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-300">
                  <ShieldAlert className="w-4 h-4" />
                  <span>خطاهای اسکیما / ساختار (مانع اعمال داده)</span>
                </div>
                <ul className="list-disc pr-5 text-xs text-rose-700 dark:text-rose-200 space-y-0.5">
                  {validation.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {validation.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4" />
                  <span>هشدارهای کنترل کیفیت داده</span>
                </div>
                <ul className="list-disc pr-5 text-xs text-amber-800 dark:text-amber-200 space-y-0.5 max-h-36 overflow-y-auto">
                  {validation.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {validation.sampleRows.length > 0 && jsonPreviewColumns.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
                <table className="w-full text-[11px] text-right">
                  <thead className="bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-b border-[var(--color-border)]">
                    <tr>
                      {jsonPreviewColumns.map((col) => (
                        <th key={col} className="px-3 py-2 font-bold whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {validation.sampleRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[var(--color-bg-hover)]">
                        {jsonPreviewColumns.map((col) => (
                          <td
                            key={col}
                            className="px-3 py-1.5 text-[var(--color-text-primary)] whitespace-nowrap max-w-[220px] truncate font-mono"
                            title={String(row[col] ?? '')}
                          >
                            {row[col] === undefined || row[col] === null || row[col] === ''
                              ? '—'
                              : String(row[col])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--color-border)]">
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--color-text-secondary)] mb-1">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>نحوه اعمال روی داده فعلی</span>
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMergeStrategy('merge')}
                    className={`flex-1 px-3 py-1.5 rounded-lg text-xs border transition cursor-pointer ${
                      mergeStrategy === 'merge'
                        ? 'bg-[var(--color-primary-bg)] text-[var(--color-primary)] border-[var(--color-primary-border)] font-bold'
                        : 'bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-[var(--color-border)]'
                    }`}
                  >
                    ادغام هوشمند
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergeStrategy('replace')}
                    className={`flex-1 px-3 py-1.5 rounded-lg text-xs border transition cursor-pointer ${
                      mergeStrategy === 'replace'
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40 font-bold'
                        : 'bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-[var(--color-border)]'
                    }`}
                  >
                    جایگزینی کامل
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--color-text-secondary)] mb-1">
                  یادداشت / علت ثبت نسخه (اختیاری)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={isReadOnly}
                  placeholder="مثلاً: اصلاح داده پس از بازخوانی کنتور"
                  className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-surface)] px-3 py-1.5 text-xs text-[var(--color-text-primary)] disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-[11px] text-[var(--color-text-muted)]">
                {isReadOnly ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-semibold">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{readOnlyReason}</span>
                  </span>
                ) : (
                  <span>با تأیید، داده در حافظه فعال اعمال شده و اسنپ‌شات پشتیبان قبلی به همراه نسخه جدید ثبت می‌شود.</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleConfirmLegacyApply()}
                disabled={isReadOnly || !validation.valid || isApplying}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isApplying ? 'در حال اعمال و ثبت نسخه...' : 'اعمال و ثبت نسخه در آرشیو'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ImportPreviewPanel;
