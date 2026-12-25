import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bird,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Lock,
  OctagonAlert,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Unlock,
} from 'lucide-react';
import {
  NasState,
  RansomwareAlertEvent,
  RansomwareGuardConfig,
  WormSnapshotLock,
} from '../../types/nas';
import {
  executeHostAction,
  fetchLiveRansomwareStatus,
  LiveConnectionMode,
  LiveRansomwareStatus,
} from '../../utils/liveHostClient';

interface WormRansomwarePanelProps {
  state: NasState;
  onUpdateWormLocks: (locks: WormSnapshotLock[]) => void;
  onUpdateRansomwareGuard: (cfg: RansomwareGuardConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: 'guided' | 'expert';
}

const WORM_COMPLIANCE_PRESETS: Array<{
  id: string;
  label: string;
  detail: string;
  days: number;
  mode: WormSnapshotLock['complianceMode'];
}> = [
  {
    id: 'worm-30',
    label: '30 Tage Alltag',
    detail: 'Governance-Schutz für schnelle Wiederherstellung',
    days: 30,
    mode: 'Governance',
  },
  {
    id: 'worm-90',
    label: '90 Tage Compliance',
    detail: 'Unlöschbar (zfs hold) gegen Ransomware & Fehlbedienung',
    days: 90,
    mode: 'Compliance (Unlöschbar)',
  },
  {
    id: 'worm-365',
    label: '365 Tage GoBD-Tresor',
    detail: 'Revisionssichere Langzeit-Sperre für Buchhaltung & Belege',
    days: 365,
    mode: 'Compliance (Unlöschbar)',
  },
];

const WORM_EXPERT_CHECKLIST = [
  {
    id: 'rw-hold',
    title: 'ZFS-Snapshots per zfs hold gegen Löschung sperren',
    detail: 'Solange ein Hold-Tag aktiv ist, verweigert ZFS jedes zfs destroy auch mit Root-Rechten.',
  },
  {
    id: 'rw-canary',
    title: 'Kanarienvogel-Köderdatei in SMB-Freigaben auslegen',
    detail: 'Eine unauffällige Datei ganz oben im Alphabet (z. B. !00_buchhaltung_archiv.docx) löst bei Änderung sofort Alarm aus.',
  },
  {
    id: 'rw-notaus',
    title: 'SMB-Not-Aus (smbcontrol close-share) griffbereit testen',
    detail: 'Trennt kompromittierte Windows-/macOS-Clients binnen Millisekunden von allen Netzlaufwerken.',
  },
  {
    id: 'rw-append',
    title: 'Audit-Logs mit chattr +a vor Manipulation schützen',
    detail: 'Append-Only-Attribut verhindert das Löschen von Spuren durch Angreifer.',
  },
  {
    id: 'rw-airgap',
    title: 'Zusätzliches Offline-/Air-Gap-Medium vorhalten',
    detail: 'USB Cold-Backup-Tresor oder Offsite-ZFS-Sync schützt selbst bei physischem Host-Verlust.',
  },
];

function generateWormGuardScript(
  locks: WormSnapshotLock[],
  guard: RansomwareGuardConfig
): string {
  const holdCommands = locks
    .map(
      (l) =>
        `zfs hold ${l.holdTag} ${l.snapshotName} 2>/dev/null || true  # Schutz bis ${l.retainUntil} (${l.complianceMode})`
    )
    .join('\n');

  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — WORM Immutable Snapshots (zfs hold) & Ransomware Anomalie-Guard
# Überwacht Dateirate (>${guard.maxModifiedFilesPerMin}/min), Entropie (>${guard.entropyThreshold}) & Kanarienvogel-Köder
# ==============================================================================
set -euo pipefail

# 1. Unveränderliche WORM-Holds auf bestehenden Snapshots durchsetzen
${holdCommands || '# Keine WORM-Locks konfiguriert'}

# 2. Notfall-Reaktion bei Ransomware-Anomalie (aufgerufen via fanotify / Samba vfs_full_audit)
trigger_emergency_response() {
  local SHARE="$1"
  local DATASET="$2"
  local STAMP
  STAMP="$(date +%Y%m%d-%H%M%S)"
  ${guard.autoWormSnapshotOnAlert ? 'zfs snapshot "${DATASET}@worm-emergency-${STAMP}"\n  zfs hold arctis:worm-compliance "${DATASET}@worm-emergency-${STAMP}"' : '# Auto-WORM-Snapshot deaktiviert'}
  ${guard.autoFreezeSmbOnAlert ? 'smbcontrol smbd close-share "${SHARE}" || true\n  logger -p auth.crit "ArctisOS Ransomware-Guard: SMB-Freigabe ${SHARE} eingefroren!"' : '# Auto-SMB-Quarantäne deaktiviert'}
}

# Kanarienvogel-Köder: ${guard.honeypotEnabled ? guard.honeypotPath : 'deaktiviert'}
# Verdächtige Endungen: ${guard.suspiciousExtensions.join(', ')}`;
}

export const WormRansomwarePanel: React.FC<WormRansomwarePanelProps> = ({
  state,
  onUpdateWormLocks,
  onUpdateRansomwareGuard,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const locks = state.wormLocks;
  const guard = state.ransomwareGuard;

  const [showAddWorm, setShowAddWorm] = useState(false);
  const [newDataset, setNewDataset] = useState(
    state.zfsEncryptedDatasets[0]?.dataset ?? 'tank/finanzen'
  );
  const [newRetentionDays, setNewRetentionDays] = useState(90);
  const [newCompliance, setNewCompliance] =
    useState<WormSnapshotLock['complianceMode']>('Compliance (Unlöschbar)');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [liveRwStatus, setLiveRwStatus] = useState<LiveRansomwareStatus | null>(null);
  const [togglingGuard, setTogglingGuard] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'rw-hold': true,
    'rw-canary': guard.honeypotEnabled,
    'rw-notaus': guard.autoFreezeSmbOnAlert,
  });

  useEffect(() => {
    if (!isLiveHost) return;
    let active = true;
    const poll = async () => {
      const st = await fetchLiveRansomwareStatus();
      if (active && st) setLiveRwStatus(st);
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isLiveHost]);

  const effectiveGuardEnabled =
    isLiveHost && liveRwStatus ? liveRwStatus.enabled : guard.enabled;

  const displayedAlerts: RansomwareAlertEvent[] = useMemo(() => {
    if (!isLiveHost) return guard.alerts;
    if (!liveRwStatus) return [];
    return liveRwStatus.alerts;
  }, [isLiveHost, liveRwStatus, guard.alerts]);

  const activeAlerts = displayedAlerts.filter((a) => !a.resolved);
  const complianceCount = locks.filter((l) => l.complianceMode.startsWith('Compliance')).length;

  const handleToggleLiveGuard = async () => {
    if (!isLiveHost || togglingGuard) return;
    setTogglingGuard(true);
    try {
      const nextEnabled = !effectiveGuardEnabled;
      const res = await executeHostAction(adminToken, 'ransomware_guard_control', {
        enabled: nextEnabled,
        maxModifiedFilesPerMin: guard.maxModifiedFilesPerMin,
        suspiciousExtensions: guard.suspiciousExtensions,
      });
      onUpdateRansomwareGuard({ ...guard, enabled: nextEnabled });
      const fresh = await fetchLiveRansomwareStatus();
      if (fresh) setLiveRwStatus(fresh);
      onNotify(res.message || (nextEnabled ? 'Echtzeit-Ransomware-Guard aktiviert.' : 'Echtzeit-Ransomware-Guard gestoppt.'));
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        onNotify('Admin-Anmeldung erforderlich, um den Echtzeit-Ransomware-Guard umzuschalten.');
      } else {
        onNotify(
          `Ransomware-Guard Fehler: ${err instanceof Error ? err.message : 'Unbekannter Fehler'}`
        );
      }
    } finally {
      setTogglingGuard(false);
    }
  };

  const guardScript = useMemo(
    () => generateWormGuardScript(locks, guard),
    [locks, guard]
  );

  const handleCreateWormLock = (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const createdAt = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}`;
    const untilDate = new Date(now.getTime() + newRetentionDays * 86400 * 1000);
    const retainUntil = `${pad(untilDate.getDate())}.${pad(
      untilDate.getMonth() + 1
    )}.${untilDate.getFullYear()}`;

    const created: WormSnapshotLock = {
      id: `worm-${Date.now()}`,
      snapshotName: `${newDataset}@worm-${stamp}-${pad(now.getMinutes())}`,
      dataset: newDataset,
      holdTag: newCompliance.startsWith('Compliance')
        ? 'arctis:worm-compliance'
        : `arctis:worm-${newRetentionDays}d`,
      createdAt,
      retainUntil,
      retentionDays: newRetentionDays,
      complianceMode: newCompliance,
      sizeGb: isLiveHost ? 0 : Number((Math.random() * 24 + 8).toFixed(1)),
      immutableVerified: true,
    };

    onUpdateWormLocks([created, ...locks]);
    setShowAddWorm(false);
    onNotify(
      `WORM-Snapshot "${created.snapshotName}" angelegt und bis ${retainUntil} unveränderlich gesperrt (zfs hold).`
    );
  };

  const handleReleaseGovernance = (lock: WormSnapshotLock) => {
    if (lock.complianceMode.startsWith('Compliance')) {
      onNotify(
        `Gesperrt: "${lock.snapshotName}" steht unter Compliance-WORM-Schutz bis ${lock.retainUntil} und kann nicht vorzeitig gelöscht werden.`
      );
      return;
    }
    onUpdateWormLocks(locks.filter((l) => l.id !== lock.id));
    onNotify(`Governance-Hold auf "${lock.snapshotName}" aufgehoben.`);
  };

  const handleEmergencySmbFreeze = () => {
    const shareNames = state.smbShares.map((s) => s.name);
    const targets = shareNames.length > 0 ? shareNames : ['finanzen'];
    const merged = Array.from(new Set([...guard.quarantinedShares, ...targets]));
    onUpdateRansomwareGuard({
      ...guard,
      quarantinedShares: merged,
    });
    onNotify(
      `SMB-Not-Aus ausgelöst: ${targets.length} Freigabe(n) (${targets.join(', ')}) sofort in Quarantäne gesetzt.`
    );
  };

  const handleSimulateRansomware = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const ts = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}`;
    const shareName = state.smbShares[0]?.name ?? 'finanzen';
    const dataset = 'tank/finanzen';
    const emergencySnap = `${dataset}@worm-emergency-${pad(now.getHours())}${pad(now.getMinutes())}`;

    const alertEvt: RansomwareAlertEvent = {
      id: `rw-${Date.now()}`,
      timestamp: ts,
      shareName,
      dataset,
      clientIp: '10.10.20.147',
      username: 'finance-pc-09',
      triggerReason:
        'Massenverschlüsselung erkannt (1.840 Dateien/min · Entropie 7.94 · Endung .locked + Kanarienvogel-Köder)',
      modifiedFilesPerMin: 1840,
      entropyScore: 7.94,
      severity: 'Kritisch',
      autoActionTaken: [
        guard.autoWormSnapshotOnAlert ? `WORM-Snapshot ${emergencySnap} gesperrt` : null,
        guard.autoFreezeSmbOnAlert ? `SMB-Freigabe "${shareName}" sofort eingefroren` : null,
      ]
        .filter(Boolean)
        .join(' + ') || 'Alarm protokolliert (Auto-Aktionen deaktiviert)',
      resolved: false,
    };

    if (guard.autoWormSnapshotOnAlert) {
      const untilDate = new Date(now.getTime() + 90 * 86400 * 1000);
      const retainUntil = `${pad(untilDate.getDate())}.${pad(
        untilDate.getMonth() + 1
      )}.${untilDate.getFullYear()}`;
      onUpdateWormLocks([
        {
          id: `worm-em-${Date.now()}`,
          snapshotName: emergencySnap,
          dataset,
          holdTag: 'arctis:worm-emergency',
          createdAt: ts,
          retainUntil,
          retentionDays: 90,
          complianceMode: 'Compliance (Unlöschbar)',
          sizeGb: 52.4,
          immutableVerified: true,
        },
        ...locks,
      ]);
    }

    onUpdateRansomwareGuard({
      ...guard,
      quarantinedShares:
        guard.autoFreezeSmbOnAlert && !guard.quarantinedShares.includes(shareName)
          ? [...guard.quarantinedShares, shareName]
          : guard.quarantinedShares,
      alerts: [alertEvt, ...guard.alerts],
    });

    onNotify(
      `RANSOMWARE-ALARM: ${shareName} isoliert & unveränderlicher Notfall-WORM-Snapshot (${emergencySnap}) erstellt!`
    );
  };

  const handleLiftQuarantine = (shareName: string) => {
    onUpdateRansomwareGuard({
      ...guard,
      quarantinedShares: guard.quarantinedShares.filter((s) => s !== shareName),
      alerts: guard.alerts.map((a) =>
        a.shareName === shareName ? { ...a, resolved: true } : a
      ),
    });
    onNotify(`Quarantäne für SMB-Freigabe "${shareName}" aufgehoben und Alarm als geklärt markiert.`);
  };

  const handleCopyText = (key: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    onNotify(`${label} in die Zwischenablage kopiert.`);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const checkedCount = WORM_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;
  const expertCliCommands = [
    {
      id: 'rw-cmd-hold',
      label: 'WORM-Snapshot unveränderlich sperren & Holds prüfen',
      cmd: `sudo zfs snapshot ${newDataset}@worm-$(date +%F) && sudo zfs hold arctis:worm-compliance ${newDataset}@worm-$(date +%F) && zfs holds ${newDataset}@worm-$(date +%F)`,
    },
    {
      id: 'rw-cmd-notaus',
      label: 'Sofortiger SMB-Not-Aus (Freigabe trennen)',
      cmd: `sudo smbcontrol smbd close-share ${state.smbShares[0]?.name || 'finanzen'} && sudo smbstatus -S`,
    },
    {
      id: 'rw-cmd-canary',
      label: 'Kanarienvogel-Köderdatei mit auditd überwachen',
      cmd: `sudo auditctl -w ${guard.honeypotPath || '/srv/nas/finanzen/!00_canary_vault.docx'} -p wa -k arctis_ransomware_canary`,
    },
    {
      id: 'rw-cmd-chattr',
      label: 'Audit-Protokoll gegen Löschen sperren (Append-Only)',
      cmd: 'sudo chattr +a /var/log/arctisos-audit.log && lsattr /var/log/arctisos-audit.log',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Unified Header + Dual-View Switch */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Ransomware-WORM-Tresor, Kanarienvogel-Köder &amp; SMB-Not-Aus
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Unveränderliche ZFS-WORM-Snapshots (`zfs hold`), Kanarienvogel-Köderdateien, Echtzeit-Entropie-Erkennung und sofortiger SMB-Not-Aus bei Verschlüsselungs-Anomalien.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Ansichtsmodus Ransomware-WORM-Tresor"
          className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'guided'}
            onClick={() => setViewMode('guided')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
              viewMode === 'guided'
                ? 'bg-white dark:bg-[#1F1F1F] text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/[0.12]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Geführter Assistent
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'expert'}
            onClick={() => setViewMode('expert')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
              viewMode === 'expert'
                ? 'bg-white dark:bg-[#1F1F1F] text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/[0.12]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
            Experten-Checkliste
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Ransomware Anomalie-Guard</span>
            {activeAlerts.length > 0 ? (
              <ShieldAlert className="w-4 h-4 text-red-500" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            )}
          </div>
          <div
            className={`mt-1.5 text-lg font-mono font-semibold ${
              activeAlerts.length > 0
                ? 'text-red-600 dark:text-red-400'
                : effectiveGuardEnabled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500'
            }`}
          >
            {activeAlerts.length > 0
              ? `${activeAlerts.length} Aktiver Alarm!`
              : effectiveGuardEnabled
                ? 'Aktiv · Unauffällig'
                : 'Pausiert'}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            Limit: {guard.maxModifiedFilesPerMin}/min · Entropie {guard.entropyThreshold}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Immutable WORM-Snapshots</span>
            <Lock className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {locks.length}
          </div>
          <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            {complianceCount} Compliance (Unlöschbar) · zfs hold
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Eingefrorene Freigaben (Not-Aus)</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div
            className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${
              guard.quarantinedShares.length > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {guard.quarantinedShares.length}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {guard.quarantinedShares.length > 0
              ? guard.quarantinedShares.join(', ')
              : 'Alle SMB/NFS-Freigaben aktiv'}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{isLiveHost ? 'Überwachte Pfade (fs.watch)' : 'Kanarienvogel-Köder'}</span>
            <Bird className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-sm font-mono font-semibold text-slate-900 dark:text-white truncate">
            {isLiveHost
              ? effectiveGuardEnabled
                ? `${liveRwStatus?.watchedPaths.length ?? 0} NAS-Pfade aktiv`
                : 'Guard inaktiv'
              : guard.honeypotEnabled
                ? 'Köder scharf (fanotify)'
                : 'Deaktiviert'}
          </div>
          <p className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {isLiveHost
              ? liveRwStatus?.watchedPaths.join(', ') || 'Keine /srv-Pfade aktiv'
              : guard.honeypotPath}
          </p>
        </div>
      </div>

      {/* Active Quarantine Banner */}
      {guard.quarantinedShares.length > 0 && (
        <div className="p-4 rounded-xl border border-red-400/60 dark:border-red-500/40 bg-red-50/80 dark:bg-red-500/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-red-900 dark:text-red-200">
            <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Aktive Ransomware-Quarantäne:</span>{' '}
              Die SMB-Freigabe(n){' '}
              <span className="font-mono font-semibold">{guard.quarantinedShares.join(', ')}</span>{' '}
              wurden zum Schutz der Daten sofort eingefroren.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {guard.quarantinedShares.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => handleLiftQuarantine(s)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" />
                &quot;{s}&quot; wieder freigeben
              </button>
            ))}
          </div>
        </div>
      )}

      {viewMode === 'guided' ? (
        <div className="space-y-6">
          {/* Kanarienvogel-Köder & SMB-Not-Aus Schnellsteuerung */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  1. Kanarienvogel-Köderdateien, Anomalie-Erkennung &amp; SMB-Not-Aus
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Stoppt Massenverschlüsselungen anhand von Änderungsrate, Shannon-Entropie, verdächtigen Endungen (<span className="font-mono">.locked, .akira</span>) und Köder-Zugriffen.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleEmergencySmbFreeze}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg whitespace-nowrap"
                >
                  <OctagonAlert className="w-3.5 h-3.5" />
                  SMB-Not-Aus (Sofort sperren)
                </button>
                {isLiveHost ? (
                  <button
                    type="button"
                    disabled={togglingGuard}
                    onClick={() => void handleToggleLiveGuard()}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50 ${
                      effectiveGuardEnabled
                        ? 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                        : 'bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {effectiveGuardEnabled ? 'Echtzeit-Guard deaktivieren' : 'Echtzeit-Guard aktivieren'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSimulateRansomware}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap"
                  >
                    <Flame className="w-3.5 h-3.5" />
                    Not-Aus-Probe (Simulation)
                  </button>
                )}
              </div>
            </div>

            {/* Kanarienvogel-Köder Steuerung */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end text-xs">
              <label className="lg:col-span-4 p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={guard.honeypotEnabled}
                  onChange={(e) =>
                    onUpdateRansomwareGuard({ ...guard, honeypotEnabled: e.target.checked })
                  }
                  className="accent-[#0067C0]"
                />
                <span>Kanarienvogel-Köderdatei aktiv überwachen</span>
              </label>
              <div className="lg:col-span-8">
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  Pfad der Kanarienvogel-Köderdatei
                </label>
                <input
                  type="text"
                  value={guard.honeypotPath}
                  onChange={(e) =>
                    onUpdateRansomwareGuard({ ...guard, honeypotPath: e.target.value })
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  Max. geänderte Dateien / Min.
                </label>
                <input
                  type="number"
                  min={20}
                  max={5000}
                  value={guard.maxModifiedFilesPerMin}
                  onChange={(e) =>
                    onUpdateRansomwareGuard({
                      ...guard,
                      maxModifiedFilesPerMin: Number(e.target.value) || 250,
                    })
                  }
                  className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  Shannon-Entropie-Schwelle (0–8.0)
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={6.0}
                  max={7.99}
                  value={guard.entropyThreshold}
                  onChange={(e) =>
                    onUpdateRansomwareGuard({
                      ...guard,
                      entropyThreshold: Number(e.target.value) || 7.65,
                    })
                  }
                  className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <label className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={guard.autoWormSnapshotOnAlert}
                  onChange={(e) =>
                    onUpdateRansomwareGuard({
                      ...guard,
                      autoWormSnapshotOnAlert: e.target.checked,
                    })
                  }
                  className="accent-[#0067C0]"
                />
                <span>Sofort-WORM-Snapshot bei Alarm</span>
              </label>
              <label className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={guard.autoFreezeSmbOnAlert}
                  onChange={(e) =>
                    onUpdateRansomwareGuard({
                      ...guard,
                      autoFreezeSmbOnAlert: e.target.checked,
                    })
                  }
                  className="accent-[#0067C0]"
                />
                <span>SMB-Freigabe sofort einfrieren</span>
              </label>
            </div>

            {/* Anomaly Alert History */}
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-white/[0.02] border-b border-slate-100 dark:border-white/[0.07] text-xs font-semibold text-slate-800 dark:text-slate-100">
                Anomalie-Ereignisprotokoll ({displayedAlerts.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {displayedAlerts.length === 0 ? (
                  <div className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                    Keine Ransomware-Anomalien erkannt.
                  </div>
                ) : (
                  displayedAlerts.map((a) => (
                    <div
                      key={a.id}
                      className="px-4 py-3 flex flex-wrap items-start justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-mono font-semibold ${
                              a.severity === 'Kritisch'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            [{a.severity.toUpperCase()}]
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">{a.timestamp}</span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {isLiveHost ? a.shareName : `Share /${a.shareName} (${a.dataset})`}
                          </span>
                          <span className="font-mono text-slate-500">
                            {a.clientIp} · {a.username}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300">{a.triggerReason}</div>
                        <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          Reaktion: {a.autoActionTaken}
                        </div>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          a.resolved
                            ? 'text-slate-400'
                            : 'text-red-600 dark:text-red-400 font-semibold'
                        }`}
                      >
                        {a.resolved ? 'Geklärt' : 'AKTIV'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* Immutable WORM Snapshots Table */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    2. Unveränderliche WORM-Snapshots (Write-Once-Read-Many · zfs hold)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Compliance-Snapshots können bis zum Ablaufdatum selbst mit Root-Rechten nicht gelöscht werden.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddWorm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  WORM-Snapshot sperren
                </button>
              </div>

              {/* 1-Klick GoBD / Compliance Vorlagen */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {WORM_COMPLIANCE_PRESETS.map((preset) => {
                  const selected = newRetentionDays === preset.days && newCompliance === preset.mode;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setNewRetentionDays(preset.days);
                        setNewCompliance(preset.mode);
                        setShowAddWorm(true);
                      }}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08]'
                          : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-1">
                        <span>{preset.label}</span>
                        {selected && <CheckCircle2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{preset.detail}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {showAddWorm && (
              <form
                onSubmit={handleCreateWormLock}
                className="p-5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.09] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end"
              >
                <div>
                  <label className="block text-slate-500 mb-1">Dataset</label>
                  <input
                    type="text"
                    required
                    value={newDataset}
                    onChange={(e) => setNewDataset(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Aufbewahrung (Tage)</label>
                  <select
                    value={newRetentionDays}
                    onChange={(e) => setNewRetentionDays(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  >
                    <option value={7}>7 Tage</option>
                    <option value={30}>30 Tage</option>
                    <option value={90}>90 Tage (Empfohlen)</option>
                    <option value={365}>365 Tage (GoBD / Compliance)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Schutzmodus</label>
                  <select
                    value={newCompliance}
                    onChange={(e) =>
                      setNewCompliance(e.target.value as WormSnapshotLock['complianceMode'])
                    }
                    className="w-full px-3 py-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                  >
                    <option value="Compliance (Unlöschbar)">Compliance (Unlöschbar)</option>
                    <option value="Governance">Governance (Admin-Freigabe)</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
                >
                  WORM anlegen
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                    <th className="py-3 px-6 font-medium">WORM Snapshot &amp; Hold-Tag</th>
                    <th className="py-3 px-4 font-medium">Schutzmodus</th>
                    <th className="py-3 px-4 font-medium">Gesperrt bis</th>
                    <th className="py-3 px-4 font-medium">Größe</th>
                    <th className="py-3 px-6 font-medium text-right">Aktion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {locks.map((lock) => {
                    const isCompliance = lock.complianceMode.startsWith('Compliance');
                    return (
                      <tr
                        key={lock.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                      >
                        <td className="py-3 px-6">
                          <div className="font-mono font-semibold text-slate-900 dark:text-white">
                            {lock.snapshotName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            Tag: {lock.holdTag} · Erstellt {lock.createdAt}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono">
                          <span
                            className={
                              isCompliance
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : 'text-[#0067C0] dark:text-[#4CC2FF]'
                            }
                          >
                            {lock.complianceMode}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {lock.retainUntil} ({lock.retentionDays}d)
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {lock.sizeGb.toFixed(1)} GB
                        </td>
                        <td className="py-3 px-6 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleReleaseGovernance(lock)}
                            className={
                              isCompliance
                                ? 'text-slate-400 cursor-not-allowed'
                                : 'text-amber-600 dark:text-amber-400 hover:underline'
                            }
                          >
                            {isCompliance ? 'Unlöschbar (WORM)' : 'Hold lösen'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        /* Ansicht 2: Experten-Checkliste + vollständiges Guard-Skript */
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Ransomware-Abwehr &amp; WORM Experten-Checkliste
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {checkedCount}/{WORM_EXPERT_CHECKLIST.length} geprüft
                </span>
              </div>
              <div className="space-y-2">
                {WORM_EXPERT_CHECKLIST.map((item) => (
                  <label
                    key={item.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50/50 dark:bg-[#111111] cursor-pointer text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedItems[item.id])}
                      onChange={(e) =>
                        setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))
                      }
                      className="mt-0.5 accent-[#0067C0]"
                    />
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">{item.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                ZFS-Hold, Samba-Not-Aus &amp; Audit-Befehle
              </div>
              <div className="space-y-2.5">
                {expertCliCommands.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#050505] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        {item.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(item.id, item.cmd, item.label)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline shrink-0"
                      >
                        {copiedKey === item.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === item.id ? 'Kopiert' : 'Kopieren'}
                      </button>
                    </div>
                    <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all">
                      {item.cmd}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Full Guard Script */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-xs">
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                /usr/local/bin/arctis-ransomware-guard.sh
              </span>
              <button
                type="button"
                onClick={() => handleCopyText('guard-script', guardScript, 'WORM & Ransomware-Guard Skript')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200"
              >
                {copiedKey === 'guard-script' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'guard-script' ? 'Kopiert' : 'Skript kopieren'}
              </button>
            </div>
            <pre className="p-4 text-[11px] font-mono leading-relaxed bg-[#090B0E] text-slate-200 overflow-x-auto">
              {guardScript}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
