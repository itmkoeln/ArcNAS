import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Cpu,
  Layers,
  Network,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Trash2,
  Terminal,
  Camera,
  RotateCcw,
  ShieldAlert,
  Activity,
} from 'lucide-react';
import {
  fetchLiveVirtualizationDeepStatus,
  fetchLiveVirtualizationOpsStatus,
  LiveConnectionMode,
  runLiveVirtualizationDeepAction,
  runLiveVirtualizationOpsAction,
  VirtualizationDeepStatus,
  VirtualizationOpsStatus,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface VirtLiveOpsPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_VIRT_OPS: VirtualizationOpsStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  hasKvmDev: true,
  docker: {
    service: { active: true, enabled: true, state: 'active' },
    runningCount: 6,
    unhealthyCount: 0,
    containers: [
      { name: 'jellyfin', image: 'jellyfin/jellyfin:latest', state: 'running', statusText: 'Up 9 days (healthy)', unhealthy: false },
      { name: 'immich-server', image: 'ghcr.io/immich-app/immich-server:release', state: 'running', statusText: 'Up 9 days (healthy)', unhealthy: false },
    ],
    diskUsage: [
      { type: 'Images', size: '6.42GB', reclaimable: '1.18GB (18%)' },
      { type: 'Build Cache', size: '480MB', reclaimable: '480MB (100%)' },
    ],
  },
  k3s: {
    service: { active: true, enabled: true, state: 'active' },
    nodes: [{ name: 'arctis-nas', status: 'Ready', roles: 'control-plane,master', version: 'v1.31.3+k3s1' }],
    problemPods: [],
  },
  kvm: {
    service: { active: true, enabled: true, state: 'active' },
    defaultNetActive: true,
    runningCount: 1,
    vms: [
      { id: 1, name: 'ubuntu-ai-worker', state: 'running' },
      { id: null, name: 'win11-workstation', state: 'shut off' },
    ],
  },
};

const PREVIEW_VIRT_DEEP: VirtualizationDeepStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  containerStats: [
    { name: 'jellyfin', cpuPerc: '3.42%', memUsage: '1.12GiB / 64GiB', memPerc: '1.75%', netIo: '4.2GB / 18.6GB', blockIo: '124MB / 18MB' },
    { name: 'immich-server', cpuPerc: '1.85%', memUsage: '684MiB / 64GiB', memPerc: '1.04%', netIo: '920MB / 3.1GB', blockIo: '48MB / 62MB' },
  ],
  composeProjects: [
    { name: 'media-stack', status: 'running(2)', configFiles: '/srv/compose/media-stack/compose.yml' },
    { name: 'observability', status: 'running(3)', configFiles: '/srv/compose/observability/compose.yml' },
  ],
  k3sPods: [
    { namespace: 'kube-system', name: 'coredns-7b98449c4-x92lk', phase: 'Running', restarts: 0, node: 'arctis-nas', readyCount: 1, totalContainers: 1 },
    { namespace: 'kube-system', name: 'traefik-67b8749b8-m48qp', phase: 'Running', restarts: 0, node: 'arctis-nas', readyCount: 1, totalContainers: 1 },
    { namespace: 'apps', name: 'vaultwarden-0', phase: 'Running', restarts: 0, node: 'arctis-nas', readyCount: 1, totalContainers: 1 },
  ],
  k3sDeployments: [
    { namespace: 'kube-system', name: 'coredns', replicas: 1, readyReplicas: 1, availableReplicas: 1 },
    { namespace: 'apps', name: 'homepage', replicas: 2, readyReplicas: 2, availableReplicas: 2 },
  ],
  kvmDetails: [
    { name: 'ubuntu-ai-worker', state: 'running', vncDisplay: ':0', snapshots: ['clean-install', 'pre-cuda-driver'] },
    { name: 'win11-workstation', state: 'shut off', vncDisplay: null, snapshots: ['baseline-24h2'] },
  ],
  gpuDevices: [
    {
      node: 'renderD128',
      path: '/dev/dri/renderD128',
      busy: true,
      holderPids: ['2419'],
      holders: [{ node: 'renderD128', path: '/dev/dri/renderD128', pid: 2419, command: 'ffmpeg', container: 'jellyfin' }],
    },
  ],
};

export const VirtLiveOpsPanel: React.FC<VirtLiveOpsPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [virtTab, setVirtTab] = useState<'overview' | 'docker-deep' | 'k3s-pods' | 'kvm-snaps'>('overview');
  const [status, setStatus] = useState<VirtualizationOpsStatus | null>(() =>
    isLive ? null : PREVIEW_VIRT_OPS
  );
  const [deep, setDeep] = useLiveDataState<VirtualizationDeepStatus>(isLive, PREVIEW_VIRT_DEEP);
  const [liveLogsModal, setLiveLogsModal] = useState<{ title: string; content: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_VIRT_OPS);
      setDeep(PREVIEW_VIRT_DEEP);
      return;
    }
    if (!adminToken) {
      setError('Admin-Anmeldung erforderlich für den Live-Virtualisierungs-Orchestrator.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [data, deepData] = await Promise.all([
        fetchLiveVirtualizationOpsStatus(adminToken),
        fetchLiveVirtualizationDeepStatus(adminToken).catch(() => null),
      ]);
      setStatus(data);
      if (deepData) setDeep(deepData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const executeDeep = async (
    key: string,
    payload: Record<string, unknown>,
    previewMessage: string,
    logTitle?: string
  ) => {
    if (!isLive) {
      if (logTitle) {
        setLiveLogsModal({
          title: logTitle,
          content: `[Vorschau-Log] ${new Date().toISOString()} · ${logTitle}\nDienst läuft stabil · 0 Fehler im letzten Intervall.`,
        });
      }
      if (payload.action === 'kvm_snapshot_create' && typeof payload.vmName === 'string') {
        const snap = String(payload.snapName || `snap-${Date.now().toString().slice(-4)}`);
        setDeep((prev) => ({
          ...prev,
          kvmDetails: prev.kvmDetails.map((v) =>
            v.name === payload.vmName ? { ...v, snapshots: [...v.snapshots, snap] } : v
          ),
        }));
      } else if (payload.action === 'kvm_snapshot_delete' && typeof payload.vmName === 'string') {
        setDeep((prev) => ({
          ...prev,
          kvmDetails: prev.kvmDetails.map((v) =>
            v.name === payload.vmName
              ? { ...v, snapshots: v.snapshots.filter((s) => s !== payload.snapName) }
              : v
          ),
        }));
      } else if (payload.action === 'k3s_deployment_scale' && typeof payload.deployment === 'string') {
        const nextRep = Math.max(0, Math.min(20, Number(payload.replicas ?? 1)));
        setDeep((prev) => ({
          ...prev,
          k3sDeployments: (prev.k3sDeployments || []).map((d) =>
            d.namespace === payload.namespace && d.name === payload.deployment
              ? { ...d, replicas: nextRep, readyReplicas: nextRep, availableReplicas: nextRep }
              : d
          ),
        }));
      }
      onNotify(`${previewMessage} (Vorschau-Modus)`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(key);
    setError(null);
    try {
      const res = await runLiveVirtualizationDeepAction(adminToken, payload);
      if (res.deep) setDeep(res.deep);
      if (typeof res.logs === 'string' && logTitle) {
        setLiveLogsModal({ title: logTitle, content: res.logs });
      }
      onNotify(res.message || previewMessage);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      }
      const msg = err instanceof Error ? err.message : 'Virtualisierungs-Aktion fehlgeschlagen.';
      setError(msg);
      onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const execute = async (
    key: string,
    payload: Record<string, unknown>,
    previewMsg: string
  ) => {
    if (!isLive) {
      onNotify(previewMsg);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(key);
    setError(null);
    try {
      const res = await runLiveVirtualizationOpsAction(adminToken, payload);
      if (res.status) setStatus(res.status);
      onNotify(res.message || previewMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aktion fehlgeschlagen.';
      setError(msg);
      onNotify(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const unhealthyContainers = status?.docker.containers.filter((c) => c.unhealthy) ?? [];

  if (!deep) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="KVM-Live-Ops, Docker & K3s Workload-Studio"
        subtitle="Echtzeit-Orchestrierung von KVM/libvirt-VMs, VM-Snapshots, GPU-Render-Nodes, Docker & K3s."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-virt-live-ops.txt"
        buildReportText={() =>
          [
            `ArctisOS Virtualisierungs- & KVM-Live-Ops Bericht`,
            `KVM (/dev/kvm): ${status?.hasKvmDev ? 'Verfügbar' : 'Nicht verfügbar'} · Laufende VMs: ${status?.kvm.runningCount ?? 0}/${status?.kvm.vms.length ?? 0}`,
            `Docker laufend: ${status?.docker.runningCount ?? 0} · Unhealthy: ${status?.docker.unhealthyCount ?? 0}`,
            `K3s Nodes: ${status?.k3s.nodes.length ?? 0} · Problem-Pods: ${status?.k3s.problemPods.length ?? 0}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'KVM / libvirt VMs',
            value: `${status?.kvm.runningCount ?? 0} / ${status?.kvm.vms.length ?? 0}`,
            sublabel: status?.hasKvmDev ? '/dev/kvm Hardware-Virt aktiv' : 'Software-Emulation',
            tone: status?.hasKvmDev ? 'ok' : 'warn',
          },
          {
            label: 'Docker Container',
            value: `${status?.docker.runningCount ?? 0} aktiv`,
            sublabel: `${status?.docker.unhealthyCount ?? 0} fehlerhaft`,
            tone: (status?.docker.unhealthyCount ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'K3s Cluster',
            value: `${status?.k3s.nodes.length ?? 0} Node(s)`,
            sublabel: `${status?.k3s.problemPods.length ?? 0} Problem-Pods`,
            tone: (status?.k3s.problemPods.length ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Aktive Ansicht',
            value:
              virtTab === 'overview'
                ? 'Übersicht'
                : virtTab === 'docker-deep'
                  ? 'Docker Deep'
                  : virtTab === 'k3s-pods'
                    ? 'K3s Pods'
                    : 'KVM Snaps',
            sublabel: `${deep?.gpuDevices?.length ?? 0} GPU Render-Node(s)`,
          },
        ]}
        templates={[
          {
            id: 'virt-tab-kvm',
            title: 'KVM-Snapshots & VNC-Konsole öffnen',
            description: 'Wechselt direkt auf die KVM-VM-Snapshot- und Live-Steuerungsansicht.',
            actionLabel: 'KVM-Snaps zeigen',
            onApply: () => {
              setVirtTab('kvm-snaps');
              onNotify('KVM-Snapshots & Live-Ops-Ansicht geöffnet.');
            },
          },
          {
            id: 'virt-tab-docker',
            title: 'Docker Ressourcen & GPU-Belegung',
            description: 'Zeigt Live-CPU/RAM-Werte je Container und /dev/dri-GPU-Halter.',
            actionLabel: 'Docker Deep öffnen',
            onApply: () => setVirtTab('docker-deep'),
          },
          {
            id: 'virt-refresh-now',
            title: 'Virtualisierungs-Telemetrie aktualisieren',
            description: 'Liest KVM-Domains, Docker-Container und K3s-Pods frisch ein.',
            actionLabel: 'Aktualisieren',
            onApply: () => {
              void loadStatus();
              onNotify('KVM/Docker/K3s Live-Ops-Status aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'virsh-list-all',
            title: 'Alle KVM/libvirt VMs & Snapshot-Ketten prüfen',
            description: 'Zeigt laufende und gestoppte Domains sowie angelegte Snapshots.',
            command: 'sudo virsh list --all && sudo virsh net-list --all',
          },
          {
            id: 'virsh-snapshot-create',
            title: 'Live-Snapshot einer KVM-VM erstellen',
            description: 'Erstellt einen atomaren Snapshot vor Kernel- oder Treiber-Updates im Gast.',
            command: 'sudo virsh snapshot-create-as --domain <VM_NAME> --name pre-maint --atomic',
          },
          {
            id: 'gpu-render-holders',
            title: 'Aktive GPU Render-Node Prozesse prüfen',
            description: 'Zeigt Prozesse und Container, die aktuell /dev/dri/renderD128 nutzen.',
            command: 'sudo fuser -v /dev/dri/renderD128',
          },
        ]}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Live Virtualisierungs- &amp; Workload-Health-Orchestrator
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Überwacht Docker Engine, K3s Cluster und KVM/libvirt in Echtzeit inkl. 1-Klick Selbstheilung, Cache-Bereinigung und VM-Steuerung.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() =>
              execute(
                'docker_prune_dangling',
                { action: 'docker_prune_dangling' },
                'Ungenutzte Docker-Layer & Build-Cache bereinigt (Volumes geschützt).'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Docker-Cache bereinigen
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={loadStatus}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Prüfen
          </button>
        </div>
      </div>

      {error && (
        <div className="px-6 py-3 bg-red-50/70 dark:bg-red-950/30 border-b border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          {!adminToken && isLive && onRequireAuth && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-2.5 py-1 font-semibold bg-red-600 text-white rounded-md whitespace-nowrap shrink-0"
            >
              Anmelden
            </button>
          )}
        </div>
      )}

      {status && (
        <div className="p-6 space-y-5">
          {/* 3-Runtime Health Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            {/* Docker */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Box className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Docker Engine
                </span>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    execute(
                      'svc:docker.service',
                      { action: 'restart_runtime_service', target: 'docker.service' },
                      'docker.service neu gestartet.'
                    )
                  }
                  className="text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
                >
                  Neustart
                </button>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                {status.docker.service.active ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span>
                  {status.docker.service.state} · {status.docker.runningCount} aktiv ·{' '}
                  {status.docker.unhealthyCount} auffällig
                </span>
              </div>
              {status.docker.diskUsage.length > 0 && (
                <div className="text-[11px] font-mono text-slate-500 truncate">
                  {status.docker.diskUsage.map((d) => `${d.type}: ${d.size}`).join(' · ')}
                </div>
              )}
            </div>

            {/* K3s */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  K3s Kubernetes
                </span>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    execute(
                      'svc:k3s.service',
                      { action: 'restart_runtime_service', target: 'k3s.service' },
                      'k3s.service neu gestartet.'
                    )
                  }
                  className="text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
                >
                  Neustart
                </button>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                {status.k3s.service.active ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span>
                  {status.k3s.service.state} · {status.k3s.nodes.length} Node(s) ·{' '}
                  {status.k3s.problemPods.length} Problem-Pods
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 truncate">
                {status.k3s.nodes[0]
                  ? `${status.k3s.nodes[0].name} (${status.k3s.nodes[0].status}) ${status.k3s.nodes[0].version}`
                  : 'Kein aktiver K3s-Knoten'}
              </div>
            </div>

            {/* KVM / libvirt */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  KVM / libvirt
                </span>
                <div className="flex items-center gap-2">
                  {status.kvm.defaultNetActive === false && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        execute(
                          'net:default',
                          { action: 'start_libvirt_default_net' },
                          'libvirt Standard-Netzwerk gestartet.'
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <Network className="w-3 h-3" />
                      NAT starten
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      execute(
                        'svc:libvirtd.service',
                        { action: 'restart_runtime_service', target: 'libvirtd.service' },
                        'libvirtd.service neu gestartet.'
                      )
                    }
                    className="text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
                  >
                    Neustart
                  </button>
                </div>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                {status.kvm.service.active && status.hasKvmDev ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span>
                  {status.kvm.service.state} · {status.kvm.runningCount}/{status.kvm.vms.length} VMs aktiv
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                /dev/kvm: {status.hasKvmDev ? 'verfügbar' : 'fehlt'} · default-Netz:{' '}
                {status.kvm.defaultNetActive === null
                  ? 'n/a'
                  : status.kvm.defaultNetActive
                  ? 'aktiv'
                  : 'inaktiv'}
              </div>
            </div>
          </div>

          {/* Unhealthy Docker Containers auto-heal list */}
          {unhealthyContainers.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                Auffällige Docker-Container ({unhealthyContainers.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.08] border-t border-slate-100 dark:border-white/[0.08]">
                {unhealthyContainers.map((c) => (
                  <div key={c.name} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">{c.name}</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="font-mono text-slate-500">{c.statusText}</span>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        execute(
                          `docker:${c.name}`,
                          { action: 'restart_container', target: c.name },
                          `Container ${c.name} neu gestartet.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 rounded-md whitespace-nowrap shrink-0"
                    >
                      <RotateCw className="w-3 h-3" />
                      Neu starten
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* K3s Problem Pods */}
          {status.k3s.problemPods.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                K3s Problem-Pods ({status.k3s.problemPods.length})
              </div>
              <div className="text-xs font-mono text-slate-600 dark:text-slate-300 space-y-1">
                {status.k3s.problemPods.slice(0, 6).map((p) => (
                  <div key={`${p.namespace}/${p.name}`}>
                    {p.namespace}/{p.name} · {p.status} · Restarts: {p.restarts}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live KVM VM Lifecycle Quick Table */}
          {status.kvm.vms.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Live KVM / libvirt Virtuelle Maschinen ({status.kvm.vms.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.08] border-t border-slate-100 dark:border-white/[0.08]">
                {status.kvm.vms.map((vm) => {
                  const running = /running/i.test(vm.state);
                  return (
                    <div key={vm.name} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-mono flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">{vm.name}</span>
                        <span className="text-slate-400">·</span>
                        <span className={running ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}>
                          {vm.state}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!running ? (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              execute(
                                `vm:start:${vm.name}`,
                                { action: 'vm_lifecycle', target: vm.name, vmAction: 'start' },
                                `KVM-VM ${vm.name} gestartet.`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap shrink-0"
                          >
                            <Play className="w-3 h-3" />
                            Starten
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                execute(
                                  `vm:reboot:${vm.name}`,
                                  { action: 'vm_lifecycle', target: vm.name, vmAction: 'reboot' },
                                  `KVM-VM ${vm.name} wird neu gestartet.`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap shrink-0"
                            >
                              <RotateCw className="w-3 h-3" />
                              Neustart
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                execute(
                                  `vm:shutdown:${vm.name}`,
                                  { action: 'vm_lifecycle', target: vm.name, vmAction: 'shutdown' },
                                  `ACPI-Shutdown an KVM-VM ${vm.name} gesendet.`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-red-500 whitespace-nowrap shrink-0"
                            >
                              <Power className="w-3 h-3" />
                              Herunterfahren
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* v2.75.0 Deep Live Tabs: Docker Stats/Compose/Logs · K3s Pods & Logs · KVM Snapshots & GPU Guard */}
          <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-white/[0.05] rounded-lg">
                {(
                  [
                    { id: 'overview', label: 'Übersicht' },
                    { id: 'docker-deep', label: `Docker Stats & Compose (${deep.containerStats.length})` },
                    { id: 'k3s-pods', label: `K3s Pods & Logs (${deep.k3sPods.length})` },
                    { id: 'kvm-snaps', label: `KVM Snapshots & GPU-Guard (${deep.kvmDetails.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setVirtTab(t.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      virtTab === t.id
                        ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {deep.gpuDevices.some((g) => g.busy) && (
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  GPU Render-Node aktiv belegt (vor VFIO-Unbind beachten)
                </span>
              )}
            </div>

            {virtTab === 'docker-deep' && (
              <div className="space-y-4">
                {deep.containerStats.length > 0 && (
                  <div className="overflow-x-auto">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      Live Container-Ressourcen (docker stats)
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Container</th>
                          <th className="py-2 px-3 font-medium text-right">CPU</th>
                          <th className="py-2 px-3 font-medium text-right">RAM</th>
                          <th className="py-2 px-3 font-medium text-right">Net I/O</th>
                          <th className="py-2 pl-3 font-medium text-right">Logs</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                        {deep.containerStats.map((st) => (
                          <tr key={st.name} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                            <td className="py-2 pr-3 font-mono font-semibold text-slate-900 dark:text-white">{st.name}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{st.cpuPerc}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{st.memUsage}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">{st.netIo}</td>
                            <td className="py-2 pl-3 text-right">
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() =>
                                  void executeDeep(
                                    `dlog:${st.name}`,
                                    { action: 'docker_logs', container: st.name },
                                    `Logs für ${st.name} geladen`,
                                    `Docker Logs: ${st.name}`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                              >
                                <Terminal className="w-3 h-3" />
                                Logs
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {deep.composeProjects.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Aktive Docker-Compose-Projekte ({deep.composeProjects.length})
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border-t border-slate-100 dark:border-white/[0.07]">
                      {deep.composeProjects.map((proj) => (
                        <div key={proj.name} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-slate-900 dark:text-white">
                              {proj.name} <span className="font-normal text-slate-500">· {proj.status}</span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">{proj.configFiles}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void executeDeep(
                                  `comp-up:${proj.name}`,
                                  { action: 'docker_compose_up', project: proj.name },
                                  `Compose-Projekt "${proj.name}" per up -d neu ausgerollt`
                                )
                              }
                              className="px-2.5 py-1 text-[11px] font-semibold bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white rounded-md"
                            >
                              up -d
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void executeDeep(
                                  `comp-pull:${proj.name}`,
                                  { action: 'docker_compose_pull', project: proj.name },
                                  `Compose-Images für "${proj.name}" aktualisiert`
                                )
                              }
                              className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                            >
                              Pull
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void executeDeep(
                                  `comp-rst:${proj.name}`,
                                  { action: 'docker_compose_restart', project: proj.name },
                                  `Compose-Projekt "${proj.name}" neu gestartet`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                            >
                              <RotateCw className="w-3 h-3" />
                              Neustart
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {virtTab === 'k3s-pods' && (
              <div className="space-y-4">
                {deep.k3sDeployments && deep.k3sDeployments.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      K3s Deployments — Skalierung &amp; Rollout-Neustart ({deep.k3sDeployments.length})
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border-t border-slate-100 dark:border-white/[0.07]">
                      {deep.k3sDeployments.map((dep) => (
                        <div key={`${dep.namespace}/${dep.name}`} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="font-mono">
                            <span className="text-slate-400">{dep.namespace}/</span>
                            <span className="font-semibold text-slate-900 dark:text-white">{dep.name}</span>
                            <span className="text-slate-500 ml-2 tabular-nums">
                              Ready {dep.readyReplicas}/{dep.replicas}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyKey !== null || dep.replicas <= 0}
                              onClick={() =>
                                void executeDeep(
                                  `kscale-dn:${dep.namespace}:${dep.name}`,
                                  { action: 'k3s_deployment_scale', namespace: dep.namespace, deployment: dep.name, replicas: dep.replicas - 1 },
                                  `${dep.namespace}/${dep.name} auf ${dep.replicas - 1} Replikate skaliert`
                                )
                              }
                              className="px-2 py-0.5 text-xs font-mono border border-slate-200 dark:border-white/[0.14] rounded hover:border-[#0067C0] disabled:opacity-40"
                            >
                              −
                            </button>
                            <span className="font-mono text-[11px] tabular-nums w-6 text-center text-slate-700 dark:text-slate-200">
                              {dep.replicas}
                            </span>
                            <button
                              type="button"
                              disabled={busyKey !== null || dep.replicas >= 20}
                              onClick={() =>
                                void executeDeep(
                                  `kscale-up:${dep.namespace}:${dep.name}`,
                                  { action: 'k3s_deployment_scale', namespace: dep.namespace, deployment: dep.name, replicas: dep.replicas + 1 },
                                  `${dep.namespace}/${dep.name} auf ${dep.replicas + 1} Replikate skaliert`
                                )
                              }
                              className="px-2 py-0.5 text-xs font-mono border border-slate-200 dark:border-white/[0.14] rounded hover:border-[#0067C0] disabled:opacity-40"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void executeDeep(
                                  `kroll:${dep.namespace}:${dep.name}`,
                                  { action: 'k3s_deployment_restart', namespace: dep.namespace, deployment: dep.name },
                                  `Rollout-Neustart für ${dep.namespace}/${dep.name} gestartet`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                            >
                              <RotateCw className="w-3 h-3" />
                              Rollout
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                {deep.k3sPods.length === 0 ? (
                  <div className="text-xs text-slate-500 py-2">Keine K3s-Pods erkannt.</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Namespace / Pod</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                        <th className="py-2 px-3 font-medium text-right">Ready · Restarts</th>
                        <th className="py-2 pl-3 font-medium text-right">Aktionen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                      {deep.k3sPods.map((pod) => (
                        <tr key={`${pod.namespace}/${pod.name}`} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                          <td className="py-2 pr-3 font-mono">
                            <span className="text-slate-400">{pod.namespace}/</span>
                            <span className="font-semibold text-slate-900 dark:text-white">{pod.name}</span>
                          </td>
                          <td className="py-2 px-3 font-mono">
                            <span
                              className={
                                pod.phase === 'Running'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400 font-semibold'
                              }
                            >
                              {pod.phase}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {pod.readyCount}/{pod.totalContainers} · {pod.restarts}
                          </td>
                          <td className="py-2 pl-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() =>
                                  void executeDeep(
                                    `klog:${pod.namespace}:${pod.name}`,
                                    { action: 'k3s_pod_logs', namespace: pod.namespace, pod: pod.name },
                                    `Pod-Logs geladen`,
                                    `K3s Pod Logs: ${pod.namespace}/${pod.name}`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                              >
                                <Terminal className="w-3 h-3" />
                                Logs
                              </button>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() =>
                                  void executeDeep(
                                    `krst:${pod.namespace}:${pod.name}`,
                                    { action: 'k3s_pod_restart', namespace: pod.namespace, pod: pod.name },
                                    `Pod ${pod.namespace}/${pod.name} neu angefordert`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-amber-500"
                              >
                                <RotateCw className="w-3 h-3" />
                                Neustart
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                </div>
              </div>
            )}

            {virtTab === 'kvm-snaps' && (
              <div className="space-y-4">
                {/* GPU / DRM Conflict Guard */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                    GPU / DRM Konflikt-Wächter (vor VFIO-Passthrough-Unbind)
                  </div>
                  {deep.gpuDevices.length === 0 ? (
                    <div className="text-xs text-slate-500">Keine /dev/dri/renderD*-Knoten aktiv (bereit für VFIO oder Headless).</div>
                  ) : (
                    <div className="flex flex-wrap gap-3 text-xs font-mono">
                      {deep.gpuDevices.map((g) => (
                        <div key={g.path} className="text-slate-700 dark:text-slate-300">
                          {g.path} ·{' '}
                          <span className={g.busy ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400'}>
                            {g.busy
                              ? g.holders && g.holders.length > 0
                                ? `Belegt (${g.holders.map((h) => (h.container ? `Container ${h.container}` : `${h.command} #${h.pid}`)).join(', ')})`
                                : `Belegt (PID ${g.holderPids.join(', ')})`
                              : 'Frei'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* KVM Snapshots */}
                <div className="divide-y divide-slate-100 dark:divide-white/[0.08] border-t border-slate-100 dark:border-white/[0.08]">
                  {deep.kvmDetails.map((vm) => (
                    <div key={vm.name} className="py-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="font-mono">
                          <span className="font-semibold text-slate-900 dark:text-white">{vm.name}</span>
                          <span className="text-slate-400"> · {vm.state}</span>
                          {vm.vncDisplay && <span className="text-slate-400"> · VNC {vm.vncDisplay}</span>}
                        </div>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void executeDeep(
                              `vmsnap:${vm.name}`,
                              { action: 'kvm_snapshot_create', vmName: vm.name, snapName: `snap-${Date.now().toString().slice(-6)}` },
                              `KVM-Snapshot für ${vm.name} erstellt`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                        >
                          <Camera className="w-3 h-3" />
                          Snapshot anlegen
                        </button>
                      </div>
                      {vm.snapshots.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pl-2">
                          {vm.snapshots.map((snap) => (
                            <div
                              key={`${vm.name}:${snap}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] text-[11px] font-mono text-slate-700 dark:text-slate-300"
                            >
                              <span>{snap}</span>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() =>
                                  void executeDeep(
                                    `vmrev:${vm.name}:${snap}`,
                                    { action: 'kvm_snapshot_revert', vmName: vm.name, snapName: snap },
                                    `VM ${vm.name} auf Snapshot ${snap} zurückgesetzt`
                                  )
                                }
                                title="Auf diesen Snapshot zurücksetzen"
                                className="text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Revert
                              </button>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() =>
                                  void executeDeep(
                                    `vmdel:${vm.name}:${snap}`,
                                    { action: 'kvm_snapshot_delete', vmName: vm.name, snapName: snap },
                                    `KVM-Snapshot ${snap} von ${vm.name} gelöscht`
                                  )
                                }
                                title="KVM-Snapshot löschen"
                                className="text-rose-500 hover:text-rose-600 ml-1"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {liveLogsModal && (
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-200">
                  <span className="font-mono font-semibold">{liveLogsModal.title}</span>
                  <button
                    type="button"
                    onClick={() => setLiveLogsModal(null)}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    Schließen
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto max-h-56 whitespace-pre-wrap">
                  {liveLogsModal.content}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
      </section>
    </div>
  );
};
