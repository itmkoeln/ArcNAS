import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FileCode2,
  HardDrive,
  KeyRound,
  Layers,
  Minus,
  Package,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  X,
  Power,
} from 'lucide-react';
import { K3sClusterConfig, K3sNode, K3sWorkload, NasState } from '../../types/nas';
import {
  generateK3sAgentJoinCommand,
  generateK3sConfigYaml,
  generateK3sInstallScript,
  generateK3sWorkloadYaml,
  generateKubeconfigPreview,
} from '../../utils/k3sGenerators';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface K3sClusterPanelProps {
  state: NasState;
  onUpdateK3s: (k3s: K3sClusterConfig) => void;
  onNotify: (msg: string) => void;
  showDeployModal: boolean;
  onCloseDeployModal: () => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  k3sServiceActive?: boolean;
  onToggleContainerRuntime?: (runtime: 'docker' | 'k3s', enabled: boolean) => Promise<void> | void;
  initialViewMode?: DualViewMode;
}

const WORKLOAD_PRESETS: Record<
  string,
  {
    name: string;
    namespace: string;
    kind: K3sWorkload['kind'];
    image: string;
    replicas: number;
    ports: string;
    ingressHost: string;
    storageClass: string;
    pvcSizeGb: number;
  }
> = {
  nginx: {
    name: 'nginx-edge',
    namespace: 'apps',
    kind: 'Deployment',
    image: 'nginx:1.27-alpine',
    replicas: 2,
    ports: '80',
    ingressHost: 'web.arctis.local',
    storageClass: '',
    pvcSizeGb: 0,
  },
  redis: {
    name: 'redis-cache',
    namespace: 'databases',
    kind: 'StatefulSet',
    image: 'redis:7.4-alpine',
    replicas: 1,
    ports: '6379',
    ingressHost: '',
    storageClass: 'openebs-zfs-nvme',
    pvcSizeGb: 16,
  },
  immich: {
    name: 'immich-k8s',
    namespace: 'media',
    kind: 'Deployment',
    image: 'ghcr.io/immich-app/immich-server:release',
    replicas: 1,
    ports: '2283',
    ingressHost: 'fotos.arctis.local',
    storageClass: 'nfs-nas-rwx',
    pvcSizeGb: 500,
  },
};

export const K3sClusterPanel: React.FC<K3sClusterPanelProps> = ({
  state,
  onUpdateK3s,
  onNotify,
  showDeployModal,
  onCloseDeployModal,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  k3sServiceActive = false,
  onToggleContainerRuntime,
  initialViewMode = 'guided',
}) => {
  const k3s = state.k3s;
  const k3sRunning = connectionMode === 'live-host' ? k3sServiceActive : k3s.enabled;
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [runtimeToggleBusy, setRuntimeToggleBusy] = useState(false);
  const [subTab, setSubTab] = useState<'cluster' | 'workloads' | 'storage' | 'config'>('cluster');
  const [searchQuery, setSearchQuery] = useState('');
  const [nsFilter, setNsFilter] = useState<string>('all');
  const [yamlWorkload, setYamlWorkload] = useState<K3sWorkload | null>(null);
  const [configDocTab, setConfigDocTab] = useState<'config' | 'install' | 'kubeconfig'>('config');

  // Add Worker Node quick form
  const [newNodeName, setNewNodeName] = useState('');
  const [newNodeIp, setNewNodeIp] = useState('10.10.20.22');
  const [newNodeCores, setNewNodeCores] = useState(4);
  const [newNodeRam, setNewNodeRam] = useState(8);

  // New Workload modal form
  const [wlName, setWlName] = useState('');
  const [wlNamespace, setWlNamespace] = useState('apps');
  const [wlKind, setWlKind] = useState<K3sWorkload['kind']>('Deployment');
  const [wlImage, setWlImage] = useState('nginx:1.27-alpine');
  const [wlReplicas, setWlReplicas] = useState(2);
  const [wlPorts, setWlPorts] = useState('80');
  const [wlIngress, setWlIngress] = useState('');
  const [wlStorageClass, setWlStorageClass] = useState('openebs-zfs-nvme');
  const [wlPvcSizeGb, setWlPvcSizeGb] = useState(20);

  const namespaces = useMemo(() => {
    const set = new Set(k3s.workloads.map((w) => w.namespace));
    return ['all', ...Array.from(set).sort()];
  }, [k3s.workloads]);

  const filteredWorkloads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return k3s.workloads.filter((w) => {
      const matchNs = nsFilter === 'all' || w.namespace === nsFilter;
      const matchQ =
        !q ||
        w.name.toLowerCase().includes(q) ||
        w.namespace.toLowerCase().includes(q) ||
        w.image.toLowerCase().includes(q) ||
        (w.ingressHost ?? '').toLowerCase().includes(q);
      return matchNs && matchQ;
    });
  }, [k3s.workloads, nsFilter, searchQuery]);

  const readyNodes = k3s.nodes.filter((n) => n.status === 'Ready').length;
  const totalPodsRunning = k3s.nodes.reduce((acc, n) => acc + n.podsRunning, 0);
  const totalPodsCapacity = k3s.nodes.reduce((acc, n) => acc + n.podsCapacity, 0);
  const totalReplicas = k3s.workloads.reduce((acc, w) => acc + w.readyReplicas, 0);
  const installedCharts = k3s.helmCharts.filter((c) => c.installed).length;

  const configYaml = useMemo(() => generateK3sConfigYaml(state), [state]);
  const installScript = useMemo(() => generateK3sInstallScript(state), [state]);
  const kubeconfigPreview = useMemo(() => generateKubeconfigPreview(state), [state]);
  const joinCmd = useMemo(() => generateK3sAgentJoinCommand(state), [state]);

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(
      () => onNotify(`${label} in die Zwischenablage kopiert.`),
      () => onNotify(`${label} konnte nicht kopiert werden.`)
    );
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Datei "${filename}" heruntergeladen.`);
  };

  const handleToggleNodeCordon = async (nodeId: string) => {
    const existing = k3s.nodes.find((n) => n.id === nodeId);
    if (!existing) return;
    const subAction = existing.status === 'Ready' ? 'cordon' : 'uncordon';
    if (connectionMode === 'live-host') {
      try {
        const res = await executeLiveAction(adminToken, 'k3s_node_action', {
          nodeName: existing.name,
          subAction,
        });
        onNotify(res.message || `Node "${existing.name}" (${subAction}) aktualisiert.`);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'K3s Node-Aktion fehlgeschlagen.');
        }
        return;
      }
    }
    const updated = k3s.nodes.map((n) => {
      if (n.id !== nodeId) return n;
      const nextStatus: K3sNode['status'] =
        n.status === 'Ready' ? 'SchedulingDisabled' : 'Ready';
      return { ...n, status: nextStatus };
    });
    onUpdateK3s({ ...k3s, nodes: updated });
    if (connectionMode !== 'live-host') {
      onNotify(
        subAction === 'cordon'
          ? `Node "${existing.name}" gesperrt (kubectl cordon).`
          : `Node "${existing.name}" wieder freigegeben (kubectl uncordon).`
      );
    }
  };

  const handleRemoveNode = async (nodeId: string) => {
    const node = k3s.nodes.find((n) => n.id === nodeId);
    if (!node || node.role.includes('control-plane')) return;
    if (connectionMode === 'live-host') {
      try {
        const res = await executeLiveAction(adminToken, 'k3s_node_action', {
          nodeName: node.name,
          subAction: 'delete',
        });
        onNotify(res.message || `Worker-Node "${node.name}" aus dem K3s-Cluster entfernt.`);
        if (!res.ok) return;
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'K3s Node-Entfernung fehlgeschlagen.');
        }
        return;
      }
    }
    onUpdateK3s({ ...k3s, nodes: k3s.nodes.filter((n) => n.id !== nodeId) });
    if (connectionMode !== 'live-host') {
      onNotify(`Worker-Node "${node.name}" aus dem K3s-Cluster entfernt.`);
    }
  };

  const handleAddWorkerNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNodeName.trim() || !newNodeIp.trim()) return;
    const node: K3sNode = {
      id: `k3s-node-${Date.now()}`,
      name: newNodeName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'),
      role: 'worker',
      ipAddress: newNodeIp.trim(),
      status: 'Ready',
      k3sVersion: k3s.k3sVersion,
      osImage: 'Arch Linux 6.18-lts (Agent)',
      cpuCores: Math.max(1, newNodeCores),
      ramGb: Math.max(1, newNodeRam),
      podsRunning: 2,
      podsCapacity: 110,
      uptime: 'Gerade beigetreten',
    };
    onUpdateK3s({ ...k3s, nodes: [...k3s.nodes, node] });
    setNewNodeName('');
    onNotify(`K3s Agent-Node "${node.name}" (${node.ipAddress}) registriert.`);
  };

  const handleRotateJoinToken = async () => {
    if (connectionMode === 'live-host') {
      try {
        const res = await executeLiveAction(adminToken, 'k3s_token_action', {
          subAction: 'rotate',
        });
        let realToken = '';
        if (res.output) {
          try {
            const parsed = JSON.parse(res.output) as { token?: string };
            realToken = (parsed.token || '').trim();
          } catch {
            realToken = res.output.trim();
          }
        }
        if (res.ok && realToken) {
          onUpdateK3s({ ...k3s, joinToken: realToken });
        }
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'K3s Token-Erzeugung fehlgeschlagen.');
        }
      }
      return;
    }
    const rand = Math.random().toString(16).slice(2, 14);
    const nextToken = `K10${rand}::server:arctis-k3s-${Date.now().toString(36)}`;
    onUpdateK3s({ ...k3s, joinToken: nextToken });
    onNotify('K3s Cluster-Join-Token rotiert (Vorschau).');
  };

  const handleScaleWorkload = (id: string, delta: number) => {
    const updated = k3s.workloads.map((w) => {
      if (w.id !== id) return w;
      const next = Math.max(0, Math.min(16, w.replicas + delta));
      return {
        ...w,
        replicas: next,
        readyReplicas: next,
        status: (next === 0 ? 'Stopped' : 'Running') as K3sWorkload['status'],
      };
    });
    const wl = updated.find((w) => w.id === id);
    onUpdateK3s({ ...k3s, workloads: updated });
    if (wl) {
      onNotify(`Workload "${wl.name}" auf ${wl.replicas} Replicas skaliert.`);
    }
  };

  const handleRestartWorkload = async (wl: K3sWorkload) => {
    if (connectionMode === 'live-host') {
      try {
        const res = await executeLiveAction(adminToken, 'k3s_workload_action', {
          namespace: wl.namespace,
          name: wl.name,
          subAction: 'restart',
        });
        onNotify(res.message || `Rollout-Restart für ${wl.namespace}/${wl.name} ausgelöst.`);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'K3s Rollout-Restart fehlgeschlagen.');
        }
        return;
      }
    }
    onUpdateK3s({
      ...k3s,
      workloads: k3s.workloads.map((w) =>
        w.id === wl.id ? { ...w, age: 'Gerade neu gestartet', status: 'Running', readyReplicas: Math.max(1, w.replicas) } : w
      ),
    });
    if (connectionMode !== 'live-host') {
      onNotify(`Rollout-Neustart für ${wl.kind} "${wl.namespace}/${wl.name}" ausgelöst.`);
    }
  };

  const handleDeleteWorkload = async (wl: K3sWorkload) => {
    if (connectionMode === 'live-host') {
      try {
        const res = await executeLiveAction(adminToken, 'k3s_workload_action', {
          namespace: wl.namespace,
          name: wl.name,
          subAction: 'delete',
        });
        onNotify(res.message || `Workload ${wl.namespace}/${wl.name} gelöscht.`);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'K3s Workload-Löschung fehlgeschlagen.');
        }
        return;
      }
    }
    onUpdateK3s({
      ...k3s,
      workloads: k3s.workloads.filter((w) => w.id !== wl.id),
    });
    if (connectionMode !== 'live-host') {
      onNotify(`Workload "${wl.namespace}/${wl.name}" gelöscht (kubectl delete).`);
    }
  };

  const handleDeployWorkload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wlName.trim() || !wlImage.trim()) return;
    const cleanName = wlName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const targetNamespace = wlNamespace.trim() || 'apps';
    const targetReplicas = Math.max(1, wlReplicas);
    if (connectionMode === 'live-host') {
      try {
        const res = await executeLiveAction(adminToken, 'k3s_workload_action', {
          namespace: targetNamespace,
          name: cleanName,
          image: wlImage.trim(),
          replicas: targetReplicas,
          subAction: 'deploy',
        });
        onNotify(res.message || `K3s Deployment ${targetNamespace}/${cleanName} erstellt.`);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'K3s Deployment fehlgeschlagen.');
        }
        return;
      }
    }
    const created: K3sWorkload = {
      id: `k3s-wl-${Date.now()}`,
      name: cleanName,
      namespace: targetNamespace,
      kind: wlKind,
      image: wlImage.trim(),
      replicas: targetReplicas,
      readyReplicas: targetReplicas,
      ports: wlPorts.trim() || '80',
      ingressHost: wlIngress.trim() || undefined,
      storageClass: wlStorageClass || undefined,
      pvcSizeGb: wlStorageClass && wlPvcSizeGb > 0 ? wlPvcSizeGb : undefined,
      cpuMillicores: 60 * targetReplicas,
      memoryMb: 128 * targetReplicas,
      status: 'Running',
      age: 'Gerade erstellt',
    };
    onUpdateK3s({ ...k3s, workloads: [created, ...k3s.workloads] });
    setWlName('');
    onCloseDeployModal();
    setSubTab('workloads');
    if (connectionMode !== 'live-host') {
      onNotify(`K3s ${created.kind} "${created.namespace}/${created.name}" ausgerollt.`);
    }
  };

  const handleSetDefaultStorageClass = (scId: string) => {
    const updated = k3s.storageClasses.map((sc) => ({
      ...sc,
      isDefault: sc.id === scId,
    }));
    const target = updated.find((sc) => sc.id === scId);
    onUpdateK3s({ ...k3s, storageClasses: updated });
    if (target) {
      onNotify(`StorageClass "${target.name}" als Standard gesetzt.`);
    }
  };

  const handleToggleHelmChart = (chartId: string) => {
    const updated = k3s.helmCharts.map((c) =>
      c.id === chartId ? { ...c, installed: !c.installed } : c
    );
    const chart = updated.find((c) => c.id === chartId);
    onUpdateK3s({ ...k3s, helmCharts: updated });
    if (chart) {
      onNotify(
        chart.installed
          ? `Helm Chart "${chart.name}" (${chart.version}) in Namespace "${chart.namespace}" installiert.`
          : `Helm Chart "${chart.name}" deinstalliert.`
      );
    }
  };

  const applyPreset = (key: keyof typeof WORKLOAD_PRESETS) => {
    const p = WORKLOAD_PRESETS[key];
    setWlName(p.name);
    setWlNamespace(p.namespace);
    setWlKind(p.kind);
    setWlImage(p.image);
    setWlReplicas(p.replicas);
    setWlPorts(p.ports);
    setWlIngress(p.ingressHost);
    setWlStorageClass(p.storageClass);
    setWlPvcSizeGb(p.pvcSizeGb);
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="K3s Kubernetes-Cluster Studio"
        subtitle="Leichtgewichtiges Single-/Multi-Node Kubernetes auf Arch Linux mit ZFS/NFS StorageClasses, RBAC-Härtung & Kubeconfig-Export."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-k3s-cluster-audit-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — K3s Kubernetes-Cluster Auditbericht',
            `Version: ${k3s.k3sVersion} · Laufzeit: ${k3sRunning ? 'aktiv' : 'gestoppt'}`,
            `Nodes: ${readyNodes}/${k3s.nodes.length} Ready · Pods: ${totalPodsRunning}/${totalPodsCapacity}`,
            `Workloads: ${k3s.workloads.length} (${totalReplicas} Ready-Replicas) · Helm-Charts: ${installedCharts}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Cluster-Nodes',
            value: `${readyNodes}/${k3s.nodes.length}`,
            sublabel: k3s.k3sVersion,
            tone: readyNodes === k3s.nodes.length && k3sRunning ? 'ok' : 'warn',
          },
          {
            label: 'Laufende Pods',
            value: `${totalPodsRunning}/${totalPodsCapacity}`,
            sublabel: `${totalReplicas} Ready-Replicas`,
          },
          {
            label: 'Workloads & Helm',
            value: `${k3s.workloads.length}`,
            sublabel: `${installedCharts} Helm-Charts aktiv`,
          },
          {
            label: 'Runtime-Status',
            value: k3sRunning ? 'Aktiv' : 'Standby',
            sublabel: 'On-Demand k3s.service',
            tone: k3sRunning ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'k3s-tpl-workloads',
            title: 'Workloads & ZFS-Storage prüfen',
            description: 'Wechselt zur StorageClass-/PVC-Ansicht für OpenEBS-ZFS und NFS-RWX Volumes.',
            actionLabel: 'Storage & PVCs öffnen',
            onApply: () => {
              setSubTab('storage');
              onNotify('K3s StorageClasses & PVC-Übersicht geöffnet.');
            },
          },
          {
            id: 'k3s-tpl-kubeconfig',
            title: 'Kubeconfig & RBAC-Konfiguration exportieren',
            description: 'Öffnet den Konfigurationsbereich und lädt die aktuelle Kubeconfig sicher herunter.',
            actionLabel: 'Kubeconfig laden',
            onApply: () => {
              setSubTab('config');
              setConfigDocTab('kubeconfig');
              downloadFile('arctisos-k3s-kubeconfig.yaml', kubeconfigPreview);
            },
          },
          {
            id: 'k3s-tpl-join',
            title: 'Worker-Node Join-Befehl kopieren',
            description: 'Kopiert den signierten Agent-Beitrittsbefehl für einen weiteren Arch-Linux-Node.',
            actionLabel: 'Join-Befehl kopieren',
            onApply: () => copyText(joinCmd, 'K3s Agent Join-Befehl'),
          },
        ]}
        expertChecks={[
          {
            id: 'k3s-chk-nodes',
            title: 'Cluster-Nodes, Pods & Ressourcen prüfen',
            description: 'Prüft Node-Readiness und sämtliche System-/App-Pods über kubectl.',
            command: 'sudo k3s kubectl get nodes -o wide && sudo k3s kubectl get pods -A',
          },
          {
            id: 'k3s-chk-pvc',
            title: 'PersistentVolumeClaims & StorageClasses verifizieren',
            description: 'Kontrolliert gebundene ZFS-/NFS-Volumes auf Auslastung und Status.',
            command: 'sudo k3s kubectl get sc,pvc -A',
          },
          {
            id: 'k3s-chk-netpol',
            title: 'NetworkPolicies & RBAC-Bindungen prüfen',
            description: 'Validiert Namespace-Isolation und ClusterRoleBindings im Cluster.',
            command: 'sudo k3s kubectl get networkpolicy -A && sudo k3s kubectl get clusterrolebindings | head -n 20',
          },
          {
            id: 'k3s-chk-certs',
            title: 'K3s TLS-Zertifikatslaufzeiten prüfen',
            description: 'Kontrolliert Client-/Server-Zertifikate der K3s Control-Plane.',
            command: 'sudo k3s certificate check --output table',
          },
        ]}
      />
      {/* On-Demand K3s Runtime Control Banner */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Power
              className={`w-4 h-4 ${
                k3sRunning ? 'text-emerald-500' : 'text-slate-400'
              }`}
            />
            <span>
              K3s Kubernetes (k3s.service):{' '}
              <span
                className={
                  k3sRunning
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                {k3sRunning ? 'Aktiv' : 'Deaktiviert (On-Demand)'}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {k3sRunning
              ? 'K3s Control-Plane läuft aktiv. Zum Schonen von RAM/CPU kann der Cluster jederzeit gestoppt und aus dem Autostart entfernt werden.'
              : 'Standardmäßig ausgeschaltet, um RAM und CPU auf dem NAS zu schonen. Erst bei Bedarf aktivieren (installiert & startet K3s on-demand).'}
          </p>
        </div>
        {onToggleContainerRuntime && (
          <button
            type="button"
            disabled={runtimeToggleBusy}
            onClick={async () => {
              setRuntimeToggleBusy(true);
              try {
                await onToggleContainerRuntime('k3s', !k3sRunning);
              } finally {
                setRuntimeToggleBusy(false);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              k3sRunning
                ? 'border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'
                : 'text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {runtimeToggleBusy
              ? 'Wird umgeschaltet...'
              : k3sRunning
              ? 'K3s stoppen & deaktivieren'
              : 'K3s Cluster aktivieren'}
          </button>
        )}
      </section>

      {/* K3s KPI Strip (4 interactive tabs; Config/ISO script tab hidden on live-host) */}
      <div
        className={`grid gap-3 ${
          connectionMode === 'live-host'
            ? 'grid-cols-1 sm:grid-cols-3'
            : 'grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {[
          {
            key: 'cluster' as const,
            label: 'Cluster & Nodes',
            value: `${readyNodes} / ${k3s.nodes.length} Ready`,
            sub: `${k3s.k3sVersion} · ${k3s.flannelBackend}`,
            icon: Server,
          },
          {
            key: 'workloads' as const,
            label: 'Workloads & Pods',
            value: `${totalReplicas} Replicas`,
            sub: `${totalPodsRunning} / ${totalPodsCapacity} Pods aktiv`,
            icon: Layers,
          },
          {
            key: 'storage' as const,
            label: 'Storage & Helm',
            value: `${installedCharts} / ${k3s.helmCharts.length} Charts`,
            sub: `${k3s.storageClasses.length} StorageClasses (ZFS / NFS)`,
            icon: HardDrive,
          },
          ...(connectionMode !== 'live-host'
            ? [
                {
                  key: 'config' as const,
                  label: 'Config & kubeconfig',
                  value: `Port ${k3s.apiPort}`,
                  sub: k3s.autoInstallOnFirstBoot
                    ? 'ISO First-Boot aktiv'
                    : 'Manuelle Installation',
                  icon: FileCode2,
                },
              ]
            : []),
        ].map((card) => {
          const Icon = card.icon;
          const active = subTab === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setSubTab(card.key)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                active
                  ? 'bg-white dark:bg-[#0A0A0A] border-[#0067C0] dark:border-[#4CC2FF]'
                  : 'bg-white dark:bg-[#0A0A0A] border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{card.label}</span>
                <Icon
                  className={`w-4 h-4 ${
                    active ? 'text-[#0067C0] dark:text-[#4CC2FF]' : 'text-slate-400'
                  }`}
                />
              </div>
              <div className="mt-2 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {card.value}
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CLUSTER & NODES */}
      {subTab === 'cluster' && (
        <div className="space-y-5">
          {/* Cluster Control Plane Configuration */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  K3s Lightweight Kubernetes Control-Plane
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {connectionMode === 'live-host'
                    ? 'CNCF-zertifiziertes Kubernetes (containerd · Flannel · Traefik · kubectl & Helm)'
                    : 'CNCF-zertifiziertes Kubernetes (containerd · Flannel · Traefik · kubectl & Helm im Arch ISO integriert)'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={k3sRunning}
                    onChange={(e) => {
                      const next = e.target.checked;
                      if (connectionMode === 'live-host' && onToggleContainerRuntime) {
                        void onToggleContainerRuntime('k3s', next);
                      } else {
                        onUpdateK3s({ ...k3s, enabled: next });
                        onNotify(
                          next
                            ? 'K3s Kubernetes Support aktiviert.'
                            : 'K3s Kubernetes Support deaktiviert.'
                        );
                      }
                    }}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  <span className="font-medium">K3s aktiv</span>
                </label>
                {connectionMode !== 'live-host' && (
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={k3s.autoInstallOnFirstBoot}
                      onChange={(e) => {
                        onUpdateK3s({ ...k3s, autoInstallOnFirstBoot: e.target.checked });
                        onNotify(
                          e.target.checked
                            ? 'K3s First-Boot Auto-Install im Arch ISO aktiviert.'
                            : 'K3s First-Boot Auto-Install deaktiviert (manuell per arctis-install-k3s.sh).'
                        );
                      }}
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span className="font-medium">First-Boot Auto-Install im ISO</span>
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Cluster-Rolle
                </label>
                <select
                  value={k3s.role}
                  onChange={(e) =>
                    onUpdateK3s({ ...k3s, role: e.target.value as K3sClusterConfig['role'] })
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="server">Single-Server (SQLite)</option>
                  <option value="ha-embedded-etcd">HA Control-Plane (Embedded etcd)</option>
                  <option value="agent">Worker Agent (Join bestehender Cluster)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Flannel CNI Backend
                </label>
                <select
                  value={k3s.flannelBackend}
                  onChange={(e) =>
                    onUpdateK3s({
                      ...k3s,
                      flannelBackend: e.target.value as K3sClusterConfig['flannelBackend'],
                    })
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
                >
                  <option value="wireguard-native">wireguard-native (Verschlüsselt)</option>
                  <option value="vxlan">vxlan (Standard Overlay)</option>
                  <option value="host-gw">host-gw (L2 High-Throughput)</option>
                  <option value="none">none (Cilium / Calico extern)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  K3s Release Version
                </label>
                <input
                  type="text"
                  value={k3s.k3sVersion}
                  onChange={(e) => onUpdateK3s({ ...k3s, k3sVersion: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Node-IP &amp; API-Port
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={k3s.nodeIp}
                    onChange={(e) => onUpdateK3s({ ...k3s, nodeIp: e.target.value })}
                    className="flex-1 min-w-0 px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    value={k3s.apiPort}
                    onChange={(e) => onUpdateK3s({ ...k3s, apiPort: Number(e.target.value) || 6443 })}
                    className="w-20 px-2.5 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pod Cluster CIDR
                </label>
                <input
                  type="text"
                  value={k3s.clusterCidr}
                  onChange={(e) => onUpdateK3s({ ...k3s, clusterCidr: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Service CIDR
                </label>
                <input
                  type="text"
                  value={k3s.serviceCidr}
                  onChange={(e) => onUpdateK3s({ ...k3s, serviceCidr: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Local-Path Speicherpfad (NVMe/ZFS)
                </label>
                <input
                  type="text"
                  value={k3s.localPathBaseDir}
                  onChange={(e) => onUpdateK3s({ ...k3s, localPathBaseDir: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={k3s.traefikEnabled}
                  onChange={(e) => onUpdateK3s({ ...k3s, traefikEnabled: e.target.checked })}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Traefik Ingress Controller</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={k3s.servicelbEnabled}
                  onChange={(e) => onUpdateK3s({ ...k3s, servicelbEnabled: e.target.checked })}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Klipper ServiceLB</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={k3s.localPathProvisioner}
                  onChange={(e) =>
                    onUpdateK3s({ ...k3s, localPathProvisioner: e.target.checked })
                  }
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Rancher Local-Path Provisioner</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={k3s.zfsCsiEnabled}
                  onChange={(e) => onUpdateK3s({ ...k3s, zfsCsiEnabled: e.target.checked })}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>OpenEBS ZFS LocalPV CSI</span>
              </label>
            </div>
          </div>

          {/* Cluster Nodes Table */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Kubernetes Nodes (kubectl get nodes -o wide)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {readyNodes} von {k3s.nodes.length} Nodes bereit · {totalPodsRunning} laufende Pods
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRotateJoinToken}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Token rotieren
                </button>
                <button
                  type="button"
                  onClick={() => copyText(joinCmd, 'K3s Agent Join-Befehl')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Worker Join-Befehl kopieren
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.07] text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Node</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Rolle</th>
                    <th className="py-2.5 px-4 font-medium">IP-Adresse</th>
                    <th className="py-2.5 px-4 font-medium text-right">CPU / RAM</th>
                    <th className="py-2.5 px-4 font-medium text-right">Pods</th>
                    <th className="py-2.5 px-4 font-medium text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {k3s.nodes.map((node) => (
                    <tr
                      key={node.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {node.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {node.osImage} · {node.uptime}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono">
                        <span
                          className={
                            node.status === 'Ready'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-amber-600 dark:text-amber-400 font-semibold'
                          }
                        >
                          {node.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {node.role}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {node.ipAddress}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-700 dark:text-slate-200">
                        {node.cpuCores} vCPU · {node.ramGb} GiB
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-700 dark:text-slate-200">
                        {node.podsRunning} / {node.podsCapacity}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleNodeCordon(node.id)}
                            className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                          >
                            {node.status === 'Ready' ? 'Cordon' : 'Uncordon'}
                          </button>
                          {!node.role.includes('control-plane') && (
                            <button
                              type="button"
                              onClick={() => handleRemoveNode(node.id)}
                              title="Worker-Node entfernen"
                              className="p-1.5 text-slate-400 hover:text-red-500 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Worker Join Command + Quick Add */}
            <div className="p-4 border-t border-slate-100 dark:border-white/[0.07] space-y-3 bg-slate-50/50 dark:bg-[#070707]">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Externen Linux-Host oder KVM-VM als Worker-Node verbinden:
              </div>
              <pre className="p-3 bg-[#050505] text-slate-200 font-mono text-[11px] rounded-lg overflow-x-auto border border-white/[0.08]">
                {joinCmd}
              </pre>
              <form
                onSubmit={handleAddWorkerNode}
                className="grid grid-cols-2 md:grid-cols-5 gap-2 pt-1 text-xs"
              >
                <input
                  type="text"
                  value={newNodeName}
                  onChange={(e) => setNewNodeName(e.target.value)}
                  placeholder="Worker-Name (z. B. k3s-worker-02)"
                  className="px-3 py-2 font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg"
                />
                <input
                  type="text"
                  value={newNodeIp}
                  onChange={(e) => setNewNodeIp(e.target.value)}
                  placeholder="IPv4"
                  className="px-3 py-2 font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg"
                />
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={newNodeCores}
                  onChange={(e) => setNewNodeCores(Number(e.target.value))}
                  className="px-3 py-2 font-mono tabular-nums bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg"
                  title="CPU Kerne"
                />
                <input
                  type="number"
                  min={1}
                  max={256}
                  value={newNodeRam}
                  onChange={(e) => setNewNodeRam(Number(e.target.value))}
                  className="px-3 py-2 font-mono tabular-nums bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg"
                  title="RAM (GiB)"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Node erfassen
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WORKLOADS & PODS */}
      {subTab === 'workloads' && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Workloads, Images oder Ingress suchen..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#121212] border border-slate-200 dark:border-white/[0.12] rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#121212] rounded-lg">
              {namespaces.map((ns) => (
                <button
                  key={ns}
                  type="button"
                  onClick={() => setNsFilter(ns)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    nsFilter === ns
                      ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF]'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {ns === 'all' ? 'Alle Namespaces' : ns}
                </button>
              ))}
            </div>
          </div>

          {filteredWorkloads.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Keine Kubernetes Workloads für den aktuellen Filter gefunden.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.07] text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Workload &amp; Image</th>
                    <th className="py-2.5 px-4 font-medium">Namespace · Typ</th>
                    <th className="py-2.5 px-4 font-medium">Replicas</th>
                    <th className="py-2.5 px-4 font-medium">Storage / Ingress</th>
                    <th className="py-2.5 px-4 font-medium text-right">CPU / RAM</th>
                    <th className="py-2.5 px-4 font-medium text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {filteredWorkloads.map((wl) => (
                    <tr
                      key={wl.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {wl.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate max-w-[260px]">
                          {wl.image}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {wl.namespace} · {wl.kind}
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                          <button
                            type="button"
                            onClick={() => handleScaleWorkload(wl.id, -1)}
                            title="Replica reduzieren"
                            className="p-1 rounded border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span
                            className={`min-w-[38px] text-center font-semibold ${
                              wl.readyReplicas > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {wl.readyReplicas}/{wl.replicas}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleScaleWorkload(wl.id, 1)}
                            title="Replica erhöhen"
                            className="p-1 rounded border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        <div>{wl.ingressHost ? `https://${wl.ingressHost}` : `Port ${wl.ports}`}</div>
                        {wl.storageClass && (
                          <div className="text-slate-500">
                            PVC: {wl.pvcSizeGb ? `${wl.pvcSizeGb} GiB · ` : ''}
                            {wl.storageClass}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-700 dark:text-slate-200">
                        {wl.cpuMillicores}m · {wl.memoryMb} MiB
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setYamlWorkload(wl)}
                            title="Kubernetes YAML anzeigen"
                            className="p-1.5 text-slate-500 hover:text-[#0067C0] dark:hover:text-[#4CC2FF]"
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRestartWorkload(wl)}
                            title="Rollout Restart"
                            className="p-1.5 text-slate-500 hover:text-emerald-500"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteWorkload(wl)}
                            title="Workload löschen"
                            className="p-1.5 text-slate-500 hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STORAGECLASSES & HELM CHARTS */}
      {subTab === 'storage' && (
        <div className="space-y-5">
          {/* StorageClasses */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Kubernetes StorageClasses (OpenZFS CSI · Local-Path · NFS RWX)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Persistente Volumes direkt auf deinen ArctisOS ZFS-Datasets oder NFS-Exports
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.07] text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Name</th>
                    <th className="py-2.5 px-4 font-medium">CSI Provisioner</th>
                    <th className="py-2.5 px-4 font-medium">NAS Speicher-Ziel</th>
                    <th className="py-2.5 px-4 font-medium">Policy</th>
                    <th className="py-2.5 px-4 font-medium text-right">PVCs</th>
                    <th className="py-2.5 px-4 font-medium text-right">Standard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {k3s.storageClasses.map((sc) => (
                    <tr key={sc.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white">
                        {sc.name}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {sc.provisioner}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {sc.backingPool}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">
                        {sc.reclaimPolicy} · {sc.volumeBindingMode}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-700 dark:text-slate-200">
                        {sc.pvcCount}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {sc.isDefault ? (
                          <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                            Standard
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetDefaultStorageClass(sc.id)}
                            className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                          >
                            Als Standard
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Helm Add-on Catalog */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Helm 3 Cluster Add-ons
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                helm &amp; kubectl werden direkt im Arch Linux ISO mitinstalliert
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {k3s.helmCharts.map((chart) => (
                <div
                  key={chart.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      <Package className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {chart.name}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-slate-500">{chart.version}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-slate-500">ns: {chart.namespace}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {chart.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `helm repo add ${chart.name} ${chart.repo} && helm upgrade --install ${chart.name} ${chart.name}/${chart.name} -n ${chart.namespace} --create-namespace`,
                          `Helm Befehl (${chart.name})`
                        )
                      }
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                    >
                      CLI kopieren
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleHelmChart(chart.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        chart.installed
                          ? 'border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                          : 'bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white'
                      }`}
                    >
                      {chart.installed ? 'Deinstallieren' : 'Installieren'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CONFIG, INSTALLER & KUBECONFIG (Mockup/Preview only) */}
      {connectionMode !== 'live-host' && subTab === 'config' && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#121212] rounded-lg">
              {[
                { key: 'config' as const, label: '/etc/rancher/k3s/config.yaml' },
                { key: 'install' as const, label: 'arctis-install-k3s.sh' },
                { key: 'kubeconfig' as const, label: 'kubeconfig (k3s.yaml)' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setConfigDocTab(t.key)}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap ${
                    configDocTab === t.key
                      ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF]'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  copyText(
                    configDocTab === 'config'
                      ? configYaml
                      : configDocTab === 'install'
                      ? installScript
                      : kubeconfigPreview,
                    configDocTab === 'config'
                      ? 'config.yaml'
                      : configDocTab === 'install'
                      ? 'arctis-install-k3s.sh'
                      : 'kubeconfig'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <Copy className="w-3.5 h-3.5" />
                Kopieren
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    configDocTab === 'config'
                      ? 'k3s-config.yaml'
                      : configDocTab === 'install'
                      ? 'arctis-install-k3s.sh'
                      : 'arctis-k3s-kubeconfig.yaml',
                    configDocTab === 'config'
                      ? configYaml
                      : configDocTab === 'install'
                      ? installScript
                      : kubeconfigPreview
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Exportieren
              </button>
            </div>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-3">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                Alle Dateien werden automatisch beim Export im Arch ISO Studio unter{' '}
                <code className="font-mono text-slate-700 dark:text-slate-200">
                  /etc/rancher/k3s/config.yaml
                </code>{' '}
                und{' '}
                <code className="font-mono text-slate-700 dark:text-slate-200">
                  /usr/local/bin/arctis-install-k3s.sh
                </code>{' '}
                eingebunden.
              </span>
            </div>
            <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-auto border border-white/[0.08] max-h-[460px]">
              {configDocTab === 'config'
                ? configYaml
                : configDocTab === 'install'
                ? installScript
                : kubeconfigPreview}
            </pre>
          </div>
        </div>
      )}

      {/* Modal: Deploy New K3s Workload */}
      {showDeployModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Neues K3s Kubernetes Workload ausrollen
              </h3>
              <button
                type="button"
                onClick={onCloseDeployModal}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-3 text-xs">
              <span className="text-slate-500">Vorlagen:</span>
              <button
                type="button"
                onClick={() => applyPreset('nginx')}
                className="px-2.5 py-1 border border-slate-200 dark:border-white/[0.12] rounded-md hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Nginx + Traefik
              </button>
              <button
                type="button"
                onClick={() => applyPreset('redis')}
                className="px-2.5 py-1 border border-slate-200 dark:border-white/[0.12] rounded-md hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Redis StatefulSet (ZFS)
              </button>
              <button
                type="button"
                onClick={() => applyPreset('immich')}
                className="px-2.5 py-1 border border-slate-200 dark:border-white/[0.12] rounded-md hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Immich (NFS RWX)
              </button>
            </div>

            <form onSubmit={handleDeployWorkload} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Workload-Name
                  </label>
                  <input
                    type="text"
                    required
                    value={wlName}
                    onChange={(e) => setWlName(e.target.value)}
                    placeholder="z. B. paperless-k8s"
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Namespace
                  </label>
                  <input
                    type="text"
                    required
                    value={wlNamespace}
                    onChange={(e) => setWlNamespace(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Typ
                  </label>
                  <select
                    value={wlKind}
                    onChange={(e) => setWlKind(e.target.value as K3sWorkload['kind'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="Deployment">Deployment</option>
                    <option value="StatefulSet">StatefulSet</option>
                    <option value="DaemonSet">DaemonSet</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Replicas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={wlReplicas}
                    onChange={(e) => setWlReplicas(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Container-Port
                  </label>
                  <input
                    type="text"
                    value={wlPorts}
                    onChange={(e) => setWlPorts(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Container Image
                </label>
                <input
                  type="text"
                  required
                  value={wlImage}
                  onChange={(e) => setWlImage(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    StorageClass (PVC optional)
                  </label>
                  <select
                    value={wlStorageClass}
                    onChange={(e) => setWlStorageClass(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="">Kein PersistentVolume</option>
                    {k3s.storageClasses.map((sc) => (
                      <option key={sc.id} value={sc.name}>
                        {sc.name} ({sc.provisioner})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    PVC Größe (GiB)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={8000}
                    value={wlPvcSizeGb}
                    onChange={(e) => setWlPvcSizeGb(Number(e.target.value))}
                    disabled={!wlStorageClass}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg disabled:opacity-40"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Traefik Ingress Host (optional)
                </label>
                <input
                  type="text"
                  value={wlIngress}
                  onChange={(e) => setWlIngress(e.target.value)}
                  placeholder="z. B. app.arctis.local"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onCloseDeployModal}
                  className="px-4 py-2 text-slate-500"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
                >
                  kubectl apply starten
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Workload Kubernetes YAML Preview */}
      {yamlWorkload && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-2xl w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                kubectl get {yamlWorkload.kind.toLowerCase()} {yamlWorkload.name} -n{' '}
                {yamlWorkload.namespace} -o yaml
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyText(generateK3sWorkloadYaml(yamlWorkload), `${yamlWorkload.name}.yaml`)
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-white/[0.12] rounded-md"
                >
                  <Copy className="w-3 h-3" />
                  Kopieren
                </button>
                <button
                  type="button"
                  onClick={() => setYamlWorkload(null)}
                  className="p-1 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <pre className="mt-4 p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-auto border border-white/[0.1] max-h-[440px]">
              {generateK3sWorkloadYaml(yamlWorkload)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
