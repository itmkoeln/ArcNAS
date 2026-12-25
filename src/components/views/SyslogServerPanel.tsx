import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BellRing,
  Eraser,
  FileText,
  RefreshCw,
  ScrollText,
  Search,
  Send,
  Settings2,
  ShieldAlert,
} from 'lucide-react';
import { SyslogServerConfig, SyslogServerStatus, SyslogSeverity } from '../../types/nas';
import {
  fetchLiveSyslogServerStatus,
  LiveConnectionMode,
  runLiveSyslogServerAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface SyslogServerPanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const DEFAULT_SYSLOG_CONFIG: SyslogServerConfig = {
  enabled: false,
  udpPort: 514,
  tcpPort: 514,
  tlsEnabled: false,
  archiveDir: '/var/log/arctis-syslog',
  retentionDays: 90,
  wormArchiveEnabled: false,
  alertKeywords: ['error', 'failed', 'denied', 'intrusion', 'smart'],
};

const SEVERITY_STYLES: Record<SyslogSeverity, string> = {
  emerg: 'bg-rose-600 text-white',
  alert: 'bg-rose-500 text-white',
  crit: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  err: 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
  warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  notice: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  info: 'bg-slate-200/80 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200',
  debug: 'bg-slate-100 dark:bg-white/[0.05] text-slate-500 dark:text-slate-400',
};

export const SyslogServerPanel: React.FC<SyslogServerPanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<SyslogServerStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live Log Viewer Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [onlyAlerts, setOnlyAlerts] = useState(false);

  // 3-Step DSM/QNAP Syslog Server Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [form, setForm] = useState<SyslogServerConfig>(DEFAULT_SYSLOG_CONFIG);
  const [keywordsText, setKeywordsText] = useState('error, failed, denied, intrusion, smart');

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveSyslogServerStatus(token);
      setStatus(data);
      setForm(data.config);
      setKeywordsText(data.config.alertKeywords.join(', '));
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Syslog-Server konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [connectionMode, token, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>, fallbackMsg: string) => {
    if (connectionMode !== 'live-host') {
      onNotify(`${fallbackMsg} (Vorschau-Modus)`);
      return true;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveSyslogServerAction(token, payload);
      if (res.status) {
        setStatus(res.status);
        setForm(res.status.config);
        setKeywordsText(res.status.config.alertKeywords.join(', '));
      } else {
        await loadStatus();
      }
      onNotify(res.message || fallbackMsg);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Syslog-Aktion fehlgeschlagen.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const activeConfig = status?.config || form;
  const entries = status?.entries || [];
  const archivedFiles = status?.archivedFiles || [];

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (severityFilter !== 'all' && e.severity !== severityFilter) return false;
      if (onlyAlerts && !e.keywordMatch) return false;
      if (!q) return true;
      return (
        e.hostname.toLowerCase().includes(q) ||
        e.sourceIp.toLowerCase().includes(q) ||
        e.program.toLowerCase().includes(q) ||
        e.message.toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery, severityFilter, onlyAlerts]);

  const handleSaveWizard = async () => {
    const parsedKeywords = keywordsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const ok = await runAction(
      { action: 'save-config', config: { ...form, alertKeywords: parsedKeywords } },
      'Syslog-Server-Konfiguration gespeichert.'
    );
    if (ok) {
      setShowWizard(false);
      setWizStep(0);
    }
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Syslog-Zentrale & Netzwerk-Log-Archiv"
        subtitle="Zentraler RFC-5424 Log-Sammler für Router, Switches, Access Points und Server mit Stichwort-Alarmen und WORM-Archiv."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-syslog-central-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — Syslog-Zentrale Statusbericht',
            `Dienst: ${status?.serviceActive ? 'aktiv (rsyslog)' : activeConfig.enabled ? 'konfiguriert' : 'inaktiv'}`,
            `Ports: UDP ${activeConfig.udpPort} · TCP ${activeConfig.tcpPort} · TLS=${activeConfig.tlsEnabled ? 'ja' : 'nein'}`,
            `Archiv: ${activeConfig.archiveDir} (${activeConfig.retentionDays} Tage, WORM=${activeConfig.wormArchiveEnabled ? 'aktiv' : 'aus'})`,
            `Einträge im Puffer: ${entries.length} · Stichwort-Treffer: ${status?.alertHitsCount ?? 0}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Syslog-Empfang',
            value: status?.serviceActive ? 'Aktiv' : activeConfig.enabled ? 'Bereit' : 'Inaktiv',
            sublabel: `UDP :${activeConfig.udpPort} · TCP :${activeConfig.tcpPort}`,
            tone: status?.serviceActive || activeConfig.enabled ? 'ok' : 'warn',
          },
          {
            label: 'Puffer & Archiv',
            value: `${entries.length}`,
            sublabel: `${archivedFiles.length} Archivdateien · ${activeConfig.retentionDays}d`,
          },
          {
            label: 'Stichwort-Alarme',
            value: `${status?.alertHitsCount ?? 0}`,
            sublabel: `${activeConfig.alertKeywords.length} Überwachungsregeln`,
            tone: (status?.alertHitsCount ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'WORM-Schutz',
            value: activeConfig.wormArchiveEnabled ? 'Aktiv' : 'Standard',
            sublabel: activeConfig.tlsEnabled ? 'TLS 1.3 aktiv' : 'LAN UDP/TCP',
            tone: activeConfig.wormArchiveEnabled ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'syslog-tpl-hardened',
            title: 'Gehärteter SIEM-Sammler (TLS + WORM)',
            description: 'Aktiviert TCP/TLS-Empfang, 180 Tage WORM-Archiv und Sicherheits-Schlüsselwörter.',
            actionLabel: 'SIEM-Profil anwenden',
            onApply: () => {
              const next: SyslogServerConfig = {
                ...form,
                enabled: true,
                tlsEnabled: true,
                wormArchiveEnabled: true,
                retentionDays: 180,
                alertKeywords: ['error', 'failed', 'denied', 'intrusion', 'smart', 'ban', 'root'],
              };
              setForm(next);
              setKeywordsText(next.alertKeywords.join(', '));
              void runAction({ action: 'save-config', config: next }, 'Gehärtetes SIEM- & WORM-Syslog-Profil aktiviert.');
            },
          },
          {
            id: 'syslog-tpl-alerts',
            title: 'Nur Sicherheits-Alarme anzeigen',
            description: 'Aktiviert den Stichwort-Filter für sofortige Vorfallsanalyse.',
            actionLabel: 'Alarme fokussieren',
            onApply: () => {
              setOnlyAlerts(true);
              onNotify('Syslog-Ansicht auf Stichwort-Alarme gefiltert.');
            },
          },
          {
            id: 'syslog-tpl-test',
            title: 'Test-Nachricht einspeisen',
            description: 'Sendet ein synthetisches RFC-Syslog-Testpaket an den lokalen Collector.',
            actionLabel: 'Test senden',
            onApply: () =>
              void runAction({ action: 'send-test' }, 'Test-Syslog-Ereignis erfolgreich gesendet.'),
          },
        ]}
        expertChecks={[
          {
            id: 'syslog-chk-svc',
            title: 'rsyslog-Dienst & offene Ports 514/6514 prüfen',
            description: 'Verifiziert, dass UDP/TCP-Receiver aktiv lauschen.',
            command: 'systemctl status rsyslog --no-pager && sudo ss -ulnp -tlnp | grep -E "514|6514"',
          },
          {
            id: 'syslog-chk-conf',
            title: 'rsyslog-Konfigurationssyntax validieren',
            description: 'Prüft /etc/rsyslog.conf und Drop-ins vor jedem Neustart.',
            command: 'sudo rsyslogd -N1',
          },
          {
            id: 'syslog-chk-worm',
            title: 'Append-Only (chattr +a) Schutz im Log-Archiv prüfen',
            description: 'Kontrolliert, ob archivierte Logs vor Manipulation geschützt sind.',
            command: `lsattr ${activeConfig.archiveDir} 2>/dev/null | head -n 20`,
          },
          {
            id: 'syslog-chk-logger',
            title: 'CLI-Testpaket über logger einspeisen',
            description: 'Schreibt einen Prüf-Eintrag mit Severity notice in die Zentrale.',
            command: 'logger -p local0.notice -t arctis-audit "v3.5.0 Syslog-Verifikation OK"',
          },
        ]}
      />
      {/* DSM/QNAP Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
            <ScrollText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Zentraler Syslog-Server & Netzwerk-Log-Archiv
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Protokolle von Routern (OPNsense/pfSense/FRITZ!Box), Switches, Access Points und Servern zentral via UDP/TCP sammeln, nach Stichwörtern überwachen und revisionssicher archivieren.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setWizStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Server einrichten
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Empfangs-Status</div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            {status?.serviceActive ? 'Aktiv (rsyslog)' : activeConfig.enabled ? 'Konfiguriert' : 'Inaktiv'}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
            UDP :{activeConfig.udpPort} · TCP :{activeConfig.tcpPort}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Einträge im Puffer</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {entries.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Aufbewahrung: {activeConfig.retentionDays} Tage
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Stichwort-Alarme</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {status?.alertHitsCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {activeConfig.alertKeywords.length} Filter-Regeln
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Archiv-Dateien</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {archivedFiles.length}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {activeConfig.archiveDir}
          </div>
        </div>
      </div>

      {/* Action & Filter Toolbar */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Nach Host, IP, Dienst oder Nachricht filtern…"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
            />
          </div>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
          >
            <option value="all">Alle Schweregrade</option>
            <option value="emerg">emerg</option>
            <option value="alert">alert</option>
            <option value="crit">crit</option>
            <option value="err">err</option>
            <option value="warn">warn</option>
            <option value="notice">notice</option>
            <option value="info">info</option>
            <option value="debug">debug</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] cursor-pointer">
            <input
              type="checkbox"
              checked={onlyAlerts}
              onChange={(e) => setOnlyAlerts(e.target.checked)}
              className="rounded border-slate-300 text-amber-600"
            />
            Nur Alarme
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAction(
                {
                  action: 'ingest-test-event',
                  sourceIp: '10.11.0.1',
                  hostname: 'opnsense-gw',
                  severity: 'warn',
                  program: 'filterlog',
                  message: 'Firewall-Test: Verbindungsversuch (denied) auf Port 445 protokolliert.',
                },
                'Test-Syslog-Ereignis erfasst.'
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <Send className="w-3.5 h-3.5" />
            Test-Ereignis
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'archive-now' }, 'Syslog-Archiv erstellt.')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <Archive className="w-3.5 h-3.5" />
            Jetzt archivieren
          </button>
          <button
            type="button"
            disabled={busy || entries.length === 0}
            onClick={() => void runAction({ action: 'clear-buffer' }, 'Syslog-Puffer geleert.')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-45"
          >
            <Eraser className="w-3.5 h-3.5" />
            Leeren
          </button>
        </div>
      </div>

      {/* Live Syslog Table */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Eingehende Netzwerk-Protokolle
          </h3>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredEntries.length} / {entries.length} Einträge
          </span>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Keine passenden Syslog-Einträge vorhanden. Klicke auf „Test-Ereignis“ oder leite Router-/Switch-Logs an UDP/TCP {activeConfig.udpPort}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-white/[0.03] border-b border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-semibold">Zeit</th>
                  <th className="py-2.5 px-3 font-semibold">Quelle</th>
                  <th className="py-2.5 px-3 font-semibold">Stufe</th>
                  <th className="py-2.5 px-3 font-semibold">Dienst</th>
                  <th className="py-2.5 px-4 font-semibold">Nachricht</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                {filteredEntries.map((entry) => (
                  <tr
                    key={entry.id}
                    className={entry.keywordMatch ? 'bg-amber-50/50 dark:bg-amber-500/[0.06]' : ''}
                  >
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {new Date(entry.receivedAt).toLocaleTimeString('de-DE')}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {entry.hostname} <span className="text-slate-400">({entry.sourceIp})</span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className={`px-1.5 py-0.5 rounded font-mono text-[10.5px] font-semibold uppercase ${SEVERITY_STYLES[entry.severity]}`}>
                        {entry.severity}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {entry.program}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">
                      <span>{entry.message}</span>
                      {entry.keywordMatch && (
                        <span className="ml-2 inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
                          <BellRing className="w-3 h-3" />
                          Alarm: {entry.keywordMatch}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Archived JSONL Snapshots */}
      {archivedFiles.length > 0 && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <FileText className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Erstellte Log-Archive ({archivedFiles.length})
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs font-mono">
            {archivedFiles.map((f) => (
              <div key={f.name} className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-800 dark:text-slate-200 truncate">{f.name}</span>
                <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                  {Math.max(1, Math.round(f.sizeBytes / 1024))} KB · {new Date(f.createdAt).toLocaleString('de-DE')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3-Step DSM/QNAP Syslog Server Wizard */}
      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="Syslog-Server-Assistent"
          subtitle="Empfangs-Ports, Archiv-Speicherort und Alarm-Stichwörter einrichten"
          icon={<ScrollText className="w-4 h-4" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowWizard(false)}
          onSubmit={handleSaveWizard}
          submitLabel="Syslog-Server speichern"
          busy={busy}
          steps={[
            {
              id: 'ports',
              title: 'Empfang & Ports',
              subtitle: 'UDP/TCP Listener & TLS-Option',
              content: (
                <div className="space-y-4">
                  <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.enabled}
                      onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                      className="rounded border-slate-300 text-[#0067C0]"
                    />
                    Zentralen Syslog-Empfang (rsyslogd) aktivieren
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        UDP-Port (Standard: 514 oder ≥1024)
                      </label>
                      <input
                        type="number"
                        value={form.udpPort}
                        onChange={(e) => setForm({ ...form, udpPort: Number(e.target.value) || 514 })}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        TCP-Port (Standard: 514 / 6514)
                      </label>
                      <input
                        type="number"
                        value={form.tcpPort}
                        onChange={(e) => setForm({ ...form, tcpPort: Number(e.target.value) || 514 })}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.tlsEnabled}
                      onChange={(e) => setForm({ ...form, tlsEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-[#0067C0]"
                    />
                    TLS-Verschlüsselung für Remote-Syslog bevorzugen (Port 6514)
                  </label>
                </div>
              ),
            },
            {
              id: 'archive',
              title: 'Archiv & Aufbewahrung',
              subtitle: 'Speicherpfad, Rotation & WORM-Schutz',
              canProceed:
                form.archiveDir.startsWith('/var/log/arctis-syslog') ||
                form.archiveDir.startsWith('/mnt/') ||
                form.archiveDir.startsWith('/srv/'),
              content: (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Archivverzeichnis (/var/log/arctis-syslog, /mnt/ oder /srv/)
                    </label>
                    <input
                      type="text"
                      value={form.archiveDir}
                      onChange={(e) => setForm({ ...form, archiveDir: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Aufbewahrungsdauer (Tage)
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={3650}
                      value={form.retentionDays}
                      onChange={(e) => setForm({ ...form, retentionDays: Number(e.target.value) || 90 })}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.wormArchiveEnabled}
                      onChange={(e) => setForm({ ...form, wormArchiveEnabled: e.target.checked })}
                      className="rounded border-slate-300 text-[#0067C0]"
                    />
                    Log-Archive schreibgeschützt (WORM-kompatibel) kennzeichnen
                  </label>
                </div>
              ),
            },
            {
              id: 'alerts',
              title: 'Alarme & Zusammenfassung',
              subtitle: 'Stichwort-Überwachung festlegen',
              content: (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Alarm-Stichwörter (kommagetrennt)
                    </label>
                    <input
                      type="text"
                      value={keywordsText}
                      onChange={(e) => setKeywordsText(e.target.value)}
                      placeholder="error, failed, denied, intrusion, smart"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                  <WizardSummaryGrid
                    items={[
                      { label: 'Syslog-Empfang', value: form.enabled ? 'Aktiviert' : 'Standby' },
                      { label: 'Ports', value: `UDP :${form.udpPort} · TCP :${form.tcpPort}${form.tlsEnabled ? ' (TLS)' : ''}`, mono: true },
                      { label: 'Archiv-Pfad', value: form.archiveDir, mono: true },
                      { label: 'Aufbewahrung', value: `${form.retentionDays} Tage${form.wormArchiveEnabled ? ' · WORM' : ''}` },
                      { label: 'Stichwort-Regeln', value: keywordsText, mono: true },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
