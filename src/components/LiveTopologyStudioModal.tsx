import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Pin,
  ShieldCheck,
  ArrowRight,
  GitBranch,
  Layers,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { NasState, NavSectionId } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  TOPOLOGY_LAYER_META,
  TopologyLayerId,
  TopologyNode,
  buildLiveTopologyEvidenceReport,
  buildLiveTopologyGraph,
  computeTopologyImpact,
  filterTopologyGraph,
} from '../utils/liveTopologyEngine';
import {
  LiveTopologyStatusResponse,
  fetchLiveTopologyStatus,
  runLiveTopologyAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

export interface LiveTopologyStudioModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: string;
  adminToken: string | null;
  onNavigate?: (section: NavSectionId) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const LAYERS: TopologyLayerId[] = ['hardware', 'storage', 'network', 'workload'];
const COLUMN_X: Record<TopologyLayerId, number> = {
  hardware: 32,
  storage: 304,
  network: 576,
  workload: 848,
};
const NODE_W = 236;
const NODE_H = 66;

export const LiveTopologyStudioModal: React.FC<LiveTopologyStudioModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNavigate,
  onNotify,
}) => {
  const [layerFilter, setLayerFilter] = useState<'all' | TopologyLayerId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [pinNote, setPinNote] = useState('Produktiver Kernpfad');
  const [liveStatus, setLiveStatus] = useState<LiveTopologyStatusResponse | null>(null);
  const [localPins, setLocalPins] = useState<Array<{ nodeId: string; layer: string; note: string }>>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fullGraph = useMemo(() => buildLiveTopologyGraph(nasState), [nasState]);
  const visibleGraph = useMemo(
    () => filterTopologyGraph(fullGraph, layerFilter, searchQuery),
    [fullGraph, layerFilter, searchQuery]
  );

  const effectiveSelectedId = useMemo(() => {
    if (selectedNodeId && visibleGraph.nodes.some((n) => n.id === selectedNodeId)) {
      return selectedNodeId;
    }
    const defaultPool = visibleGraph.nodes.find((n) => n.layer === 'storage');
    return defaultPool?.id || visibleGraph.nodes[0]?.id || '';
  }, [selectedNodeId, visibleGraph.nodes]);

  const selectedNode = useMemo(
    () => visibleGraph.nodes.find((n) => n.id === effectiveSelectedId) || null,
    [visibleGraph.nodes, effectiveSelectedId]
  );

  const impact = useMemo(
    () => (effectiveSelectedId ? computeTopologyImpact(fullGraph, effectiveSelectedId) : null),
    [fullGraph, effectiveSelectedId]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveTopologyStatus(adminToken)
      .then((res) => {
        if (active && res?.ok) setLiveStatus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    LAYERS.forEach((layer) => {
      const colNodes = visibleGraph.nodes.filter((n) => n.layer === layer);
      const startY = 66;
      const gapY = 16;
      colNodes.forEach((node, idx) => {
        map.set(node.id, {
          x: COLUMN_X[layer],
          y: startY + idx * (NODE_H + gapY),
        });
      });
    });
    return map;
  }, [visibleGraph.nodes]);

  const svgHeight = useMemo(() => {
    const maxPerCol = LAYERS.reduce(
      (max, l) => Math.max(max, visibleGraph.nodes.filter((n) => n.layer === l).length),
      1
    );
    return Math.max(420, 96 + maxPerCol * (NODE_H + 16));
  }, [visibleGraph.nodes]);

  if (!open) return null;

  const isPinned = (nodeId: string) =>
    localPins.some((p) => p.nodeId === nodeId) ||
    Boolean(liveStatus?.pins.some((p) => p.nodeId === nodeId));

  const handlePinNode = async (node: TopologyNode) => {
    setBusyAction('pin');
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveTopologyAction(adminToken, {
          action: 'save_topology_pin',
          nodeId: node.id,
          layer: node.layer,
          note: pinNote,
        });
        const msg = String(res?.message || `Knoten ${node.label} markiert.`);
        setFeedback(msg);
        onNotify?.(msg, 'success');
        const refreshed = await fetchLiveTopologyStatus(adminToken);
        if (refreshed?.ok) setLiveStatus(refreshed);
      } else {
        setLocalPins((prev) => [
          { nodeId: node.id, layer: node.layer, note: pinNote || 'Beobachteter Knoten' },
          ...prev.filter((p) => p.nodeId !== node.id),
        ]);
        const msg = `Knoten „${node.label}“ lokal in der Topologie markiert.`;
        setFeedback(msg);
        onNotify?.(msg, 'info');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Markierung fehlgeschlagen.';
      setFeedback(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTraceImpactAndArchive = async () => {
    setBusyAction('archive');
    setFeedback(null);
    try {
      const report = buildLiveTopologyEvidenceReport(
        nasState.hostname,
        fullGraph,
        effectiveSelectedId || undefined
      );
      if (connectionMode === 'live-host' && adminToken && selectedNode) {
        await runLiveTopologyAction(adminToken, {
          action: 'trace_impact',
          nodeId: selectedNode.id,
          layer: selectedNode.layer,
          impactedCount: impact?.impactedNodeIds.length ?? 1,
        });
      }
      appendEvidenceRecord({
        kind: 'live-topology',
        title: `Interaktive Live-Topologie (${selectedNode ? selectedNode.label : 'Gesamtansicht'})`,
        hostname: nasState.hostname,
        filename: `arctisos-live-topology-${nasState.hostname}.txt`,
        summary: `${fullGraph.nodes.length} Knoten · ${fullGraph.edges.length} Abhängigkeiten · SHA-256 verifiziert`,
        contentText: report.text,
      });
      const msg = `Topologie-Nachweis mit SHA-256 ${report.sha256.slice(0, 14)}… im Tresor archiviert.`;
      setFeedback(msg);
      onNotify?.(msg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Archivierung fehlgeschlagen.';
      setFeedback(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleJumpToStudio = (node: TopologyNode) => {
    onClose();
    if (node.launchEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(node.launchEvent));
      return;
    }
    onNavigate?.(node.targetSection);
  };

  const healthColor = (h: TopologyNode['health']) =>
    h === 'critical' ? '#DC2626' : h === 'warn' ? '#D97706' : '#16A34A';

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Interaktive Live-Topologie"
    >
      <div className="w-full max-w-[1360px] max-h-[92vh] flex flex-col rounded-xl bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-slate-100 overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#09090B]">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight">
              Interaktive Live-Topologie — Speicher, Netzwerk &amp; Workloads
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} ·{' '}
              {fullGraph.nodes.length} Knoten · {fullGraph.edges.length} Verbindungen
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTraceImpactAndArchive}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 transition-opacity duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <ShieldCheck className="w-4 h-4" />
              SHA-256 Nachweis archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* v3.19.0 & v3.20.0 Embedded Operational Controls Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#060608] text-xs">
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Eingebettete Direktsteuerung:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { label: 'Snapshot-Diff & Dateisuche', eventName: 'arctis:open-snapshot-diff' },
              { label: 'Wartungs-Autopilot (22:00–06:30)', eventName: 'arctis:open-maintenance-autopilot' },
              { label: 'Energie, Spindown & PV', eventName: 'arctis:open-energy-pv' },
              { label: 'WireGuard-Mesh Flotte', eventName: 'arctis:open-fleet-mesh' },
              { label: 'NVMe, PCIe & ZFS-ARC', eventName: 'arctis:open-hw-nvme-zfs' },
              { label: 'Lokale Volltextsuche', eventName: 'arctis:open-local-search' },
              { label: 'Familien-Kontingente', eventName: 'arctis:open-family-quotas' },
              { label: 'Live-Zeitstrahl', eventName: 'arctis:open-activity-timeline' },
              { label: 'Kapazitäts- & RAID-Planer', eventName: 'arctis:open-capacity-raid-planner' },
              { label: 'GPU & Passthrough', eventName: 'arctis:open-gpu-passthrough' },
              { label: 'Compose & Auto-TLS', eventName: 'arctis:open-compose-proxy-tls' },
              { label: 'Dual-NAS Failover', eventName: 'arctis:open-dual-nas-failover' },
              { label: 'Webhook-Router', eventName: 'arctis:open-webhook-router' },
              { label: 'Sicherheits-Härtung', eventName: 'arctis:open-security-hardening' },
              { label: '3-2-1 Air-Gap-Tresor', eventName: 'arctis:open-airgap-vault' },
              { label: 'Disk-Tausch & Migration', eventName: 'arctis:open-disk-migration' },
              { label: 'Performance-Engpass', eventName: 'arctis:open-live-perf' },
              { label: 'Foto- & OCR-Pipeline', eventName: 'arctis:open-local-media-ocr' },
              { label: 'ZFS-TPM2 & Key-Escrow', eventName: 'arctis:open-zfs-tpm-keyescrow' },
              { label: 'Client-Backup-Hub', eventName: 'arctis:open-client-backup-hub' },
              { label: 'Heimnetz-DNS & Adblock', eventName: 'arctis:open-lan-dns-adblock' },
              { label: 'OCI-Registry & Cache', eventName: 'arctis:open-local-registry-mirror' },
              { label: 'KVM-Cloud-Init-Labor', eventName: 'arctis:open-kvm-cloudinit-sandbox' },
              { label: 'Bare-Metal-PXE & Burn-In', eventName: 'arctis:open-pxe-baremetal' },
              { label: 'NVR & Frigate-Studio', eventName: 'arctis:open-nvr-frigate' },
              { label: 'Smart-Home & Matter', eventName: 'arctis:open-smarthome-gateway' },
              { label: 'Lokale Edge-KI-Konsole', eventName: 'arctis:open-edge-ai-console' },
              { label: 'Tiling & Shortcut-HUD', eventName: 'arctis:open-shortcut-hud' },
            ].map((ctl) => (
              <button
                key={ctl.eventName}
                type="button"
                onClick={() => {
                  onClose();
                  window.dispatchEvent(new CustomEvent(ctl.eventName));
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500/60 transition-colors whitespace-nowrap"
              >
                {ctl.label}
              </button>
            ))}
          </div>
        </div>

        {/* Toolbar: Segmented Layer Filter + Live Search + Zoom */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#070709]">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111114] border border-slate-200/80 dark:border-white/[0.06]">
            {(
              [
                { id: 'all', label: 'Alle Ebenen' },
                { id: 'hardware', label: 'Hardware' },
                { id: 'storage', label: 'Speicher' },
                { id: 'network', label: 'Netzwerk' },
                { id: 'workload', label: 'VMs & Container' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLayerFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  layerFilter === tab.id
                    ? 'bg-white dark:bg-white text-slate-900 dark:text-black'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Knoten filtern (z. B. tank, wg0, vm)..."
                aria-label="Topologie-Knoten filtern"
                className="w-56 sm:w-64 pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#0D0D10] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              />
            </div>

            <div className="flex items-center gap-1 border border-slate-200 dark:border-white/[0.12] rounded-lg p-1 bg-slate-50 dark:bg-[#0D0D10]">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(75, z - 10))}
                aria-label="Verkleinern"
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-white/[0.08] text-slate-600 dark:text-slate-300"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {zoomPct}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(125, z + 10))}
                aria-label="Vergrößern"
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-white/[0.08] text-slate-600 dark:text-slate-300"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomPct(100);
                  setLayerFilter('all');
                  setSearchQuery('');
                }}
                aria-label="Ansicht zurücksetzen"
                className="p-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-white/[0.08] text-slate-600 dark:text-slate-300"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Body: Left Interactive SVG Graph + Right Node Inspector */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_340px] overflow-hidden">
          {/* Interactive SVG Canvas */}
          <div className="overflow-auto bg-slate-50 dark:bg-[#000000] p-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/[0.09]">
            {visibleGraph.nodes.length === 0 ? (
              <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center gap-3 p-6">
                <Layers className="w-8 h-8 text-slate-400" />
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Keine Topologie-Knoten für „{searchQuery}“ gefunden.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Setze den Ebenen-Filter oder den Suchbegriff zurück, um alle Speicher-, Netz- und Workload-Pfade anzuzeigen.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setLayerFilter('all');
                    setSearchQuery('');
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-white/[0.16] text-xs font-medium text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  Filter zurücksetzen
                </button>
              </div>
            ) : (
              <div
                style={{
                  transform: `scale(${zoomPct / 100})`,
                  transformOrigin: 'top left',
                }}
                className="transition-transform duration-150"
              >
                <svg
                  viewBox={`0 0 1120 ${svgHeight}`}
                  className="w-full min-w-[960px] h-auto select-none"
                  role="img"
                  aria-label="Interaktive System-Topologie von Laufwerken über Pools und Netzwerke zu VMs"
                >
                  {/* Column Headers */}
                  {LAYERS.map((layer) => {
                    const meta = TOPOLOGY_LAYER_META[layer];
                    const x = COLUMN_X[layer];
                    const count = visibleGraph.nodes.filter((n) => n.layer === layer).length;
                    return (
                      <g key={`hdr-${layer}`}>
                        <text
                          x={x}
                          y={24}
                          className="fill-slate-900 dark:fill-white text-[13px] font-semibold"
                        >
                          {meta.title}
                        </text>
                        <text
                          x={x}
                          y={42}
                          className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono"
                        >
                          {meta.subtitle} · {count}
                        </text>
                        <line
                          x1={x}
                          y1={52}
                          x2={x + NODE_W}
                          y2={52}
                          stroke="currentColor"
                          className="text-slate-200 dark:text-white/10"
                          strokeWidth="1"
                        />
                      </g>
                    );
                  })}

                  {/* Dependency Edges */}
                  {visibleGraph.edges.map((edge) => {
                    const fromPos = nodePositions.get(edge.fromId);
                    const toPos = nodePositions.get(edge.toId);
                    if (!fromPos || !toPos) return null;
                    const x1 = fromPos.x + NODE_W;
                    const y1 = fromPos.y + NODE_H / 2;
                    const x2 = toPos.x;
                    const y2 = toPos.y + NODE_H / 2;
                    const midX = (x1 + x2) / 2;
                    const isHighlighted = impact
                      ? impact.impactedEdgeIds.includes(edge.id)
                      : true;
                    return (
                      <path
                        key={edge.id}
                        d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke={isHighlighted ? '#38BDF8' : '#64748B'}
                        strokeWidth={isHighlighted ? 2 : 1.1}
                        strokeOpacity={isHighlighted ? 0.9 : 0.18}
                      />
                    );
                  })}

                  {/* Interactive Nodes */}
                  {visibleGraph.nodes.map((node) => {
                    const pos = nodePositions.get(node.id);
                    if (!pos) return null;
                    const isSelected = node.id === effectiveSelectedId;
                    const isImpacted = impact
                      ? impact.impactedNodeIds.includes(node.id)
                      : true;
                    const pinned = isPinned(node.id);

                    return (
                      <g
                        key={node.id}
                        transform={`translate(${pos.x}, ${pos.y})`}
                        onClick={() => setSelectedNodeId(node.id)}
                        className="cursor-pointer"
                        opacity={isImpacted ? 1 : 0.35}
                      >
                        <rect
                          width={NODE_W}
                          height={NODE_H}
                          rx={8}
                          className={
                            isSelected
                              ? 'fill-sky-500/10 dark:fill-white/[0.08]'
                              : 'fill-white dark:fill-[#0B0B0D]'
                          }
                          stroke={isSelected ? '#38BDF8' : 'rgba(148,163,184,0.28)'}
                          strokeWidth={isSelected ? 1.8 : 1}
                        />
                        <text
                          x={14}
                          y={25}
                          className="fill-slate-900 dark:fill-white text-[13px] font-semibold"
                        >
                          {node.label.slice(0, 22)}
                          {pinned ? ' ★' : ''}
                        </text>
                        <text
                          x={14}
                          y={43}
                          className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono"
                        >
                          {node.subtitle.slice(0, 30)}
                        </text>
                        <text
                          x={14}
                          y={57}
                          fill={healthColor(node.health)}
                          className="text-[10px] font-mono font-medium"
                        >
                          {node.statusLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          {/* Right Inspector Pane */}
          <aside className="overflow-y-auto p-5 bg-white dark:bg-[#09090B] space-y-5">
            {selectedNode ? (
              <>
                <div className="space-y-1 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{TOPOLOGY_LAYER_META[selectedNode.layer].title}</span>
                    <span
                      className="font-mono font-semibold"
                      style={{ color: healthColor(selectedNode.health) }}
                    >
                      {selectedNode.statusLabel}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {selectedNode.label}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {selectedNode.subtitle}
                  </p>
                </div>

                {/* Live Node Metrics */}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Knoten-Telemetrie
                  </h4>
                  <dl className="divide-y divide-slate-100 dark:divide-white/[0.06] border-y border-slate-200 dark:border-white/[0.08]">
                    {selectedNode.metrics.map((m) => (
                      <div key={m.key} className="flex items-center justify-between gap-3 py-2 text-xs">
                        <dt className="text-slate-500 dark:text-slate-400">{m.key}</dt>
                        <dd className="font-mono tabular-nums text-slate-900 dark:text-white text-right truncate">
                          {m.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                {/* Impact Path Summary */}
                {impact && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <GitBranch className="w-3.5 h-3.5 text-sky-500" />
                      <span>Auswirkungskette (Impact-Trace)</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Upstream: {impact.upstreamIds.length} · Downstream: {impact.downstreamIds.length}
                    </p>
                    <div className="space-y-1.5 text-xs">
                      {impact.downstreamIds.length > 0 ? (
                        impact.downstreamIds.slice(0, 6).map((id) => {
                          const target = fullGraph.nodes.find((n) => n.id === id);
                          if (!target) return null;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setSelectedNodeId(id)}
                              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] hover:border-sky-500/60 text-left transition-colors"
                            >
                              <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                {target.label}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400 shrink-0 ml-2">
                                {target.statusLabel}
                              </span>
                            </button>
                          );
                        })
                      ) : (
                        <p className="text-xs text-slate-400">
                          Endknoten — keine nachgelagerten Workloads abhängig.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Pin Node + Action Controls */}
                <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Notiz für Markierung
                    <input
                      type="text"
                      value={pinNote}
                      onChange={(e) => setPinNote(e.target.value)}
                      maxLength={120}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#0E0E11] text-xs text-slate-900 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      onClick={() => handlePinNode(selectedNode)}
                      disabled={busyAction !== null}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                    >
                      <Pin className="w-3.5 h-3.5" />
                      {isPinned(selectedNode.id) ? 'Markierung aktualisieren' : 'Knoten anpinnen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJumpToStudio(selectedNode)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap"
                    >
                      <span>Passendes Studio öffnen</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const evMap: Record<TopologyNode['layer'], string> = {
                          hardware: 'arctis:open-energy-pv',
                          storage: 'arctis:open-snapshot-diff',
                          network: 'arctis:open-fleet-mesh',
                          workload: 'arctis:open-maintenance-autopilot',
                        };
                        onClose();
                        window.dispatchEvent(new CustomEvent(evMap[selectedNode.layer]));
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#111115] text-slate-900 dark:text-white text-xs font-medium hover:border-sky-500/60 whitespace-nowrap"
                    >
                      <span>
                        {selectedNode.layer === 'hardware'
                          ? 'Energie & Spindown für Laufwerk'
                          : selectedNode.layer === 'storage'
                            ? 'Snapshot-Diff & Dateisuche öffnen'
                            : selectedNode.layer === 'network'
                              ? 'WireGuard-Mesh & Flotten-Update'
                              : 'Wartungs-Autopilot & Ruhezeiten'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const evMapV320: Record<TopologyNode['layer'], string> = {
                          hardware: 'arctis:open-hw-nvme-zfs',
                          storage: 'arctis:open-family-quotas',
                          network: 'arctis:open-local-search',
                          workload: 'arctis:open-activity-timeline',
                        };
                        onClose();
                        window.dispatchEvent(new CustomEvent(evMapV320[selectedNode.layer]));
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#111115] text-slate-900 dark:text-white text-xs font-medium hover:border-sky-500/60 whitespace-nowrap"
                    >
                      <span>
                        {selectedNode.layer === 'hardware'
                          ? 'NVMe-Wear, PCIe & ZFS-ARC prüfen'
                          : selectedNode.layer === 'storage'
                            ? 'Familien- & Team-Kontingente öffnen'
                            : selectedNode.layer === 'network'
                              ? 'Lokale Volltextsuche öffnen'
                              : 'Live-Aktivitäts-Zeitstrahl öffnen'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const evMapV321: Record<TopologyNode['layer'], string> = {
                          hardware: 'arctis:open-gpu-passthrough',
                          storage: 'arctis:open-capacity-raid-planner',
                          network: 'arctis:open-dual-nas-failover',
                          workload: 'arctis:open-compose-proxy-tls',
                        };
                        onClose();
                        window.dispatchEvent(new CustomEvent(evMapV321[selectedNode.layer]));
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#111115] text-slate-900 dark:text-white text-xs font-medium hover:border-sky-500/60 whitespace-nowrap"
                    >
                      <span>
                        {selectedNode.layer === 'hardware'
                          ? 'GPU-Transcoding & Passthrough'
                          : selectedNode.layer === 'storage'
                            ? 'Kapazitäts- & RAID-Ausbau planen'
                            : selectedNode.layer === 'network'
                              ? 'Dual-NAS Failover & Quorum'
                              : 'Compose & Reverse-Proxy Auto-TLS'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const evMapV322: Record<TopologyNode['layer'], string> = {
                          hardware: 'arctis:open-disk-migration',
                          storage: 'arctis:open-airgap-vault',
                          network: 'arctis:open-live-perf',
                          workload: 'arctis:open-security-hardening',
                        };
                        onClose();
                        window.dispatchEvent(new CustomEvent(evMapV322[selectedNode.layer]));
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#111115] text-slate-900 dark:text-white text-xs font-medium hover:border-sky-500/60 whitespace-nowrap"
                    >
                      <span>
                        {selectedNode.layer === 'hardware'
                          ? 'Disk-Tausch & Migration starten'
                          : selectedNode.layer === 'storage'
                            ? '3-2-1 Air-Gap-Tresor öffnen'
                            : selectedNode.layer === 'network'
                              ? 'Netzwerk- & Performance-Engpass'
                              : 'Sicherheits-Härtungs-Wächter'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const evMapV323: Record<TopologyNode['layer'], string> = {
                          hardware: 'arctis:open-zfs-tpm-keyescrow',
                          storage: 'arctis:open-client-backup-hub',
                          network: 'arctis:open-lan-dns-adblock',
                          workload: 'arctis:open-kvm-cloudinit-sandbox',
                        };
                        onClose();
                        window.dispatchEvent(new CustomEvent(evMapV323[selectedNode.layer]));
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#111115] text-slate-900 dark:text-white text-xs font-medium hover:border-sky-500/60 whitespace-nowrap"
                    >
                      <span>
                        {selectedNode.layer === 'hardware'
                          ? 'ZFS-TPM2 & Key-Escrow prüfen'
                          : selectedNode.layer === 'storage'
                            ? 'Client-Backup-Zentrale öffnen'
                            : selectedNode.layer === 'network'
                              ? 'Heimnetz-DNS & Ad-Blocker'
                              : 'KVM-Cloud-Init-Labor öffnen'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {feedback && (
                  <div className="flex items-start gap-2 p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-xs text-slate-700 dark:text-slate-200">
                    {feedback.toLowerCase().includes('fehl') ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    )}
                    <span>{feedback}</span>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Wähle einen Knoten in der Topologie aus, um Telemetrie und Auswirkungsketten anzuzeigen.
              </p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
