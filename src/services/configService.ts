import { useEffect, useState } from 'react';
import {
  DATA_MANIFEST,
  fetchPublicJson,
  formatDataLoadError,
  getCachedPublicJson,
} from './dataManifest';

export interface BaselinesConfig {
  target_thermal_kcal_kg: number;
  target_electric_kwh_ton: number;
  clinker_depot_min_safe_stock_ton: number;
  daily_dispatch_target_ton: number;
  kiln_availability_target_pct: number;
  tolerance_electric_pct: number;
  tolerance_thermal_pct: number;
  units: {
    electric: string;
    thermal: string;
    gas: string;
    mass: string;
    percent: string;
    power: string;
  };
  critical_alert_thresholds: {
    electric_high_kwh_ton: number;
    thermal_high_kcal_kg: number;
    silo_critical_high_pct: number;
    silo_critical_low_pct: number;
  };
  department_electric_benchmarks: Record<
    string,
    { name: string; benchmark_kwh_ton: number; share_pct: number }
  >;
}

/**
 * واکشی سخت‌گیرانه فایل JSON از پوشه public/
 * هیچ مقدار هاردکد/ساختگی به‌صورت خاموش جایگزین نمی‌شود؛ در صورت خطا استثناء همراه با نام فایل پرتاب می‌شود.
 */
export async function safeFetchPublicJson<T>(
  url: string,
  options?: { storageKey?: string; forceRefresh?: boolean; validate?: (data: unknown) => boolean }
): Promise<T> {
  const { storageKey, forceRefresh = false, validate } = options || {};
  const parsed = await fetchPublicJson<T>(url, { forceRefresh, validate });
  if (storageKey && typeof window !== 'undefined') {
    try {
      localStorage.setItem(storageKey, JSON.stringify(parsed));
    } catch {
      // ignore quota error
    }
  }
  return parsed;
}

export function loadBaselinesConfig(forceRefresh = false): Promise<BaselinesConfig> {
  return fetchPublicJson<BaselinesConfig>(DATA_MANIFEST.config.baselines, {
    forceRefresh,
    validate: (data) =>
      Boolean(
        data &&
          typeof data === 'object' &&
          typeof (data as BaselinesConfig).target_electric_kwh_ton === 'number' &&
          typeof (data as BaselinesConfig).target_thermal_kcal_kg === 'number'
      ),
  });
}

export interface UseBaselinesConfigResult {
  baselines: BaselinesConfig | null;
  isLoading: boolean;
  error: string | null;
  reload: () => void;
}

export function useBaselinesConfig(): UseBaselinesConfigResult {
  const cached = getCachedPublicJson<BaselinesConfig>(DATA_MANIFEST.config.baselines) ?? null;
  const [baselines, setBaselines] = useState<BaselinesConfig | null>(cached);
  const [isLoading, setIsLoading] = useState<boolean>(!cached);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    const force = reloadTick > 0;
    setIsLoading(!getCachedPublicJson<BaselinesConfig>(DATA_MANIFEST.config.baselines) || force);
    setError(null);

    loadBaselinesConfig(force)
      .then((data) => {
        if (mounted) {
          setBaselines(data);
        }
      })
      .catch((err) => {
        if (mounted) {
          setBaselines(null);
          setError(formatDataLoadError(DATA_MANIFEST.config.baselines, err));
        }
      })
      .finally(() => {
        if (mounted) {
          setIsLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [reloadTick]);

  return {
    baselines,
    isLoading,
    error,
    reload: () => setReloadTick((prev) => prev + 1),
  };
}
