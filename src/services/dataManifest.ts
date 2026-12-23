/**
 * مانیفست متمرکز مسیرهای JSON استاندارد در پوشه public/
 * تمام تنظیمات و داده‌های زمان اجرای داشبورد باید صرفاً از طریق این مسیرها و با fetch خوانده شوند.
 */

export const DATA_MANIFEST = {
  schemaRegistry: '/data/schema-registry.json',

  config: {
    baselines: '/config/baselines.json',
    headerKpis: '/config/headerKpiConfig.json',
  },

  coreDatasets: {
    'enpi-performance': '/data/enpi-performance.json',
    'electrical-energy': '/data/electrical-energy.json',
    'production-operations': '/data/production-operations.json',
    'dispatch-sales': '/data/dispatch-sales.json',
    'inventory-silos': '/data/inventory-silos.json',
    /** @deprecated استفاده نمی‌شود؛ از organizationContext.context در 02-organization-context/ استفاده کنید */
    'organization-context': '/data/organization-context.json',
    /** @deprecated جایگزین‌شده با energyReview.seuInventory و energyReview.actionPlans */
    'seu-registry': '/data/seu-registry.json',
  },

  operationsLogs: {
    productionReport: '/data/02-5-operations/daily-production-report.json',
    energyConsumption: '/data/03-energy-review/energy-consumption-log.json',
    departmentStops: '/data/02-5-operations/department-stops-log.json',
    cementDispatch: '/data/02-5-operations/cement-dispatch-log.json',
  },

  organizationContext: {
    profile: '/data/02-organization-context/profile.json',
    context: '/data/02-organization-context/organization-context.json',
    stakeholders: '/data/02-organization-context/stakeholders.json',
    legalRequirements: '/data/02-organization-context/legal-requirements.json',
    energyPolicy: '/data/02-organization-context/energy-policy.json',
    strategiesBsc: '/data/02-organization-context/strategies-bsc.json',
    boundaryMatrix: '/data/02-organization-context/boundary-matrix.json',
  },

  energyReview: {
    advanced: '/data/03-energy-review/energy-review-advanced.json',
    departmentsEquipment: '/data/03-energy-review/departments-equipment.json',
    seuInventory: '/data/03-energy-review/seu-inventory.json',
    actionPlans: '/data/03-energy-review/action-plans.json',
    relevantVariables: '/data/03-energy-review/relevant-variables.json',
    equipmentBenchmarks: '/data/03-energy-review/equipment-benchmarks.json',
    efficiencyKpisConfig: '/data/03-energy-review/efficiency-kpis-config.json',
    energyFlowData: '/data/03-energy-review/energy-flow-data.json',
    cementDepartmentsCatalog: '/data/03-energy-review/cement-departments-catalog.json',
  },

  energyPerformance: {
    enpiConfig: '/data/04-energy-performance/enpi-config.json',
  },

  committee: {
    charter: '/data/05-energy-committee/committee-charter.json',
    members: '/data/05-energy-committee/committee-members.json',
    meetingMinutes: '/data/05-energy-committee/meeting-minutes.json',
    actionItems: '/data/05-energy-committee/action-items.json',
  },

  objectivesProjects: {
    energyProjects: '/data/06-energy-objectives-projects/energy-projects.json',
  },

  calendar: {
    holidays: '/data/calendar/holidaysData.json',
  },
} as const;

export type ManifestDatasetKey = keyof typeof DATA_MANIFEST.coreDatasets;

export class DataLoadError extends Error {
  public readonly filePath: string;
  public readonly status?: number;

  constructor(filePath: string, message: string, status?: number) {
    super(message);
    this.name = 'DataLoadError';
    this.filePath = filePath;
    this.status = status;
  }
}

export function formatDataLoadError(filePath: string, error: unknown): string {
  if (error instanceof DataLoadError) {
    return error.message;
  }
  const detail = error instanceof Error ? error.message : String(error || 'خطای ناشناخته');
  return `خطا در بارگذاری فایل ${filePath}: ${detail}`;
}

const memoryCache = new Map<string, unknown>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function getCachedPublicJson<T>(url: string): T | undefined {
  return memoryCache.get(url) as T | undefined;
}

export function clearPublicJsonCache(url?: string): void {
  if (url) {
    memoryCache.delete(url);
    inflightRequests.delete(url);
    return;
  }
  memoryCache.clear();
  inflightRequests.clear();
}

export interface FetchPublicJsonOptions {
  forceRefresh?: boolean;
  /** اختیاری: اعتبارسنجی ساختار داده پس از parse شدن JSON */
  validate?: (data: unknown) => boolean;
}

/**
 * واکشی سخت‌گیرانه فایل JSON از پوشه public/
 * در صورت نبود فایل، خطای HTTP، پاسخ غیر-JSON (مثل HTML) یا خطای ساختار،
 * به جای جایگزینی خاموش داده ساختگی، DataLoadError همراه با نام دقیق فایل پرتاب می‌کند.
 */
export async function fetchPublicJson<T>(
  url: string,
  options?: FetchPublicJsonOptions
): Promise<T> {
  const { forceRefresh = false, validate } = options || {};

  if (!forceRefresh && memoryCache.has(url)) {
    return memoryCache.get(url) as T;
  }

  if (!forceRefresh && inflightRequests.has(url)) {
    return inflightRequests.get(url) as Promise<T>;
  }

  const requestPromise = (async (): Promise<T> => {
    if (typeof fetch === 'undefined') {
      throw new DataLoadError(
        url,
        `امکان خواندن فایل ${url} در این محیط وجود ندارد (fetch در دسترس نیست).`
      );
    }

    const fetchUrl = forceRefresh
      ? `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`
      : url;

    let res: Response;
    try {
      res = await fetch(fetchUrl);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'خطای ارتباط شبکه';
      throw new DataLoadError(url, `خطای شبکه در دریافت فایل ${url}: ${detail}`);
    }

    if (!res.ok) {
      throw new DataLoadError(
        url,
        `فایل ${url} بارگذاری نشد (کد وضعیت HTTP ${res.status}).`,
        res.status
      );
    }

    const text = (await res.text()).trim();
    if (!text) {
      throw new DataLoadError(url, `فایل ${url} خالی است و داده معتبری ندارد.`);
    }
    if (text.startsWith('<')) {
      throw new DataLoadError(
        url,
        `فایل ${url} یافت نشد یا پاسخ سرور به جای JSON، صفحه HTML بود.`
      );
    }
    if (text.includes('Rate exceeded')) {
      throw new DataLoadError(
        url,
        `دریافت فایل ${url} به دلیل محدودیت نرخ درخواست سرور ناموفق بود.`
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'فرمت JSON نامعتبر';
      throw new DataLoadError(url, `ساختار JSON در فایل ${url} نامعتبر است: ${detail}`);
    }

    if (validate && !validate(parsed)) {
      throw new DataLoadError(url, `ساختار داده در فایل ${url} با فرمت مورد انتظار سازگار نیست.`);
    }

    memoryCache.set(url, parsed);
    return parsed as T;
  })().finally(() => {
    inflightRequests.delete(url);
  });

  inflightRequests.set(url, requestPromise);
  return requestPromise;
}
