import React, { useEffect, useMemo, useState } from 'react';
import { Shield, ShieldCheck, ShieldAlert, Ban, X, Lock, Terminal } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_HARDENING_CONTROLS,
  DEFAULT_INTRUSION_BANS,
  DEFAULT_OPEN_PORTS,
  IntrusionBanEntry,
  SecurityHardeningControl,
  SecurityOpenPortEntry,
  buildSecurityHardeningEvidenceReport,
  evaluateSecurityHardeningScore,
  generateHardeningScript,
  isSafeBanIpv4,
} from '../utils/securityHardeningGuardEngine';
import {
  fetchLiveSecurityHardeningStatus,
  runLiveSecurityHardeningAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface SecurityHardeningGuardModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const SecurityHardeningGuardModal: React.FC<SecurityHardeningGuardModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [controls, setControls] = useState<SecurityHardeningControl[]>(DEFAULT_HARDENING_CONTROLS);
  const [openPorts, setOpenPorts] = useState<SecurityOpenPortEntry[]>(DEFAULT_OPEN_PORTS);
  const [bans, setBans] = useState<IntrusionBanEntry[]>(DEFAULT_INTRUSION_BANS);
  const [banIp, setBanIp] = useState('');
  const [banJail, setBanJail] = useState('sshd');
  const [banReason, setBanReason] = useState('Verdächtiger Port-Scan / Brute-Force');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveSecurityHardeningStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (Array.isArray(res.controls) && res.controls.length > 0) setControls(res.controls);
        if (Array.isArray(res.openPorts) && res.openPorts.length > 0) setOpenPorts(res.openPorts);
        if (Array.isArray(res.bans)) setBans(res.bans);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const summary = useMemo(
    () => evaluateSecurityHardeningScore(controls, openPorts, bans),
    [controls, openPorts, bans]
  );
  const hardeningScript = useMemo(() => generateHardeningScript(controls, bans), [controls, bans]);

  if (!open) return null;

  const handleToggleControl = async (ctrl: SecurityHardeningControl) => {
    const nextEnabled = !ctrl.enabled;
    setControls((prev) => prev.map((c) => (c.id === ctrl.id ? { ...c, enabled: nextEnabled } : c)));
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveSecurityHardeningAction(adminToken, {
          action: 'toggle_control',
          controlId: ctrl.id,
          enabled: nextEnabled,
        });
        const msg = String(res.message || `Kontrolle ${ctrl.id} aktualisiert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `${ctrl.label} wurde lokal ${nextEnabled ? 'aktiviert' : 'deaktiviert'}.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setControls((prev) => prev.map((c) => (c.id === ctrl.id ? { ...c, enabled: ctrl.enabled } : c)));
      setFeedback(err instanceof Error ? err.message : 'Härtungs-Kontrolle konnte nicht geändert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleBanIp = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = isSafeBanIpv4(banIp);
    if (!check.ok) {
      setFeedback(
        check.code === 'LOOPBACK_BAN_BLOCKED'
          ? 'Loopback- oder Null-Adressen (127.x / 0.0.0.0) sind zum Schutz vor Selbst-Aussperrung gesperrt.'
          : 'Bitte eine gültige IPv4-Adresse eingeben (z. B. 198.51.100.77).'
      );
      return;
    }
    setBusy(true);
    setFeedback(null);
    const trimmedIp = banIp.trim();
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveSecurityHardeningAction(adminToken, {
          action: 'ban_ip',
          ip: trimmedIp,
          jail: banJail,
          reason: banReason.trim() || 'Manuelle Intrusion-Sperre',
        });
        const nextEntry: IntrusionBanEntry = {
          ip: trimmedIp,
          jail: banJail,
          hits: 1,
          bannedAtIso: new Date().toISOString(),
          reason: banReason.trim() || 'Manuelle Intrusion-Sperre',
        };
        setBans((prev) => [nextEntry, ...prev.filter((b) => b.ip !== trimmedIp)]);
        setBanIp('');
        const msg = String(res.message || `IP ${trimmedIp} im Jail ${banJail} gesperrt.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const nextEntry: IntrusionBanEntry = {
          ip: trimmedIp,
          jail: banJail,
          hits: 1,
          bannedAtIso: new Date().toISOString(),
          reason: banReason.trim() || 'Manuelle Intrusion-Sperre',
        };
        setBans((prev) => [nextEntry, ...prev.filter((b) => b.ip !== trimmedIp)]);
        setBanIp('');
        const msg = `IP ${trimmedIp} in lokaler Sperrliste (${banJail}) eingetragen.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'IP-Sperre fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildSecurityHardeningEvidenceReport(nasState.hostname, controls, openPorts, bans);
    appendEvidenceRecord({
      kind: 'security-hardening-guard',
      title: `Sicherheits-Härtungs- & Intrusion-Bericht (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `Score ${summary.score}/100 (${summary.grade}) · ${summary.enabledCount}/${summary.totalCount} Kontrollen · ${summary.activeBanCount} Sperren`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveSecurityHardeningAction(adminToken, { action: 'hardening_report' }).catch(() => {});
    }
    const msg = `Sicherheits-Härtungs-Bericht mit SHA-256 ${report.sha256.slice(0, 12)}… archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Proaktiver Sicherheits-Härtungs- und Intrusion-Wächter"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Proaktiver Sicherheits-Härtungs- &amp; Intrusion-Wächter
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · Port-Härtung, SSH/SMB-Schutz &amp; Fail2ban-Sperrliste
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

          {/* 4-column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Härtungs-Score</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                {summary.score} / 100
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Sicherheitsstufe {summary.grade}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Aktive Kontrollen</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {summary.enabledCount} / {summary.totalCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                SSH, nftables, SMB3, Kernel
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Exponierte Ports</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {summary.hardenedPortsCount} / {summary.openPortsCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Alle Ports gehärtet (LAN/VPN)
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Aktive IP-Sperren</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-amber-600 dark:text-amber-400">
                {summary.activeBanCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Fail2ban / CrowdSec Jails
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Hardening Controls */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Shield className="w-4 h-4 text-sky-500" />
                System-Härtungs-Checkliste
              </div>
              <div className="space-y-2">
                {controls.map((ctrl) => (
                  <div
                    key={ctrl.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        {ctrl.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {ctrl.category} · Gewicht {ctrl.weight} Pkt.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleControl(ctrl)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold border whitespace-nowrap transition-colors ${
                        ctrl.enabled
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-300 dark:border-white/[0.14] text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {ctrl.enabled ? 'Aktiv' : 'Inaktiv'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Intrusion Bans + Open Ports */}
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ShieldAlert className="w-4 h-4 text-amber-500" />
                  Intrusion-Sperrliste &amp; Sofort-Ban
                </div>
                <form onSubmit={handleBanIp} className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <input
                    type="text"
                    value={banIp}
                    onChange={(e) => setBanIp(e.target.value)}
                    placeholder="IPv4 z. B. 198.51.100.77"
                    aria-label="IPv4-Adresse sperren"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  />
                  <select
                    value={banJail}
                    onChange={(e) => setBanJail(e.target.value)}
                    aria-label="Fail2ban-Jail"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    <option value="sshd">Jail: sshd</option>
                    <option value="arctis-auth">Jail: arctis-auth</option>
                    <option value="samba">Jail: samba</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[38px] px-3 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    IP sperren
                  </button>
                </form>

                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {bans.map((b) => (
                    <div
                      key={`${b.ip}-${b.jail}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10] text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">{b.ip}</span>
                        <span className="text-slate-500 dark:text-slate-400 ml-2">({b.jail})</span>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{b.reason}</div>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-amber-600 dark:text-amber-400 shrink-0">
                        {b.hits} Treffer
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Lock className="w-4 h-4 text-sky-500" />
                  Aktive Netzwerk-Dienste &amp; Härtungs-Skript
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {openPorts.map((p) => (
                    <div
                      key={p.port}
                      className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10]"
                    >
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        Port {p.port} · {p.service}
                      </div>
                      <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        {p.scope}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 pt-1">
                  <Terminal className="w-3.5 h-3.5" />
                  <span>Generierter Härtungs-Befehlssatz</span>
                </div>
                <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {hardeningScript}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
