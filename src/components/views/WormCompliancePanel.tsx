import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileLock2,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  WormComplianceStatus,
  WormVaultBackend,
  WormVaultMode,
} from '../../types/nas';
import {
  fetchLiveWormVaultStatus,
  LiveConnectionMode,
  runLiveWormVaultAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface WormCompliancePanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

function formatBytes(b: number): string {
  if (!b || b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const WormCompliancePanel: React.FC<WormCompliancePanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<WormComplianceStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 4-Step DSM/QNAP WORM Vault Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [wName, setWName] = useState('Buchhaltung GoBD');
  const [wPath, setWPath] = useState('/mnt/tank/gobd-archiv');
  const [wBackend, setWBackend] = useState<WormVaultBackend>('fs-immutable');
  const [wMode, setWMode] = useState<WormVaultMode>('compliance');
  const [wPreset, setWPreset] = useState<'gobd-6y' | 'gobd-10y' | 'custom'>('gobd-10y');
  const [wCustomDays, setWCustomDays] = useState(365);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveWormVaultStatus(token);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'WORM-Tresor-Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [connectionMode, token, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>, fallbackMsg: string) => {
    if (connectionMode !== 'live-host') {
      onNotify(`${fallbackMsg} (Vorschau-Modus)`);
      return true;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveWormVaultAction(token, payload);
      await loadStatus();
      onNotify(res.message || fallbackMsg);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'WORM-Aktion fehlgeschlagen.');
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVault = async () => {
    const retentionDays = wPreset === 'gobd-6y' ? 2190 : wPreset === 'gobd-10y' ? 3650 : wCustomDays;
    const ok = await runAction(
      {
        action: 'create-vault',
        name: wName,
        path: wPath,
        backend: wBackend,
        mode: wMode,
        preset: wPreset,
        retentionDays,
      },
      `WORM-Tresor „${wName}“ angelegt.`
    );
    if (ok) {
      setShowWizard(false);
      setWizStep(0);
    }
  };

  const vaults = status?.vaults || [];
  const complianceCount = vaults.filter((v) => v.mode === 'compliance').length;
  const vaultCount = vaults.length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="WORM- & GoBD-Compliance-Tresor Studio"
        subtitle="Revisionssichere Unveränderbarkeit (6/10 Jahre GoBD), FS-Immutable, ZFS Hold & S3 Object Lock."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-worm-gobd-compliance.txt"
        buildReportText={() =>
          [
            `ArctisOS WORM / GoBD Compliance Bericht`,
            `Tresore gesamt: ${vaultCount} · Compliance-Modus (strikt): ${complianceCount}`,
            ...vaults.map(
              (v) => `  ${v.name} [${v.mode.toUpperCase()} / ${v.backend}]: ${v.path} · Sperre bis ${v.retainUntil}`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'WORM-Tresore', value: `${vaultCount}`, sublabel: `${complianceCount} GoBD-Compliance`, tone: vaultCount > 0 ? 'ok' : 'default' },
          { label: 'Standard-Frist', value: wPreset === 'gobd-10y' ? '10 Jahre' : wPreset === 'gobd-6y' ? '6 Jahre' : `${wCustomDays} Tage`, sublabel: 'AO / HGB / GoBD' },
          { label: 'Sperr-Backend', value: wBackend, sublabel: wMode === 'compliance' ? 'Unaufhebbar' : 'Governance' },
          { label: 'Verbindungsmodus', value: connectionMode === 'live-host' ? 'Live-Host' : 'Vorschau', sublabel: 'Audit-fähig' },
        ]}
        templates={[
          {
            id: 'worm-gobd-10y',
            title: 'GoBD 10 Jahre (Buchhaltung)',
            description: 'Konfiguriert einen strikten Compliance-Tresor für Rechnungen & Jahresabschlüsse (3650 Tage).',
            actionLabel: '10J-Tresor vorbereiten',
            onApply: () => {
              setWName('Buchhaltung GoBD 10J');
              setWMode('compliance');
              setWPreset('gobd-10y');
              setWizStep(0);
              setShowWizard(true);
              onNotify('GoBD 10-Jahres-Compliance-Vorlage im Assistenten geladen.');
            },
          },
          {
            id: 'worm-gobd-6y',
            title: 'GoBD 6 Jahre (Geschäftsbriefe)',
            description: 'Erstellt einen revisionssicheren 6-Jahres-Tresor (2190 Tage) für Handelskorrespondenz.',
            actionLabel: '6J-Tresor vorbereiten',
            onApply: () => {
              setWName('Korrespondenz GoBD 6J');
              setWMode('compliance');
              setWPreset('gobd-6y');
              setWizStep(0);
              setShowWizard(true);
              onNotify('GoBD 6-Jahres-Compliance-Vorlage im Assistenten geladen.');
            },
          },
          {
            id: 'worm-gov-365',
            title: 'Ransomware-Governance (365 Tage)',
            description: 'Aktiviert einen 1-Jahres-Schutz gegen Verschlüsselungstrojaner mit Admin-Governance.',
            actionLabel: '365T-Schutz vorbereiten',
            onApply: () => {
              setWName('Ransomware-Schutzarchiv');
              setWMode('governance');
              setWPreset('custom');
              setWCustomDays(365);
              setWizStep(0);
              setShowWizard(true);
              onNotify('Governance 365-Tage-Schutzvorlage im Assistenten geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'worm-lsattr',
            title: 'Immutable-Flags (+i) auf Archivdateien prüfen',
            description: 'Verifiziert, dass geschützte GoBD-Dokumente auf Kernel-Ebene unveränderbar sind.',
            command: 'lsattr -R /mnt/tank/gobd-archiv | head -n 30',
          },
          {
            id: 'worm-zfs-holds',
            title: 'Aktive ZFS-Snapshot-Holds auflisten',
            description: 'Zeigt alle gegen Löschung gesperrten ZFS-Snapshots im Hauptpool.',
            command: 'zfs holds -r tank',
          },
          {
            id: 'worm-chattr',
            title: 'Einzeldatei manuell unveränderbar versiegeln',
            description: 'Setzt das Linux-Immutable-Bit gegen Überschreiben, Umbenennen und Löschen.',
            command: 'chattr +i /mnt/tank/gobd-archiv/beleg.pdf',
          },
        ]}
      />

      {/* Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <FileLock2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              WORM- &amp; GoBD-Compliance-Tresor (Unveränderbare Archive &amp; S3 Object Lock)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Revisionssichere Write-Once-Read-Many-Ordner (chattr +i, Btrfs Read-Only &amp; RustFS S3 Object Lock) mit verbindlicher GoBD-Aufbewahrungsfrist.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => {
              setWizStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            WORM-Tresor anlegen
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Aktive WORM-Tresore</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {vaults.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            davon {complianceCount} im GoBD-Compliance-Modus
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Versiegelte Dateien</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {status?.totalLockedFiles ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Umfang: {formatBytes(status?.totalLockedBytes ?? 0)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Host-Sperr-Engines</div>
          <div className="text-xs font-mono text-slate-800 dark:text-slate-200 mt-2 space-y-0.5">
            <div>chattr/lsattr: {status?.tools.chattr ? 'Bereit' : 'Optional'}</div>
            <div>Btrfs / RustFS: {status?.tools.btrfs ? 'Btrfs OK' : '—'} · {status?.tools.rustfs ? 'S3 OK' : 'Optional'}</div>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Ransomware- &amp; Löschschutz</div>
          <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 mt-1.5 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Compliance-Sperre aktiv
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Verkürzung &amp; Vorab-Löschung blockiert
          </div>
        </div>
      </div>

      {/* Vault List */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Konfigurierte WORM- &amp; GoBD-Tresore
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Erlaubte Basisverzeichnisse: /mnt/ &amp; /srv/
          </span>
        </div>

        {vaults.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/[0.1]">
            <Lock className="w-7 h-7 mx-auto text-slate-400 mb-2" />
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Noch kein WORM- oder GoBD-Tresor eingerichtet
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-lg mx-auto">
              Starte den Assistenten, um ein revisionssicheres Verzeichnis oder einen S3-Object-Lock-Tresor mit 6- oder 10-jähriger GoBD-Sperrfrist zu erstellen.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {vaults.map((v) => {
              const lockedUntilDate = v.retainUntil.slice(0, 10);
              const isComplianceLocked = v.mode === 'compliance' && Date.now() < new Date(v.retainUntil).getTime();
              return (
                <div
                  key={v.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">{v.name}</span>
                      <span
                        className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                          v.mode === 'compliance'
                            ? 'bg-red-500/12 text-red-700 dark:text-red-300 border border-red-500/20'
                            : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/20'
                        }`}
                      >
                        {v.mode === 'compliance' ? 'GoBD Compliance (Unlöschbar)' : 'Governance'}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200/70 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300">
                        {v.backend}
                      </span>
                      {v.integrityStatus === 'intact' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          SHA-256 Intakt
                        </span>
                      )}
                      {v.integrityStatus === 'tamper-alert' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400 font-semibold">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Integritäts-Alarm
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                      {v.path} · {v.lockedFilesCount} Dateien ({formatBytes(v.lockedBytes)}) · Gesperrt bis{' '}
                      <span className="text-slate-900 dark:text-white font-semibold">{lockedUntilDate}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: 'lock-files', id: v.id }, 'Dateien versiegelt.')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Versiegeln (+i)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction({ action: 'verify-integrity', id: v.id }, 'SHA-256-Prüfung abgeschlossen.')
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Integrität prüfen
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          { action: 'extend-retention', id: v.id, extraDays: 365 },
                          'Aufbewahrungsfrist um 1 Jahr verlängert.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      +1 Jahr
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: 'delete-vault', id: v.id }, 'WORM-Eintrag entfernt.')}
                      title={
                        isComplianceLocked
                          ? `Compliance-gesperrt bis ${lockedUntilDate}`
                          : 'Tresor-Eintrag entfernen'
                      }
                      className={`p-1.5 rounded-lg border ${
                        isComplianceLocked
                          ? 'border-red-500/20 text-red-400/60 hover:bg-red-500/5'
                          : 'border-slate-200 dark:border-white/[0.12] text-slate-500 hover:text-red-500'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Audit Trail */}
        {(status?.auditEvents || []).length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              WORM- &amp; Compliance-Audit-Protokoll
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {(status?.auditEvents || []).slice(0, 10).map((ev) => (
                <div
                  key={ev.id}
                  className="text-[11px] flex items-start justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-50 dark:bg-white/[0.02]"
                >
                  <span className="text-slate-700 dark:text-slate-300">
                    <span
                      className={`font-mono font-semibold mr-1.5 ${
                        ev.result === 'blocked' ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      [{ev.result.toUpperCase()}]
                    </span>
                    <strong>{ev.vaultName}:</strong> {ev.detail}
                  </span>
                  <span className="font-mono text-slate-400 shrink-0">{ev.timestamp.slice(0, 19).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4-Step WORM Vault Wizard */}
      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="WORM- & GoBD-Compliance-Tresor erstellen"
          subtitle="Unveränderbares Archiv gegen Ransomware und versehentliches Löschen einrichten"
          icon={<FileLock2 className="w-5 h-5" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowWizard(false)}
          onSubmit={() => void handleCreateVault()}
          submitLabel="WORM-Tresor aktivieren"
          busy={busy}
          steps={[
            {
              id: 'target',
              title: 'Name & Zielpfad',
              subtitle: 'Speicherort unter /mnt/ oder /srv/ wählen',
              canProceed: wName.trim().length >= 2 && (wPath.startsWith('/mnt/') || wPath.startsWith('/srv/')),
              content: (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tresor-Bezeichnung
                    </label>
                    <input
                      type="text"
                      value={wName}
                      onChange={(e) => setWName(e.target.value)}
                      placeholder="z. B. Buchhaltung GoBD 2026"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Verzeichnispfad (strikt in /mnt/ oder /srv/)
                    </label>
                    <input
                      type="text"
                      value={wPath}
                      onChange={(e) => setWPath(e.target.value)}
                      placeholder="/mnt/tank/gobd-archiv"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'backend',
              title: 'Sperr-Technologie',
              subtitle: 'Dateisystem-Immutable, Btrfs Read-Only oder S3 Object Lock',
              content: (
                <div className="grid grid-cols-1 gap-2.5">
                  {(
                    [
                      ['fs-immutable', 'Linux Immutable (chattr +i) + SHA-256-Manifest', 'Versiegelt jede Datei auf Kernel-Ebene gegen Überschreiben, Umbenennen und Löschen.'],
                      ['btrfs-ro-snapshot', 'Btrfs Read-Only Subvolume-Snapshots', 'Erzeugt unveränderbare Copy-on-Write-Snapshots mit sofortiger Integritätsprüfung.'],
                      ['s3-object-lock', 'RustFS S3 Object Lock Bucket', 'S3-kompatible Object-Lock-Retention für Backup-Software (Veeam, Restic, Borg).'],
                    ] as const
                  ).map(([id, title, desc]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setWBackend(id)}
                      className={`p-3.5 rounded-lg border text-left ${
                        wBackend === id
                          ? 'border-[#0067C0] bg-[#0067C0]/8 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                          : 'border-slate-200 dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">{title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{desc}</div>
                    </button>
                  ))}
                </div>
              ),
            },
            {
              id: 'retention',
              title: 'Modus & GoBD-Frist',
              subtitle: 'Compliance-Strenge und Aufbewahrungsdauer wählen',
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setWMode('compliance')}
                      className={`p-3.5 rounded-lg border text-left ${
                        wMode === 'compliance'
                          ? 'border-red-500 bg-red-500/8'
                          : 'border-slate-200 dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        Compliance-Modus (GoBD-streng)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Vorzeitiges Löschen oder Fristverkürzung sind selbst für Administratoren technisch gesperrt.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWMode('governance')}
                      className={`p-3.5 rounded-lg border text-left ${
                        wMode === 'governance'
                          ? 'border-[#0067C0] bg-[#0067C0]/8 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                          : 'border-slate-200 dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        Governance-Modus (Flexibel)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Schützt vor Ransomware &amp; Nutzern; Admin kann den Eintrag bei Bedarf entfernen.
                      </div>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        ['gobd-6y', 'GoBD 6 Jahre', 'Handelsbriefe (2.190 Tage)'],
                        ['gobd-10y', 'GoBD 10 Jahre', 'Rechnungen & Belege (3.650 Tage)'],
                        ['custom', 'Benutzerdefiniert', 'Eigene Tagesanzahl'],
                      ] as const
                    ).map(([p, lbl, sub]) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setWPreset(p)}
                        className={`p-3 rounded-lg border text-left ${
                          wPreset === p
                            ? 'border-[#0067C0] bg-[#0067C0]/8 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                            : 'border-slate-200 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">{lbl}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{sub}</div>
                      </button>
                    ))}
                  </div>
                  {wPreset === 'custom' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Aufbewahrungsdauer (Tage, 1–36.500)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={36500}
                        value={wCustomDays}
                        onChange={(e) => setWCustomDays(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Revisionssichere Parameter prüfen',
              content: (
                <div className="space-y-4">
                  <WizardSummaryGrid
                    items={[
                      { label: 'Tresor-Name', value: wName },
                      { label: 'Zielpfad', value: wPath },
                      { label: 'Backend', value: wBackend },
                      { label: 'Schutzmodus', value: wMode === 'compliance' ? 'GoBD Compliance (strikt)' : 'Governance' },
                      {
                        label: 'Aufbewahrungsfrist',
                        value:
                          wPreset === 'gobd-6y'
                            ? '6 Jahre (2.190 Tage)'
                            : wPreset === 'gobd-10y'
                            ? '10 Jahre (3.650 Tage)'
                            : `${wCustomDays} Tage`,
                      },
                    ]}
                  />
                  {wMode === 'compliance' && (
                    <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Im GoBD-Compliance-Modus kann dieser Tresor vor Ablauf der Frist nicht verkürzt oder gelöscht werden.
                      </span>
                    </div>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
