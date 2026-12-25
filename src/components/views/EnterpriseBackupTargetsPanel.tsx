import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Lock,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  EnterpriseBackupTargetsStatus,
  NasState,
  PbsDatastoreRecord,
  VeeamHardenedRepo,
} from '../../types/nas';
import {
  fetchLiveEnterpriseBackupStatus,
  LiveConnectionMode,
  runLiveEnterpriseBackupAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface EnterpriseBackupTargetsPanelProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const EnterpriseBackupTargetsPanel: React.FC<EnterpriseBackupTargetsPanelProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<EnterpriseBackupTargetsStatus | null>(null);
  const [previewVeeam, setPreviewVeeam] = useState<VeeamHardenedRepo[]>([]);
  const [previewPbs, setPreviewPbs] = useState<PbsDatastoreRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wizardType, setWizardType] = useState<'veeam' | 'pbs' | null>(null);
  const [step, setStep] = useState(0);

  // Veeam fields
  const defaultBase = state.pools.find((p) => p.mountpoint && p.mountpoint !== '/')?.mountpoint || '/mnt/tank';
  const [vName, setVName] = useState('Veeam-Immutable-01');
  const [vPath, setVPath] = useState(`${defaultBase}/veeam-hardened`);
  const [vUser, setVUser] = useState('veeamrepo');
  const [vRetention, setVRetention] = useState(30);
  const [vAllowedIps, setVAllowedIps] = useState('10.11.0.50');
  const [vLockSsh, setVLockSsh] = useState(true);

  // PBS fields
  const [pName, setPName] = useState('pbs-datastore-01');
  const [pPath, setPPath] = useState(`${defaultBase}/pbs-store`);
  const [pPort, setPPort] = useState(8007);
  const [pGcSchedule, setPGcSchedule] = useState('Sonntag 03:00');
  const [pVerifySchedule, setPVerifySchedule] = useState('Täglich 04:30');
  const [pKeepDaily, setPKeepDaily] = useState(7);
  const [pKeepWeekly, setPKeepWeekly] = useState(4);
  const [pKeepMonthly, setPKeepMonthly] = useState(6);
  const [pEncrypt, setPEncrypt] = useState(true);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const res = await fetchLiveEnterpriseBackupStatus(adminToken);
      setStatus(res);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setLoading(false);
    }
  }, [adminToken, connectionMode, onRequireAuth]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const veeamRepos = connectionMode === 'live-host' ? status?.veeamRepos || [] : previewVeeam;
  const pbsDatastores = connectionMode === 'live-host' ? status?.pbsDatastores || [] : previewPbs;

  const execAction = async (payload: Record<string, unknown>) => {
    if (connectionMode !== 'live-host') {
      const act = String(payload.action);
      if (act === 'create-veeam') {
        setPreviewVeeam((prev) => [
          {
            id: `veeam-${Date.now().toString(36)}`,
            name: String(payload.name),
            mountPath: String(payload.mountPath),
            repoUser: String(payload.repoUser),
            retentionDays: Number(payload.retentionDays) || 30,
            xfsReflinkVerified: true,
            sshSingleUseLocked: Boolean(payload.lockSshAfterSetup),
            allowedVeeamIps: String(payload.allowedVeeamIps || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            immutableFilesCount: 0,
            usedGb: 0,
            status: payload.lockSshAfterSetup ? 'hardened' : 'setup-open',
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      } else if (act === 'toggle-veeam-ssh-lock') {
        setPreviewVeeam((prev) =>
          prev.map((r) =>
            r.id === payload.id
              ? { ...r, sshSingleUseLocked: !r.sshSingleUseLocked, status: !r.sshSingleUseLocked ? 'hardened' : 'setup-open' }
              : r
          )
        );
      } else if (act === 'delete-veeam') {
        setPreviewVeeam((prev) => prev.filter((r) => r.id !== payload.id));
      } else if (act === 'create-pbs') {
        setPreviewPbs((prev) => [
          {
            id: `pbs-${Date.now().toString(36)}`,
            name: String(payload.name),
            path: String(payload.path),
            pbsPort: Number(payload.pbsPort) || 8007,
            fingerprint: 'A4:1E:9C:02:7F:44:8B:11:C3:9D:5E:20:6A:B7:0F:E2',
            gcSchedule: String(payload.gcSchedule),
            verifySchedule: String(payload.verifySchedule),
            keepDaily: Number(payload.keepDaily) || 7,
            keepWeekly: Number(payload.keepWeekly) || 4,
            keepMonthly: Number(payload.keepMonthly) || 6,
            encryptionEnabled: Boolean(payload.encryptionEnabled),
            lastGcAt: null,
            lastVerifyAt: null,
            status: 'online',
          },
          ...prev,
        ]);
      } else if (act === 'pbs-gc' || act === 'pbs-verify') {
        const now = new Date().toISOString();
        setPreviewPbs((prev) =>
          prev.map((d) =>
            d.id === payload.id ? { ...d, [act === 'pbs-gc' ? 'lastGcAt' : 'lastVerifyAt']: now } : d
          )
        );
      } else if (act === 'delete-pbs') {
        setPreviewPbs((prev) => prev.filter((d) => d.id !== payload.id));
      }
      setWizardType(null);
      onNotify(`Enterprise-Backup-Aktion "${act}" ausgeführt.`);
      return;
    }

    setBusy(true);
    try {
      const res = await runLiveEnterpriseBackupAction(adminToken, payload);
      onNotify(res.message);
      setWizardType(null);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const veeamSteps = [
    {
      id: 'path',
      title: 'XFS-Reflink Zielpfad',
      description: 'Fast-Clone & Immutability',
      canProceed: Boolean(vName.trim() && vPath.trim().startsWith('/')),
      content: (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Repository-Name</label>
            <input
              type="text"
              value={vName}
              onChange={(e) => setVName(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Mount-Verzeichnis (XFS mit reflink=1 empfohlen)
            </label>
            <input
              type="text"
              value={vPath}
              onChange={(e) => setVPath(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      ),
    },
    {
      id: 'user',
      title: 'Non-Root Konto & SSH',
      description: 'Single-Use Credentials Härtung',
      canProceed: Boolean(vUser.trim() && vUser.trim() !== 'root'),
      content: (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Dedizierter Non-Root Benutzer (niemals root)
            </label>
            <input
              type="text"
              value={vUser}
              onChange={(e) => setVUser(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Erlaubte Veeam Backup-Server IPs (kommagetrennt)
            </label>
            <input
              type="text"
              value={vAllowedIps}
              onChange={(e) => setVAllowedIps(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      ),
    },
    {
      id: 'immutability',
      title: 'Immutability-Richtlinie',
      description: 'chattr +i & Ransomware-Schutz',
      canProceed: vRetention >= 7,
      content: (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Unveränderlichkeits-Frist (Tage, min. 7)
            </label>
            <input
              type="number"
              min={7}
              max={3650}
              value={vRetention}
              onChange={(e) => setVRetention(Math.max(7, Number(e.target.value) || 30))}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer">
            <input type="checkbox" checked={vLockSsh} onChange={(e) => setVLockSsh(e.target.checked)} className="mt-0.5" />
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                SSH nach Veeam-Registrierung automatisch sperren
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Erfüllt Veeam Hardened Linux Repository Best Practice (Single-Use Credentials + chattr +i).
              </div>
            </div>
          </label>
        </div>
      ),
    },
    {
      id: 'summary',
      title: 'Zusammenfassung',
      description: 'Repository härten',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'Repository', value: vName },
            { label: 'Zielpfad', value: vPath, mono: true },
            { label: 'Non-Root Benutzer', value: vUser, mono: true },
            { label: 'Immutability', value: `${vRetention} Tage (chattr +i)` },
            { label: 'SSH-Status', value: vLockSsh ? 'Gesperrt (Gehärtet)' : 'Offen für Erst-Registrierung' },
            { label: 'IP-Whitelist', value: vAllowedIps || 'LAN-Standard', mono: true },
          ]}
        />
      ),
    },
  ];

  const pbsSteps = [
    {
      id: 'ds',
      title: 'PBS-Datastore & Pfad',
      description: 'Proxmox Backup Zielspeicher',
      canProceed: Boolean(/^[A-Za-z0-9_-]{2,64}$/.test(pName.trim()) && pPath.trim().startsWith('/')),
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Datastore-Name</label>
              <input
                type="text"
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">API-Port</label>
              <input
                type="number"
                value={pPort}
                onChange={(e) => setPPort(Number(e.target.value) || 8007)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Datastore-Verzeichnis</label>
            <input
              type="text"
              value={pPath}
              onChange={(e) => setPPath(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      ),
    },
    {
      id: 'prune',
      title: 'Prune, GC & Verifikation',
      description: 'Chunk-Deduplizierung & Zeitpläne',
      canProceed: true,
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">keep-daily</label>
              <input type="number" value={pKeepDaily} onChange={(e) => setPKeepDaily(Number(e.target.value) || 7)} className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">keep-weekly</label>
              <input type="number" value={pKeepWeekly} onChange={(e) => setPKeepWeekly(Number(e.target.value) || 4)} className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">keep-monthly</label>
              <input type="number" value={pKeepMonthly} onChange={(e) => setPKeepMonthly(Number(e.target.value) || 6)} className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Garbage Collection</label>
              <input type="text" value={pGcSchedule} onChange={(e) => setPGcSchedule(e.target.value)} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Verify-Zeitplan</label>
              <input type="text" value={pVerifySchedule} onChange={(e) => setPVerifySchedule(e.target.value)} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={pEncrypt} onChange={(e) => setPEncrypt(e.target.checked)} />
            Client-seitige AES-256-GCM Chunk-Verschlüsselung erzwingen
          </label>
        </div>
      ),
    },
    {
      id: 'summary',
      title: 'Zusammenfassung',
      description: 'PBS-Datastore bereitstellen',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'Datastore', value: pName, mono: true },
            { label: 'Pfad', value: pPath, mono: true },
            { label: 'PBS-Port', value: String(pPort) },
            { label: 'Prune-Richtlinie', value: `${pKeepDaily}T / ${pKeepWeekly}W / ${pKeepMonthly}M` },
            { label: 'GC / Verify', value: `${pGcSchedule} · ${pVerifySchedule}` },
            { label: 'Verschlüsselung', value: pEncrypt ? 'AES-256-GCM Pflicht' : 'Optional' },
          ]}
        />
      ),
    },
  ];

  const hardenedVeeamCount = veeamRepos.filter((r) => r.sshSingleUseLocked).length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Enterprise-Backups: Veeam Hardened & Proxmox PBS"
        subtitle="Ransomware-sichere XFS-Reflink Immutability-Repositories (chattr +i) und deduplizierte Proxmox-Backup-Datastores."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-enterprise-backup-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Enterprise Backup Targets Prüfbericht',
            `Veeam Hardened Repos: ${veeamRepos.length} (${hardenedVeeamCount} SSH-gesperrt)`,
            `Proxmox PBS Datastores: ${pbsDatastores.length}`,
            `Standard-Zielbasis: ${defaultBase}`,
            ...veeamRepos.map(
              (r) => `- Veeam ${r.name}: ${r.mountPath} · Immutability ${r.retentionDays}d · SSH ${r.sshSingleUseLocked ? 'gesperrt' : 'offen'}`
            ),
            ...pbsDatastores.map(
              (d) => `- PBS ${d.name}: ${d.path} (Port ${d.pbsPort}) · Prune ${d.keepDaily}T/${d.keepWeekly}W/${d.keepMonthly}M`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Veeam Hardened',
            value: String(veeamRepos.length),
            sublabel: `${hardenedVeeamCount} SSH-gehärtet`,
            tone: hardenedVeeamCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'PBS-Datastores',
            value: String(pbsDatastores.length),
            sublabel: `Port :${pPort}`,
          },
          {
            label: 'Immutability-Frist',
            value: `${vRetention} Tage`,
            sublabel: 'XFS-Reflink + chattr +i',
            tone: 'ok',
          },
          {
            label: 'Verschlüsselung',
            value: pEncrypt ? 'AES-256-GCM' : 'Optional',
            sublabel: 'Client-Chunk-Schutz',
          },
        ]}
        templates={[
          {
            id: 'tpl-ent-veeam-30',
            title: 'Veeam Hardened (30 Tage Immutability)',
            description: 'Öffnet den Assistenten mit 30-Tage-WORM-Sperre und automatischer SSH-Härtung nach Registrierung.',
            actionLabel: 'Veeam-Assistent starten',
            onApply: () => {
              setVName('Veeam-Immutable-30d');
              setVRetention(30);
              setVLockSsh(true);
              setStep(0);
              setWizardType('veeam');
            },
          },
          {
            id: 'tpl-ent-pbs-pve',
            title: 'Proxmox PBS Datastore (7T/4W/6M)',
            description: 'Konfiguriert einen deduplizierten PBS-Chunk-Speicher mit AES-256-GCM und wöchentlicher GC.',
            actionLabel: 'PBS-Assistent starten',
            onApply: () => {
              setPName('pbs-pve-prod');
              setPKeepDaily(7);
              setPKeepWeekly(4);
              setPKeepMonthly(6);
              setPEncrypt(true);
              setStep(0);
              setWizardType('pbs');
            },
          },
          {
            id: 'tpl-ent-veeam-compliance',
            title: 'Compliance-Tresor (90 Tage WORM)',
            description: 'Erweiterte 90-Tage-Unveränderlichkeit für revisionssichere Enterprise-Sicherungen.',
            actionLabel: '90-Tage-Profil öffnen',
            onApply: () => {
              setVName('Veeam-Compliance-90d');
              setVRetention(90);
              setVLockSsh(true);
              setStep(0);
              setWizardType('veeam');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-ent-xfs',
            title: 'XFS-Reflink & Fast-Clone prüfen',
            description: 'Verifiziert reflink=1 und crc=1 auf dem Veeam-Repository-Dateisystem.',
            command: 'xfs_info /mnt/tank/veeam-hardened',
          },
          {
            id: 'chk-ent-lsattr',
            title: 'Immutable-Attribut (+i) kontrollieren',
            description: 'Prüft gesetzte chattr-+i-Flags gegen Ransomware-Löschversuche.',
            command: 'lsattr -d /mnt/tank/veeam-hardened',
          },
          {
            id: 'chk-ent-pbs',
            title: 'Proxmox PBS Datastores auflisten',
            description: 'Zeigt alle registrierten PBS-Datastores, GC-Status und Fingerprints.',
            command: 'proxmox-backup-manager datastore list',
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Veeam Hardened Repository &amp; Proxmox Backup Server (PBS)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Unveränderliche Enterprise-Backup-Ziele mit XFS-Reflink Immutability (`chattr +i`) für Veeam sowie deduplizierte Proxmox-Backup-Datastores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => {
              setStep(0);
              setWizardType('veeam');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Plus className="w-3.5 h-3.5" /> Veeam Hardened Repo
          </button>
          <button
            type="button"
            onClick={() => {
              setStep(0);
              setWizardType('pbs');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
          >
            <Plus className="w-3.5 h-3.5" /> PBS-Datastore
          </button>
        </div>
      </div>

      {/* Veeam Section */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Lock className="w-4 h-4 text-emerald-500" />
          Veeam Hardened Linux Repositories ({veeamRepos.length})
        </div>
        {veeamRepos.length === 0 ? (
          <div className="text-xs text-slate-500 py-3">
            Noch kein Veeam Hardened Repository eingerichtet. Starte den Assistenten oben.
          </div>
        ) : (
          <div className="space-y-2.5">
            {veeamRepos.map((r) => (
              <div
                key={r.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{r.name}</span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                        r.sshSingleUseLocked
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {r.sshSingleUseLocked ? 'Gehärtet (SSH gesperrt)' : 'Setup-Fenster offen'}
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-medium rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      Immutability {r.retentionDays} Tage
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Pfad: {r.mountPath} · User: {r.repoUser} · XFS-Reflink: {r.xfsReflinkVerified ? 'verifiziert' : 'prüfen'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => execAction({ action: 'toggle-veeam-ssh-lock', id: r.id })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
                  >
                    {r.sshSingleUseLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    {r.sshSingleUseLocked ? 'SSH kurz öffnen' : 'SSH sperren'}
                  </button>
                  <button
                    type="button"
                    onClick={() => execAction({ action: 'delete-veeam', id: r.id })}
                    className="p-1.5 text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* PBS Section */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          Proxmox Backup Server (PBS) Datastores ({pbsDatastores.length})
        </div>
        {pbsDatastores.length === 0 ? (
          <div className="text-xs text-slate-500 py-3">
            Noch kein PBS-Datastore angelegt. Starte den PBS-Assistenten für Proxmox VE VM/CT-Backups.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pbsDatastores.map((d) => (
              <div
                key={d.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">{d.name}</span>
                    <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Port :{d.pbsPort}
                    </span>
                    <span className="px-2 py-0.5 text-[10px] rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                      Prune {d.keepDaily}T/{d.keepWeekly}W/{d.keepMonthly}M
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Pfad: {d.path} · Fingerprint: {d.fingerprint}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    GC: {d.gcSchedule} ({d.lastGcAt ? 'zuletzt OK' : 'ausstehend'}) · Verify: {d.verifySchedule} ({d.lastVerifyAt ? 'zuletzt OK' : 'ausstehend'})
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => execAction({ action: 'pbs-verify', id: d.id })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => execAction({ action: 'pbs-gc', id: d.id })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] text-white"
                  >
                    <Database className="w-3.5 h-3.5" /> GC starten
                  </button>
                  <button
                    type="button"
                    onClick={() => execAction({ action: 'delete-pbs', id: d.id })}
                    className="p-1.5 text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {wizardType === 'veeam' && (
        <DsmQnapWizard
          variant="modal"
          title="Veeam Hardened Repository Assistent"
          subtitle="Immutable XFS-Reflink & Single-Use SSH Härtung"
          icon={<Lock className="w-4 h-4" />}
          steps={veeamSteps}
          currentStep={step}
          onStepChange={setStep}
          onCancel={() => setWizardType(null)}
          onFinish={() =>
            execAction({
              action: 'create-veeam',
              name: vName,
              mountPath: vPath,
              repoUser: vUser,
              retentionDays: vRetention,
              allowedVeeamIps: vAllowedIps,
              lockSshAfterSetup: vLockSsh,
            })
          }
          finishLabel="Hardened Repo anlegen"
          isSubmitting={busy}
        />
      )}

      {wizardType === 'pbs' && (
        <DsmQnapWizard
          variant="modal"
          title="Proxmox Backup Server (PBS) Assistent"
          subtitle="Deduplizierter Chunk-Datastore für Proxmox VE"
          icon={<Server className="w-4 h-4" />}
          steps={pbsSteps}
          currentStep={step}
          onStepChange={setStep}
          onCancel={() => setWizardType(null)}
          onFinish={() =>
            execAction({
              action: 'create-pbs',
              name: pName,
              path: pPath,
              pbsPort: pPort,
              gcSchedule: pGcSchedule,
              verifySchedule: pVerifySchedule,
              keepDaily: pKeepDaily,
              keepWeekly: pKeepWeekly,
              keepMonthly: pKeepMonthly,
              encryptionEnabled: pEncrypt,
            })
          }
          finishLabel="PBS-Datastore anlegen"
          isSubmitting={busy}
        />
      )}
    </div>
  );
};
