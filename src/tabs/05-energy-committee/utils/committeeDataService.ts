import { DATA_MANIFEST, fetchPublicJson } from '../../../services/dataManifest';

export type GovernanceFileName =
  | 'committee-charter.json'
  | 'committee-members.json'
  | 'meeting-minutes.json'
  | 'action-items.json';

const GOVERNANCE_MANIFEST_MAP: Record<GovernanceFileName, string> = {
  'committee-charter.json': DATA_MANIFEST.committee.charter,
  'committee-members.json': DATA_MANIFEST.committee.members,
  'meeting-minutes.json': DATA_MANIFEST.committee.meetingMinutes,
  'action-items.json': DATA_MANIFEST.committee.actionItems,
};

export function getGovernanceFilePath(filename: GovernanceFileName): string {
  return GOVERNANCE_MANIFEST_MAP[filename];
}

/**
 * واکشی سخت‌گیرانه فایل‌های JSON کمیته انرژی از مسیر استاندارد public/data/05-energy-committee/
 * بدون جایگزینی خاموش داده ساختگی در صورت خطا یا نامعتبر بودن فایل.
 */
export async function fetchGovernanceJson<T>(
  filename: GovernanceFileName,
  forceRefresh = false
): Promise<T> {
  const url = GOVERNANCE_MANIFEST_MAP[filename];
  return fetchPublicJson<T>(url, { forceRefresh });
}
