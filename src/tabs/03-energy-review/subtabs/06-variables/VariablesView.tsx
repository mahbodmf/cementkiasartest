import React, { useMemo, useState } from 'react';
import {
  Sliders,
  Search,
  Plus,
  Trash2,
  Activity,
  Layers,
  BarChart2,
  RotateCcw,
  Gauge,
  CheckCircle2,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Info,
  Filter,
  X,
} from 'lucide-react';
import { RelevantVariableItem } from '../../../../types';
import { toPersianDigits } from '../../../../utils/persianUtils';

/**
 * ساختار خام رکوردهای فایل relevant-variables.json نسخه 3.0.0
 */
export interface RawRelevantVariableV3 {
  id?: string;
  level?: string;
  name?: string;
  variableName?: string;
  variableType?: 'dynamic' | 'static' | string;
  category?: string;
  rawCategory?: string;
  affectedDepartment?: string;
  department?: string;
  affectedSeuTag?: string;
  affectedSeuName?: string;
  targetSeu?: string;
  measurementEquipment?: string;
  monitoringMethod?: string;
  hasOnlineMeter?: boolean;
  calibrationIntervalMonths?: number;
  normalRange?: string;
  typicalRange?: string;
  unit?: string;
  correlationStrength?: string;
  correlationLevel?: string;
  sensitivityFactor?: string;
  impactOnEnpi?: string;
  impactOnEnPI?: string;
  isControllable?: boolean;
  variableNature?: 'dynamic' | 'static';
}

export type NormalizedVariableType =
  | 'متغیر فرآیندی'
  | 'متغیر کیفی و مواد'
  | 'متغیر محیطی'
  | 'عامل استاتیک';

const KNOWN_NORMALIZED_TYPES: NormalizedVariableType[] = [
  'متغیر فرآیندی',
  'متغیر کیفی و مواد',
  'متغیر محیطی',
  'عامل استاتیک',
];

const THEMATIC_CATEGORY_OPTIONS: Exclude<NormalizedVariableType, 'عامل استاتیک'>[] = [
  'متغیر فرآیندی',
  'متغیر کیفی و مواد',
  'متغیر محیطی',
];

function mapDynamicCategory(category?: string): NormalizedVariableType {
  const normalized = (category || '').trim().toLowerCase();
  if (
    normalized.includes('کیفی') ||
    normalized.includes('مواد') ||
    normalized.includes('quality') ||
    normalized.includes('material')
  ) {
    return 'متغیر کیفی و مواد';
  }
  if (
    normalized.includes('محیط') ||
    normalized.includes('آب و هوا') ||
    normalized.includes('ambient') ||
    normalized.includes('environment')
  ) {
    return 'متغیر محیطی';
  }
  if (normalized.includes('استاتیک') || normalized.includes('ثابت') || normalized.includes('static')) {
    return 'عامل استاتیک';
  }
  // دسته‌های فرآیندی، تاسیساتی، عملیاتی تجهیز، الکتریکال و درایو، پایش وضعیت تجهیز و پیش‌فرض
  return 'متغیر فرآیندی';
}

function normalizeVariableType(
  rawType?: string,
  category?: string,
  explicitNature?: 'dynamic' | 'static'
): { variableType: NormalizedVariableType; variableNature: 'dynamic' | 'static' } {
  const trimmedType = (rawType || '').trim();
  const lowerType = trimmedType.toLowerCase();

  if (lowerType === 'static') {
    return { variableType: 'عامل استاتیک', variableNature: 'static' };
  }

  if (lowerType === 'dynamic') {
    const mapped = mapDynamicCategory(category);
    return {
      variableType: mapped,
      variableNature: mapped === 'عامل استاتیک' ? 'static' : 'dynamic',
    };
  }

  if (KNOWN_NORMALIZED_TYPES.includes(trimmedType as NormalizedVariableType)) {
    const typed = trimmedType as NormalizedVariableType;
    return {
      variableType: typed,
      variableNature: explicitNature ?? (typed === 'عامل استاتیک' ? 'static' : 'dynamic'),
    };
  }

  const fallback = mapDynamicCategory(category || trimmedType);
  return {
    variableType: fallback,
    variableNature: explicitNature ?? (fallback === 'عامل استاتیک' ? 'static' : 'dynamic'),
  };
}

function normalizeCorrelationLevel(rawLevel?: string): string {
  const trimmed = (rawLevel || '').trim();
  const lower = trimmed.toLowerCase();
  if (lower === 'very strong') return 'بسیار قوی';
  if (lower === 'strong') return 'قوی';
  if (lower === 'medium' || lower === 'moderate') return 'متوسط';
  if (lower === 'weak' || lower === 'low') return 'ضعیف';
  return trimmed || 'متوسط';
}

function buildTargetSeu(raw: RawRelevantVariableV3): string {
  if (raw.targetSeu && raw.targetSeu.trim()) {
    return raw.targetSeu.trim();
  }
  const tag = (raw.affectedSeuTag || '').trim();
  const name = (raw.affectedSeuName || '').trim();
  if (tag && name) return `${tag} — ${name}`;
  return tag || name || '';
}

/**
 * نرمال‌ساز رکوردهای relevant-variables.json نسخه 3.0.0 به مدل یکپارچه RelevantVariableItem
 * بدون هیچ تغییری در ساختار فایل JSON منبع
 */
export function normalizeRelevantVariable(
  raw: RelevantVariableItem | RawRelevantVariableV3,
  index = 0
): RelevantVariableItem {
  const src = (raw || {}) as RawRelevantVariableV3;
  const rawCategory = (src.category ?? src.rawCategory ?? '').trim() || undefined;
  const { variableType, variableNature } = normalizeVariableType(
    src.variableType,
    rawCategory,
    src.variableNature
  );

  return {
    id: (src.id || '').trim() || `RV-${String(index + 1).padStart(2, '0')}`,
    variableName: (src.variableName ?? src.name ?? '').trim(),
    department: (src.department ?? src.affectedDepartment ?? '').trim(),
    targetSeu: buildTargetSeu(src),
    variableType,
    unit: (src.unit ?? '').trim(),
    typicalRange: (src.typicalRange ?? src.normalRange ?? '').trim(),
    impactOnEnPI: (src.impactOnEnPI ?? src.impactOnEnpi ?? '').trim(),
    correlationLevel: normalizeCorrelationLevel(src.correlationLevel ?? src.correlationStrength),
    monitoringMethod: (src.monitoringMethod ?? src.measurementEquipment ?? '').trim(),
    variableNature,
    rawCategory,
    level: src.level,
    affectedSeuTag: src.affectedSeuTag,
    affectedSeuName: src.affectedSeuName,
    hasOnlineMeter: src.hasOnlineMeter,
    isControllable: src.isControllable,
    sensitivityFactor: src.sensitivityFactor,
    calibrationIntervalMonths: src.calibrationIntervalMonths,
  };
}

function getLevelLabel(level?: string): string {
  if (!level) return '—';
  if (level === 'department') return 'سطح دپارتمان';
  if (level === 'equipment') return 'سطح تجهیز';
  return level;
}

interface VariablesViewProps {
  variables?: Array<RelevantVariableItem | RawRelevantVariableV3>;
  onChange?: (updated: RelevantVariableItem[]) => void;
  isEditing?: boolean;
}

export const VariablesView: React.FC<VariablesViewProps> = ({
  variables = [],
  onChange,
  isEditing = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [selectedNature, setSelectedNature] = useState<'all' | 'dynamic' | 'static'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedCorrelation, setSelectedCorrelation] = useState<string>('all');
  const [onlyOnlineMeter, setOnlyOnlineMeter] = useState(false);
  const [onlyControllable, setOnlyControllable] = useState(false);
  const [onlyWithCalibration, setOnlyWithCalibration] = useState(false);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const normalizedVariables = useMemo(
    () => (Array.isArray(variables) ? variables.map((item, idx) => normalizeRelevantVariable(item, idx)) : []),
    [variables]
  );

  // استخراج دپارتمان‌های واقعی از داده‌ها
  const departmentOptions = useMemo(() => {
    const unique = new Set<string>();
    normalizedVariables.forEach((v) => {
      if (v.department) unique.add(v.department);
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [normalizedVariables]);

  // گزینه‌های شدت همبستگی (استاندارد + در صورت وجود مقدار ضعیف در داده‌ها)
  const correlationOptions = useMemo(() => {
    const base = ['بسیار قوی', 'قوی', 'متوسط'];
    if (normalizedVariables.some((v) => v.correlationLevel === 'ضعیف')) {
      base.push('ضعیف');
    }
    return base;
  }, [normalizedVariables]);

  const hasActiveFilters =
    searchTerm.trim().length > 0 ||
    selectedDepartment !== 'all' ||
    selectedNature !== 'all' ||
    selectedCategory !== 'all' ||
    selectedCorrelation !== 'all' ||
    onlyOnlineMeter ||
    onlyControllable ||
    onlyWithCalibration;

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedDepartment('all');
    setSelectedNature('all');
    setSelectedCategory('all');
    setSelectedCorrelation('all');
    setOnlyOnlineMeter(false);
    setOnlyControllable(false);
    setOnlyWithCalibration(false);
  };

  const handleNatureChange = (nextNature: 'all' | 'dynamic' | 'static') => {
    setSelectedNature(nextNature);
    // جلوگیری از تداخل فیلتر ماهیت ثابت با دسته‌بندی‌های موضوعی پویا
    if (nextNature === 'static' && selectedCategory !== 'all') {
      setSelectedCategory('all');
    }
  };

  const handleFieldChange = (
    originalIndex: number,
    field: keyof RelevantVariableItem,
    value: string
  ) => {
    if (!onChange) return;
    const updated = [...normalizedVariables];
    const current = updated[originalIndex];
    if (!current) return;

    const nextItem: RelevantVariableItem = { ...current, [field]: value };
    if (field === 'variableType') {
      nextItem.variableNature = value === 'عامل استاتیک' ? 'static' : 'dynamic';
    }
    updated[originalIndex] = nextItem;
    onChange(updated);
  };

  const handleAddRow = () => {
    if (!onChange) return;
    const newRow: RelevantVariableItem = {
      id: `RV-${String(normalizedVariables.length + 1).padStart(2, '0')}`,
      variableName: '',
      department: '',
      targetSeu: '',
      variableType: 'متغیر فرآیندی',
      variableNature: 'dynamic',
      unit: '',
      typicalRange: '',
      impactOnEnPI: '',
      correlationLevel: 'قوی',
      monitoringMethod: '',
    };
    onChange([...normalizedVariables, newRow]);
  };

  const handleDeleteRow = (originalIndex: number) => {
    if (!onChange) return;
    const targetId = normalizedVariables[originalIndex]?.id;
    if (targetId && expandedRowId === targetId) {
      setExpandedRowId(null);
    }
    const updated = normalizedVariables.filter((_, i) => i !== originalIndex);
    onChange(updated);
  };

  const toggleRowDetails = (rowKey: string) => {
    setExpandedRowId((prev) => (prev === rowKey ? null : rowKey));
  };

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const filteredVariables = useMemo(() => {
    return normalizedVariables
      .map((item, originalIndex) => ({ item, originalIndex }))
      .filter(({ item }) => {
        if (normalizedSearch) {
          const matchesSearch =
            item.variableName.toLowerCase().includes(normalizedSearch) ||
            item.id.toLowerCase().includes(normalizedSearch) ||
            item.department.toLowerCase().includes(normalizedSearch) ||
            item.targetSeu.toLowerCase().includes(normalizedSearch) ||
            item.monitoringMethod.toLowerCase().includes(normalizedSearch) ||
            (item.rawCategory || '').toLowerCase().includes(normalizedSearch) ||
            (item.variableNature || '').toLowerCase().includes(normalizedSearch) ||
            (item.sensitivityFactor || '').toLowerCase().includes(normalizedSearch);
          if (!matchesSearch) return false;
        }

        if (selectedDepartment !== 'all' && item.department !== selectedDepartment) {
          return false;
        }

        if (selectedNature !== 'all' && item.variableNature !== selectedNature) {
          return false;
        }

        if (selectedCategory !== 'all' && item.variableType !== selectedCategory) {
          return false;
        }

        if (selectedCorrelation !== 'all' && item.correlationLevel !== selectedCorrelation) {
          return false;
        }

        if (onlyOnlineMeter && item.hasOnlineMeter !== true) {
          return false;
        }

        if (onlyControllable && item.isControllable !== true) {
          return false;
        }

        if (
          onlyWithCalibration &&
          !(typeof item.calibrationIntervalMonths === 'number' && item.calibrationIntervalMonths > 0)
        ) {
          return false;
        }

        return true;
      });
  }, [
    normalizedVariables,
    normalizedSearch,
    selectedDepartment,
    selectedNature,
    selectedCategory,
    selectedCorrelation,
    onlyOnlineMeter,
    onlyControllable,
    onlyWithCalibration,
  ]);

  // آمار کل و آمار هماهنگ با فیلترهای فعال
  const totalStats = useMemo(() => {
    const total = normalizedVariables.length;
    const processVars = normalizedVariables.filter((v) => v.variableType === 'متغیر فرآیندی').length;
    const qualityVars = normalizedVariables.filter((v) => v.variableType === 'متغیر کیفی و مواد').length;
    const environmentalVars = normalizedVariables.filter((v) => v.variableType === 'متغیر محیطی').length;
    const staticFactors = normalizedVariables.filter((v) => v.variableType === 'عامل استاتیک').length;
    return { total, processVars, qualityVars, environmentalVars, staticFactors };
  }, [normalizedVariables]);

  const stats = useMemo(() => {
    const items = filteredVariables.map((entry) => entry.item);
    const total = items.length;
    const processVars = items.filter((v) => v.variableType === 'متغیر فرآیندی').length;
    const qualityVars = items.filter((v) => v.variableType === 'متغیر کیفی و مواد').length;
    const environmentalVars = items.filter((v) => v.variableType === 'متغیر محیطی').length;
    const staticFactors = items.filter((v) => v.variableType === 'عامل استاتیک').length;
    const dynamicCount = items.filter((v) => v.variableNature === 'dynamic').length;
    const staticCount = items.filter((v) => v.variableNature === 'static').length;
    const highCorrelation = items.filter(
      (v) => v.correlationLevel === 'بسیار قوی' || v.correlationLevel === 'قوی'
    ).length;

    return {
      total,
      processVars,
      qualityVars,
      environmentalVars,
      staticFactors,
      dynamicCount,
      staticCount,
      highCorrelation,
    };
  }, [filteredVariables]);

  // شمارنده تاگل‌های سریع بر روی داده‌های کل
  const quickCounts = useMemo(() => {
    return {
      online: normalizedVariables.filter((v) => v.hasOnlineMeter === true).length,
      controllable: normalizedVariables.filter((v) => v.isControllable === true).length,
      calibration: normalizedVariables.filter(
        (v) => typeof v.calibrationIntervalMonths === 'number' && v.calibrationIntervalMonths > 0
      ).length,
    };
  }, [normalizedVariables]);

  const totalColSpan = isEditing ? 11 : 10;

  return (
    <div className="flex flex-col gap-6 animate-fadeIn" dir="rtl">
      {/* کارت‌های خلاصه متغیرها و همبستگی (هماهنگ با فیلترهای فعال) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="enms-card p-4 border border-[var(--color-border)] rounded-xl">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--color-text-muted)]">
              {hasActiveFilters ? 'متغیرهای منطبق با فیلتر' : 'کل متغیرها و عوامل استاتیک'}
            </span>
            <Sliders className="w-4 h-4 text-[var(--color-primary)]" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold font-mono text-[var(--color-primary)]">
              {toPersianDigits(stats.total)}
            </span>
            {hasActiveFilters && (
              <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
                از {toPersianDigits(totalStats.total)}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)] mt-1">
            {toPersianDigits(stats.highCorrelation)} قوی/بسیار قوی • {toPersianDigits(stats.dynamicCount)} پویا /{' '}
            {toPersianDigits(stats.staticCount)} ثابت
          </div>
        </div>

        <div className="enms-card p-4 border border-[var(--color-border)] rounded-xl">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--color-text-muted)]">متغیرهای فرآیندی</span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold font-mono text-emerald-500">
              {toPersianDigits(stats.processVars)}
            </span>
            {hasActiveFilters && (
              <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
                از {toPersianDigits(totalStats.processVars)}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)] mt-1">
            تغذیه کوره، دبی، فشار، درایو و تجهیزات
          </div>
        </div>

        <div className="enms-card p-4 border border-[var(--color-border)] rounded-xl">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--color-text-muted)]">کیفیت مواد و محیطی</span>
            <Layers className="w-4 h-4 text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold font-mono text-amber-500">
              {toPersianDigits(stats.qualityVars + stats.environmentalVars)}
            </span>
            {hasActiveFilters && (
              <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
                از {toPersianDigits(totalStats.qualityVars + totalStats.environmentalVars)}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)] mt-1">
            {toPersianDigits(stats.qualityVars)} کیفی و مواد • {toPersianDigits(stats.environmentalVars)} محیطی
          </div>
        </div>

        <div className="enms-card p-4 border border-[var(--color-border)] rounded-xl">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--color-text-muted)]">عوامل استاتیک (Static)</span>
            <BarChart2 className="w-4 h-4 text-purple-500" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold font-mono text-purple-500">
              {toPersianDigits(stats.staticFactors)}
            </span>
            {hasActiveFilters && (
              <span className="text-[11px] font-mono text-[var(--color-text-muted)]">
                از {toPersianDigits(totalStats.staticFactors)}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--color-text-muted)] mt-1">
            سبد محصول، طراحی پایدار و شارژ آسیاب
          </div>
        </div>
      </div>

      <div className="enms-card">
        {/* هدر و جستجو */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[var(--color-border)]">
          <div>
            <div className="flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[var(--color-primary)]" />
              <h3 className="text-base font-bold text-[var(--color-text-primary)]">
                ماتریس شناسایی و تعیین متغیرهای تأثیرگذار بر مصرف انرژی و عوامل استاتیک
              </h3>
            </div>
            <p className="text-xs text-[var(--color-text-muted)] mt-1 leading-relaxed">
              انطباق با الزامات بند ۶.۳ استاندارد ISO 50001:2018 جهت شناسایی متغیرهای مؤثر (Relevant Variables) و عوامل ثابت (Static Factors) مؤثر بر خطوط مبنا (EnB) و شاخص‌های EnPI
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="جستجو در نام، کد، دپارتمان یا تجهیزات..."
                className="enms-input text-xs pr-8 pl-7 w-64"
              />
              <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute right-2.5 top-2.5" />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute left-2 top-2 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                  title="پاک کردن متن جستجو"
                  aria-label="پاک کردن متن جستجو"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isEditing && (
              <button
                onClick={handleAddRow}
                className="enms-button enms-button-primary text-xs py-1.5 px-3 flex items-center gap-1"
                title="افزودن متغیر تأثیرگذار جدید"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن متغیر</span>
              </button>
            )}
          </div>
        </div>

        {/* نوار فیلترهای تفکیک‌شده و چندبعدی */}
        <div className="mt-4 p-3.5 rounded-xl bg-[var(--color-bg-surface)] border border-[var(--color-border)] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* فیلتر دپارتمان */}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">دپارتمان</span>
              <select
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="enms-select text-xs w-full"
              >
                <option value="all">همه دپارتمان‌ها ({toPersianDigits(departmentOptions.length)})</option>
                {departmentOptions.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </label>

            {/* فیلتر ماهیت (پویا / ثابت) */}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">ماهیت متغیر</span>
              <select
                value={selectedNature}
                onChange={(e) => handleNatureChange(e.target.value as 'all' | 'dynamic' | 'static')}
                className="enms-select text-xs w-full"
              >
                <option value="all">همه ماهیت‌ها</option>
                <option value="dynamic">پویا (Dynamic)</option>
                <option value="static">ثابت (Static)</option>
              </select>
            </label>

            {/* فیلتر دسته‌بندی موضوعی (بدون تکرار با ماهیت) */}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">دسته‌بندی موضوعی</span>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                disabled={selectedNature === 'static'}
                className="enms-select text-xs w-full disabled:opacity-50"
              >
                <option value="all">همه دسته‌های موضوعی</option>
                {THEMATIC_CATEGORY_OPTIONS.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>

            {/* فیلتر شدت همبستگی */}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--color-text-muted)]">شدت همبستگی</span>
              <select
                value={selectedCorrelation}
                onChange={(e) => setSelectedCorrelation(e.target.value)}
                className="enms-select text-xs w-full"
              >
                <option value="all">همه سطوح همبستگی</option>
                {correlationOptions.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* تاگل‌های سریع + شمارنده نتایج و دکمه پاک‌سازی */}
          <div className="pt-2.5 border-t border-[var(--color-border)] flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] text-[var(--color-text-muted)] inline-flex items-center gap-1 ml-1">
                <Filter className="w-3.5 h-3.5" />
                <span>فیلتر سریع:</span>
              </span>

              <button
                type="button"
                onClick={() => setOnlyOnlineMeter((prev) => !prev)}
                aria-pressed={onlyOnlineMeter}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition inline-flex items-center gap-1.5 ${
                  onlyOnlineMeter
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                    : 'bg-[var(--color-bg-card)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]'
                }`}
              >
                <Gauge className="w-3.5 h-3.5" />
                <span>فقط کنتور آنلاین</span>
                <span className="font-mono text-[10px] opacity-80">
                  ({toPersianDigits(quickCounts.online)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setOnlyControllable((prev) => !prev)}
                aria-pressed={onlyControllable}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition inline-flex items-center gap-1.5 ${
                  onlyControllable
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-400'
                    : 'bg-[var(--color-bg-card)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>قابل کنترل</span>
                <span className="font-mono text-[10px] opacity-80">
                  ({toPersianDigits(quickCounts.controllable)})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setOnlyWithCalibration((prev) => !prev)}
                aria-pressed={onlyWithCalibration}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition inline-flex items-center gap-1.5 ${
                  onlyWithCalibration
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                    : 'bg-[var(--color-bg-card)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>دارای بازه کالیبراسیون</span>
                <span className="font-mono text-[10px] opacity-80">
                  ({toPersianDigits(quickCounts.calibration)})
                </span>
              </button>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                نمایش{' '}
                <strong className="text-[var(--color-primary)] font-mono">
                  {toPersianDigits(filteredVariables.length)}
                </strong>{' '}
                از{' '}
                <strong className="text-[var(--color-text-primary)] font-mono">
                  {toPersianDigits(normalizedVariables.length)}
                </strong>{' '}
                متغیر
              </span>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 transition inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>پاک‌سازی فیلترها</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* جدول ماتریس متغیرها */}
        <div className="enms-table-container mt-4 overflow-x-auto">
          <table className="enms-table text-xs w-full">
            <thead>
              <tr>
                <th className="text-center w-12 py-3">ردیف</th>
                <th className="text-right w-56 py-3">نام متغیر تأثیرگذار</th>
                <th className="text-center w-40 py-3">دسته‌بندی و ماهیت</th>
                <th className="text-right w-52 py-3">دپارتمان و SEU متأثر</th>
                <th className="text-center w-24 py-3">واحد سنجش</th>
                <th className="text-center w-28 py-3">محدوده نرمال کاری</th>
                <th className="text-right min-w-[240px] py-3">نحوه اثرگذاری بر شاخص عملکرد انرژی (EnPI)</th>
                <th className="text-center w-24 py-3">شدت همبستگی</th>
                <th className="text-right min-w-[190px] py-3">روش پایش و اندازه‌گیری</th>
                <th className="text-center w-20 py-3">جزئیات</th>
                {isEditing && <th className="text-center w-12 py-3">عملیات</th>}
              </tr>
            </thead>
            <tbody>
              {filteredVariables.length === 0 ? (
                <tr>
                  <td colSpan={totalColSpan} className="text-center py-8 text-[var(--color-text-muted)] text-xs">
                    <div className="space-y-2">
                      <p>داده‌ای مطابق فیلترها و جستجوی انتخاب‌شده یافت نشد.</p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--color-border)] bg-[var(--color-bg-surface)] text-[var(--color-primary)] hover:bg-[var(--color-bg-hover)] transition"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>پاک‌سازی فیلترها</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredVariables.map(({ item: v, originalIndex }, displayIdx) => {
                  const rowKey = v.id || `row-${originalIndex}`;
                  const isExpanded = expandedRowId === rowKey;
                  const calibrationLabel =
                    typeof v.calibrationIntervalMonths === 'number'
                      ? v.calibrationIntervalMonths > 0
                        ? `هر ${toPersianDigits(v.calibrationIntervalMonths)} ماه`
                        : 'بدون نیاز به کالیبراسیون دوره‌ای'
                      : 'ثبت نشده';

                  return (
                    <React.Fragment key={rowKey}>
                      <tr
                        onClick={() => {
                          if (!isEditing) toggleRowDetails(rowKey);
                        }}
                        className={`${
                          !isEditing ? 'cursor-pointer hover:bg-[var(--color-bg-hover)]/40' : ''
                        } ${isExpanded ? 'bg-[var(--color-primary-bg)]/40' : ''} transition-colors`}
                      >
                        <td className="text-center font-mono text-[var(--color-text-muted)] py-3">
                          {toPersianDigits(displayIdx + 1)}
                        </td>

                        <td className="py-3 font-bold text-[var(--color-text-primary)]">
                          {isEditing ? (
                            <input
                              className="enms-input text-xs w-full"
                              value={v.variableName}
                              onChange={(e) => handleFieldChange(originalIndex, 'variableName', e.target.value)}
                            />
                          ) : (
                            <div>
                              <div>{v.variableName || '—'}</div>
                              <span className="text-[10px] text-[var(--color-text-muted)] font-mono">
                                {v.id}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="text-center py-3">
                          {isEditing ? (
                            <select
                              className="enms-select text-xs"
                              value={v.variableType}
                              onChange={(e) => handleFieldChange(originalIndex, 'variableType', e.target.value)}
                            >
                              <option value="متغیر فرآیندی">متغیر فرآیندی</option>
                              <option value="متغیر کیفی و مواد">متغیر کیفی و مواد</option>
                              <option value="متغیر محیطی">متغیر محیطی</option>
                              <option value="عامل استاتیک">عامل استاتیک</option>
                            </select>
                          ) : (
                            <div className="flex flex-col items-center gap-1">
                              <span
                                className={`enms-badge text-[10px] ${
                                  v.variableType === 'متغیر فرآیندی'
                                    ? 'badge-primary'
                                    : v.variableType === 'عامل استاتیک'
                                    ? 'badge-neutral'
                                    : v.variableType === 'متغیر کیفی و مواد'
                                    ? 'badge-warning'
                                    : 'badge-info'
                                }`}
                              >
                                {v.variableType}
                              </span>
                              <span
                                className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                                  v.variableNature === 'static'
                                    ? 'border-purple-500/30 text-purple-400 bg-purple-500/10'
                                    : 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10'
                                }`}
                              >
                                {v.variableNature === 'static' ? 'static' : 'dynamic'}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-3">
                          {isEditing ? (
                            <div className="flex flex-col gap-1">
                              <input
                                className="enms-input text-xs"
                                value={v.department}
                                onChange={(e) => handleFieldChange(originalIndex, 'department', e.target.value)}
                                placeholder="دپارتمان"
                              />
                              <input
                                className="enms-input text-xs font-mono"
                                value={v.targetSeu}
                                onChange={(e) => handleFieldChange(originalIndex, 'targetSeu', e.target.value)}
                                placeholder="تگ و نام SEU مرتبط"
                              />
                            </div>
                          ) : (
                            <div>
                              <div className="text-[var(--color-text-primary)] font-medium">
                                {v.department || '—'}
                              </div>
                              {v.targetSeu && (
                                <div className="text-amber-500 text-[11px] mt-0.5 leading-snug">
                                  {v.targetSeu}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="text-center font-mono text-[var(--color-text-secondary)] py-3">
                          {isEditing ? (
                            <input
                              className="enms-input text-xs text-center w-20 font-mono"
                              value={v.unit}
                              onChange={(e) => handleFieldChange(originalIndex, 'unit', e.target.value)}
                            />
                          ) : (
                            v.unit || '—'
                          )}
                        </td>

                        <td className="text-center font-mono text-[var(--color-primary)] font-bold py-3">
                          {isEditing ? (
                            <input
                              className="enms-input text-xs text-[var(--color-primary)] text-center w-24 font-mono"
                              value={v.typicalRange}
                              onChange={(e) => handleFieldChange(originalIndex, 'typicalRange', e.target.value)}
                            />
                          ) : v.typicalRange ? (
                            toPersianDigits(v.typicalRange)
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="py-3 text-[var(--color-text-secondary)] leading-relaxed">
                          {isEditing ? (
                            <textarea
                              rows={2}
                              className="enms-textarea text-xs w-full resize-none"
                              value={v.impactOnEnPI}
                              onChange={(e) => handleFieldChange(originalIndex, 'impactOnEnPI', e.target.value)}
                            />
                          ) : (
                            v.impactOnEnPI || '—'
                          )}
                        </td>

                        <td className="text-center py-3">
                          {isEditing ? (
                            <select
                              className="enms-select text-xs"
                              value={v.correlationLevel}
                              onChange={(e) =>
                                handleFieldChange(originalIndex, 'correlationLevel', e.target.value)
                              }
                            >
                              <option value="بسیار قوی">بسیار قوی</option>
                              <option value="قوی">قوی</option>
                              <option value="متوسط">متوسط</option>
                              <option value="ضعیف">ضعیف</option>
                            </select>
                          ) : (
                            <span
                              className={`enms-badge text-[10px] ${
                                v.correlationLevel === 'بسیار قوی'
                                  ? 'badge-danger'
                                  : v.correlationLevel === 'قوی'
                                  ? 'badge-success'
                                  : 'badge-neutral'
                              }`}
                            >
                              {v.correlationLevel}
                            </span>
                          )}
                        </td>

                        <td className="py-3 text-[var(--color-text-muted)] leading-relaxed">
                          {isEditing ? (
                            <textarea
                              rows={2}
                              className="enms-textarea text-xs w-full resize-none"
                              value={v.monitoringMethod}
                              onChange={(e) =>
                                handleFieldChange(originalIndex, 'monitoringMethod', e.target.value)
                              }
                            />
                          ) : (
                            v.monitoringMethod || '—'
                          )}
                        </td>

                        <td className="text-center py-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleRowDetails(rowKey);
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                              isExpanded
                                ? 'bg-[var(--color-primary-bg)] border-[var(--color-primary-border)] text-[var(--color-primary)]'
                                : 'bg-[var(--color-bg-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary-border)]'
                            }`}
                            title={isExpanded ? 'بستن جزئیات' : 'مشاهده جزئیات فنی'}
                            aria-expanded={isExpanded}
                          >
                            <span>جزئیات</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>

                        {isEditing && (
                          <td className="text-center py-3">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteRow(originalIndex);
                              }}
                              className="text-rose-500 hover:text-rose-600 p-1.5 rounded"
                              title="حذف متغیر"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>

                      {/* پنل جزئیات جمع‌وجور */}
                      {isExpanded && (
                        <tr className="bg-[var(--color-bg-surface)]/80">
                          <td colSpan={totalColSpan} className="p-0">
                            <div className="p-4 border-t border-b border-[var(--color-primary-border)]/40 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs font-bold text-[var(--color-text-primary)]">
                                  <Info className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                                  <span>مشخصات تکمیلی اندازه‌گیری و حساسیت انرژی — {v.variableName || v.id}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setExpandedRowId(null)}
                                  className="text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] inline-flex items-center gap-1"
                                >
                                  <span>بستن</span>
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {/* ضریب حساسیت */}
                                <div className="rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] p-3 md:col-span-3 lg:col-span-1">
                                  <div className="text-[11px] text-[var(--color-text-muted)] mb-1">
                                    ضریب حساسیت (Sensitivity Factor)
                                  </div>
                                  <p className="text-xs text-[var(--color-text-primary)] leading-relaxed">
                                    {v.sensitivityFactor ? toPersianDigits(v.sensitivityFactor) : 'ثبت نشده'}
                                  </p>
                                </div>

                                {/* وضعیت کنتور آنلاین */}
                                <div className="rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] p-3 flex flex-col justify-between gap-1.5">
                                  <div className="text-[11px] text-[var(--color-text-muted)] inline-flex items-center gap-1.5">
                                    <Gauge className="w-3.5 h-3.5" />
                                    <span>وضعیت کنتور آنلاین (Online Meter)</span>
                                  </div>
                                  <div className="text-xs font-bold">
                                    {v.hasOnlineMeter === true ? (
                                      <span className="text-emerald-500">دارای پایش آنلاین</span>
                                    ) : v.hasOnlineMeter === false ? (
                                      <span className="text-amber-500">اندازه‌گیری دوره‌ای / آزمایشگاهی</span>
                                    ) : (
                                      <span className="text-[var(--color-text-muted)]">ثبت نشده</span>
                                    )}
                                  </div>
                                </div>

                                {/* بازه کالیبراسیون */}
                                <div className="rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] p-3 flex flex-col justify-between gap-1.5">
                                  <div className="text-[11px] text-[var(--color-text-muted)] inline-flex items-center gap-1.5">
                                    <CalendarClock className="w-3.5 h-3.5" />
                                    <span>بازه کالیبراسیون (Calibration Interval)</span>
                                  </div>
                                  <div className="text-xs font-bold text-[var(--color-text-primary)]">
                                    {calibrationLabel}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-[var(--color-text-muted)] pt-1">
                                <span>
                                  سطح پایش:{' '}
                                  <strong className="text-[var(--color-text-secondary)]">
                                    {getLevelLabel(v.level)}
                                  </strong>
                                </span>
                                {v.rawCategory && (
                                  <span>
                                    دسته منبع (JSON):{' '}
                                    <strong className="text-[var(--color-text-secondary)]">
                                      {v.rawCategory}
                                    </strong>
                                  </span>
                                )}
                                <span>
                                  قابلیت کنترل:{' '}
                                  <strong className="text-[var(--color-text-secondary)]">
                                    {v.isControllable === true
                                      ? 'قابل کنترل'
                                      : v.isControllable === false
                                      ? 'خارج از کنترل مستقیم'
                                      : 'ثبت نشده'}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const RelevantVariablesView = VariablesView;
export default VariablesView;
