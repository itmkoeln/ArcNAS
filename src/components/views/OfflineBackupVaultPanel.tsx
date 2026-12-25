import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  HardDrive,
  HardDriveDownload,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unplug,
  Usb,
} from 'lucide-react';
import {
  ejectLiveOfflineVaultDrive,
  fetchLiveOfflineVaultStatus,
  LiveConnectionMode,
  OfflineBackupVaultStatus,
  runLiveOfflineVaultBackup,
  saveLiveOfflineVaultProfile,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface OfflineBackupVaultPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_VAULT_STATUS: OfflineBackupVaultStatus = {
  ok: true,
  config: {
    enabled: true,
    notifyPushOnComplete: true,
    profiles: [
      {
        id: 'vault-prev-1',
        name: 'Tresor-Platte A (Büro / Bankschließfach)',
        diskUuid: 'A4F8-92C1-409B-7E11',
        diskLabel: 'WD-ELEMENTS-4TB',
        sourceDirs: ['/srv/fotos', '/srv/dokumente'],
        engine: 'restic',
        targetSubdir: 'arctis-offline-vault',
        verifyAfterBackup: true,
        autoRunOnPlug: true,
        autoEject: true,
        enabled: true,
        keyfilePath: '/etc/arctisos/backup-keys/vault-prev-1.key',
        lastRunAt: new Date(Date.now() - 3 * 86400 * 1000).toISOString(),
        lastStatus: 'OK',
      },
    ],
    history: [
      {
        id: 'vault-run-prev-1',
        profileId: 'vault-prev-1',
        profileName: 'Tresor-Platte A (Büro / Bankschließfach)',
        diskLabel: 'WD-ELEMENTS-4TB',
        diskUuid: 'A4F8-92C1-409B-7E11',
        engine: 'restic',
        status: 'OK',
        ejected: true,
        durationSec: 184,
        finishedAt: new Date(Date.now() - 3 * 86400 * 1000).toISOString(),
        message: 'Verschlüsseltes Restic-Backup (2 Ordner, verifiziert) in 184s abgeschlossen · Platte sicher ausgeworfen (abziehbar).',
      },
    ],
  },
  connectedDrives: [
    {
      devicePath: '/dev/sde1',
      name: 'sde1',
      label: 'WD-ELEMENTS-4TB',
      uuid: 'A4F8-92C1-409B-7E11',
      model: 'WD Elements 2621',
      bus: 'USB',
      fsType: 'ext4',
      sizeBytes: 4_000_000_000_000,
      sizeGb: 3726.0,
      mountpoint: null,
      registeredProfileId: 'vault-prev-1',
      registeredProfileName: 'Tresor-Platte A (Büro / Bankschließfach)',
    },
  ],
  udevRuleInstalled: true,
  runnerInstalled: true,
  rsyncAvailable: true,
  resticAvailable: true,
  udisksctlAvailable: true,
  availableSources: [
    { path: '/srv/fotos', label: 'fotos' },
    { path: '/srv/dokumente', label: 'dokumente' },
    { path: '/srv/medien', label: 'medien' },
  ],
};

export const OfflineBackupVaultPanel: React.FC<OfflineBackupVaultPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<OfflineBackupVaultStatus | null>(isLive ? null : PREVIEW_VAULT_STATUS);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New Profile Form
  const [name, setName] = useState('Offline-Backup-Festplatte');
  const [diskUuid, setDiskUuid] = useState('');
  const [diskLabel, setDiskLabel] = useState('');
  const [engine, setEngine] = useState<'rsync' | 'restic'>('rsync');
  const [targetSubdir, setTargetSubdir] = useState('arctis-offline-vault');
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [verifyAfterBackup, setVerifyAfterBackup] = useState(true);
  const [autoRunOnPlug, setAutoRunOnPlug] = useState(true);
  const [autoEject, setAutoEject] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_VAULT_STATUS);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setAuthNeeded(false);
    try {
      const data = await fetchLiveOfflineVaultStatus(adminToken);
      setStatus(data);
      if (!diskUuid && data.connectedDrives[0]?.uuid) {
        setDiskUuid(data.connectedDrives[0].uuid);
        setDiskLabel(data.connectedDrives[0].label);
      }
      if (selectedSources.length === 0 && data.availableSources[0]?.path) {
        setSelectedSources([data.availableSources[0].path]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, diskUuid, isLive, selectedSources.length]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const toggleSource = (p: string) => {
    setSelectedSources((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diskUuid.trim()) {
      onNotify('Bitte wähle oben eine angeschlossene USB-Festplatte aus oder gib deren UUID ein.');
      return;
    }
    if (selectedSources.length === 0) {
      onNotify('Bitte wähle mindestens einen NAS-Ordner aus, der gesichert werden soll.');
      return;
    }

    if (!isLive) {
      const newProf = {
        id: `vault-prev-${Date.now()}`,
        name: name.trim() || 'Offline-Backup-Festplatte',
        diskUuid: diskUuid.trim(),
        diskLabel: diskLabel.trim() || 'USB-Festplatte',
        sourceDirs: selectedSources,
        engine,
        targetSubdir: targetSubdir.trim() || 'arctis-offline-vault',
        verifyAfterBackup,
        autoRunOnPlug,
        autoEject,
        enabled: true,
        keyfilePath: engine === 'restic' ? '/etc/arctisos/backup-keys/vault-custom.key' : null,
        lastRunAt: null,
        lastStatus: null,
      };
      setStatus((prev) =>
        prev ? { ...prev, config: { ...prev.config, profiles: [...prev.config.profiles, newProf] } } : prev
      );
      onNotify(`Offline-Tresor-Profil „${newProf.name}“ gespeichert.`);
      return;
    }

    setBusyKey('save');
    setErrorMsg(null);
    try {
      const res = await saveLiveOfflineVaultProfile(adminToken, {
        name,
        diskUuid,
        diskLabel,
        sourceDirs: selectedSources,
        engine,
        targetSubdir,
        verifyAfterBackup,
        autoRunOnPlug,
        autoEject,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteProfile = async (id: string) => {
    if (!isLive) {
      setStatus((prev) =>
        prev
          ? { ...prev, config: { ...prev.config, profiles: prev.config.profiles.filter((p) => p.id !== id) } }
          : prev
      );
      onNotify('Offline-Backup-Profil entfernt.');
      return;
    }
    setBusyKey(`del-${id}`);
    try {
      const res = await saveLiveOfflineVaultProfile(adminToken, { deleteProfileId: id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleGlobal = async (patch: { enabled?: boolean; notifyPushOnComplete?: boolean }) => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, config: { ...prev.config, ...patch } } : prev));
      onNotify('Einstellung gespeichert.');
      return;
    }
    setBusyKey('global');
    try {
      const res = await saveLiveOfflineVaultProfile(adminToken, { updateGlobalOnly: true, ...patch });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Aktualisierung fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunNow = async (profileId: string) => {
    if (!isLive) {
      onNotify('Offline-Backup gestartet, verifiziert und Platte sicher ausgeworfen (Vorschau).');
      return;
    }
    setBusyKey(`run-${profileId}`);
    setErrorMsg(null);
    try {
      const res = await runLiveOfflineVaultBackup(adminToken, { profileId });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Backup-Lauf fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleEject = async (devicePath: string) => {
    if (!isLive) {
      onNotify(`Festplatte ${devicePath} sicher ausgehängt — Kabel kann jetzt abgezogen werden.`);
      return;
    }
    setBusyKey(`eject-${devicePath}`);
    try {
      const res = await ejectLiveOfflineVaultDrive(adminToken, devicePath);
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Auswerfen fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const vaultProfiles = status?.config.profiles || [];
  const vaultDrives = status?.connectedDrives || [];

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Offline-USB-Tresor & 3-2-1 Air-Gap Autopilot"
        subtitle="Automatische Hardware-UUID-Erkennung per udev, verschlüsselte Restic/Rsync-Sicherung, Integritätsprüfung und stromloser Auto-Auswurf."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-offline-usb-vault-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Offline-USB-Tresor Prüfbericht',
            `udev-Automatik: ${status?.config.enabled !== false ? 'Aktiv' : 'Deaktiviert'}`,
            `Registrierte Tresor-Platten: ${vaultProfiles.length}`,
            `Aktuell angesteckte USB-Laufwerke: ${vaultDrives.length}`,
            `Verlaufseinträge: ${status?.config.history.length ?? 0}`,
            ...vaultProfiles.map(
              (p) => `- ${p.name} [${p.engine.toUpperCase()}] UUID=${p.diskUuid} · Quellen: ${p.sourceDirs.join(', ')} · Status: ${p.lastStatus || 'Ausstehend'}`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Tresor-Profile',
            value: String(vaultProfiles.length),
            sublabel: status?.config.enabled !== false ? 'udev Auto-Start an' : 'Nur manuell',
            tone: vaultProfiles.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'USB-Laufwerke',
            value: String(vaultDrives.length),
            sublabel: vaultDrives.length > 0 ? 'angesteckt' : 'Air-Gap getrennt',
            tone: vaultDrives.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'Werkzeuge',
            value: status?.resticAvailable ? 'Restic + Rsync' : 'Rsync',
            sublabel: status?.udisksctlAvailable ? 'udisksctl Auswurf OK' : 'umount Fallback',
          },
          {
            label: 'Tresor-Läufe',
            value: String(status?.config.history.length ?? 0),
            sublabel: status?.config.history[0]?.status ? `Letzter: ${status.config.history[0].status}` : 'Noch kein Lauf',
          },
        ]}
        templates={[
          {
            id: 'tpl-vault-restic',
            title: 'Bankschließfach AES-256 (Restic)',
            description: 'Konfiguriert das Formular für verschlüsselte Restic-Backups mit Auto-Verify und Auto-Auswurf.',
            actionLabel: 'Restic-Vorlage laden',
            onApply: () => {
              setName('Tresor-Platte Schließfach (AES-256)');
              setEngine('restic');
              setVerifyAfterBackup(true);
              setAutoRunOnPlug(true);
              setAutoEject(true);
              onNotify('Restic AES-256 Tresor-Vorlage ins Formular geladen.');
            },
          },
          {
            id: 'tpl-vault-rsync',
            title: 'Familien-Notfallplatte (Rsync Klartext)',
            description: 'Direkt an jedem PC/Mac lesbare Kopie ohne Passwort-Hürde für den Notfallkoffer.',
            actionLabel: 'Rsync-Vorlage laden',
            onApply: () => {
              setName('Familien-Notfallplatte (Direkt lesbar)');
              setEngine('rsync');
              setVerifyAfterBackup(true);
              setAutoRunOnPlug(true);
              setAutoEject(true);
              onNotify('Rsync Klartext-Notfallvorlage ins Formular geladen.');
            },
          },
          {
            id: 'tpl-vault-scan',
            title: 'USB-Platten jetzt scannen',
            description: 'Prüft alle externen USB-Blockgeräte auf eindeutige Partitions-UUIDs.',
            actionLabel: 'Jetzt scannen',
            onApply: () => void loadStatus(),
          },
        ]}
        expertChecks={[
          {
            id: 'chk-vault-lsblk',
            title: 'Externe USB-Blockgeräte & UUIDs prüfen',
            description: 'Listet Label, UUID, Dateisystem und Transporttyp aller angeschlossenen Laufwerke.',
            command: 'lsblk -o NAME,LABEL,UUID,FSTYPE,TRAN,SIZE',
          },
          {
            id: 'chk-vault-udev',
            title: 'udev-Geräteeigenschaften inspizieren',
            description: 'Prüft die Hardware-Attribute eines USB-Laufwerks für die udev-Trigger-Regel.',
            command: 'udevadm info --query=all --name=/dev/sde1',
          },
          {
            id: 'chk-vault-restic',
            title: 'Restic-Snapshot-Bestand verifizieren',
            description: 'Listet alle verschlüsselten Sicherungsstände im Offline-Tresor-Repository.',
            command: 'restic snapshots --repo /mnt/usb-vault/arctis-offline-vault',
          },
        ]}
      />
      {authNeeded && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
          <span className="flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            Admin-Anmeldung erforderlich, um den automatischen Offline-USB-Festplatten-Tresor zu verwalten.
          </span>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-3 py-1.5 bg-[#0067C0] text-white rounded-md font-medium whitespace-nowrap"
          >
            Jetzt anmelden
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Header & Global Switches */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <HardDriveDownload className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Automatischer Offline-USB-Festplatten-Tresor (3-2-1 Air-Gap)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Stecke deine registrierte Backup-Festplatte einfach an das NAS an: ArctisOS erkennt die eindeutige Hardware-UUID, sichert deine NAS-Ordner inkrementell (Rsync oder AES-256 Restic), prüft die Daten, wirft die Platte stromlos aus und meldet „Fertig — Kabel abziehen“ aufs Handy.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            USB-Platten scannen
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-slate-100 dark:border-white/[0.08] text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={status?.config.enabled !== false}
              disabled={busyKey === 'global'}
              onChange={(e) => void handleToggleGlobal({ enabled: e.target.checked })}
              className="rounded border-slate-300 text-[#0067C0]"
            />
            Auto-Start beim Anstecken registrierter Platten (udev-Automatik)
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={status?.config.notifyPushOnComplete !== false}
              disabled={busyKey === 'global'}
              onChange={(e) => void handleToggleGlobal({ notifyPushOnComplete: e.target.checked })}
              className="rounded border-slate-300 text-[#0067C0]"
            />
            <Bell className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Handy-Push bei Abschluss („Platte sicher abziehen“)
          </label>
          <span className="ml-auto font-mono text-[11px] text-slate-500">
            udev: {status?.udevRuleInstalled ? 'aktiv' : 'bereit'} · rsync: {status?.rsyncAvailable ? 'OK' : 'fehlt'} · restic:{' '}
            {status?.resticAvailable ? 'OK' : 'optional'}
          </span>
        </div>
      </section>

      {/* Connected External USB Drives */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Usb className="w-4 h-4 text-emerald-500" />
            Aktuell angeschlossene externe USB-Laufwerke ({status?.connectedDrives.length ?? 0})
          </h3>
          <span className="text-[11px] text-slate-500">System- &amp; interne Pool-Laufwerke werden automatisch ausgeblendet</span>
        </div>

        {!status || status.connectedDrives.length === 0 ? (
          <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#111111] border border-dashed border-slate-200 dark:border-white/[0.1] text-center text-xs text-slate-500 dark:text-slate-400">
            Derzeit ist keine externe USB-Backup-Festplatte angesteckt. Schließe eine USB-Festplatte an und klicke oben auf „USB-Platten scannen“.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {status.connectedDrives.map((d) => (
              <div
                key={d.devicePath}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      {d.label} ({d.sizeGb} GB)
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {d.devicePath} · {d.fsType}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 break-all">
                    UUID: {d.uuid || 'keine UUID'}
                  </div>
                  {d.registeredProfileName && (
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Verknüpft mit: {d.registeredProfileName}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {d.registeredProfileId ? (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleRunNow(d.registeredProfileId!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] text-white rounded-lg"
                    >
                      <Play className="w-3 h-3" />
                      {busyKey === `run-${d.registeredProfileId}` ? 'Sichere…' : 'Jetzt sichern'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDiskUuid(d.uuid);
                        setDiskLabel(d.label);
                        setName(`Tresor ${d.label}`);
                        onNotify(`UUID von „${d.label}“ in das Formular übernommen.`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#0067C0]/40 text-[#0067C0] dark:text-[#4CC2FF] rounded-lg hover:bg-[#0067C0]/10"
                    >
                      <Plus className="w-3 h-3" />
                      Als Backup-Platte wählen
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleEject(d.devicePath)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-lg"
                  >
                    <Unplug className="w-3 h-3" />
                    Sicher auswerfen
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Register New Vault Profile + Existing Profiles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Neue Offline-Backup-Platte registrieren
          </h3>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Name der Backup-Platte
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z. B. Tresor-Platte A (Schließfach)"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Partitions-UUID der USB-Platte
              </label>
              <input
                type="text"
                value={diskUuid}
                onChange={(e) => setDiskUuid(e.target.value)}
                placeholder="Oben per Klick übernehmen oder UUID eintragen"
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Backup-Verfahren
                </label>
                <select
                  value={engine}
                  onChange={(e) => setEngine(e.target.value as 'rsync' | 'restic')}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="rsync">Rsync (direkt lesbar)</option>
                  <option value="restic">Restic (AES-256 verschlüsselt)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Zielordner auf USB-Platte
                </label>
                <input
                  type="text"
                  value={targetSubdir}
                  onChange={(e) => setTargetSubdir(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Zu sichernde NAS-Ordner
              </label>
              <div className="flex flex-wrap gap-2">
                {(status?.availableSources || (isLive ? [] : PREVIEW_VAULT_STATUS.availableSources)).map((src) => {
                  const active = selectedSources.includes(src.path);
                  return (
                    <button
                      key={src.path}
                      type="button"
                      onClick={() => toggleSource(src.path)}
                      className={`px-2.5 py-1.5 rounded-lg border font-mono text-[11px] transition-colors ${
                        active
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {src.path}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-1 text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRunOnPlug}
                  onChange={(e) => setAutoRunOnPlug(e.target.checked)}
                  className="rounded border-slate-300 text-[#0067C0]"
                />
                Automatisch beim Einstecken starten
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyAfterBackup}
                  onChange={(e) => setVerifyAfterBackup(e.target.checked)}
                  className="rounded border-slate-300 text-[#0067C0]"
                />
                Daten nach dem Sichern prüfen (Integrität)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoEject}
                  onChange={(e) => setAutoEject(e.target.checked)}
                  className="rounded border-slate-300 text-[#0067C0]"
                />
                Festplatte nach Abschluss sicher auswerfen &amp; abschalten
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={busyKey === 'save'}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] text-white rounded-lg transition-colors disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4" />
            {busyKey === 'save' ? 'Speichere Profil & udev-Regel…' : 'Offline-Tresor-Platte speichern'}
          </button>
        </form>

        {/* Registered Vault Profiles & History */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Registrierte Offline-Backup-Platten ({status?.config.profiles.length ?? 0})
            </h3>
            {!status || status.config.profiles.length === 0 ? (
              <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#111111] border border-dashed border-slate-200 dark:border-white/[0.1] text-xs text-slate-500 text-center">
                Noch keine Offline-Backup-Festplatte registriert.
              </div>
            ) : (
              <div className="space-y-3">
                {status.config.profiles.map((prof) => {
                  const isConnected = status.connectedDrives.some(
                    (d) => d.uuid.toLowerCase() === prof.diskUuid.toLowerCase()
                  );
                  return (
                    <div
                      key={prof.id}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {prof.name}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]">
                            {prof.engine.toUpperCase()}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              isConnected
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : 'bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {isConnected ? 'Angeschlossen' : 'Offline (im Tresor)'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!isConnected || busyKey !== null}
                            onClick={() => void handleRunNow(prof.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0067C0] text-white rounded-md disabled:opacity-40"
                          >
                            <Play className="w-3 h-3" />
                            Starten
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleDeleteProfile(prof.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-500 rounded-md"
                            aria-label="Profil löschen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        UUID: {prof.diskUuid} · Quellen: {prof.sourceDirs.join(', ')}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap gap-3">
                        <span>{prof.autoRunOnPlug ? 'Auto-Start bei Einstecken' : 'Nur manuell'}</span>
                        <span>·</span>
                        <span>{prof.autoEject ? 'Auto-Auswurf nach Abschluss' : 'Eingehängt lassen'}</span>
                        {prof.lastRunAt && (
                          <>
                            <span>·</span>
                            <span>
                              Letzter Lauf: {new Date(prof.lastRunAt).toLocaleString('de-DE')} ({prof.lastStatus || 'OK'})
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* History */}
          {status && status.config.history.length > 0 && (
            <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Letzte Offline-Backup-Läufe
              </h4>
              <div className="space-y-2">
                {status.config.history.slice(0, 5).map((run) => (
                  <div
                    key={run.id}
                    className="p-3 rounded-lg bg-slate-50/70 dark:bg-[#111111] border border-slate-200/60 dark:border-white/[0.06] text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${run.status === 'OK' ? 'text-emerald-500' : 'text-rose-500'}`}
                        />
                        {run.profileName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {new Date(run.finishedAt).toLocaleString('de-DE')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">{run.message}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
