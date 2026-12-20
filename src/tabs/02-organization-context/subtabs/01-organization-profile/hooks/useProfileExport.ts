import { useState, useRef } from 'react';
import { OrganizationProfile, BoundaryMatrixItem } from '../../../../../types';
import {
  escapeHtml,
  sanitizeCsvCell,
  safeJsonParse,
  validateUploadFile,
  MAX_JSON_IMPORT_BYTES,
} from '../../../../../utils/securityUtils';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const useProfileExport = (
  profile: OrganizationProfile,
  boundaries: BoundaryMatrixItem[],
  onChange?: (updated: OrganizationProfile) => void
) => {
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, `EnMS_Scope_Boundaries_${new Date().toISOString().slice(0, 10)}.json`);
    setExportMenuOpen(false);
  };

  const exportExcelCSV = () => {
    const header = [
      'ردیف',
      'بخش/فرآیند',
      'شرح محدوده',
      'داخل EnMS',
      'داخل مرز فیزیکی',
      'وضعیت شمول',
      'حامل‌های انرژی',
      'تجهیزات اصلی',
      'برون‌سپاری',
      'وضعیت SEU',
    ].map(sanitizeCsvCell).join(',');

    const rows = boundaries.map((b, i) =>
      [
        b.row || i + 1,
        b.department,
        b.scopeDescription,
        b.insideEnMS,
        b.insidePhysical,
        b.status,
        b.energyCarriers,
        b.equipment,
        b.outsourced,
        b.seuStatus,
      ].map(sanitizeCsvCell).join(',')
    );

    const csv = '\uFEFF' + [header, ...rows].join('\n') + '\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, 'EnMS_Boundaries_Matrix.csv');
    setExportMenuOpen(false);
  };

  const exportWordDoc = () => {
    const content = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head><meta charset='utf-8'><title>شناسنامه و دامنه کاربرد سیستم مدیریت انرژی</title></head>
      <body dir='rtl' style='font-family:Tahoma, Arial;'>
        <h2>شناسنامه و دامنه کاربرد سیستم مدیریت انرژی (ISO 50001:2018)</h2>
        <p><b>سازمان:</b> ${escapeHtml(profile.companyName)}</p>
        <p><b>موقعیت:</b> ${escapeHtml(profile.plantLocation)}</p>
        <p><b>ظرفیت کلینکر:</b> ${escapeHtml(profile.clinkerCapacityTpd)} تن/روز | <b>ظرفیت سیمان:</b> ${escapeHtml(profile.cementCapacityTpd)} تن/روز</p>
        <p><b>مرز فیزیکی:</b> ${escapeHtml(profile.physicalBoundary)}</p>
        <p><b>بیانیه دامنه:</b> ${escapeHtml(profile.scopeStatement || '')}</p>
        <hr/>
        <h3>ماتریس تفصیلی مرزها و بخش‌های مشمول</h3>
        <table border='1' cellspacing='0' cellpadding='5' style='border-collapse:collapse;width:100%;font-size:11px;'>
          <tr style='background-color:#f2f2f2;'>
            <th>ردیف</th><th>دپارتمان</th><th>شرح محدوده</th><th>وضعیت شمول</th><th>حامل انرژی</th><th>تجهیزات</th><th>وضعیت SEU</th>
          </tr>
          ${boundaries.map((b, i) => `
            <tr>
              <td>${escapeHtml(b.row || i + 1)}</td><td>${escapeHtml(b.department)}</td><td>${escapeHtml(b.scopeDescription)}</td><td>${escapeHtml(b.status)}</td><td>${escapeHtml(b.energyCarriers)}</td><td>${escapeHtml(b.equipment)}</td><td>${escapeHtml(b.seuStatus)}</td>
            </tr>
          `).join('')}
        </table>
      </body>
      </html>
    `;
    const blob = new Blob([content], { type: 'application/msword' });
    triggerBlobDownload(blob, 'EnMS_Scope_Document.doc');
    setExportMenuOpen(false);
  };

  const handlePrint = () => {
    window.print();
    setExportMenuOpen(false);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateUploadFile(file, {
      maxBytes: MAX_JSON_IMPORT_BYTES,
      allowedExtensions: ['.json'],
      label: 'فایل JSON',
    });
    if (!validation.valid) {
      alert(validation.error);
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = safeJsonParse<OrganizationProfile>(String(event.target?.result || ''));
        if (parsed && typeof parsed === 'object' && (parsed.boundariesMatrix || parsed.companyName)) {
          onChange?.(parsed);
          alert('اطلاعات شناسنامه با موفقیت بارگذاری شد.');
        } else {
          alert('قالب فایل با ساختار شناسنامه سیستم مطابقت ندارد.');
        }
      } catch {
        alert('خطا در خواندن فایل واردشده.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return {
    exportMenuOpen,
    setExportMenuOpen,
    fileInputRef,
    exportJSON,
    exportExcelCSV,
    exportWordDoc,
    handlePrint,
    handleImportFile,
  };
};
