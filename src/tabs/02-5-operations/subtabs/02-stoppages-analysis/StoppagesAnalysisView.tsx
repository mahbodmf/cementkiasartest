import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Clock, Search, Download, RefreshCw, BarChart3, ChevronDown, ChevronUp } from 'lucide-react';
import { toPersianDigits } from '../../../../utils/persianUtils';
import { PeriodSelector } from '../../../../components/common/PeriodSelector';
import { PeriodDataCoverage, sortPeriodKeys } from '../../../../services/calendar';
import { useTheme } from '../../../../context/ThemeContext';
import { DATA_MANIFEST, fetchPublicJson } from '../../../../services/dataManifest';

interface StoppagesAnalysisViewProps {
  externalPeriodKey?: string;
}

function parseDurationHours(val?: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (!val || typeof val !== 'string') return 0;
  const parts = val.trim().split(':').map((p) => Number(p) || 0);
  if (parts.length === 0) return 0;
  return (parts[0] || 0) + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600;
}

export const StoppagesAnalysisView: React.FC<StoppagesAnalysisViewProps> = ({ externalPeriodKey }) => {
  const { isDark } = useTheme();
  const [allStopsData, setAllStopsData] = useState<Record<string, any>>({});
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDept, setSelectedDept] = useState<'all' | 'kiln' | 'cementMill' | 'rawMill' | 'crusher'>('all');
  const [showChart, setShowChart] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const fetchStopsLog = async () => {
      setIsLoading(true);
      try {
        const saved = localStorage.getItem('cement_stops_logs');
        if (saved) {
          const parsed = JSON.parse(saved);
          setAllStopsData(parsed);
          const keys = Object.keys(parsed).sort();
          if (keys.length > 0) setSelectedPeriod(externalPeriodKey && parsed[externalPeriodKey] ? externalPeriodKey : keys[keys.length - 1]);
        } else {
          // مسیر استاندارد مانیفست داده‌های عملیات کارخانه
          const json = await fetchPublicJson<Record<string, any>>(
            DATA_MANIFEST.operationsLogs.departmentStops
          ).catch(() => null);

          if (json) {
            setAllStopsData(json);
            localStorage.setItem('cement_stops_logs', JSON.stringify(json));
            const keys = Object.keys(json).sort();
            if (keys.length > 0) setSelectedPeriod(externalPeriodKey && json[externalPeriodKey] ? externalPeriodKey : keys[keys.length - 1]);
          }
        }
      } catch (err) {
        console.error('Error fetching stops log:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchStopsLog();
  }, [externalPeriodKey]);

  useEffect(() => {
    if (externalPeriodKey && allStopsData[externalPeriodKey]) {
      setSelectedPeriod(externalPeriodKey);
    }
  }, [externalPeriodKey, allStopsData]);

  const currentMonthData = allStopsData[selectedPeriod] || {};
  const daysList: any[] = currentMonthData.days || [];

  const filteredDays = useMemo(() => {
    return daysList.filter((d: any) => {
      const matchSearch =
        d.dayNumber.toString().includes(searchQuery) ||
        (d.jalaliDate && d.jalaliDate.includes(searchQuery)) ||
        Object.values(d.departments || {}).some((dept: any) => dept.stopCauses && dept.stopCauses.includes(searchQuery));
      return matchSearch;
    });
  }, [daysList, searchQuery]);

  // خلاصه تجمیعی ادغام‌شده ساعات کارکرد و توقف هر واحد (جایگزین نمودار تکراری پایش عملکرد)
  const deptSummaryChartData = useMemo(() => {
    const totals = {
      kiln: { name: 'کوره پخت', run: 0, stop: 0 },
      cementMill: { name: 'آسیاب سیمان', run: 0, stop: 0 },
      rawMill: { name: 'آسیاب مواد', run: 0, stop: 0 },
      crusher: { name: 'سنگ‌شکن', run: 0, stop: 0 },
    };
    daysList.forEach((d: any) => {
      (['kiln', 'cementMill', 'rawMill', 'crusher'] as const).forEach((k) => {
        totals[k].run += parseDurationHours(d.departments?.[k]?.runHours);
        totals[k].stop += parseDurationHours(d.departments?.[k]?.stopHours);
      });
    });

    const keys: Array<keyof typeof totals> =
      selectedDept === 'all' ? ['kiln', 'cementMill', 'rawMill', 'crusher'] : [selectedDept];

    return keys.map((k) => ({
      department: totals[k].name,
      runHours: Math.round(totals[k].run * 10) / 10,
      stopHours: Math.round(totals[k].stop * 10) / 10,
      availabilityPct:
        totals[k].run + totals[k].stop > 0
          ? Math.round((totals[k].run / (totals[k].run + totals[k].stop)) * 1000) / 10
          : 0,
    }));
  }, [daysList, selectedDept]);

  const handleExportExcel = () => {
    if (daysList.length === 0) return;
    const rows = daysList.map((d: any) => ({
      'روز': d.dayNumber,
      'تاریخ': d.jalaliDate,
      'کارکرد کوره': d.departments?.kiln?.runHours || '-',
      'توقف کوره': d.departments?.kiln?.stopHours || '-',
      'علل توقف کوره': d.departments?.kiln?.stopCauses || '-',
      'کارکرد آسیاب سیمان': d.departments?.cementMill?.runHours || '-',
      'توقف آسیاب سیمان': d.departments?.cementMill?.stopHours || '-',
      'علل توقف آسیاب سیمان': d.departments?.cementMill?.stopCauses || '-',
      'کارکرد آسیاب مواد': d.departments?.rawMill?.runHours || '-',
      'توقف آسیاب مواد': d.departments?.rawMill?.stopHours || '-',
      'علل توقف آسیاب مواد': d.departments?.rawMill?.stopCauses || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'توقفات');
    XLSX.writeFile(wb, `گزارش_توقفات_کارخانه_${selectedPeriod}.xlsx`);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-12 text-[var(--color-text-muted)] gap-2">
        <RefreshCw className="w-5 h-5 animate-spin text-[var(--color-primary)]" />
        <span>در حال بارگذاری پایگاه داده توقفات خطوط...</span>
      </div>
    );
  }

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const textColor = isDark ? '#94a3b8' : '#64748b';

  return (
    <div className="flex flex-col gap-4 text-xs animate-fadeIn" dir="rtl">
      <div className="enms-card p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--color-border-subtle)]">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[var(--color-warning-bg)] border border-[var(--color-warning)]/30 flex items-center justify-center text-[var(--color-warning)]">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-[var(--color-text-primary)]">
                  پایش توقفات و کارکرد خطوط دپارتمان‌ها (Line Downtime Tracking)
                </h2>
                <span className="enms-badge badge-warning text-[10px]">بخش عملیات کارخانه</span>
              </div>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                ساعات کارکرد، ساعات توقف و گزارش علل ریشه‌ای توقفات کوره، آسیاب سیمان، آسیاب مواد و سنگ‌شکن
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <PeriodSelector
              mode="monthly"
              value={selectedPeriod}
              availableKeys={sortPeriodKeys(Object.keys(allStopsData))}
              periodCoverage={Object.entries(allStopsData).reduce<Record<string, PeriodDataCoverage>>(
                (acc, [k, v]) => {
                  const days = Array.isArray(v?.days) ? v.days.length : 0;
                  acc[k] = { recordCount: days, hasData: days > 0 };
                  return acc;
                },
                {}
              )}
              monthNameOverrides={Object.entries(allStopsData).reduce<Record<string, string>>(
                (acc, [k, v]) => {
                  if (typeof v?.monthName === 'string' && v.monthName.trim()) acc[k] = v.monthName.trim();
                  return acc;
                },
                {}
              )}
              onSelectMonthly={setSelectedPeriod}
              monthlyOnly
              compact
              showStepButtons
            />

            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی روز یا علت توقف..."
                className="enms-input text-xs pl-8 w-56"
              />
              <Search className="w-3.5 h-3.5 text-[var(--color-text-muted)] absolute left-2.5 top-2.5" />
            </div>

            <button
              type="button"
              onClick={() => setShowChart((prev) => !prev)}
              className="enms-button enms-button-secondary text-xs flex items-center gap-1.5"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[var(--color-warning)]" />
              <span>نمودار تجمیعی</span>
              {showChart ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            <button onClick={handleExportExcel} className="enms-button enms-button-secondary text-xs flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-[var(--color-primary)]" />
              <span>اکسل توقفات</span>
            </button>
          </div>
        </div>

        {/* فیلتر تفکیک دپارتمان */}
        <div className="flex items-center gap-2 mt-3 pt-1 flex-wrap">
          <span className="text-[11px] text-[var(--color-text-muted)]">تجهیز مورد بررسی:</span>
          <div className="enms-tab-pills text-xs">
            {(['all', 'kiln', 'cementMill', 'rawMill', 'crusher'] as const).map((d) => {
              const labels = {
                all: 'تمام خطوط',
                kiln: 'کوره پخت',
                cementMill: 'آسیاب سیمان',
                rawMill: 'آسیاب مواد',
                crusher: 'سنگ‌شکن',
              };
              return (
                <button
                  key={d}
                  onClick={() => setSelectedDept(d)}
                  className={`enms-tab-pill ${selectedDept === d ? 'active' : ''}`}
                >
                  {labels[d]}
                </button>
              );
            })}
          </div>
        </div>

        {/* نمودار یکپارچه و فشرده کارکرد و توقف واحدها (ادغام‌شده از بخش پایش عملکرد) */}
        {showChart && deptSummaryChartData.length > 0 && daysList.length > 0 && (
          <div className="mt-4 pt-4 border-t border-[var(--color-border-subtle)]">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-3">
              {deptSummaryChartData.map((item) => (
                <div
                  key={item.department}
                  className="p-2.5 rounded-xl bg-[var(--color-bg-card-subtle)] border border-[var(--color-border)] flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-[11px] font-bold text-[var(--color-text-primary)]">{item.department}</div>
                    <div className="text-[10px] text-[var(--color-text-muted)] font-mono mt-0.5">
                      کارکرد: {toPersianDigits(item.runHours)}h | توقف: {toPersianDigits(item.stopHours)}h
                    </div>
                  </div>
                  <span
                    className={`enms-badge font-mono ${
                      item.availabilityPct >= 85 ? 'badge-success' : 'badge-warning'
                    }`}
                  >
                    {toPersianDigits(item.availabilityPct)}٪
                  </span>
                </div>
              ))}
            </div>

            <div className="w-full h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptSummaryChartData} margin={{ top: 8, right: 10, left: 10, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="department" tick={{ fill: textColor, fontSize: 11 }} />
                  <YAxis tick={{ fill: textColor, fontSize: 11 }} tickFormatter={(val) => `${toPersianDigits(val)}h`} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      return (
                        <div className="p-2.5 bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-lg shadow-xl text-xs text-[var(--color-text-primary)]">
                          <div className="font-bold text-[var(--color-primary)] mb-1">{label}</div>
                          {payload.map((entry, idx) => (
                            <div key={idx} className="flex justify-between gap-4 py-0.5">
                              <span className="text-[var(--color-text-muted)]">{entry.name}:</span>
                              <span className="font-mono font-bold">{toPersianDigits(Number(entry.value).toFixed(1))} ساعت</span>
                            </div>
                          ))}
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="runHours" name="ساعات کارکرد" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="stopHours" name="ساعات توقف" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* جدول داده‌های روزانه */}
      <div className="enms-table-container">
        <table className="enms-table">
          <thead>
            <tr>
              <th className="text-center w-12">روز</th>
              <th className="text-center whitespace-nowrap">تاریخ</th>
              {(selectedDept === 'all' || selectedDept === 'kiln') && (
                <>
                  <th className="text-center text-[var(--color-warning)]">کارکرد کوره</th>
                  <th className="text-center text-[var(--color-danger)]">توقف کوره</th>
                  <th>علل توقف کوره</th>
                </>
              )}
              {(selectedDept === 'all' || selectedDept === 'cementMill') && (
                <>
                  <th className="text-center text-[var(--color-info)]">کارکرد آسیاب سیمان</th>
                  <th className="text-center text-[var(--color-danger)]">توقف آسیاب</th>
                  <th>علل توقف آسیاب سیمان</th>
                </>
              )}
              {(selectedDept === 'all' || selectedDept === 'rawMill') && (
                <>
                  <th className="text-center text-[var(--color-purple)]">کارکرد آسیاب مواد</th>
                  <th className="text-center text-[var(--color-danger)]">توقف مواد</th>
                  <th>علل توقف آسیاب مواد</th>
                </>
              )}
              {selectedDept === 'crusher' && (
                <>
                  <th className="text-center text-[var(--color-primary)]">کارکرد سنگ‌شکن</th>
                  <th className="text-center text-[var(--color-danger)]">توقف سنگ‌شکن</th>
                  <th>علل توقف سنگ‌شکن</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="font-mono text-[11px]">
            {filteredDays.map((d: any, idx: number) => (
              <tr key={d.id || `${d.jalaliDate || d.dayNumber}-${idx}`}>
                <td className="text-center font-bold text-[var(--color-primary)]">{toPersianDigits(d.dayNumber)}</td>
                <td className="text-center text-[var(--color-text-muted)] whitespace-nowrap">{toPersianDigits(d.jalaliDate)}</td>

                {(selectedDept === 'all' || selectedDept === 'kiln') && (
                  <>
                    <td className="text-center text-[var(--color-text-secondary)]">{toPersianDigits(d.departments?.kiln?.runHours || '-')}</td>
                    <td className="text-center text-[var(--color-danger)] font-bold">{toPersianDigits(d.departments?.kiln?.stopHours || '-')}</td>
                    <td className="font-sans text-[var(--color-text-primary)] max-w-xs truncate" title={d.departments?.kiln?.stopCauses}>
                      {d.departments?.kiln?.stopCauses || '-'}
                    </td>
                  </>
                )}

                {(selectedDept === 'all' || selectedDept === 'cementMill') && (
                  <>
                    <td className="text-center text-[var(--color-text-secondary)]">{toPersianDigits(d.departments?.cementMill?.runHours || '-')}</td>
                    <td className="text-center text-[var(--color-danger)] font-bold">{toPersianDigits(d.departments?.cementMill?.stopHours || '-')}</td>
                    <td className="font-sans text-[var(--color-text-primary)] max-w-xs truncate" title={d.departments?.cementMill?.stopCauses}>
                      {d.departments?.cementMill?.stopCauses || '-'}
                    </td>
                  </>
                )}

                {(selectedDept === 'all' || selectedDept === 'rawMill') && (
                  <>
                    <td className="text-center text-[var(--color-text-secondary)]">{toPersianDigits(d.departments?.rawMill?.runHours || '-')}</td>
                    <td className="text-center text-[var(--color-danger)] font-bold">{toPersianDigits(d.departments?.rawMill?.stopHours || '-')}</td>
                    <td className="font-sans text-[var(--color-text-primary)] max-w-xs truncate" title={d.departments?.rawMill?.stopCauses}>
                      {d.departments?.rawMill?.stopCauses || '-'}
                    </td>
                  </>
                )}

                {selectedDept === 'crusher' && (
                  <>
                    <td className="text-center text-[var(--color-text-secondary)]">{toPersianDigits(d.departments?.crusher?.runHours || '-')}</td>
                    <td className="text-center text-[var(--color-danger)] font-bold">{toPersianDigits(d.departments?.crusher?.stopHours || '-')}</td>
                    <td className="font-sans text-[var(--color-text-primary)] max-w-xs truncate" title={d.departments?.crusher?.stopCauses}>
                      {d.departments?.crusher?.stopCauses || '-'}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default StoppagesAnalysisView;