import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Copy,
  FileCheck2,
  RefreshCw,
  Server,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveHaFailoverStatus,
  runLiveEvidenceVaultAction,
  runLiveHaFailoverAction,
} from '../utils/liveHostClient';
import {
  buildHaClusterArtifacts,
  DEFAULT_HA_CLUSTER_CONFIG,
  type HaClusterConfig,
} from '../utils/haFailoverCockpitEngine';

interface HaFailoverCockpitModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const HaFailoverCockpitModal: React.FC<HaFailoverCockpitModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [config, setConfig] = useState<HaClusterConfig>({
    ...DEFAULT_HA_CLUSTER_CONFIG,
    primaryHost: nasState.hostname || DEFAULT_HA_CLUSTER_CONFIG.primaryHost,
    zfsPoolName: nasState.pools[0]?.name || 'tank',
  });
  const [drills, setDrills] = useState<
    Array<{ id: string; targetNode: string; vipAddress: string; switchoverMs: number; executedAtIso: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [keepalivedDetected, setKeepalivedDetected] = useState<boolean | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const artifacts = useMemo(() => buildHaClusterArtifacts(config), [config]);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveHaFailoverStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setKeepalivedDetected(res.keepalivedDetected);
        setConfig((prev) => ({
          ...prev,
          vipAddress: res.vipAddress,
          interfaceName: res.interfaceName,
          peerHost: res.peerHost,
          vrid: res.vrid,
          quorumOnline: res.quorumOnline,
        }));
        setDrills(res.drills || []);
      })
      .catch(() => {
        if (!cancelled) setKeepalivedDetected(null);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleSaveConfig = async () => {
    setErrorMsg(null);
    setFeedback(null);
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveHaFailoverAction(adminToken, {
          action: 'save_ha_config',
          vipAddress: config.vipAddress,
          interfaceName: config.interfaceName,
          peerHost: config.peerHost,
          vrid: config.vrid,
          quorumOnline: config.quorumOnline,
        });
        const msg = String(res.message || 'HA-Cluster-Konfiguration gespeichert.');
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      setFeedback(`Keepalived-VIP ${config.vipAddress} (VRID ${config.vrid}) im Demo-Modus validiert.`);
    }
  };

  const handleFailoverDrill = async () => {
    setErrorMsg(null);
    setFeedback(null);
    if (!config.quorumOnline) {
      setErrorMsg('Failover-Drill blockiert: Split-Brain-Schutz aktiv (Quorum-Witness offline).');
      return;
    }
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveHaFailoverAction(adminToken, {
          action: 'run_failover_drill',
          targetNode: config.peerHost,
          quorumOnline: config.quorumOnline,
        });
        const msg = String(res.message || 'Failover-Drill erfolgreich abgeschlossen.');
        setFeedback(msg);
        onNotify?.(msg);
        const refreshed = await fetchLiveHaFailoverStatus(adminToken);
        setDrills(refreshed.drills || []);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failover-Drill fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const drill = {
        id: `ha-${Date.now().toString(36)}`,
        targetNode: config.peerHost,
        vipAddress: config.vipAddress,
        switchoverMs: 1480,
        executedAtIso: new Date().toISOString(),
      };
      setDrills((prev) => [drill, ...prev]);
      const msg = `Kontrollierter HA-Failover-Drill zu ${config.peerHost} in 1480 ms verifiziert.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleArchiveVault = async () => {
    const filename = `ha-failover-${config.primaryHost}.txt`;
    appendEvidenceRecord({
      kind: 'ha-failover',
      title: `Keepalived-VIP & HA-Failover Audit (${config.vipAddress})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `VIP ${config.vipAddress} · VRID ${config.vrid} · Quorum ${config.quorumOnline ? 'OK' : 'OFFLINE'}`,
      contentText: artifacts.reportText,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'ha-failover',
          title: `Keepalived-VIP & HA-Failover Audit (${config.vipAddress})`,
          hostname: nasState.hostname,
          filename,
          summary: `VIP ${config.vipAddress} · Peer ${config.peerHost}`,
          contentText: artifacts.reportText,
          sha256: artifacts.sha256,
        });
      } catch {
        // Local archive already succeeded
      }
    }
    const msg = `HA-Audit (${artifacts.sha256.slice(0, 12)}…) im SHA-256 Tresor archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('keepalived.conf kopiert.');
    } catch {
      setFeedback('Konfiguration bereit zur Übernahme.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Keepalived-VIP & 2-Knoten-HA-Failover-Cockpit"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-50">
              Keepalived-VIP &amp; 2-Knoten-HA-Failover-Cockpit
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>VRRP Virtuelle IP, Quorum-Split-Brain-Schutz &amp; Failover-Drill</span>
              {keepalivedDetected !== null && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono">keepalived: {keepalivedDetected ? 'Aktiv' : 'Simuliert'}</span>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveVault}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              SHA-256 archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="rounded-lg border border-slate-800 p-2 text-slate-400 hover:bg-slate-900 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          {/* 2-Node visual comparison strip */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Server className="h-3.5 w-3.5 text-emerald-400" />
                  Primär-Knoten (MASTER)
                </span>
                <span className="font-mono tabular-nums text-emerald-300">Prio {config.primaryPriority}</span>
              </div>
              <div className="mt-2 font-mono text-sm font-semibold text-slate-100">{config.primaryHost}</div>
              <div className="mt-1 text-xs text-slate-400">
                Pool: <span className="font-mono">{config.zfsPoolName}</span> · VIP-Inhaber
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>VRRP Virtuelle IP</span>
                <span className="font-mono tabular-nums">VRID {config.vrid}</span>
              </div>
              <div className="mt-2 font-mono text-sm font-semibold text-sky-300">{config.vipAddress}</div>
              <div className="mt-1 text-xs">
                <span className={config.quorumOnline ? 'text-emerald-300' : 'text-rose-300'}>
                  {config.quorumOnline ? 'Quorum aktiv · Split-Brain geschützt' : 'Quorum offline · Failover gesperrt'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Server className="h-3.5 w-3.5 text-slate-400" />
                  Standby-Knoten (BACKUP)
                </span>
                <span className="font-mono tabular-nums text-slate-300">Prio {config.standbyPriority}</span>
              </div>
              <div className="mt-2 font-mono text-sm font-semibold text-slate-100">{config.peerHost}</div>
              <div className="mt-1 text-xs text-slate-400">Heartbeat: {config.interfaceName} · Bereit</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-y border-slate-800 py-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400">Virtuelle IP (CIDR)</label>
              <input
                type="text"
                value={config.vipAddress}
                onChange={(e) => setConfig({ ...config, vipAddress: e.target.value })}
                className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400">Standby Peer-Host</label>
              <input
                type="text"
                value={config.peerHost}
                onChange={(e) => setConfig({ ...config, peerHost: e.target.value })}
                className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400">Interface / VRID</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={config.interfaceName}
                  onChange={(e) => setConfig({ ...config, interfaceName: e.target.value })}
                  className="w-24 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-2 font-mono text-xs text-slate-100"
                />
                <input
                  type="number"
                  min={1}
                  max={255}
                  value={config.vrid}
                  onChange={(e) => setConfig({ ...config, vrid: Math.max(1, Math.min(255, Number(e.target.value) || 51)) })}
                  className="w-20 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-2 font-mono tabular-nums text-xs text-slate-100"
                />
              </div>
            </div>
            <div className="flex items-end">
              <label className="inline-flex cursor-pointer items-center gap-2 py-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={config.quorumOnline}
                  onChange={(e) => setConfig({ ...config, quorumOnline: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 text-sky-500"
                />
                Quorum-Witness online
              </label>
            </div>
            <div className="flex items-end justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveConfig}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Speichern
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleFailoverDrill}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <ArrowLeftRight className="h-3.5 w-3.5" />}
                Failover-Drill
              </button>
            </div>
          </div>

          {artifacts.splitBrainBlocked && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-800/70 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Split-Brain-Schutz aktiv: Ohne Quorum-Witness wird jeder ZFS-Pool-Failover blockiert.</span>
            </div>
          )}
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-800/70 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}
          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">keepalived.conf (VRRP)</span>
                <button
                  type="button"
                  onClick={() => handleCopy(artifacts.keepalivedConf)}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Kopieren
                </button>
              </div>
              <pre className="max-h-60 overflow-auto rounded-lg border border-slate-800 bg-black/60 p-3 font-mono text-xs text-slate-200">
                {artifacts.keepalivedConf}
              </pre>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-300">Health-Check &amp; Protokollierte Drills</span>
              <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-black/60 p-3 font-mono text-xs text-slate-200">
                {artifacts.healthScript}
              </pre>
              {drills.length > 0 && (
                <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 text-xs">
                  {drills.slice(0, 3).map((d) => (
                    <div key={d.id} className="flex items-center justify-between px-3 py-2">
                      <span className="font-mono text-slate-200">{d.targetNode}</span>
                      <span className="font-mono tabular-nums text-emerald-300">
                        {d.switchoverMs} ms · Fencing OK
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
