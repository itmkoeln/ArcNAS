import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type QuotaMemberRole = 'admin' | 'family' | 'team' | 'guest';

export interface FamilyQuotaMember {
  id: string;
  username: string;
  role: QuotaMemberRole;
  dataset: string;
  quotaGb: number;
  usedGb: number;
  softLimitPct: number;
  smbEnabled: boolean;
}

export interface FamilyQuotaSummary {
  totalMembers: number;
  totalAllocatedGb: number;
  totalUsedGb: number;
  warningCount: number;
  utilizationPct: number;
}

export const DEFAULT_FAMILY_QUOTA_MEMBERS: FamilyQuotaMember[] = [
  { id: 'q-admin', username: 'thomas', role: 'admin', dataset: 'tank/home/thomas', quotaGb: 4000, usedGb: 1420, softLimitPct: 85, smbEnabled: true },
  { id: 'q-family-1', username: 'anna', role: 'family', dataset: 'tank/home/anna', quotaGb: 2000, usedGb: 1180, softLimitPct: 85, smbEnabled: true },
  { id: 'q-team-1', username: 'studio', role: 'team', dataset: 'tank/team/studio', quotaGb: 6000, usedGb: 4920, softLimitPct: 80, smbEnabled: true },
  { id: 'q-guest-1', username: 'gast-upload', role: 'guest', dataset: 'tank/guests/upload', quotaGb: 250, usedGb: 42, softLimitPct: 75, smbEnabled: true },
];

export function evaluateFamilyQuotas(members: FamilyQuotaMember[]): FamilyQuotaSummary {
  const totalAllocatedGb = members.reduce((s, m) => s + m.quotaGb, 0);
  const totalUsedGb = members.reduce((s, m) => s + m.usedGb, 0);
  const warningCount = members.filter((m) => (m.quotaGb > 0 ? (m.usedGb / m.quotaGb) * 100 >= m.softLimitPct : false)).length;
  const utilizationPct = totalAllocatedGb > 0 ? Number(((totalUsedGb / totalAllocatedGb) * 100).toFixed(1)) : 0;
  return {
    totalMembers: members.length,
    totalAllocatedGb,
    totalUsedGb,
    warningCount,
    utilizationPct,
  };
}

export function generateQuotaEnforcementScript(members: FamilyQuotaMember[]): string {
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} — ZFS / Btrfs Speicher-Kontingente anwenden`,
    ...members.map((m) =>
      m.dataset.startsWith('btrfs/')
        ? `sudo btrfs qgroup limit ${m.quotaGb}G /mnt/${m.dataset}`
        : `sudo zfs set refquota=${m.quotaGb}G ${m.dataset}`
    ),
  ].join('\n');
}

export function buildFamilyQuotasEvidenceReport(
  hostname: string,
  members: FamilyQuotaMember[]
): { filename: string; text: string; sha256: string } {
  const summary = evaluateFamilyQuotas(members);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Familien- & Team-Freigaben mit Kontingenten`,
    '========================================================================',
    `Host: ${hostname} | Profile: ${summary.totalMembers} | Belegt: ${summary.totalUsedGb}/${summary.totalAllocatedGb} GiB (${summary.utilizationPct}%)`,
    `Soft-Limit-Warnungen: ${summary.warningCount}`,
    '',
    ...members.map((m) => {
      const pct = m.quotaGb > 0 ? Math.round((m.usedGb / m.quotaGb) * 100) : 0;
      return `  - ${m.username} [${m.role}] · ${m.dataset} · ${m.usedGb}/${m.quotaGb} GiB (${pct} %, Warnung ab ${m.softLimitPct}%)`;
    }),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-family-quotas-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
