import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Database,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Zap,
  Lock,
  Network,
} from 'lucide-react';
import { NasState, PeerReplicationStatus, PeerReplicationTask } from '../../types/nas';
import {
  deleteLivePeerReplicationTask,
  fetchLivePeerReplicationStatus,
  LiveConnectionMode,
  runLivePeerReplicationAction,
  saveLivePeerReplicationTask,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface PeerReplicationManagerPanelProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const PeerReplicationManagerPanel: React.FC<PeerReplicationManagerPanelProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<PeerReplicationStatus | null>(null);
  const [previewTasks, setPreviewTasks] = useState<PeerReplicationTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);

  // Wizard state
  const [name, setName] = useState('Offsite-DR-Replikation');
  const [engine, setEngine] = useState<'zfs' | 'btrfs'>(
    state.pools.some((p) => p.fsType === 'ZFS') ? 'zfs' : 'btrfs'
  );
  const [sourceDataset, setSourceDataset] = useState(
    state.pools.find((p) => p.mountpoint && p.mountpoint !== '/')?.mountpoint || '/mnt/tank/daten'
  );
  const [transport, setTransport] = useState<'ssh' | 'wireguard-ssh' | 'local'>('wireguard-ssh');
  const [targetHost, setTargetHost] = useState('10.88.0.2');
  const [targetPort, setTargetPort] = useState(22);
  const [targetUser, setTargetUser] = useState('root');
  const [targetDataset, setTargetDataset] = useState('/mnt/backup/dr-daten');
  const [rawEncrypted, setRawEncrypted] = useState(true);
  const [incremental, setIncremental] = useState(true);
  const [compression, setCompression] = useState<'zstd' | 'lz4' | 'none'>('zstd');
  const [bandwidthLimitMbps, setBandwidthLimitMbps] = useState(250);
  const [schedule, setSchedule] = useState('0 */2 * * *');
  const [retentionSnapshots, setRetentionSnapshots] = useState(14);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const data = await fetchLivePeerReplicationStatus(adminToken);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setLoading(false);
    }
  }, [adminToken, connectionMode, onRequireAuth]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const tasks = connectionMode === 'live-host' ? status?.tasks || [] : previewTasks;
  const datasets = status?.datasets || [];

  const openWizard = () => {
    setWizardStep(0);
    setShowWizard(true);
  };

  const handleSaveTask = async () => {
    const payload: Partial<PeerReplicationTask> = {
      name: name.trim(),
      engine,
      sourceDataset: sourceDataset.trim(),
      transport,
      targetHost: transport === 'local' ? 'localhost' : targetHost.trim(),
      targetPort,
      targetUser: targetUser.trim(),
      targetDataset: targetDataset.trim(),
      rawEncrypted,
      incremental,
      compression,
      bandwidthLimitMbps,
      schedule,
      retentionSnapshots,
      enabled: true,
    };

    if (connectionMode !== 'live-host') {
      const newTask: PeerReplicationTask = {
        id: `rep-${Date.now().toString(36)}`,
        name: payload.name || 'DR-Job',
        engine,
        sourceDataset: payload.sourceDataset || '/mnt/tank',
        targetHost: payload.targetHost || '10.88.0.2',
        targetPort,
        targetUser,
        targetDataset: payload.targetDataset || '/mnt/dr',
        transport,
        rawEncrypted,
        incremental,
        compression,
        bandwidthLimitMbps,
        schedule,
        retentionSnapshots,
        enabled: true,
        lastRunAt: null,
        lastStatus: 'idle',
        lastTransferredMb: 0,
        lastMessage: 'Auftrag im Vorschau-Modus erstellt.',
      };
      setPreviewTasks((prev) => [newTask, ...prev]);
      setShowWizard(false);
      onNotify(`Peer-to-Peer Replikationsauftrag "${newTask.name}" erstellt.`);
      return;
    }

    setBusyId('saving');
    try {
      const res = await saveLivePeerReplicationTask(adminToken, payload);
      onNotify(res.message);
      setShowWizard(false);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunAction = async (id: string, action: 'dry-run' | 'sync' | 'promote') => {
    if (connectionMode !== 'live-host') {
      setPreviewTasks((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                lastStatus: action === 'promote' ? 'promoted' : 'ok',
                lastRunAt: new Date().toISOString(),
                lastMessage:
                  action === 'promote'
                    ? 'DR-Ziel als schreibbares Primär-Dataset promoviert (Vorschau).'
                    : action === 'dry-run'
                    ? 'Dry-Run Snapshot-Stream validiert (Vorschau).'
                    : 'Inkrementelle Replikation abgeschlossen (Vorschau).',
              }
            : t
        )
      );
      onNotify(`Aktion "${action}" ausgeführt (Vorschau).`);
      return;
    }
    setBusyId(id);
    try {
      const res = await runLivePeerReplicationAction(adminToken, { id, action });
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (connectionMode !== 'live-host') {
      setPreviewTasks((prev) => prev.filter((t) => t.id !== id));
      onNotify('Replikationsauftrag entfernt.');
      return;
    }
    setBusyId(id);
    try {
      const res = await deleteLivePeerReplicationTask(adminToken, id);
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const wizardSteps = [
    {
      id: 'source',
      title: 'Engine & Quelle',
      description: 'ZFS oder Btrfs Dataset wählen',
      canProceed: Boolean(name.trim() && sourceDataset.trim()),
      content: (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Auftragsname
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              placeholder="z. B. Offsite-DR-Produktion"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(['zfs', 'btrfs'] as const).map((eng) => (
              <button
                key={eng}
                type="button"
                onClick={() => {
                  setEngine(eng);
                  if (eng === 'zfs' && sourceDataset.startsWith('/')) setSourceDataset('tank/daten');
                  if (eng === 'btrfs' && !sourceDataset.startsWith('/')) setSourceDataset('/mnt/tank/daten');
                }}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  engine === eng
                    ? 'border-[#0067C0] bg-[#0067C0]/10 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                    : 'border-slate-200 dark:border-white/10 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {eng === 'zfs' ? 'OpenZFS (zfs send / receive)' : 'Btrfs (btrfs send / receive)'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {eng === 'zfs'
                    ? 'Inkrementell, Raw-Encrypted (-w) & Bookmark-Support'
                    : 'Subvolume-Snapshots mit Parent-Delta-Übertragung'}
                </div>
              </button>
            ))}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {engine === 'zfs' ? 'Quell-Dataset (z. B. tank/daten)' : 'Quell-Subvolume-Pfad (z. B. /mnt/tank/daten)'}
            </label>
            <input
              type="text"
              value={sourceDataset}
              onChange={(e) => setSourceDataset(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
            {datasets.filter((d) => d.engine === engine).length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {datasets
                  .filter((d) => d.engine === engine)
                  .slice(0, 6)
                  .map((d) => (
                    <button
                      key={d.name}
                      type="button"
                      onClick={() => setSourceDataset(d.name)}
                      className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-[#0067C0]/15"
                    >
                      {d.name}
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'target',
      title: 'Ziel-Peer & Transport',
      description: 'Remote-NAS via WireGuard/SSH',
      canProceed: Boolean((transport === 'local' || targetHost.trim()) && targetDataset.trim()),
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['wireguard-ssh', 'WireGuard + SSH'],
                ['ssh', 'Direkt SSH'],
                ['local', 'Lokaler Pool'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTransport(val)}
                className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                  transport === val
                    ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:border-[#4CC2FF] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {transport !== 'local' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ziel-NAS Hostname / IP
                </label>
                <input
                  type="text"
                  value={targetHost}
                  onChange={(e) => setTargetHost(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  SSH-Port
                </label>
                <input
                  type="number"
                  value={targetPort}
                  onChange={(e) => setTargetPort(Number(e.target.value) || 22)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                SSH-Benutzer
              </label>
              <input
                type="text"
                value={targetUser}
                onChange={(e) => setTargetUser(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Ziel-Dataset / Ziel-Pfad
              </label>
              <input
                type="text"
                value={targetDataset}
                onChange={(e) => setTargetDataset(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'policy',
      title: 'Stream, Limit & Zeitplan',
      description: 'Verschlüsselung, Kompression, Takt',
      canProceed: true,
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={rawEncrypted}
                onChange={(e) => setRawEncrypted(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  Raw-Encrypted Stream (-w)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Zero-Knowledge: Schlüssel verlassen niemals das Quell-NAS.
                </div>
              </div>
            </label>
            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={incremental}
                onChange={(e) => setIncremental(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  Inkrementelle Delta-Snapshots
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Überträgt ausschließlich geänderte Blöcke seit letztem Sync.
                </div>
              </div>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Stream-Kompression
              </label>
              <select
                value={compression}
                onChange={(e) => setCompression(e.target.value as 'zstd' | 'lz4' | 'none')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              >
                <option value="zstd">Zstandard (zstd)</option>
                <option value="lz4">LZ4 (niedrige CPU)</option>
                <option value="none">Keine</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Limit (Mbit/s, 0=frei)
              </label>
              <input
                type="number"
                value={bandwidthLimitMbps}
                onChange={(e) => setBandwidthLimitMbps(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Snapshot-Aufbewahrung
              </label>
              <input
                type="number"
                value={retentionSnapshots}
                onChange={(e) => setRetentionSnapshots(Math.max(1, Number(e.target.value) || 14))}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Cron-Zeitplan
            </label>
            <input
              type="text"
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      ),
    },
    {
      id: 'summary',
      title: 'Zusammenfassung',
      description: 'DR-Auftrag prüfen & anlegen',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'Auftrag', value: name },
            { label: 'Engine', value: engine.toUpperCase() },
            { label: 'Quelle', value: sourceDataset, mono: true },
            { label: 'Ziel', value: `${transport === 'local' ? 'lokal' : `${targetUser}@${targetHost}:${targetPort}`} → ${targetDataset}`, mono: true },
            { label: 'Verschlüsselung', value: rawEncrypted ? 'Raw-Encrypted (-w)' : 'Transport-SSH' },
            { label: 'Limit & Takt', value: `${bandwidthLimitMbps ? `${bandwidthLimitMbps} Mbit/s` : 'Unbegrenzt'} · ${schedule}` },
          ]}
        />
      ),
    },
  ];

  const encryptedTaskCount = tasks.filter((t) => t.rawEncrypted).length;
  const okTaskCount = tasks.filter((t) => t.lastStatus === 'ok' || t.lastStatus === 'promoted').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Peer-to-Peer DR-Replikation (ZFS & Btrfs) Studio"
        subtitle="Zero-Knowledge Raw-Encrypted Snapshot-Streams über WireGuard/SSH mit Bandbreitenlimit & 1-Klick-DR-Promotion."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-peer-dr-replication.txt"
        buildReportText={() =>
          [
            `ArctisOS Peer-to-Peer DR-Replikationsbericht`,
            `Aufträge: ${tasks.length} · Raw-Encrypted: ${encryptedTaskCount} · Erfolgreich/Promoviert: ${okTaskCount}`,
            ...tasks.map(
              (t) =>
                `  ${t.name} [${t.engine.toUpperCase()} / ${t.transport}]: ${t.sourceDataset} -> ${t.targetHost}:${t.targetDataset} (${t.lastStatus})`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'DR-Aufträge', value: `${tasks.length}`, sublabel: `${okTaskCount} synchron`, tone: tasks.length > 0 ? 'ok' : 'default' },
          { label: 'Zero-Knowledge (-w)', value: `${encryptedTaskCount}`, sublabel: 'Raw-Encrypted', tone: encryptedTaskCount > 0 ? 'ok' : 'default' },
          { label: 'Standard-Engine', value: engine.toUpperCase(), sublabel: `${compression.toUpperCase()} · ${bandwidthLimitMbps || '∞'} Mbit/s` },
          { label: 'Transport', value: transport, sublabel: connectionMode === 'live-host' ? 'Live-Host' : 'Vorschau' },
        ]}
        templates={[
          {
            id: 'peer-zfs-wg',
            title: 'ZFS Raw-Encrypted über WireGuard',
            description: 'Konfiguriert inkrementellen Zero-Knowledge-Stream (zfs send -w) mit Zstd und 250 Mbit/s Limit.',
            actionLabel: 'ZFS-DR anlegen',
            onApply: () => {
              setName('Offsite-ZFS-DR-WireGuard');
              setEngine('zfs');
              setTransport('wireguard-ssh');
              setRawEncrypted(true);
              setIncremental(true);
              setCompression('zstd');
              setBandwidthLimitMbps(250);
              setSchedule('0 */2 * * *');
              openWizard();
              onNotify('ZFS Raw-Encrypted DR-Vorlage im Assistenten geladen.');
            },
          },
          {
            id: 'peer-btrfs-nightly',
            title: 'Btrfs Subvolume-DR (Nächtlich)',
            description: 'Erstellt einen Btrfs send/receive-Auftrag für nächtliche Standort-Sicherung um 02:30 Uhr.',
            actionLabel: 'Btrfs-DR anlegen',
            onApply: () => {
              setName('Offsite-Btrfs-Nacht-DR');
              setEngine('btrfs');
              setTransport('ssh');
              setRawEncrypted(false);
              setIncremental(true);
              setCompression('zstd');
              setSchedule('30 2 * * *');
              openWizard();
              onNotify('Btrfs Nächtliche DR-Vorlage im Assistenten geladen.');
            },
          },
          {
            id: 'peer-local-vault',
            title: 'Lokaler Backup-Pool (Max-Speed)',
            description: 'Repliziert ohne Bandbreitenlimit auf einen sekundären internen Backup-Pool.',
            actionLabel: 'Lokal-DR anlegen',
            onApply: () => {
              setName('Lokaler-Backup-Pool-Sync');
              setTransport('local');
              setBandwidthLimitMbps(0);
              setCompression('lz4');
              openWizard();
              onNotify('Lokale Hochgeschwindigkeits-Replikationsvorlage geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'repl-zfs',
            title: 'ZFS Raw-Encrypted Inkrementell-Stream',
            command: 'zfs send -w -i tank/daten@snap1 tank/daten@snap2 | ssh root@10.88.0.2 zfs recv -F backup/dr',
            description: 'Sendet verschlüsselte ZFS-Blöcke ohne Schlüssel-Offenlegung direkt an den Remote-Peer.',
          },
          {
            id: 'repl-btrfs',
            title: 'Btrfs Parent-Delta Replikation',
            command: 'btrfs send -p /mnt/snap1 /mnt/snap2 | ssh root@10.88.0.2 btrfs receive /mnt/dr',
            description: 'Überträgt nur geänderte Extents zwischen zwei Read-Only-Subvolume-Snapshots.',
          },
          {
            id: 'repl-list',
            title: 'Snapshot-Kette & Delta-Größen prüfen',
            command: 'zfs list -t snapshot -o name,creation,used',
            description: 'Prüft gemeinsame Basis-Snapshots auf Quelle und Ziel vor einem DR-Failover.',
          },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            ZFS- &amp; Btrfs-Replikations-Manager (Peer-to-Peer DR)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Zeitgesteuerte Block-Snapshot-Replikation zwischen zwei ArctisOS-Systemen inkl. Raw-Encryption, Bandbreitenlimit und 1-Klick-DR-Promotion.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={openWizard}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            DR-Auftrag-Assistent
          </button>
        </div>
      </div>

      {/* Tool readiness strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { label: 'OpenZFS Engine', ready: status ? status.tools.zfs : true },
          { label: 'Btrfs Send/Recv', ready: status ? status.tools.btrfs : true },
          { label: 'SSH / WireGuard', ready: status ? status.tools.ssh : true },
          { label: 'Syncoid (Optional)', ready: status ? status.tools.syncoid : false },
          { label: 'Aufträge aktiv', ready: tasks.length > 0, text: `${tasks.length} Job(s)` },
        ].map((item) => (
          <div
            key={item.label}
            className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</div>
            <div className="text-xs font-semibold mt-1 text-slate-900 dark:text-slate-100">
              {item.text || (item.ready ? 'Bereit' : 'Optional')}
            </div>
          </div>
        ))}
      </div>

      {/* Task list */}
      {tasks.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-white/50 dark:bg-[#0A0A0A] text-center">
          <Database className="w-7 h-7 mx-auto text-slate-400 mb-2" />
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Noch keine Peer-to-Peer Replikationsaufträge angelegt
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Starte den 4-Schritte-Assistenten, um ZFS-Datasets oder Btrfs-Subvolumes verschlüsselt auf ein zweites NAS zu replizieren.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {task.name}
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded bg-sky-500/15 text-sky-700 dark:text-sky-300">
                    {task.engine}
                  </span>
                  {task.rawEncrypted && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      <Lock className="w-3 h-3" /> Raw-Encrypted
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 text-[10px] font-medium rounded ${
                      task.lastStatus === 'promoted'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : task.lastStatus === 'ok'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {task.lastStatus === 'promoted' ? 'DR-Promoviert (RW)' : task.lastStatus.toUpperCase()}
                  </span>
                </div>
                <div className="text-xs font-mono text-slate-600 dark:text-slate-400 truncate">
                  {task.sourceDataset} → {task.targetUser}@{task.targetHost}:{task.targetPort} ({task.targetDataset})
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <Network className="w-3 h-3" /> {task.transport} · {task.bandwidthLimitMbps || '∞'} Mbit/s
                  </span>
                  <span>Takt: {task.schedule}</span>
                  {task.lastMessage && <span className="text-slate-700 dark:text-slate-300">· {task.lastMessage}</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyId === task.id}
                  onClick={() => handleRunAction(task.id, 'dry-run')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Dry-Run
                </button>
                <button
                  type="button"
                  disabled={busyId === task.id}
                  onClick={() => handleRunAction(task.id, 'sync')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
                >
                  <Play className="w-3.5 h-3.5" />
                  Jetzt replizieren
                </button>
                <button
                  type="button"
                  disabled={busyId === task.id}
                  onClick={() => handleRunAction(task.id, 'promote')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                >
                  <Zap className="w-3.5 h-3.5" />
                  DR-Failover
                </button>
                <button
                  type="button"
                  disabled={busyId === task.id}
                  onClick={() => handleDelete(task.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg"
                  title="Auftrag löschen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="Peer-to-Peer DR-Replikations-Assistent"
          subtitle="ZFS & Btrfs Snapshot-Replikation im DSM/QNAP-Stil"
          icon={<ShieldCheck className="w-4 h-4" />}
          steps={wizardSteps}
          currentStep={wizardStep}
          onStepChange={setWizardStep}
          onCancel={() => setShowWizard(false)}
          onFinish={handleSaveTask}
          finishLabel="DR-Auftrag anlegen"
          isSubmitting={busyId === 'saving'}
        />
      )}
    </div>
  );
};
