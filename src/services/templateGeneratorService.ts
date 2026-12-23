import * as XLSX from 'xlsx';
import {
  DataHubTargetDescriptor,
  SchemaRegistryPayload,
  exportPayloadAsJson,
  getCurrentPeriodKey,
  loadActiveTargetData,
} from './dataHubService';
import {
  TargetFieldOption,
  loadTargetFieldOptions,
} from './excelMappingService';
import { formatJalaliToString, getJalaliMonthName, getTodayJalali } from './calendar';
import { sanitizeFileName } from '../utils/securityUtils';

export type TemplateFileFormat = 'xlsx' | 'csv' | 'json';

export interface TemplateFieldGuideRow {
  key: string;
  sheetName: string;
  typeLabel: string;
  unit: string;
  exampleValue: string;
  description: string;
}

const FIXED_FORMAT_NOTE =
  'این قالب صرفاً برای ثبت موارد جدید یا عیب‌یابی است؛ فایل‌های ثابت شرکت بدون نیاز به تغییر فرمت، از طریق پروفایل نگاشت پذیرفته می‌شوند.';

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = (raw || 'template').replace(/[\\/?*[\]:]/g, '_').trim() || 'template';
  const base = cleaned.slice(0, 31);
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let idx = 2;
  while (idx < 100) {
    const suffix = `_${idx}`;
    const candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    idx++;
  }
  return `Sheet_${used.size + 1}`;
}

function typeToPersian(type?: string): string {
  switch (type) {
    case 'number':
      return 'عددی';
    case 'boolean':
      return 'بله/خیر (boolean)';
    case 'array':
      return 'لیست (array)';
    case 'object':
      return 'آبجکت (object)';
    case 'string':
    default:
      return 'متنی';
  }
}

function buildFallbackValue(field: TargetFieldOption): unknown {
  const today = getTodayJalali();
  const todayStr = formatJalaliToString(today);
  const k = field.key.toLowerCase();

  if (k.includes('datekey') || k === 'date' || k.includes('jalalidate')) return todayStr;
  if (k === 'year' || k.endsWith('.year')) return today.year;
  if (k === 'month' || k.endsWith('.month')) return today.month;
  if (k.includes('monthname')) return getJalaliMonthName(today.month);
  if (k.includes('periodkey') || k.includes('monthkey')) return getCurrentPeriodKey();
  if (k.includes('id') || k.includes('code')) return 'EX-001';

  if (field.type === 'number') {
    if (k.includes('percent') || k.includes('pct') || k.includes('rate')) return 0;
    if (k.includes('hour')) return 24;
    return 100;
  }
  if (field.type === 'boolean') return false;
  if (field.type === 'array') return [];
  if (field.type === 'object') return {};

  return field.description ? `نمونه ${field.description.slice(0, 20)}` : 'نمونه';
}

function extractFirstSampleRow(
  data: unknown,
  target: DataHubTargetDescriptor
): Record<string, unknown> | null {
  if (!data) return null;
  if (Array.isArray(data)) {
    const first = data.find((item) => item && typeof item === 'object' && !Array.isArray(item));
    return first ? (first as Record<string, unknown>) : null;
  }
  if (typeof data === 'object') {
    const obj = data as Record<string, any>;
    if (target.importMode === 'period-log-map') {
      const periodEntry = Object.values(obj).find(
        (v) => v && typeof v === 'object' && (Array.isArray(v.days) || Array.isArray(v.dailyRecords))
      ) as Record<string, any> | undefined;
      const rows = Array.isArray(periodEntry?.days)
        ? periodEntry.days
        : Array.isArray(periodEntry?.dailyRecords)
        ? periodEntry.dailyRecords
        : [];
      const first = rows.find((item: unknown) => item && typeof item === 'object' && !Array.isArray(item));
      return first ? (first as Record<string, unknown>) : null;
    }
    return obj;
  }
  return null;
}

function flattenForSingleRow(
  input: Record<string, unknown>,
  prefix = '',
  depth = 0,
  maxDepth = 2
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(input)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v) && depth < maxDepth) {
      Object.assign(out, flattenForSingleRow(v as Record<string, unknown>, full, depth + 1, maxDepth));
    } else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') {
      out[full] = v;
    } else if (v === null || v === undefined) {
      out[full] = '';
    } else {
      try {
        out[full] = JSON.stringify(v);
      } catch {
        out[full] = '';
      }
    }
  }
  return out;
}

function buildCsvContent(
  headers: string[],
  exampleRow: Record<string, string | number | boolean>,
  guideRow: Record<string, string>
): string {
  const escapeCell = (val: unknown): string => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    headers.map((h) => escapeCell(exampleRow[h] ?? '')).join(','),
    headers.map((h) => escapeCell(guideRow[h] ?? '')).join(','),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

function triggerTextDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function buildBundleSheetsAndGuide(
  target: DataHubTargetDescriptor
): Promise<{
  sheets: Array<{ name: string; exampleRow: Record<string, string | number | boolean>; headers: string[] }>;
  guideRows: TemplateFieldGuideRow[];
  sampleJson: Record<string, unknown>;
}> {
  const today = getTodayJalali();
  const todayStr = formatJalaliToString(today);
  const periodKey = getCurrentPeriodKey();
  const monthName = getJalaliMonthName(today.month);

  const fallbackParts: Array<{
    key: 'productionData' | 'energyData' | 'stopsData' | 'dispatchData';
    sheet: string;
    sample: Record<string, string | number | boolean>;
    units: Record<string, string>;
    descs: Record<string, string>;
  }> = [
    {
      key: 'productionData',
      sheet: 'production',
      sample: {
        dateKey: todayStr,
        rawMealTon: 3200,
        clinkerTon: 2100,
        cementTon: 2450,
        kilnFeedTon: 3150,
      },
      units: { dateKey: 'YYYY/MM/DD', rawMealTon: 'ton', clinkerTon: 'ton', cementTon: 'ton', kilnFeedTon: 'ton' },
      descs: {
        dateKey: 'تاریخ شمسی گزارش روزانه',
        rawMealTon: 'مقدار تولید خوراک خام',
        clinkerTon: 'مقدار تولید کلینکر',
        cementTon: 'مقدار تولید سیمان',
        kilnFeedTon: 'خوراک ورودی کوره',
      },
    },
    {
      key: 'energyData',
      sheet: 'energy',
      sample: {
        dateKey: todayStr,
        totalElectricityKwh: 265000,
        naturalGasNm3: 185000,
        fuelOilLiter: 0,
      },
      units: {
        dateKey: 'YYYY/MM/DD',
        totalElectricityKwh: 'kWh',
        naturalGasNm3: 'Nm3',
        fuelOilLiter: 'liter',
      },
      descs: {
        dateKey: 'تاریخ شمسی گزارش مصرف',
        totalElectricityKwh: 'مصرف کل برق کارخانه',
        naturalGasNm3: 'مصرف گاز طبیعی',
        fuelOilLiter: 'مصرف سوخت مایع (در صورت وجود)',
      },
    },
    {
      key: 'stopsData',
      sheet: 'stops',
      sample: {
        dateKey: todayStr,
        unitName: 'کوره ۱',
        runHours: 22.5,
        stopHours: 1.5,
        stopReason: 'بازدید دوره‌ای',
      },
      units: { dateKey: 'YYYY/MM/DD', runHours: 'hour', stopHours: 'hour' },
      descs: {
        dateKey: 'تاریخ شمسی کارکرد و توقف',
        unitName: 'نام واحد تولیدی',
        runHours: 'ساعات کارکرد واقعی',
        stopHours: 'ساعات توقف',
        stopReason: 'علت توقف',
      },
    },
    {
      key: 'dispatchData',
      sheet: 'dispatch',
      sample: {
        dateKey: todayStr,
        bulkCementTon: 1400,
        baggedCementTon: 950,
        siloStockTon: 18200,
      },
      units: {
        dateKey: 'YYYY/MM/DD',
        bulkCementTon: 'ton',
        baggedCementTon: 'ton',
        siloStockTon: 'ton',
      },
      descs: {
        dateKey: 'تاریخ شمسی تحویل',
        bulkCementTon: 'تحویل سیمان فله',
        baggedCementTon: 'تحویل سیمان پاکتی',
        siloStockTon: 'موجودی کل سیلوها',
      },
    },
  ];

  // اگر داده فعال محلی/عمومی موجود باشد، نام ستون‌های واقعی آن را ترجیح می‌دهیم
  const active = await loadActiveTargetData(target);
  const activeObj = (active.data && typeof active.data === 'object'
    ? active.data
    : {}) as Record<string, any>;

  const sheets: Array<{ name: string; exampleRow: Record<string, string | number | boolean>; headers: string[] }> = [];
  const guideRows: TemplateFieldGuideRow[] = [];
  const sampleJson: Record<string, unknown> = {};

  for (const part of fallbackParts) {
    let exampleRow = { ...part.sample };
    const existingPart = activeObj[part.key];
    if (existingPart && typeof existingPart === 'object') {
      const firstPeriod = Object.values(existingPart).find(
        (v: any) => v && typeof v === 'object' && Array.isArray(v.days) && v.days.length > 0
      ) as { days: Record<string, unknown>[] } | undefined;
      if (firstPeriod?.days?.[0] && typeof firstPeriod.days[0] === 'object') {
        const flat = flattenForSingleRow(firstPeriod.days[0], '', 0, 2);
        if (Object.keys(flat).length > 0) {
          exampleRow = flat;
        }
      }
    }

    const headers = Object.keys(exampleRow);
    sheets.push({ name: part.sheet, exampleRow, headers });
    sampleJson[part.key] = {
      [periodKey]: {
        year: today.year,
        month: today.month,
        monthName,
        days: [exampleRow],
      },
    };

    for (const h of headers) {
      guideRows.push({
        key: h,
        sheetName: part.sheet,
        typeLabel: typeToPersian(typeof exampleRow[h]),
        unit: part.units[h] || '—',
        exampleValue: String(exampleRow[h] ?? ''),
        description: part.descs[h] || `ستون ${h} در شیت ${part.sheet}`,
      });
    }
  }

  return { sheets, guideRows, sampleJson };
}

/**
 * تولید و دانلود محلی قالب نمونه (Excel / CSV / JSON) بدون نیاز به اینترنت
 */
export async function downloadTargetTemplate(params: {
  target: DataHubTargetDescriptor;
  format: TemplateFileFormat;
  schemaRegistry: SchemaRegistryPayload | null;
}): Promise<{ ok: boolean; fileName?: string; error?: string }> {
  const { target, format, schemaRegistry } = params;
  const safeBase = sanitizeFileName(`template_${target.key}`, 'enms_template');

  try {
    if (target.importMode === 'cement-excel-bundle') {
      const { sheets, guideRows, sampleJson } = await buildBundleSheetsAndGuide(target);

      if (format === 'json') {
        const fileName = `${safeBase}.json`;
        exportPayloadAsJson(sampleJson, safeBase);
        return { ok: true, fileName };
      }

      if (format === 'csv') {
        const first = sheets[0];
        const guideRow: Record<string, string> = {};
        for (const h of first.headers) {
          const g = guideRows.find((r) => r.sheetName === first.name && r.key === h);
          guideRow[h] = g ? `[${g.typeLabel}${g.unit !== '—' ? ` | ${g.unit}` : ''}] ${g.description}` : '';
        }
        const csv = buildCsvContent(first.headers, first.exampleRow, guideRow);
        const fileName = `${safeBase}_${first.name}.csv`;
        triggerTextDownload(csv, fileName, 'text/csv;charset=utf-8;');
        return { ok: true, fileName };
      }

      // XLSX: ۴ شیت داده + ۱ شیت راهنمای ستون‌ها و واحدها
      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] };
      const used = new Set<string>();

      for (const s of sheets) {
        const ws = XLSX.utils.json_to_sheet([s.exampleRow], { header: s.headers });
        ws['!cols'] = s.headers.map((h) => ({ wch: Math.max(16, h.length + 6) }));
        XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(s.name, used));
      }

      const guideSheetRows = guideRows.map((g) => ({
        'نام شیت': g.sheetName,
        'نام ستون (فیلد)': g.key,
        'نوع داده': g.typeLabel,
        واحد: g.unit,
        'مثال نمونه': g.exampleValue,
        توضیحات: g.description,
      }));
      guideSheetRows.push({
        'نام شیت': 'راهنما',
        'نام ستون (فیلد)': 'توجه مهم',
        'نوع داده': '—',
        واحد: '—',
        'مثال نمونه': '—',
        توضیحات: FIXED_FORMAT_NOTE,
      });

      const guideWs = XLSX.utils.json_to_sheet(guideSheetRows);
      guideWs['!cols'] = [
        { wch: 14 },
        { wch: 24 },
        { wch: 14 },
        { wch: 14 },
        { wch: 22 },
        { wch: 46 },
      ];
      XLSX.utils.book_append_sheet(wb, guideWs, sanitizeSheetName('راهنمای ستون‌ها', used));

      const fileName = `${safeBase}.xlsx`;
      XLSX.writeFile(wb, fileName);
      return { ok: true, fileName };
    }

    // مسیرهای تکی (json-array, period-log-map, json-object)
    const [fields, active] = await Promise.all([
      loadTargetFieldOptions(target, schemaRegistry),
      loadActiveTargetData(target),
    ]);

    const firstSample = extractFirstSampleRow(active.data, target);
    const flatSample = firstSample ? flattenForSingleRow(firstSample, '', 0, 2) : null;

    const exampleRow: Record<string, string | number | boolean> = {};
    const guideRows: TemplateFieldGuideRow[] = [];

    if (fields.length > 0) {
      for (const f of fields) {
        const fromSample = flatSample && f.key in flatSample ? flatSample[f.key] : undefined;
        const val = fromSample !== undefined && fromSample !== '' ? fromSample : buildFallbackValue(f);
        const cellVal =
          typeof val === 'number' || typeof val === 'boolean' || typeof val === 'string'
            ? val
            : JSON.stringify(val);
        exampleRow[f.key] = cellVal;
        guideRows.push({
          key: f.key,
          sheetName: 'data',
          typeLabel: typeToPersian(f.type || typeof cellVal),
          unit: f.unit || '—',
          exampleValue: String(cellVal ?? ''),
          description: f.description || `فیلد ${f.key}`,
        });
      }
    } else if (flatSample && Object.keys(flatSample).length > 0) {
      for (const [k, v] of Object.entries(flatSample)) {
        exampleRow[k] = v;
        guideRows.push({
          key: k,
          sheetName: 'data',
          typeLabel: typeToPersian(typeof v),
          unit: '—',
          exampleValue: String(v ?? ''),
          description: `فیلد ${k}`,
        });
      }
    } else {
      const todayStr = formatJalaliToString(getTodayJalali());
      exampleRow.dateKey = todayStr;
      exampleRow.value = 0;
      exampleRow.notes = 'نمونه';
      guideRows.push(
        {
          key: 'dateKey',
          sheetName: 'data',
          typeLabel: 'متنی',
          unit: 'YYYY/MM/DD',
          exampleValue: todayStr,
          description: 'تاریخ شمسی رکورد',
        },
        {
          key: 'value',
          sheetName: 'data',
          typeLabel: 'عددی',
          unit: '—',
          exampleValue: '0',
          description: 'مقدار شاخص',
        },
        {
          key: 'notes',
          sheetName: 'data',
          typeLabel: 'متنی',
          unit: '—',
          exampleValue: 'نمونه',
          description: 'توضیحات اختیاری',
        }
      );
    }

    const headers = Object.keys(exampleRow);

    if (format === 'json') {
      let jsonPayload: unknown;
      if (target.importMode === 'json-array') {
        jsonPayload = [exampleRow];
      } else if (target.importMode === 'period-log-map') {
        const today = getTodayJalali();
        const pk = getCurrentPeriodKey();
        jsonPayload = {
          [pk]: {
            year: today.year,
            month: today.month,
            monthName: getJalaliMonthName(today.month),
            days: [exampleRow],
          },
        };
      } else {
        jsonPayload = firstSample ? firstSample : exampleRow;
      }
      const fileName = `${safeBase}.json`;
      exportPayloadAsJson(jsonPayload, safeBase);
      return { ok: true, fileName };
    }

    if (format === 'csv') {
      const guideRow: Record<string, string> = {};
      for (const h of headers) {
        const g = guideRows.find((r) => r.key === h);
        guideRow[h] = g ? `[${g.typeLabel}${g.unit !== '—' ? ` | ${g.unit}` : ''}] ${g.description}` : '';
      }
      const csv = buildCsvContent(headers, exampleRow, guideRow);
      const fileName = `${safeBase}.csv`;
      triggerTextDownload(csv, fileName, 'text/csv;charset=utf-8;');
      return { ok: true, fileName };
    }

    // XLSX
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    const used = new Set<string>();

    const dataWs = XLSX.utils.json_to_sheet([exampleRow], { header: headers });
    dataWs['!cols'] = headers.map((h) => ({ wch: Math.max(16, h.length + 6) }));
    XLSX.utils.book_append_sheet(wb, dataWs, sanitizeSheetName(target.key.replace(/^(core|mod|ops|config)-/, ''), used));

    const guideSheetRows = guideRows.map((g) => ({
      'نام ستون (فیلد)': g.key,
      'نوع داده': g.typeLabel,
      واحد: g.unit,
      'مثال نمونه': g.exampleValue,
      توضیحات: g.description,
    }));
    guideSheetRows.push({
      'نام ستون (فیلد)': 'توجه مهم',
      'نوع داده': '—',
      واحد: '—',
      'مثال نمونه': '—',
      توضیحات: FIXED_FORMAT_NOTE,
    });
    const guideWs = XLSX.utils.json_to_sheet(guideSheetRows);
    guideWs['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 14 }, { wch: 22 }, { wch: 48 }];
    XLSX.utils.book_append_sheet(wb, guideWs, sanitizeSheetName('راهنمای ستون‌ها', used));

    const fileName = `${safeBase}.xlsx`;
    XLSX.writeFile(wb, fileName);
    return { ok: true, fileName };
  } catch (err) {
    return {
      ok: false,
      error: `خطا در تولید قالب نمونه: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
    };
  }
}
