import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Globe,
  HardDrive,
  LayoutGrid,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Table2,
  Trash2,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  ARCTIS_CURRENT_CODENAME,
  ARCTIS_CURRENT_VERSION,
} from '../../data/releaseHistory';
import {
  fetchLiveFleetStatus,
  FleetNodeRecord,
  FleetRemoteActionType,
  FleetStatusResponse,
  LiveConnectionMode,
  mutateLiveFleetNode,
  probeLiveFleetAll,
  runLiveFleetNodeAction,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface MultiNasFleetPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  hostname: string;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function buildPreviewFleet(hostname: string): FleetStatusResponse {
  const now = new Date().toISOString();
  return {
    ok: true,
    checkedAt: now,
    summary: { total: 3, online: 2, degraded: 1, offline: 0 },
    nodes: [
      {
        id: 'local-primary',
        name: `${hostname} (Dieser Host)`,
        baseUrl: `http://${hostname}:3000`,
        role: 'primary',
        location: 'Lokal · Rack A',
        hasToken: true,
        isLocal: true,
        lastCheckedAt: now,
        lastStatus: 'online',
        lastLatencyMs: 0,
        lastError: null,
        lastTelemetry: {
          hostname,
          version: ARCTIS_CURRENT_VERSION,
          codename: ARCTIS_CURRENT_CODENAME,
          uptimeSec: 1248000,
          cpuPct: 14,
          memUsedPct: 42,
          poolCount: 2,
          degradedPools: 0,
          pools: [
            { name: 'tank', health: 'ONLINE', cap: '48%' },
            { name: 'nvme-fast', health: 'ONLINE', cap: '31%' },
          ],
        },
      },
      {
        id: 'preview-replica-1',
        name: 'arctis-backup-02',
        baseUrl: 'https://10.66.66.12:3000',
        role: 'replica',
        location: 'Offsite · WireGuard',
        hasToken: true,
        lastCheckedAt: now,
        lastStatus: 'online',
        lastLatencyMs: 19,
        lastError: null,
        lastTelemetry: {
          hostname: 'arctis-backup-02',
          version: ARCTIS_CURRENT_VERSION,
          codename: ARCTIS_CURRENT_CODENAME,
          uptimeSec: 892000,
          cpuPct: 8,
          memUsedPct: 36,
          poolCount: 1,
          degradedPools: 0,
          pools: [{ name: 'offsite-zfs', health: 'ONLINE', cap: '61%' }],
        },
      },
      {
        id: 'preview-edge-1',
        name: 'arctis-studio-03',
        baseUrl: 'http://192.168.10.24:3000',
        role: 'edge',
        location: 'Büro · 10GbE',
        hasToken: true,
        lastCheckedAt: now,
        lastStatus: 'degraded',
        lastLatencyMs: 6,
        lastError: 'Pool scratch zu 89 % belegt · Version-Drift (Update empfohlen)',
        lastTelemetry: {
          hostname: 'arctis-studio-03',
          version: '2.91.0',
          codename: 'Polusa Emberizo',
          uptimeSec: 215000,
          cpuPct: 33,
          memUsedPct: 68,
          poolCount: 1,
          degradedPools: 0,
          pools: [{ name: 'scratch', health: 'ONLINE', cap: '89%' }],
        },
      },
    ],
  };
}

export const MultiNasFleetPanel: React.FC<MultiNasFleetPanelProps> = ({
  connectionMode,
  adminToken,
  hostname,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [fleet, setFleet] = useState<FleetStatusResponse>(() => buildPreviewFleet(hostname));
  const [busy, setBusy] = useState(false);
  const [remoteBusyKey, setRemoteBusyKey] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'compare' | 'cards'>('compare');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'attention'>('all');
  const [remoteLog, setRemoteLog] = useState<Array<{ id: string; time: string; node: string; message: string; ok: boolean }>>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [formName, setFormName] = useState('');
  const [formUrl, setFormUrl] = useState('http://192.168.1.20:3000');
  const [formRole, setFormRole] = useState<'replica' | 'backup' | 'member' | 'edge'>('replica');
  const [formLocation, setFormLocation] = useState('');
  const [formToken, setFormToken] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFleet = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetchLiveFleetStatus(adminToken);
      setFleet(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Flotten-Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  }, [adminToken, isLive, onRequireAuth]);

  useEffect(() => {
    void loadFleet();
  }, [loadFleet]);

  const handleProbeAll = async () => {
    if (!isLive) {
      onNotify?.('Alle 3 Flotten-Knoten geprüft (Vorschau-Modus).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await probeLiveFleetAll(adminToken);
      setFleet(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Flotten-Prüfung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formUrl.trim()) {
      setErrorMsg('Bitte Knotennamen und Ziel-URL angeben.');
      return;
    }
    if (!isLive) {
      const fake: FleetNodeRecord = {
        id: `prev-${Date.now()}`,
        name: formName.trim(),
        baseUrl: formUrl.trim(),
        role: formRole,
        location: formLocation.trim() || 'LAN',
        hasToken: Boolean(formToken.trim()),
        lastCheckedAt: new Date().toISOString(),
        lastStatus: 'online',
        lastLatencyMs: 11,
        lastError: null,
        lastTelemetry: {
          hostname: formName.trim(),
          version: ARCTIS_CURRENT_VERSION,
          codename: ARCTIS_CURRENT_CODENAME,
          uptimeSec: 43200,
          cpuPct: 12,
          memUsedPct: 38,
          poolCount: 1,
          degradedPools: 0,
          pools: [{ name: 'tank', health: 'ONLINE', cap: '41%' }],
        },
      };
      setFleet((prev) => ({
        ...prev,
        summary: { ...prev.summary, total: prev.summary.total + 1, online: prev.summary.online + 1 },
        nodes: [...prev.nodes, fake],
      }));
      setShowAdd(false);
      setFormName('');
      setFormToken('');
      onNotify?.(`Knoten „${fake.name}“ im Vorschau-Modus hinzugefügt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await mutateLiveFleetNode(adminToken, {
        action: 'add',
        name: formName.trim(),
        baseUrl: formUrl.trim(),
        role: formRole,
        location: formLocation.trim(),
        token: formToken.trim() || undefined,
      });
      setFleet(res.status);
      setShowAdd(false);
      setFormName('');
      setFormToken('');
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Knoten konnte nicht hinzugefügt werden.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNode = async (node: FleetNodeRecord) => {
    if (node.isLocal) return;
    if (!isLive) {
      setFleet((prev) => {
        const nodes = prev.nodes.filter((n) => n.id !== node.id);
        return {
          ...prev,
          nodes,
          summary: {
            total: nodes.length,
            online: nodes.filter((n) => n.lastStatus === 'online').length,
            degraded: nodes.filter((n) => n.lastStatus === 'degraded').length,
            offline: nodes.filter((n) => n.lastStatus === 'offline').length,
          },
        };
      });
      onNotify?.(`Knoten „${node.name}“ entfernt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await mutateLiveFleetNode(adminToken, { action: 'delete', id: node.id });
      setFleet(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoteAction = async (node: FleetNodeRecord, action: FleetRemoteActionType) => {
    const busyId = `${node.id}:${action}`;
    setRemoteBusyKey(busyId);
    setErrorMsg(null);
    const labelMap: Record<FleetRemoteActionType, string> = {
      probe_telemetry: 'Live-Check',
      preflight_scan: 'Pre-Flight-Diagnose',
      pacman_check: 'Update-Prüfung',
      zfs_scrub: 'ZFS Pool-Scrub',
    };
    const nowTime = new Date().toLocaleTimeString('de-DE');
    if (!isLive) {
      const msg = `${labelMap[action]} auf „${node.name}“ abgeschlossen (Vorschau · ${node.lastLatencyMs ?? 12} ms).`;
      setRemoteLog((prev) => [{ id: `${Date.now()}`, time: nowTime, node: node.name, message: msg, ok: true }, ...prev].slice(0, 8));
      onNotify?.(msg);
      setRemoteBusyKey(null);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      setRemoteBusyKey(null);
      return;
    }
    try {
      const res = await runLiveFleetNodeAction(adminToken, { nodeId: node.id, action });
      if (res.status) setFleet(res.status);
      const msg = res.detail ? `${res.message} (${res.detail})` : res.message;
      setRemoteLog((prev) => [{ id: `${Date.now()}`, time: nowTime, node: node.name, message: msg, ok: res.ok }, ...prev].slice(0, 8));
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Remote-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else {
        setErrorMsg(msg);
        setRemoteLog((prev) => [{ id: `${Date.now()}`, time: nowTime, node: node.name, message: msg, ok: false }, ...prev].slice(0, 8));
      }
    } finally {
      setRemoteBusyKey(null);
    }
  };

  const filteredNodes = fleet.nodes.filter((n) => {
    if (statusFilter === 'online') return n.lastStatus === 'online';
    if (statusFilter === 'attention') {
      return n.lastStatus !== 'online' || (n.lastTelemetry?.version && n.lastTelemetry.version !== ARCTIS_CURRENT_VERSION);
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Multi-NAS Flottenverwaltung & Version-Drift Studio"
        subtitle="Zentrale Überwachung aller ArctisOS-Standorte, WireGuard-Replikas, Pool-Auslastung & Release-Parität"
        versionTag="v3.10.0 Norda Tetrao"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Flotten-Knoten',
            value: String(fleet.summary.total),
            sublabel: `${fleet.summary.online} online`,
            tone: fleet.summary.offline > 0 ? 'crit' : fleet.summary.degraded > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Auffällige Nodes',
            value: String(fleet.summary.degraded + fleet.summary.offline),
            sublabel: 'Drift / Warnung',
            tone: fleet.summary.degraded + fleet.summary.offline > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Referenz-Release',
            value: `v${ARCTIS_CURRENT_VERSION}`,
            sublabel: ARCTIS_CURRENT_CODENAME,
          },
          {
            label: 'Ansicht',
            value: viewMode === 'compare' ? 'Vergleich' : 'Karten',
            sublabel: `Filter: ${statusFilter}`,
          },
        ]}
        templates={[
          {
            id: 'tpl-fleet-probe',
            title: 'Alle Standorte live anpingen',
            description: 'Prüft Latenz, API-Version und ZFS-Pool-Zustand der gesamten Flotte.',
            actionLabel: 'Flotte prüfen',
            onApply: () => void handleProbeAll(),
          },
          {
            id: 'tpl-fleet-attention',
            title: 'Nur Drift- & Problem-Knoten zeigen',
            description: 'Filtert die Matrix auf Hosts mit Version-Drift oder hoher Pool-Belegung.',
            actionLabel: 'Drift filtern',
            onApply: () => {
              setStatusFilter('attention');
              setViewMode('compare');
              onNotify?.('Flotten-Ansicht auf auffällige Knoten gefiltert.');
            },
          },
          {
            id: 'tpl-fleet-add',
            title: 'Neuen Offsite-Replica-Host anbinden',
            description: 'Öffnet den Registrierungs-Dialog für WireGuard- oder LAN-Peers.',
            actionLabel: 'Host hinzufügen',
            onApply: () => {
              setShowAdd(true);
              setFormRole('replica');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-fleet-wg',
            title: 'WireGuard-Tunnel zu Offsite-NAS-Peers prüfen',
            description: 'Verifiziert aktuelle Handshakes und Transferraten zu Replikations-Hosts.',
            command: 'wg show all latest-handshakes 2>/dev/null || ip -br addr',
          },
          {
            id: 'cli-fleet-api',
            title: 'Lokale ArctisOS API-Health & Version abfragen',
            description: 'Bestätigt laufende API-Version und Codename auf Port 3000.',
            command: 'curl -fsS http://127.0.0.1:3000/api/health | head -c 400',
          },
          {
            id: 'cli-fleet-ssh',
            title: 'SSH-Batch-Reachability für Replikations-Peers',
            description: 'Prüft bekannte Host-Keys für zfs send/receive Automatisierungen.',
            command: 'ssh-keygen -F 10.66.66.12 2>/dev/null || echo "Peer noch nicht in known_hosts"',
          },
        ]}
        reportFilename="arctisos-multi-nas-fleet-audit.txt"
        buildReportText={() =>
          [
            `ArctisOS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Multi-NAS Fleet Audit`,
            `Knoten: ${fleet.summary.total} | Online: ${fleet.summary.online} | Degraded: ${fleet.summary.degraded} | Offline: ${fleet.summary.offline}`,
            ...fleet.nodes.map((n) => `- ${n.name} (${n.role}) [${n.lastStatus}] v${n.lastTelemetry?.version ?? '?'} ${n.baseUrl}`),
          ].join('\n')
        }
        onNotify={onNotify}
      />
      {/* Header Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-sky-500" />
              <span>Multi-NAS Flottenverwaltung</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Überwache mehrere ArctisOS-Hosts zentral auf Version-Drift, ZFS-Pool-Zustand, Latenz und Ausfälle.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleProbeAll()}
              className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Alle prüfen</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAdd((s) => !s)}
              className="min-h-[38px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>NAS-Knoten hinzufügen</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs">
          <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
            <div className="text-slate-500 dark:text-slate-400">Knoten gesamt</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-0.5">{fleet.summary.total}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
            <div className="text-slate-500 dark:text-slate-400">Online</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {fleet.summary.online}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
            <div className="text-slate-500 dark:text-slate-400">Degradiert / Drift</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-500 mt-0.5">
              {fleet.summary.degraded}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
            <div className="text-slate-500 dark:text-slate-400">Offline</div>
            <div className="text-xl font-bold font-mono tabular-nums text-rose-500 mt-0.5">
              {fleet.summary.offline}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Add Node Inline Form */}
        {showAdd && (
          <form onSubmit={handleAddNode} className="mt-4 pt-4 border-t border-slate-200 dark:border-white/10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Knotenname</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="z. B. arctis-backup-02"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Host-URL (LAN / WireGuard)</label>
              <input
                type="url"
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                placeholder="http://10.66.66.12:3000"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Rolle</label>
              <select
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as typeof formRole)}
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs"
              >
                <option value="replica">ZFS-Replikationsziel</option>
                <option value="backup">Offsite-Backup-NAS</option>
                <option value="member">Cluster-Knoten</option>
                <option value="edge">Standort-Edge-NAS</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Standort / Notiz</label>
              <input
                type="text"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="z. B. Keller-Rack / WireGuard"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Optionaler Bearer-Token (gespeichert 0600)</label>
              <input
                type="password"
                value={formToken}
                onChange={(e) => setFormToken(e.target.value)}
                placeholder="Optional für erweiterte Telemetrie"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[38px] rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
              >
                Speichern & prüfen
              </button>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium"
              >
                Abbrechen
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Filter & View Switch Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] text-xs">
          {(
            [
              { id: 'all', label: `Alle (${fleet.nodes.length})` },
              { id: 'online', label: `Online (${fleet.summary.online})` },
              { id: 'attention', label: 'Warnung / Drift' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                statusFilter === f.id
                  ? 'bg-[#0077e6] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] text-xs">
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`px-3 py-1.5 rounded-md font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
              viewMode === 'compare'
                ? 'bg-[#0077e6] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Direktvergleich</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-3 py-1.5 rounded-md font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
              viewMode === 'cards'
                ? 'bg-[#0077e6] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Karten</span>
          </button>
        </div>
      </div>

      {/* Side-by-Side Comparison Matrix */}
      {viewMode === 'compare' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-semibold">NAS-Knoten &amp; Standort</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Version / Drift</th>
                  <th className="py-2.5 px-3 font-semibold text-right">CPU</th>
                  <th className="py-2.5 px-3 font-semibold text-right">RAM</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Latenz</th>
                  <th className="py-2.5 px-3 font-semibold">Pools</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Remote-Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {filteredNodes.map((node) => {
                  const t = node.lastTelemetry;
                  const drift = Boolean(t?.version && t.version !== ARCTIS_CURRENT_VERSION && t.version !== '—');
                  return (
                    <tr key={node.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">{node.name}</div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {node.role} {node.location ? `· ${node.location}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold">
                        <span
                          className={
                            node.lastStatus === 'online'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : node.lastStatus === 'degraded'
                              ? 'text-amber-500'
                              : 'text-rose-500'
                          }
                        >
                          {node.lastStatus.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums">
                        <div className={drift ? 'text-amber-500 font-semibold' : 'text-slate-800 dark:text-slate-200'}>
                          v{t?.version || '—'}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          {drift ? `Drift zu v${ARCTIS_CURRENT_VERSION}` : 'Aktuell'}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right">
                        {t?.cpuPct ?? '—'}%
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right">
                        {t?.memUsedPct ?? '—'}%
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-right">
                        {node.lastLatencyMs !== null ? `${node.lastLatencyMs} ms` : '—'}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px]">
                        {t && t.pools.length > 0
                          ? t.pools.map((p) => `${p.name} (${p.cap})`).join(' · ')
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={remoteBusyKey !== null}
                            onClick={() => void handleRemoteAction(node, 'probe_telemetry')}
                            title="Live-Telemetrie prüfen"
                            className="px-2 py-1 rounded border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <Activity className="w-3 h-3 text-sky-500" />
                            <span>Check</span>
                          </button>
                          <button
                            type="button"
                            disabled={remoteBusyKey !== null}
                            onClick={() => void handleRemoteAction(node, 'preflight_scan')}
                            title="Pre-Flight Systemdiagnose ausführen"
                            className="px-2 py-1 rounded border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <ShieldCheck className="w-3 h-3 text-emerald-500" />
                            <span>Pre-Flight</span>
                          </button>
                          <button
                            type="button"
                            disabled={remoteBusyKey !== null}
                            onClick={() => void handleRemoteAction(node, 'pacman_check')}
                            title="Arch-Paket-Updates prüfen"
                            className="px-2 py-1 rounded border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <Zap className="w-3 h-3 text-amber-500" />
                            <span>Updates</span>
                          </button>
                          {!node.isLocal && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteNode(node)}
                              title="Knoten entfernen"
                              className="p-1 rounded text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Node Cards Grid */}
      {viewMode === 'cards' && (
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredNodes.map((node) => {
          const t = node.lastTelemetry;
          const versionDrift = t?.version && t.version !== ARCTIS_CURRENT_VERSION && t.version !== '—';
          return (
            <div
              key={node.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2 truncate">
                      {node.lastStatus === 'offline' ? (
                        <WifiOff className="w-4 h-4 text-rose-500 shrink-0" />
                      ) : (
                        <Server className="w-4 h-4 text-sky-500 shrink-0" />
                      )}
                      <span className="truncate">{node.name}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {node.baseUrl} · {node.role} {node.location ? `· ${node.location}` : ''}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-bold shrink-0 ${
                      node.lastStatus === 'online'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : node.lastStatus === 'degraded'
                        ? 'text-amber-500'
                        : 'text-rose-500'
                    }`}
                  >
                    {node.lastStatus.toUpperCase()}
                  </span>
                </div>

                {/* Telemetry Grid */}
                <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums pt-1 border-t border-slate-100 dark:border-white/[0.06]">
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Version</div>
                    <div className={versionDrift ? 'text-amber-500 font-semibold' : ''}>
                      v{t?.version || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">CPU / RAM</div>
                    <div>
                      {t?.cpuPct ?? '—'}% / {t?.memUsedPct ?? '—'}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-slate-400">Latenz</div>
                    <div>{node.lastLatencyMs !== null ? `${node.lastLatencyMs} ms` : '—'}</div>
                  </div>
                </div>

                {/* Pools List */}
                {t && t.pools.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {t.pools.map((p) => (
                      <div
                        key={p.name}
                        className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-white/[0.03]"
                      >
                        <span className="font-mono flex items-center gap-1.5">
                          <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                          {p.name}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {p.cap} ·{' '}
                          <span className={p.health === 'ONLINE' ? 'text-emerald-500' : 'text-rose-500'}>
                            {p.health}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {node.lastError && (
                  <div className="text-xs text-amber-600 dark:text-amber-400">
                    Hinweis: {node.lastError}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06] text-[11px] text-slate-400">
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={remoteBusyKey !== null}
                    onClick={() => void handleRemoteAction(node, 'preflight_scan')}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 font-medium"
                  >
                    Pre-Flight
                  </button>
                  <button
                    type="button"
                    disabled={remoteBusyKey !== null}
                    onClick={() => void handleRemoteAction(node, 'zfs_scrub')}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 font-medium"
                  >
                    Scrub
                  </button>
                </div>
                {!node.isLocal && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteNode(node)}
                    className="text-rose-500 hover:text-rose-400 inline-flex items-center gap-1 font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Entfernen</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Remote Action Execution Log */}
      {remoteLog.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Protokoll der Remote-Flottenaktionen</span>
            <button
              type="button"
              onClick={() => setRemoteLog([])}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Leeren
            </button>
          </div>
          <div className="space-y-1.5 font-mono text-[11px]">
            {remoteLog.map((entry) => (
              <div key={entry.id} className="flex items-start justify-between gap-3 py-1 border-t border-slate-100 dark:border-white/[0.06]">
                <span className={entry.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                  [{entry.time}] {entry.node}: {entry.message}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
