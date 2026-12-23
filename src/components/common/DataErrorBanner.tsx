import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export interface DataErrorItem {
  filePath?: string;
  message: string;
}

interface DataErrorBannerProps {
  title?: string;
  errors: string | DataErrorItem | (string | DataErrorItem)[];
  onRetry?: () => void;
  className?: string;
}

export const DataErrorBanner: React.FC<DataErrorBannerProps> = ({
  title = 'خطا در بارگذاری فایل داده',
  errors,
  onRetry,
  className = '',
}) => {
  const list: DataErrorItem[] = (Array.isArray(errors) ? errors : [errors])
    .filter(Boolean)
    .map((item) => (typeof item === 'string' ? { message: item } : item));

  if (list.length === 0) return null;

  return (
    <div
      role="alert"
      dir="rtl"
      className={`rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-rose-700 dark:text-rose-200 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-bold text-rose-700 dark:text-rose-300">{title}</div>
            <ul className="space-y-1 text-xs leading-relaxed">
              {list.map((err, idx) => (
                <li key={`${err.filePath || idx}-${idx}`} className="break-words">
                  {err.filePath && !err.message.includes(err.filePath) ? (
                    <>
                      <span className="font-mono text-[11px] bg-rose-500/15 px-1.5 py-0.5 rounded ml-1.5" dir="ltr">
                        {err.filePath}
                      </span>
                      <span>{err.message}</span>
                    </>
                  ) : (
                    <span>{err.message}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-700 dark:text-rose-200 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>تلاش مجدد</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default DataErrorBanner;
