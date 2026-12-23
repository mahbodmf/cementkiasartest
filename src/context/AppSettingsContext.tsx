import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { safeJsonParse } from '../utils/securityUtils';

export type ThemeMode = 'dark' | 'light' | 'high-contrast';
export type AccentColor = 'emerald' | 'blue' | 'amber' | 'purple' | 'cyan';
export type FontFamily = 'Vazirmatn' | 'IRANYekan' | 'Shabnam' | 'system';
export type FontSize = 'compact' | 'normal' | 'large';
export type CornerRadius = 'sharp' | 'balanced' | 'rounded';
export type UserRole = 'manager' | 'operator' | 'auditor';

export interface ShiftTiming {
  start: string;
  end: string;
}

export interface AppSettings {
  theme: ThemeMode;
  accent: AccentColor;
  fontFamily: FontFamily;
  fontSize: FontSize;
  cornerRadius: CornerRadius;
  density: 'compact' | 'comfortable';
  zoomLevel: number;
  industrialSkinId: string;
  soundAlerts: boolean;
  deviationThreshold: number; // درصد انحراف مجاز دیماند/مصرف
  maxDemandKw: number; // سقف دیماند مجاز کارخانه (kW)
  gasCalorificValue: number; // ارزش حرارتی ویژه گاز طبیعی (kcal/Nm³)
  mazutCalorificValue: number; // ارزش حرارتی مازوت سوختی (kcal/lit)
  shift1: ShiftTiming;
  shift2: ShiftTiming;
  shift3: ShiftTiming;
  peakHours: ShiftTiming;
  autoRefreshSec: number;
  auditLockEnabled: boolean;
  userRole: UserRole;
  userName: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'dark',
  accent: 'emerald',
  fontFamily: 'Vazirmatn',
  fontSize: 'normal',
  cornerRadius: 'balanced',
  density: 'comfortable',
  zoomLevel: 100,
  industrialSkinId: 'classic-slate',
  soundAlerts: true,
  deviationThreshold: 5,
  maxDemandKw: 12500,
  gasCalorificValue: 8600,
  mazutCalorificValue: 9600,
  shift1: { start: '07:00', end: '15:00' },
  shift2: { start: '15:00', end: '23:00' },
  shift3: { start: '23:00', end: '07:00' },
  peakHours: { start: '19:00', end: '23:00' },
  autoRefreshSec: 30,
  auditLockEnabled: false,
  userRole: 'manager',
  userName: 'مهندس جابر شریعت‌نژاد (مدیر سیستم EnMS)',
};

const STORAGE_KEY = 'enms_kiasar_app_settings';

interface AppSettingsContextType {
  settings: AppSettings;
  isReadOnly: boolean;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  resetSettings: () => void;
}

const AppSettingsContext = createContext<AppSettingsContextType | undefined>(undefined);

const ALLOWED_THEMES = new Set<ThemeMode>(['dark', 'light', 'high-contrast']);
const ALLOWED_ACCENTS = new Set<AccentColor>(['emerald', 'blue', 'amber', 'purple', 'cyan']);
const ALLOWED_FONT_SIZES = new Set<FontSize>(['compact', 'normal', 'large']);
const ALLOWED_RADII = new Set<CornerRadius>(['sharp', 'balanced', 'rounded']);
const ALLOWED_ROLES = new Set<UserRole>(['manager', 'operator', 'auditor']);

const TIME_PATTERN = /^\d{2}:\d{2}$/;

function sanitizeShift(candidate: unknown, fallback: ShiftTiming): ShiftTiming {
  if (!candidate || typeof candidate !== 'object') return fallback;
  const obj = candidate as Partial<ShiftTiming>;
  return {
    start: typeof obj.start === 'string' && TIME_PATTERN.test(obj.start) ? obj.start : fallback.start,
    end: typeof obj.end === 'string' && TIME_PATTERN.test(obj.end) ? obj.end : fallback.end,
  };
}

function sanitizeNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function loadInitialSettings(): AppSettings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return DEFAULT_APP_SETTINGS;
    const parsed = safeJsonParse<Partial<AppSettings>>(saved);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_APP_SETTINGS;

    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      theme: parsed.theme && ALLOWED_THEMES.has(parsed.theme) ? parsed.theme : DEFAULT_APP_SETTINGS.theme,
      accent: parsed.accent && ALLOWED_ACCENTS.has(parsed.accent) ? parsed.accent : DEFAULT_APP_SETTINGS.accent,
      fontSize:
        parsed.fontSize && ALLOWED_FONT_SIZES.has(parsed.fontSize) ? parsed.fontSize : DEFAULT_APP_SETTINGS.fontSize,
      cornerRadius:
        parsed.cornerRadius && ALLOWED_RADII.has(parsed.cornerRadius)
          ? parsed.cornerRadius
          : DEFAULT_APP_SETTINGS.cornerRadius,
      userRole:
        parsed.userRole && ALLOWED_ROLES.has(parsed.userRole) ? parsed.userRole : DEFAULT_APP_SETTINGS.userRole,
      zoomLevel: sanitizeNumber(parsed.zoomLevel, DEFAULT_APP_SETTINGS.zoomLevel, 50, 200),
      industrialSkinId:
        typeof parsed.industrialSkinId === 'string' && parsed.industrialSkinId.trim()
          ? parsed.industrialSkinId
          : DEFAULT_APP_SETTINGS.industrialSkinId,
      soundAlerts:
        typeof parsed.soundAlerts === 'boolean' ? parsed.soundAlerts : DEFAULT_APP_SETTINGS.soundAlerts,
      deviationThreshold: sanitizeNumber(
        parsed.deviationThreshold,
        DEFAULT_APP_SETTINGS.deviationThreshold,
        0,
        100
      ),
      maxDemandKw: sanitizeNumber(parsed.maxDemandKw, DEFAULT_APP_SETTINGS.maxDemandKw, 100, 1_000_000),
      gasCalorificValue: sanitizeNumber(
        parsed.gasCalorificValue,
        DEFAULT_APP_SETTINGS.gasCalorificValue,
        1000,
        20000
      ),
      mazutCalorificValue: sanitizeNumber(
        parsed.mazutCalorificValue,
        DEFAULT_APP_SETTINGS.mazutCalorificValue,
        1000,
        20000
      ),
      shift1: sanitizeShift(parsed.shift1, DEFAULT_APP_SETTINGS.shift1),
      shift2: sanitizeShift(parsed.shift2, DEFAULT_APP_SETTINGS.shift2),
      shift3: sanitizeShift(parsed.shift3, DEFAULT_APP_SETTINGS.shift3),
      peakHours: sanitizeShift(parsed.peakHours, DEFAULT_APP_SETTINGS.peakHours),
      autoRefreshSec: sanitizeNumber(parsed.autoRefreshSec, DEFAULT_APP_SETTINGS.autoRefreshSec, 5, 600),
      auditLockEnabled:
        typeof parsed.auditLockEnabled === 'boolean'
          ? parsed.auditLockEnabled
          : DEFAULT_APP_SETTINGS.auditLockEnabled,
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export const AppSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);

  const updateSettings = (newSettings: Partial<AppSettings>) => {
    setSettings((prev) => {
      const updated: AppSettings = { ...prev, ...newSettings };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // نادیده‌گرفتن خطای سهمیه مرورگر
      }
      return updated;
    });
  };

  const resetSettings = () => {
    setSettings(DEFAULT_APP_SETTINGS);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_APP_SETTINGS));
      localStorage.setItem('enms_font_scale', DEFAULT_APP_SETTINGS.zoomLevel.toString());
      localStorage.setItem('enms_active_skin', DEFAULT_APP_SETTINGS.industrialSkinId);
    } catch {
      // نادیده‌گرفتن خطای سهمیه مرورگر
    }
  };

  const isReadOnly = useMemo(
    () => settings.auditLockEnabled || settings.userRole === 'auditor',
    [settings.auditLockEnabled, settings.userRole]
  );

  // اعمال لحظه‌ای تم به ریشه DOM
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light', 'high-contrast');

    if (settings.theme === 'dark') {
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
    } else if (settings.theme === 'light') {
      root.classList.add('light');
      root.setAttribute('data-theme', 'light');
    } else if (settings.theme === 'high-contrast') {
      root.classList.add('dark', 'high-contrast');
      root.setAttribute('data-theme', 'high-contrast');
    }
  }, [settings.theme]);

  // اعمال لحظه‌ای متغیرها و مقیاس قلم به ریشه DOM
  useEffect(() => {
    const root = document.documentElement;

    const accents: Record<AccentColor, { primary: string; hover: string; light: string; bg: string }> = {
      emerald: { primary: '#10b981', hover: '#059669', light: '#34d399', bg: 'rgba(16, 185, 129, 0.15)' },
      blue: { primary: '#0284c7', hover: '#0369a1', light: '#38bdf8', bg: 'rgba(2, 132, 199, 0.15)' },
      amber: { primary: '#f59e0b', hover: '#d97706', light: '#fbbf24', bg: 'rgba(245, 158, 11, 0.15)' },
      purple: { primary: '#a855f7', hover: '#9333ea', light: '#c084fc', bg: 'rgba(168, 85, 247, 0.15)' },
      cyan: { primary: '#06b6d4', hover: '#0891b2', light: '#22d3ee', bg: 'rgba(6, 182, 212, 0.15)' },
    };

    const selectedAccent = accents[settings.accent] || accents.emerald;
    root.style.setProperty('--color-primary', selectedAccent.primary);
    root.style.setProperty('--color-primary-hover', selectedAccent.hover);
    root.style.setProperty('--color-primary-light', selectedAccent.light);
    root.style.setProperty('--color-primary-bg', selectedAccent.bg);

    const radii: Record<CornerRadius, { md: string; lg: string; xl: string }> = {
      sharp: { md: '2px', lg: '4px', xl: '4px' },
      balanced: { md: '0.5rem', lg: '0.75rem', xl: '1rem' },
      rounded: { md: '0.75rem', lg: '1.25rem', xl: '1.75rem' },
    };
    const selectedRadii = radii[settings.cornerRadius] || radii.balanced;
    root.style.setProperty('--radius-md', selectedRadii.md);
    root.style.setProperty('--radius-lg', selectedRadii.lg);
    root.style.setProperty('--radius-xl', selectedRadii.xl);

    const baseFontPx: Record<FontSize, number> = {
      compact: 13,
      normal: 14,
      large: 16,
    };
    const clampedZoom = sanitizeNumber(settings.zoomLevel, 100, 50, 200);
    const scaledBase = ((baseFontPx[settings.fontSize] || 14) * clampedZoom) / 100;
    root.style.fontSize = `${scaledBase}px`;
    root.style.setProperty('--font-scale-percent', `${clampedZoom}%`);
  }, [settings.accent, settings.cornerRadius, settings.fontSize, settings.zoomLevel]);

  return (
    <AppSettingsContext.Provider value={{ settings, isReadOnly, updateSettings, resetSettings }}>
      {children}
    </AppSettingsContext.Provider>
  );
};

export const useAppSettings = (): AppSettingsContextType => {
  const context = useContext(AppSettingsContext);
  if (!context) {
    return {
      settings: DEFAULT_APP_SETTINGS,
      isReadOnly: false,
      updateSettings: () => {},
      resetSettings: () => {},
    };
  }
  return context;
};