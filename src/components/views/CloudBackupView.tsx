import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Play,
  Pause,
  Plus,
  Lock,
  CheckCircle2,
  X,
  ArrowRightLeft,
  RefreshCw,
  FolderSync,
  ShieldCheck,
  Trash2,
  KeyRound,
  Sliders,
  Clock,
  HardDriveDownload,
  Mail,
} from 'lucide-react';
import {
  CloudBackupJob,
  CloudProviderType,
  NasState,
  RestoreDrillConfig,
  RsyncJob,
  SyncthingConfig,
  UsbCopyConfig,
  ZfsReplicationJob,
} from '../../types/nas';
import { executeHostAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { RestoreDrillsLivePanel } from './RestoreDrillsLivePanel';
import { LiveBackupVaultManagerPanel } from './LiveBackupVaultManagerPanel';
import { UsbCopyPanel } from './UsbCopyPanel';
import { OfflineBackupVaultPanel } from './OfflineBackupVaultPanel';
import { CloudTwoWaySyncPanel } from './CloudTwoWaySyncPanel';
import { MailVaultPanel } from './MailVaultPanel';
import { PeerReplicationManagerPanel } from './PeerReplicationManagerPanel';
import { EnterpriseBackupTargetsPanel } from './EnterpriseBackupTargetsPanel';
import { NasMigrationPanel } from './NasMigrationPanel';
import { BackupVerify321Panel } from './BackupVerify321Panel';
import { UsbColdVaultPanel } from './UsbColdVaultPanel';
import { ZfsOffsiteReplicationPanel } from './ZfsOffsiteReplicationPanel';
import { useExperienceMode } from '../../context/ExperienceModeContext';

interface CloudBackupViewProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onRunBackupJob: (jobId: string) => void;
  onToggleBackupJob: (jobId: string) => void;
  onAddBackupJob: (job: CloudBackupJob) => void;
  onUpdateCloudBackups?: (jobs: CloudBackupJob[]) => void;
  onDeleteBackupJob?: (jobId: string) => void;
  onUpdateRestoreDrills?: (cfg: RestoreDrillConfig) => void;
  onUpdateUsbCopy?: (cfg: UsbCopyConfig) => void;
  onUpdateZfsReplications: (jobs: ZfsReplicationJob[]) => void;
  onRunZfsReplication?: (job: ZfsReplicationJob) => void;
  onUpdateRsyncJobs: (jobs: RsyncJob[]) => void;
  onRunRsyncJob?: (job: RsyncJob) => void;
  onUpdateSyncthing: (cfg: SyncthingConfig) => void;
  onNotify: (msg: string) => void;
  initialSubTab?: string | null;
}

type BackupTabId = 'cloud' | 'cloud-sync' | 'mail-vault' | 'zfs-rep' | 'peer-dr' | 'enterprise-backup' | 'nas-migration' | 'rsync' | 'syncthing' | 'drills' | 'usb-copy' | 'offline-vault';
const VALID_BACKUP_TABS = new Set<string>(['cloud', 'cloud-sync', 'mail-vault', 'zfs-rep', 'peer-dr', 'enterprise-backup', 'nas-migration', 'rsync', 'syncthing', 'drills', 'usb-copy', 'offline-vault']);

export const CloudBackupView: React.FC<CloudBackupViewProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onRunBackupJob,
  onToggleBackupJob,
  onAddBackupJob,
  onUpdateCloudBackups,
  onDeleteBackupJob,
  onUpdateRestoreDrills,
  onUpdateUsbCopy,
  onUpdateZfsReplications,
  onRunZfsReplication,
  onUpdateRsyncJobs,
  onRunRsyncJob,
  onUpdateSyncthing,
  onNotify,
  initialSubTab = null,
}) => {
  const defaultMount = state.pools[0]?.mountpoint || '/srv/storage';
  const defaultPoolName = state.pools[0]?.name || 'tank';
  const isLive = connectionMode === 'live-host';
  const { isDailyMode, setExperienceMode } = useExperienceMode();

  const [tab, setTab] = useState<BackupTabId>(() =>
    initialSubTab && VALID_BACKUP_TABS.has(initialSubTab) ? (initialSubTab as BackupTabId) : 'cloud'
  );

  useEffect(() => {
    if (initialSubTab && VALID_BACKUP_TABS.has(initialSubTab)) {
      setTab(initialSubTab as BackupTabId);
    }
  }, [initialSubTab]);
  const [showModal, setShowModal] = useState(false);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [jobActionBusyId, setJobActionBusyId] = useState<string | null>(null);

  // Cloud Backup Modal
  const [name, setName] = useState('');
  const [sourceDataset, setSourceDataset] = useState(defaultMount);
  const [provider, setProvider] = useState<CloudProviderType>('Backblaze B2');
  const [bucket, setBucket] = useState('');
  const [engine, setEngine] = useState<CloudBackupJob['engine']>('restic');
  const [scheduleLabel, setScheduleLabel] = useState('Täglich um 03:00');
  const [retentionDays, setRetentionDays] = useState(90);
  const [bandwidthLimitMbps, setBandwidthLimitMbps] = useState(100);
  const [encrypted, setEncrypted] = useState(true);
  const [e2eCipher, setE2eCipher] = useState<'AES-256-GCM' | 'ChaCha20-Poly1305' | 'Rclone-Crypt-NaCl'>('AES-256-GCM');
  const [encryptFilenames, setEncryptFilenames] = useState(true);
  const [bwScheduleEnabled, setBwScheduleEnabled] = useState(true);
  const [dayStartHour, setDayStartHour] = useState(8);
  const [dayEndHour, setDayEndHour] = useState(22);
  const [dayLimitMbps, setDayLimitMbps] = useState(25);
  const [nightLimitMbps, setNightLimitMbps] = useState(150);

  // Quick ZFS Replication add
  const [repSrc, setRepSrc] = useState(defaultPoolName);
  const [repHost, setRepHost] = useState('');
  const [repDst, setRepDst] = useState('');

  // Quick Rsync add
  const [rsSrc, setRsSrc] = useState(`${defaultMount.replace(/\/+$/, '')}/`);
  const [rsDst, setRsDst] = useState('');

  // Quick Syncthing folder add
  const [stLabel, setStLabel] = useState('');
  const [stPath, setStPath] = useState(`${defaultMount.replace(/\/+$/, '')}/syncthing`);

  const handleGenerateE2eKey = async (job: CloudBackupJob) => {
    const cleanId = job.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'job';
    const defaultKeyPath = `/etc/arctisos/backup-keys/${cleanId}.key`;
    if (!isLive) {
      const updated = state.cloudBackups.map((j) =>
        j.id === job.id
          ? {
              ...j,
              encrypted: true,
              e2eEncryption: {
                enabled: true,
                cipher: j.e2eEncryption?.cipher || 'AES-256-GCM',
                keyfilePath: defaultKeyPath,
                encryptFilenames: j.e2eEncryption?.encryptFilenames !== false,
                keyPresent: true,
              },
            }
          : j
      );
      onUpdateCloudBackups?.(updated);
      onNotify(`Vorschau: E2E-Keyfile unter ${defaultKeyPath} (0600) erzeugt.`);
      return;
    }

    setJobActionBusyId(job.id);
    try {
      const res = await executeHostAction(adminToken, 'backup_job_action', {
        subAction: 'generate_e2e_key',
        id: job.id,
      });
      let keyfilePath = defaultKeyPath;
      if (res.output) {
        try {
          const parsed = JSON.parse(res.output) as { keyfilePath?: string };
          if (parsed.keyfilePath) keyfilePath = parsed.keyfilePath;
        } catch {
          // ignore
        }
      }
      const updated = state.cloudBackups.map((j) =>
        j.id === job.id
          ? {
              ...j,
              encrypted: true,
              e2eEncryption: {
                enabled: true,
                cipher: j.e2eEncryption?.cipher || 'AES-256-GCM',
                keyfilePath,
                encryptFilenames: j.e2eEncryption?.encryptFilenames !== false,
                keyPresent: true,
              },
            }
          : j
      );
      onUpdateCloudBackups?.(updated);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'E2E-Keyfile konnte nicht erzeugt werden.');
      }
    } finally {
      setJobActionBusyId(null);
    }
  };

  const handleSaveJobThrottleE2e = async (job: CloudBackupJob) => {
    const updatedList = state.cloudBackups.map((j) => (j.id === job.id ? job : j));
    onUpdateCloudBackups?.(updatedList);
    if (!isLive) {
      onNotify(`Vorschau: E2E & Zeitfenster-Drosselung für "${job.name}" gespeichert.`);
      return;
    }
    setJobActionBusyId(job.id);
    try {
      const res = await executeHostAction(adminToken, 'backup_job_action', {
        subAction: 'update_throttle_e2e',
        id: job.id,
        engine: job.engine,
        source: job.sourceDataset,
        destination: job.bucketOrTarget,
        schedule: job.scheduleLabel || job.scheduleCron,
        bandwidthLimitMbps: job.bandwidthLimitMbps,
        bandwidthSchedule: job.bandwidthSchedule,
        e2eEncryption: job.e2eEncryption,
      });
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speichern der E2E/Bandbreiten-Optionen fehlgeschlagen.');
      }
    } finally {
      setJobActionBusyId(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const jobId = `cb-${Date.now()}`;
    onAddBackupJob({
      id: jobId,
      name: name.trim(),
      sourceDataset,
      provider,
      bucketOrTarget: bucket.trim(),
      engine,
      scheduleCron: '0 3 * * *',
      scheduleLabel,
      enabled: true,
      encrypted,
      compression: 'zstd',
      bandwidthLimitMbps,
      retentionDays,
      lastRun: 'Ausstehend',
      lastDuration: '—',
      lastStatus: 'Erfolgreich',
      transferredGb: 0,
      verifyIntegrity: true,
      e2eEncryption: {
        enabled: encrypted,
        cipher: e2eCipher,
        keyfilePath: `/etc/arctisos/backup-keys/${jobId}.key`,
        encryptFilenames,
        keyPresent: false,
      },
      bandwidthSchedule: {
        enabled: bwScheduleEnabled,
        dayStartHour,
        dayEndHour,
        dayLimitMbps,
        nightLimitMbps,
      },
    });
    setName('');
    setShowModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Sub-Tabs (focused in Everyday Mode) */}
      {(() => {
        const dailyBackupTabs = new Set(['cloud', 'cloud-sync', 'zfs-rep', 'usb-copy']);
        const showBackupTab = (id: string) => !isDailyMode || id === tab || dailyBackupTabs.has(id);
        const allBackupTabs = [
          'cloud',
          'zfs-rep',
          'rsync',
          'syncthing',
          'drills',
          'usb-copy',
          'offline-vault',
          'cloud-sync',
          'mail-vault',
          'peer-dr',
          'enterprise-backup',
          'nas-migration',
        ];
        const hiddenBackupCount = isDailyMode
          ? allBackupTabs.filter((id) => !showBackupTab(id)).length
          : 0;
        return (
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
          {showBackupTab('cloud') && (
          <button
            type="button"
            onClick={() => setTab('cloud')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'cloud'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Cloud-Backups ({state.cloudBackups.length})
          </button>
          )}
          {showBackupTab('zfs-rep') && (
          <button
            type="button"
            onClick={() => setTab('zfs-rep')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'zfs-rep'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            ZFS Replikation ({state.zfsReplications.length})
          </button>
          )}
          {showBackupTab('rsync') && (
          <button
            type="button"
            onClick={() => setTab('rsync')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'rsync'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Rsync Tasks &amp; Daemon ({state.rsyncJobs.length})
          </button>
          )}
          {showBackupTab('syncthing') && (
          <button
            type="button"
            onClick={() => setTab('syncthing')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'syncthing'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Syncthing P2P ({state.syncthing.folders.length})
          </button>
          )}
          {showBackupTab('drills') && (
          <button
            type="button"
            onClick={() => setTab('drills')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'drills'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Restore-Tests (Drills) ({state.restoreDrills?.targets?.length || 0})
          </button>
          )}
          {showBackupTab('usb-copy') && (
          <button
            type="button"
            onClick={() => setTab('usb-copy')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'usb-copy'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            USB &amp; SD-Kopie ({state.usbCopy?.rules?.length || 0})
          </button>
          )}
          {showBackupTab('offline-vault') && (
          <button
            type="button"
            onClick={() => setTab('offline-vault')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'offline-vault'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <HardDriveDownload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Offline-USB-Tresor
          </button>
          )}
          {showBackupTab('cloud-sync') && (
          <button
            type="button"
            onClick={() => setTab('cloud-sync')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'cloud-sync'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Zwei-Wege-Cloud-Sync
          </button>
          )}
          {showBackupTab('mail-vault') && (
          <button
            type="button"
            onClick={() => setTab('mail-vault')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'mail-vault'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Mail className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            E-Mail-Tresor
          </button>
          )}
          {showBackupTab('peer-dr') && (
          <button
            type="button"
            onClick={() => setTab('peer-dr')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'peer-dr'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ZFS/Btrfs Peer-DR
          </button>
          )}
          {showBackupTab('enterprise-backup') && (
          <button
            type="button"
            onClick={() => setTab('enterprise-backup')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'enterprise-backup'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Veeam &amp; PBS
          </button>
          )}
          {showBackupTab('nas-migration') && (
          <button
            type="button"
            onClick={() => setTab('nas-migration')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'nas-migration'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            NAS-Umzug &amp; Migration
          </button>
          )}
          {hiddenBackupCount > 0 && (
            <button
              type="button"
              onClick={() => setExperienceMode('expert')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-dashed border-slate-300 dark:border-white/[0.16] text-slate-600 dark:text-slate-300 hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors whitespace-nowrap shrink-0"
            >
              + {hiddenBackupCount} Experten-Tabs
            </button>
          )}
        </div>

        {tab === 'cloud' && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Cloud-Backup anlegen
          </button>
        )}
      </div>
        );
      })()}

      {/* TAB 1: CLOUD BACKUPS & LIVE RESTIC/BORG TRESOR (v2.88.0) */}
      {tab === 'cloud' && (
        <div className="space-y-6">
          <LiveBackupVaultManagerPanel
            isLiveMode={connectionMode === 'live-host'}
            liveAuthToken={adminToken ?? null}
            onLog={onNotify}
          />
          {state.cloudBackups.length === 0 ? (
            <section className="bg-white dark:bg-[#0A0A0A] border border-dashed border-slate-300 dark:border-white/[0.14] rounded-xl p-10 text-center space-y-2">
              <Cloud className="w-7 h-7 mx-auto text-slate-400" />
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Keine Cloud-Backup-Aufträge konfiguriert
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Erstellen Sie einen verschlüsselten <span className="font-mono">restic</span>-,{' '}
                <span className="font-mono">rclone</span>- oder <span className="font-mono">borg</span>-Job.
                {connectionMode === 'live-host' && ' Auf dem Arch-Host wird automatisch ein Systemd-Timer angelegt.'}
              </p>
            </section>
          ) : (
            state.cloudBackups.map((job) => (
              <section
                key={job.id}
                className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <Cloud className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        {job.name}
                      </h3>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {job.provider} · {job.engine}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
                      {job.sourceDataset} → {job.bucketOrTarget}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedJobId(expandedJobId === job.id ? null : job.id)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                    >
                      <Sliders className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      E2E &amp; Limit
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleBackupJob(job.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
                    >
                      {job.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {job.enabled ? 'Pausieren' : 'Aktivieren'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRunBackupJob(job.id)}
                      disabled={job.lastStatus === 'Läuft'}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] disabled:opacity-60 rounded-lg"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {job.lastStatus === 'Läuft' ? 'Sicherung läuft...' : 'Jetzt sichern'}
                    </button>
                    {onDeleteBackupJob && (
                      <button
                        type="button"
                        onClick={() => onDeleteBackupJob(job.id)}
                        title="Backup-Auftrag und Systemd-Timer löschen"
                        className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/60"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-white/[0.09] grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500">Zeitplan</div>
                    <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{job.scheduleLabel}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">E2E-Verschlüsselung</div>
                    <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-slate-800 dark:text-slate-200">
                      {(job.e2eEncryption?.enabled ?? job.encrypted) && (
                        <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      )}
                      {(job.e2eEncryption?.enabled ?? job.encrypted)
                        ? job.e2eEncryption?.cipher || 'AES-256-GCM'
                        : 'Klartext'}{' '}
                      · {job.compression.toUpperCase()}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Aufbewahrung &amp; Bandbreite</div>
                    <div className="mt-0.5 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {job.retentionDays} Tage ·{' '}
                      {job.bandwidthSchedule?.enabled
                        ? `Tag ${job.bandwidthSchedule.dayLimitMbps} / Nacht ${job.bandwidthSchedule.nightLimitMbps} Mbit/s`
                        : `${job.bandwidthLimitMbps} Mbit/s`}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Letzter Lauf</div>
                    <div className="mt-0.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {job.lastRun} ({job.transferredGb.toFixed(1)} GB)
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-slate-500">Status</div>
                    <div
                      className={`mt-0.5 inline-flex items-center gap-1 font-semibold ${
                        job.lastStatus === 'Erfolgreich'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : job.lastStatus === 'Läuft'
                          ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                          : 'text-amber-600'
                      }`}
                    >
                      {job.lastStatus === 'Erfolgreich' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {job.lastStatus}
                    </div>
                  </div>
                </div>

                {/* Inline E2E & Time-Window Bandwidth Throttle Editor */}
                {expandedJobId === job.id && (
                  <div className="mt-4 pt-4 border-t border-slate-200 dark:border-white/[0.08] grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                    {/* E2E Encryption Block */}
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                          Ende-zu-Ende-Verschlüsselung (Host-Keyfile 0600)
                        </span>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={job.e2eEncryption?.enabled ?? job.encrypted}
                            onChange={(e) => {
                              const nextJob: CloudBackupJob = {
                                ...job,
                                encrypted: e.target.checked,
                                e2eEncryption: {
                                  enabled: e.target.checked,
                                  cipher: job.e2eEncryption?.cipher || 'AES-256-GCM',
                                  keyfilePath:
                                    job.e2eEncryption?.keyfilePath ||
                                    `/etc/arctisos/backup-keys/${job.id}.key`,
                                  encryptFilenames:
                                    job.e2eEncryption?.encryptFilenames !== false,
                                  keyPresent: job.e2eEncryption?.keyPresent,
                                },
                              };
                              onUpdateCloudBackups?.(
                                state.cloudBackups.map((j) => (j.id === job.id ? nextJob : j))
                              );
                            }}
                            className="accent-[#0067C0]"
                          />
                          Aktiv
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={job.e2eEncryption?.cipher || 'AES-256-GCM'}
                          onChange={(e) => {
                            const nextJob: CloudBackupJob = {
                              ...job,
                              e2eEncryption: {
                                enabled: job.e2eEncryption?.enabled ?? job.encrypted,
                                cipher: e.target.value as 'AES-256-GCM' | 'ChaCha20-Poly1305' | 'Rclone-Crypt-NaCl',
                                keyfilePath:
                                  job.e2eEncryption?.keyfilePath ||
                                  `/etc/arctisos/backup-keys/${job.id}.key`,
                                encryptFilenames: job.e2eEncryption?.encryptFilenames !== false,
                                keyPresent: job.e2eEncryption?.keyPresent,
                              },
                            };
                            onUpdateCloudBackups?.(
                              state.cloudBackups.map((j) => (j.id === job.id ? nextJob : j))
                            );
                          }}
                          className="px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                        >
                          <option value="AES-256-GCM">AES-256-GCM</option>
                          <option value="ChaCha20-Poly1305">ChaCha20-Poly1305</option>
                          <option value="Rclone-Crypt-NaCl">Rclone-Crypt (NaCl)</option>
                        </select>
                        <button
                          type="button"
                          disabled={jobActionBusyId === job.id}
                          onClick={() => void handleGenerateE2eKey(job)}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 font-medium border border-[#0067C0]/40 text-[#0067C0] dark:text-[#4CC2FF] rounded-md hover:bg-[#0067C0]/10 disabled:opacity-50"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Keyfile auf Host erzeugen
                        </button>
                      </div>

                      <div className="font-mono text-[11px] text-slate-500">
                        Keyfile: {job.e2eEncryption?.keyfilePath || `/etc/arctisos/backup-keys/${job.id}.key`}{' '}
                        {job.e2eEncryption?.keyPresent ? '· Vorhanden (0600)' : ''}
                      </div>
                    </div>

                    {/* Time-Window Bandwidth Throttling Block */}
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                          Zeitfenster-Bandbreitenlimit (Tag / Nacht)
                        </span>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(job.bandwidthSchedule?.enabled)}
                            onChange={(e) => {
                              const nextJob: CloudBackupJob = {
                                ...job,
                                bandwidthSchedule: {
                                  enabled: e.target.checked,
                                  dayStartHour: job.bandwidthSchedule?.dayStartHour ?? 8,
                                  dayEndHour: job.bandwidthSchedule?.dayEndHour ?? 22,
                                  dayLimitMbps: job.bandwidthSchedule?.dayLimitMbps ?? 25,
                                  nightLimitMbps: job.bandwidthSchedule?.nightLimitMbps ?? 150,
                                },
                              };
                              onUpdateCloudBackups?.(
                                state.cloudBackups.map((j) => (j.id === job.id ? nextJob : j))
                              );
                            }}
                            className="accent-[#0067C0]"
                          />
                          Zeitfenster aktiv
                        </label>
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Tag ab (Std.)</label>
                          <input
                            type="number"
                            min={0}
                            max={23}
                            value={job.bandwidthSchedule?.dayStartHour ?? 8}
                            onChange={(e) => {
                              const nextJob: CloudBackupJob = {
                                ...job,
                                bandwidthSchedule: {
                                  enabled: job.bandwidthSchedule?.enabled ?? true,
                                  dayStartHour: Number(e.target.value),
                                  dayEndHour: job.bandwidthSchedule?.dayEndHour ?? 22,
                                  dayLimitMbps: job.bandwidthSchedule?.dayLimitMbps ?? 25,
                                  nightLimitMbps: job.bandwidthSchedule?.nightLimitMbps ?? 150,
                                },
                              };
                              onUpdateCloudBackups?.(
                                state.cloudBackups.map((j) => (j.id === job.id ? nextJob : j))
                              );
                            }}
                            className="w-full px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Tag bis (Std.)</label>
                          <input
                            type="number"
                            min={0}
                            max={23}
                            value={job.bandwidthSchedule?.dayEndHour ?? 22}
                            onChange={(e) => {
                              const nextJob: CloudBackupJob = {
                                ...job,
                                bandwidthSchedule: {
                                  enabled: job.bandwidthSchedule?.enabled ?? true,
                                  dayStartHour: job.bandwidthSchedule?.dayStartHour ?? 8,
                                  dayEndHour: Number(e.target.value),
                                  dayLimitMbps: job.bandwidthSchedule?.dayLimitMbps ?? 25,
                                  nightLimitMbps: job.bandwidthSchedule?.nightLimitMbps ?? 150,
                                },
                              };
                              onUpdateCloudBackups?.(
                                state.cloudBackups.map((j) => (j.id === job.id ? nextJob : j))
                              );
                            }}
                            className="w-full px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Tag (Mbit/s)</label>
                          <input
                            type="number"
                            min={1}
                            value={job.bandwidthSchedule?.dayLimitMbps ?? 25}
                            onChange={(e) => {
                              const nextJob: CloudBackupJob = {
                                ...job,
                                bandwidthSchedule: {
                                  enabled: job.bandwidthSchedule?.enabled ?? true,
                                  dayStartHour: job.bandwidthSchedule?.dayStartHour ?? 8,
                                  dayEndHour: job.bandwidthSchedule?.dayEndHour ?? 22,
                                  dayLimitMbps: Number(e.target.value),
                                  nightLimitMbps: job.bandwidthSchedule?.nightLimitMbps ?? 150,
                                },
                              };
                              onUpdateCloudBackups?.(
                                state.cloudBackups.map((j) => (j.id === job.id ? nextJob : j))
                              );
                            }}
                            className="w-full px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Nacht (Mbit/s)</label>
                          <input
                            type="number"
                            min={1}
                            value={job.bandwidthSchedule?.nightLimitMbps ?? 150}
                            onChange={(e) => {
                              const nextJob: CloudBackupJob = {
                                ...job,
                                bandwidthSchedule: {
                                  enabled: job.bandwidthSchedule?.enabled ?? true,
                                  dayStartHour: job.bandwidthSchedule?.dayStartHour ?? 8,
                                  dayEndHour: job.bandwidthSchedule?.dayEndHour ?? 22,
                                  dayLimitMbps: job.bandwidthSchedule?.dayLimitMbps ?? 25,
                                  nightLimitMbps: Number(e.target.value),
                                },
                              };
                              onUpdateCloudBackups?.(
                                state.cloudBackups.map((j) => (j.id === job.id ? nextJob : j))
                              );
                            }}
                            className="w-full px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={jobActionBusyId === job.id}
                          onClick={() => void handleSaveJobThrottleE2e(job)}
                          className="px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-md disabled:opacity-50"
                        >
                          Systemd-Timer &amp; Limit anwenden
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            ))
          )}
        </div>
      )}

      {/* TAB 2: ZFS REPLICATION */}
      {tab === 'zfs-rep' && (
        <div className="space-y-4">
          <ZfsOffsiteReplicationPanel
            connectionMode={connectionMode || 'preview'}
            adminToken={adminToken ?? null}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <ArrowRightLeft className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  ZFS Block-Replikation (syncoid / zfs send | receive über PQC-SSH)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Inkrementelle Snapshot-Streams mit Post-Quantum-SSH-Schlüsselaustausch (<span className="font-mono">mlkem768x25519-sha256</span>).
                </p>
              </div>
            </div>

            {state.zfsReplications.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Keine ZFS-Replikations-Tasks konfiguriert. Unten neuen <span className="font-mono">syncoid / zfs send</span> Task anlegen.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {state.zfsReplications.map((job) => (
                  <div key={job.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{job.name}</span>
                        <span className="font-mono text-[#0067C0] dark:text-[#4CC2FF]">{job.direction}</span>
                        <span className="inline-flex items-center gap-1 font-mono text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck className="w-3 h-3" />
                          {job.transport}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-slate-600 dark:text-slate-300">
                        {job.sourceDataset} → {job.targetHost ? `${job.targetHost}:` : ''}{job.targetDataset} ({job.compression.toUpperCase()} · {job.schedule})
                      </div>
                      <div className="mt-0.5 text-slate-500 font-mono">
                        Letzter Stream: {job.lastRun} · {job.transferredGb} GB · Status: {job.lastStatus}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (onRunZfsReplication) {
                            onRunZfsReplication(job);
                          } else {
                            onUpdateZfsReplications(
                              state.zfsReplications.map((j) =>
                                j.id === job.id ? { ...j, lastStatus: 'Synchron', lastRun: new Date().toLocaleString('de-DE') } : j
                              )
                            );
                            onNotify(`ZFS Replikation "${job.name}" ausgeführt.`);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Stream starten
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateZfsReplications(state.zfsReplications.filter((j) => j.id !== job.id));
                          onNotify(`ZFS Replikations-Task "${job.name}" entfernt.`);
                        }}
                        title="Replikations-Task löschen"
                        className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!repSrc.trim() || !repDst.trim()) return;
                onUpdateZfsReplications([
                  ...state.zfsReplications,
                  {
                    id: `zrep-${Date.now()}`,
                    name: `Replikation ${repSrc}`,
                    sourceDataset: repSrc.trim(),
                    targetHost: repHost.trim(),
                    targetDataset: repDst.trim(),
                    direction: 'Push',
                    transport: 'SSH (PQC ML-KEM-768)',
                    compression: 'zstd',
                    schedule: 'Stündlich',
                    recursive: true,
                    enabled: true,
                    lastRun: 'Neu angelegt',
                    lastStatus: 'Synchron',
                    transferredGb: 0,
                  },
                ]);
                onNotify(`ZFS Replikations-Task ${repSrc} → ${repHost} gespeichert.`);
              }}
              className="pt-3 border-t border-slate-100 dark:border-white/[0.09] grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
            >
              <input
                type="text"
                value={repSrc}
                onChange={(e) => setRepSrc(e.target.value)}
                placeholder="Quell-Dataset"
                className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <input
                type="text"
                value={repHost}
                onChange={(e) => setRepHost(e.target.value)}
                placeholder="Ziel-Host"
                className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <input
                type="text"
                value={repDst}
                onChange={(e) => setRepDst(e.target.value)}
                placeholder="Ziel-Dataset"
                className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <button type="submit" className="px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg">
                + ZFS Replikation
              </button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 3: RSYNC */}
      {tab === 'rsync' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Rsync Synchronisation (SSH Push/Pull &amp; rsyncd.service Port 873)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Delta-Übertragung mit ACL/Xattr-Erhalt (<span className="font-mono">-aHAX</span>) und Bandbreitenbegrenzung.
              </p>
            </div>
          </div>

          {state.rsyncJobs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Keine Rsync-Tasks angelegt. Unten neuen Rsync-Auftrag erstellen.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {state.rsyncJobs.map((job) => (
                <div key={job.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {job.name}{' '}
                      <span className="font-mono font-normal text-[#0067C0] dark:text-[#4CC2FF]">({job.mode})</span>
                    </div>
                    <div className="font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                      {job.source} → {job.destination}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      Flags: {job.archiveFlags}{job.deleteExtra ? ' --delete' : ''} · {job.schedule} · {job.lastRun}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (onRunRsyncJob) {
                          onRunRsyncJob(job);
                        } else {
                          onUpdateRsyncJobs(
                            state.rsyncJobs.map((j) =>
                              j.id === job.id ? { ...j, lastRun: new Date().toLocaleString('de-DE'), status: 'OK' } : j
                            )
                          );
                          onNotify(`Rsync Task "${job.name}" ausgeführt.`);
                        }
                      }}
                      className="px-3 py-1.5 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
                    >
                      Jetzt synchronisieren
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateRsyncJobs(state.rsyncJobs.filter((j) => j.id !== job.id));
                        onNotify(`Rsync Task "${job.name}" gelöscht.`);
                      }}
                      title="Rsync Task löschen"
                      className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!rsSrc.trim() || !rsDst.trim()) return;
              onUpdateRsyncJobs([
                ...state.rsyncJobs,
                {
                  id: `rs-${Date.now()}`,
                  name: `Rsync ${rsSrc.split('/').filter(Boolean).pop() || 'Task'}`,
                  mode: 'SSH Push',
                  source: rsSrc.trim(),
                  destination: rsDst.trim(),
                  archiveFlags: '-aHAX --numeric-ids',
                  deleteExtra: false,
                  bandwidthKbps: 50000,
                  schedule: 'Täglich 03:00',
                  enabled: true,
                  lastRun: 'Neu angelegt',
                  status: 'OK',
                },
              ]);
              onNotify('Neuer Rsync-Auftrag gespeichert.');
            }}
            className="pt-3 border-t border-slate-100 dark:border-white/[0.09] grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs"
          >
            <input
              type="text"
              value={rsSrc}
              onChange={(e) => setRsSrc(e.target.value)}
              className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <input
              type="text"
              value={rsDst}
              onChange={(e) => setRsDst(e.target.value)}
              className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <button type="submit" className="px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg">
              + Rsync Task
            </button>
          </form>
        </section>
      )}

      {/* TAB 4: SYNCTHING */}
      {tab === 'syncthing' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
            <div className="flex items-center gap-2">
              <FolderSync className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Syncthing Peer-to-Peer Synchronisation (Port {state.syncthing.guiPort})
                </h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  Device-ID: {state.syncthing.deviceId}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSyncthing({ ...state.syncthing, enabled: !state.syncthing.enabled })
              }
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                state.syncthing.enabled
                  ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
              }`}
            >
              {state.syncthing.enabled ? 'syncthing.service: Aktiv' : 'Gestoppt'}
            </button>
          </div>

          {state.syncthing.folders.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Keine Syncthing-Ordner konfiguriert. Unten neuen Synchronisationsordner hinzufügen.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {state.syncthing.folders.map((f) => (
                <div key={f.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {f.label}{' '}
                      <span className="font-mono font-normal text-slate-500">({f.folderId})</span>
                    </div>
                    <div className="font-mono text-slate-500 mt-0.5">
                      {f.path} · {f.type} · Versionierung: {f.versioning}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="font-mono text-emerald-700 dark:text-emerald-400">
                      {f.peersCount} Peers · {f.state}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateSyncthing({
                          ...state.syncthing,
                          folders: state.syncthing.folders.filter((item) => item.id !== f.id),
                        });
                        onNotify(`Syncthing Ordner "${f.label}" entfernt.`);
                      }}
                      title="Syncthing-Ordner entfernen"
                      className="p-1.5 border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!stLabel.trim()) return;
              onUpdateSyncthing({
                ...state.syncthing,
                folders: [
                  ...state.syncthing.folders,
                  {
                    id: `st-${Date.now()}`,
                    label: stLabel.trim(),
                    folderId: stLabel.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                    path: stPath.trim(),
                    type: 'Send & Receive',
                    versioning: 'Staggered',
                    peersCount: 1,
                    state: 'Aktuell',
                    enabled: true,
                  },
                ],
              });
              setStLabel('');
              onNotify(`Syncthing Ordner "${stLabel.trim()}" hinzugefügt.`);
            }}
            className="pt-3 border-t border-slate-100 dark:border-white/[0.09] grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs"
          >
            <input
              type="text"
              value={stLabel}
              onChange={(e) => setStLabel(e.target.value)}
              placeholder="Ordner-Label"
              className="px-3 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <input
              type="text"
              value={stPath}
              onChange={(e) => setStPath(e.target.value)}
              className="px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <button type="submit" className="px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg">
              + Syncthing Ordner
            </button>
          </form>
        </section>
      )}

      {/* TAB 5: RESTORE VERIFICATION DRILLS (3-2-1 MATRIX + LIVE SHA-256 DRILL) */}
      {tab === 'drills' && (
        <div className="space-y-6">
          <BackupVerify321Panel
            liveConnected={connectionMode === 'live-host'}
            liveAuthToken={adminToken}
            onAddLog={(_t, _s, msg) => onNotify(msg)}
          />
          <RestoreDrillsLivePanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 6: USB- & SD-KARTEN-SOFORTKOPIE + AIR-GAP USB-BACKUP-TRESOR */}
      {tab === 'usb-copy' && (
        <div className="space-y-6">
          <UsbColdVaultPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <UsbCopyPanel
            state={state}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onUpdateUsbCopy={(cfg) => onUpdateUsbCopy?.(cfg)}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 7: AUTOMATISCHER OFFLINE-USB-FESTPLATTEN-TRESOR */}
      {tab === 'offline-vault' && (
        <OfflineBackupVaultPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {/* TAB 8: ZWEI-WEGE-CLOUD-SYNC (NEXTCLOUD, ONEDRIVE, GOOGLE DRIVE, DROPBOX) */}
      {tab === 'cloud-sync' && (
        <CloudTwoWaySyncPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {/* TAB 9: E-MAIL-TRESOR (IMAP-POSTFACH-ARCHIV) */}
      {tab === 'mail-vault' && (
        <MailVaultPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {/* TAB 10: PEER-TO-PEER DR-REPLIKATION (ZFS & BTRFS) */}
      {tab === 'peer-dr' && (
        <PeerReplicationManagerPanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {/* TAB 11: VEEAM HARDENED REPOSITORY & PROXMOX BACKUP SERVER (PBS) */}
      {tab === 'enterprise-backup' && (
        <EnterpriseBackupTargetsPanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {/* TAB 12: NAS-UMZUGS- & MIGRATIONS-ASSISTENT */}
      {tab === 'nas-migration' && (
        <NasMigrationPanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={() => onRequireAuth?.()}
        />
      )}

      {/* Modal: New Cloud Backup */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Neuen Cloud-Backup-Job erstellen
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Auftragsname</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="z. B. Offsite Medien-Archiv"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Cloud-Anbieter</label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as CloudProviderType)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="Backblaze B2">Backblaze B2</option>
                    <option value="Hetzner Storage Box">Hetzner Storage Box</option>
                    <option value="AWS S3">AWS S3</option>
                    <option value="Wasabi S3">Wasabi S3</option>
                    <option value="Google Cloud Storage">Google Cloud Storage</option>
                    <option value="Nextcloud WebDAV">Nextcloud WebDAV</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Engine</label>
                  <select
                    value={engine}
                    onChange={(e) => setEngine(e.target.value as CloudBackupJob['engine'])}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="restic">restic (Dedup + E2EE)</option>
                    <option value="rclone">rclone (Sync / Crypt)</option>
                    <option value="borg">borgbackup (SSH)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={sourceDataset}
                  onChange={(e) => setSourceDataset(e.target.value)}
                  placeholder="/srv/storage/projekte"
                  className="px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={bucket}
                  onChange={(e) => setBucket(e.target.value)}
                  placeholder="b2:bucket/pfad oder user@host:/backup"
                  className="px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <select
                  value={scheduleLabel}
                  onChange={(e) => setScheduleLabel(e.target.value)}
                  className="px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="Alle 6 Stunden">Alle 6 Stunden</option>
                  <option value="Täglich um 03:00">Täglich um 03:00</option>
                  <option value="Sonntags um 04:00">Sonntags um 04:00</option>
                </select>
                <input
                  type="number"
                  min={7}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
                <input
                  type="number"
                  min={5}
                  value={bandwidthLimitMbps}
                  onChange={(e) => setBandwidthLimitMbps(Number(e.target.value))}
                  className="px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.1] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={encrypted}
                      onChange={(e) => setEncrypted(e.target.checked)}
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>Ende-zu-Ende-Verschlüsselung (E2EE)</span>
                  </label>
                  {encrypted && (
                    <select
                      value={e2eCipher}
                      onChange={(e) =>
                        setE2eCipher(
                          e.target.value as 'AES-256-GCM' | 'ChaCha20-Poly1305' | 'Rclone-Crypt-NaCl'
                        )
                      }
                      className="px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                    >
                      <option value="AES-256-GCM">AES-256-GCM</option>
                      <option value="ChaCha20-Poly1305">ChaCha20-Poly1305</option>
                      <option value="Rclone-Crypt-NaCl">Rclone-Crypt (NaCl)</option>
                    </select>
                  )}
                </div>
                {encrypted && (
                  <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-slate-600 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={encryptFilenames}
                      onChange={(e) => setEncryptFilenames(e.target.checked)}
                      className="accent-[#0067C0]"
                    />
                    <span>Dateinamen &amp; Verzeichnisstruktur ebenfalls verschlüsseln</span>
                  </label>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.1] space-y-2.5">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={bwScheduleEnabled}
                    onChange={(e) => setBwScheduleEnabled(e.target.checked)}
                    className="accent-[#0067C0]"
                  />
                  <span>Zeitfenster-Bandbreitenlimit (Tag / Nacht)</span>
                </label>
                {bwScheduleEnabled && (
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500">Tag ab (Std.)</label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={dayStartHour}
                        onChange={(e) => setDayStartHour(Number(e.target.value))}
                        className="w-full px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500">Tag bis (Std.)</label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={dayEndHour}
                        onChange={(e) => setDayEndHour(Number(e.target.value))}
                        className="w-full px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500">Tag (Mbit/s)</label>
                      <input
                        type="number"
                        min={1}
                        value={dayLimitMbps}
                        onChange={(e) => setDayLimitMbps(Number(e.target.value))}
                        className="w-full px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500">Nacht (Mbit/s)</label>
                      <input
                        type="number"
                        min={1}
                        value={nightLimitMbps}
                        onChange={(e) => setNightLimitMbps(Number(e.target.value))}
                        className="w-full px-2 py-1 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-slate-500">Abbrechen</button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg">
                  Backup-Job speichern
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
