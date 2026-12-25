import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCheck,
  Play,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  TestTube2,
  Trash2,
} from 'lucide-react';
import {
  MigrationProtocol,
  MigrationSourcePlatform,
  NasMigrationJob,
  NasMigrationStatus,
} from '../../types/nas';
import {
  fetchLiveNasMigrationStatus,
  LiveConnectionMode,
  runLiveNasMigrationAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface NasMigrationPanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const PLATFORMS: Array<{ id: MigrationSourcePlatform; label: string; hint: string; samplePath: string }> = [
  { id: 'synology', label: 'Synology DSM', hint: 'Freigaben unter /volume1/… via rsync/SSH oder SMB', samplePath: '/volume1/daten' },
  { id: 'qnap', label: 'QNAP QTS / QuTS hero', hint: 'Freigaben unter /share/CACHEDEV1_DATA/…', samplePath: '/share/CACHEDEV1_DATA/Public' },
  { id: 'truenas', label: 'TrueNAS CORE / SCALE', hint: 'Datasets unter /mnt/tank/… via rsync/NFS', samplePath: '/mnt/tank/shares' },
  { id: 'windows', label: 'Windows Server / PC', hint: 'SMB-Freigaben ins ArctisOS übernehmen', samplePath: '//192.168.1.50/Daten' },
  { id: 'linux', label: 'Linux / OpenMediaVault', hint: 'Standard-Linux-Dateiserver via rsync/SSH', samplePath: '/srv/dev-disk-by-label-data' },
];

const CHECKLIST_LABELS: Array<{ key: keyof NasMigrationJob['checklist']; label: string }> = [
  { key: 'sharesMapped', label: 'Freigaben & Zielordner zugeordnet' },
  { key: 'usersMigrated', label: 'Benutzerkonten & Gruppen angelegt' },
  { key: 'aclVerified', label: 'Zugriffsrechte (ACL) & Prüfsummen verifiziert' },
  { key: 'cutoverDone', label: 'Endgültige Umschaltung (Cutover) abgeschlossen' },
];

export const NasMigrationPanel: React.FC<NasMigrationPanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<NasMigrationStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 4-Step DSM/QNAP Migration Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [wName, setWName] = useState('Umzug Synology Daten');
  const [wPlatform, setWPlatform] = useState<MigrationSourcePlatform>('synology');
  const [wProtocol, setWProtocol] = useState<MigrationProtocol>('rsync-ssh');
  const [wHost, setWHost] = useState('192.168.178.40');
  const [wPort, setWPort] = useState(22);
  const [wUser, setWUser] = useState('admin');
  const [wSourcePath, setWSourcePath] = useState('/volume1/daten');
  const [wTargetPath, setWTargetPath] = useState('/mnt/tank/migration/synology');
  const [wPreserveAcl, setWPreserveAcl] = useState(true);
  const [wVerifyChecksum, setWVerifyChecksum] = useState(true);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveNasMigrationStatus(token);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Migrations-Assistent konnte nicht geladen werden.');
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
      const res = await runLiveNasMigrationAction(token, payload);
      if (res.status) setStatus(res.status);
      else await loadStatus();
      onNotify(res.message || fallbackMsg);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Migrations-Aktion fehlgeschlagen.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateJob = async () => {
    const ok = await runAction(
      {
        action: 'create-job',
        name: wName.trim(),
        sourcePlatform: wPlatform,
        protocol: wProtocol,
        sourceHost: wHost.trim(),
        sourcePort: wPort,
        sourceUser: wUser.trim(),
        sourcePath: wSourcePath.trim(),
        targetPath: wTargetPath.trim(),
        preserveAcl: wPreserveAcl,
        verifyChecksum: wVerifyChecksum,
        dryRun: true,
      },
      `Migrations-Auftrag „${wName}“ angelegt.`
    );
    if (ok) {
      setShowWizard(false);
      setWizStep(0);
    }
  };

  const jobs = status?.jobs || [];

  const statusBadge = (st: NasMigrationJob['status']) => {
    if (st === 'completed') return { label: 'Abgeschlossen', cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/12' };
    if (st === 'dry-run-ok') return { label: 'Dry-Run OK', cls: 'text-[#0067C0] dark:text-[#4CC2FF] bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15' };
    if (st === 'error') return { label: 'Fehler', cls: 'text-rose-700 dark:text-rose-300 bg-rose-500/12' };
    return { label: 'Geplant', cls: 'text-slate-600 dark:text-slate-300 bg-slate-200/70 dark:bg-white/[0.08]' };
  };

  const completedJobs = jobs.filter((j) => j.status === 'completed').length;
  const dryRunOkJobs = jobs.filter((j) => j.status === 'dry-run-ok').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="NAS-Migration & Cutover Studio"
        subtitle="Geführter Daten-Umzug von Synology DSM, QNAP QTS, TrueNAS & Linux mit Dry-Run, ACL-Erhalt & SHA-256-Prüfung."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-nas-migration.txt"
        buildReportText={() =>
          [
            `ArctisOS NAS-Migrations- & Cutover-Bericht`,
            `Aufträge: ${jobs.length} · Abgeschlossen: ${completedJobs} · Dry-Run OK: ${dryRunOkJobs}`,
            ...jobs.map(
              (j) =>
                `  ${j.name} [${j.status.toUpperCase()}]: ${j.sourcePlatform} ${j.sourceUser}@${j.sourceHost}:${j.sourcePath} -> ${j.targetPath}`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'Migrations-Jobs', value: `${jobs.length}`, sublabel: `${completedJobs} abgeschlossen`, tone: completedJobs > 0 ? 'ok' : 'default' },
          { label: 'Dry-Run geprüft', value: `${dryRunOkJobs}`, sublabel: 'Ohne Datenverlust', tone: dryRunOkJobs > 0 ? 'ok' : 'default' },
          { label: 'Standard-Quellsystem', value: wPlatform.toUpperCase(), sublabel: wProtocol },
          { label: 'Integrität', value: wVerifyChecksum ? 'Prüfsumme + ACL' : 'Schnellmodus', sublabel: connectionMode === 'live-host' ? 'Live-Host' : 'Vorschau' },
        ]}
        templates={[
          {
            id: 'mig-synology',
            title: 'Synology DSM (/volume1) via rsync/SSH',
            description: 'Belegt den Assistenten mit Synology-Standardpfad, POSIX-ACLs und Prüfsummen-Dry-Run vor.',
            actionLabel: 'Synology-Umzug',
            onApply: () => {
              setWPlatform('synology');
              setWProtocol('rsync-ssh');
              setWPort(22);
              setWName('Umzug Synology DSM');
              setWSourcePath('/volume1/daten');
              setWTargetPath('/mnt/tank/migration/synology');
              setWPreserveAcl(true);
              setWVerifyChecksum(true);
              setWizStep(0);
              setShowWizard(true);
              onNotify('Synology DSM Migrations-Vorlage im Assistenten geladen.');
            },
          },
          {
            id: 'mig-qnap',
            title: 'QNAP QTS / QuTS hero (/share/CACHEDEV1_DATA)',
            description: 'Konfiguriert den Umzug von QNAP-Freigaben inklusive Besitzerrechten und Cutover-Checkliste.',
            actionLabel: 'QNAP-Umzug',
            onApply: () => {
              setWPlatform('qnap');
              setWProtocol('rsync-ssh');
              setWPort(22);
              setWName('Umzug QNAP QTS');
              setWSourcePath('/share/CACHEDEV1_DATA/Public');
              setWTargetPath('/mnt/tank/migration/qnap');
              setWPreserveAcl(true);
              setWVerifyChecksum(true);
              setWizStep(0);
              setShowWizard(true);
              onNotify('QNAP QTS Migrations-Vorlage im Assistenten geladen.');
            },
          },
          {
            id: 'mig-truenas',
            title: 'TrueNAS SCALE / CORE (/mnt/tank)',
            description: 'Bereitet einen verlustfreien rsync/NFS-Umzug von bestehenden TrueNAS-Datasets vor.',
            actionLabel: 'TrueNAS-Umzug',
            onApply: () => {
              setWPlatform('truenas');
              setWProtocol('rsync-ssh');
              setWPort(22);
              setWName('Umzug TrueNAS SCALE');
              setWSourcePath('/mnt/tank/shares');
              setWTargetPath('/mnt/tank/migration/truenas');
              setWPreserveAcl(true);
              setWVerifyChecksum(true);
              setWizStep(0);
              setShowWizard(true);
              onNotify('TrueNAS Migrations-Vorlage im Assistenten geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'mig-rsync',
            title: 'Rsync Dry-Run mit ACL & Xattrs',
            command: 'rsync -aHAX --info=progress2 --dry-run admin@192.168.178.40:/volume1/daten/ /mnt/tank/migration/',
            description: 'Simuliert den vollständigen Datei-Umzug ohne Schreibzugriffe und zeigt alle Deltas an.',
          },
          {
            id: 'mig-cifs',
            title: 'SMB/CIFS Quelle temporär einhängen',
            command: 'mount -t cifs //192.168.178.40/daten /mnt/import -o ro,vers=3.0',
            description: 'Bindet Windows- oder Alt-NAS-Freigaben schreibgeschützt für einen lokalen Prüfsummen-Import ein.',
          },
          {
            id: 'mig-sha256',
            title: 'SHA-256 Cutover-Prüfsummen verifizieren',
            command: 'sha256sum -c migration-manifest.sha256',
            description: 'Bestätigt bitgenaue Übereinstimmung vor dem endgültigen Abschalten des Alt-NAS.',
          },
        ]}
      />

      {/* DSM/QNAP Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
            <ArrowRightLeft className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              NAS-Umzugs- & Migrations-Assistent
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Geführter Umzug von Synology DSM, QNAP QTS, TrueNAS, Windows oder Linux auf ArctisOS — mit Verbindungstest, sicherem Dry-Run, Prüfsummen und Cutover-Checkliste.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setWizStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Neuer Umzug
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Jobs List */}
      {jobs.length === 0 ? (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-10 text-center space-y-2.5">
          <ArrowRightLeft className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Noch kein NAS-Umzugsauftrag angelegt
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Starte den 4-Schritte-Assistenten über „Neuer Umzug“, um Freigaben von deinem bisherigen Synology-, QNAP- oder TrueNAS-System sicher ins LAN zu übernehmen.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => {
            const badge = statusBadge(job.status);
            const doneCount = Object.values(job.checklist).filter(Boolean).length;
            return (
              <div
                key={job.id}
                className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {job.name}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="font-mono text-[11px] uppercase text-slate-500 dark:text-slate-400">
                        {job.sourcePlatform} · {job.protocol}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      {job.sourceUser}@{job.sourceHost}:{job.sourcePort} ({job.sourcePath}) → {job.targetPath}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {job.transferredSummary}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction({ action: 'test-source', id: job.id }, `Quell-NAS ${job.sourceHost} getestet.`)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      Verbindung testen
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction({ action: 'run-dry-run', id: job.id }, `Dry-Run für „${job.name}“ abgeschlossen.`)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10"
                    >
                      <TestTube2 className="w-3.5 h-3.5" />
                      Dry-Run
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction({ action: 'run-sync', id: job.id }, `Live-Migration „${job.name}“ gestartet.`)
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Sync starten
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction({ action: 'delete-job', id: job.id }, `Auftrag „${job.name}“ gelöscht.`)
                      }
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      aria-label="Auftrag entfernen"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Cutover Checklist */}
                <div className="pt-3 border-t border-slate-100 dark:border-white/[0.07]">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <ClipboardCheck className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      Umzugs- & Cutover-Checkliste
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {doneCount} / 4 erledigt
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {CHECKLIST_LABELS.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 px-3 py-2 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={job.checklist[item.key]}
                          disabled={busy}
                          onChange={(e) =>
                            void runAction(
                              { action: 'update-checklist', id: job.id, key: item.key, value: e.target.checked },
                              'Checkliste aktualisiert.'
                            )
                          }
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span className={job.checklist[item.key] ? 'line-through text-slate-400' : ''}>
                          {item.label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4-Step DSM/QNAP Migration Wizard */}
      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="NAS-Migrations-Assistent"
          subtitle="Altes NAS im Heimnetz verbinden und Daten sicher nach ArctisOS übernehmen"
          icon={<ArrowRightLeft className="w-4 h-4" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowWizard(false)}
          onSubmit={handleCreateJob}
          submitLabel="Auftrag anlegen"
          busy={busy}
          steps={[
            {
              id: 'platform',
              title: 'Quell-Plattform',
              subtitle: 'Bisheriges NAS-System auswählen',
              canProceed: wName.trim().length >= 2,
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {PLATFORMS.map((p) => {
                      const active = wPlatform === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setWPlatform(p.id);
                            setWSourcePath(p.samplePath);
                            setWName(`Umzug ${p.label}`);
                          }}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            active
                              ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12'
                              : 'border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between">
                            <span>{p.label}</span>
                            {active && <CheckCircle2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Auftragsname
                    </label>
                    <input
                      type="text"
                      value={wName}
                      onChange={(e) => setWName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'connection',
              title: 'Protokoll & LAN-Adresse',
              subtitle: 'Zugangsdaten zum Quell-NAS (nur LAN/VPN)',
              canProceed: wHost.trim().length >= 7 && wUser.trim().length >= 1,
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { id: 'rsync-ssh', label: 'rsync über SSH', port: 22 },
                      { id: 'smb', label: 'SMB / CIFS', port: 445 },
                      { id: 'nfs', label: 'NFSv4', port: 2049 },
                    ] as const).map((proto) => (
                      <button
                        key={proto.id}
                        type="button"
                        onClick={() => {
                          setWProtocol(proto.id);
                          setWPort(proto.port);
                        }}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border ${
                          wProtocol === proto.id
                            ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {proto.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Private LAN-/VPN-IP des Quell-NAS
                      </label>
                      <input
                        type="text"
                        value={wHost}
                        onChange={(e) => setWHost(e.target.value)}
                        placeholder="192.168.178.40"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Port
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={wPort}
                        onChange={(e) => setWPort(Number(e.target.value) || 22)}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Benutzername auf dem Quell-NAS
                    </label>
                    <input
                      type="text"
                      value={wUser}
                      onChange={(e) => setWUser(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'paths',
              title: 'Pfade & Optionen',
              subtitle: 'Quell-Ordner, ArctisOS-Zielpfad & Prüfsummen',
              canProceed:
                wSourcePath.trim().length > 1 &&
                (wTargetPath.trim().startsWith('/mnt/') || wTargetPath.trim().startsWith('/srv/')),
              content: (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Quell-Pfad auf dem alten NAS
                    </label>
                    <input
                      type="text"
                      value={wSourcePath}
                      onChange={(e) => setWSourcePath(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Ziel-Pfad auf ArctisOS (unter /mnt/ oder /srv/)
                    </label>
                    <input
                      type="text"
                      value={wTargetPath}
                      onChange={(e) => setWTargetPath(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wPreserveAcl}
                        onChange={(e) => setWPreserveAcl(e.target.checked)}
                        className="rounded border-slate-300 text-[#0067C0]"
                      />
                      POSIX-ACLs, Zeitstempel & Besitzerrechte mitnehmen
                    </label>
                    <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wVerifyChecksum}
                        onChange={(e) => setWVerifyChecksum(e.target.checked)}
                        className="rounded border-slate-300 text-[#0067C0]"
                      />
                      Dateien per Prüfsumme verifizieren (empfohlen für vollständigen Umzug)
                    </label>
                  </div>
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Migrations-Auftrag prüfen & anlegen',
              content: (
                <WizardSummaryGrid
                  items={[
                    { label: 'Auftrag', value: wName },
                    { label: 'Quell-Plattform', value: wPlatform.toUpperCase() },
                    { label: 'Verbindung', value: `${wProtocol.toUpperCase()} · ${wUser}@${wHost}:${wPort}`, mono: true },
                    { label: 'Quell-Pfad', value: wSourcePath, mono: true },
                    { label: 'ArctisOS-Ziel', value: wTargetPath, mono: true },
                    {
                      label: 'Optionen',
                      value: `ACL=${wPreserveAcl ? 'Ja' : 'Nein'} · Prüfsumme=${wVerifyChecksum ? 'Ja' : 'Nein'} · Startet im Dry-Run`,
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
