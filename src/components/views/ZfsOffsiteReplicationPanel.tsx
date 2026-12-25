import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Copy,
  Gauge,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  Wand2,
  Wifi,
} from 'lucide-react';
import {
  fetchLiveZfsOffsiteStatus,
  runLiveZfsOffsiteAction,
  type ZfsOffsiteStatusResponse,
} from '../../utils/liveHostClient';

interface ZfsOffsiteReplicationPanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const SCHEDULE_LABELS: Record<string, string> = {
  nightly: 'Nachtfenster (täglich Off-Peak)',
  hourly: 'Stündlich (RPO 60 Min.)',
  daily_offpeak: 'Täglich um 02:30 Uhr',
  weekly: 'Wöchentlich (Sonntag 03:00)',
  manual: 'Nur manuell auf Abruf',
};

const PREVIEW_ZFS_OFFSITE: ZfsOffsiteStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  zfsAvailable: true,
  datasets: [
    { name: 'tank/fotos', used: '1.82T', avail: '9.40T' },
    { name: 'tank/dokumente', used: '148G', avail: '9.40T' },
    { name: 'tank/projekte', used: '612G', avail: '9.40T' },
  ],
  jobs: [
    {
      id: 'zfsoff-1',
      label: 'Offsite-NAS Elternhaus (Fotos & Dokumente)',
      sourceDataset: 'tank/fotos',
      remoteUser: 'zfsrepl',
      remoteHost: '10.66.66.20',
      remotePort: 22,
      remoteDataset: 'backup/arctis-fotos',
      sshKeyPath: '/root/.ssh/id_ed25519',
      bandwidthLimitMbps: 80,
      schedulePreset: 'nightly',
      quietWindow: '22:00-06:00',
      compressionMode: 'zstd',
      lastSnapshot: 'tank/fotos@arctis-offsite-2026-12-21',
      resumeTokenPresent: false,
      lastRunAt: new Date(Date.now() - 3600000 * 6).toISOString(),
      lastStatus: 'Synchron',
      createdAt: new Date(Date.now() - 86400000 * 12).toISOString(),
    },
  ],
  history: [
    {
      id: 'zfsrun-1',
      jobLabel: 'Offsite-NAS Elternhaus (Fotos & Dokumente)',
      snapshot: 'tank/fotos@arctis-offsite-2026-12-21',
      mode: 'Inkrementell',
      durationSec: 42,
      completedAt: new Date(Date.now() - 3600000 * 6).toISOString(),
    },
  ],
};

export const ZfsOffsiteReplicationPanel: React.FC<ZfsOffsiteReplicationPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<ZfsOffsiteStatusResponse>(isLive, PREVIEW_ZFS_OFFSITE);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [label, setLabel] = useState('');
  const [sourceDataset, setSourceDataset] = useState('tank/fotos');
  const [remoteUser, setRemoteUser] = useState('zfsrepl');
  const [remoteHost, setRemoteHost] = useState('');
  const [remotePort, setRemotePort] = useState('22');
  const [remoteDataset, setRemoteDataset] = useState('backup/nas-mirror');
  const [sshKeyPath, setSshKeyPath] = useState('/root/.ssh/id_ed25519');
  const [bandwidthLimitMbps, setBandwidthLimitMbps] = useState<number>(80);
  const [schedulePreset, setSchedulePreset] = useState<string>('nightly');
  const [quietWindow, setQuietWindow] = useState<string>('22:00-06:00');
  const [compressionMode, setCompressionMode] = useState<'zstd' | 'lz4' | 'raw'>('zstd');

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setData(PREVIEW_ZFS_OFFSITE);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveZfsOffsiteStatus(adminToken);
      setData(res);
      if (res.datasets[0]) {
        setSourceDataset((prev) => prev || res.datasets[0].name);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZFS-Offsite-Replikation konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const copyCommand = (cmd: string, title: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(cmd);
    }
    onNotify(`Befehl „${title}“ in die Zwischenablage kopiert.`);
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !sourceDataset.trim() || !remoteHost.trim() || !remoteDataset.trim()) {
      onNotify('Bitte Name, Quell-Dataset, Remote-Host und Ziel-Dataset angeben.');
      return;
    }
    if (!isLive) {
      const job = {
        id: `zfsoff-${Date.now()}`,
        label: label.trim(),
        sourceDataset: sourceDataset.trim(),
        remoteUser: remoteUser.trim() || 'root',
        remoteHost: remoteHost.trim(),
        remotePort: Number(remotePort) || 22,
        remoteDataset: remoteDataset.trim(),
        sshKeyPath: sshKeyPath.trim() || '/root/.ssh/id_ed25519',
        bandwidthLimitMbps,
        schedulePreset,
        quietWindow,
        compressionMode,
        lastSnapshot: null,
        resumeTokenPresent: false,
        lastRunAt: null,
        lastStatus: 'Bereit',
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({ ...prev, jobs: [job, ...prev.jobs] }));
      setLabel('');
      setRemoteHost('');
      onNotify(
        `Vorschau: 3-2-1 Offsite-Job „${job.label}“ angelegt (${bandwidthLimitMbps > 0 ? `${bandwidthLimitMbps} MBit/s` : 'Unbegrenzt'}).`
      );
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId('save');
    try {
      const res = await runLiveZfsOffsiteAction(adminToken, {
        action: 'save_job',
        label: label.trim(),
        sourceDataset: sourceDataset.trim(),
        remoteUser: remoteUser.trim() || 'root',
        remoteHost: remoteHost.trim(),
        remotePort: Number(remotePort) || 22,
        remoteDataset: remoteDataset.trim(),
        sshKeyPath: sshKeyPath.trim(),
        bandwidthLimitMbps,
        schedulePreset,
        quietWindow,
        compressionMode,
      });
      setData(res.status);
      setLabel('');
      setRemoteHost('');
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Job konnte nicht gespeichert werden.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTestSsh = async (jobId: string, host: string) => {
    if (!isLive) {
      onNotify(`Vorschau: SSH-Test zu ${host} erfolgreich (Remote-ZFS erreichbar).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId(`test-${jobId}`);
    try {
      const res = await runLiveZfsOffsiteAction(adminToken, { action: 'test_ssh', jobId });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SSH-Verbindungstest fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunJob = async (jobId: string) => {
    if (!isLive) {
      const now = new Date().toISOString();
      setData((prev) => {
        const job = prev.jobs.find((j) => j.id === jobId);
        if (!job) return prev;
        const snap = `${job.sourceDataset}@arctis-offsite-${Date.now()}`;
        return {
          ...prev,
          jobs: prev.jobs.map((j) =>
            j.id === jobId ? { ...j, lastSnapshot: snap, lastRunAt: now, lastStatus: 'Synchron' } : j
          ),
          history: [
            {
              id: `zfsrun-${Date.now()}`,
              jobLabel: job.label,
              snapshot: snap,
              mode: job.lastSnapshot ? 'Inkrementell' : 'Vollständig',
              durationSec: 18,
              completedAt: now,
            },
            ...prev.history,
          ],
        };
      });
      onNotify('Vorschau: Inkrementelles zfs send | ssh zfs recv -s abgeschlossen.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId(`run-${jobId}`);
    try {
      const res = await runLiveZfsOffsiteAction(adminToken, { action: 'run_job', jobId });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZFS-Replikation fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteJob = async (id: string) => {
    if (!isLive) {
      setData((prev) => ({ ...prev, jobs: prev.jobs.filter((j) => j.id !== id) }));
      onNotify('Vorschau: ZFS-Offsite-Job entfernt.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId(`del-${id}`);
    try {
      const res = await runLiveZfsOffsiteAction(adminToken, { action: 'delete_job', id });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const expertCommands = useMemo(() => {
    const activeJob = data?.jobs?.[0];
    const src = activeJob?.sourceDataset || sourceDataset || 'tank/fotos';
    const user = activeJob?.remoteUser || remoteUser || 'zfsrepl';
    const host = activeJob?.remoteHost || remoteHost || '10.66.66.20';
    const port = activeJob?.remotePort || Number(remotePort) || 22;
    const dst = activeJob?.remoteDataset || remoteDataset || 'backup/arctis-fotos';
    const key = activeJob?.sshKeyPath || sshKeyPath || '/root/.ssh/id_ed25519';
    const limitMbps = activeJob?.bandwidthLimitMbps ?? bandwidthLimitMbps;
    const mbufLimit = limitMbps > 0 ? ` | mbuffer -q -s 128k -m 512M -R ${Math.max(1, Math.round(limitMbps / 8))}M` : '';
    const sendFlag = compressionMode === 'raw' ? '-w -c' : '-c';

    return [
      {
        title: '1. SSH-Schlüssel (Ed25519) & Ziel-Zugang testen',
        cmd: `ssh -i ${key} -p ${port} -o BatchMode=yes ${user}@${host} "zfs list -H -o name"`,
      },
      {
        title: '2. ZFS-Delegation auf Ziel-NAS (ohne Root-Login)',
        cmd: `zfs allow -u ${user} create,mount,receive,rollback ${dst.split('/')[0] || 'backup'}`,
      },
      {
        title: '3. Inkrementeller 3-2-1 Sync mit Bandbreiten-Limit & Resume-Token',
        cmd: `zfs send ${sendFlag} -i ${src}@prev ${src}@now${mbufLimit} | ssh -i ${key} -p ${port} ${user}@${host} "zfs recv -s -F ${dst}"`,
      },
      {
        title: '4. Unterbrochenes Resume-Token prüfen & fortsetzen',
        cmd: `TOKEN=$(ssh -i ${key} -p ${port} ${user}@${host} "zfs get -H -o value receive_resume_token ${dst}") && zfs send -t "$TOKEN" | ssh -i ${key} -p ${port} ${user}@${host} "zfs recv -s ${dst}"`,
      },
    ];
  }, [data?.jobs, sourceDataset, remoteUser, remoteHost, remotePort, remoteDataset, sshKeyPath, bandwidthLimitMbps, compressionMode]);

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const syncedJobsCount = data.jobs.filter((j) => j.lastStatus === 'Synchron' || Boolean(j.lastRunAt)).length;
  const readiness321Ok = data.jobs.length > 0 && syncedJobsCount > 0;

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      {/* Header + Dual-View Switch */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Offsite-Replikations-Assistent (3-2-1 SSH-Sync &amp; Bandbreiten-Zeitplan)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Repliziert ZFS-Snapshots inkrementell auf ein externes NAS per SSH (<span className="font-mono">zfs send -i</span> / <span className="font-mono">zfs recv -s</span>) mit Bandbreiten-Drosselung, Nachtfenster &amp; Resume-Token.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-[#0067C0] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Ansicht 1: Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-[#0067C0] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Ansicht 2: Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {/* 3-2-1 Readiness Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
          <div className="text-[11px] text-slate-500">3-2-1 Backup-Status</div>
          <div
            className={`mt-1 font-semibold inline-flex items-center gap-1.5 ${
              readiness321Ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {readiness321Ok ? 'Offsite-Kopie aktiv' : 'Offsite-Ziel ausstehend'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
            {data.datasets.length} Datasets · {data.jobs.length} Ziele · {syncedJobsCount} synchron
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
          <div className="text-[11px] text-slate-500">Bandbreiten-Schutz</div>
          <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            {bandwidthLimitMbps > 0 ? `${bandwidthLimitMbps} MBit/s (~${Math.round(bandwidthLimitMbps / 8)} MB/s)` : 'Unbegrenzt (Volle Leitung)'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500">
            Schützt Upload/VoIP im Heimnetz
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
          <div className="text-[11px] text-slate-500">Zeitplan &amp; Kompression</div>
          <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            {quietWindow} · {compressionMode.toUpperCase()}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 truncate">
            {SCHEDULE_LABELS[schedulePreset] || schedulePreset}
          </div>
        </div>
      </div>

      {viewMode === 'expert' ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] space-y-2 text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Experten-Checkliste für ausfallsichere 3-2-1 ZFS-Offsite-Replikation
            </div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
              <li>Auf dem Ziel-NAS immer <span className="font-mono">zfs recv -s</span> aktivieren, damit abgebrochene WAN-Transfers per Resume-Token nahtlos weiterlaufen.</li>
              <li>Bei nativ verschlüsselten Datasets <span className="font-mono">zfs send -w</span> (Raw-Send) nutzen — das Ziel-NAS benötigt keinen Entschlüsselungsschlüssel.</li>
              <li>Bandbreiten-Drosselung per <span className="font-mono">mbuffer -R</span> oder WireGuard-QoS verhindert Bufferbloat auf DSL-/Kabel-Uploadleitungen.</li>
            </ul>
          </div>

          <div className="space-y-2.5">
            {expertCommands.map((item) => (
              <div
                key={item.title}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{item.title}</span>
                  <button
                    type="button"
                    onClick={() => copyCommand(item.cmd, item.title)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A1A1A]"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="p-2.5 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Geführter Assistent: Neues 3-2-1 Replikationsziel mit Bandbreiten-Zeitplan */}
          <form onSubmit={(e) => void handleSaveJob(e)} className="space-y-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Schritt 1–3: Dataset, Ziel-NAS &amp; Bandbreiten-Zeitplan festlegen
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Job-Name (z. B. Offsite-NAS Büro)"
                className="md:col-span-4 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <select
                value={sourceDataset}
                onChange={(e) => setSourceDataset(e.target.value)}
                className="md:col-span-4 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              >
                {(data.datasets.length > 0 ? data.datasets : [{ name: 'tank/fotos', used: '-', avail: '-' }]).map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name} ({d.used})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={remoteDataset}
                onChange={(e) => setRemoteDataset(e.target.value)}
                placeholder="Ziel-Dataset (z. B. backup/fotos)"
                className="md:col-span-4 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
              <input
                type="text"
                value={remoteUser}
                onChange={(e) => setRemoteUser(e.target.value)}
                placeholder="SSH-User"
                className="md:col-span-2 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={remoteHost}
                onChange={(e) => setRemoteHost(e.target.value)}
                placeholder="Remote-NAS IP/Host (z. B. 10.66.66.20)"
                className="md:col-span-4 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <input
                type="number"
                value={remotePort}
                onChange={(e) => setRemotePort(e.target.value)}
                placeholder="Port"
                className="md:col-span-2 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={sshKeyPath}
                onChange={(e) => setSshKeyPath(e.target.value)}
                placeholder="/root/.ssh/id_ed25519"
                className="md:col-span-4 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* Bandbreiten-Zeitplan & Kompression */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end pt-1">
              <div className="md:col-span-4 space-y-1">
                <label className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Upload-Limit (MBit/s)</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {bandwidthLimitMbps === 0 ? 'Unbegrenzt' : `${bandwidthLimitMbps} MBit/s`}
                  </span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={500}
                  step={10}
                  value={bandwidthLimitMbps}
                  onChange={(e) => setBandwidthLimitMbps(Number(e.target.value))}
                  className="w-full accent-[#0067C0]"
                />
              </div>
              <div className="md:col-span-3 space-y-1">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400">Zeitplan</label>
                <select
                  value={schedulePreset}
                  onChange={(e) => setSchedulePreset(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                >
                  {Object.entries(SCHEDULE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 space-y-1">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400">Zeitfenster</label>
                <input
                  type="text"
                  value={quietWindow}
                  onChange={(e) => setQuietWindow(e.target.value)}
                  placeholder="22:00-06:00"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="md:col-span-1 space-y-1">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400">Stream</label>
                <select
                  value={compressionMode}
                  onChange={(e) => setCompressionMode(e.target.value as 'zstd' | 'lz4' | 'raw')}
                  className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                >
                  <option value="zstd">zstd</option>
                  <option value="lz4">lz4</option>
                  <option value="raw">raw (-w)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busyId !== null}
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Ziel anlegen
              </button>
            </div>
          </form>

          {/* Aktive Ziele & Verlauf */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Replikationsziele ({data.jobs.length})
              </div>
              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
                {data.jobs.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                    Noch kein ZFS-Offsite-Ziel eingerichtet.
                  </div>
                ) : (
                  data.jobs.map((job) => (
                    <div key={job.id} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {job.label}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {job.sourceDataset} → {job.remoteUser}@{job.remoteHost}:{job.remotePort}/{job.remoteDataset}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            <span className="font-sans font-medium text-emerald-700 dark:text-emerald-400">{job.lastStatus}</span>
                            {' · '}
                            {job.bandwidthLimitMbps > 0 ? `${job.bandwidthLimitMbps} MBit/s` : 'Unbegrenzt'}
                            {' · '}
                            {job.quietWindow || '22:00-06:00'}
                            {job.lastSnapshot ? ` · ${job.lastSnapshot.split('@')[1]}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleTestSsh(job.id, job.remoteHost)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#181818]"
                          >
                            <Wifi className="w-3 h-3" />
                            SSH-Test
                          </button>
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleRunJob(job.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md disabled:opacity-50"
                          >
                            <Play className="w-3 h-3" />
                            {busyId === `run-${job.id}` ? 'Sendet…' : 'Sync'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => void handleDeleteJob(job.id)}
                            className="p-1 rounded-md text-slate-400 hover:text-rose-600"
                            title="Entfernen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Letzte Replikationsläufe ({data.history.length})
              </div>
              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
                {data.history.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                    Noch keine Offsite-Replikation ausgeführt.
                  </div>
                ) : (
                  data.history.slice(0, 6).map((h) => (
                    <div key={h.id} className="p-3 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5 truncate">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          {h.jobLabel}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                          {h.durationSec}s · {new Date(h.completedAt).toLocaleString('de-DE')}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {h.mode} · {h.snapshot}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
