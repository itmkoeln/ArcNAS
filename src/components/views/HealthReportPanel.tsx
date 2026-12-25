import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  FileHeart,
  Lock,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  fetchLiveHealthReportStatus,
  generateLiveHealthReportNow,
  HealthReportConfig,
  HealthReportStatus,
  LiveConnectionMode,
  saveLiveHealthReportSchedule,
  sendLiveHealthReportNow,
} from '../../utils/liveHostClient';

import { NasState } from '../../types/nas';
import { SystemHandoverPassportModal } from '../SystemHandoverPassportModal';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface HealthReportPanelProps {
  state?: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_HEALTH_STATUS: HealthReportStatus = {
  ok: true,
  config: {
    frequency: 'weekly',
    dayOfWeek: 'Sun',
    hour: 8,
    deliverEmail: false,
    emailTo: '',
    deliverPush: true,
  },
  timerActive: true,
  msmtpConfigured: false,
  pushChannelsActive: 1,
  lastGeneratedAt: new Date().toISOString(),
  lastSentAt: new Date(Date.now() - 2 * 86400 * 1000).toISOString(),
  lastDeliverySummary: 'Handy-Push an 1 Kanal gesendet',
  lastReport: {
    generatedAt: new Date().toISOString(),
    hostname: 'arctis-nas',
    osVersion: 'v3.10.0 (Norda Tetrao)',
    overallStatus: 'GESUND',
    overallScore: 96,
    sections: [
      {
        id: 'storage',
        title: 'Speicher & Pools',
        status: 'OK',
        headline: '2 Pool(s) · 48 % gesamt belegt (alle gesund)',
        details: [
          'tank (ZFS): ONLINE · 4800 / 10000 GB (48 %)',
          'nvme-fast (ZFS): ONLINE · 420 / 1800 GB (23 %)',
        ],
      },
      {
        id: 'disks',
        title: 'Festplatten & SMART',
        status: 'OK',
        headline: '4 Laufwerk(e) erkannt · 0 SMART-Warnung(en) · Max. 39 °C',
        details: ['/dev/nvme0n1: SMART PASSED · 37 °C', '/dev/sda: SMART PASSED · 39 °C'],
      },
      {
        id: 'security',
        title: 'Sicherheit & Angriffsschutz',
        status: 'OK',
        headline: 'Sicherheitsberater: 94/100 Punkte · 3 blockierte Angreifer-IP(s)',
        details: ['Bewertung: Sehr gut (0 kritisch, 1 Hinweis)', 'Aktive IPS/Fail2ban-Sperren: 3'],
      },
      {
        id: 'backups',
        title: 'Datensicherung & System',
        status: 'OK',
        headline: '2 Backup-Job(s) · Laufzeit 312 Std. · ArctisOS v2.61.0',
        details: ['Alle konfigurierten Sicherungsaufgaben ohne akuten Fehler.'],
      },
    ],
    plainTextSummary:
      'ArctisOS NAS Gesundheitsbericht — arctis-nas\nGesamtzustand: GESUND (96/100 Punkte)\n[OK] Speicher & Pools: 2 Pool(s) · 48 % belegt\n[OK] Festplatten & SMART: 4 Laufwerke · 0 Warnungen\n[OK] Sicherheit: 94/100 Punkte · 3 blockierte IPs',
  },
};

export const HealthReportPanel: React.FC<HealthReportPanelProps> = ({
  state,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const [passportOpen, setPassportOpen] = useState(false);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<HealthReportStatus | null>(isLive ? null : PREVIEW_HEALTH_STATUS);
  const [config, setConfig] = useState<HealthReportConfig>(
    isLive
      ? {
          frequency: 'weekly',
          dayOfWeek: 'Sun',
          hour: 8,
          deliverEmail: false,
          emailTo: '',
          deliverPush: false,
        }
      : PREVIEW_HEALTH_STATUS.config
  );
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_HEALTH_STATUS);
      setConfig(PREVIEW_HEALTH_STATUS.config);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setAuthNeeded(false);
    try {
      const data = await fetchLiveHealthReportStatus(adminToken);
      setStatus(data);
      setConfig(data.config);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleGenerate = async () => {
    if (!isLive) {
      onNotify('Aktueller NAS-Gesundheitsbericht wurde neu erstellt.');
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const res = await generateLiveHealthReportNow(adminToken);
      setStatus(res.status);
      onNotify(`Gesundheitsbericht erstellt: ${res.report.overallStatus} (${res.report.overallScore}/100).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Berichtserstellung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveSchedule = async () => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, config, timerActive: config.frequency !== 'disabled' } : prev));
      onNotify('Zeitplan für den automatischen Gesundheitsbericht gespeichert.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await saveLiveHealthReportSchedule(adminToken, config);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Zeitplan konnte nicht gespeichert werden.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSendNow = async () => {
    if (!isLive) {
      onNotify('Gesundheitsbericht wurde testweise erstellt und versendet.');
      return;
    }
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await sendLiveHealthReportNow(adminToken, {
        deliverEmail: config.deliverEmail,
        emailTo: config.emailTo,
        deliverPush: config.deliverPush,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Versand fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setSending(false);
    }
  };

  const report = status?.lastReport || null;
  const statusGradient =
    report?.overallStatus === 'KRITISCH'
      ? 'from-rose-600 via-red-500 to-orange-500'
      : report?.overallStatus === 'HINWEIS'
      ? 'from-amber-500 via-orange-400 to-amber-300'
      : 'from-emerald-500 via-teal-400 to-[#4CC2FF]';

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="NAS-Gesundheitsbericht & Compliance-Versand Studio"
        subtitle="Automatisierte Wochen-/Monats-Healthreports per Push & E-Mail inkl. HTML-Übergabe-Pass"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Gesundheits-Score',
            value: report ? `${report.overallScore}/100` : '—',
            sublabel: report?.overallStatus ?? 'Ausstehend',
            tone: report?.overallStatus === 'KRITISCH' ? 'crit' : report?.overallStatus === 'HINWEIS' ? 'warn' : 'ok',
          },
          {
            label: 'Berichts-Timer',
            value: status?.timerActive ? 'Aktiv' : 'Aus',
            sublabel: `${config.frequency} · ${config.hour}:00 Uhr`,
            tone: status?.timerActive ? 'ok' : 'warn',
          },
          {
            label: 'Push-Kanäle',
            value: String(status?.pushChannelsActive ?? 0),
            sublabel: config.deliverPush ? 'Push aktiviert' : 'Push aus',
          },
          {
            label: 'E-Mail (msmtp)',
            value: status?.msmtpConfigured ? 'Bereit' : 'Nicht konfig.',
            sublabel: config.deliverEmail ? config.emailTo || 'Ziel fehlt' : 'Optional',
          },
        ]}
        templates={[
          {
            id: 'tpl-health-weekly',
            title: 'Sonntags-Report (08:00 Uhr + Push)',
            description: 'Aktiviert wöchentlichen Gesamtbericht jeden Sonntagmorgen per Push.',
            actionLabel: 'Wochen-Profil',
            onApply: () => {
              setConfig((prev) => ({ ...prev, frequency: 'weekly', dayOfWeek: 'Sun', hour: 8, deliverPush: true }));
              onNotify('Wöchentlicher Sonntags-Gesundheitsbericht (08:00 Uhr) vorgemerkt.');
            },
          },
          {
            id: 'tpl-health-generate',
            title: 'Bericht sofort neu berechnen',
            description: 'Sammelt aktuelle Pool-, SMART-, Sicherheits- und Backup-Daten.',
            actionLabel: 'Jetzt erstellen',
            onApply: () => void handleGenerate(),
          },
          {
            id: 'tpl-health-compliance',
            title: 'Compliance- & Drift-Auditor öffnen',
            description: 'Startet den v3.10.0 Baseline-Abgleich mit SHA-256-Nachweis.',
            actionLabel: 'Auditor starten',
            onApply: () => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('arctis:open-compliance-drift'));
              }
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-health-timer',
            title: 'Systemd Health-Report-Timer & letzte Ausführung',
            description: 'Prüft, ob der geplante Berichts-Timer fehlerfrei gelaufen ist.',
            command: 'systemctl list-timers --all | grep -i arctis-health || true',
          },
          {
            id: 'cli-health-msmtp',
            title: 'E-Mail-Relay (msmtp) testen',
            description: 'Prüft SMTP-Relay-Konfiguration und Verbindungsstatus.',
            command: 'msmtp --version && test -f /etc/msmtprc && echo "msmtprc vorhanden" || echo "msmtprc fehlt"',
          },
          {
            id: 'cli-health-summary',
            title: 'Kompakter Terminal-Gesundheitscheck',
            description: 'Fasst Uptime, Pool-Status, Auslastung und fehlgeschlagene Dienste zusammen.',
            command: 'uptime && zpool status -x 2>/dev/null || true && systemctl --failed --no-pager',
          },
        ]}
        reportFilename="arctisos-health-report-audit.txt"
        buildReportText={() =>
          report?.plainTextSummary ||
          `ArctisOS v3.10.0 Norda Tetrao — Health Report (${config.frequency}, Timer: ${status?.timerActive ? 'aktiv' : 'aus'})`
        }
        onNotify={onNotify}
      />
      {authNeeded && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
          <span className="flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            Admin-Anmeldung erforderlich, um den NAS-Gesundheitsbericht zu laden.
          </span>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-3 py-1.5 bg-[#0067C0] text-white rounded-md font-medium whitespace-nowrap"
          >
            Jetzt anmelden
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Top Schedule & Quick Send Card */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <FileHeart className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Automatischer NAS-Gesundheitsbericht (Healthstatus)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Fasst Speicher-Pools, SMART-Zustand, Sicherheitsberater, Backups und blockierte Angreifer in einem klaren Wochen- oder Monatsbericht zusammen.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (state) {
                  setPassportOpen(true);
                } else if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('arctis:open-handover-passport'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0077e6] hover:bg-[#0063c2] text-white transition-colors whitespace-nowrap shrink-0"
            >
              <FileHeart className="w-3.5 h-3.5" />
              Übergabe-Pass (HTML)
            </button>
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={generating || loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
              Live-Check erstellen
            </button>
            <button
              type="button"
              onClick={() => void handleSendNow()}
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] text-white rounded-lg transition-colors disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? 'Wird versendet…' : 'Jetzt erstellen & senden'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Rhythmus
            </label>
            <select
              value={config.frequency}
              onChange={(e) =>
                setConfig({ ...config, frequency: e.target.value as HealthReportConfig['frequency'] })
              }
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="weekly">Wöchentlich</option>
              <option value="monthly">Monatlich (am 1.)</option>
              <option value="disabled">Deaktiviert</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Wochentag
            </label>
            <select
              disabled={config.frequency !== 'weekly'}
              value={config.dayOfWeek}
              onChange={(e) =>
                setConfig({ ...config, dayOfWeek: e.target.value as HealthReportConfig['dayOfWeek'] })
              }
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
            >
              <option value="Sun">Sonntag</option>
              <option value="Mon">Montag</option>
              <option value="Tue">Dienstag</option>
              <option value="Wed">Mittwoch</option>
              <option value="Thu">Donnerstag</option>
              <option value="Fri">Freitag</option>
              <option value="Sat">Samstag</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Uhrzeit
            </label>
            <select
              disabled={config.frequency === 'disabled'}
              value={config.hour}
              onChange={(e) => setConfig({ ...config, hour: Number(e.target.value) })}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
            >
              {[6, 7, 8, 9, 10, 12, 18, 20].map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00 Uhr
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() => void handleSaveSchedule()}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#0067C0]/40 dark:border-[#4CC2FF]/40 bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] rounded-lg hover:bg-[#0067C0]/15 transition-colors"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              {saving ? 'Speichere…' : 'Zeitplan speichern'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] cursor-pointer">
            <input
              type="checkbox"
              checked={config.deliverPush}
              onChange={(e) => setConfig({ ...config, deliverPush: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-[#0067C0]"
            />
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Per Handy-Push zustellen
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {status && status.pushChannelsActive > 0
                  ? `${status.pushChannelsActive} aktiver Push-Kanal verbunden (ntfy/Telegram/Discord/Pushover)`
                  : 'Kein Push-Kanal aktiv — im Tab „Push-Benachrichtigungen“ in 1 Minute einrichtbar'}
              </div>
            </div>
          </label>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={config.deliverEmail}
                onChange={(e) => setConfig({ ...config, deliverEmail: e.target.checked })}
                className="rounded border-slate-300 text-[#0067C0]"
              />
              <Mail className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Per E-Mail versenden ({status?.msmtpConfigured ? 'SMTP aktiv' : 'SMTP optional'})
            </label>
            <input
              type="email"
              value={config.emailTo}
              onChange={(e) => setConfig({ ...config, emailTo: e.target.value })}
              placeholder="admin@beispiel.de"
              disabled={!config.deliverEmail}
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-[#171717] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
            />
          </div>
        </div>

        {status?.lastDeliverySummary && (
          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>Letzter Versand: {status.lastDeliverySummary}</span>
            <span className="font-mono">
              systemd-Timer: {status.timerActive ? 'aktiv' : 'inaktiv'}
            </span>
          </div>
        )}
      </section>

      {/* Visual Health Report Digest */}
      {report ? (
        <section className="relative overflow-hidden bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${statusGradient}`} />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Aktueller NAS-Gesundheitsbericht · {report.hostname} · {report.osVersion}
              </div>
              <div className="mt-1 flex items-center gap-2.5">
                {report.overallStatus === 'GESUND' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                ) : (
                  <ShieldAlert className="w-6 h-6 text-amber-500" />
                )}
                <span className="text-xl font-bold text-slate-900 dark:text-slate-50">
                  {report.overallStatus}
                </span>
                <span className="text-sm font-mono font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                  {report.overallScore} / 100 Punkte
                </span>
              </div>
            </div>
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Stand: {new Date(report.generatedAt).toLocaleString('de-DE')}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {report.sections.map((sec) => (
              <div
                key={sec.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {sec.title}
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      sec.status === 'OK'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : sec.status === 'HINWEIS'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {sec.status}
                  </span>
                </div>
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {sec.headline}
                </div>
                {sec.details.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {sec.details.map((line, i) => (
                      <li key={i} className="truncate">
                        • {line}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-8 text-center space-y-3">
          <Sparkles className="w-7 h-7 text-[#0067C0] dark:text-[#4CC2FF] mx-auto" />
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Noch kein Gesundheitsbericht auf diesem NAS erstellt
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Klicke oben auf „Live-Check erstellen“, um sofort deinen ersten vollständigen NAS-Gesundheitsstatus zu berechnen.
          </p>
        </section>
      )}
      {state && (
        <SystemHandoverPassportModal
          open={passportOpen}
          onClose={() => setPassportOpen(false)}
          state={state}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
