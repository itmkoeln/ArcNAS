import React, { useEffect, useState } from 'react';
import { Bell, Send, ShieldCheck, Plus, X } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_NOTIFY_CHANNELS,
  NotificationRouteChannel,
  NotifyProvider,
  NotifySeverity,
  buildWebhookRouterEvidenceReport,
  validateExternalWebhookUrl,
} from '../utils/webhookNotifyRouterEngine';
import {
  fetchLiveWebhookRouterStatus,
  runLiveWebhookRouterAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface WebhookNotifyRouterModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const WebhookNotifyRouterModal: React.FC<WebhookNotifyRouterModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [channels, setChannels] = useState<NotificationRouteChannel[]>(DEFAULT_NOTIFY_CHANNELS);
  const [name, setName] = useState('Pushover Admin');
  const [provider, setProvider] = useState<NotifyProvider>('ntfy');
  const [target, setTarget] = useState('https://ntfy.sh/arctis-nas-ops');
  const [minSeverity, setMinSeverity] = useState<NotifySeverity>('warn');
  const [quietHoursRespect, setQuietHoursRespect] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveWebhookRouterStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (Array.isArray(res.channels) && res.channels.length > 0) setChannels(res.channels);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleSaveChannel = async () => {
    if (provider !== 'email' && !validateExternalWebhookUrl(target)) {
      setFeedback('Ungültige Ziel-URL: Es sind ausschließlich externe HTTPS-Endpunkte erlaubt (keine lokalen oder privaten Adressen).');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveWebhookRouterAction(adminToken, {
          action: 'save_channel',
          name,
          provider,
          target,
          minSeverity,
          categories: ['storage', 'security', 'failover', 'backup'],
          quietHoursRespect,
        });
        if (Array.isArray(res.channels)) setChannels(res.channels as NotificationRouteChannel[]);
        const msg = String(res.message || `Kanal „${name}“ gespeichert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const next: NotificationRouteChannel = {
          id: `ch-${Date.now().toString(36)}`,
          name: name.trim() || 'Neuer Kanal',
          provider,
          target: target.trim(),
          minSeverity,
          categories: ['storage', 'security', 'failover', 'backup'],
          quietHoursRespect,
          enabled: true,
        };
        setChannels((prev) => [next, ...prev.filter((c) => c.name !== next.name)]);
        const msg = `Benachrichtigungskanal „${next.name}“ (${next.provider}) im Vorschau-Modus gespeichert.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Kanal konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestDispatch = async (channel: NotificationRouteChannel) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveWebhookRouterAction(adminToken, {
          action: 'test_dispatch',
          channelId: channel.id,
          severity: channel.minSeverity,
        });
        const msg = String(res.message || `Testnachricht an ${channel.name} gesendet.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `Test-Benachrichtigung an „${channel.name}“ (${channel.provider}) erfolgreich geprüft.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Testversand fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildWebhookRouterEvidenceReport(nasState.hostname, channels);
    appendEvidenceRecord({
      kind: 'webhook-notify-router',
      title: `Benachrichtigungs- & Webhook-Router (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${channels.filter((c) => c.enabled).length} aktive Kanäle (Push, Matrix, Telegram, Webhook)`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveWebhookRouterAction(adminToken, { action: 'webhook_report' }).catch(() => {});
    }
    const msg = `Webhook-Router-Nachweis archiviert (${report.sha256.slice(0, 12)}…).`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Benachrichtigungs- und Webhook-Router"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Benachrichtigungs- &amp; Webhook-Router
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · ntfy-Push, Matrix, Telegram, E-Mail &amp; HTTPS-Zielprüfung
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

          <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-[#0B0B0E] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Kanal &amp; Dienst</th>
                  <th className="px-4 py-2.5 font-medium">Endpunkt (maskiert)</th>
                  <th className="px-4 py-2.5 font-medium">Ab Schweregrad</th>
                  <th className="px-4 py-2.5 font-medium">Ruhezeiten</th>
                  <th className="px-4 py-2.5 font-medium text-right">Test</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {channels.map((ch) => (
                  <tr key={ch.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{ch.name}</div>
                      <div className="font-mono text-slate-500 dark:text-slate-400">{ch.provider}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] max-w-[260px] truncate">{ch.target}</td>
                    <td className="px-4 py-3 font-mono">{ch.minSeverity}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                      {ch.quietHoursRespect ? 'Respektiert' : 'Notfall-Durchbruch'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleTestDispatch(ch)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.14] text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                      >
                        <Send className="w-3 h-3" />
                        Testen
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Bell className="w-4 h-4 text-sky-500" />
              Neuen Alarm- &amp; Webhook-Kanal anlegen
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <label className="block">
                <span className="text-slate-600 dark:text-slate-400">Bezeichnung</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                />
              </label>
              <label className="block">
                <span className="text-slate-600 dark:text-slate-400">Anbieter</span>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as NotifyProvider)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                >
                  <option value="ntfy">ntfy Push</option>
                  <option value="matrix">Matrix Raum</option>
                  <option value="telegram">Telegram Bot</option>
                  <option value="webhook">HTTPS Webhook</option>
                  <option value="email">E-Mail (msmtp)</option>
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600 dark:text-slate-400">Schweregrad</span>
                <select
                  value={minSeverity}
                  onChange={(e) => setMinSeverity(e.target.value as NotifySeverity)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                >
                  <option value="info">Alle Ereignisse (info)</option>
                  <option value="warn">Warnungen &amp; kritisch (warn)</option>
                  <option value="critical">Nur kritische Alarme (critical)</option>
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600 dark:text-slate-400">HTTPS-Ziel oder E-Mail</span>
                <input
                  type="text"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={quietHoursRespect}
                  onChange={(e) => setQuietHoursRespect(e.target.checked)}
                />
                Nacht-Ruhezeiten respektieren (kritische Alarme brechen immer durch)
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveChannel}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center gap-2 hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Kanal speichern
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
