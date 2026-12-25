export interface BackupVersionCheckResult {
  allowed: boolean;
  backupVersion: string | null;
  currentVersion: string;
  status: 'compatible-same' | 'compatible-upgrade' | 'blocked-downgrade' | 'blocked-format' | 'unversioned-legacy';
  reason: string;
}

const KNOWN_BACKUP_FORMATS = new Set([
  'ARCTISOS-HOST-BACKUP-V2',
  'ARCTISOS-PQC-BACKUP-V1',
  'ARCTISOS-PLAIN-CONFIG-V1',
  'ARCTISOS-EMERGENCY-VAULT-V1',
]);

export function parseSemver(raw: string | null | undefined): [number, number, number] | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^v/i, '');
  const m = cleaned.match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : 0];
}

/**
 * Compares two semantic version strings (a vs b).
 * Returns < 0 if a < b, 0 if a === b, > 0 if a > b.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function extractBackupVersion(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const candidates: unknown[] = [
    obj.minTargetVersion,
    obj.arctisVersion,
    obj.apiVersion,
    obj.backupVersion,
    (obj.nasConfig as Record<string, unknown> | undefined)?.minTargetVersion,
    (obj.nasConfig as Record<string, unknown> | undefined)?.arctisVersion,
    (obj.nasConfig as Record<string, unknown> | undefined)?.apiVersion,
    (obj.state as Record<string, unknown> | undefined)?.arctisVersion,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && parseSemver(c)) {
      return c.trim().replace(/^v/i, '');
    }
  }
  return null;
}

/**
 * Enforces the ArctisOS Backup Recovery Version Lock:
 * A backup created on version X (e.g. 2.56.0) may ONLY be restored onto version X (2.56.0)
 * or a newer version (> 2.56.0) — NEVER onto an older ArctisOS version (e.g. 2.55.0).
 */
export function checkBackupRestoreCompatibility(
  payload: unknown,
  currentVersion: string
): BackupVersionCheckResult {
  const cleanCurrent = currentVersion.trim().replace(/^v/i, '');
  if (!payload || typeof payload !== 'object') {
    return {
      allowed: false,
      backupVersion: null,
      currentVersion: cleanCurrent,
      status: 'blocked-format',
      reason: 'Ungültige Backup-Struktur.',
    };
  }
  const obj = payload as Record<string, unknown>;
  if (typeof obj.format === 'string' && !KNOWN_BACKUP_FORMATS.has(obj.format)) {
    return {
      allowed: false,
      backupVersion: extractBackupVersion(obj),
      currentVersion: cleanCurrent,
      status: 'blocked-format',
      reason: `Backup-Recovery-Sperre: Unbekanntes oder neueres Backup-Format "${obj.format}" wird von ArctisOS v${cleanCurrent} nicht unterstützt.`,
    };
  }

  const backupVersion = extractBackupVersion(obj);
  if (!backupVersion) {
    return {
      allowed: true,
      backupVersion: null,
      currentVersion: cleanCurrent,
      status: 'unversioned-legacy',
      reason: `Älteres Backup ohne Versionsstempel erkannt — Import auf ArctisOS v${cleanCurrent} zulässig.`,
    };
  }

  const cmp = compareSemver(cleanCurrent, backupVersion);
  if (cmp < 0) {
    return {
      allowed: false,
      backupVersion,
      currentVersion: cleanCurrent,
      status: 'blocked-downgrade',
      reason: `Backup-Recovery-Sperre: Dieses Backup stammt aus ArctisOS v${backupVersion} und ist gesperrt für die ältere Version v${cleanCurrent}. Wiederherstellung ist ausschließlich auf v${backupVersion} oder neuer zulässig.`,
    };
  }

  if (cmp === 0) {
    return {
      allowed: true,
      backupVersion,
      currentVersion: cleanCurrent,
      status: 'compatible-same',
      reason: `Backup-Version v${backupVersion} stimmt exakt mit ArctisOS v${cleanCurrent} überein.`,
    };
  }

  return {
    allowed: true,
    backupVersion,
    currentVersion: cleanCurrent,
    status: 'compatible-upgrade',
    reason: `Backup-Version v${backupVersion} ist mit dem neueren Zielsystem ArctisOS v${cleanCurrent} kompatibel.`,
  };
}
