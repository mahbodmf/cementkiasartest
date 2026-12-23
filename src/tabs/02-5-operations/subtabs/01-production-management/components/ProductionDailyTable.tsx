import React, { useState } from 'react';
import { DailyProductionRecord, DepartmentFilterMode, ProductionTargets } from '../types';
import { toPersianDigits, formatPersianNumber } from '../../../../../utils/persianUtils';
import { BarChart3, Search, Edit2 } from 'lucide-react';

interface ProductionDailyTableProps {
  records: DailyProductionRecord[];
  periodTitle: string;
  targets: ProductionTargets;
  resolveTargetsForDate?: (jalaliDate: string) => ProductionTargets;
  activeDept?: DepartmentFilterMode;
  onDeptChange?: (dept: DepartmentFilterMode) => void;
  onEditRow: (record: DailyProductionRecord) => void;
  isReadOnly?: boolean;
}

const DEPT_FILTERS: { id: DepartmentFilterMode; label: string }[] = [
  { id: 'all', label: 'همه واحدها' },
  { id: 'crusher', label: 'سنگ‌شکن' },
  { id: 'rawMill', label: 'آسیاب مواد خام' },
  { id: 'kiln', label: 'کوره و پخت' },
  { id: 'cementMill', label: 'آسیاب سیمان' },
];

export const ProductionDailyTable: React.FC<ProductionDailyTableProps> = ({
  records,
  periodTitle,
  targets,
  resolveTargetsForDate,
  activeDept = 'all',
  onDeptChange,
  onEditRow,
  isReadOnly = false,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');

  const filteredRecords = records.filter((rec) => {
    if (!searchQuery.trim()) return true;
    return (
      rec.dayNumber.toString().includes(searchQuery) ||
      rec.jalaliDate.includes(searchQuery) ||
      (rec.notes && rec.notes.includes(searchQuery))
    );
  });

  return (
    <div className="enms-card p-4 space-y-3" dir="rtl">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[var(--color-border)]">
        <div className="flex items-center gap-2 flex-wrap">
          <BarChart3 className="w-4 h-4 text-[var(--color-primary)]" />
          <h3 className="font-bold text-sm text-[var(--color-text-primary)]">
            کارنامه تفکیکی تولید روزانه - {periodTitle}
          </h3>
          <span className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)]">
            {records.length > 0
              ? `${toPersianDigits(records.length)} روز ثبت‌شده`
              : 'بدون رکورد ثبت‌شده'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onDeptChange && (
            <div className="enms-tab-pills text-[11px]">
              {DEPT_FILTERS.map((dept) => (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => onDeptChange(dept.id)}
                  className={`enms-tab-pill ${activeDept === dept.id ? 'active' : ''}`}
                >
                  {dept.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی شماره روز یا توضیحات..."
              className="enms-input text-xs pl-8 w-56"
            />
            <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-2.5" />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--color-border)]">
        <table className="w-full text-right text-xs">
          <thead className="bg-[var(--color-bg-card-subtle)] border-b border-[var(--color-border)] text-[var(--color-text-muted)] font-medium">
            <tr>
              <th className="p-2.5 text-center w-12">روز</th>
              <th className="p-2.5 text-center">تاریخ شمسی</th>

              {activeDept === 'all' && (
                <>
                  <th className="p-2.5 text-center">خوراک کوره (ton)</th>
                  <th className="p-2.5 text-center">کلینکر (ton)</th>
                  <th className="p-2.5 text-center">سیمان تیپ ۲ (ton)</th>
                  <th className="p-2.5 text-center">سیمان پوزولانی (ton)</th>
                  <th className="p-2.5 text-center font-bold">مجموع سیمان (ton)</th>
                  <th className="p-2.5 text-center">SEC حرارتی</th>
                  <th className="p-2.5 text-center">SEC الکتریکی</th>
                </>
              )}

              {activeDept === 'crusher' && (
                <>
                  <th className="p-2.5 text-center">رس ورودی (ton)</th>
                  <th className="p-2.5 text-center font-bold">تولید سنگ‌شکن (ton)</th>
                  <th className="p-2.5 text-center">برق پست ۱ (kWh)</th>
                  <th className="p-2.5 text-center">SEC سنگ‌شکن (kWh/t)</th>
                </>
              )}

              {activeDept === 'rawMill' && (
                <>
                  <th className="p-2.5 text-center">سنگ‌آهک (ton)</th>
                  <th className="p-2.5 text-center">رس (ton)</th>
                  <th className="p-2.5 text-center font-bold">پودر مواد خام (ton)</th>
                  <th className="p-2.5 text-center">برق پست ۲ (kWh)</th>
                  <th className="p-2.5 text-center">SEC آسیاب مواد (kWh/t)</th>
                </>
              )}

              {activeDept === 'kiln' && (
                <>
                  <th className="p-2.5 text-center">خوراک کوره (ton)</th>
                  <th className="p-2.5 text-center font-bold">تولید کلینکر (ton)</th>
                  <th className="p-2.5 text-center">برق پخت (kWh)</th>
                  <th className="p-2.5 text-center">SEC برق پخت (kWh/t)</th>
                  <th className="p-2.5 text-center">SEC حرارتی (kcal/kg)</th>
                </>
              )}

              {activeDept === 'cementMill' && (
                <>
                  <th className="p-2.5 text-center">سنگ گچ (ton)</th>
                  <th className="p-2.5 text-center font-bold">مجموع سیمان (ton)</th>
                  <th className="p-2.5 text-center">تحویل سیمان (ton)</th>
                  <th className="p-2.5 text-center">برق پست ۵ (kWh)</th>
                  <th className="p-2.5 text-center">SEC آسیاب سیمان (kWh/t)</th>
                </>
              )}

              <th className="p-2.5">رویدادهای فرآیندی</th>
              <th className="p-2.5 text-center w-10">ویرایش</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)] font-mono">
            {filteredRecords.length === 0 && (
              <tr>
                <td
                  colSpan={12}
                  className="p-8 text-center font-sans text-xs text-[var(--color-text-muted)] bg-[var(--color-bg-card-subtle)]/40"
                >
                  {records.length === 0
                    ? `برای بازه زمانی «${periodTitle}» هیچ رکورد تولید یا مصرف انرژی ثبت نشده است.`
                    : 'هیچ ردیفی منطبق با عبارت جستجو یافت نشد.'}
                </td>
              </tr>
            )}
            {filteredRecords.map((row, idx) => {
              const rowTargets = resolveTargetsForDate
                ? resolveTargetsForDate(row.jalaliDate)
                : targets;

              return (
                <tr key={`${row.jalaliDate || row.dayNumber}-${idx}`} className="hover:bg-[var(--color-bg-card-subtle)]/50 transition-colors">
                  <td className="p-2.5 text-center font-bold text-[var(--color-primary)]">
                    {toPersianDigits(row.dayNumber)}
                  </td>
                  <td className="p-2.5 text-center text-[var(--color-text-secondary)] whitespace-nowrap">
                    {toPersianDigits(row.jalaliDate)}
                  </td>

                  {activeDept === 'all' && (
                    <>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.kilnFeedTon))}</td>
                      <td className="p-2.5 text-center font-bold text-amber-500">
                        {toPersianDigits(formatPersianNumber(row.clinkerTon))}
                      </td>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.cementType2Ton))}</td>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.cementPuzzolanicTon))}</td>
                      <td className="p-2.5 text-center font-bold text-cyan-600 dark:text-cyan-400">
                        {toPersianDigits(formatPersianNumber(row.totalCementTon))}
                      </td>
                      <td className="p-2.5 text-center font-bold">
                        {row.secThermalKcalKg > 0 ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded ${
                              row.secThermalKcalKg > rowTargets.kilnThermal
                                ? 'bg-rose-500/15 text-rose-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                            }`}
                            title={`هدف: ${toPersianDigits(rowTargets.kilnThermal)} kcal/kg`}
                          >
                            {toPersianDigits(row.secThermalKcalKg)}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-center font-bold">
                        {row.secElectricalKwhTon > 0 ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded ${
                              row.secElectricalKwhTon > rowTargets.totalElectricSec
                                ? 'bg-rose-500/15 text-rose-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                            }`}
                            title={`هدف: ${toPersianDigits(rowTargets.totalElectricSec)} kWh/t`}
                          >
                            {toPersianDigits(row.secElectricalKwhTon)}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">-</span>
                        )}
                      </td>
                    </>
                  )}

                  {activeDept === 'crusher' && (
                    <>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.crusherClayTon))}</td>
                      <td className="p-2.5 text-center font-bold text-cyan-500">
                        {toPersianDigits(formatPersianNumber(row.crusherTon))}
                      </td>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.crusherKwh))}</td>
                      <td className="p-2.5 text-center font-bold">
                        {row.crusherSecKwhTon > 0 ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded ${
                              row.crusherSecKwhTon > rowTargets.crusher
                                ? 'bg-rose-500/15 text-rose-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                            }`}
                            title={`هدف: ${toPersianDigits(rowTargets.crusher)} kWh/t`}
                          >
                            {toPersianDigits(row.crusherSecKwhTon.toFixed(2))}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">-</span>
                        )}
                      </td>
                    </>
                  )}

                  {activeDept === 'rawMill' && (
                    <>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.rawMillLimestoneTon))}</td>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.rawMillClayTon))}</td>
                      <td className="p-2.5 text-center font-bold text-blue-500">
                        {toPersianDigits(formatPersianNumber(row.rawMealTon))}
                      </td>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.rawMillKwh))}</td>
                      <td className="p-2.5 text-center font-bold">
                        {row.rawMillSecKwhTon > 0 ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded ${
                              row.rawMillSecKwhTon > rowTargets.rawMill
                                ? 'bg-rose-500/15 text-rose-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                            }`}
                            title={`هدف: ${toPersianDigits(rowTargets.rawMill)} kWh/t`}
                          >
                            {toPersianDigits(row.rawMillSecKwhTon.toFixed(2))}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">-</span>
                        )}
                      </td>
                    </>
                  )}

                  {activeDept === 'kiln' && (
                    <>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.kilnFeedTon))}</td>
                      <td className="p-2.5 text-center font-bold text-amber-500">
                        {toPersianDigits(formatPersianNumber(row.clinkerTon))}
                      </td>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.kilnKwh))}</td>
                      <td className="p-2.5 text-center font-bold">
                        {row.kilnElecSecKwhTon > 0 ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded ${
                              row.kilnElecSecKwhTon > rowTargets.kilnElec
                                ? 'bg-rose-500/15 text-rose-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                            }`}
                            title={`هدف: ${toPersianDigits(rowTargets.kilnElec)} kWh/t`}
                          >
                            {toPersianDigits(row.kilnElecSecKwhTon.toFixed(2))}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">-</span>
                        )}
                      </td>
                      <td className="p-2.5 text-center font-bold">
                        {row.secThermalKcalKg > 0 ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded ${
                              row.secThermalKcalKg > rowTargets.kilnThermal
                                ? 'bg-rose-500/15 text-rose-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                            }`}
                            title={`هدف: ${toPersianDigits(rowTargets.kilnThermal)} kcal/kg`}
                          >
                            {toPersianDigits(row.secThermalKcalKg.toFixed(1))}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">-</span>
                        )}
                      </td>
                    </>
                  )}

                  {activeDept === 'cementMill' && (
                    <>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.gypsumTon))}</td>
                      <td className="p-2.5 text-center font-bold text-purple-500">
                        {toPersianDigits(formatPersianNumber(row.totalCementTon))}
                      </td>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.dispatchTon))}</td>
                      <td className="p-2.5 text-center">{toPersianDigits(formatPersianNumber(row.cementMillKwh))}</td>
                      <td className="p-2.5 text-center font-bold">
                        {row.cementMillSecKwhTon > 0 ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded ${
                              row.cementMillSecKwhTon > rowTargets.cementMill
                                ? 'bg-rose-500/15 text-rose-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                            }`}
                            title={`هدف: ${toPersianDigits(rowTargets.cementMill)} kWh/t`}
                          >
                            {toPersianDigits(row.cementMillSecKwhTon.toFixed(2))}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-muted)]">-</span>
                        )}
                      </td>
                    </>
                  )}

                  <td className="p-2.5 text-[11px] font-sans text-[var(--color-text-muted)] max-w-sm truncate" title={row.notes}>
                    {row.notes || '-'}
                  </td>
                  <td className="p-2.5 text-center font-sans">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => onEditRow(row)}
                      className="p-1 rounded text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-hover)] disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                      title={
                        isReadOnly
                          ? 'ویرایش در حالت قفل ممیزی یا نقش ممیز غیرفعال است'
                          : 'ویرایش مقادیر روز'
                      }
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ProductionDailyTable;