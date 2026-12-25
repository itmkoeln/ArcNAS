import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Network,
  Power,
  Radio,
  RefreshCw,
  Zap,
} from 'lucide-react';
import {
  fetchLiveOpsDaemonsStatus,
  runLiveOpsDaemonsAction,
  type LiveConnectionMode,
  type LiveOpsDaemonsStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveOpsDaemonsPanelProps {
  mode: 'snmp' | 'pxe' | 'power';
  connectionMode?: LiveConnectionMode;
  authToken?: string | null;
  theme?: 'dark' | 'light';
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

function useResolvedDark(theme?: 'dark' | 'light'): boolean {
  const [domDark, setDomDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const sync = () => setDomDark(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  return theme ? theme === 'dark' : domDark;
}

export const LiveOpsDaemonsPanel: React.FC<LiveOpsDaemonsPanelProps> = ({
  mode,
  connectionMode = 'preview',
  authToken = null,
  theme,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isDark = useResolvedDark(theme);
  const isLive = connectionMode === 'live-host';
  const [data, setData] = useState<LiveOpsDaemonsStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // SNMPv3 form
  const [snmpUser, setSnmpUser] = useState('arctisro');
  const [snmpAuthPass, setSnmpAuthPass] = useState('');
  const [snmpPrivPass, setSnmpPrivPass] = useState('');
  const [snmpLocation, setSnmpLocation] = useState('ArctisOS NAS');

  // PXE form
  const [pxeIface, setPxeIface] = useState('eth0');
  const [pxeRange, setPxeRange] = useState('192.168.1.0,proxy');
  const [pxeBootFile, setPxeBootFile] = useState('ipxe.efi');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveOpsDaemonsStatus(authToken);
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [isLive, authToken, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveOpsDaemonsAction(authToken, payload);
      setData(res.status);
      setNotice(res.message);
      if (payload.action === 'configure_snmpv3') {
        setSnmpAuthPass('');
        setSnmpPrivPass('');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const cardCls = isDark
    ? 'bg-[#0A0A0A] border border-white/[0.08] text-zinc-100'
    : 'bg-white border border-slate-200 text-slate-900 shadow-xs';
  const subCardCls = isDark
    ? 'bg-[#050505] border border-white/[0.07]'
    : 'bg-slate-50 border border-slate-200';
  const inputCls = isDark
    ? 'bg-black border border-white/[0.12] text-zinc-100 rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-sky-400'
    : 'bg-white border border-slate-300 text-slate-900 rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-sky-500';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';

  const modeTitle =
    mode === 'snmp'
      ? 'Live SNMPv3 AuthPriv Daemon Studio'
      : mode === 'pxe'
      ? 'Live PXE/TFTP Netboot Daemon Studio'
      : 'Live CPU-Power-Governor Daemon Studio';

  const studioBanner = (
    <DualViewStudioBanner
      title={modeTitle}
      subtitle="Direkte Arch-Host-Steuerung für snmpd (SHA/AES), dnsmasq PXE/TFTP & Linux cpufreq-Governor"
      versionTag="v3.10.0 Norda Tetrao"
      mode={viewMode}
      onModeChange={setViewMode}
      kpis={[
        {
          label: 'Daemon-Profil',
          value: mode.toUpperCase(),
          sublabel: isLive ? 'Live-Host' : 'Vorschau',
        },
        {
          label: 'SNMP-Benutzer',
          value: snmpUser,
          sublabel: 'AuthPriv SHA/AES',
        },
        {
          label: 'PXE-Interface',
          value: pxeIface,
          sublabel: pxeBootFile,
        },
        {
          label: 'Status',
          value: data ? 'Verbunden' : isLive ? 'Bereit' : 'Vorschau',
          sublabel: 'systemd-gesteuert',
          tone: isLive ? 'ok' : 'default',
        },
      ]}
      templates={[
        {
          id: 'tpl-daemon-snmp',
          title: 'Gehärtetes SNMPv3-Profil',
          description: 'Setzt Read-Only SNMPv3-Benutzer „arctisro“ für Monitoring-Server.',
          actionLabel: 'SNMPv3 laden',
          onApply: () => {
            setSnmpUser('arctisro');
            setSnmpLocation('ArctisOS-Rack-01');
            setNotice('SNMPv3 AuthPriv-Vorlage vorgemerkt.');
          },
        },
        {
          id: 'tpl-daemon-pxe',
          title: 'UEFI iPXE Proxy-DHCP',
          description: 'Konfiguriert Proxy-DHCP mit ipxe.efi ohne Konflikt zum Router-DHCP.',
          actionLabel: 'iPXE laden',
          onApply: () => {
            setPxeBootFile('ipxe.efi');
            setPxeRange('192.168.1.0,proxy');
            setNotice('UEFI iPXE Proxy-DHCP-Vorlage vorgemerkt.');
          },
        },
        {
          id: 'tpl-daemon-refresh',
          title: 'Daemon-Status synchronisieren',
          description: 'Liest aktuelle systemd-Units, snmpd, dnsmasq und cpufreq-Werte.',
          actionLabel: 'Status laden',
          onApply: () => {
            void loadStatus();
            setNotice('Daemon-Status-Abfrage ausgelöst.');
          },
        },
      ]}
      expertChecks={[
        {
          id: 'cli-snmp-check',
          title: 'SNMPv3-Daemon & Port 161 prüfen',
          description: 'Prüft systemd-Status und Konfigurationssyntax von snmpd.',
          command: 'systemctl status snmpd --no-pager && ss -ulnp | grep 161 || true',
        },
        {
          id: 'cli-pxe-check',
          title: 'dnsmasq PXE/TFTP-Konfiguration testen',
          description: 'Validiert /etc/dnsmasq.d/arctis-pxe.conf ohne Dienstunterbrechung.',
          command: 'dnsmasq --test && ls -lh /srv/tftp 2>/dev/null || true',
        },
        {
          id: 'cli-cpufreq-check',
          title: 'Aktiven CPU-Governor aller Kerne anzeigen',
          description: 'Liest aktuelle cpufreq-Skalierungs-Governors direkt aus sysfs.',
          command: 'cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null || lscpu | grep MHz',
        },
      ]}
      reportFilename={`arctisos-live-ops-daemon-${mode}.txt`}
      buildReportText={() =>
        [
          `ArctisOS v3.10.0 Norda Tetrao — Live Ops Daemon (${mode.toUpperCase()})`,
          `Verbindung: ${isLive ? 'Live-Host' : 'Vorschau'} | SNMP-User: ${snmpUser} | PXE: ${pxeIface}/${pxeBootFile}`,
        ].join('\n')
      }
      onNotify={(msg) => setNotice(msg)}
    />
  );

  if (!isLive) {
    return (
      <section className={`${cardCls} rounded-lg p-5 space-y-4`}>
        {studioBanner}
        <div className="text-xs text-slate-500 dark:text-zinc-400">
          Live-Daemon-Steuerung ({mode.toUpperCase()}) wird aktiv, sobald ein Arch-Host verbunden ist.
        </div>
      </section>
    );
  }

  return (
    <section className={`${cardCls} rounded-lg p-5 space-y-5`}>
      {studioBanner}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            {mode === 'snmp' && <Radio className="w-4 h-4 text-sky-400" />}
            {mode === 'pxe' && <Network className="w-4 h-4 text-sky-400" />}
            {mode === 'power' && <Zap className="w-4 h-4 text-sky-400" />}
            <h3 className="text-sm font-semibold tracking-tight">
              {mode === 'snmp'
                ? 'Live SNMPv3 AuthPriv Daemon (net-snmp / snmpd)'
                : mode === 'pxe'
                ? 'Live PXE/TFTP Netboot-Server (dnsmasq + /srv/tftp)'
                : 'Live CPU-Power-Governor (/sys/devices/system/cpu/*/cpufreq)'}
            </h3>
          </div>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            {mode === 'snmp'
              ? 'Konfiguriert gehärtetes SNMPv3 (SHA/AES AuthPriv) direkt in /etc/snmp/snmpd.conf.'
              : mode === 'pxe'
              ? 'Schreibt /etc/dnsmasq.d/arctis-pxe.conf und steuert dnsmasq.service live.'
              : 'Schaltet den echten Linux-Kernel-Governor für alle CPU-Kerne ohne Neustart um.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium ${
            isDark
              ? 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 border border-white/[0.1]'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Status prüfen
        </button>
      </header>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-red-500/30 bg-red-500/10 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {mode === 'snmp' && (
        <div className="space-y-4">
          <div className={`${subCardCls} rounded p-3.5 flex flex-wrap items-center justify-between gap-3`}>
            <div className="font-mono text-xs">
              snmpd.service: <span className={data?.snmpd.active === 'active' ? 'text-emerald-400' : mutedCls}>{data?.snmpd.active || '—'}</span> · Binary: {data?.snmpd.binaryAvailable ? 'installiert' : 'fehlt (net-snmp)'}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={busy || !data?.snmpd.installed}
                onClick={() => void runAction({ action: 'service_control', service: 'snmpd', op: 'restart' })}
                className="px-2.5 py-1 rounded text-xs bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
              >
                Neustart
              </button>
              <button
                type="button"
                disabled={busy || data?.snmpd.active !== 'active'}
                onClick={() => void runAction({ action: 'service_control', service: 'snmpd', op: 'stop' })}
                className="px-2.5 py-1 rounded text-xs bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 disabled:opacity-40"
              >
                Stopp
              </button>
            </div>
          </div>

          <div className={`${subCardCls} rounded p-4 space-y-3`}>
            <div className="text-xs font-semibold">SNMPv3 AuthPriv (SHA + AES) live anwenden</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>SNMPv3 Benutzer</span>
                <input value={snmpUser} onChange={(e) => setSnmpUser(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Standort (sysLocation)</span>
                <input value={snmpLocation} onChange={(e) => setSnmpLocation(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Auth-Passwort (SHA, ≥ 8)</span>
                <input type="password" value={snmpAuthPass} onChange={(e) => setSnmpAuthPass(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Priv-Passwort (AES, ≥ 8)</span>
                <input type="password" value={snmpPrivPass} onChange={(e) => setSnmpPrivPass(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
            </div>
            <button
              type="button"
              disabled={busy || snmpAuthPass.length < 8 || snmpPrivPass.length < 8}
              onClick={() =>
                void runAction({
                  action: 'configure_snmpv3',
                  username: snmpUser,
                  sysLocation: snmpLocation,
                  authPass: snmpAuthPass,
                  privPass: snmpPrivPass,
                })
              }
              className="px-3.5 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
            >
              SNMPv3 schreiben & snmpd starten
            </button>
          </div>
        </div>
      )}

      {mode === 'pxe' && (
        <div className="space-y-4">
          <div className={`${subCardCls} rounded p-3.5 flex flex-wrap items-center justify-between gap-3`}>
            <div className="font-mono text-xs">
              dnsmasq.service: <span className={data?.pxeDnsmasq.active === 'active' ? 'text-emerald-400' : mutedCls}>{data?.pxeDnsmasq.active || '—'}</span> · Config: {data?.pxeDnsmasq.pxeConfigured ? 'aktiv' : 'nicht angelegt'} · /srv/tftp: {data?.pxeDnsmasq.pxeTftpRootExists ? 'vorhanden' : 'fehlt'}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={busy || !data?.pxeDnsmasq.installed}
                onClick={() => void runAction({ action: 'service_control', service: 'dnsmasq', op: 'restart' })}
                className="px-2.5 py-1 rounded text-xs bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
              >
                Neustart
              </button>
              <button
                type="button"
                disabled={busy || data?.pxeDnsmasq.active !== 'active'}
                onClick={() => void runAction({ action: 'service_control', service: 'dnsmasq', op: 'stop' })}
                className="px-2.5 py-1 rounded text-xs bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 disabled:opacity-40"
              >
                Stopp
              </button>
            </div>
          </div>

          <div className={`${subCardCls} rounded p-4 space-y-3`}>
            <div className="text-xs font-semibold">PXE/TFTP Netboot live konfigurieren</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Netzwerk-Interface</span>
                <input value={pxeIface} onChange={(e) => setPxeIface(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>DHCP-Range (Proxy oder Pool)</span>
                <input value={pxeRange} onChange={(e) => setPxeRange(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Boot-Datei in /srv/tftp</span>
                <input value={pxeBootFile} onChange={(e) => setPxeBootFile(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
            </div>
            <button
              type="button"
              disabled={busy || !data?.pxeDnsmasq.binaryAvailable}
              onClick={() =>
                void runAction({
                  action: 'configure_pxe',
                  iface: pxeIface,
                  dhcpRange: pxeRange,
                  bootFile: pxeBootFile,
                })
              }
              className="px-3.5 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
            >
              PXE/TFTP aktivieren & dnsmasq neu starten
            </button>
          </div>
        </div>
      )}

      {mode === 'power' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className={`${subCardCls} rounded p-3.5`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Aktiver CPU-Governor</div>
              <div className="mt-1 text-base font-mono font-semibold text-sky-400">
                {data?.power.currentGovernor || 'unbekannt'}
              </div>
            </div>
            <div className={`${subCardCls} rounded p-3.5`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>TLP Dienst</div>
              <div className="mt-1 text-base font-mono font-semibold">
                {data?.power.tlp.active || 'nicht installiert'}
              </div>
            </div>
          </div>

          <div className={`${subCardCls} rounded p-4 space-y-3`}>
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Power className="w-3.5 h-3.5 text-sky-400" />
              Kernel CPU-Frequenzprofil umschalten
            </div>
            {!data || data.power.availableGovernors.length === 0 ? (
              <div className={`text-xs ${mutedCls}`}>
                Dieser Host/Hypervisor stellt keine <span className="font-mono">cpufreq</span>-Governor-Schnittstelle bereit.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.power.availableGovernors.map((gov) => {
                  const isCurrent = gov === data.power.currentGovernor;
                  return (
                    <button
                      key={gov}
                      type="button"
                      disabled={busy || isCurrent}
                      onClick={() => void runAction({ action: 'set_cpu_governor', governor: gov })}
                      className={`px-3.5 py-1.5 rounded text-xs font-mono border transition-colors ${
                        isCurrent
                          ? 'bg-sky-500 text-black border-sky-400 font-semibold'
                          : isDark
                          ? 'bg-white/[0.04] hover:bg-white/[0.1] text-zinc-200 border-white/[0.1]'
                          : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                      }`}
                    >
                      {gov}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
