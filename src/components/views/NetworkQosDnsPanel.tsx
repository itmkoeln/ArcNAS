import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  ClipboardCheck,
  Clock,
  Copy,
  Gauge,
  Globe,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  fetchLiveLanDnsStatus,
  fetchLiveNetworkQosStatus,
  runLiveLanDnsAction,
  runLiveNetworkQosAction,
  type LanDnsStatusResponse,
  type NetworkQosStatusResponse,
} from '../../utils/liveHostClient';

interface NetworkQosDnsPanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_LAN_DNS: LanDnsStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  hostLanIp: '192.168.1.50',
  dnsmasqInstalled: true,
  dnsmasqActive: true,
  configApplied: true,
  domainSuffix: 'nas.local',
  upstreamDns: '94.140.14.14',
  records: [
    {
      id: 'dns-1',
      hostname: 'fotos.nas.local',
      ip: '192.168.1.50',
      source: 'reverse-proxy',
      comment: 'Immich Reverse-Proxy Auto-Sync',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'dns-2',
      hostname: 'kino.nas.local',
      ip: '192.168.1.50',
      source: 'reverse-proxy',
      comment: 'Jellyfin Reverse-Proxy Auto-Sync',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'dns-3',
      hostname: 'buero.nas.local',
      ip: '192.168.1.50',
      source: 'manual',
      comment: 'Paperless-ngx Dokumentenarchiv',
      createdAt: new Date().toISOString(),
    },
  ],
};

const PREVIEW_QOS: NetworkQosStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  tcInstalled: true,
  interfaces: [
    { name: 'enp3s0', state: 'up', qdisc: 'qdisc cake 8002: root refcnt 2 bandwidth 500Mbit', activeLimitMbps: 500 },
    { name: 'enp4s0', state: 'up', qdisc: 'qdisc fq_codel 0: root refcnt 2', activeLimitMbps: 0 },
    { name: 'wg0', state: 'unknown', qdisc: 'qdisc noqueue 0: root refcnt 2', activeLimitMbps: 0 },
  ],
  schedule: {
    enabled: true,
    dayStart: '08:00',
    dayEnd: '22:00',
    dayLimitMbps: 250,
    nightLimitMbps: 0,
  },
};

const ADBLOCK_UPSTREAM_PROFILES = [
  {
    id: 'adguard',
    name: 'AdGuard DNS Werbeblocker',
    ip: '94.140.14.14',
    detail: 'Blockiert Tracker, Werbung und Phishing netzwerkweit ohne Zusatz-Container.',
  },
  {
    id: 'quad9',
    name: 'Quad9 Malware-Schutz',
    ip: '9.9.9.9',
    detail: 'Schweizer Non-Profit-Resolver mit Echtzeit-Malware- & Ransomware-Filter.',
  },
  {
    id: 'cf-family',
    name: 'Cloudflare Family (Malware + Schutz)',
    ip: '1.1.1.3',
    detail: 'Schneller Anycast-DNS mit Malware- und Jugendschutz-Filter.',
  },
  {
    id: 'cf-std',
    name: 'Cloudflare Standard (Ungefiltert)',
    ip: '1.1.1.1',
    detail: 'Minimale Latenz ohne Inhaltsfilterung für reine Split-DNS-Auflösung.',
  },
];

const SPLIT_DNS_APP_PRESETS = [
  { host: 'fotos.nas.local', comment: 'Immich Foto-Cloud' },
  { host: 'kino.nas.local', comment: 'Jellyfin Medienserver' },
  { host: 'vault.nas.local', comment: 'Vaultwarden Passwort-Tresor' },
  { host: 'docs.nas.local', comment: 'Paperless-ngx Archiv' },
];

const DNS_QOS_EXPERT_CHECKLIST = [
  {
    id: 'dnsmasq-test',
    title: 'Konfiguration immer mit dnsmasq --test vor Reload prüfen',
    detail: 'Verhindert Syntaxfehler in /etc/dnsmasq.d/ und stellt lückenlose LAN-Namensauflösung sicher.',
  },
  {
    id: 'router-dhcp-dns',
    title: 'NAS-LAN-IP als primären DNS-Server im Router-DHCP (Fritz!Box / UniFi) eintragen',
    detail: 'Alle LAN- und WLAN-Clients lösen *.nas.local lokal auf und nutzen automatisch den gewählten Werbeblocker-Upstream.',
  },
  {
    id: 'cake-bufferbloat',
    title: 'Linux tc CAKE / FQ-CoDel gegen Bufferbloat aktivieren',
    detail: 'Priorisiert interaktive SSH-, DNS- und Video-Call-Pakete vor großen Cloud-Backup-Streams.',
  },
  {
    id: 'day-night-qos',
    title: 'Tag/Nacht-Bandbreiten-Zeitplan für Offsite-Backups konfigurieren',
    detail: 'Begrenzt Tagsüber auf z. B. 250 Mbit/s und gibt nachts ab 22:00 Uhr volle Leitungsgeschwindigkeit frei.',
  },
  {
    id: 'dig-verify',
    title: 'Split-DNS-Auflösung lokal per dig @127.0.0.1 verifizieren',
    detail: 'Bestätigt, dass lokale App-Subdomains direkt auf die interne NAS-IP zeigen (ohne Hairpin-NAT).',
  },
];

const DNS_QOS_CLI_SNIPPETS = [
  {
    label: 'dnsmasq Syntax & Dienststatus prüfen',
    cmd: 'sudo dnsmasq --test && systemctl status dnsmasq --no-pager',
  },
  {
    label: 'Lokale Split-DNS-Auflösung direkt am NAS testen',
    cmd: 'dig @127.0.0.1 fotos.nas.local +short && dig @127.0.0.1 kino.nas.local +short',
  },
  {
    label: 'Aktive Linux tc CAKE/FQ-CoDel Warteschlangen prüfen',
    cmd: 'tc -s qdisc show dev enp3s0',
  },
  {
    label: 'CAKE Bandbreitenlimit (250 Mbit/s) direkt per tc setzen',
    cmd: 'sudo tc qdisc replace dev enp3s0 root cake bandwidth 250mbit besteffort',
  },
];

export const NetworkQosDnsPanel: React.FC<NetworkQosDnsPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [subView, setSubView] = useState<'lan-dns' | 'qos'>('lan-dns');
  const [dnsData, setDnsData] = useLiveDataState<LanDnsStatusResponse>(isLive, PREVIEW_LAN_DNS);
  const [qosData, setQosData] = useLiveDataState<NetworkQosStatusResponse>(isLive, PREVIEW_QOS);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [selectedUpstream, setSelectedUpstream] = useState<string>('94.140.14.14');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'dnsmasq-test': true,
    'cake-bufferbloat': true,
  });

  // LAN-DNS form
  const [newHostname, setNewHostname] = useState('');
  const [newIp, setNewIp] = useState('192.168.1.50');
  const [newComment, setNewComment] = useState('');

  // QoS inputs per interface
  const [limitDrafts, setLimitDrafts] = useState<Record<string, string>>({});
  const [schedEnabled, setSchedEnabled] = useState(isLive ? false : PREVIEW_QOS.schedule.enabled);
  const [schedDayStart, setSchedDayStart] = useState(isLive ? '08:00' : PREVIEW_QOS.schedule.dayStart);
  const [schedDayEnd, setSchedDayEnd] = useState(isLive ? '22:00' : PREVIEW_QOS.schedule.dayEnd);
  const [schedDayLimit, setSchedDayLimit] = useState(isLive ? '250' : String(PREVIEW_QOS.schedule.dayLimitMbps));
  const [schedNightLimit, setSchedNightLimit] = useState(isLive ? '1000' : String(PREVIEW_QOS.schedule.nightLimitMbps));

  const loadAll = useCallback(async () => {
    if (!isLive) {
      setDnsData(PREVIEW_LAN_DNS);
      setQosData(PREVIEW_QOS);
      setNewIp(PREVIEW_LAN_DNS.hostLanIp);
      setSelectedUpstream(PREVIEW_LAN_DNS.upstreamDns);
      return;
    }
    setLoading(true);
    try {
      const [dnsRes, qosRes] = await Promise.all([
        fetchLiveLanDnsStatus(adminToken),
        fetchLiveNetworkQosStatus(adminToken),
      ]);
      setDnsData(dnsRes);
      setQosData(qosRes);
      if (dnsRes.upstreamDns) setSelectedUpstream(dnsRes.upstreamDns);
      setNewIp((prev) => (prev === '192.168.1.50' && dnsRes.hostLanIp ? dnsRes.hostLanIp : prev));
      setSchedEnabled(qosRes.schedule.enabled);
      setSchedDayStart(qosRes.schedule.dayStart);
      setSchedDayEnd(qosRes.schedule.dayEnd);
      setSchedDayLimit(String(qosRes.schedule.dayLimitMbps));
      setSchedNightLimit(String(qosRes.schedule.nightLimitMbps));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'LAN-DNS / QoS Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAddDnsRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const host = newHostname.trim().toLowerCase();
    const ip = (newIp.trim() || dnsData?.hostLanIp || '').trim();
    if (!host) {
      onNotify('Bitte einen Hostnamen eingeben (z. B. cloud.nas.local).');
      return;
    }
    if (!isLive) {
      setDnsData((prev) => ({
        ...prev,
        records: [
          {
            id: `dns-${Date.now()}`,
            hostname: host,
            ip,
            source: 'manual',
            comment: newComment.trim() || 'Benutzerdefiniert',
            createdAt: new Date().toISOString(),
          },
          ...prev.records.filter((r) => r.hostname !== host),
        ],
      }));
      setNewHostname('');
      setNewComment('');
      onNotify(`Vorschau: LAN-DNS-Eintrag ${host} → ${ip} gespeichert.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction('add_dns');
    try {
      const res = await runLiveLanDnsAction(adminToken, {
        action: 'add_record',
        hostname: host,
        ip,
        comment: newComment.trim(),
      });
      setDnsData(res.status);
      setNewHostname('');
      setNewComment('');
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'DNS-Eintrag konnte nicht gespeichert werden.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteDns = async (id: string) => {
    if (!isLive) {
      setDnsData((prev) => ({ ...prev, records: prev.records.filter((r) => r.id !== id) }));
      onNotify('Vorschau: LAN-DNS-Eintrag entfernt.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction(`del-${id}`);
    try {
      const res = await runLiveLanDnsAction(adminToken, { action: 'delete_record', id });
      setDnsData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'DNS-Eintrag konnte nicht entfernt werden.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncProxyDomains = async () => {
    if (!isLive) {
      onNotify('Vorschau: Reverse-Proxy- & App-Stack-Subdomains sind bereits synchronisiert.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction('sync_proxy');
    try {
      const res = await runLiveLanDnsAction(adminToken, { action: 'sync_proxy_domains' });
      setDnsData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-Sync fehlgeschlagen.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyDnsmasq = async (upstreamOverride?: string) => {
    const upstreamDns = upstreamOverride || selectedUpstream;
    if (!isLive) {
      setSelectedUpstream(upstreamDns);
      setDnsData((prev) => ({ ...prev, upstreamDns, configApplied: true }));
      onNotify(`Vorschau: dnsmasq --test bestanden (Upstream ${upstreamDns} aktiv).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction('apply_dnsmasq');
    try {
      const res = await runLiveLanDnsAction(adminToken, { action: 'apply_dnsmasq', upstreamDns });
      setDnsData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'dnsmasq-Aktivierung fehlgeschlagen.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyQosLimit = async (iface: string, mbps: number) => {
    if (!isLive) {
      setQosData((prev) => ({
        ...prev,
        interfaces: prev.interfaces.map((i) =>
          i.name === iface
            ? { ...i, activeLimitMbps: mbps, qdisc: `qdisc cake 8002: root bandwidth ${mbps}Mbit` }
            : i
        ),
      }));
      onNotify(`Vorschau: Bandbreitenlimit ${mbps} Mbit/s (CAKE) auf ${iface} aktiviert.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction(`qos-${iface}`);
    try {
      const res = await runLiveNetworkQosAction(adminToken, {
        action: 'apply_limit',
        iface,
        limitMbps: mbps,
      });
      setQosData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'QoS-Limit konnte nicht angewendet werden.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetQosLimit = async (iface: string) => {
    if (!isLive) {
      setQosData((prev) => ({
        ...prev,
        interfaces: prev.interfaces.map((i) =>
          i.name === iface ? { ...i, activeLimitMbps: 0, qdisc: 'qdisc fq_codel 0: root' } : i
        ),
      }));
      onNotify(`Vorschau: Bandbreitenlimit auf ${iface} aufgehoben.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction(`reset-${iface}`);
    try {
      const res = await runLiveNetworkQosAction(adminToken, { action: 'reset_limit', iface });
      setQosData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'QoS-Reset fehlgeschlagen.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      action: 'save_schedule',
      enabled: schedEnabled,
      dayStart: schedDayStart,
      dayEnd: schedDayEnd,
      dayLimitMbps: Number(schedDayLimit) || 0,
      nightLimitMbps: Number(schedNightLimit) || 0,
    };
    if (!isLive) {
      setQosData((prev) => ({
        ...prev,
        schedule: {
          enabled: payload.enabled,
          dayStart: payload.dayStart,
          dayEnd: payload.dayEnd,
          dayLimitMbps: payload.dayLimitMbps,
          nightLimitMbps: payload.nightLimitMbps,
        },
      }));
      onNotify('Vorschau: Tag/Nacht-Bandbreiten-Zeitplan gespeichert.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction('save_schedule');
    try {
      const res = await runLiveNetworkQosAction(adminToken, payload);
      setQosData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Zeitplan konnte nicht gespeichert werden.');
    } finally {
      setBusyAction(null);
    }
  };

  const applyQosPreset = (label: string, enabled: boolean, dayStart: string, dayEnd: string, dayLimit: string, nightLimit: string) => {
    setSchedEnabled(enabled);
    setSchedDayStart(dayStart);
    setSchedDayEnd(dayEnd);
    setSchedDayLimit(dayLimit);
    setSchedNightLimit(nightLimit);
    onNotify(`QoS-Profil „${label}“ in den Zeitplan geladen — jetzt auf „Zeitplan speichern“ klicken.`);
  };

  const copyCmd = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      onNotify('Netzwerk-Befehl in die Zwischenablage kopiert.');
    } catch {
      onNotify('Kopieren fehlgeschlagen.');
    }
  };

  if (!dnsData || !qosData) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadAll()}
      />
    );
  }

  const completedChecks = DNS_QOS_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;

  return (
    <div className="space-y-5">
      {/* Header & Dual-View + Sub-View Switcher */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Lokales Split-DNS, Werbeblocker &amp; Bandbreiten-QoS Studio
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Host-IP {dnsData.hostLanIp} · Upstream {dnsData.upstreamDns || selectedUpstream} · {dnsData.records.length} DNS-Einträge · dnsmasq{' '}
            {dnsData.dnsmasqActive ? 'aktiv' : dnsData.dnsmasqInstalled ? 'bereit' : 'fehlt'} · tc{' '}
            {qosData.tcInstalled ? 'bereit' : 'fehlt'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#141414] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          {viewMode === 'guided' && (
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setSubView('lan-dns')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors ${
                  subView === 'lan-dns'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Split-DNS &amp; Blocker ({dnsData.records.length})
              </button>
              <button
                type="button"
                onClick={() => setSubView('qos')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors ${
                  subView === 'qos'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Gauge className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Bandbreiten-QoS ({qosData.interfaces.length})
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#181818]"
            title="Aktualisieren"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {viewMode === 'expert' ? (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-white/[0.08]">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: dnsmasq Split-DNS, Werbeblocker &amp; tc CAKE
            </h4>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {completedChecks}/{DNS_QOS_EXPERT_CHECKLIST.length} geprüft
            </span>
          </div>

          <div className="space-y-2">
            {DNS_QOS_EXPERT_CHECKLIST.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#111111] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[item.id])}
                  onChange={(e) => setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Arch / dnsmasq / Linux tc CLI-Befehle
            </div>
            {DNS_QOS_CLI_SNIPPETS.map((snippet) => (
              <div
                key={snippet.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{snippet.label}</span>
                  <button
                    type="button"
                    onClick={() => void copyCmd(snippet.cmd)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all">
                  {snippet.cmd}
                </pre>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          {/* SUBVIEW 1: LAN-DNS MANAGER + WERBEBLOCKER */}
          {subView === 'lan-dns' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
              {/* 1-Click Adblock & Upstream DNS Profiles */}
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  1-Klick Werbeblocker- &amp; Upstream-DNS-Profile
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {ADBLOCK_UPSTREAM_PROFILES.map((prof) => {
                    const active = selectedUpstream === prof.ip;
                    return (
                      <button
                        key={prof.id}
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleApplyDnsmasq(prof.ip)}
                        className={`text-left p-3 rounded-lg border transition-colors space-y-1 ${
                          active
                            ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-sky-50/50 dark:bg-sky-500/10'
                            : 'border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#111111] hover:border-[#0067C0]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">{prof.name}</div>
                        <div className="text-[11px] font-mono text-[#0067C0] dark:text-[#4CC2FF]">{prof.ip}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{prof.detail}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Lokale Split-DNS-Einträge (.nas.local) &amp; Reverse-Proxy Auto-Sync
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Synchronisiert alle Reverse-Proxy- und App-Stack-Subdomains mit 1 Klick in dnsmasq inkl. automatischer Prüfung (`dnsmasq --test`) und Rollback.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleSyncProxyDomains()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#181818] disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reverse-Proxy Auto-Sync
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleApplyDnsmasq()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    dnsmasq testen &amp; anwenden
                  </button>
                </div>
              </div>

              {/* 1-Click Split-DNS App Quick-Fill */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[11px] text-slate-500">App-Schnellvorlagen:</span>
                {SPLIT_DNS_APP_PRESETS.map((p) => (
                  <button
                    key={p.host}
                    type="button"
                    onClick={() => {
                      setNewHostname(p.host);
                      setNewIp(dnsData.hostLanIp);
                      setNewComment(p.comment);
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono text-[11px] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                  >
                    + {p.host}
                  </button>
                ))}
              </div>

              <form onSubmit={(e) => void handleAddDnsRecord(e)} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  value={newHostname}
                  onChange={(e) => setNewHostname(e.target.value)}
                  placeholder="Hostname (z. B. fotos.nas.local)"
                  className="md:col-span-4 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0]"
                />
                <input
                  type="text"
                  value={newIp}
                  onChange={(e) => setNewIp(e.target.value)}
                  placeholder="Ziel-IPv4 (z. B. 192.168.1.50)"
                  className="md:col-span-3 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0]"
                />
                <input
                  type="text"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Kommentar (optional)"
                  className="md:col-span-3 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0]"
                />
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-white dark:text-black rounded-lg hover:opacity-90 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Hinzufügen
                </button>
              </form>

              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-[#111111] text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">Hostname</th>
                        <th className="px-3.5 py-2.5 font-medium">Ziel-IPv4</th>
                        <th className="px-3.5 py-2.5 font-medium">Quelle &amp; Hinweis</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Entfernen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {dnsData.records.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3.5 py-5 text-center text-slate-500 dark:text-slate-400">
                            Noch keine LAN-DNS-Einträge vorhanden. Klicke auf „Reverse-Proxy Auto-Sync“ oder lege oben einen Eintrag an.
                          </td>
                        </tr>
                      ) : (
                        dnsData.records.map((rec) => (
                          <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                            <td className="px-3.5 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                              {rec.hostname}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {rec.ip}
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-500 dark:text-slate-400">
                              {rec.source === 'reverse-proxy' ? 'Reverse-Proxy Auto-Sync' : 'Manuell'} · {rec.comment}
                            </td>
                            <td className="px-3.5 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => void handleDeleteDns(rec.id)}
                                disabled={busyAction !== null}
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                                title="Eintrag löschen"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* SUBVIEW 2: NETWORK QOS (tc CAKE/TBF) */}
          {subView === 'qos' && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
              <section className="xl:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Live Bandbreitenlimit pro Netzwerkschnittstelle (Linux tc CAKE / TBF)
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Drosselt Cloud-Backups oder Bulk-Transfers direkt im Linux-Kernel, damit Video-Calls, SMB und Streaming ruckelfrei bleiben.
                  </p>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-white/[0.08] border border-slate-200 dark:border-white/[0.08] rounded-lg">
                  {qosData.interfaces.map((iface) => {
                    const draftVal = limitDrafts[iface.name] ?? String(iface.activeLimitMbps || 200);
                    return (
                      <div key={iface.name} className="p-4 flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {iface.name}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                Link: {iface.state} · Limit:{' '}
                                {iface.activeLimitMbps > 0 ? `${iface.activeLimitMbps} Mbit/s` : 'Unbegrenzt'}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate max-w-xl">
                              {iface.qdisc}
                            </div>
                          </div>
                          {iface.activeLimitMbps > 0 && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleResetQosLimit(iface.name)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#181818]"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              1-Klick-Reset (Vollgas)
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {[50, 150, 300, 500].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleApplyQosLimit(iface.name, preset)}
                              className="px-2.5 py-1 text-[11px] font-mono tabular-nums rounded-md border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-300 hover:border-[#0067C0]"
                            >
                              {preset} Mbit/s
                            </button>
                          ))}
                          <div className="flex items-center gap-1.5 ml-auto">
                            <input
                              type="number"
                              min={1}
                              max={10000}
                              value={draftVal}
                              onChange={(e) =>
                                setLimitDrafts((prev) => ({ ...prev, [iface.name]: e.target.value }))
                              }
                              className="w-24 px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                            />
                            <span className="text-[11px] text-slate-400">Mbit/s</span>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleApplyQosLimit(iface.name, Math.max(1, Number(draftVal) || 100))}
                              className="px-3 py-1 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-md"
                            >
                              Anwenden
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <form
                onSubmit={(e) => void handleSaveSchedule(e)}
                className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4 h-fit"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                    Tag/Nacht-Zeitplan
                  </h4>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={schedEnabled}
                      onChange={(e) => setSchedEnabled(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Aktiv
                  </label>
                </div>

                {/* 1-Click QoS Profiles */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyQosPreset('Home-Office', true, '08:00', '22:00', '250', '0')}
                    className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] hover:border-[#0067C0]"
                  >
                    Home-Office (250/Frei)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQosPreset('Streaming & Gaming', true, '16:00', '23:30', '150', '500')}
                    className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] hover:border-[#0067C0]"
                  >
                    Streaming (150/500)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQosPreset('Vollgas unbegrenzt', false, '08:00', '22:00', '0', '0')}
                    className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] hover:border-[#0067C0]"
                  >
                    Unbegrenzt
                  </button>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tagsüber Bandbreite für Backups begrenzen, nachts mit voller Geschwindigkeit (0 = unbegrenzt) sichern.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Tag-Beginn</label>
                    <input
                      type="time"
                      value={schedDayStart}
                      onChange={(e) => setSchedDayStart(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Tag-Ende</label>
                    <input
                      type="time"
                      value={schedDayEnd}
                      onChange={(e) => setSchedDayEnd(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Tag-Limit (Mbit/s)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={schedDayLimit}
                      onChange={(e) => setSchedDayLimit(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Nacht-Limit (0 = frei)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={schedNightLimit}
                      onChange={(e) => setSchedNightLimit(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  Zeitplan speichern
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
};
