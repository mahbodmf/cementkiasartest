import { toPersianDigits } from '../utils/persianUtils';

/**
 * قرارداد اختیاری اتصال آینده نسخه دسکتاپ (Electron / Tauri) به فایل‌سیستم محلی
 * بدون نیاز به تغییر منطق داشبورد یا تنظیمات بیلد وب.
 */
export interface EnmsDesktopBridge {
  isDesktop?: boolean;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  listKeys(prefix?: string): Promise<string[]>;
  getUsageInfo?(): Promise<{ usedBytes: number; quotaBytes: number }>;
}

declare global {
  interface Window {
    __ENMS_DESKTOP_BRIDGE__?: EnmsDesktopBridge;
  }
}

export type StorageBackendKind = 'desktop-fs' | 'indexeddb' | 'localstorage';

export interface StorageAdapterStatus {
  backend: StorageBackendKind;
  backendLabel: string;
  fallbackActive: boolean;
  fallbackReason?: string;
  migratedCount: number;
}

export interface AdapterWriteResult {
  ok: boolean;
  backend: StorageBackendKind;
  isQuotaError?: boolean;
  error?: string;
}

export interface AdapterUsageInfo {
  backend: StorageBackendKind;
  usedBytes: number;
  quotaBytes: number;
  usagePct: number;
  itemCount: number;
  isEstimatedQuota: boolean;
}

const IDB_DB_NAME = 'enms_data_hub_idb_v1';
const IDB_DB_VERSION = 1;
const IDB_STORE_NAME = 'kv_store';
const MIGRATION_FLAG_KEY = '__enms_idb_migrated_v1';
const DEFAULT_IDB_QUOTA_BYTES = 250 * 1024 * 1024; // 250 MB fallback estimate for IndexedDB
const DEFAULT_LS_QUOTA_BYTES = 5 * 1024 * 1024; // 5 MB typical localStorage limit

export const BACKEND_LABELS_FA: Record<StorageBackendKind, string> = {
  'desktop-fs': 'فایل‌سیستم محلی دسکتاپ',
  indexeddb: 'پایگاه داده مرورگر (IndexedDB)',
  localstorage: 'حافظه محلی جایگزین (localStorage)',
};

function estimateStringBytes(str: string): number {
  return str.length * 2; // UTF-16 byte estimate
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    Boolean(e.message && /quota|storage|full|disk/i.test(e.message))
  );
}

class EnmsIndexedDbClient {
  private dbPromise: Promise<IDBDatabase> | null = null;

  public isSupported(): boolean {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (!this.isSupported()) {
        reject(new Error('IndexedDB در این مرورگر در دسترس نیست.'));
        return;
      }
      let request: IDBOpenDBRequest;
      try {
        request = window.indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          this.dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error || new Error('خطا در باز کردن پایگاه داده IndexedDB.'));
      };

      request.onblocked = () => {
        this.dbPromise = null;
        reject(new Error('باز کردن IndexedDB توسط تب دیگری مسدود شده است.'));
      };
    });
    return this.dbPromise;
  }

  public async getItem(key: string): Promise<string | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error || new Error('خطا در خواندن از IndexedDB.'));
    });
  }

  public async setItem(key: string, value: string): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('خطا در نوشتن در IndexedDB.'));
      tx.onabort = () => reject(tx.error || new Error('تراکنش IndexedDB لغو شد.'));
    });
  }

  public async removeItem(key: string): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('خطا در حذف از IndexedDB.'));
    });
  }

  public async listKeys(prefix?: string): Promise<string[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const all = (req.result || []).map((k) => String(k));
        resolve(prefix ? all.filter((k) => k.startsWith(prefix)) : all);
      };
      req.onerror = () => reject(req.error || new Error('خطا در فهرست کلیدهای IndexedDB.'));
    });
  }

  public async getUsage(): Promise<{ usedBytes: number; itemCount: number }> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      let usedBytes = 0;
      let itemCount = 0;
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve({ usedBytes, itemCount });
          return;
        }
        const keyStr = String(cursor.key);
        const valStr = typeof cursor.value === 'string' ? cursor.value : '';
        usedBytes += estimateStringBytes(keyStr) + estimateStringBytes(valStr);
        itemCount++;
        cursor.continue();
      };
      req.onerror = () => reject(req.error || new Error('خطا در محاسبه حجم IndexedDB.'));
    });
  }
}

class EnmsStorageAdapterManager {
  private idb = new EnmsIndexedDbClient();
  private initPromise: Promise<StorageAdapterStatus> | null = null;
  private status: StorageAdapterStatus = {
    backend: 'indexeddb',
    backendLabel: BACKEND_LABELS_FA.indexeddb,
    fallbackActive: false,
    migratedCount: 0,
  };

  private getDesktopBridge(): EnmsDesktopBridge | null {
    if (typeof window === 'undefined') return null;
    const bridge = window.__ENMS_DESKTOP_BRIDGE__;
    if (
      bridge &&
      typeof bridge.getItem === 'function' &&
      typeof bridge.setItem === 'function' &&
      typeof bridge.removeItem === 'function' &&
      typeof bridge.listKeys === 'function'
    ) {
      return bridge;
    }
    return null;
  }

  public getStatus(): StorageAdapterStatus {
    return { ...this.status };
  }

  /**
   * راه‌اندازی اولیه آداپتور و انتقال خودکار آرشیو/دیتاست‌های حجیم قبلی از localStorage به IndexedDB
   */
  public async init(): Promise<StorageAdapterStatus> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const desktop = this.getDesktopBridge();
      if (desktop) {
        this.status = {
          backend: 'desktop-fs',
          backendLabel: BACKEND_LABELS_FA['desktop-fs'],
          fallbackActive: false,
          migratedCount: 0,
        };
        return this.getStatus();
      }

      if (!this.idb.isSupported()) {
        this.status = {
          backend: 'localstorage',
          backendLabel: BACKEND_LABELS_FA.localstorage,
          fallbackActive: true,
          fallbackReason: 'مرورگر از IndexedDB پشتیبانی نمی‌کند؛ حافظه محلی جایگزین (localStorage) فعال شد.',
          migratedCount: 0,
        };
        return this.getStatus();
      }

      try {
        // تست سریع دسترسی واقعی (برای حالت ناشناس / محدودیت مرورگر)
        const alreadyMigrated = await this.idb.getItem(MIGRATION_FLAG_KEY);
        let migratedCount = 0;

        if (!alreadyMigrated && typeof window !== 'undefined' && window.localStorage) {
          const keysToMigrate: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k) continue;
            if (
              k === 'enms_data_hub_archive_v1' ||
              k === 'enms_data_hub_mapping_profiles_v1' ||
              k.startsWith('enms_hub_override_') ||
              k.startsWith('cement_') ||
              k === 'enms_header_kpis'
            ) {
              keysToMigrate.push(k);
            }
          }

          for (const k of keysToMigrate) {
            const raw = localStorage.getItem(k);
            if (raw === null) continue;
            const existing = await this.idb.getItem(k);
            if (existing === null) {
              await this.idb.setItem(k, raw);
              migratedCount++;
            }
            // فقط کلیدهای آرشیو و override حجیم پس از انتقال از localStorage آزاد می‌شوند
            // تا فضای محدود ۵ مگابایتی localStorage اشغال نماند؛ لاگ‌های همگام‌سازی‌شده App دست‌نخورده می‌مانند
            if (k === 'enms_data_hub_archive_v1' || k.startsWith('enms_hub_override_')) {
              localStorage.removeItem(k);
            }
          }

          await this.idb.setItem(MIGRATION_FLAG_KEY, new Date().toISOString());
        }

        this.status = {
          backend: 'indexeddb',
          backendLabel: BACKEND_LABELS_FA.indexeddb,
          fallbackActive: false,
          migratedCount,
        };
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'خطای دسترسی به IndexedDB';
        this.status = {
          backend: 'localstorage',
          backendLabel: BACKEND_LABELS_FA.localstorage,
          fallbackActive: true,
          fallbackReason: `عدم دسترسی به IndexedDB (${reason})؛ استفاده از localStorage به‌عنوان fallback فعال شد.`,
          migratedCount: 0,
        };
      }

      return this.getStatus();
    })();

    return this.initPromise;
  }

  public async getItem(key: string): Promise<string | null> {
    await this.init();
    const desktop = this.getDesktopBridge();
    if (desktop && this.status.backend === 'desktop-fs') {
      return desktop.getItem(key);
    }

    if (this.status.backend === 'indexeddb') {
      try {
        const val = await this.idb.getItem(key);
        if (val !== null) return val;
        // اگر هنوز در localStorage وجود داشت، برگردان (خواندن بدون شکست)
        if (typeof window !== 'undefined' && window.localStorage) {
          return localStorage.getItem(key);
        }
        return null;
      } catch (err) {
        this.status = {
          backend: 'localstorage',
          backendLabel: BACKEND_LABELS_FA.localstorage,
          fallbackActive: true,
          fallbackReason: `خطا در خواندن از IndexedDB (${err instanceof Error ? err.message : 'ناشناخته'})؛ انتقال به localStorage.`,
          migratedCount: this.status.migratedCount,
        };
      }
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      return localStorage.getItem(key);
    }
    return null;
  }

  public async setItem(
    key: string,
    value: string,
    options?: { mirrorToLocalStorage?: boolean }
  ): Promise<AdapterWriteResult> {
    await this.init();
    const desktop = this.getDesktopBridge();

    if (desktop && this.status.backend === 'desktop-fs') {
      try {
        await desktop.setItem(key, value);
        return { ok: true, backend: 'desktop-fs' };
      } catch (err) {
        return {
          ok: false,
          backend: 'desktop-fs',
          isQuotaError: isQuotaError(err),
          error: `خطا در ذخیره فایل محلی دسکتاپ: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
        };
      }
    }

    if (this.status.backend === 'indexeddb') {
      try {
        await this.idb.setItem(key, value);
        // در صورت نیاز به همگام‌سازی فوری با خواننده‌های همزمان (مثل App.tsx)
        if (options?.mirrorToLocalStorage && typeof window !== 'undefined' && window.localStorage) {
          try {
            localStorage.setItem(key, value);
          } catch {
            // نسخه اصلی با امنیت در IndexedDB ذخیره شده است؛ پر شدن localStorage مانع کار نمی‌شود
          }
        }
        return { ok: true, backend: 'indexeddb' };
      } catch (err) {
        if (isQuotaError(err)) {
          const sizeKb = Math.round(estimateStringBytes(value) / 1024);
          return {
            ok: false,
            backend: 'indexeddb',
            isQuotaError: true,
            error: `فضای IndexedDB مرورگر پر شده است (حجم درخواستی: ${toPersianDigits(
              sizeKb
            )} کیلوبایت). لطفاً پس از دریافت بکاپ کامل، برخی نسخه‌های قدیمی آرشیو را حذف کنید.`,
          };
        }
        // Fallback شفاف به localStorage
        this.status = {
          backend: 'localstorage',
          backendLabel: BACKEND_LABELS_FA.localstorage,
          fallbackActive: true,
          fallbackReason: `خطا در نوشتن روی IndexedDB (${err instanceof Error ? err.message : 'ناشناخته'})؛ استفاده موقت از localStorage.`,
          migratedCount: this.status.migratedCount,
        };
      }
    }

    // Fallback: localStorage
    if (typeof window === 'undefined' || !window.localStorage) {
      return {
        ok: false,
        backend: 'localstorage',
        error: 'هیچ حافظه محلی در دسترس نیست.',
      };
    }
    try {
      localStorage.setItem(key, value);
      return { ok: true, backend: 'localstorage' };
    } catch (err) {
      const sizeKb = Math.round(estimateStringBytes(value) / 1024);
      if (isQuotaError(err)) {
        return {
          ok: false,
          backend: 'localstorage',
          isQuotaError: true,
          error: `فضای ذخیره‌سازی محلی مرورگر (fallback localStorage) پر شده است (حجم درخواستی: ${toPersianDigits(
            sizeKb
          )} کیلوبایت).`,
        };
      }
      return {
        ok: false,
        backend: 'localstorage',
        error: `خطا در ذخیره محلی: ${err instanceof Error ? err.message : 'خطای ناشناخته'}`,
      };
    }
  }

  public async removeItem(key: string): Promise<AdapterWriteResult> {
    await this.init();
    const desktop = this.getDesktopBridge();

    if (desktop && this.status.backend === 'desktop-fs') {
      try {
        await desktop.removeItem(key);
        return { ok: true, backend: 'desktop-fs' };
      } catch (err) {
        return {
          ok: false,
          backend: 'desktop-fs',
          error: `خطا در حذف از فایل‌سیستم دسکتاپ: ${err instanceof Error ? err.message : 'ناشناخته'}`,
        };
      }
    }

    if (this.status.backend === 'indexeddb') {
      try {
        await this.idb.removeItem(key);
      } catch (err) {
        return {
          ok: false,
          backend: 'indexeddb',
          error: `خطا در حذف از IndexedDB: ${err instanceof Error ? err.message : 'ناشناخته'}`,
        };
      }
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.removeItem(key);
      } catch {
        // ignore secondary cleanup failure
      }
    }
    return { ok: true, backend: this.status.backend };
  }

  public async listKeys(prefix?: string): Promise<string[]> {
    await this.init();
    const desktop = this.getDesktopBridge();
    if (desktop && this.status.backend === 'desktop-fs') {
      return desktop.listKeys(prefix);
    }

    const keys = new Set<string>();
    if (this.status.backend === 'indexeddb') {
      try {
        const idbKeys = await this.idb.listKeys(prefix);
        idbKeys.forEach((k) => {
          if (k !== MIGRATION_FLAG_KEY) keys.add(k);
        });
      } catch {
        // fallback below
      }
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (!prefix || k.startsWith(prefix)) keys.add(k);
      }
    }
    return Array.from(keys);
  }

  public async getUsageInfo(): Promise<AdapterUsageInfo> {
    await this.init();
    const desktop = this.getDesktopBridge();
    if (desktop && this.status.backend === 'desktop-fs' && desktop.getUsageInfo) {
      const info = await desktop.getUsageInfo();
      const keys = await desktop.listKeys();
      const pct = info.quotaBytes > 0 ? Math.min(100, Math.round((info.usedBytes / info.quotaBytes) * 1000) / 10) : 0;
      return {
        backend: 'desktop-fs',
        usedBytes: info.usedBytes,
        quotaBytes: info.quotaBytes,
        usagePct: pct,
        itemCount: keys.length,
        isEstimatedQuota: false,
      };
    }

    if (this.status.backend === 'indexeddb') {
      try {
        const { usedBytes, itemCount } = await this.idb.getUsage();
        let quotaBytes = DEFAULT_IDB_QUOTA_BYTES;
        let isEstimatedQuota = true;
        if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
          const est = await navigator.storage.estimate();
          if (est.quota && est.quota > 0) {
            quotaBytes = est.quota;
            isEstimatedQuota = false;
          }
        }
        const pct = Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10);
        return {
          backend: 'indexeddb',
          usedBytes,
          quotaBytes,
          usagePct: pct,
          itemCount,
          isEstimatedQuota,
        };
      } catch {
        // fallback to localStorage usage below
      }
    }

    let usedBytes = 0;
    let itemCount = 0;
    if (typeof window !== 'undefined' && window.localStorage) {
      itemCount = localStorage.length;
      for (let i = 0; i < itemCount; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        const v = localStorage.getItem(k) || '';
        usedBytes += estimateStringBytes(k) + estimateStringBytes(v);
      }
    }
    return {
      backend: 'localstorage',
      usedBytes,
      quotaBytes: DEFAULT_LS_QUOTA_BYTES,
      usagePct: Math.min(100, Math.round((usedBytes / DEFAULT_LS_QUOTA_BYTES) * 1000) / 10),
      itemCount,
      isEstimatedQuota: true,
    };
  }
}

export const storageAdapter = new EnmsStorageAdapterManager();
