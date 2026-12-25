import React, { useEffect, useMemo, useState } from 'react';
import { Network, Rocket, ShieldCheck, X, Plus } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_FLEET_MESH_PEERS,
  FleetMeshPeer,
  buildFleetMeshEvidenceReport,
  evaluateFleetMeshHealth,
  generateFleetMeshRolloutScript,
} from '../utils/fleetMeshRolloutEngine';
import { fetchLiveFleetMeshStatus, runLiveFleetMeshAction } from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface FleetMeshRolloutModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const FleetMeshRolloutModal: React.FC<FleetMeshRolloutModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [peers, setPeers] = useState<FleetMeshPeer[]>(DEFAULT_FLEET_MESH_PEERS);
  const [releaseTag, setReleaseTag] = useState('mainline');
  const [strategy, setStrategy] = useState<'canary' | 'rolling'>('canary');
  const [newName, setNewName] = useState('arctis-branch-04');
  const [newWgAddr, setNewWgAddr] = useState('10.66.0.4/24');
  const [newHost, setNewHost] = useState('branch04.wireguard.lan');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveFleetMeshStatus(adminToken)
      .then((res) => {
        if (active && res?.ok && Array.isArray(res.peers) && res.peers.length > 0) {
          setPeers(res.peers);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const health = useMemo(() => evaluateFleetMeshHealth(peers), [peers]);
  const rolloutScript = useMemo(
    () => generateFleetMeshRolloutScript(peers, releaseTag, strategy),
    [peers, releaseTag, strategy]
  );

  if (!open) return null;

  const handleAddPeer = async () => {
    setBusy('peer');
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveFleetMeshAction(adminToken, {
          action: 'save_mesh_peer',
          name: newName,
          wgAddress: newWgAddr,
          endpointHost: newHost,
          endpointPort: 51820,
          role: 'spoke',
        });
        const refreshed = await fetchLiveFleetMeshStatus(adminToken).catch(() => null);
        if (refreshed?.ok) setPeers(refreshed.peers);
        setFeedback(String(res?.message || `Peer ${newName} hinzugefügt.`));
      } else {
        setPeers((prev) => [
          ...prev.filter((p) => p.name !== newName),
          {
            id: `mesh-${Date.now().toString(36)}`,
            name: newName,
            role: 'spoke',
            wgAddress: newWgAddr,
            endpointHost: newHost,
            endpointPort: 51820,
            version: '3.18.0',
            online: true,
            latencyMs: 11.4,
          },
        ]);
        setFeedback(`Mesh-Peer „${newName}“ (${newWgAddr}) in der Flotten-Matrix aufgenommen.`);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Peer konnte nicht gespeichert werden.');
    } finally {
      setBusy(null);
    }
  };

  const handleStageRollout = async () => {
    setBusy('rollout');
    try {
      const report = buildFleetMeshEvidenceReport(nasState.hostname, peers, releaseTag);
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveFleetMeshAction(adminToken, {
          action: 'stage_fleet_rollout',
          releaseTag,
          strategy,
          haltOnError: true,
        });
        setFeedback(String(res?.message || `Flotten-Update (${releaseTag}) vorbereitet.`));
      } else {
        setFeedback(`Flotten-Rollout (${releaseTag} · ${strategy}) für ${peers.length} Knoten vorbereitet.`);
      }
      appendEvidenceRecord({
        kind: 'fleet-mesh',
        title: `WireGuard-Mesh Flotten-Update (${releaseTag})`,
        hostname: nasState.hostname,
        actor: connectionMode === 'live-host' ? 'admin@live-host' : 'admin@demo',
        filename: report.filename,
        summary: `${health.onlinePeers}/${health.totalPeers} online · ${health.driftedPeers} Drift · ${strategy}`,
        contentText: report.text,
        source: connectionMode === 'live-host' ? 'live-host' : 'local',
      });
      onNotify?.(`WireGuard-Mesh Flotten-Rollout (${releaseTag}) mit SHA-256 archiviert.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Rollout-Vorbereitung fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Multi-NAS WireGuard-Mesh und zentrales Flotten-Update"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-white dark:bg-[#050507] border border-slate-200 dark:border-white/[0.14] rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111114] flex items-center justify-center">
              <Network className="w-4.5 h-4.5 text-slate-900 dark:text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Multi-NAS WireGuard-Mesh &amp; Zentrales Flotten-Update
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · itmkoeln/ArcNAS Canary-/Rolling-Rollout
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleStageRollout}
              disabled={busy === 'rollout'}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90 whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Rocket className="w-3.5 h-3.5" />
              {busy === 'rollout' ? 'Plane...' : 'Flotten-Update vorbereiten'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#030305]">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Mesh-Knoten online</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {health.onlinePeers}/{health.totalPeers}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Versions-Drift</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {health.driftedPeers}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Mittlere Latenz</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {health.avgLatencyMs} ms
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Ziel-Release</div>
            <div className="text-lg font-semibold font-mono text-slate-900 dark:text-white">{releaseTag}</div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 bg-white dark:bg-[#000000]">
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              WireGuard-Mesh Teilnehmer
            </h3>
            {peers.map((peer) => (
              <div
                key={peer.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{peer.name}</span>
                    <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">{peer.role}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {peer.wgAddress} · {peer.endpointHost}:{peer.endpointPort}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-xs font-mono tabular-nums ${
                      peer.version === ARCTIS_CURRENT_VERSION
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    v{peer.version}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {peer.latencyMs} ms
                  </div>
                </div>
              </div>
            ))}

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A] space-y-2.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Neuen Mesh-Knoten anbinden</div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Hostname"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newWgAddr}
                  onChange={(e) => setNewWgAddr(e.target.value)}
                  placeholder="10.66.0.x/24"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newHost}
                  onChange={(e) => setNewHost(e.target.value)}
                  placeholder="endpoint.lan"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={handleAddPeer}
                disabled={busy === 'peer'}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                {busy === 'peer' ? 'Speichere...' : 'Peer aufnehmen'}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A] space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> Zentrales Rollout-Profil (SHA-256)
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">GitHub Tag / Kanal</label>
                  <input
                    type="text"
                    value={releaseTag}
                    onChange={(e) => setReleaseTag(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Rollout-Strategie</label>
                  <select
                    value={strategy}
                    onChange={(e) => setStrategy(e.target.value as 'canary' | 'rolling')}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs text-slate-900 dark:text-white"
                  >
                    <option value="canary">Canary (erst Spoke, dann Hub)</option>
                    <option value="rolling">Rolling (sequentiell mit Halt-on-Error)</option>
                  </select>
                </div>
              </div>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
                {rolloutScript}
              </pre>
            </div>
            {feedback && (
              <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                {feedback}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
