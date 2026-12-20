/**
 * Shared client-side security utilities for EnMS dashboard:
 * - Safe URL validation (prevents javascript:/data:/vbscript: URI XSS)
 * - HTML entity escaping (prevents HTML injection in generated .doc/HTML exports)
 * - CSV cell sanitization (prevents CWE-1236 spreadsheet formula injection)
 * - Prototype-pollution-safe JSON parsing
 * - File import validation (extension & size limits)
 * - Safe filename sanitization for downloads
 */

export const MAX_JSON_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_EXCEL_IMPORT_BYTES = 15 * 1024 * 1024; // 15 MB

const DANGEROUS_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Validates that a URL uses an allowed safe scheme or is a relative/hash reference.
 * Returns null if the URL is empty or uses a dangerous scheme (e.g. javascript:, data:, vbscript:).
 */
export function sanitizeSafeUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Reject ASCII control characters and whitespace tricks inside schemes
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  // Allow fragment-only links and safe relative paths
  if (trimmed === '#' || (trimmed.startsWith('#') && !trimmed.includes(':'))) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (
      protocol === 'https:' ||
      protocol === 'http:' ||
      protocol === 'mailto:' ||
      protocol === 'tel:'
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Escapes HTML special characters to safely interpolate untrusted strings into HTML documents.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) and properly RFC-4180 escapes CSV cells.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);

  // Prefix cells that start with formula trigger characters with a single quote
  // (after optional leading whitespace) so Excel/Sheets treat them as literal text.
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Returns true if the property name is safe to assign on a plain object.
 */
export function isSafeObjectKey(key: string): boolean {
  return Boolean(key) && !DANGEROUS_OBJECT_KEYS.has(key);
}

/**
 * Parses JSON while stripping prototype-pollution keys (__proto__, constructor, prototype).
 */
export function safeJsonParse<T = unknown>(raw: string): T {
  return JSON.parse(raw, (key, value) => {
    if (DANGEROUS_OBJECT_KEYS.has(key)) {
      return undefined;
    }
    return value;
  }) as T;
}

/**
 * Validates an uploaded file against allowed extensions and a maximum byte size.
 */
export function validateUploadFile(
  file: File | Blob,
  options: { maxBytes: number; allowedExtensions?: string[]; label?: string }
): { valid: boolean; error?: string } {
  const { maxBytes, allowedExtensions, label = 'فایل' } = options;

  if (file.size <= 0) {
    return { valid: false, error: `${label} انتخاب‌شده خالی است.` };
  }

  if (file.size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      valid: false,
      error: `حجم ${label} بیش از حد مجاز (${maxMb} مگابایت) است.`,
    };
  }

  if (allowedExtensions && allowedExtensions.length > 0 && file instanceof File) {
    const lowerName = file.name.toLowerCase();
    const matched = allowedExtensions.some((ext) => lowerName.endsWith(ext.toLowerCase()));
    if (!matched) {
      return {
        valid: false,
        error: `پسوند ${label} مجاز نیست. فرمت‌های مجاز: ${allowedExtensions.join(', ')}`,
      };
    }
  }

  return { valid: true };
}

/**
 * Sanitizes a filename for safe client-side downloads by removing path separators
 * and ASCII control characters.
 */
export function sanitizeFileName(rawName: string, fallback = 'download'): string {
  const cleaned = String(rawName || '')
    .replace(/[\u0000-\u001F\u007F<>:"/\\|?*]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return cleaned || fallback;
}
