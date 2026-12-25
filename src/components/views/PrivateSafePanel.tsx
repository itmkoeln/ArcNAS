import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FolderLock,
  FolderOpen,
  HardDrive,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  createLivePrivateSafe,
  fetchLivePrivateSafeStatus,
  LiveConnectionMode,
  lockLivePrivateSafe,
  PrivateSafeEngine,
  PrivateSafeEntry,
  PrivateSafeStatus,
  unlockLivePrivateSafe,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface PrivateSafePanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  onOpenFolder?: (dirPath: string) => void;
  initialViewMode?: DualViewMode;
}

function buildPreviewStatus(): PrivateSafeStatus {
  const nowIso = new Date().toISOString();
  const autoLockAt = new Date(Date.now() + 25 * 60000).toISOString();
  return {
    ok: true,
    safes: [
      {
        id: 'psafe-prev-1',
        name: 'Steuer & Verträge',
        engine: 'gocryptfs',
        cipherPath: '/srv/daten/.tresore/steuer_cipher',
        mountPath: '/srv/daten/Tresor_Steuer',
        containerSizeMb: 0,
        filesystem: 'fuse',
        autoLockMinutes: 30,
        createdAt: nowIso,
        unlockedAt: nowIso,
        autoLockAt,
        lastLockedAt: null,
        isUnlocked: true,
        remainingMinutes: 25,
      },
      {
        id: 'psafe-prev-2',
        name: 'Privat-Container (VeraCrypt)',
        engine: 'veracrypt',
        cipherPath: '/srv/daten/.tresore/privat_safe.hc',
        mountPath: '/srv/daten/Tresor_VeraCrypt',
        containerSizeMb: 4096,
        filesystem: 'ext4',
        autoLockMinutes: 15,
        createdAt: nowIso,
        unlockedAt: null,
        autoLockAt: null,
        lastLockedAt: nowIso,
        isUnlocked: false,
        remainingMinutes: null,
      },
    ],
    events: [
      {
        id: 'psev-prev-1',
        kind: 'UNLOCK',
        createdAt: nowIso,
        message: 'Privat-Safe „Steuer & Verträge“ (gocryptfs) entsperrt · Auto-Verriegelung in 30 Min.',
      },
    ],
    counts: {
      total: 2,
      unlocked: 1,
      locked: 1,
      gocryptfsCount: 1,
      veracryptCount: 1,
    },
    tools: {
      gocryptfs: true,
      veracrypt: true,
      fusermount: true,
    },
    availableRoots: [
      { path: '/srv/daten', label: 'Daten-Pool (/srv/daten)' },
      { path: '/mnt/tank', label: 'ZFS Tank (/mnt/tank)' },
    ],
    timerActive: true,
  };
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return iso;
  }
}

export const PrivateSafePanel: React.FC<PrivateSafePanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  onOpenFolder,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<PrivateSafeStatus | null>(() =>
    isLive ? null : buildPreviewStatus()
  );
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Unlock inline state
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [unlockPass, setUnlockPass] = useState('');
  const [showUnlockPass, setShowUnlockPass] = useState(false);

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEngine, setNewEngine] = useState<PrivateSafeEngine>('gocryptfs');
  const [newUseExisting, setNewUseExisting] = useState(false);
  const [newCipherPath, setNewCipherPath] = useState('/srv/daten/.tresore/mein_tresor');
  const [newMountPath, setNewMountPath] = useState('/srv/daten/Tresor_Privat');
  const [newSizeMb, setNewSizeMb] = useState(2048);
  const [newFs, setNewFs] = useState<'ext4' | 'exfat'>('ext4');
  const [newAutoLockMin, setNewAutoLockMin] = useState(30);
  const [newPassphrase, setNewPassphrase] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLivePrivateSafeStatus(adminToken);
      setStatus(data);
      const firstRoot = data.availableRoots[0]?.path;
      if (firstRoot) {
        setNewCipherPath((cur) =>
          cur.startsWith('/srv/daten/') ? `${firstRoot}/.tresore/mein_tresor` : cur
        );
        setNewMountPath((cur) =>
          cur.startsWith('/srv/daten/') ? `${firstRoot}/Tresor_Privat` : cur
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Privat-Safe Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // Adjust default extension when switching between gocryptfs & VeraCrypt
  const handleEngineSwitch = (engine: PrivateSafeEngine) => {
    setNewEngine(engine);
    setNewCipherPath((prev) => {
      const clean = prev.replace(/\.hc$/i, '');
      return engine === 'veracrypt' ? `${clean}.hc` : clean;
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setErrorMsg('Bitte einen Namen für den Tresor vergeben.');
      return;
    }
    if (!newUseExisting && newPassphrase.length < 10) {
      setErrorMsg('Das Passwort für einen neuen Tresor muss mindestens 10 Zeichen lang sein.');
      return;
    }
    setBusy('create');
    setErrorMsg(null);
    try {
      if (!isLive) {
        const nowIso = new Date().toISOString();
        const created: PrivateSafeEntry = {
          id: `psafe-demo-${Date.now()}`,
          name: newName.trim(),
          engine: newEngine,
          cipherPath: newCipherPath.trim(),
          mountPath: newMountPath.trim(),
          containerSizeMb: newEngine === 'veracrypt' ? newSizeMb : 0,
          filesystem: newEngine === 'veracrypt' ? newFs : 'fuse',
          autoLockMinutes: newAutoLockMin,
          createdAt: nowIso,
          unlockedAt: null,
          autoLockAt: null,
          lastLockedAt: null,
          isUnlocked: false,
          remainingMinutes: null,
        };
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                safes: [...prev.safes, created],
                counts: {
                  ...prev.counts,
                  total: prev.counts.total + 1,
                  locked: prev.counts.locked + 1,
                  gocryptfsCount:
                    prev.counts.gocryptfsCount + (newEngine === 'gocryptfs' ? 1 : 0),
                  veracryptCount:
                    prev.counts.veracryptCount + (newEngine === 'veracrypt' ? 1 : 0),
                },
                events: [
                  {
                    id: `psev-${Date.now()}`,
                    kind: 'CREATE',
                    createdAt: nowIso,
                    message: `Privat-Safe „${created.name}“ (${newEngine === 'veracrypt' ? `VeraCrypt ${newSizeMb} MB` : 'gocryptfs'}) eingerichtet.`,
                  },
                  ...prev.events,
                ],
              }
            : prev
        );
        setNewName('');
        setNewPassphrase('');
        setShowCreateForm(false);
        onNotify(`Privat-Safe „${created.name}“ angelegt (Vorschau).`);
        return;
      }

      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await createLivePrivateSafe(adminToken, {
        name: newName.trim(),
        engine: newEngine,
        cipherPath: newCipherPath.trim(),
        mountPath: newMountPath.trim(),
        autoLockMinutes: newAutoLockMin,
        containerSizeMb: newEngine === 'veracrypt' ? newSizeMb : undefined,
        filesystem: newEngine === 'veracrypt' ? newFs : undefined,
        useExisting: newUseExisting,
        passphrase: newUseExisting ? undefined : newPassphrase,
      });
      setStatus(res.status);
      setNewName('');
      setNewPassphrase('');
      setShowCreateForm(false);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tresor konnte nicht angelegt werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleUnlock = async (id: string) => {
    if (!unlockPass) {
      setErrorMsg('Bitte das Tresor-Passwort eingeben.');
      return;
    }
    setBusy(`unlock-${id}`);
    setErrorMsg(null);
    const passToSend = unlockPass;
    setUnlockPass('');
    try {
      if (!isLive) {
        const nowIso = new Date().toISOString();
        setStatus((prev) => {
          if (!prev) return prev;
          const nextSafes = prev.safes.map((s) =>
            s.id === id
              ? {
                  ...s,
                  isUnlocked: true,
                  unlockedAt: nowIso,
                  autoLockAt:
                    s.autoLockMinutes > 0
                      ? new Date(Date.now() + s.autoLockMinutes * 60000).toISOString()
                      : null,
                  remainingMinutes: s.autoLockMinutes > 0 ? s.autoLockMinutes : null,
                }
              : s
          );
          return {
            ...prev,
            safes: nextSafes,
            counts: {
              ...prev.counts,
              unlocked: nextSafes.filter((s) => s.isUnlocked).length,
              locked: nextSafes.filter((s) => !s.isUnlocked).length,
            },
          };
        });
        setUnlockingId(null);
        onNotify('Privat-Safe entsperrt (Vorschau).');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await unlockLivePrivateSafe(adminToken, { id, passphrase: passToSend });
      setStatus(res.status);
      setUnlockingId(null);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Entsperren fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleLock = async (payload: { id?: string; lockAll?: boolean }) => {
    setBusy(payload.lockAll ? 'lock-all' : `lock-${payload.id}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        const nowIso = new Date().toISOString();
        setStatus((prev) => {
          if (!prev) return prev;
          const nextSafes = prev.safes.map((s) =>
            payload.lockAll || s.id === payload.id
              ? {
                  ...s,
                  isUnlocked: false,
                  unlockedAt: null,
                  autoLockAt: null,
                  lastLockedAt: nowIso,
                  remainingMinutes: null,
                }
              : s
          );
          return {
            ...prev,
            safes: nextSafes,
            counts: {
              ...prev.counts,
              unlocked: nextSafes.filter((s) => s.isUnlocked).length,
              locked: nextSafes.filter((s) => !s.isUnlocked).length,
            },
          };
        });
        onNotify(payload.lockAll ? 'Alle Privat-Safes verriegelt (Vorschau).' : 'Privat-Safe verriegelt.');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await lockLivePrivateSafe(adminToken, payload);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verriegeln fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async (safe: PrivateSafeEntry) => {
    setBusy(`del-${safe.id}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        setStatus((prev) => {
          if (!prev) return prev;
          const nextSafes = prev.safes.filter((s) => s.id !== safe.id);
          return {
            ...prev,
            safes: nextSafes,
            counts: {
              total: nextSafes.length,
              unlocked: nextSafes.filter((s) => s.isUnlocked).length,
              locked: nextSafes.filter((s) => !s.isUnlocked).length,
              gocryptfsCount: nextSafes.filter((s) => s.engine === 'gocryptfs').length,
              veracryptCount: nextSafes.filter((s) => s.engine === 'veracrypt').length,
            },
          };
        });
        onNotify(`Tresor „${safe.name}“ aus der Verwaltung entfernt (Daten erhalten).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await createLivePrivateSafe(adminToken, { deleteId: safe.id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  if (loading && !status) {
    return (
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2.5">
        <RefreshCw className="w-4 h-4 animate-spin text-[#0067C0] dark:text-[#4CC2FF]" />
        Prüfe verschlüsselte Privat-Safes (gocryptfs &amp; VeraCrypt)…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Private Tresore (gocryptfs & VeraCrypt)"
        subtitle="Dynamische FUSE-Tresore und portable AES-256-Container mit zeitgesteuerter Auto-Verriegelung und Notfall-Sperre."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-private-safe-audit-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — Privat-Tresor Sicherheitsbericht',
            `Tresore gesamt: ${status?.counts.total ?? 0} (Entsperrt: ${status?.counts.unlocked ?? 0}, Gesperrt: ${status?.counts.locked ?? 0})`,
            `Engines: gocryptfs=${status?.counts.gocryptfsCount ?? 0}, VeraCrypt=${status?.counts.veracryptCount ?? 0}`,
            `Auto-Lock Timer: ${status?.timerActive ? 'aktiv' : 'inaktiv'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Tresore gesamt',
            value: `${status?.counts.total ?? 0}`,
            sublabel: `${status?.counts.gocryptfsCount ?? 0} gocryptfs · ${status?.counts.veracryptCount ?? 0} VeraCrypt`,
          },
          {
            label: 'Aktuell entsperrt',
            value: `${status?.counts.unlocked ?? 0}`,
            sublabel: `${status?.counts.locked ?? 0} sicher verriegelt`,
            tone: (status?.counts.unlocked ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Auto-Lock Timer',
            value: status?.timerActive ? 'Aktiv' : 'Inaktiv',
            sublabel: 'systemd-Timer aktiv',
            tone: status?.timerActive ? 'ok' : 'warn',
          },
          {
            label: 'Krypto-Werkzeuge',
            value: status?.tools.gocryptfs && status?.tools.veracrypt ? 'Bereit' : 'Prüfen',
            sublabel: 'gocryptfs · veracrypt · FUSE',
            tone: status?.tools.gocryptfs ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'psafe-tpl-tax',
            title: 'Steuer- & Vertrags-Tresor (15 Min.)',
            description: 'Bereitet einen gocryptfs-Ordner mit strenger 15-Minuten-Auto-Verriegelung vor.',
            actionLabel: 'Vorlage laden',
            onApply: () => {
              setNewName('Steuer & Verträge');
              handleEngineSwitch('gocryptfs');
              setNewAutoLockMin(15);
              setShowCreateForm(true);
              onNotify('Vorlage „Steuer- & Vertrags-Tresor (gocryptfs, 15 Min.)“ im Formular geladen.');
            },
          },
          {
            id: 'psafe-tpl-vc',
            title: 'Portabler VeraCrypt-Container (.hc)',
            description: 'Konfiguriert einen 4-GB-VeraCrypt-Container (ext4) für Offline- & USB-Mitnahme.',
            actionLabel: 'VeraCrypt vorbereiten',
            onApply: () => {
              setNewName('Archiv-Container');
              handleEngineSwitch('veracrypt');
              setNewSizeMb(4096);
              setNewAutoLockMin(20);
              setShowCreateForm(true);
              onNotify('Vorlage „Portabler VeraCrypt-Container (4 GB, 20 Min.)“ geladen.');
            },
          },
          {
            id: 'psafe-tpl-panic',
            title: 'Notfall-Sperre (Alle Tresore)',
            description: 'Hängt alle entsperrten Tresore sofort aus und leert FUSE-/VeraCrypt-Slots.',
            actionLabel: 'Alle sofort sperren',
            onApply: () => void handleLock({ lockAll: true }),
          },
        ]}
        expertChecks={[
          {
            id: 'psafe-chk-gocrypt',
            title: 'Aktive gocryptfs- & FUSE-Mounts prüfen',
            description: 'Zeigt sämtliche entsperrten FUSE-Tresor-Einhängepunkte im Kernel.',
            command: 'findmnt -t fuse.gocryptfs -o TARGET,SOURCE,OPTIONS',
          },
          {
            id: 'psafe-chk-vc',
            title: 'Eingehängte VeraCrypt-Slots listen',
            description: 'Prüft aktive VeraCrypt-Container und deren Verschlüsselungskaskade.',
            command: 'sudo veracrypt --text --list',
          },
          {
            id: 'psafe-chk-timer',
            title: 'Auto-Lock Timer-Dienst verifizieren',
            description: 'Kontrolliert, ob die automatische Zeit-Verriegelung im Hintergrund läuft.',
            command: 'systemctl status arctis-private-safe-autolock.timer --no-pager',
          },
          {
            id: 'psafe-chk-dismount',
            title: 'Sofortige CLI-Notfall-Verriegelung',
            description: 'Trennt alle VeraCrypt-Slots unmittelbar über die Kommandozeile.',
            command: 'sudo veracrypt --text --dismount',
          },
        ]}
      />
      {/* Header & Panic Lock */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FolderLock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Geheimer Datei-Tresor mit Auto-Verriegelung (Privat-Safe)
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Schützt vertrauliche Dokumente wahlweise als dynamisch wachsenden{' '}
              <strong className="text-slate-800 dark:text-slate-200">gocryptfs-Ordner</strong> oder als portablen{' '}
              <strong className="text-slate-800 dark:text-slate-200">VeraCrypt AES-256 Container (.hc)</strong>. Passwörter werden niemals gespeichert — nach Ablauf des Timers sperrt sich der Tresor automatisch.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {status && status.counts.unlocked > 0 && (
              <button
                type="button"
                onClick={() => void handleLock({ lockAll: true })}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Alle sofort verriegeln ({status.counts.unlocked})
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Neuer Privat-Safe
            </button>
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading || busy !== null}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Kompakte Tool- & Status-Leiste */}
        {status && (
          <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Tresore gesamt:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {status.counts.total}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span>
              Entsperrt:{' '}
              <strong
                className={`font-mono tabular-nums ${
                  status.counts.unlocked > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {status.counts.unlocked}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span className="inline-flex items-center gap-1">
              {status.tools.gocryptfs ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              )}
              gocryptfs
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span className="inline-flex items-center gap-1">
              {status.tools.veracrypt ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              )}
              VeraCrypt
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Auto-Lock-Wächter: {status.timerActive ? 'Aktiv' : 'Bereit'}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Formular: Neuen Privat-Safe anlegen oder vorhandenen einbinden */}
      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Privat-Safe einrichten
            </h3>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newUseExisting}
                onChange={(e) => setNewUseExisting(e.target.checked)}
                className="rounded border-slate-300 dark:border-white/20 accent-[#0067C0]"
              />
              Vorhandenen Tresor / .hc-Container einbinden
            </label>
          </div>

          {/* Engine-Wahl: gocryptfs vs. VeraCrypt */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleEngineSwitch('gocryptfs')}
              className={`text-left p-3.5 rounded-lg border transition-colors ${
                newEngine === 'gocryptfs'
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                  : 'border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <FolderLock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                gocryptfs Ordner-Tresor
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Wächst dynamisch mit deinen Dateien (keine feste Containergröße), sehr schnell &amp; ideal für ZFS-Snapshots und Cloud-Backups.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleEngineSwitch('veracrypt')}
              className={`text-left p-3.5 rounded-lg border transition-colors ${
                newEngine === 'veracrypt'
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                  : 'border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                VeraCrypt Container (.hc)
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Einzelne AES-256 / SHA-512 Container-Datei — verdeckt Dateianzahl &amp; -größen komplett und ist unter Windows, macOS &amp; Linux portabel.
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tresor-Name
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={newEngine === 'veracrypt' ? 'z.B. Dokumente_VeraCrypt' : 'z.B. Steuer & Verträge'}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Automatisch verriegeln nach
              </label>
              <select
                value={newAutoLockMin}
                onChange={(e) => setNewAutoLockMin(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              >
                <option value={5}>5 Minuten</option>
                <option value={15}>15 Minuten</option>
                <option value={30}>30 Minuten (Empfohlen)</option>
                <option value={60}>60 Minuten</option>
                <option value={120}>2 Stunden</option>
                <option value={0}>Nur manuell verriegeln</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {newEngine === 'veracrypt'
                  ? 'Pfad zur VeraCrypt-Containerdatei (.hc)'
                  : 'Pfad für verschlüsselte Daten (Cipher-Ordner)'}
              </label>
              <input
                type="text"
                value={newCipherPath}
                onChange={(e) => setNewCipherPath(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Entsperrter Zielordner (Mountpoint)
              </label>
              <input
                type="text"
                value={newMountPath}
                onChange={(e) => setNewMountPath(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {newEngine === 'veracrypt' && !newUseExisting && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Container-Größe (MB)
                </label>
                <input
                  type="number"
                  min={64}
                  max={512000}
                  step={256}
                  value={newSizeMb}
                  onChange={(e) => setNewSizeMb(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Dateisystem im Container
                </label>
                <select
                  value={newFs}
                  onChange={(e) => setNewFs(e.target.value as 'ext4' | 'exfat')}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                >
                  <option value="ext4">ext4 (Linux / NAS-Standard)</option>
                  <option value="exfat">exFAT (Portabel für Windows &amp; macOS)</option>
                </select>
              </div>
            </div>
          )}

          {!newUseExisting && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tresor-Passwort (mind. 10 Zeichen · wird niemals gespeichert)
              </label>
              <div className="relative">
                <input
                  type={showNewPass ? 'text' : 'password'}
                  value={newPassphrase}
                  onChange={(e) => setNewPassphrase(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Starkes Passwort eingeben…"
                  className="w-full pl-3 pr-9 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showNewPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {busy === 'create'
                ? 'Erstelle verschlüsselten Tresor…'
                : newUseExisting
                ? 'Tresor registrieren'
                : newEngine === 'veracrypt'
                ? 'VeraCrypt-Container anlegen'
                : 'gocryptfs-Tresor anlegen'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setNewPassphrase('');
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              Abbrechen
            </button>
          </div>
        </form>
      )}

      {/* Liste der Tresore */}
      <div className="space-y-3">
        {status && status.safes.length > 0 ? (
          status.safes.map((safe) => (
            <div
              key={safe.id}
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`mt-0.5 p-2 rounded-lg border ${
                      safe.isUnlocked
                        ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        : 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {safe.isUnlocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {safe.name}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {safe.engine === 'veracrypt'
                          ? `VeraCrypt AES-256${safe.containerSizeMb > 0 ? ` · ${safe.containerSizeMb} MB (${safe.filesystem})` : ''}`
                          : 'gocryptfs (FUSE)'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                      Quelle: {safe.cipherPath} → Ordner: {safe.mountPath}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span
                        className={
                          safe.isUnlocked
                            ? 'text-amber-600 dark:text-amber-400 font-medium'
                            : 'text-emerald-600 dark:text-emerald-400 font-medium'
                        }
                      >
                        {safe.isUnlocked ? 'Entsperrt & zugänglich' : 'Verschlüsselt & verriegelt'}
                      </span>
                      <span>·</span>
                      <span className="font-mono tabular-nums text-[11px]">
                        {safe.isUnlocked && safe.remainingMinutes !== null
                          ? `Auto-Sperre in ${safe.remainingMinutes} Min.`
                          : safe.autoLockMinutes > 0
                          ? `Auto-Sperre: ${safe.autoLockMinutes} Min.`
                          : 'Manuelle Sperre'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {safe.isUnlocked ? (
                    <>
                      {onOpenFolder && (
                        <button
                          type="button"
                          onClick={() => onOpenFolder(safe.mountPath)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          Im Dateimanager öffnen
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleLock({ id: safe.id })}
                        disabled={busy !== null}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90 disabled:opacity-50"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Verriegeln
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setUnlockingId((cur) => (cur === safe.id ? null : safe.id));
                        setUnlockPass('');
                        setErrorMsg(null);
                      }}
                      disabled={busy !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Entsperren
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDelete(safe)}
                    disabled={busy !== null}
                    title="Aus Verwaltung entfernen (verschlüsselte Daten bleiben erhalten)"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Inline Passwort-Eingabe zum Entsperren */}
              {unlockingId === safe.id && !safe.isUnlocked && (
                <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[220px]">
                    <input
                      type={showUnlockPass ? 'text' : 'password'}
                      value={unlockPass}
                      onChange={(e) => setUnlockPass(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleUnlock(safe.id);
                        }
                      }}
                      autoComplete="current-password"
                      placeholder={`Passwort für „${safe.name}“ eingeben…`}
                      className="w-full pl-3 pr-9 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.15] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUnlockPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showUnlockPass ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUnlock(safe.id)}
                    disabled={busy !== null || !unlockPass}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    {busy === `unlock-${safe.id}` ? 'Entsperre…' : 'Jetzt entsperren'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockingId(null);
                      setUnlockPass('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Abbrechen
                  </button>
                </div>
              )}
            </div>
          ))
        ) : (
          <div className="bg-white dark:bg-[#0A0A0A] border border-dashed border-slate-200 dark:border-white/[0.12] rounded-xl p-6 text-center space-y-2">
            <FolderLock className="w-6 h-6 mx-auto text-slate-400" />
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Noch kein Privat-Safe angelegt
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Erstelle oben deinen ersten verschlüsselten Tresor mit gocryptfs oder VeraCrypt (.hc) — inklusive automatischer Zeit-Verriegelung.
            </p>
          </div>
        )}
      </div>

      {/* Protokoll der letzten Tresor-Ereignisse */}
      {status && status.events.length > 0 && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
            Tresor-Protokoll
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
            {status.events.slice(0, 8).map((ev) => (
              <div
                key={ev.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-400"
              >
                <span className="text-slate-800 dark:text-slate-200">{ev.message}</span>
                <span className="font-mono tabular-nums text-[11px]">{formatTime(ev.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
