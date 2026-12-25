import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Plus,
  RefreshCw,
  Search,
  Play,
  Pause,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Link2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { IlmMoverStatus, IlmPolicyRecord } from '../../types/nas';
import { fetchLiveIlmStatus, runLiveIlmAction } from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface ColdDataIlmPanelProps {
  token: string | null;
  poolMounts?: string[];
  onNotify?: (message: string) => void;
  initialViewMode?: DualViewMode;
}

const TARGET_LABELS: Record<IlmPolicyRecord['targetType'], string> = {
  'cold-pool': 'Archiv-HDD-Pool (Lokal)',
  's3-glacier': 'S3 Glacier / Object Storage',
  'lto-ltfs': 'LTO-Band / LTFS-Archiv',
};

export const ColdDataIlmPanel: React.FC<ColdDataIlmPanelProps> = ({
  token,
  poolMounts = [],
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<IlmMoverStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmExecuteId, setConfirmExecuteId] = useState<string | null>(null);

  // 4-Step DSM/QNAP Policy Wizard
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [name, setName] = useState('Archivierung alter Mediendateien');
  const [sourcePath, setSourcePath] = useState(poolMounts[0] || '/mnt/storage/media');
  const [targetType, setTargetType] = useState<IlmPolicyRecord['targetType']>('cold-pool');
  const [targetPath, setTargetPath] = useState('/mnt/cold-archive/media');
  const [inactiveDays, setInactiveDays] = useState(90);
  const [minSizeMb, setMinSizeMb] = useState(100);
  const [extensionsInput, setExtensionsInput] = useState('.mkv, .mov, .iso, .zip');
  const [schedule, setSchedule] = useState('Sonntags 03:00');
  const [verifySha256, setVerifySha256] = useState(true);
  const [createStubLink, setCreateStubLink] = useState(true);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveIlmStatus(token);
      setStatus(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cold-Data-ILM-Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSavePolicy = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const extensions = extensionsInput
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean);
      const res = await runLiveIlmAction(token, {
        action: 'save-policy',
        name: name.trim(),
        sourcePath: sourcePath.trim(),
        targetType,
        targetPath: targetPath.trim(),
        inactiveDays,
        minSizeMb,
        extensions,
        schedule: schedule.trim(),
        verifySha256,
        createStubLink,
        enabled: true,
      });
      setNotice(res.message);
      onNotify?.(res.message);
      setWizardOpen(false);
      setWizardStep(0);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ILM-Regel konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handlePolicyAction = async (
    action: 'scan' | 'execute' | 'toggle' | 'delete',
    policyId: string
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveIlmAction(token, { action, id: policyId });
      setNotice(res.message);
      onNotify?.(res.message);
      setConfirmExecuteId(null);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ILM-Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const formatMb = (mb: number) =>
    mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toLocaleString('de-DE')} MB`;

  const policyCount = status?.policies?.length ?? 0;
  const activePolicies = status?.policies?.filter((p) => p.enabled).length ?? 0;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Cold-Data-Lifecycle-Mover (ILM) Studio"
        subtitle="Automatische Archivierung kalter Daten auf HDD-Pools, S3 Glacier oder LTO-Band inkl. SHA-256 & Stub-Links."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-cold-data-ilm-report.txt"
        buildReportText={() =>
          [
            `ArctisOS Cold-Data-ILM Bericht`,
            `Regeln gesamt: ${policyCount} · Aktiv: ${activePolicies} · Quellpfad-Vorgabe: ${sourcePath}`,
            ...(status?.policies || []).map(
              (p) => `  [${p.enabled ? 'AKTIV' : 'PAUSE'}] ${p.name}: ${p.sourcePath} -> ${p.targetPath} (> ${p.inactiveDays} Tage)`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'ILM-Regeln', value: `${policyCount}`, sublabel: `${activePolicies} aktiv`, tone: activePolicies > 0 ? 'ok' : 'default' },
          { label: 'Altersschwelle', value: `${inactiveDays} Tage`, sublabel: `ab ${minSizeMb} MB` },
          { label: 'Ziel-Tier', value: TARGET_LABELS[targetType].split(' ')[0], sublabel: targetPath },
          { label: 'Integrität', value: verifySha256 ? 'SHA-256 aktiv' : 'Standard', sublabel: createStubLink ? 'Mit Stub-Symlink' : 'Direktverschiebung', tone: verifySha256 ? 'ok' : 'warn' },
        ]}
        templates={[
          {
            id: 'ilm-media-90d',
            title: 'Medien-Archiv (90 Tage / > 100 MB)',
            description: 'Verschiebt lange ungenutzte MKV/MOV/ISO-Dateien mit SHA-256-Prüfung auf den Archiv-Pool.',
            actionLabel: 'Medien-Regel starten',
            onApply: () => {
              setName('Archivierung alter Mediendateien');
              setInactiveDays(90);
              setMinSizeMb(100);
              setTargetType('cold-pool');
              setVerifySha256(true);
              setCreateStubLink(true);
              setWizardStep(0);
              setWizardOpen(true);
              onNotify?.('ILM-Vorlage „Medien-Archiv (90 Tage)“ im Assistenten geladen.');
            },
          },
          {
            id: 'ilm-s3-glacier',
            title: 'Jahres-Archiv nach S3 Glacier',
            description: 'Lagert Projekte nach 365 Tagen Inaktivität sicher in günstigen Objekt-Cold-Storage aus.',
            actionLabel: 'Glacier-Regel starten',
            onApply: () => {
              setName('Jahres-Archiv S3 Glacier');
              setInactiveDays(365);
              setMinSizeMb(50);
              setTargetType('s3-glacier');
              setTargetPath('s3://arctis-cold-archive/yearly');
              setVerifySha256(true);
              setWizardStep(0);
              setWizardOpen(true);
              onNotify?.('ILM-Vorlage „S3 Glacier Jahres-Archiv“ im Assistenten geladen.');
            },
          },
          {
            id: 'ilm-lto-tape',
            title: 'LTO/LTFS Langzeit-Auslagerung',
            description: 'Bereitet kalte Rohdaten & Archive für bandbasierte LTFS-Langzeitaufbewahrung vor.',
            actionLabel: 'LTO-Regel starten',
            onApply: () => {
              setName('LTO/LTFS Langzeit-Archiv');
              setInactiveDays(180);
              setMinSizeMb(250);
              setTargetType('lto-ltfs');
              setTargetPath('/mnt/ltfs/cold-vault');
              setVerifySha256(true);
              setWizardStep(0);
              setWizardOpen(true);
              onNotify?.('ILM-Vorlage „LTO/LTFS Langzeit-Archiv“ im Assistenten geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'ilm-find',
            title: 'Kalte Dateien (> 90 Tage, > 100 MB) ermitteln',
            description: 'Simuliert den ILM-Kandidaten-Scan zerstörungsfrei auf dem Speicherpool.',
            command: 'find /mnt/storage -type f -atime +90 -size +100M',
          },
          {
            id: 'ilm-rsync',
            title: 'Prüfsummen-sicherer Transfer mit Quellenbereinigung',
            description: 'Zeigt das zugrunde liegende rsync-Transfermuster mit ACL/Xattr-Erhalt.',
            command: 'rsync -aHAX --checksum --remove-source-files',
          },
          {
            id: 'ilm-sha256',
            title: 'Archiv-Manifest per SHA-256 verifizieren',
            description: 'Prüft ausgelagerte Dateien auf dem Cold-Pool auf Bit-Identität.',
            command: 'sha256sum -c /mnt/cold-archive/manifest.sha256',
          },
        ]}
      />

      {/* Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF]">
            <Archive className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Cold-Data-Lifecycle-Mover (ILM)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verschiebt inaktive Daten regelbasiert auf Archiv-Pools, S3 Glacier oder LTO-Bänder – optional mit SHA-256-Prüfung &amp; transparenten Stub-Links.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => {
              setWizardStep(0);
              setWizardOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
          >
            <Plus className="w-3.5 h-3.5" />
            Neue ILM-Regel
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Konfigurierte Regeln</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {status?.policies.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {(status?.policies ?? []).filter((p) => p.enabled).length} aktiv
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Rückgewinnbare Hot-Kapazität
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#0067C0] dark:text-[#4CC2FF] mt-1">
            {formatMb(status?.totalReclaimableMb ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Laut letztem Dry-Run-Scan
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Transfer-Engines</div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {(
              [
                ['rsync', status?.tools.rsync],
                ['rclone', status?.tools.rclone],
                ['ltfs', status?.tools.ltfs],
              ] as const
            ).map(([tool, available]) => (
              <span
                key={tool}
                className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                  available
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                    : 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-300/40 dark:border-white/[0.08]'
                }`}
              >
                {tool}: {available ? 'bereit' : 'n.v.'}
              </span>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Policy Cards */}
      {(status?.policies.length ?? 0) === 0 ? (
        <div className="p-10 text-center bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl space-y-2">
          <Archive className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Keine Cold-Data-Regeln definiert
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Erstellen Sie eine Lifecycle-Regel, um selten genutzte Dateien nach Inaktivitäts-Alter automatisch vom schnellen NVMe-/SSD-Pool auszulagern.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {status?.policies.map((policy) => (
            <div
              key={policy.id}
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {policy.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border ${
                        policy.enabled
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                          : 'bg-slate-500/12 text-slate-600 dark:text-slate-400 border-slate-500/25'
                      }`}
                    >
                      {policy.enabled ? 'Aktiv' : 'Pausiert'}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10.5px] font-medium bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20">
                      {TARGET_LABELS[policy.targetType]}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                    <span>{policy.sourcePath}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    <span>{policy.targetPath}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePolicyAction('scan', policy.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Dry-Run Scan
                  </button>
                  {confirmExecuteId === policy.id ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePolicyAction('execute', policy.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700"
                    >
                      Auslagerung bestätigen
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmExecuteId(policy.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Jetzt auslagern
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePolicyAction('toggle', policy.id)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    title={policy.enabled ? 'Pausieren' : 'Aktivieren'}
                  >
                    {policy.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePolicyAction('delete', policy.id)}
                    className="p-1.5 rounded-lg border border-rose-500/25 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    title="Regel löschen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Clock className="w-3.5 h-3.5" /> &gt; {policy.inactiveDays} Tage inaktiv · ≥ {policy.minSizeMb} MB
                </span>
                {policy.verifySha256 && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" /> SHA-256 verifiziert
                  </span>
                )}
                {policy.createStubLink && (
                  <span className="inline-flex items-center gap-1 text-[#0067C0] dark:text-[#4CC2FF]">
                    <Link2 className="w-3.5 h-3.5" /> Stub-Symlinks aktiv
                  </span>
                )}
                <span className="ml-auto font-mono tabular-nums">
                  Kandidaten: {policy.lastCandidateFiles} ({formatMb(policy.lastCandidateMb)}) · Verschoben: {policy.lastMovedFiles}
                </span>
              </div>
              {policy.lastMessage && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#11141B] rounded-lg px-3 py-1.5">
                  {policy.lastMessage}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 4-Step DSM/QNAP Policy Wizard */}
      {wizardOpen && (
        <DsmQnapWizard
          title="Cold-Data-Lifecycle-Regel erstellen"
          subtitle="Automatisierte Auslagerung inaktiver Bestandsdaten (ILM)"
          icon={<Archive className="w-4 h-4" />}
          currentStep={wizardStep}
          onStepChange={setWizardStep}
          onClose={() => setWizardOpen(false)}
          busy={busy}
          submitLabel="ILM-Regel anlegen"
          onSubmit={() => void handleSavePolicy()}
          steps={[
            {
              id: 'paths',
              title: 'Quelle & Ziel',
              subtitle: 'Quellverzeichnis und Archiv-Ziel definieren',
              canProceed:
                name.trim().length >= 2 &&
                sourcePath.trim().startsWith('/') &&
                targetPath.trim().length > 1,
              content: (
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Regelname
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Quellverzeichnis (Hot-Speicher)
                    </label>
                    <input
                      type="text"
                      value={sourcePath}
                      onChange={(e) => setSourcePath(e.target.value)}
                      className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Archiv-Zieltyp
                      </label>
                      <select
                        value={targetType}
                        onChange={(e) =>
                          setTargetType(e.target.value as IlmPolicyRecord['targetType'])
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      >
                        <option value="cold-pool">Archiv-HDD-Pool (Lokal)</option>
                        <option value="s3-glacier">S3 Glacier / rclone Remote</option>
                        <option value="lto-ltfs">LTO-Band / LTFS-Mount</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Zielpfad / Bucket
                      </label>
                      <input
                        type="text"
                        value={targetPath}
                        onChange={(e) => setTargetPath(e.target.value)}
                        className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              ),
            },
            {
              id: 'criteria',
              title: 'Cold-Data-Kriterien',
              subtitle: 'Alter, Mindestgröße und Dateitypen',
              canProceed: inactiveDays >= 1 && minSizeMb >= 0,
              content: (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Inaktiv seit mindestens (Tage)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={inactiveDays}
                        onChange={(e) => setInactiveDays(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Mindestdateigröße (MB)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1048576}
                        value={minSizeMb}
                        onChange={(e) => setMinSizeMb(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Dateiendungen (optional, kommagetrennt – leer = alle)
                    </label>
                    <input
                      type="text"
                      value={extensionsInput}
                      onChange={(e) => setExtensionsInput(e.target.value)}
                      placeholder=".mkv, .mov, .iso"
                      className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Zeitplan
                    </label>
                    <input
                      type="text"
                      value={schedule}
                      onChange={(e) => setSchedule(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'safety',
              title: 'Integrität & Stub-Links',
              subtitle: 'Schutz vor Datenverlust und nahtloser Zugriff',
              content: (
                <div className="space-y-3 text-xs">
                  <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#11141B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={verifySha256}
                      onChange={(e) => setVerifySha256(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#0067C0]"
                    />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        SHA-256-Prüfsumme vor Quell-Entfernung verifizieren
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Die Originaldatei wird erst entfernt, wenn die Zielkopie bitgenau verifiziert wurde.
                      </div>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#11141B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createStubLink}
                      onChange={(e) => setCreateStubLink(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#0067C0]"
                    />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Transparenten Symlink (Stub-Datei) im Quellordner belassen
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Benutzer und Freigaben sehen die ausgelagerte Datei weiterhin am ursprünglichen Speicherort.
                      </div>
                    </div>
                  </label>
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Regel prüfen und speichern',
              content: (
                <WizardSummaryGrid
                  items={[
                    { label: 'Regelname', value: name.trim() },
                    { label: 'Quelle', value: sourcePath.trim(), mono: true },
                    { label: 'Ziel', value: `${TARGET_LABELS[targetType]} → ${targetPath.trim()}`, mono: true },
                    { label: 'Kriterien', value: `> ${inactiveDays} Tage inaktiv, ≥ ${minSizeMb} MB` },
                    { label: 'Integrität', value: verifySha256 ? 'SHA-256 vor Löschung' : 'Standard' },
                    { label: 'Stub-Link', value: createStubLink ? 'Aktiviert' : 'Deaktiviert' },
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
