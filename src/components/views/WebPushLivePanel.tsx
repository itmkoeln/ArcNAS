import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import { Bell, BellOff, CheckCircle2, RefreshCw, Send, Smartphone, Trash2 } from 'lucide-react';
import {
  fetchLiveWebPushStatus,
  LiveConnectionMode,
  LiveWebPushStatusResponse,
  sendLiveWebPushTest,
  subscribeLiveWebPush,
  unsubscribeLiveWebPush,
  updateLiveWebPushSettings,
  WebPushTriggers,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface WebPushLivePanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const PREVIEW_PUSH_STATE: LiveWebPushStatusResponse = {
  ok: true,
  vapidPublicKey: 'BArctisOSPreviewVapidPublicKeyP256UncompressedPointDemo0001',
  subject: 'mailto:admin@arctis-nas.local',
  triggers: {
    poolDegraded: true,
    smartWarning: true,
    jobFailed: true,
    fleetOffline: true,
  },
  lastDeliveryAt: new Date(Date.now() - 32 * 60 * 1000).toISOString(),
  lastDeliveryStatus: '2 zugestellt, 0 fehlgeschlagen',
  subscriptions: [
    {
      id: 'preview-sub-1',
      deviceLabel: 'Pixel 9 Pro · Installierte PWA',
      endpointHost: 'fcm.googleapis.com',
      createdAt: new Date(Date.now() - 3 * 86400 * 1000).toISOString(),
    },
    {
      id: 'preview-sub-2',
      deviceLabel: 'Workstation Firefox · Desktop',
      endpointHost: 'updates.push.services.mozilla.com',
      createdAt: new Date(Date.now() - 1 * 86400 * 1000).toISOString(),
    },
  ],
};

export const WebPushLivePanel: React.FC<WebPushLivePanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useLiveDataState<LiveWebPushStatusResponse>(isLive, PREVIEW_PUSH_STATE);
  const [deviceLabel, setDeviceLabel] = useState('Mein Gerät (PWA)');
  const [busy, setBusy] = useState(false);

  const browserSupported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const refresh = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLiveWebPushStatus(adminToken);
      setStatus(res);
    } catch {
      // ignore until auth
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSubscribe = async () => {
    setBusy(true);
    try {
      if (!isLive) {
        const nextSub = {
          id: `preview-sub-${Date.now()}`,
          deviceLabel: deviceLabel.trim() || 'Aktueller Browser',
          endpointHost: 'fcm.googleapis.com',
          createdAt: new Date().toISOString(),
        };
        setStatus((prev) => ({
          ...prev,
          subscriptions: [nextSub, ...prev.subscriptions],
        }));
        onNotify?.(`Gerät „${nextSub.deviceLabel}“ für PWA Web-Push registriert (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      if (!browserSupported) {
        onNotify?.('Dieser Browser unterstützt keine Push-Benachrichtigungen (HTTPS/PWA erforderlich).');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        onNotify?.('Benachrichtigungs-Berechtigung wurde im Browser nicht erteilt.');
        return;
      }
      if (!status) return;
      const reg = await navigator.serviceWorker.ready;
      const appServerKey = urlBase64ToUint8Array(status.vapidPublicKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
      const res = await subscribeLiveWebPush(adminToken, sub.toJSON(), deviceLabel.trim() || 'ArctisOS Browser');
      setStatus(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Push-Aktivierung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    setBusy(true);
    try {
      if (!isLive) {
        setStatus((prev) => ({
          ...prev,
          subscriptions: prev.subscriptions.filter((s) => s.id !== id),
        }));
        onNotify?.('Push-Gerät entfernt.');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await unsubscribeLiveWebPush(adminToken, id);
      setStatus(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTrigger = async (key: keyof WebPushTriggers) => {
    if (!status) return;
    const nextTriggers: WebPushTriggers = {
      ...status.triggers,
      [key]: !status.triggers[key],
    };
    setStatus((prev) => ({ ...prev, triggers: nextTriggers }));
    if (!isLive) {
      onNotify?.('Push-Auslöser aktualisiert (Vorschau).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    try {
      const res = await updateLiveWebPushSettings(adminToken, nextTriggers);
      setStatus(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    }
  };

  const handleTestPush = async () => {
    setBusy(true);
    try {
      if (!isLive) {
        setStatus((prev) => ({
          ...prev,
          lastDeliveryAt: new Date().toISOString(),
          lastDeliveryStatus: `${prev.subscriptions.length} zugestellt, 0 fehlgeschlagen`,
        }));
        onNotify?.('Test-Alarm an alle registrierten PWA-Geräte gesendet (Vorschau).');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await sendLiveWebPushTest(adminToken);
      setStatus(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test-Push fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusy(false);
    }
  };

  const triggerRows: Array<{ key: keyof WebPushTriggers; label: string; desc: string }> = [
    { key: 'poolDegraded', label: 'ZFS / Speicher-Pool degradiert', desc: 'Sofort-Alarm bei DEGRADED, FAULTED oder Prüfsummenfehlern' },
    { key: 'smartWarning', label: 'SMART- & Temperatur-Grenzwert', desc: 'Alarm bei defekten Sektoren, NVMe-Verschleiß oder Überhitzung' },
    { key: 'jobFailed', label: 'Fehlgeschlagener Hintergrund-Job', desc: 'Benachrichtigung bei Abbruch von Scrub, Backup, Update oder Replikation' },
    { key: 'fleetOffline', label: 'Flotten-Knoten nicht erreichbar', desc: 'Warnung wenn ein verbundener ArctisOS-Host offline meldet' },
  ];

  if (!status) {
    return (
      <LiveHostPendingCard
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void refresh()}
      />
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-5">
      <DualViewStudioBanner
        title="PWA Web-Push & VAPID Alarm-Kanäle Studio"
        subtitle="Cloud-freie Push-Benachrichtigungen an Smartphones & Desktop-Browser über den ArctisOS Service Worker"
        versionTag="v3.11.0 Arktika Somaterio"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Registrierte Geräte',
            value: String(status.subscriptions.length),
            sublabel: 'Aktive Endpunkte',
            tone: status.subscriptions.length > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Aktive Auslöser',
            value: `${Object.values(status.triggers).filter(Boolean).length}/4`,
            sublabel: 'Pool · SMART · Jobs · Flotte',
            tone: 'ok',
          },
          {
            label: 'VAPID-Schlüssel',
            value: status.vapidPublicKey ? 'Konfiguriert' : 'Fehlt',
            sublabel: status.subject,
            tone: status.vapidPublicKey ? 'ok' : 'warn',
          },
          {
            label: 'Letzte Zustellung',
            value: status.lastDeliveryStatus || 'Bereit',
            sublabel: isLive ? 'Live-Host' : 'Vorschau',
          },
        ]}
        templates={[
          {
            id: 'tpl-push-all-critical',
            title: 'Alle 4 Notfall-Trigger aktivieren',
            actionLabel: 'Alle aktivieren',
            description: 'Aktiviert Sofort-Push für Pool-Degradierung, SMART-Warnungen, Job-Fehler und Flotten-Ausfall.',
            onApply: () => {
              const allOn: WebPushTriggers = {
                poolDegraded: true,
                smartWarning: true,
                jobFailed: true,
                fleetOffline: true,
              };
              setStatus((prev) => ({ ...prev, triggers: allOn }));
              onNotify?.('Alle 4 Web-Push-Notfalltrigger aktiviert.');
            },
          },
          {
            id: 'tpl-push-hw-only',
            title: 'Nur Hardware & Pool (Ruhig)',
            actionLabel: 'Minimal setzen',
            description: 'Meldet ausschließlich Speicher-Pool- und SMART-Hardware-Alarme ohne Job-Rauschen.',
            onApply: () => {
              const hwOnly: WebPushTriggers = {
                poolDegraded: true,
                smartWarning: true,
                jobFailed: false,
                fleetOffline: false,
              };
              setStatus((prev) => ({ ...prev, triggers: hwOnly }));
              onNotify?.('Ruhiges Hardware-Push-Profil (Pool + SMART) aktiviert.');
            },
          },
          {
            id: 'tpl-push-test',
            title: 'Test-Benachrichtigung senden',
            actionLabel: 'Prüflauf starten',
            description: 'Versendet sofort einen VAPID-Test-Push an alle registrierten Endgeräte.',
            onApply: () => {
              void handleTestPush();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-push-vapid',
            title: 'VAPID-Schlüssel & Zustellungs-Konfiguration prüfen',
            command: 'ls -la /var/lib/arctisos/webpush* 2>/dev/null || echo "VAPID-Store im Server-Speicher"',
            description: 'VAPID-Schlüsseldatei mit 0600-Rechten vorhanden.',
          },
          {
            id: 'chk-push-sw',
            title: 'HTTPS & Service-Worker-Auslieferung testen',
            command: 'curl -fsSI http://127.0.0.1:3000/sw.js | grep -iE "HTTP|cache-control"',
            description: 'sw.js liefert HTTP 200 mit strict no-cache Header.',
          },
          {
            id: 'chk-push-journal',
            title: 'Letzte Push-Zustellungen im Dienst-Log prüfen',
            command: 'journalctl -u arctis-nas.service -n 30 --no-pager | grep -i push || true',
            description: 'Keine unzustellbaren 410-Gone Endpunkte im Protokoll.',
          },
        ]}
        reportFilename="arctisos-webpush-alarms.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.11.0 (Arktika Somaterio) — PWA Web-Push Audit',
            `VAPID Subject: ${status.subject}`,
            `Registrierte Geräte: ${status.subscriptions.length}`,
            `Aktive Trigger: ${Object.entries(status.triggers).filter(([, v]) => v).map(([k]) => k).join(', ')}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Native PWA Web-Push-Alarme (VAPID)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Direkte Push-Zustellung an installierte Smartphones & Desktop-Browser über den Service Worker – ohne Drittanbieter-Cloud.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void refresh()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Prüfen
          </button>
          <button
            type="button"
            disabled={busy || status.subscriptions.length === 0}
            onClick={() => void handleTestPush()}
            className="px-3 py-1.5 rounded-lg bg-[#0077e6] hover:bg-[#0064c4] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            Test-Alarm senden
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-3 border border-slate-200 dark:border-white/10 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            Dieses Gerät registrieren
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder="Gerätename (z. B. iPhone Arbeit)"
              className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black text-xs text-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSubscribe()}
              className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              Push aktivieren
            </button>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            VAPID-Schlüssel aktiv · {status.subscriptions.length} Gerät(e) registriert
            {status.lastDeliveryStatus ? ` · Letzte Zustellung: ${status.lastDeliveryStatus}` : ''}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-white/10 pt-2">
            {status.subscriptions.length === 0 ? (
              <div className="py-4 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <BellOff className="w-4 h-4" />
                Noch keine Endgeräte für PWA-Push registriert.
              </div>
            ) : (
              status.subscriptions.map((sub) => (
                <div key={sub.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                      <Smartphone className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                      <span className="truncate">{sub.deviceLabel}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {sub.endpointHost} · seit {new Date(sub.createdAt).toLocaleDateString('de-DE')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemove(sub.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                    title="Gerät abmelden"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-2 border border-slate-200 dark:border-white/10 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
            Automatische Alarm-Auslöser
          </div>
          {triggerRows.map((row) => {
            const active = status.triggers[row.key];
            return (
              <button
                key={row.key}
                type="button"
                onClick={() => void handleToggleTrigger(row.key)}
                className="w-full text-left py-2.5 px-3 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/[0.04] flex items-center justify-between gap-3 transition-colors"
              >
                <div>
                  <div className="text-xs font-medium text-slate-900 dark:text-white">{row.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.desc}</div>
                </div>
                <span
                  className={`text-xs font-mono shrink-0 inline-flex items-center gap-1 ${
                    active ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {active ? <CheckCircle2 className="w-3.5 h-3.5" /> : null}
                  {active ? 'Aktiv' : 'Aus'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
