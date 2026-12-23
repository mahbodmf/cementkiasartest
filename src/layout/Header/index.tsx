import React, { useState, useEffect } from 'react';
import {
  Clock,
  Calendar,
  RotateCw,
  Menu,
  ChevronLeft,
  Trash2,
  Settings,
  HardDrive,
  HelpCircle,
} from 'lucide-react';
import {
  MainTabId,
  MonitoringSubTabId,
  EnergyReviewSubTabId,
  ContextSubTabId,
  CommitteeSubTabId,
  EnergyObjectivesSubTabId,
} from '../../types';
import { useData } from '../../context/DataContext';
import {
  getCurrentPersianDateTime,
  toPersianDigits,
} from '../../utils/persianUtils';
import { clearAllCache } from '../../utils/cacheUtils';
import { NAVIGATION_CONFIG } from '../../config/navigation';
import { SettingsDrawer } from './SettingsDrawer';
import { HelpDrawer } from './HelpDrawer';

interface HeaderProps {
  currentMainTab: MainTabId;
  monitoringSubTab?: MonitoringSubTabId;
  energyReviewSubTab?: EnergyReviewSubTabId;
  contextSubTab?: ContextSubTabId;
  committeeSubTab?: CommitteeSubTabId;
  energyObjectivesSubTab?: EnergyObjectivesSubTabId;
  onOpenDataset: () => void;
  onOpenGoogleDrive?: () => void;
  onOpenFullHelp?: () => void;
  onSidebarToggle?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentMainTab,
  monitoringSubTab,
  energyReviewSubTab,
  contextSubTab,
  committeeSubTab,
  energyObjectivesSubTab,
  onOpenDataset,
  onOpenGoogleDrive,
  onOpenFullHelp,
  onSidebarToggle,
}) => {
  const {
    refreshData,
    isRefreshing,
  } = useData();

  const [isClearingCache, setIsClearingCache] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [liveTime, setLiveTime] = useState(getCurrentPersianDateTime());

  useEffect(() => {
    const timer = setInterval(() => {
      setLiveTime(getCurrentPersianDateTime());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const navConfig = NAVIGATION_CONFIG;

  const currentTabObj = navConfig.mainTabs.find(
    (t) =>
      t.id === currentMainTab ||
      (t.id === 'energy-review' && currentMainTab === '03-energy-review') ||
      (t.id === 'context' && currentMainTab === '02-organization-context') ||
      (t.id === 'monitoring' && currentMainTab === '04-energy-performance') ||
      (t.id === 'energy-committee' && currentMainTab === '05-energy-committee') ||
      (t.id === 'energy-objectives' && currentMainTab === '06-energy-objectives-projects') ||
      (t.id === '06-energy-objectives-projects' && currentMainTab === 'energy-objectives') ||
      (t.id === '07-google-drive' && currentMainTab === 'google-drive') ||
      (t.id === '08-data-hub-archive' && currentMainTab === 'data-hub') ||
      (t.id === '09-help-guide' && currentMainTab === 'help')
  );

  let subTabTitle = '';

  if ((currentMainTab === 'monitoring' || currentMainTab === '04-energy-performance') && monitoringSubTab) {
    const sub = currentTabObj?.subTabs?.find((s) => s.id === monitoringSubTab);
    subTabTitle = sub?.title || '';
  } else if ((currentMainTab === 'energy-review' || currentMainTab === '03-energy-review') && energyReviewSubTab) {
    const sub = currentTabObj?.subTabs?.find((s) => s.id === energyReviewSubTab);
    subTabTitle = sub?.title || '';
  } else if ((currentMainTab === 'context' || currentMainTab === '02-organization-context') && contextSubTab) {
    const sub = currentTabObj?.subTabs?.find((s) => s.id === contextSubTab);
    subTabTitle = sub?.title || '';
  } else if ((currentMainTab === 'energy-committee' || currentMainTab === '05-energy-committee') && committeeSubTab) {
    const sub = currentTabObj?.subTabs?.find((s) => s.id === committeeSubTab);
    subTabTitle = sub?.title || '';
  } else if ((currentMainTab === 'energy-objectives' || currentMainTab === '06-energy-objectives-projects') && energyObjectivesSubTab) {
    const sub = currentTabObj?.subTabs?.find((s) => s.id === energyObjectivesSubTab);
    subTabTitle = sub?.title || '';
  }

  const handleClearCache = async () => {
    setIsClearingCache(true);

    try {
      clearAllCache();

      if (typeof window !== 'undefined') {
        localStorage.clear();
        sessionStorage.clear();

        if ('caches' in window) {
          try {
            const cacheKeys = await window.caches.keys();
            await Promise.all(cacheKeys.map((key) => window.caches.delete(key)));
          } catch (e) {
            console.warn('CacheStorage cleanup bypassed:', e);
          }
        }

        const url = new URL(window.location.href);
        url.searchParams.set('_nocache', Date.now().toString());
        window.location.replace(url.toString());
      }
    } catch (err) {
      console.error('خطا در پاک‌سازی کش:', err);
      localStorage.clear();
      sessionStorage.clear();
      window.location.reload();
    }
  };

  return (
    <>
      <header className="enms-header flex-nowrap gap-3 overflow-hidden" dir="rtl">
        {/* بخش راست: لوگو، عنوان سامانه و مسیر ناوبری */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
          {onSidebarToggle && (
            <button
              onClick={onSidebarToggle}
              className="enms-button-icon sm:hidden shrink-0"
              aria-label="تغییر وضعیت سایدبار"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}

          {/* نشان تجاری OptiGrid EnMS (کانتینر تمیز 32px) */}
          <div
            className="w-8 h-8 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] flex items-center justify-center shrink-0 overflow-hidden shadow-xs"
            title="OptiGrid EnMS"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 32 32"
              className="w-6 h-6"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <rect x="4" y="4" width="10" height="10" rx="2.5" stroke="#10b981" strokeWidth="2.2" />
              <rect x="18" y="4" width="10" height="10" rx="2.5" stroke="#f59e0b" strokeWidth="2.2" />
              <rect x="4" y="18" width="10" height="10" rx="2.5" stroke="#06b6d4" strokeWidth="2.2" />
              <path
                d="M23 17.5L19.5 23.5H23.2L22.5 28.5L27 22H23.1L23 17.5Z"
                fill="#10b981"
              />
            </svg>
          </div>

          <div className="enms-breadcrumb-container min-w-0 flex-nowrap overflow-hidden">
            <span
              className="enms-breadcrumb-root truncate max-w-[26rem]"
              title={navConfig.systemTitle}
            >
              {navConfig.systemTitle}
            </span>
            <ChevronLeft className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
            <span className="font-semibold text-[var(--color-text-secondary)] truncate">
              {currentTabObj?.title || 'داشبورد'}
            </span>

            {subTabTitle && (
              <>
                <ChevronLeft className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
                <span className="enms-breadcrumb-active truncate">{subTabTitle}</span>
              </>
            )}
          </div>
        </div>

        {/* بخش میانی: ساعت زنده */}
        <div className="hidden lg:flex items-center shrink-0">
          <div className="enms-clock-widget whitespace-nowrap">
            <div className="enms-live-dot shrink-0" />
            <div className="flex items-center gap-1.5 font-bold text-[var(--color-primary)]">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">{toPersianDigits(liveTime.time)}</span>
            </div>
            <span className="text-[var(--color-text-muted)]" aria-hidden="true">•</span>
            <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)]">
              <Calendar className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" />
              <span className="tabular-nums">{liveTime.date}</span>
            </div>
          </div>
        </div>

        {/* بخش چپ: اکشن‌های سریع و دکمه تنظیمات */}
        <div className="enms-header-actions flex items-center gap-2 shrink-0 flex-nowrap">

          {/* دسترسی سریع به Google Drive */}
          {onOpenGoogleDrive && (
            <button
              onClick={onOpenGoogleDrive}
              className={`enms-button enms-button-secondary !py-1.5 !px-2.5 text-xs whitespace-nowrap shrink-0 ${
                currentMainTab === '07-google-drive' || currentMainTab === 'google-drive'
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)] bg-[var(--color-primary-bg)]'
                  : ''
              }`}
              title="مدیریت اسناد و پشتیبان‌گیری در Google Drive"
              aria-label="باز کردن بخش Google Drive"
            >
              <HardDrive className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0" />
              <span className="hidden xl:inline">Google Drive</span>
            </button>
          )}

          {/* پاک‌سازی کش */}
          <button
            onClick={handleClearCache}
            disabled={isClearingCache}
            className={`enms-button enms-button-secondary !py-1.5 !px-2.5 text-xs text-rose-500 hover:text-rose-600 border-rose-500/30 hover:border-rose-500/60 whitespace-nowrap shrink-0 ${
              isClearingCache ? 'opacity-50 cursor-wait' : ''
            }`}
            title="پاک‌سازی کامل کش محلی مرورگر و همگام‌سازی مجدد با فایل‌های JSON"
            aria-label="پاک‌سازی حافظه کش"
          >
            <Trash2 className={`w-3.5 h-3.5 text-rose-500 shrink-0 ${isClearingCache ? 'animate-spin' : ''}`} />
            <span className="hidden xl:inline">پاک‌سازی کش</span>
          </button>

          {/* تازه‌سازی داده‌ها */}
          <button
            onClick={refreshData}
            disabled={isRefreshing}
            className="enms-button-icon shrink-0"
            title="تازه‌سازی جریان داده‌ها"
            aria-label="تازه‌سازی داده‌ها"
          >
            <RotateCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[var(--color-primary)]' : ''}`} />
          </button>

          {/* دکمه راهنمای زمینه‌ای صفحه فعال */}
          <button
            onClick={() => setIsHelpOpen(true)}
            className="enms-button enms-button-secondary !py-1.5 !px-2.5 text-xs whitespace-nowrap shrink-0 border-[var(--color-primary-border)] text-[var(--color-primary)] hover:bg-[var(--color-primary-bg)]"
            title="راهنمای همین صفحه و دستورالعمل‌های کار با سامانه"
            aria-label="باز کردن راهنمای صفحه فعال"
          >
            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
            <span>راهنما</span>
          </button>

          {/* دکمه باز کردن مرکز تنظیمات */}
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="enms-button-icon shrink-0 hover:rotate-45 transition-transform"
            title="مرکز کنترل و تنظیمات سامانه"
            aria-label="تنظیمات پلتفرم"
          >
            <Settings className="w-4 h-4 text-[var(--color-text-secondary)]" />
          </button>
        </div>
      </header>

      {/* کشوی راهنمای زمینه‌ای */}
      <HelpDrawer
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
        currentMainTab={currentMainTab}
        onOpenFullHelp={() => {
          setIsHelpOpen(false);
          if (onOpenFullHelp) onOpenFullHelp();
        }}
      />

      {/* کشوی تنظیمات */}
      <SettingsDrawer isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </>
  );
};

export default Header;