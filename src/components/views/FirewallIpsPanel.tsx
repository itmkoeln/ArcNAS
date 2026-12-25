import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Unlock,
  Ban,
  Save,
  Wrench,
  CheckCircle2,
  XCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  BannedIpEntry,
  FirewallServicePortStatus,
  IntrusionPreventionConfig,
  NasState,
} from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface FirewallIpsPanelProps {
  state: NasState;
  onUpdateIntrusionPrevention: (cfg: IntrusionPreventionConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const DEFAULT_IPS: IntrusionPreventionConfig = {
  enabled: false,
  protectWebUi: true,
  protectSsh: true,
  protectSmb: false,
  maxRetries: 5,
  findTimeMinutes: 15,
  banTimeMinutes: 60,
  whitelistCidrs: ['127.0.0.1/8', '10.0.0.0/8', '192.168.0.0/16', '172.16.0.0/12'],
  autoSyncFirewallForActiveServices: true,
};

const PREVIEW_FW_SERVICES: FirewallServicePortStatus[] = [
  { service: 'ArctisOS WebUI (HTTP)', unit: 'nginx', port: 80, protocol: 'tcp', activeOnHost: true, listening: true, firewallStatus: 'OPEN', detail: 'Freigeschaltet (TCP 80)' },
  { service: 'SSH / SFTP', unit: 'sshd', port: 22, protocol: 'tcp', activeOnHost: true, listening: true, firewallStatus: 'OPEN', detail: 'Freigeschaltet (TCP 22)' },
  { service: 'SMB / CIFS (445)', unit: 'smb', port: 445, protocol: 'tcp', activeOnHost: true, listening: true, firewallStatus: 'OPEN', detail: 'Freigeschaltet (TCP 445)' },
  { service: 'NFSv4 / NFSv3', unit: 'nfs-server', port: 2049, protocol: 'tcp', activeOnHost: true, listening: true, firewallStatus: 'OPEN', detail: 'Freigeschaltet (TCP 2049)' },
  { service: 'RustFS S3 API', unit: 'rustfs', port: 9000, protocol: 'tcp', activeOnHost: true, listening: true, firewallStatus: 'OPEN', detail: 'Freigeschaltet (TCP 9000)' },
  { service: 'WireGuard VPN', unit: 'wg-quick@wg0', port: 51820, protocol: 'udp', activeOnHost: true, listening: true, firewallStatus: 'OPEN', detail: 'Freigeschaltet (UDP 51820)' },
];

export const FirewallIpsPanel: React.FC<FirewallIpsPanelProps> = ({
  state,
  onUpdateIntrusionPrevention,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [draft, setDraft] = useState<IntrusionPreventionConfig>(
    state.intrusionPrevention || DEFAULT_IPS
  );
  const [whitelistText, setWhitelistText] = useState(
    (state.intrusionPrevention?.whitelistCidrs || DEFAULT_IPS.whitelistCidrs).join(', ')
  );
  const [showAdvancedWhitelist, setShowAdvancedWhitelist] = useState(false);
  const [probing, setProbing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openingFw, setOpeningFw] = useState(false);

  const [fwServices, setFwServices] = useState<FirewallServicePortStatus[]>(
    connectionMode === 'live-host' ? [] : PREVIEW_FW_SERVICES
  );
  const [blockedCount, setBlockedCount] = useState(0);
  const [bannedIps, setBannedIps] = useState<BannedIpEntry[]>([]);
  const [sshFailedCount, setSshFailedCount] = useState(0);

  const [manualBanIp, setManualBanIp] = useState('');
  const [manualBanReason, setManualBanReason] = useState('');

  useEffect(() => {
    const next = state.intrusionPrevention || DEFAULT_IPS;
    setDraft(next);
    setWhitelistText(next.whitelistCidrs.join(', '));
  }, [state.intrusionPrevention]);

  const probeStatus = async () => {
    if (connectionMode !== 'live-host') return;
    setProbing(true);
    try {
      const res = await executeLiveAction(adminToken, 'ips_firewall_action', {
        subAction: 'probe_status',
      });
      if (res.output) {
        const data = JSON.parse(res.output);
        setFwServices(Array.isArray(data.firewallAudit?.services) ? data.firewallAudit.services : []);
        setBlockedCount(Number(data.firewallAudit?.blockedCount) || 0);
        setBannedIps(Array.isArray(data.bannedIps) ? data.bannedIps : []);
        setSshFailedCount(Number(data.sshRecentFailedCount) || 0);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Schutzschild-Status konnte nicht geprüft werden.');
      }
    } finally {
      setProbing(false);
    }
  };

  useEffect(() => {
    void probeStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode]);

  const handleAutoOpenServices = async () => {
    if (connectionMode !== 'live-host') {
      onNotify('Vorschau: Alle aktiven NAS-Dienste sind erreichbar.');
      return;
    }
    setOpeningFw(true);
    try {
      const res = await executeLiveAction(adminToken, 'ips_firewall_action', {
        subAction: 'auto_open_active_services',
      });
      onNotify(res.message || 'Alle blockierten Dienste wurden freigeschaltet.');
      await probeStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Freischaltung fehlgeschlagen.');
      }
    } finally {
      setOpeningFw(false);
    }
  };

  const saveIps = async (updatedCfg: IntrusionPreventionConfig) => {
    if (connectionMode !== 'live-host') {
      onUpdateIntrusionPrevention(updatedCfg);
      onNotify('Automatischer Anmeldeschutz (Vorschau) gespeichert.');
      return;
    }
    setSaving(true);
    try {
      const res = await executeLiveAction(adminToken, 'ips_firewall_action', {
        subAction: 'save_ips_config',
        config: updatedCfg,
      });
      onUpdateIntrusionPrevention(updatedCfg);
      onNotify(res.message || 'Schutzschild erfolgreich auf dem NAS aktiviert.');
      await probeStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleEnableRecommendedShield = () => {
    const recommended: IntrusionPreventionConfig = {
      enabled: true,
      protectWebUi: true,
      protectSsh: true,
      protectSmb: true,
      maxRetries: 5,
      findTimeMinutes: 15,
      banTimeMinutes: 60,
      whitelistCidrs: ['127.0.0.1/8', '10.0.0.0/8', '192.168.0.0/16', '172.16.0.0/12'],
      autoSyncFirewallForActiveServices: true,
    };
    setDraft(recommended);
    setWhitelistText(recommended.whitelistCidrs.join(', '));
    void saveIps(recommended);
  };

  const handleSaveIpsForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cidrs = whitelistText
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    void saveIps({
      ...draft,
      whitelistCidrs: cidrs.length > 0 ? cidrs : ['127.0.0.1/8'],
    });
  };

  const handleManualBan = async (e: React.FormEvent) => {
    e.preventDefault();
    const ip = manualBanIp.trim();
    if (!ip) return;
    if (connectionMode !== 'live-host') {
      setBannedIps((prev) => [
        { ip, source: 'manual', reason: manualBanReason.trim() || 'Manuell gesperrt', bannedAt: new Date().toISOString() },
        ...prev,
      ]);
      setManualBanIp('');
      setManualBanReason('');
      return;
    }
    try {
      const res = await executeLiveAction(adminToken, 'ips_firewall_action', {
        subAction: 'ban_ip',
        ip,
        reason: manualBanReason.trim() || 'Manuelle Sperre',
        banTimeMinutes: draft.banTimeMinutes,
      });
      onNotify(res.message || `Adresse ${ip} gesperrt.`);
      setManualBanIp('');
      setManualBanReason('');
      await probeStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Sperren fehlgeschlagen.');
      }
    }
  };

  const handleUnban = async (ip: string) => {
    if (connectionMode !== 'live-host') {
      setBannedIps((prev) => prev.filter((b) => b.ip !== ip));
      return;
    }
    try {
      const res = await executeLiveAction(adminToken, 'ips_firewall_action', {
        subAction: 'unban_ip',
        ip,
      });
      onNotify(res.message || `Adresse ${ip} wieder freigegeben.`);
      await probeStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Freigeben fehlgeschlagen.');
      }
    }
  };

  const activeOnlyServices = fwServices.filter((s) => s.activeOnHost);

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Firewall & Intrusion Prevention (IPS) Studio"
        subtitle="Automatischer Brute-Force-Schutz, Dienst-Port-Audit, LAN-Whitelist & nftables-Härteprofile."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-firewall-ips-audit.txt"
        buildReportText={() =>
          [
            `ArctisOS Firewall & IPS Sicherheitsbericht`,
            `IPS aktiv: ${draft.enabled ? 'Ja' : 'Nein'} · Max. Fehlversuche: ${draft.maxRetries} · Sperrdauer: ${draft.banTimeMinutes} Min`,
            `Aktive Dienste: ${activeOnlyServices.length} · Blockiert: ${blockedCount} · Gesperrte IPs: ${bannedIps.length}`,
            ...activeOnlyServices.map(
              (s) => `  ${s.service} (${s.protocol.toUpperCase()} ${s.port}): ${s.firewallStatus}`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'IPS-Schutzschild', value: draft.enabled ? 'Aktiv' : 'Bereit', sublabel: `${draft.maxRetries} Versuche / ${draft.banTimeMinutes} Min`, tone: draft.enabled ? 'ok' : 'warn' },
          { label: 'Freigeschaltete Dienste', value: `${activeOnlyServices.length - blockedCount}/${activeOnlyServices.length}`, sublabel: `${blockedCount} blockiert`, tone: blockedCount > 0 ? 'warn' : 'ok' },
          { label: 'Gesperrte IPs', value: `${bannedIps.length}`, sublabel: `${sshFailedCount} SSH-Fehlversuche` },
          { label: 'LAN-Whitelist', value: `${draft.whitelistCidrs.length} Netze`, sublabel: 'Aussperrschutz aktiv' },
        ]}
        templates={[
          {
            id: 'ips-home-shield',
            title: 'Heim-NAS Standard-Schutz',
            description: 'Schützt WebUI & SSH mit 5 Versuchen / 60 Min Sperre und privater RFC1918-Whitelist.',
            actionLabel: 'Heim-Profil anwenden',
            onApply: () =>
              void saveIps({
                ...draft,
                enabled: true,
                protectWebUi: true,
                protectSsh: true,
                protectSmb: false,
                maxRetries: 5,
                banTimeMinutes: 60,
              }),
          },
          {
            id: 'ips-strict-enterprise',
            title: 'Strenger Schutz (inkl. SMB)',
            description: 'Aktiviert IPS für WebUI, SSH & SMB mit 3 Fehlversuchen und 240 Min Sperre.',
            actionLabel: 'Strenges Profil aktivieren',
            onApply: () =>
              void saveIps({
                ...draft,
                enabled: true,
                protectWebUi: true,
                protectSsh: true,
                protectSmb: true,
                maxRetries: 3,
                banTimeMinutes: 240,
              }),
          },
          {
            id: 'ips-sync-services',
            title: 'Aktive NAS-Ports freischalten',
            description: 'Synchronisiert alle laufenden Systemdienste automatisch mit dem nftables-Regelwerk.',
            actionLabel: 'Ports synchronisieren',
            onApply: () => void handleAutoOpenServices(),
          },
        ]}
        expertChecks={[
          {
            id: 'ips-nft',
            title: 'Aktives nftables-Regelwerk inspizieren',
            description: 'Zeigt alle geladenen Tabellen, Ketten und Paket-Zähler im Linux-Kernel.',
            command: 'sudo nft list ruleset',
          },
          {
            id: 'ips-f2b',
            title: 'Fail2ban-Jails & aktive Sperren prüfen',
            description: 'Listet aktive Schutz-Jails und aktuell gebannte Client-IPs.',
            command: 'sudo fail2ban-client status',
          },
          {
            id: 'ips-ss',
            title: 'Offene TCP/UDP-Sockets inventarisieren',
            description: 'Zeigt exakt, welche Dienste auf welchen Ports und Schnittstellen lauschen.',
            command: 'ss -tulnp',
          },
        ]}
      />

      {/* Synology Security Advisor Style Hero Banner */}
      <section
        className={`rounded-xl p-5 border flex flex-wrap items-center justify-between gap-4 ${
          blockedCount > 0
            ? 'bg-red-50/80 dark:bg-red-950/30 border-red-200 dark:border-red-900/60'
            : 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50'
        }`}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              blockedCount > 0
                ? 'bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-300'
                : 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {blockedCount > 0 ? <ShieldAlert className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {blockedCount > 0
                ? `Achtung: ${blockedCount} aktive NAS-Dienste werden von der Firewall blockiert`
                : `Alle ${activeOnlyServices.length} aktiven NAS-Dienste sind problemlos erreichbar`}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {blockedCount > 0
                ? 'Klicken Sie auf „Automatisch reparieren“, um alle benötigten Ports sofort und dauerhaft freizuschalten.'
                : 'Ihre Firewall blockiert keinen laufenden Dienst. Ihr Heimnetz und alle lokalen Geräte bleiben jederzeit geschützt vor versehentlicher Aussperrung.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void probeStatus()}
            disabled={probing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-black border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
            Neu prüfen
          </button>
          {blockedCount > 0 && (
            <button
              type="button"
              disabled={openingFw}
              onClick={() => void handleAutoOpenServices()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50"
            >
              <Wrench className="w-3.5 h-3.5" />
              {openingFw ? 'Repariere...' : 'Automatisch reparieren'}
            </button>
          )}
        </div>
      </section>

      {/* Auto-Block Assistant (Synology Auto-Block Style) */}
      <form
        onSubmit={handleSaveIpsForm}
        className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Ban className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Automatische Anmelde-Sperre (Schutz vor Passwort-Raterei)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Blockiert unbekannte Geräte automatisch, wenn zu oft ein falsches Passwort eingegeben wird — genau wie bei Synology &amp; QNAP.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!draft.enabled && (
              <button
                type="button"
                disabled={saving}
                onClick={handleEnableRecommendedShield}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 rounded-lg"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Empfohlenen Schutz mit 1 Klick einschalten
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Speichere...' : 'Einstellungen anwenden'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-white/[0.07] text-xs">
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
              className="mt-0.5 rounded border-slate-300"
            />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">Schutzschild aktiv</div>
              <div className="text-[11px] text-slate-500">Angreifer automatisch sperren</div>
            </div>
          </label>
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.protectWebUi}
              onChange={(e) => setDraft({ ...draft, protectWebUi: e.target.checked })}
              className="mt-0.5 rounded border-slate-300"
            />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">Web-Oberfläche schützen</div>
              <div className="text-[11px] text-slate-500">Bei falschen Web-Logins sperren</div>
            </div>
          </label>
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.protectSsh}
              onChange={(e) => setDraft({ ...draft, protectSsh: e.target.checked })}
              className="mt-0.5 rounded border-slate-300"
            />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">Fernzugriff (SSH) schützen</div>
              <div className="text-[11px] text-slate-500">Fehlversuche (24 Std.): {sshFailedCount}</div>
            </div>
          </label>
        </div>

        {/* Simple Plain-German Rule Sentence */}
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
          <span>Sperre ein fremdes Gerät automatisch nach</span>
          <input
            type="number"
            min={2}
            max={50}
            value={draft.maxRetries}
            onChange={(e) => setDraft({ ...draft, maxRetries: Number(e.target.value) || 5 })}
            className="w-16 px-2 py-1 text-center font-semibold rounded border border-slate-300 dark:border-white/[0.16] bg-white dark:bg-black"
          />
          <span>Fehlversuchen innerhalb von</span>
          <input
            type="number"
            min={1}
            max={1440}
            value={draft.findTimeMinutes}
            onChange={(e) => setDraft({ ...draft, findTimeMinutes: Number(e.target.value) || 15 })}
            className="w-16 px-2 py-1 text-center font-semibold rounded border border-slate-300 dark:border-white/[0.16] bg-white dark:bg-black"
          />
          <span>Minuten für</span>
          <select
            value={draft.banTimeMinutes}
            onChange={(e) => setDraft({ ...draft, banTimeMinutes: Number(e.target.value) || 60 })}
            className="px-2.5 py-1 font-semibold rounded border border-slate-300 dark:border-white/[0.16] bg-white dark:bg-black"
          >
            <option value={15}>15 Minuten</option>
            <option value={60}>1 Stunde</option>
            <option value={360}>6 Stunden</option>
            <option value={1440}>24 Stunden</option>
            <option value={10080}>7 Tage</option>
          </select>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowAdvancedWhitelist((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            {showAdvancedWhitelist ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            Vertrauenswürdige Heimnetz-Adressen anpassen (Standard: alle lokalen Netzwerke geschützt)
          </button>
          {showAdvancedWhitelist && (
            <div className="mt-2.5 space-y-1.5 text-xs">
              <div className="text-[11px] text-slate-500">
                Geräte aus diesen Bereichen werden niemals automatisch ausgesperrt:
              </div>
              <input
                type="text"
                value={whitelistText}
                onChange={(e) => setWhitelistText(e.target.value)}
                className="w-full px-3 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-black text-slate-900 dark:text-white"
              />
            </div>
          )}
        </div>
      </form>

      {/* Active Services Reachability Table */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
          Erreichbarkeit Ihrer aktiven NAS-Dienste ({activeOnlyServices.length})
        </h4>
        <div className="overflow-x-auto border border-slate-200 dark:border-white/[0.08] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-white/[0.03] text-slate-500">
              <tr>
                <th className="py-2 px-3">Dienst</th>
                <th className="py-2 px-3">Port</th>
                <th className="py-2 px-3">Erreichbarkeit</th>
                <th className="py-2 px-3">Hinweis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {activeOnlyServices.map((s) => (
                <tr key={`${s.service}-${s.port}-${s.protocol}`}>
                  <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">{s.service}</td>
                  <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">{s.port} ({s.protocol.toUpperCase()})</td>
                  <td className="py-2 px-3 font-semibold text-[11px]">
                    {s.firewallStatus === 'BLOCKED' ? (
                      <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                        <XCircle className="w-3.5 h-3.5" /> Blockiert
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Erreichbar
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-slate-500 dark:text-slate-400">{s.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Banlist */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
          Gesperrte Adressen ({bannedIps.length})
        </h4>

        <form onSubmit={handleManualBan} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={manualBanIp}
            onChange={(e) => setManualBanIp(e.target.value)}
            placeholder="IP-Adresse manuell sperren (z.B. 203.0.113.55)"
            className="w-64 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-black text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={manualBanReason}
            onChange={(e) => setManualBanReason(e.target.value)}
            placeholder="Notiz / Grund (optional)"
            className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-black text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
          >
            <Ban className="w-3.5 h-3.5" />
            Sperren
          </button>
        </form>

        {bannedIps.length === 0 ? (
          <div className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
            Aktuell ist kein Gerät gesperrt.
          </div>
        ) : (
          <div className="space-y-2">
            {bannedIps.map((b) => (
              <div
                key={b.ip}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-red-600 dark:text-red-400">{b.ip}</span>
                  <span className="text-slate-500 ml-2">{b.reason}</span>
                  {b.expiresAt && <span className="text-slate-400 ml-2">({b.expiresAt})</span>}
                </div>
                <button
                  type="button"
                  onClick={() => void handleUnban(b.ip)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Wieder freigeben
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
