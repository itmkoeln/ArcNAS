import React, { useEffect, useState } from 'react';
import {
  FileSearch,
  RefreshCw,
  Download,
  ShieldCheck,
  ShieldAlert,
  Save,
  Search,
  Sparkles,
  Users,
  FolderOpen,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { AuditLogConfig, AuditLogEntry, NasState } from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface AuditLogPanelProps {
  state: NasState;
  onUpdateAuditConfig: (cfg: AuditLogConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const DEFAULT_AUDIT_CFG: AuditLogConfig = {
  smbFullAuditEnabled: false,
  smbAuditSuccessOps: ['mkdirat', 'renameat', 'unlinkat', 'pwrite'],
  smbAuditFailureOps: ['connect', 'openat'],
  remoteSyslogEnabled: false,
  remoteSyslogHost: '',
  remoteSyslogPort: 514,
  remoteSyslogProtocol: 'udp',
  retentionDays: 90,
};

const PREVIEW_AUDIT_EVENTS: AuditLogEntry[] = [
  {
    id: 'prev-1',
    timestamp: '2026-12-15T09:12:44Z',
    category: 'admin',
    severity: 'INFO',
    user: 'admin',
    sourceIp: '10.10.20.42',
    action: 'webui_login',
    target: 'Systemverwaltung',
    detail: 'Erfolgreiche Anmeldung an der NAS-Oberfläche',
  },
  {
    id: 'prev-2',
    timestamp: '2026-12-15T09:05:11Z',
    category: 'smb',
    severity: 'INFO',
    user: 'm.weber',
    sourceIp: '10.10.20.88',
    action: 'smb_renameat',
    target: 'Projekte/Q4-Kalkulation.xlsx',
    detail: 'Datei wurde umbenannt: Projekte/Q4-Kalkulation.xlsx',
  },
  {
    id: 'prev-3',
    timestamp: '2026-12-15T08:47:02Z',
    category: 'ssh',
    severity: 'WARN',
    user: 'root',
    sourceIp: '203.0.113.77',
    action: 'ssh_auth_failed',
    target: 'Fernzugriff',
    detail: 'Fehlgeschlagener Anmeldeversuch von 203.0.113.77',
  },
  {
    id: 'prev-4',
    timestamp: '2026-12-15T08:47:09Z',
    category: 'firewall',
    severity: 'CRIT',
    user: 'Schutzschild',
    sourceIp: '203.0.113.77',
    action: 'auto_ban_ip',
    target: 'Automatische Sperre',
    detail: 'Adresse 203.0.113.77 nach 5 falschen Passwörtern für 60 Min. blockiert.',
  },
];

function friendlyCategory(cat: AuditLogEntry['category']): string {
  switch (cat) {
    case 'admin':
      return 'Verwaltung';
    case 'smb':
      return 'Dateifreigabe';
    case 'ssh':
      return 'Fernzugriff';
    case 'firewall':
      return 'Schutzschild';
  }
}

function friendlyAction(action: string): string {
  const map: Record<string, string> = {
    webui_login: 'Anmeldung erfolgreich',
    webui_login_failed: 'Falsches Passwort',
    ssh_login_ok: 'Fernzugriff angemeldet',
    ssh_auth_failed: 'Fernzugriff abgelehnt',
    auto_ban_ip: 'Angreifer automatisch gesperrt',
    smb_pwrite: 'Datei gespeichert',
    smb_renameat: 'Datei umbenannt',
    smb_unlinkat: 'Datei gelöscht',
    smb_mkdirat: 'Ordner erstellt',
  };
  return map[action] || action.replace(/_/g, ' ');
}

export const AuditLogPanel: React.FC<AuditLogPanelProps> = ({
  state,
  onUpdateAuditConfig,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const cfg = state.auditConfig || DEFAULT_AUDIT_CFG;
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [draft, setDraft] = useState<AuditLogConfig>(cfg);
  const [events, setEvents] = useState<AuditLogEntry[]>(
    connectionMode === 'live-host' ? [] : PREVIEW_AUDIT_EVENTS
  );
  const [category, setCategory] = useState<'all' | 'admin' | 'smb' | 'ssh' | 'firewall'>('all');
  const [severity, setSeverity] = useState<'ALL' | 'INFO' | 'WARN' | 'CRIT'>('ALL');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [smbAuditLive, setSmbAuditLive] = useState(cfg.smbFullAuditEnabled);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    setDraft(state.auditConfig || DEFAULT_AUDIT_CFG);
  }, [state.auditConfig]);

  const loadEvents = async () => {
    if (connectionMode !== 'live-host') {
      setEvents(
        PREVIEW_AUDIT_EVENTS.filter((e) => {
          if (category !== 'all' && e.category !== category) return false;
          if (severity !== 'ALL' && e.severity !== severity) return false;
          if (query.trim()) {
            const hay = `${e.user} ${e.sourceIp} ${e.action} ${e.target} ${e.detail}`.toLowerCase();
            if (!hay.includes(query.trim().toLowerCase())) return false;
          }
          return true;
        })
      );
      return;
    }
    setBusy(true);
    try {
      const res = await executeLiveAction(adminToken, 'audit_log_action', {
        subAction: 'fetch_events',
        category,
        severity,
        query: query.trim(),
        limit: 250,
      });
      if (res.output) {
        const parsed = JSON.parse(res.output);
        setEvents(Array.isArray(parsed.events) ? parsed.events : []);
        setSmbAuditLive(Boolean(parsed.smbFullAuditActive));
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Aktivitätsprotokoll konnte nicht geladen werden.');
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void loadEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode, category, severity]);

  const saveConfig = async (nextCfg: AuditLogConfig) => {
    if (connectionMode !== 'live-host') {
      onUpdateAuditConfig(nextCfg);
      setSmbAuditLive(nextCfg.smbFullAuditEnabled);
      onNotify('Protokoll-Einstellungen (Vorschau) gespeichert.');
      return;
    }
    setSaving(true);
    try {
      const res = await executeLiveAction(adminToken, 'audit_log_action', {
        subAction: 'save_config',
        config: nextCfg,
      });
      onUpdateAuditConfig(nextCfg);
      setSmbAuditLive(nextCfg.smbFullAuditEnabled);
      onNotify(res.message || 'Protokoll-Einstellungen auf dem NAS gespeichert.');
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

  const applyRecommendedPreset = () => {
    const next: AuditLogConfig = {
      ...draft,
      smbFullAuditEnabled: true,
      smbAuditSuccessOps: ['mkdirat', 'renameat', 'unlinkat', 'pwrite'],
      smbAuditFailureOps: ['connect', 'openat'],
      retentionDays: 90,
    };
    setDraft(next);
    void saveConfig(next);
  };

  const exportCsv = () => {
    const header = ['Zeitpunkt', 'Bereich', 'Wichtigkeit', 'Benutzer', 'Gerät / IP', 'Ereignis', 'Betroffene Datei/Ziel', 'Beschreibung'];
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = events.map((e) =>
      [e.timestamp, friendlyCategory(e.category), e.severity, e.user, e.sourceIp, friendlyAction(e.action), e.target, e.detail].map(esc).join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctis-aktivitaetsprotokoll-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`${events.length} Einträge als Excel-fähige CSV-Tabelle gespeichert.`);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctis-aktivitaetsprotokoll-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`${events.length} Einträge als JSON exportiert.`);
  };

  const fileEventsCount = events.filter((e) => e.category === 'smb').length;
  const loginEventsCount = events.filter((e) => e.category === 'admin' || e.category === 'ssh').length;
  const warnEventsCount = events.filter((e) => e.severity === 'WARN' || e.severity === 'CRIT').length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Audit-Log & Forensik-Studio"
        subtitle="Revisionssichere Protokollierung von Admin-Logins, SMB-Dateizugriffen (full_audit), SSH-Abwehr und Firewall-Sperren."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-audit-log-summary-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — Audit-Log & Compliance-Zusammenfassung',
            `SMB full_audit: ${smbAuditLive ? 'aktiv' : 'inaktiv'} · Aufbewahrung: ${draft.retentionDays} Tage`,
            `Remote Syslog: ${draft.remoteSyslogEnabled ? `${draft.remoteSyslogHost}:${draft.remoteSyslogPort}/${draft.remoteSyslogProtocol}` : 'deaktiviert'}`,
            `Gefilterte Ereignisse: ${events.length} (Dateizugriffe: ${fileEventsCount}, Logins: ${loginEventsCount}, Warn/Krit: ${warnEventsCount})`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Protokoll-Einträge',
            value: `${events.length}`,
            sublabel: `${fileEventsCount} Datei · ${loginEventsCount} Login`,
          },
          {
            label: 'Warn- & Kritisch-Events',
            value: `${warnEventsCount}`,
            sublabel: warnEventsCount > 0 ? 'Prüfung empfohlen' : 'Unauffällig',
            tone: warnEventsCount > 0 ? 'warn' : 'ok',
          },
          {
            label: 'SMB full_audit',
            value: smbAuditLive ? 'Aktiv' : 'Inaktiv',
            sublabel: `${draft.retentionDays} Tage Vorhaltung`,
            tone: smbAuditLive ? 'ok' : 'warn',
          },
          {
            label: 'SIEM / Remote Syslog',
            value: draft.remoteSyslogEnabled ? 'Aktiv' : 'Lokal',
            sublabel: draft.remoteSyslogEnabled ? draft.remoteSyslogHost || 'Host offen' : 'Nur lokales Journal',
          },
        ]}
        templates={[
          {
            id: 'audit-tpl-recommended',
            title: 'DSGVO / GoBD Basis-Audit (90 Tage)',
            description: 'Aktiviert SMB full_audit für Erstellen, Umbenennen, Löschen und fehlgeschlagene Zugriffe.',
            actionLabel: 'Basis-Audit aktivieren',
            onApply: () => applyRecommendedPreset(),
          },
          {
            id: 'audit-tpl-crit',
            title: 'Nur Angriffe & Warnungen filtern',
            description: 'Blendet reguläre INFO-Einträge aus und fokussiert auf fehlgeschlagene Logins und Bans.',
            actionLabel: 'Warnungen filtern',
            onApply: () => {
              setSeverity('WARN');
              setCategory('all');
              onNotify('Audit-Filter auf Warnungen (WARN) gesetzt.');
            },
          },
          {
            id: 'audit-tpl-export',
            title: 'CSV-Forensik-Export erstellen',
            description: 'Exportiert alle aktuell sichtbaren Audit-Ereignisse für Prüfungen oder Tabellenkalkulation.',
            actionLabel: 'CSV exportieren',
            onApply: () => exportCsv(),
          },
        ]}
        expertChecks={[
          {
            id: 'audit-chk-auth',
            title: 'Fehlgeschlagene SSH- & PAM-Logins der letzten 24h',
            description: 'Zeigt Brute-Force-Versuche direkt aus dem systemd-Journal.',
            command: 'sudo journalctl -u sshd --since "24 hours ago" | grep -iE "failed|invalid"',
          },
          {
            id: 'audit-chk-smb',
            title: 'Samba VFS full_audit Ereignisse verfolgen',
            description: 'Filtert Datei-Umbenennungen und Löschvorgänge in Echtzeit.',
            command: 'sudo journalctl -t smbd_audit -n 50 --no-pager',
          },
          {
            id: 'audit-chk-ausearch',
            title: 'Linux Auditd Privilegien-Eskalationen prüfen',
            description: 'Listet sudo- und Root-Ausführungen über ausearch.',
            command: 'sudo ausearch -m USER_CMD -ts today 2>/dev/null || sudo journalctl _COMM=sudo -n 30',
          },
          {
            id: 'audit-chk-disk',
            title: 'Journal-Speicherverbrauch & Integrität prüfen',
            description: 'Kontrolliert Log-Größe und Vorhaltezeit auf dem NAS.',
            command: 'sudo journalctl --disk-usage && sudo journalctl --verify | tail -n 5',
          },
        ]}
      />
      {/* Synology/QNAP-style Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center shrink-0">
            <FolderOpen className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Datei-Aktivitäten</div>
            <div className="text-lg font-semibold text-slate-900 dark:text-white">{fileEventsCount}</div>
            <div className="text-[11px] text-slate-500">
              {smbAuditLive ? 'Datei-Protokoll ist aktiv' : 'Datei-Protokoll pausiert'}
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Anmeldungen &amp; Verwaltung</div>
            <div className="text-lg font-semibold text-slate-900 dark:text-white">{loginEventsCount}</div>
            <div className="text-[11px] text-slate-500">Automatisch aufgezeichnet</div>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 flex items-center gap-3.5">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${warnEventsCount > 0 ? 'bg-amber-50 dark:bg-amber-950/40' : 'bg-emerald-50 dark:bg-emerald-950/40'}`}>
            {warnEventsCount > 0 ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            )}
          </div>
          <div>
            <div className="text-xs text-slate-500">Sicherheits-Hinweise</div>
            <div className="text-lg font-semibold text-slate-900 dark:text-white">{warnEventsCount}</div>
            <div className="text-[11px] text-slate-500">
              {warnEventsCount > 0 ? 'Bitte unten prüfen' : 'Keine Auffälligkeiten'}
            </div>
          </div>
        </div>
      </div>

      {/* Guided Assistant Setup Card */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void saveConfig(draft);
        }}
        className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Protokoll-Center — Wer hat wann was auf dem NAS gemacht?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Ideal bei versehentlich gelöschten oder verschobenen Dateien: Sie sehen sofort, welcher Benutzer und welches Gerät beteiligt war.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!smbAuditLive && (
              <button
                type="button"
                disabled={saving}
                onClick={applyRecommendedPreset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 rounded-lg"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Empfohlene Protokollierung einschalten
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Speichere...' : 'Einstellungen speichern'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-white/[0.07]">
          <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.02]">
            <input
              type="checkbox"
              checked={draft.smbFullAuditEnabled}
              onChange={(e) => setDraft({ ...draft, smbFullAuditEnabled: e.target.checked })}
              className="mt-0.5 rounded border-slate-300"
            />
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Datei-Änderungen auf Freigaben aufzeichnen
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Protokolliert, wenn jemand Ordner anlegt, Dateien umbenennt, speichert oder löscht.
              </div>
            </div>
          </label>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Wie lange aufbewahren?</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Ältere Einträge werden automatisch bereinigt.</div>
            </div>
            <select
              value={draft.retentionDays}
              onChange={(e) => setDraft({ ...draft, retentionDays: Number(e.target.value) || 90 })}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-black text-slate-900 dark:text-white"
            >
              <option value={30}>30 Tage</option>
              <option value={90}>90 Tage (Empfohlen)</option>
              <option value={180}>180 Tage</option>
              <option value={365}>1 Jahr</option>
            </select>
          </div>
        </div>

        {/* Collapsible Advanced SIEM / Remote Syslog */}
        <div>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            Erweitert: Protokolle an einen externen Server senden (optional)
          </button>
          {showAdvanced && (
            <div className="mt-3 p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.remoteSyslogEnabled}
                  onChange={(e) => setDraft({ ...draft, remoteSyslogEnabled: e.target.checked })}
                  className="rounded border-slate-300"
                />
                Protokolle automatisch an einen zentralen Syslog- / SIEM-Server weiterleiten
              </label>
              {draft.remoteSyslogEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    placeholder="Server-Adresse (z.B. 192.168.1.50)"
                    value={draft.remoteSyslogHost}
                    onChange={(e) => setDraft({ ...draft, remoteSyslogHost: e.target.value })}
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={draft.remoteSyslogPort}
                    onChange={(e) => setDraft({ ...draft, remoteSyslogPort: Number(e.target.value) || 514 })}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
                  />
                  <select
                    value={draft.remoteSyslogProtocol}
                    onChange={(e) => setDraft({ ...draft, remoteSyslogProtocol: e.target.value === 'tcp' ? 'tcp' : 'udp' })}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
                  >
                    <option value="udp">UDP (Standard)</option>
                    <option value="tcp">TCP (Zuverlässig)</option>
                  </select>
                </div>
              )}
            </div>
          )}
        </div>
      </form>

      {/* Easy Filter & Event Timeline */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'all', label: 'Alles' },
              { id: 'smb', label: 'Dateien' },
              { id: 'admin', label: 'Verwaltung' },
              { id: 'ssh', label: 'Fernzugriff' },
              { id: 'firewall', label: 'Schutzschild' },
            ] as const).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  category === cat.id
                    ? 'bg-[#0067C0] text-white border-[#0067C0]'
                    : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                }`}
              >
                {cat.label}
              </button>
            ))}
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as 'ALL' | 'INFO' | 'WARN' | 'CRIT')}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-black text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">Alle Meldungen</option>
              <option value="INFO">Normal</option>
              <option value="WARN">Warnungen</option>
              <option value="CRIT">Wichtig / Alarm</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadEvents();
                }}
                placeholder="Suchen (Name, Datei, IP)..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-black text-slate-900 dark:text-white w-52"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadEvents()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Aktualisieren
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <Download className="w-3.5 h-3.5" />
              Excel (CSV)
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-white/[0.08] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Zeitpunkt</th>
                <th className="py-2.5 px-3 font-medium">Bereich</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium">Benutzer &amp; Gerät</th>
                <th className="py-2.5 px-3 font-medium">Was ist passiert?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Noch keine passenden Aktivitäten im gewählten Filter vorhanden.
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {ev.timestamp.replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {friendlyCategory(ev.category)}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-[11px] whitespace-nowrap">
                      <span
                        className={
                          ev.severity === 'CRIT'
                            ? 'text-red-600 dark:text-red-400'
                            : ev.severity === 'WARN'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }
                      >
                        {ev.severity === 'CRIT' ? 'Alarm' : ev.severity === 'WARN' ? 'Hinweis' : 'Normal'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-medium text-slate-900 dark:text-white">{ev.user}</span>
                      <span className="text-slate-400 font-mono text-[11px] ml-1.5">({ev.sourceIp})</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white">{friendlyAction(ev.action)}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                        {ev.detail || ev.target}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {connectionMode !== 'live-host' && (
          <div className="flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            Vorschau-Ansicht: Auf Ihrem echten NAS-System werden hier live alle realen Zugriffe und Anmeldungen angezeigt.
          </div>
        )}
      </div>
    </div>
  );
};
