import React from 'react';
import { TimeFilterMode } from '../types';
import {
  JALALI_MONTHS,
  JALALI_SEASONS,
  JalaliMonthMeta,
  PeriodDataCoverage,
  formatPeriodKeyLabel,
  getPersianMonthNameByCode,
} from '../../../../../services/calendar';
import { PeriodSelector } from '../../../../../components/common/PeriodSelector';

export type { JalaliMonthMeta, PeriodDataCoverage };
export { JALALI_MONTHS, JALALI_SEASONS, getPersianMonthNameByCode };
export const formatPeriodKeyReadable = formatPeriodKeyLabel;

interface ProductionPeriodPickerProps {
  mode: TimeFilterMode;
  selectedPeriod: string;
  selectedSeasonYear: string;
  selectedSeason: string;
  selectedYear: string;
  availableYears: string[];
  periodCoverage: Record<string, PeriodDataCoverage>;
  latestValidPeriod: string;
  currentHasData: boolean;
  onSelectMonthly: (periodKey: string) => void;
  onSelectSeasonal: (year: string, seasonId: string) => void;
  onSelectYearly: (year: string) => void;
  onJumpToLatest: () => void;
}

/**
 * پوسته سازگار برای کامپوننت مشترک PeriodSelector با استفاده از ماژول مرکزی تقویم
 */
export const ProductionPeriodPicker: React.FC<ProductionPeriodPickerProps> = ({
  mode,
  selectedPeriod,
  selectedSeasonYear,
  selectedSeason,
  selectedYear,
  availableYears,
  periodCoverage,
  latestValidPeriod,
  currentHasData,
  onSelectMonthly,
  onSelectSeasonal,
  onSelectYearly,
  onJumpToLatest,
}) => {
  return (
    <PeriodSelector
      mode={mode}
      value={selectedPeriod}
      seasonYear={selectedSeasonYear}
      season={selectedSeason}
      year={selectedYear}
      availableYears={availableYears}
      periodCoverage={periodCoverage}
      latestValidPeriod={latestValidPeriod}
      currentHasData={currentHasData}
      onSelectMonthly={onSelectMonthly}
      onSelectSeasonal={onSelectSeasonal}
      onSelectYearly={onSelectYearly}
      onJumpToLatest={onJumpToLatest}
      showStepButtons
    />
  );
};

export default ProductionPeriodPicker;
