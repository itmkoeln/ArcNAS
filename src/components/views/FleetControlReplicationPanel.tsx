import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveArrayState } from '../LiveHostPendingCard';
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  DownloadCloud,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  fetchLiveFleetReplicationStatus,
  fetchLiveFleetStatus,
  FleetNodeRecord,
  FleetReplicationPlan,
  FleetReplicationStatusResponse,
  LiveConnectionMode,
  runLiveFleetRemoteAction,
  runLiveFleetReplicationAction,
} from '../../utils/liveHostClient';

interface FleetControlReplicationPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_PLANS: FleetReplicationPlan[] = [
  {
    id: 'preview-repl-1',
    sourceDataset: 'tank/daten',
    targetNodeId: 'preview-replica-1',
    targetNodeName: 'arctis-backup-02',
    targetHost: '10.66.66.12',
    targetPool: 'offsite-zfs/daten',
    sshUser: 'root',
    schedule: 'daily',
    compressed: true,
    lastSnapshot: 'tank/daten@arctis-repl-2026-12-22T02-00',
    lastRunAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    lastStatus: 'ok',
    lastMessage: 'Übertragen (1.84 GiB)',
  },
  {
    id: 'preview-repl-2',
    sourceDataset: 'nvme-fast/docker',
    targetNodeId: 'preview-edge-1',
    targetNodeName: 'arctis-studio-03',
    targetHost: '192.168.10.24',
    targetPool: 'scratch/docker-mirror',
    sshUser: 'root',
    schedule: 'hourly',
    compressed: true,
    lastSnapshot: 'nvme-fast/docker@arctis-repl-2026-12-22T02-55',
    lastRunAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    lastStatus: 'ok',
    lastMessage: 'Übertragen (142.0 MiB)',
  },
];

const PREVIEW_REMOTE_NODES: FleetNodeRecord[] = [
  {
    id: 'preview-replica-1',
    name: 'arctis-backup-02',
    baseUrl: 'https://10.66.66.12:3000',
    role: 'replica',
    location: 'Offsite · WireGuard',
    hasToken: true,
    lastCheckedAt: new Date().toISOString(),
    lastStatus: 'online',
    lastLatencyMs: 19,
    lastError: null,
    lastTelemetry: {
      hostname: 'arctis-backup-02',
      version: '3.3.0',
      codename: 'Glacia Bombicilo',
      uptimeSec: 912000,
      cpuPct: 7,
      memUsedPct: 34,
      poolCount: 1,
      degradedPools: 0,
      pools: [{ name: 'offsite-zfs', health: 'ONLINE', cap: '61%' }],
    },
  },
  {
    id: 'preview-edge-1',
    name: 'arctis-studio-03',
    baseUrl: 'http://192.168.10.24:3000',
    role: 'edge',
    location: 'Büro · 10GbE',
    hasToken: true,
    lastCheckedAt: new Date().toISOString(),
    lastStatus: 'online',
    lastLatencyMs: 6,
    lastError: null,
    lastTelemetry: {
      hostname: 'arctis-studio-03',
      version: '3.2.0',
      codename: 'Norda Loksio',
      uptimeSec: 215000,
      cpuPct: 24,
      memUsedPct: 58,
      poolCount: 1,
      degradedPools: 0,
      pools: [{ name: 'scratch', health: 'ONLINE', cap: '74%' }],
    },
  },
];

const FLEET_EXPERT_CHECKLIST = [
  'Offsite-Replikation und Flotten-API stets über einen dedizierten WireGuard-Tunnel (z. B. 10.66.66.0/24) routen — nie ungeschützt über WAN.',
  'Für ZFS-Replikation dedizierte Ed25519-SSH-Keys ohne Passwort-Fallback nutzen und das Ziel-Dataset mit zfs allow absichern.',
  'Bei verschlüsselten ZFS-Datasets zfs send -w (Raw-Encrypted) aktivieren, damit der Offsite-Backup-Host die Daten nie im Klartext entschlüsseln muss.',
  'Rolling-Updates auf Flotten-Knoten immer gestaffelt fahren: zuerst Replica-Node aktualisieren und testen, erst danach Primär-NAS.',
  'Ziel-Pool-Auslastung (< 80 %) und letzte Snapshot-Synchronisation regelmäßig prüfen, damit inkrementelle Ketten nicht abreißen.',
];

const FLEET_EXPERT_CLI = [
  {
    id: 'zfs-send-raw',
    label: 'Verschlüsselte inkrementelle ZFS-Replikation über SSH',
    cmd: 'sudo zfs send -w -c -I tank/daten@prev tank/daten@now | ssh root@10.66.66.12 zfs recv -F offsite-zfs/daten',
  },
  {
    id: 'ssh-zpool-check',
    label: 'Remote-Node ZFS-Pool-Zustand per SSH abfragen',
    cmd: 'ssh -o BatchMode=yes root@10.66.66.12 "zpool status -x && zpool list -o name,cap,health"',
  },
  {
    id: 'fleet-health-curl',
    label: 'ArctisOS API Health & Release-Stand eines Knotens prüfen',
    cmd: 'curl -fsS https://10.66.66.12:3000/api/health',
  },
  {
    id: 'zfs-snaps-tail',
    label: 'Neueste Replikations-Snapshots lokal verifizieren',
    cmd: 'zfs list -t snapshot -o name,used,creation -s creation | tail -n 15',
  },
];

export const FleetControlReplicationPanel: React.FC<FleetControlReplicationPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nodes, setNodes] = useLiveArrayState<FleetNodeRecord>(isLive, PREVIEW_REMOTE_NODES);
  const [repl, setRepl] = useState<FleetReplicationStatusResponse>({
    ok: true,
    zfsAvailable: true,
    sshAvailable: true,
    localDatasets: ['tank/daten', 'tank/media', 'nvme-fast/docker'],
    plans: PREVIEW_PLANS,
  });
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [sourceDataset, setSourceDataset] = useState('tank/daten');
  const [targetHost, setTargetHost] = useState('10.66.66.12');
  const [targetPool, setTargetPool] = useState('offsite-zfs/backup');
  const [sshUser, setSshUser] = useState('root');
  const [schedule, setSchedule] = useState<'manual' | 'hourly' | 'daily' | 'weekly'>('daily');

  const onlineCount = useMemo(() => nodes.filter((n) => n.lastStatus === 'online').length, [nodes]);
  const avgLatencyMs = useMemo(() => {
    const valid = nodes.map((n) => n.lastLatencyMs).filter((v): v is number => typeof v === 'number');
    if (valid.length === 0) return null;
    return Math.round(valid.reduce((s, v) => s + v, 0) / valid.length);
  }, [nodes]);
  const okPlanCount = useMemo(() => repl.plans.filter((p) => p.lastStatus === 'ok').length, [repl.plans]);

  const loadAll = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const [fRes, rRes] = await Promise.all([
        fetchLiveFleetStatus(adminToken),
        fetchLiveFleetReplicationStatus(adminToken),
      ]);
      setNodes((fRes.nodes || []).filter((n) => !n.isLocal));
      setRepl(rRes);
      if (rRes.localDatasets?.[0]) setSourceDataset(rRes.localDatasets[0]);
    } catch {
      // ignore until auth
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCopyCli = (id: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd);
    setCopiedId(id);
    onNotify?.('CLI-Befehl in die Zwischenablage kopiert.');
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const handleRemoteAction = async (
    node: FleetNodeRecord,
    remoteAction: 'update_check' | 'safe_rolling_update' | 'scrub_pool' | 'service_restart'
  ) => {
    const key = `${node.id}:${remoteAction}`;
    setBusyKey(key);
    try {
      const poolName = node.lastTelemetry?.pools?.[0]?.name || 'tank';
      if (!isLive) {
        const labels: Record<typeof remoteAction, string> = {
          update_check: `${node.name}: 3 ausstehende Arch-Pakete gefunden (Vorschau).`,
          safe_rolling_update: `${node.name}: Pre-Snapshot + Rolling-Update in Live-Job-Queue gestartet (Vorschau).`,
          scrub_pool: `${node.name}: ZFS Scrub für Pool „${poolName}“ gestartet (Vorschau).`,
          service_restart: `${node.name}: Samba-Dienst neu gestartet (Vorschau).`,
        };
        onNotify?.(labels[remoteAction]);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveFleetRemoteAction(adminToken, {
        nodeId: node.id,
        remoteAction,
        poolName,
        serviceName: 'smb',
      });
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Flotten-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleFleetHealthSweep = async () => {
    if (nodes.length === 0) {
      onNotify?.('Keine Remote-Knoten für den Flotten-Gesundheitscheck hinterlegt.');
      return;
    }
    if (!isLive) {
      onNotify?.(`Flotten-Gesundheitscheck für ${nodes.length} Knoten abgeschlossen: Alle Pools ONLINE (Vorschau).`);
      return;
    }
    for (const n of nodes) {
      if (n.hasToken) {
        await handleRemoteAction(n, 'update_check');
      }
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('save_plan');
    try {
      if (!isLive) {
        const next: FleetReplicationPlan = {
          id: `preview-repl-${Date.now()}`,
          sourceDataset,
          targetNodeId: 'manual',
          targetNodeName: targetHost,
          targetHost,
          targetPool,
          sshUser,
          schedule,
          compressed: true,
          lastSnapshot: null,
          lastRunAt: null,
          lastStatus: 'idle',
          lastMessage: 'Bereit',
        };
        setRepl((prev) => ({ ...prev, plans: [next, ...prev.plans] }));
        setShowAdd(false);
        onNotify?.(`Replikations-Plan ${sourceDataset} → ${targetHost}:${targetPool} angelegt.`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveFleetReplicationAction(adminToken, {
        action: 'save_plan',
        sourceDataset,
        targetHost,
        targetPool,
        sshUser,
        schedule,
        compressed: true,
      });
      if (res.plans) setRepl((prev) => ({ ...prev, plans: res.plans! }));
      setShowAdd(false);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunPlan = async (plan: FleetReplicationPlan) => {
    setBusyKey(`run:${plan.id}`);
    try {
      if (!isLive) {
        setRepl((prev) => ({
          ...prev,
          plans: prev.plans.map((p) =>
            p.id === plan.id
              ? {
                  ...p,
                  lastRunAt: new Date().toISOString(),
                  lastStatus: 'ok',
                  lastMessage: 'Inkrementell übertragen (512.4 MiB)',
                }
              : p
          ),
        }));
        onNotify?.(`ZFS-Replikation ${plan.sourceDataset} → ${plan.targetHost} abgeschlossen (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveFleetReplicationAction(adminToken, { action: 'run_now', id: plan.id });
      onNotify?.(res.message);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Replikation fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeletePlan = async (id: string) => {
    setBusyKey(`del:${id}`);
    try {
      if (!isLive) {
        setRepl((prev) => ({ ...prev, plans: prev.plans.filter((p) => p.id !== id) }));
        onNotify?.('Replikations-Plan entfernt.');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveFleetReplicationAction(adminToken, { action: 'delete_plan', id });
      if (res.plans) setRepl((prev) => ({ ...prev, plans: res.plans! }));
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Löschen fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Multi-NAS Flotten-Kontrolle &amp; Cross-Node ZFS-Replikation
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Remote-Updates, Pool-Scrubs und verschlüsselte `zfs send | zfs receive`-Replikationen direkt über die Live-Job-Queue steuern.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Aktualisieren
          </button>
        </div>
      </div>

      {/* 4-Card Flat Flotten KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-white/[0.09] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.08] bg-slate-50/40 dark:bg-[#050505]">
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Flotten-Knoten Online</span>
            <Server className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {onlineCount} / {nodes.length}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
            {nodes.length > 0 && onlineCount === nodes.length ? 'Alle Knoten erreichbar' : 'Prüfung aktiv'}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Ø Flotten-Latenz</span>
            <Activity className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {avgLatencyMs !== null ? `${avgLatencyMs} ms` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            WireGuard / 10GbE LAN
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>ZFS-Replikationspläne</span>
            <RotateCw className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {repl.plans.length}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            ZFS {repl.zfsAvailable ? 'bereit' : 'fehlt'} · SSH {repl.sshAvailable ? 'bereit' : 'fehlt'}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Replikations-Status</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {okPlanCount} / {repl.plans.length} OK
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Raw/zstd inkrementell
          </div>
        </div>
      </div>

      {viewMode === 'expert' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505] space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Multi-NAS Flotte &amp; Offsite-Replikation
            </div>
            <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              {FLEET_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505] space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Referenz (`zfs send`, `ssh`, `curl` Health)
            </div>
            <div className="space-y-2.5">
              {FLEET_EXPERT_CLI.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">{entry.label}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyCli(entry.id, entry.cmd)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-white/15 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/10"
                    >
                      {copiedId === entry.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedId === entry.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <code className="block text-[11px] font-mono text-slate-900 dark:text-slate-100 break-all">
                    {entry.cmd}
                  </code>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 1-Klick Flotten-Schnellaktionen */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-white">
                1-Klick Flotten-Health &amp; Replikations-Profile
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Alle angeschlossenen Standorte prüfen oder den obersten Offsite-Replikationsplan sofort anstoßen.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleFleetHealthSweep()}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0A0A0A] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Flotten-Gesundheitscheck
              </button>
              <button
                type="button"
                disabled={busyKey !== null || repl.plans.length === 0}
                onClick={() => repl.plans[0] && void handleRunPlan(repl.plans[0])}
                className="px-3 py-1.5 rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5" />
                Offsite-Sync starten
              </button>
            </div>
          </div>

          {/* Remote Node Control */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Remote-Aktionen auf Flotten-Knoten
            </div>
            {nodes.length === 0 ? (
              <div className="p-4 rounded-lg border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400">
                Noch keine Remote-Knoten mit Token hinterlegt. Füge oben im Flotten-Hub einen Knoten hinzu.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                {nodes.map((node) => (
                  <div key={node.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-white flex items-center gap-2">
                        <Server className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
                        <span>{node.name}</span>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          · v{node.lastTelemetry?.version || '—'} · {node.location || node.baseUrl}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyKey !== null || !node.hasToken}
                        onClick={() => void handleRemoteAction(node, 'update_check')}
                        className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <DownloadCloud className="w-3.5 h-3.5" />
                        Update-Check
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null || !node.hasToken}
                        onClick={() => void handleRemoteAction(node, 'safe_rolling_update')}
                        className="px-2.5 py-1.5 rounded-md bg-[#0077e6] hover:bg-[#0064c4] text-white text-xs font-medium disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Rolling-Update
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null || !node.hasToken}
                        onClick={() => void handleRemoteAction(node, 'scrub_pool')}
                        className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        Pool-Scrub
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cross-Node ZFS Replication */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Cross-Node ZFS-Replikations-Pläne
              </div>
              <button
                type="button"
                onClick={() => setShowAdd((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Neuer Replikations-Plan
              </button>
            </div>

            {showAdd && (
              <form
                onSubmit={handleSavePlan}
                className="p-4 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black grid grid-cols-1 md:grid-cols-3 gap-3"
              >
                <label className="text-xs space-y-1">
                  <span className="text-slate-500 dark:text-slate-400">Quell-Dataset</span>
                  <input
                    type="text"
                    required
                    value={sourceDataset}
                    onChange={(e) => setSourceDataset(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] text-xs font-mono"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-slate-500 dark:text-slate-400">Ziel-Host (IP / Hostname)</span>
                  <input
                    type="text"
                    required
                    value={targetHost}
                    onChange={(e) => setTargetHost(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] text-xs font-mono"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-slate-500 dark:text-slate-400">Ziel-Pool / Dataset</span>
                  <input
                    type="text"
                    required
                    value={targetPool}
                    onChange={(e) => setTargetPool(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] text-xs font-mono"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-slate-500 dark:text-slate-400">SSH-Benutzer</span>
                  <input
                    type="text"
                    required
                    value={sshUser}
                    onChange={(e) => setSshUser(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] text-xs font-mono"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-slate-500 dark:text-slate-400">Zeitplan</span>
                  <select
                    value={schedule}
                    onChange={(e) => setSchedule(e.target.value as typeof schedule)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] text-xs"
                  >
                    <option value="hourly">Stündlich</option>
                    <option value="daily">Täglich</option>
                    <option value="weekly">Wöchentlich</option>
                    <option value="manual">Nur manuell</option>
                  </select>
                </label>
                <div className="flex items-end gap-2">
                  <button
                    type="submit"
                    disabled={busyKey === 'save_plan'}
                    className="px-3.5 py-1.5 rounded-md bg-[#0077e6] hover:bg-[#0064c4] text-white text-xs font-medium"
                  >
                    Plan speichern
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAdd(false)}
                    className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300"
                  >
                    Abbrechen
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Replikations-Pfad</th>
                    <th className="px-3 py-2.5 font-medium">Zeitplan</th>
                    <th className="px-3 py-2.5 font-medium">Letzter Stand</th>
                    <th className="px-3 py-2.5 font-medium text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                  {repl.plans.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-slate-500 dark:text-slate-400">
                        Noch keine ZFS-Replikations-Pläne angelegt.
                      </td>
                    </tr>
                  ) : (
                    repl.plans.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                        <td className="px-3 py-2.5 font-mono text-slate-900 dark:text-white">
                          <span className="inline-flex items-center gap-1.5 flex-wrap">
                            <span>{p.sourceDataset}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                            <span>{p.targetHost}:{p.targetPool}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 font-mono">
                          {p.schedule} · {p.compressed ? 'zstd/raw' : 'uncompressed'}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          <span
                            className={
                              p.lastStatus === 'error'
                                ? 'text-red-600 dark:text-red-400'
                                : p.lastStatus === 'ok'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {p.lastMessage || 'Bereit'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleRunPlan(p)}
                            className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-medium inline-flex items-center gap-1"
                          >
                            <Play className="w-3 h-3" />
                            Jetzt starten
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleDeletePlan(p.id)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 align-middle"
                            title="Plan löschen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
