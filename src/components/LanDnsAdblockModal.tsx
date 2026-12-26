import React, { useEffect, useMemo, useState } from 'react';
import { Globe, ShieldCheck, ShieldOff, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLiveLanDnsAdblockStatus,
  runLiveLanDnsAdblockAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildLanDnsAdblockEvidenceReport,
  DEFAULT_LAN_DHCP_LEASES,
  DEFAULT_LAN_DNS_BLOCKLISTS,
  DEFAULT_LAN_DNS_RECORDS,
  generateUnboundSplitHorizonConfig,
  isPrivateRfc1918Ipv4,
  isValidLocalLanHostname,
  type LanDhcpLease,
  type LanDnsBlocklist,
  type LanDnsRecord,
} from '../utils/lanDnsAdblockEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface LanDnsAdblockModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const LanDnsAdblockModal: React.FC<LanDnsAdblockModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>('guided');
  const [blocklists, setBlocklists] = useState<LanDnsBlocklist[]>(DEFAULT_LAN_DNS_BLOCKLISTS);
  const [records, setRecords] = useState<LanDnsRecord[]>(DEFAULT_LAN_DNS_RECORDS);
  const [leases, setLeases] = useState<LanDhcpLease[]>(DEFAULT_LAN_DHCP_LEASES);
  const [blockedPct, setBlockedPct] = useState(24.6);
  const [dotUpstream, setDotUpstream] = useState('1.1.1.1@853 · 9.9.9.9@853');
  const [newHost, setNewHost] = useState('photos.corp.local');
  const [newIp, setNewIp] = useState('192.168.10.25');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLiveLanDnsAdblockStatus(adminToken)
      .then((res) => {
        if (!active || !res.ok) return;
        if (Array.isArray(res.blocklists)) setBlocklists(res.blocklists);
        if (Array.isArray(res.records)) setRecords(res.records);
        if (Array.isArray(res.leases)) setLeases(res.leases);
        if (typeof res.blockedPct24h === 'number') setBlockedPct(res.blockedPct24h);
        if (res.dotUpstream) setDotUpstream(res.dotUpstream);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const unboundCfg = useMemo(
    () => generateUnboundSplitHorizonConfig(records, dotUpstream),
    [records, dotUpstream]
  );

  if (!open) return null;

  const handleSaveRecord = async () => {
    if (!isValidLocalLanHostname(newHost) || !isPrivateRfc1918Ipv4(newIp)) {
      onNotify?.('Bitte gültigen .lan/.corp.local-Hostnamen und private LAN-IPv4 angeben.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveLanDnsAdblockAction(adminToken, {
          action: 'upsert_dns_record',
          hostname: newHost,
          ipv4: newIp,
          splitHorizon: true,
        });
        if (Array.isArray(res.records)) setRecords(res.records as LanDnsRecord[]);
        onNotify?.(String(res.message || 'DNS-Eintrag gespeichert.'), 'success');
      } else {
        const rec: LanDnsRecord = { hostname: newHost.trim().toLowerCase(), ipv4: newIp.trim(), type: 'A', splitHorizon: true };
        setRecords((prev) => [rec, ...prev.filter((r) => r.hostname !== rec.hostname)]);
        onNotify?.(`Lokaler DNS-Eintrag „${rec.hostname}“ → ${rec.ipv4} gespeichert.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordEvidence = () => {
    const report = buildLanDnsAdblockEvidenceReport(nasState.hostname, records, leases, blocklists);
    appendEvidenceRecord({
      kind: 'lan-dns-adblock',
      title: `Heimnetz-DNS & Ad-Blocker (${records.length} Zonen)`,
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `${blockedPct}% geblockt · ${records.length} Split-Horizon DNS · ${leases.length} DHCP-Leases`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    onNotify?.(`SHA-256 Nachweis im Tresor gespeichert (${report.sha256.slice(0, 12)}…).`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#080808] border border-slate-200 dark:border-white/[0.12] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-white/[0.08] text-white flex items-center justify-center shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-950 dark:text-white truncate">
                Heimnetz-DNS, Ad-Blocker &amp; Split-Horizon-DHCP-Studio
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Unbound DNS-over-TLS · AdGuard/HaGeZi-Filter · Lokale .lan/.corp.local-Zonen &amp; DHCP
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-xs">
              {(['guided', 'expert'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    viewMode === m
                      ? 'bg-white dark:bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {m === 'guided' ? 'Geführt' : 'Experte'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Tracker-Blockquote (24h)</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {blockedPct}%
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Lokale Split-Horizon-Zonen</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {records.length}
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Statische DHCP-Leases</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {leases.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] space-y-2.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Lokale DNS-Einträge</div>
              {records.map((r) => (
                <div
                  key={r.hostname}
                  className="flex items-center justify-between text-xs font-mono py-1.5 border-b last:border-b-0 border-slate-100 dark:border-white/[0.06]"
                >
                  <span className="text-slate-900 dark:text-white">{r.hostname}</span>
                  <span className="tabular-nums text-slate-500 dark:text-zinc-400">{r.ipv4}</span>
                </div>
              ))}
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] space-y-2.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Aktive Ad- &amp; Tracker-Listen</div>
              {blocklists.map((bl) => (
                <div
                  key={bl.id}
                  className="flex items-center justify-between text-xs py-1.5 border-b last:border-b-0 border-slate-100 dark:border-white/[0.06]"
                >
                  <span className="inline-flex items-center gap-1.5 text-slate-900 dark:text-white">
                    <ShieldOff className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                    {bl.name}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                    {bl.entries.toLocaleString('de-DE')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] space-y-3">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Split-Horizon DNS-Eintrag hinzufügen
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={newHost}
                onChange={(e) => setNewHost(e.target.value)}
                placeholder="service.corp.local"
                className="px-3 py-2 rounded-lg text-xs font-mono border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={newIp}
                onChange={(e) => setNewIp(e.target.value)}
                placeholder="192.168.10.25"
                className="px-3 py-2 rounded-lg text-xs font-mono tabular-nums border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveRecord()}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-950 dark:bg-white text-white dark:text-black hover:opacity-90"
              >
                DNS-Zone speichern
              </button>
            </div>
          </div>

          {viewMode === 'expert' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Unbound Split-Horizon &amp; DNS-over-TLS Konfiguration
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto border border-white/[0.1]">
                {unboundCfg}
              </pre>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleRecordEvidence}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.16] text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            SHA-256 Nachweis sichern
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-slate-200 dark:hover:bg-white/[0.14]"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
};
