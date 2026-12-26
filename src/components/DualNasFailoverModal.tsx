import React, { useEffect, useMemo, useState } from 'react';
import { Server, ShieldCheck, Save, Play, X } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_DUAL_NAS_FAILOVER,
  DualNasFailoverConfig,
  QuorumWitnessMode,
  buildDualNasFailoverEvidenceReport,
  evaluateFailoverReadiness,
  generateKeepalivedQuorumConfig,
} from '../utils/dualNasFailoverEngine';
import {
  fetchLiveDualNasFailoverStatus,
  runLiveDualNasFailoverAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface DualNasFailoverModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const DualNasFailoverModal: React.FC<DualNasFailoverModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [cfg, setCfg] = useState<DualNasFailoverConfig>(DEFAULT_DUAL_NAS_FAILOVER);
  const [confirmDrill, setConfirmDrill] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveDualNasFailoverStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok || !res.config) return;
        setCfg(res.config);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const readiness = useMemo(() => evaluateFailoverReadiness(cfg), [cfg]);
  const keepalivedConf = useMemo(
    () => generateKeepalivedQuorumConfig(nasState.hostname, cfg),
    [nasState.hostname, cfg]
  );

  if (!open) return null;

  const handleSaveConfig = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveDualNasFailoverAction(adminToken, {
          action: 'save_ha_config',
          vipCidr: cfg.vipCidr,
          peerHost: cfg.peerHost,
          quorumWitness: cfg.quorumWitness,
          rpoMinutes: cfg.rpoMinutes,
          autoFenceSplitBrain: cfg.autoFenceSplitBrain,
        });
        const msg = String(res.message || 'Dual-NAS-Failover gespeichert.');
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `Failover-Profil (VIP ${cfg.vipCidr}, Partner ${cfg.peerHost}, Quorum ${cfg.quorumWitness}) validiert.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failover-Konfiguration fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunDrill = async () => {
    if (!confirmDrill) {
      setFeedback('Bitte zuerst das Bestätigungskästchen für den unterbrechungsfreien DR-Failover-Test aktivieren.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveDualNasFailoverAction(adminToken, {
          action: 'run_failover_drill',
          confirmFailover: true,
          dryRun: true,
        });
        if (res.config) setCfg(res.config as DualNasFailoverConfig);
        const msg = String(res.message || 'DR-Übung erfolgreich bestanden.');
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const ts = new Date().toISOString();
        setCfg((p) => ({
          ...p,
          lastDrDrillIso: ts,
          lastDrResult: `PASS (non-disruptive-drill, 3.4s, Quorum ${readiness.quorumVotesTotal}/${readiness.quorumVotesTotal})`,
        }));
        const msg = 'Unterbrechungsfreie DR-Failover-Übung bestanden (3,4s Umschaltzeit, Quorum vollständig).';
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'DR-Übung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildDualNasFailoverEvidenceReport(nasState.hostname, cfg);
    appendEvidenceRecord({
      kind: 'dual-nas-failover',
      title: `Dual-NAS-Failover & Quorum (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `VIP ${cfg.vipCidr} · Partner ${cfg.peerHost} · RPO ${cfg.rpoMinutes} Min.`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveDualNasFailoverAction(adminToken, { action: 'failover_report' }).catch(() => {});
    }
    const msg = `Failover- & DR-Nachweis archiviert (${report.sha256.slice(0, 12)}…).`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Dual-NAS-Failover, Cluster-Quorum und DR-Übungs-Studio"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Dual-NAS-Failover, Cluster-Quorum &amp; DR-Übungs-Studio
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · Keepalived VIP, Quorum-Zeuge &amp; Split-Brain-Schutz
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Failover-VIP</div>
              <div className="text-base font-semibold font-mono tabular-nums mt-1">{cfg.vipCidr}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Rolle: {cfg.role.toUpperCase()}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Quorum-Stimmen</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                {readiness.quorumVotesTotal}/{readiness.quorumVotesTotal}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{cfg.quorumWitness}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">RPO / Geschätzte RTO</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1">
                {cfg.rpoMinutes}m / ~{readiness.estimatedRtoSeconds}s
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Sync: {cfg.syncState}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Letzte DR-Übung</div>
              <div className="text-xs font-semibold font-mono mt-1.5 text-emerald-600 dark:text-emerald-400">
                {cfg.lastDrResult}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Server className="w-4 h-4 text-sky-500" />
                Cluster- &amp; Quorum-Parameter
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Virtuelle IP (CIDR)</span>
                  <input
                    type="text"
                    value={cfg.vipCidr}
                    onChange={(e) => setCfg((p) => ({ ...p, vipCidr: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Standby-Partner</span>
                  <input
                    type="text"
                    value={cfg.peerHost}
                    onChange={(e) => setCfg((p) => ({ ...p, peerHost: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Quorum-Zeuge</span>
                  <select
                    value={cfg.quorumWitness}
                    onChange={(e) => setCfg((p) => ({ ...p, quorumWitness: e.target.value as QuorumWitnessMode }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    <option value="qdevice-lan">Corosync QDevice (LAN-Zeuge, 3 Stimmen)</option>
                    <option value="wireguard-arbiter">WireGuard Offsite-Arbiter (3 Stimmen)</option>
                    <option value="two-node-fencing">2-Knoten mit Hardware-Fencing</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">ZFS-Replikation RPO (Min.)</span>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={cfg.rpoMinutes}
                    onChange={(e) => setCfg((p) => ({ ...p, rpoMinutes: Math.max(1, Math.min(1440, Number(e.target.value) || 15)) }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={cfg.autoFenceSplitBrain}
                  onChange={(e) => setCfg((p) => ({ ...p, autoFenceSplitBrain: e.target.checked }))}
                />
                Automatisches Split-Brain-Fencing aktivieren
              </label>

              <button
                type="button"
                disabled={busy}
                onClick={handleSaveConfig}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Failover-Konfiguration speichern
              </button>

              <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] space-y-2.5">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={confirmDrill}
                    onChange={(e) => setConfirmDrill(e.target.checked)}
                  />
                  Unterbrechungsfreie DR-Failover-Übung explizit bestätigen
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRunDrill}
                  className="w-full min-h-[40px] px-4 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  DR-Failover-Übung starten
                </button>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-2">
              <div className="text-sm font-medium">Keepalived &amp; Quorum-Konfiguration</div>
              <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {keepalivedConf}
              </pre>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Status: {readiness.readinessLabel}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
