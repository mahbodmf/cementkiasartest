import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  DatasetId,
  SchemaRegistry,
  FilterState,
  EnergyPerformanceEnPI,
} from '../types';
import { toPersianDigits } from '../utils/persianUtils';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
  clearPublicJsonCache,
} from '../services/dataManifest';

export interface DataContextErrorItem {
  id: string;
  filePath: string;
  message: string;
}

const CORE_PRELOAD_DATASETS: DatasetId[] = [
  'enpi-performance',
  'electrical-energy',
  'production-operations',
  'dispatch-sales',
  'inventory-silos',
];

const ALL_DATASET_IDS: DatasetId[] = [
  'enpi-performance',
  'electrical-energy',
  'production-operations',
  'dispatch-sales',
  'inventory-silos',
  'organization-context',
  'seu-registry',
];

interface DataContextType {
  schemaRegistry: SchemaRegistry | null;
  loadingRegistry: boolean;
  registryError: string | null;
  errors: Partial<Record<DatasetId, string>>;
  dataErrors: DataContextErrorItem[];
  loadDataset: (id: DatasetId, forceRefresh?: boolean) => Promise<any>;
  loadMultipleDatasets: (ids: DatasetId[]) => Promise<void>;
  getDataset: <T = any>(id: DatasetId) => T | null;
  getDatasetError: (id: DatasetId) => string | null;
  getFilteredData: <T = any>(id: DatasetId) => T[];
  isDatasetLoading: (id: DatasetId) => boolean;
  filters: FilterState;
  setFilters: (newFilters: Partial<FilterState>) => void;
  availableYears: number[];
  availableMonths: { value: string; label: string }[];
  refreshData: () => Promise<void>;
  isRefreshing: boolean;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [schemaRegistry, setSchemaRegistry] = useState<SchemaRegistry | null>(null);
  const [loadingRegistry, setLoadingRegistry] = useState(true);
  const [registryError, setRegistryError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<DatasetId, string>>>({});
  const [cache, setCache] = useState<Partial<Record<DatasetId, any>>>({});

  const cacheRef = useRef(cache);
  cacheRef.current = cache;

  const schemaRegistryRef = useRef<SchemaRegistry | null>(schemaRegistry);
  schemaRegistryRef.current = schemaRegistry;

  const fetchedFromServerRef = useRef<Set<DatasetId>>(new Set());

  const [loadingStates, setLoadingStates] = useState<Partial<Record<DatasetId, boolean>>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);

  const resolveDatasetPath = useCallback((id: DatasetId, registry?: SchemaRegistry | null): string => {
    const activeRegistry = registry ?? schemaRegistryRef.current;
    return activeRegistry?.datasets?.[id]?.filePath || DATA_MANIFEST.coreDatasets[id];
  }, []);

  // بارگذاری سخت‌گیرانه هر دیتاست از مسیر استاندارد public/data/ بر اساس مانیفست و schema-registry.json
  const loadDataset = useCallback(
    async (id: DatasetId, forceRefresh = false): Promise<any> => {
      if (!forceRefresh && fetchedFromServerRef.current.has(id) && cacheRef.current[id] !== undefined) {
        return cacheRef.current[id];
      }

      const filePath = resolveDatasetPath(id);
      setLoadingStates((prev) => ({ ...prev, [id]: true }));
      try {
        const data = await fetchPublicJson<any>(filePath, { forceRefresh });
        fetchedFromServerRef.current.add(id);
        setCache((prev) => ({ ...prev, [id]: data }));
        setErrors((prev) => {
          if (!prev[id]) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        return data;
      } catch (err) {
        const msg = formatDataLoadError(filePath, err);
        setErrors((prev) => ({ ...prev, [id]: msg }));
        setCache((prev) => {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        fetchedFromServerRef.current.delete(id);
        return null;
      } finally {
        setLoadingStates((prev) => ({ ...prev, [id]: false }));
      }
    },
    [resolveDatasetPath]
  );

  // بارگذاری رجیستری مرکزی اسکیماها و پیش‌بارگذاری دیتاست‌های پایه از public/data/
  const bootstrapData = useCallback(
    async (forceRefresh = false) => {
      setLoadingRegistry(true);
      setRegistryError(null);
      let loadedRegistry: SchemaRegistry | null = null;

      try {
        loadedRegistry = await fetchPublicJson<SchemaRegistry>(DATA_MANIFEST.schemaRegistry, {
          forceRefresh,
          validate: (d) => Boolean(d && typeof d === 'object' && 'datasets' in (d as object)),
        });
        schemaRegistryRef.current = loadedRegistry;
        setSchemaRegistry(loadedRegistry);
      } catch (err) {
        setSchemaRegistry(null);
        setRegistryError(formatDataLoadError(DATA_MANIFEST.schemaRegistry, err));
      }

      const nextCache: Partial<Record<DatasetId, any>> = {};
      const nextErrors: Partial<Record<DatasetId, string>> = {};

      await Promise.all(
        CORE_PRELOAD_DATASETS.map(async (id) => {
          const filePath = resolveDatasetPath(id, loadedRegistry);
          try {
            const data = await fetchPublicJson<any>(filePath, { forceRefresh });
            nextCache[id] = data;
            fetchedFromServerRef.current.add(id);
          } catch (err) {
            nextErrors[id] = formatDataLoadError(filePath, err);
            fetchedFromServerRef.current.delete(id);
          }
        })
      );

      setCache((prev) => {
        const merged = { ...prev };
        for (const id of CORE_PRELOAD_DATASETS) {
          if (id in nextCache) {
            merged[id] = nextCache[id];
          } else {
            delete merged[id];
          }
        }
        return merged;
      });
      setErrors((prev) => {
        const merged = { ...prev };
        for (const id of CORE_PRELOAD_DATASETS) {
          if (nextErrors[id]) merged[id] = nextErrors[id];
          else delete merged[id];
        }
        return merged;
      });
      setLoadingRegistry(false);
    },
    [resolveDatasetPath]
  );

  useEffect(() => {
    void bootstrapData(false);
  }, [bootstrapData]);

  // محاسبه بازه اولیه تاریخ بر اساس enpi-performance واقعی
  const defaultDates = useMemo(() => {
    const defaultEnpi = cache['enpi-performance'] as EnergyPerformanceEnPI[] | undefined;
    if (Array.isArray(defaultEnpi) && defaultEnpi.length > 0) {
      const allDates = defaultEnpi.map((d) => d.Date).filter(Boolean);
      return {
        start: allDates[0] || '',
        end: allDates[allDates.length - 1] || '',
        all: allDates,
      };
    }
    return { start: '', end: '', all: [] as string[] };
  }, [cache]);

  const [filters, setFiltersState] = useState<FilterState>({
    startDate: '',
    endDate: '',
    selectedYear: 'All',
    selectedMonth: 'All',
  });

  const hasSyncedInitialDates = useRef(false);
  useEffect(() => {
    if (!hasSyncedInitialDates.current && defaultDates.all.length > 0) {
      hasSyncedInitialDates.current = true;
      setFiltersState((prev) => ({
        ...prev,
        startDate: defaultDates.start,
        endDate: defaultDates.end,
      }));
    }
  }, [defaultDates]);

  const loadMultipleDatasets = useCallback(
    async (ids: DatasetId[]): Promise<void> => {
      await Promise.all(ids.map((id) => loadDataset(id)));
    },
    [loadDataset]
  );

  // استخراج مستقیم از حافظه نهان (بدون هیچ fallback ساختگی)
  const getDataset = useCallback(
    <T = any,>(id: DatasetId): T | null => {
      return (cache[id] as T) ?? null;
    },
    [cache]
  );

  const getDatasetError = useCallback(
    (id: DatasetId): string | null => {
      return errors[id] ?? null;
    },
    [errors]
  );

  const getFilteredData = useCallback(
    <T = any,>(id: DatasetId): T[] => {
      const data = getDataset<any[]>(id);
      if (!Array.isArray(data)) {
        return [];
      }

      return data.filter((row: any) => {
        const dateKey = row.dateKey || row.Date;
        const year = row.year || row.Year;
        const month = row.month || row.Month;

        if (filters.selectedYear !== 'All' && String(year) !== filters.selectedYear) {
          return false;
        }
        if (filters.selectedMonth !== 'All' && String(month) !== filters.selectedMonth) {
          return false;
        }
        if (dateKey && filters.startDate && dateKey < filters.startDate) {
          return false;
        }
        if (dateKey && filters.endDate && dateKey > filters.endDate) {
          return false;
        }
        return true;
      }) as T[];
    },
    [getDataset, filters]
  );

  const isDatasetLoading = useCallback(
    (id: DatasetId): boolean => {
      return !!loadingStates[id];
    },
    [loadingStates]
  );

  const setFilters = useCallback((newFilters: Partial<FilterState>) => {
    setFiltersState((prev) => ({ ...prev, ...newFilters }));
  }, []);

  const availableYears = useMemo(() => {
    const enpi = cache['enpi-performance'] as EnergyPerformanceEnPI[] | undefined;
    if (!Array.isArray(enpi)) return [];
    const years = Array.from(new Set(enpi.map((d) => d.Year)));
    return years.sort((a, b) => b - a);
  }, [cache]);

  const availableMonths = useMemo(() => {
    const enpi = cache['enpi-performance'] as EnergyPerformanceEnPI[] | undefined;
    if (!Array.isArray(enpi)) return [];
    const map = new Map<number, string>();
    enpi.forEach((d) => {
      if (!map.has(d.Month)) {
        map.set(d.Month, d.MonthName);
      }
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([num, name]) => ({
        value: String(num),
        label: `${name} (ماه ${toPersianDigits(num)})`,
      }));
  }, [cache]);

  const dataErrors = useMemo<DataContextErrorItem[]>(() => {
    const list: DataContextErrorItem[] = [];
    if (registryError) {
      list.push({
        id: 'schema-registry',
        filePath: DATA_MANIFEST.schemaRegistry,
        message: registryError,
      });
    }
    for (const id of ALL_DATASET_IDS) {
      if (errors[id]) {
        list.push({
          id,
          filePath: resolveDatasetPath(id),
          message: errors[id]!,
        });
      }
    }
    return list;
  }, [registryError, errors, resolveDatasetPath]);

  const refreshData = useCallback(async () => {
    setIsRefreshing(true);
    clearPublicJsonCache();
    try {
      await bootstrapData(true);
      await Promise.all(
        ALL_DATASET_IDS.filter((id) => !CORE_PRELOAD_DATASETS.includes(id)).map((key) =>
          loadDataset(key, true)
        )
      );
    } finally {
      setTimeout(() => setIsRefreshing(false), 300);
    }
  }, [bootstrapData, loadDataset]);

  return (
    <DataContext.Provider
      value={{
        schemaRegistry,
        loadingRegistry,
        registryError,
        errors,
        dataErrors,
        loadDataset,
        loadMultipleDatasets,
        getDataset,
        getDatasetError,
        getFilteredData,
        isDatasetLoading,
        filters,
        setFilters,
        availableYears,
        availableMonths,
        refreshData,
        isRefreshing,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = (): DataContextType => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
