import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  JalaliSeasonId,
  PeriodDataCoverage,
  PeriodMode,
  formatPeriodDisplayLabel,
  getPeriodKeysForSelection,
  getSeasonForMonth,
  parsePeriodKey,
  sortPeriodKeys,
  stepPeriodKey,
} from '../services/calendar';
import { DATA_MANIFEST, fetchPublicJson } from '../services/dataManifest';
import { safeJsonParse } from '../utils/securityUtils';

export interface PeriodContextValue {
  mode: PeriodMode;
  selectedMonthKey: string;
  selectedSeasonYear: string;
  selectedSeason: JalaliSeasonId;
  selectedYear: string;
  availableMonthKeys: string[];
  availableYears: string[];
  periodCoverage: Record<string, PeriodDataCoverage>;
  monthNameOverrides: Record<string, string>;
  latestValidPeriod: string;
  activePeriodLabel: string;
  activeCalendarKeys: string[];
  canStepPrev: boolean;
  canStepNext: boolean;
  isSyncing: boolean;
  setMode: (mode: PeriodMode) => void;
  selectMonthly: (periodKey: string) => void;
  selectSeasonal: (year: string, seasonId: JalaliSeasonId | string) => void;
  selectYearly: (year: string) => void;
  stepPrev: () => void;
  stepNext: () => void;
  jumpToLatest: () => void;
  registerPeriodMaps: (maps: Array<Record<string, any>>) => void;
  syncUploadedPeriod: (monthKey: string, monthName?: string, recordCount?: number) => void;
  refreshPeriods: (force?: boolean) => Promise<void>;
}

const PeriodContext = createContext<PeriodContextValue | undefined>(undefined);

function extractCoverageFromMaps(
  maps: Array<Record<string, any>>
): {
  coverage: Record<string, PeriodDataCoverage>;
  monthNames: Record<string, string>;
} {
  const coverage: Record<string, PeriodDataCoverage> = {};
  const monthNames: Record<string, string> = {};

  for (const map of maps) {
    if (!map || typeof map !== 'object' || Array.isArray(map)) continue;
    for (const [key, entry] of Object.entries(map)) {
      const parsed = parsePeriodKey(key);
      if (!parsed) continue;
      const canonical = parsed.key;
      const rawDays = Array.isArray(entry?.days)
        ? entry.days
        : Array.isArray(entry?.dailyRecords)
        ? entry.dailyRecords
        : [];
      const dayCount = rawDays.length;
      const existing = coverage[canonical];
      const maxCount = Math.max(existing?.recordCount || 0, dayCount);
      coverage[canonical] = {
        recordCount: maxCount,
        hasData: maxCount > 0 || Boolean(existing?.hasData),
      };
      if (typeof entry?.monthName === 'string' && entry.monthName.trim()) {
        monthNames[canonical] = entry.monthName.trim();
      }
    }
  }

  return { coverage, monthNames };
}

function readLocalLogMap(storageKey: string): Record<string, any> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = safeJsonParse<Record<string, any>>(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    localStorage.removeItem(storageKey);
  }
  return null;
}

export const PeriodProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<PeriodMode>('monthly');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('');
  const [selectedSeasonYear, setSelectedSeasonYear] = useState<string>('');
  const [selectedSeason, setSelectedSeason] = useState<JalaliSeasonId>('summer');
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [periodCoverage, setPeriodCoverage] = useState<Record<string, PeriodDataCoverage>>({});
  const [monthNameOverrides, setMonthNameOverrides] = useState<Record<string, string>>({});
  const [isSyncing, setIsSyncing] = useState<boolean>(true);

  const mergeExtracted = useCallback(
    (maps: Array<Record<string, any>>, initializeSelection = false) => {
      const { coverage, monthNames } = extractCoverageFromMaps(maps);
      const incomingKeys = sortPeriodKeys(Object.keys(coverage));
      if (incomingKeys.length === 0) return;

      setPeriodCoverage((prev) => {
        const next: Record<string, PeriodDataCoverage> = { ...prev };
        for (const [k, v] of Object.entries(coverage)) {
          const prevEntry = next[k];
          const count = Math.max(prevEntry?.recordCount || 0, v.recordCount);
          next[k] = {
            recordCount: count,
            hasData: count > 0 || Boolean(prevEntry?.hasData) || v.hasData,
          };
        }
        return next;
      });

      setMonthNameOverrides((prev) => ({ ...prev, ...monthNames }));

      if (initializeSelection) {
        const validKeys = incomingKeys.filter((k) => coverage[k]?.hasData);
        const latest =
          validKeys.length > 0
            ? validKeys[validKeys.length - 1]
            : incomingKeys[incomingKeys.length - 1];
        const parsed = parsePeriodKey(latest);
        if (parsed) {
          setSelectedMonthKey((curr) => (curr ? curr : latest));
          setSelectedSeasonYear((curr) => (curr ? curr : parsed.yearStr));
          setSelectedYear((curr) => (curr ? curr : parsed.yearStr));
          setSelectedSeason((curr) =>
            curr ? curr : getSeasonForMonth(parsed.month).id
          );
        }
      }
    },
    []
  );

  const refreshPeriods = useCallback(
    async (force = false) => {
      setIsSyncing(true);
      try {
        const sources: Array<{ storageKey: string; path: string }> = [
          { storageKey: 'cement_production_logs', path: DATA_MANIFEST.operationsLogs.productionReport },
          { storageKey: 'cement_energy_logs', path: DATA_MANIFEST.operationsLogs.energyConsumption },
          { storageKey: 'cement_dispatch_logs', path: DATA_MANIFEST.operationsLogs.cementDispatch },
          { storageKey: 'cement_stops_logs', path: DATA_MANIFEST.operationsLogs.departmentStops },
        ];

        const maps = await Promise.all(
          sources.map(async ({ storageKey, path }) => {
            if (!force) {
              const cached = readLocalLogMap(storageKey);
              if (cached && Object.keys(cached).length > 0) return cached;
            }
            try {
              return await fetchPublicJson<Record<string, any>>(path, {
                forceRefresh: force,
                validate: (d) => Boolean(d && typeof d === 'object' && !Array.isArray(d)),
              });
            } catch {
              return {};
            }
          })
        );

        mergeExtracted(maps, true);
      } finally {
        setIsSyncing(false);
      }
    },
    [mergeExtracted]
  );

  useEffect(() => {
    void refreshPeriods(false);
  }, [refreshPeriods]);

  const availableMonthKeys = useMemo(
    () => sortPeriodKeys(Object.keys(periodCoverage)),
    [periodCoverage]
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    availableMonthKeys.forEach((key) => {
      const parsed = parsePeriodKey(key);
      if (parsed) years.add(parsed.yearStr);
    });
    return Array.from(years).sort();
  }, [availableMonthKeys]);

  const latestValidPeriod = useMemo(() => {
    const valid = availableMonthKeys.filter((k) => periodCoverage[k]?.hasData);
    if (valid.length > 0) return valid[valid.length - 1];
    return availableMonthKeys[availableMonthKeys.length - 1] || '';
  }, [availableMonthKeys, periodCoverage]);

  // اطمینان از همگامی انتخاب اولیه با کلیدهای واقعی موجود
  useEffect(() => {
    if (availableMonthKeys.length === 0) return;
    if (!selectedMonthKey) {
      const target = latestValidPeriod || availableMonthKeys[availableMonthKeys.length - 1];
      const parsed = parsePeriodKey(target);
      setSelectedMonthKey(target);
      if (parsed) {
        if (!selectedSeasonYear) setSelectedSeasonYear(parsed.yearStr);
        if (!selectedYear) setSelectedYear(parsed.yearStr);
        setSelectedSeason(getSeasonForMonth(parsed.month).id);
      }
    }
  }, [availableMonthKeys, latestValidPeriod, selectedMonthKey, selectedSeasonYear, selectedYear]);

  const selectMonthly = useCallback((periodKey: string) => {
    const parsed = parsePeriodKey(periodKey);
    const canonical = parsed?.key || periodKey;
    setSelectedMonthKey(canonical);
    setMode('monthly');
    if (parsed) {
      setSelectedSeasonYear(parsed.yearStr);
      setSelectedYear(parsed.yearStr);
      setSelectedSeason(getSeasonForMonth(parsed.month).id);
    }
  }, []);

  const selectSeasonal = useCallback((year: string, seasonId: JalaliSeasonId | string) => {
    setSelectedSeasonYear(year);
    setSelectedYear(year);
    setSelectedSeason(seasonId as JalaliSeasonId);
    setMode('seasonal');
  }, []);

  const selectYearly = useCallback((year: string) => {
    setSelectedYear(year);
    setSelectedSeasonYear(year);
    setMode('yearly');
  }, []);

  const jumpToLatest = useCallback(() => {
    if (latestValidPeriod) selectMonthly(latestValidPeriod);
  }, [latestValidPeriod, selectMonthly]);

  const stepPeriod = useCallback(
    (delta: -1 | 1) => {
      if (mode === 'monthly') {
        const nextKey = stepPeriodKey(selectedMonthKey, availableMonthKeys, delta);
        if (nextKey) selectMonthly(nextKey);
        return;
      }
      if (mode === 'seasonal') {
        const seasonsOrder: JalaliSeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
        const currentSeasonIdx = seasonsOrder.indexOf(selectedSeason);
        const currentYearNum = parseInt(selectedSeasonYear, 10);
        if (!Number.isFinite(currentYearNum)) return;
        const total = currentYearNum * 4 + currentSeasonIdx + delta;
        const nextYear = String(Math.floor(total / 4));
        const nextSeason = seasonsOrder[((total % 4) + 4) % 4];
        if (availableYears.includes(nextYear)) {
          selectSeasonal(nextYear, nextSeason);
        }
        return;
      }
      const yrIdx = availableYears.indexOf(selectedYear);
      const nextYr = availableYears[yrIdx + delta];
      if (nextYr) selectYearly(nextYr);
    },
    [
      mode,
      selectedMonthKey,
      availableMonthKeys,
      selectedSeason,
      selectedSeasonYear,
      availableYears,
      selectedYear,
      selectMonthly,
      selectSeasonal,
      selectYearly,
    ]
  );

  const canStepPrev = useMemo(() => {
    if (mode === 'monthly') {
      return Boolean(stepPeriodKey(selectedMonthKey, availableMonthKeys, -1));
    }
    if (mode === 'seasonal') {
      const seasonsOrder: JalaliSeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
      const currentSeasonIdx = seasonsOrder.indexOf(selectedSeason);
      const currentYearNum = parseInt(selectedSeasonYear, 10);
      if (!Number.isFinite(currentYearNum)) return false;
      const total = currentYearNum * 4 + currentSeasonIdx - 1;
      const prevYear = String(Math.floor(total / 4));
      return availableYears.includes(prevYear);
    }
    return availableYears.indexOf(selectedYear) > 0;
  }, [mode, selectedMonthKey, availableMonthKeys, selectedSeason, selectedSeasonYear, availableYears, selectedYear]);

  const canStepNext = useMemo(() => {
    if (mode === 'monthly') {
      return Boolean(stepPeriodKey(selectedMonthKey, availableMonthKeys, 1));
    }
    if (mode === 'seasonal') {
      const seasonsOrder: JalaliSeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
      const currentSeasonIdx = seasonsOrder.indexOf(selectedSeason);
      const currentYearNum = parseInt(selectedSeasonYear, 10);
      if (!Number.isFinite(currentYearNum)) return false;
      const total = currentYearNum * 4 + currentSeasonIdx + 1;
      const nextYear = String(Math.floor(total / 4));
      return availableYears.includes(nextYear);
    }
    const yrIdx = availableYears.indexOf(selectedYear);
    return yrIdx >= 0 && yrIdx < availableYears.length - 1;
  }, [mode, selectedMonthKey, availableMonthKeys, selectedSeason, selectedSeasonYear, availableYears, selectedYear]);

  const registerPeriodMaps = useCallback(
    (maps: Array<Record<string, any>>) => {
      mergeExtracted(maps, false);
    },
    [mergeExtracted]
  );

  const syncUploadedPeriod = useCallback(
    (monthKey: string, monthName?: string, recordCount = 30) => {
      const parsed = parsePeriodKey(monthKey);
      const canonical = parsed?.key || monthKey;
      setPeriodCoverage((prev) => ({
        ...prev,
        [canonical]: {
          recordCount: Math.max(prev[canonical]?.recordCount || 0, recordCount),
          hasData: true,
        },
      }));
      if (monthName) {
        setMonthNameOverrides((prev) => ({ ...prev, [canonical]: monthName }));
      }
      selectMonthly(canonical);
    },
    [selectMonthly]
  );

  const activePeriodLabel = useMemo(
    () =>
      formatPeriodDisplayLabel(
        mode,
        {
          monthKey: selectedMonthKey,
          monthNameOverride: monthNameOverrides[selectedMonthKey],
          seasonYear: selectedSeasonYear,
          seasonId: selectedSeason,
          year: selectedYear,
          totalMonths: availableMonthKeys.length,
        },
        { persianDigits: true }
      ),
    [
      mode,
      selectedMonthKey,
      monthNameOverrides,
      selectedSeasonYear,
      selectedSeason,
      selectedYear,
      availableMonthKeys.length,
    ]
  );

  const activeCalendarKeys = useMemo(
    () =>
      getPeriodKeysForSelection(mode, {
        monthKey: selectedMonthKey,
        seasonYear: selectedSeasonYear,
        seasonId: selectedSeason,
        year: selectedYear,
      }),
    [mode, selectedMonthKey, selectedSeasonYear, selectedSeason, selectedYear]
  );

  const value = useMemo<PeriodContextValue>(
    () => ({
      mode,
      selectedMonthKey,
      selectedSeasonYear,
      selectedSeason,
      selectedYear,
      availableMonthKeys,
      availableYears,
      periodCoverage,
      monthNameOverrides,
      latestValidPeriod,
      activePeriodLabel,
      activeCalendarKeys,
      canStepPrev,
      canStepNext,
      isSyncing,
      setMode,
      selectMonthly,
      selectSeasonal,
      selectYearly,
      stepPrev: () => stepPeriod(-1),
      stepNext: () => stepPeriod(1),
      jumpToLatest,
      registerPeriodMaps,
      syncUploadedPeriod,
      refreshPeriods,
    }),
    [
      mode,
      selectedMonthKey,
      selectedSeasonYear,
      selectedSeason,
      selectedYear,
      availableMonthKeys,
      availableYears,
      periodCoverage,
      monthNameOverrides,
      latestValidPeriod,
      activePeriodLabel,
      activeCalendarKeys,
      canStepPrev,
      canStepNext,
      isSyncing,
      selectMonthly,
      selectSeasonal,
      selectYearly,
      stepPeriod,
      jumpToLatest,
      registerPeriodMaps,
      syncUploadedPeriod,
      refreshPeriods,
    ]
  );

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
};

export function usePeriod(): PeriodContextValue {
  const ctx = useContext(PeriodContext);
  if (!ctx) {
    throw new Error('usePeriod must be used within a PeriodProvider');
  }
  return ctx;
}
