import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Globe,
  Plus,
  RefreshCw,
  Server,
  Settings2,
  ShieldCheck,
  Trash2,
  Wifi,
} from 'lucide-react';
import { CmsFleetPolicy, CmsManagedNode, MultiNasCmsStatus } from '../../types/nas';
import {
  fetchLiveCmsStatus,
  LiveConnectionMode,
  runLiveCmsAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { ARCTIS_CURRENT_VERSION } from '../../data/releaseHistory';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface MultiNasCmsPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const MultiNasCmsPanel: React.FC<MultiNasCmsPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<MultiNasCmsStatus | null>(null);
  const [previewNodes, setPreviewNodes] = useState<CmsManagedNode[]>([]);
  const [policy, setPolicy] = useState<CmsFleetPolicy>({
    ntpServer: 'ptbtime1.ptb.de',
    syslogTarget: '10.11.0.10:514',
    smartTempWarnC: 52,
    enforce2fa: true,
    autoSecurityUpdates: false,
  });
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [step, setStep] = useState(0);

  // Enroll Wizard state
  const [nodeName, setNodeName] = useState('arctis-offsite-02');
  const [nodeUrl, setNodeUrl] = useState('https://10.11.0.220:3000');
  const [nodeSite, setNodeSite] = useState('Standort Köln-Süd');
  const [nodeGroup, setNodeGroup] = useState('Offsite-Backup');
  const [nodeToken, setNodeToken] = useState('');
  const [applyPolicy, setApplyPolicy] = useState(true);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const res = await fetchLiveCmsStatus(adminToken);
      setStatus(res);
      if (res.policy) setPolicy(res.policy);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setLoading(false);
    }
  }, [adminToken, connectionMode, onRequireAuth]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const nodes = connectionMode === 'live-host' ? status?.nodes || [] : previewNodes;
  const onlineCount = nodes.filter((n) => n.status === 'online').length;
  const warnCount = nodes.filter((n) => n.status !== 'online').length;

  const execCms = async (payload: Record<string, unknown>, idTag = 'cms') => {
    if (connectionMode !== 'live-host') {
      const act = String(payload.action);
      if (act === 'enroll-node') {
        setPreviewNodes((prev) => [
          {
            id: `cms-${Date.now().toString(36)}`,
            name: String(payload.name),
            url: String(payload.url),
            site: String(payload.site),
            group: String(payload.group),
            version: ARCTIS_CURRENT_VERSION,
            status: 'online',
            cpuPct: 14,
            ramPct: 36,
            storageUsedTb: 11.4,
            storageTotalTb: 24,
            smartWarnings: 0,
            pendingUpdates: 0,
            lastHeartbeatAt: new Date().toISOString(),
            hasToken: Boolean(payload.apiToken),
            policyApplied: Boolean(payload.applyPolicy),
          },
          ...prev,
        ]);
        setShowWizard(false);
        setNodeToken('');
      } else if (act === 'poll-node') {
        setPreviewNodes((prev) =>
          prev.map((n) => (n.id === payload.id ? { ...n, lastHeartbeatAt: new Date().toISOString(), status: 'online' } : n))
        );
      } else if (act === 'remove-node') {
        setPreviewNodes((prev) => prev.filter((n) => n.id !== payload.id));
      } else if (act === 'save-policy') {
        setPreviewNodes((prev) => prev.map((n) => ({ ...n, policyApplied: true })));
      }
      onNotify(`CMS-Aktion "${act}" erfolgreich ausgeführt.`);
      return;
    }

    setBusyId(idTag);
    try {
      const res = await runLiveCmsAction(adminToken, payload);
      onNotify(res.message);
      if (payload.action === 'enroll-node') {
        setShowWizard(false);
        setNodeToken('');
      }
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'CMS-Aktion fehlgeschlagen.');
    } finally {
      setBusyId(null);
    }
  };

  const enrollSteps = [
    {
      id: 'endpoint',
      title: 'Standort & Ziel-NAS',
      description: 'URL, Standort & Gruppe',
      canProceed: Boolean(nodeName.trim() && /^https?:\/\//i.test(nodeUrl.trim())),
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">NAS-Name</label>
              <input
                type="text"
                value={nodeName}
                onChange={(e) => setNodeName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Verwaltungs-URL</label>
              <input
                type="text"
                value={nodeUrl}
                onChange={(e) => setNodeUrl(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
                placeholder="https://10.11.0.220:3000"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Standort</label>
              <input
                type="text"
                value={nodeSite}
                onChange={(e) => setNodeSite(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Gruppe</label>
              <input
                type="text"
                value={nodeGroup}
                onChange={(e) => setNodeGroup(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'auth',
      title: 'API-Token & Richtlinie',
      description: 'Verschlüsselte 0600-Ablage',
      canProceed: true,
      content: (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              ArctisOS API-Token des Ziel-NAS (wird serverseitig 0600 geschützt gespeichert)
            </label>
            <input
              type="password"
              value={nodeToken}
              onChange={(e) => setNodeToken(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              placeholder="Optional für geschützte Telemetrie-Abrufe"
            />
          </div>
          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer">
            <input type="checkbox" checked={applyPolicy} onChange={(e) => setApplyPolicy(e.target.checked)} className="mt-0.5" />
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Globale CMS-Flottenrichtlinie sofort zuweisen
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Synchronisiert NTP ({policy.ntpServer}), SMART-Warngrenze ({policy.smartTempWarnC} °C) und Sicherheits-Baseline.
              </div>
            </div>
          </label>
        </div>
      ),
    },
    {
      id: 'summary',
      title: 'Zusammenfassung',
      description: 'In CMS aufnehmen',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'NAS-Name', value: nodeName },
            { label: 'Ziel-URL', value: nodeUrl, mono: true },
            { label: 'Standort / Gruppe', value: `${nodeSite} · ${nodeGroup}` },
            { label: 'API-Token', value: nodeToken ? 'Hinterlegt (serverseitig geschützt)' : 'Ohne Token (/api/health)' },
            { label: 'Flottenrichtlinie', value: applyPolicy ? 'Automatisch anwenden' : 'Manuell' },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Multi-NAS-Zentrale (CMS) & Flotten-Richtlinien Studio"
        subtitle="Zentrale Standort-Überwachung, Live-Heartbeat-Polling & globale Sicherheits-Baselines für ArctisOS-Flotten."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-multi-nas-cms.txt"
        buildReportText={() =>
          [
            `ArctisOS Multi-NAS CMS Flottenbericht`,
            `Zentrale: ${status?.localHostname || 'arctis-nas'} (v${status?.localVersion || ARCTIS_CURRENT_VERSION})`,
            `Standorte: ${nodes.length} · Online: ${onlineCount} · Warnung/Offline: ${warnCount}`,
            `Richtlinie: NTP=${policy.ntpServer} · Syslog=${policy.syslogTarget} · SMART=${policy.smartTempWarnC}C · 2FA=${policy.enforce2fa}`,
            ...nodes.map((n) => `  ${n.name} [${n.status.toUpperCase()}]: ${n.url} · ${n.site} (${n.group}) v${n.version}`),
          ].join('\n')
        }
        kpis={[
          { label: 'CMS-Standorte', value: `${nodes.length}`, sublabel: `${onlineCount} Online`, tone: warnCount > 0 ? 'warn' : 'ok' },
          { label: 'Warnungen / Offline', value: `${warnCount}`, sublabel: warnCount === 0 ? 'Flotte stabil' : 'Prüfen', tone: warnCount > 0 ? 'warn' : 'ok' },
          { label: 'Flotten-2FA', value: policy.enforce2fa ? 'Pflicht' : 'Optional', sublabel: `SMART ${policy.smartTempWarnC} °C`, tone: policy.enforce2fa ? 'ok' : 'warn' },
          { label: 'NTP-Zeitquelle', value: policy.ntpServer, sublabel: connectionMode === 'live-host' ? 'Live-Host' : 'Vorschau' },
        ]}
        templates={[
          {
            id: 'cms-enroll-offsite',
            title: 'Offsite-Backup-NAS koppeln',
            description: 'Öffnet den 3-Schritte-CMS-Assistenten mit Offsite-Backup-Profil und automatischer Richtlinie.',
            actionLabel: 'Assistent öffnen',
            onApply: () => {
              setNodeName('arctis-offsite-02');
              setNodeSite('Standort Offsite-DR');
              setNodeGroup('Offsite-Backup');
              setApplyPolicy(true);
              setStep(0);
              setShowWizard(true);
              onNotify('CMS-Assistent für Offsite-Backup-Standort geöffnet.');
            },
          },
          {
            id: 'cms-hardened-policy',
            title: 'Enterprise-Baseline (2FA + PTB-NTP)',
            description: 'Setzt ptbtime1.ptb.de, 50 °C SMART-Alarm und Hardware-2FA-Pflicht für alle Standorte.',
            actionLabel: 'Baseline laden',
            onApply: () => {
              setPolicy((prev) => ({
                ...prev,
                ntpServer: 'ptbtime1.ptb.de',
                smartTempWarnC: 50,
                enforce2fa: true,
                autoSecurityUpdates: true,
              }));
              onNotify('Enterprise-Flottenrichtlinie (2FA + 50 °C SMART + PTB-NTP) vorbelegt.');
            },
          },
          {
            id: 'cms-refresh-fleet',
            title: 'Flotten-Heartbeats prüfen',
            description: 'Aktualisiert den Status aller eingebundenen ArctisOS-Standorte vom CMS-Endpunkt.',
            actionLabel: 'Neu einlesen',
            onApply: () => {
              void loadStatus();
              onNotify('CMS-Flottenstatus aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cms-health',
            title: 'Remote-NAS Healthcheck (/api/health)',
            command: `curl -sk ${nodeUrl}/api/health`,
            description: 'Prüft Erreichbarkeit, Version und API-Antwortzeit des Ziel-NAS über LAN/WireGuard.',
          },
          {
            id: 'cms-ntp',
            title: 'NTP-Zeitsynchronisation (systemd-timesyncd)',
            command: 'timedatectl status',
            description: 'Verifiziert exakte Zeitsynchronität für Kerberos, 2FA-TOTP und Snapshot-Zeitstempel.',
          },
          {
            id: 'cms-journal',
            title: 'ArctisOS Daemon-Journal (letzte 40 Zeilen)',
            command: 'journalctl -u arctis-nas -n 40 --no-pager',
            description: 'Zeigt CMS-Polling-Logs, TLS-Handshakes und Richtlinien-Verteilungen im Detail.',
          },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Multi-NAS-Zentrale (CMS — Synology CMS / QNAP Q’center Stil)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Zentrale Flottenüberwachung, Live-Heartbeat-Polling und globale Gruppenrichtlinien (NTP, Syslog, SMART-Alarme, 2FA-Pflicht) für mehrere ArctisOS-Standorte.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => {
              setStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            NAS-Standort hinzufügen
          </button>
        </div>
      </div>

      {/* Fleet KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
          <div className="text-[11px] text-slate-500">CMS-Zentrale (Lokal)</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 truncate">
            {status?.localHostname || 'arctis-nas'} (v{status?.localVersion || ARCTIS_CURRENT_VERSION})
          </div>
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
          <div className="text-[11px] text-slate-500">Verwaltete Standorte</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{nodes.length}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
          <div className="text-[11px] text-slate-500">Online</div>
          <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">{onlineCount}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
          <div className="text-[11px] text-slate-500">Warnung / Offline</div>
          <div className="text-lg font-semibold text-amber-600 dark:text-amber-400 mt-0.5">{warnCount}</div>
        </div>
      </div>

      {/* Managed Nodes */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          Verbundene ArctisOS-Standorte ({nodes.length})
        </div>
        {nodes.length === 0 ? (
          <div className="text-xs text-slate-500 py-5 text-center">
            Noch keine Remote-NAS-Instanzen gekoppelt. Klicke auf „NAS-Standort hinzufügen“, um einen weiteren ArctisOS-Host einzubinden.
          </div>
        ) : (
          <div className="space-y-2.5">
            {nodes.map((n) => (
              <div
                key={n.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{n.name}</span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                        n.status === 'online'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {n.status.toUpperCase()}
                    </span>
                    <span className="px-2 py-0.5 text-[10px] rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                      v{n.version} · {n.site} ({n.group})
                    </span>
                    {n.policyApplied && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" /> Policy aktiv
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {n.url} · Letzter Heartbeat: {n.lastHeartbeatAt ? new Date(n.lastHeartbeatAt).toLocaleString('de-DE') : 'noch ausstehend'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === n.id}
                    onClick={() => execCms({ action: 'poll-node', id: n.id }, n.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
                  >
                    <Wifi className="w-3.5 h-3.5" /> Heartbeat prüfen
                  </button>
                  <button
                    type="button"
                    onClick={() => execCms({ action: 'remove-node', id: n.id }, n.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Global Fleet Policy */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Globale CMS-Gruppenrichtlinie
          </div>
          <button
            type="button"
            disabled={busyId === 'policy'}
            onClick={() => execCms({ action: 'save-policy', ...policy }, 'policy')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Richtlinie verteilen
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Zentraler NTP-Server</label>
            <input
              type="text"
              value={policy.ntpServer}
              onChange={(e) => setPolicy({ ...policy, ntpServer: e.target.value })}
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Zentraler Syslog-Collector</label>
            <input
              type="text"
              value={policy.syslogTarget}
              onChange={(e) => setPolicy({ ...policy, syslogTarget: e.target.value })}
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              placeholder="10.11.0.10:514"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">SMART Temp.-Alarm (°C)</label>
            <input
              type="number"
              value={policy.smartTempWarnC}
              onChange={(e) => setPolicy({ ...policy, smartTempWarnC: Number(e.target.value) || 52 })}
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-5 text-xs text-slate-700 dark:text-slate-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={policy.enforce2fa}
              onChange={(e) => setPolicy({ ...policy, enforce2fa: e.target.checked })}
            />
            Hardware-2FA / TOTP auf allen Standorten erzwingen
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={policy.autoSecurityUpdates}
              onChange={(e) => setPolicy({ ...policy, autoSecurityUpdates: e.target.checked })}
            />
            Sicherheitsupdates im Wartungsfenster automatisch prüfen
          </label>
        </div>
      </div>

      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="Multi-NAS Standort-Aufnahme (CMS)"
          subtitle="Entferntes ArctisOS-NAS in zentrale Flottenverwaltung einbinden"
          icon={<Activity className="w-4 h-4" />}
          steps={enrollSteps}
          currentStep={step}
          onStepChange={setStep}
          onCancel={() => setShowWizard(false)}
          onFinish={() =>
            execCms(
              {
                action: 'enroll-node',
                name: nodeName,
                url: nodeUrl,
                site: nodeSite,
                group: nodeGroup,
                apiToken: nodeToken,
                applyPolicy,
              },
              'enroll'
            )
          }
          finishLabel="Standort koppeln"
          isSubmitting={busyId === 'enroll'}
        />
      )}
    </div>
  );
};
