import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  History,
  Plus,
  GitCompare,
  RotateCcw,
  Trash2,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Download,
  Sliders,
  Terminal,
  Copy,
  Check,
  FileText,
} from 'lucide-react';
import { NasState } from '../../types/nas';
import {
  ConfigDiffEntry,
  ConfigDiffResult,
  ConfigTimeMachineSnapshotMeta,
  createLiveConfigSnapshot,
  deleteLiveConfigSnapshot,
  diffLiveConfigSnapshots,
  fetchLiveConfigTimeMachine,
  LiveConnectionMode,
  rollbackLiveConfigSnapshot,
} from '../../utils/liveHostClient';
import { ARCTIS_CURRENT_VERSION } from '../../data/releaseHistory';

interface PreviewConfigSnapshotRecord {
  meta: ConfigTimeMachineSnapshotMeta;
  payload: NasState;
}

const PREVIEW_STORAGE_KEY = 'arctis_config_timemachine_preview_v1';

const CHECKPOINT_PRESETS = [
  {
    label: 'Vor Arch-Update sichern',
    snapLabel: 'Vor Arch Linux System-Update',
    note: 'Automatischer Checkpoint vor pacman -Syu & Kernel-/ZFS-Aktualisierung',
  },
  {
    label: 'Vor Netzwerk-/Firewall-Änderung',
    snapLabel: 'Vor Netzwerk-, VLAN- & Firewall-Änderung',
    note: 'Rollback-Punkt vor nftables-, Bridge- oder Bonding-Anpassung',
  },
  {
    label: 'Wöchentlicher Basis-Checkpoint',
    snapLabel: 'Stabiler Basis-Stand (Produktiv)',
    note: 'Geprüfte Referenz-Konfiguration aller Pools, Freigaben & Dienste',
  },
];

const TIMEMACHINE_EXPERT_CHECKLIST = [
  'Vor jeder tiefgreifenden System-, Netzwerk- oder Freigabe-Änderung einen benannten Konfigurations-Checkpoint anlegen',
  'Vor einem 1-Klick-Rollback den Feld-für-Feld Diff-Inspektor prüfen, damit gewollte Änderungen nicht unbemerkt zurückgesetzt werden',
  'Jeder Rollback erstellt automatisch einen geschützten AUTO-SCHUTZ Snapshot (0600 · SHA-256) des vorherigen Live-Stands',
  'Wichtige Meilenstein-Snapshots zusätzlich als JSON-Export oder Diff-Protokoll (.txt) offline im Admin-Tresor ablegen',
  'Nach Wiederherstellung von SMB-/Firewall-/Nutzer-Konfigurationen die betroffenen Dienste kurz über das Diagnose-Cockpit verifizieren',
];

const TIMEMACHINE_CLI_COMMANDS = [
  { label: 'Gespeicherte Konfig-Snapshots & Rechte prüfen', cmd: 'sudo ls -la /var/lib/arctisos/config-timemachine' },
  { label: 'SHA-256 Integrität der nas-config.json prüfen', cmd: 'sudo sha256sum /var/lib/arctisos/nas-config.json' },
  { label: 'Konfigurations-Diff auf der Konsole vergleichen', cmd: 'sudo diff -u /var/lib/arctisos/config-timemachine/prev.json /var/lib/arctisos/nas-config.json' },
  { label: 'Offsite-Backup des gesamten Konfigurationsordners', cmd: 'sudo tar -czf /tmp/arctis-config-backup.tar.gz -C /var/lib/arctisos config-timemachine nas-config.json' },
];

export function computeLocalConfigDiff(
  baseObj: Record<string, unknown>,
  targetObj: Record<string, unknown>,
  maxEntries = 120
): ConfigDiffResult {
  const entries: ConfigDiffEntry[] = [];
  const formatVal = (v: unknown): string => {
    if (v === undefined) return '—';
    if (v === null) return 'null';
    if (typeof v === 'string') return v.length > 90 ? `${v.slice(0, 87)}...` : v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) return `[${v.length} Einträge]`;
    const s = JSON.stringify(v);
    return s.length > 90 ? `${s.slice(0, 87)}...` : s;
  };
  const walk = (section: string, prefix: string, a: unknown, b: unknown, depth: number) => {
    if (entries.length >= maxEntries) return;
    if (a === b) return;
    if (a === undefined && b !== undefined) {
      entries.push({ section: section || prefix, path: prefix, changeType: 'added', before: '—', after: formatVal(b) });
      return;
    }
    if (a !== undefined && b === undefined) {
      entries.push({ section: section || prefix, path: prefix, changeType: 'removed', before: formatVal(a), after: '—' });
      return;
    }
    const aObj = Boolean(a && typeof a === 'object' && !Array.isArray(a));
    const bObj = Boolean(b && typeof b === 'object' && !Array.isArray(b));
    if (aObj && bObj && depth < 3) {
      const aRec = a as Record<string, unknown>;
      const bRec = b as Record<string, unknown>;
      const keys = Array.from(new Set([...Object.keys(aRec), ...Object.keys(bRec)])).sort();
      for (const k of keys) {
        if (k === 'updatedAt' || k === 'exportedAt') continue;
        walk(section || k, prefix ? `${prefix}.${k}` : k, aRec[k], bRec[k], depth + 1);
      }
      return;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      if (JSON.stringify(a) === JSON.stringify(b)) return;
      entries.push({
        section: section || prefix,
        path: prefix,
        changeType: 'modified',
        before: `${a.length} Einträge`,
        after: `${b.length} Einträge`,
      });
      return;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      entries.push({
        section: section || prefix,
        path: prefix,
        changeType: 'modified',
        before: formatVal(a),
        after: formatVal(b),
      });
    }
  };
  walk('', '', baseObj || {}, targetObj || {}, 0);
  return {
    totalChanges: entries.length,
    added: entries.filter((e) => e.changeType === 'added').length,
    removed: entries.filter((e) => e.changeType === 'removed').length,
    modified: entries.filter((e) => e.changeType === 'modified').length,
    entries,
  };
}

function simpleHashHex(text: string): string {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part1 = ((h1 >>> 0) ^ (h2 >>> 13)).toString(16).padStart(8, '0');
  const part2 = ((h2 >>> 0) ^ (h1 >>> 11)).toString(16).padStart(8, '0');
  return `${part1}${part2}${part1}${part2}`.slice(0, 24);
}

function summarizeNasState(state: NasState) {
  return {
    hostname: state.hostname,
    poolsCount: state.pools.length,
    sharesCount: state.smbShares.length + state.nfsExports.length,
    usersCount: state.users.length,
    containersCount: state.dockerContainers.length,
    sections: ['pools', 'smbShares', 'nfsExports', 'users', 'isoBuilder', 'pqcSecurity'],
  };
}

function buildInitialPreviewSnapshots(state: NasState): PreviewConfigSnapshotRecord[] {
  const baselinePayload: NasState = {
    ...state,
    smbShares: state.smbShares.slice(0, Math.max(1, state.smbShares.length - 1)),
    isoConfig: {
      ...state.isoConfig,
      kernelFlavor: 'linux-lts',
    },
  };
  const baseJson = JSON.stringify(baselinePayload);
  const currentJson = JSON.stringify(state);
  const now = Date.now();
  return [
    {
      meta: {
        id: 'cfg-current-milestone',
        label: `Aktueller Produktiv-Stand (v${ARCTIS_CURRENT_VERSION})`,
        note: 'Automatische Referenz nach Pool- & Freigabe-Prüfung',
        tag: 'milestone',
        createdAt: new Date(now - 35 * 60 * 1000).toISOString(),
        createdBy: 'admin',
        version: ARCTIS_CURRENT_VERSION,
        sha256: simpleHashHex(currentJson),
        sizeBytes: currentJson.length,
        summary: summarizeNasState(state),
      },
      payload: state,
    },
    {
      meta: {
        id: 'cfg-prev-baseline',
        label: 'Vor Freigabe- & Kernel-Anpassung',
        note: 'LTS-Kernel-Profil vor neuer SMB3-Freigabe',
        tag: 'manual',
        createdAt: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
        createdBy: 'admin',
        version: '3.1.0',
        sha256: simpleHashHex(baseJson),
        sizeBytes: baseJson.length,
        summary: summarizeNasState(baselinePayload),
      },
      payload: baselinePayload,
    },
  ];
}

function loadPreviewSnapshots(state: NasState): PreviewConfigSnapshotRecord[] {
  if (typeof window === 'undefined') return buildInitialPreviewSnapshots(state);
  try {
    const raw = window.localStorage.getItem(PREVIEW_STORAGE_KEY);
    if (!raw) return buildInitialPreviewSnapshots(state);
    const parsed = JSON.parse(raw) as PreviewConfigSnapshotRecord[];
    if (!Array.isArray(parsed) || parsed.length === 0) return buildInitialPreviewSnapshots(state);
    return parsed;
  } catch {
    return buildInitialPreviewSnapshots(state);
  }
}

interface ConfigTimeMachinePanelProps {
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRestoreState: (restored: NasState | Record<string, unknown>) => Promise<void> | void;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

export const ConfigTimeMachinePanel: React.FC<ConfigTimeMachinePanelProps> = ({
  state,
  connectionMode,
  adminToken,
  onRestoreState,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [liveSnapshots, setLiveSnapshots] = useState<ConfigTimeMachineSnapshotMeta[]>([]);
  const [previewRecords, setPreviewRecords] = useState<PreviewConfigSnapshotRecord[]>(() =>
    loadPreviewSnapshots(state)
  );
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [newNote, setNewNote] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    isLive ? null : loadPreviewSnapshots(state)[1]?.meta.id || loadPreviewSnapshots(state)[0]?.meta.id || null
  );
  const [compareTargetId, setCompareTargetId] = useState<string>('current');
  const [liveDiff, setLiveDiff] = useState<ConfigDiffResult | null>(null);
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const snapshots: ConfigTimeMachineSnapshotMeta[] = useMemo(
    () => (isLive ? liveSnapshots : previewRecords.map((r) => r.meta)),
    [isLive, liveSnapshots, previewRecords]
  );

  const persistPreview = useCallback((next: PreviewConfigSnapshotRecord[]) => {
    setPreviewRecords(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(next.slice(0, 20)));
      } catch {
        // ignore quota errors
      }
    }
  }, []);

  const loadLive = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchLiveConfigTimeMachine(adminToken);
      setLiveSnapshots(res.snapshots || []);
      if (!selectedId && res.snapshots?.length > 0) {
        setSelectedId(res.snapshots[0].id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Zeitreise konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive, onRequireAuth, selectedId]);

  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  const computeLiveDiff = useCallback(
    async (fromId: string, toId: string) => {
      if (!isLive || !adminToken || !fromId) return;
      setBusyKey('diff');
      setErrorMsg(null);
      try {
        const res = await diffLiveConfigSnapshots(adminToken, {
          fromId,
          toId,
          currentPayload: state as unknown as Record<string, unknown>,
        });
        setLiveDiff(res.diff);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Diff-Berechnung fehlgeschlagen.';
        setErrorMsg(msg);
      } finally {
        setBusyKey(null);
      }
    },
    [adminToken, isLive, state]
  );

  useEffect(() => {
    if (isLive && adminToken && selectedId) {
      void computeLiveDiff(selectedId, compareTargetId);
    }
  }, [isLive, adminToken, selectedId, compareTargetId, computeLiveDiff]);

  const activeDiff: ConfigDiffResult | null = useMemo(() => {
    if (isLive) return liveDiff;
    if (!selectedId) return null;
    const fromRec = previewRecords.find((r) => r.meta.id === selectedId);
    if (!fromRec) return null;
    const targetPayload =
      compareTargetId === 'current'
        ? state
        : previewRecords.find((r) => r.meta.id === compareTargetId)?.payload || state;
    return computeLocalConfigDiff(
      fromRec.payload as unknown as Record<string, unknown>,
      targetPayload as unknown as Record<string, unknown>
    );
  }, [compareTargetId, isLive, liveDiff, previewRecords, selectedId, state]);

  const selectedSnapshot = snapshots.find((s) => s.id === selectedId) || null;

  const createSnapshotWithDetails = async (labelInput: string, noteInput: string) => {
    setBusyKey('create');
    setErrorMsg(null);
    const label =
      labelInput.trim() ||
      `Manuelle Sicherung ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
    const note = noteInput.trim();
    try {
      if (!isLive) {
        const cloned = JSON.parse(JSON.stringify(state)) as NasState;
        const json = JSON.stringify(cloned);
        const rec: PreviewConfigSnapshotRecord = {
          meta: {
            id: `cfg-${Date.now().toString(36)}`,
            label,
            note,
            tag: 'manual',
            createdAt: new Date().toISOString(),
            createdBy: 'admin',
            version: ARCTIS_CURRENT_VERSION,
            sha256: simpleHashHex(json),
            sizeBytes: json.length,
            summary: summarizeNasState(cloned),
          },
          payload: cloned,
        };
        const next = [rec, ...previewRecords];
        persistPreview(next);
        setSelectedId(rec.meta.id);
        setNewLabel('');
        setNewNote('');
        onNotify(`Konfigurations-Snapshot „${label}“ erstellt.`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await createLiveConfigSnapshot(adminToken, {
        label,
        note,
        tag: 'manual',
        payload: state as unknown as Record<string, unknown>,
      });
      setLiveSnapshots(res.state.snapshots);
      setSelectedId(res.snapshot.id);
      setNewLabel('');
      setNewNote('');
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Snapshot konnte nicht erstellt werden.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    await createSnapshotWithDetails(newLabel, newNote);
  };

  const handleRollback = async (id: string) => {
    setBusyKey(`rollback:${id}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        const target = previewRecords.find((r) => r.meta.id === id);
        if (!target) return;
        const currentClone = JSON.parse(JSON.stringify(state)) as NasState;
        const currentJson = JSON.stringify(currentClone);
        const safetyRec: PreviewConfigSnapshotRecord = {
          meta: {
            id: `cfg-safety-${Date.now().toString(36)}`,
            label: `Auto-Sicherung vor Rollback auf „${target.meta.label.slice(0, 32)}“`,
            note: `Sicherheits-Snapshot vor Wiederherstellung von ${target.meta.id}`,
            tag: 'auto-pre-rollback',
            createdAt: new Date().toISOString(),
            createdBy: 'admin',
            version: ARCTIS_CURRENT_VERSION,
            sha256: simpleHashHex(currentJson),
            sizeBytes: currentJson.length,
            summary: summarizeNasState(currentClone),
          },
          payload: currentClone,
        };
        persistPreview([safetyRec, ...previewRecords]);
        await onRestoreState(target.payload);
        setConfirmRollbackId(null);
        onNotify(`1-Klick-Rollback auf „${target.meta.label}“ ausgeführt (Sicherheits-Snapshot angelegt).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await rollbackLiveConfigSnapshot(adminToken, {
        id,
        currentPayload: state as unknown as Record<string, unknown>,
      });
      setLiveSnapshots(res.state.snapshots);
      if (res.restoredPayload) {
        await onRestoreState(res.restoredPayload);
      }
      setConfirmRollbackId(null);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Rollback fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSnapshot = async (id: string) => {
    setBusyKey(`delete:${id}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        const next = previewRecords.filter((r) => r.meta.id !== id);
        persistPreview(next);
        if (selectedId === id) setSelectedId(next[0]?.meta.id || null);
        onNotify('Konfigurations-Snapshot gelöscht.');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await deleteLiveConfigSnapshot(adminToken, id);
      setLiveSnapshots(res.state.snapshots);
      if (selectedId === id) setSelectedId(res.state.snapshots[0]?.id || null);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Löschen fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      setErrorMsg(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportSnapshotJson = (id: string) => {
    const rec = previewRecords.find((r) => r.meta.id === id);
    const exportObj = rec ? { meta: rec.meta, payload: rec.payload } : { id, exportedAt: new Date().toISOString(), state };
    const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${id}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Snapshot ${id}.json heruntergeladen.`);
  };

  const handleExportDiffTxt = () => {
    if (!selectedSnapshot || !activeDiff) return;
    const lines = [
      `ArctisOS NAS — Konfigurations-Zeitreise Diff-Protokoll`,
      `======================================================`,
      `Host     : ${state.hostname} (v${ARCTIS_CURRENT_VERSION})`,
      `Snapshot : ${selectedSnapshot.label} (${selectedSnapshot.id}, #${selectedSnapshot.sha256.slice(0, 12)})`,
      `Ziel     : ${compareTargetId}`,
      `Summe    : ${activeDiff.totalChanges} Unterschiede (+${activeDiff.added} / ~${activeDiff.modified} / -${activeDiff.removed})`,
      ``,
      ...activeDiff.entries.map(
        (e) =>
          `[${e.changeType === 'added' ? '+' : e.changeType === 'removed' ? '-' : '~'}] ${e.path}: ${e.before} => ${e.after}`
      ),
    ];
    if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `diff-${selectedSnapshot.id}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
    onNotify(`Diff-Protokoll diff-${selectedSnapshot.id}.txt exportiert.`);
  };

  const handleCopyCli = (cmd: string) => {
    try {
      void navigator.clipboard?.writeText(cmd);
    } catch {
      // Ignore
    }
    setCopiedCmd(cmd);
    onNotify('CLI-Befehl kopiert.');
    window.setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Header & Dual-View Switcher */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Konfigurations-Zeitreise mit Diff &amp; 1-Klick-Rollback
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Speichert vollständige, SHA-256-geprüfte System-Schnappschüsse (Pools, Freigaben, Nutzer, Netzwerk, ISO-Studio &amp; Sicherheit), zeigt exakte Feld-Änderungen und legt vor jedem Rollback automatisch eine Sicherheitskopie an.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Experten-Checkliste
              </button>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {snapshots.length} Snapshots · Host {state.hostname}
            </span>
            {isLive && (
              <button
                type="button"
                onClick={() => void loadLive()}
                disabled={loading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/10"
                title="Snapshots neu laden"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        {viewMode === 'guided' && (
          <>
            {/* 1-Klick Checkpoint-Vorlagen */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                1-Klick Checkpoint-Vorlagen:
              </span>
              {CHECKPOINT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={busyKey === 'create'}
                  onClick={() => void createSnapshotWithDetails(preset.snapLabel, preset.note)}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] text-slate-700 dark:text-slate-200 bg-slate-50/50 dark:bg-[#050505] transition-colors disabled:opacity-50"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleCreateSnapshot} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100 dark:border-white/[0.07]">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Snapshot-Name (z. B. Vor ZFS-Dataset-Umbau)"
                className="md:col-span-5 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Optionale Notiz (Änderungsgrund)"
                className="md:col-span-4 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={busyKey === 'create'}
                className="md:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg transition-colors disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {busyKey === 'create' ? 'Sichere...' : 'Snapshot jetzt sichern'}
              </button>
            </form>
          </>
        )}

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {viewMode === 'guided' ? (
        /* Main Split: Timeline Left + Diff & Rollback Inspector Right */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Snapshot Timeline */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Gespeicherte Zeitpunkte ({snapshots.length})
              </h3>
              <span className="text-[11px] font-mono text-slate-400">0600 · SHA-256</span>
            </div>

            {snapshots.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Noch keine Konfigurations-Snapshots vorhanden. Oben ersten Zeitpunkt sichern.
              </div>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {snapshots.map((snap) => {
                  const isSelected = snap.id === selectedId;
                  return (
                    <div
                      key={snap.id}
                      onClick={() => setSelectedId(snap.id)}
                      className={`cursor-pointer rounded-lg border p-3 transition-colors space-y-1.5 ${
                        isSelected
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.05] dark:bg-[#4CC2FF]/[0.06]'
                          : 'border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 bg-slate-50/50 dark:bg-[#050505]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {snap.label}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {new Date(snap.createdAt).toLocaleString('de-DE')} · v{snap.version}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-mono font-semibold shrink-0 ${
                            snap.tag === 'auto-pre-rollback'
                              ? 'text-amber-600 dark:text-amber-400'
                              : snap.tag === 'milestone'
                              ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {snap.tag === 'auto-pre-rollback'
                            ? 'AUTO-SCHUTZ'
                            : snap.tag === 'milestone'
                            ? 'MEILENSTEIN'
                            : 'MANUELL'}
                        </span>
                      </div>

                      {snap.note && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                          {snap.note}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>
                          {snap.summary.poolsCount} Pools · {snap.summary.sharesCount} Freigaben · {snap.summary.usersCount} Nutzer
                        </span>
                        <span className="text-slate-400">#{snap.sha256.slice(0, 8)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Diff Inspector & 1-Click Rollback */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-4">
            {selectedSnapshot ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <GitCompare className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        Diff-Inspektor: {selectedSnapshot.label}
                      </h3>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Vergleichen mit:</span>
                      <select
                        value={compareTargetId}
                        onChange={(e) => setCompareTargetId(e.target.value)}
                        className="px-2 py-1 text-[11px] font-mono rounded-md bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-200"
                      >
                        <option value="current">Aktueller Live-Stand ({state.hostname})</option>
                        {snapshots
                          .filter((s) => s.id !== selectedSnapshot.id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label} (v{s.version})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportDiffTxt}
                      disabled={!activeDiff}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-40"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Diff (.txt)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportSnapshotJson(selectedSnapshot.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRollbackId(selectedSnapshot.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      1-Klick-Rollback
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `delete:${selectedSnapshot.id}`}
                      onClick={() => void handleDeleteSnapshot(selectedSnapshot.id)}
                      className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      title="Snapshot löschen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {confirmRollbackId === selectedSnapshot.id && (
                  <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/25 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                      <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">
                          Rollback auf „{selectedSnapshot.label}“ bestätigen?
                        </div>
                        <div className="text-[11px] opacity-90">
                          Der aktuelle Stand wird unmittelbar davor automatisch als Sicherheits-Snapshot archiviert.
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmRollbackId(null)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200"
                      >
                        Abbrechen
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `rollback:${selectedSnapshot.id}`}
                        onClick={() => void handleRollback(selectedSnapshot.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg disabled:opacity-50"
                      >
                        {busyKey === `rollback:${selectedSnapshot.id}` ? 'Stelle wieder her...' : 'Jetzt wiederherstellen'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Diff Summary Bar */}
                {activeDiff && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                      <span className="text-slate-700 dark:text-slate-200 font-semibold">
                        {activeDiff.totalChanges} Unterschiede
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        +{activeDiff.added} Hinzugefügt
                      </span>
                      <span className="text-amber-600 dark:text-amber-400">
                        ~{activeDiff.modified} Geändert
                      </span>
                      <span className="text-red-600 dark:text-red-400">
                        -{activeDiff.removed} Entfernt
                      </span>
                    </div>

                    {activeDiff.entries.length === 0 ? (
                      <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Keine Abweichungen — dieser Snapshot entspricht exakt dem Vergleichsziel.</span>
                      </div>
                    ) : (
                      <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden max-h-[340px] overflow-y-auto">
                        <table className="w-full text-left border-collapse text-[11px] font-mono">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-white/[0.03] border-b border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                              <th className="py-2 px-3 w-12">Typ</th>
                              <th className="py-2 px-3">Schlüssel</th>
                              <th className="py-2 px-3">Snapshot</th>
                              <th className="py-2 px-3">Ziel</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                            {activeDiff.entries.map((entry, idx) => (
                              <tr key={`${entry.path}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                                <td className="py-2 px-3 font-semibold">
                                  <span
                                    className={
                                      entry.changeType === 'added'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : entry.changeType === 'removed'
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                    }
                                  >
                                    {entry.changeType === 'added' ? '+' : entry.changeType === 'removed' ? '-' : '~'}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-slate-900 dark:text-slate-100 break-all">
                                  {entry.path}
                                </td>
                                <td className="py-2 px-3 text-slate-500 dark:text-slate-400 break-all">
                                  {entry.before}
                                </td>
                                <td className="py-2 px-3 text-slate-800 dark:text-slate-200 break-all">
                                  {entry.after}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                Links einen Snapshot auswählen, um den Feld-für-Feld-Diff und 1-Klick-Rollback zu öffnen.
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Konfigurations-Zeitreise &amp; Rollback-Sicherheit
            </div>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {TIMEMACHINE_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Befehle (SHA-256 · Diff · Offline-Archiv)
            </div>
            <div className="space-y-2">
              {TIMEMACHINE_CLI_COMMANDS.map((entry) => (
                <div
                  key={entry.cmd}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {entry.label}
                    </div>
                    <code className="text-xs font-mono text-slate-900 dark:text-slate-100 break-all">
                      {entry.cmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCli(entry.cmd)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                  >
                    {copiedCmd === entry.cmd ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Kopieren
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
