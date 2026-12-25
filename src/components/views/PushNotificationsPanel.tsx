import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Copy,
  Mail,
  MessageSquare,
  Moon,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Sliders,
  Smartphone,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  NasState,
  PushChannelConfig,
  PushNotificationsConfig,
  PushProviderType,
} from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';

interface PushNotificationsPanelProps {
  state: NasState;
  onUpdatePushNotifications: (cfg: PushNotificationsConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: 'guided' | 'expert';
}

interface AlarmStudioPrefs {
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  allowCriticalDuringQuiet: boolean;
  diskTempWarnC: number;
  poolUsageWarnPct: number;
  cpuLoadWarnPct: number;
  dailyDigestEnabled: boolean;
  dailyDigestTime: string;
  dailyDigestEmail: string;
  digestIncludePools: boolean;
  digestIncludeBackups: boolean;
  digestIncludeSmart: boolean;
  digestIncludeSecurity: boolean;
}

const ALARM_STUDIO_STORAGE_KEY = 'arctis_alarm_studio_v298';

const DEFAULT_STUDIO_PREFS: AlarmStudioPrefs = {
  quietHoursEnabled: true,
  quietStart: '22:00',
  quietEnd: '07:00',
  allowCriticalDuringQuiet: true,
  diskTempWarnC: 48,
  poolUsageWarnPct: 85,
  cpuLoadWarnPct: 90,
  dailyDigestEnabled: true,
  dailyDigestTime: '08:00',
  dailyDigestEmail: 'admin@arctis-nas.local',
  digestIncludePools: true,
  digestIncludeBackups: true,
  digestIncludeSmart: true,
  digestIncludeSecurity: true,
};

function loadAlarmStudioPrefs(): AlarmStudioPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_STUDIO_PREFS;
    const raw = window.localStorage.getItem(ALARM_STUDIO_STORAGE_KEY);
    if (!raw) return DEFAULT_STUDIO_PREFS;
    return { ...DEFAULT_STUDIO_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_STUDIO_PREFS;
  }
}

const DEFAULT_PUSH: PushNotificationsConfig = {
  enabled: false,
  events: {
    diskWarning: true,
    backupFailed: true,
    adminLogin: false,
    ipsBan: true,
    usbCopyDone: true,
  },
  channels: [],
};

const PROVIDER_META: Record<
  PushProviderType,
  { name: string; subtitle: string; guide: string }
> = {
  ntfy: {
    name: 'ntfy (Am einfachsten)',
    subtitle: 'Kostenlose App ohne Konto — nur Kanalnamen ausdenken',
    guide: '1. Kostenlose App „ntfy“ auf iOS/Android öffnen · 2. Einmaligen Kanalnamen (z. B. mein-nas-9382) abonnieren · 3. Hier eintragen & Test senden.',
  },
  telegram: {
    name: 'Telegram Bot',
    subtitle: 'Direkt als Nachricht im privaten Telegram-Chat',
    guide: '1. In Telegram @BotFather schreiben → /newbot → Token kopieren · 2. Dem neuen Bot schreiben & Chat-ID via @userinfobot holen.',
  },
  discord: {
    name: 'Discord Webhook',
    subtitle: 'Meldungen direkt in deinen privaten Discord-Kanal',
    guide: 'In Discord: Kanal bearbeiten → Integrationen → Webhooks → Neuer Webhook → URL kopieren und hier einfügen.',
  },
  pushover: {
    name: 'Pushover',
    subtitle: 'Zuverlässige Push-Alerts mit Prioritäten & eigenem Ton',
    guide: 'Auf pushover.net anmelden → User Key und Application API Token kopieren.',
  },
};

export const PushNotificationsPanel: React.FC<PushNotificationsPanelProps> = ({
  state,
  onUpdatePushNotifications,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [draft, setDraft] = useState<PushNotificationsConfig>(
    state.pushNotifications || DEFAULT_PUSH
  );
  const [studio, setStudio] = useState<AlarmStudioPrefs>(() => loadAlarmStudioPrefs());
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  useEffect(() => {
    if (state.pushNotifications) setDraft(state.pushNotifications);
  }, [state.pushNotifications]);

  const persistStudio = (nextStudio: AlarmStudioPrefs) => {
    setStudio(nextStudio);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(ALARM_STUDIO_STORAGE_KEY, JSON.stringify(nextStudio));
      }
    } catch {}
  };

  const saveConfig = async (nextCfg: PushNotificationsConfig) => {
    setDraft(nextCfg);
    persistStudio(studio);
    if (connectionMode !== 'live-host') {
      onUpdatePushNotifications(nextCfg);
      onNotify('Alarm-Studio, Ruhezeiten & Tagesbericht (Vorschau) gespeichert.');
      return;
    }
    setSaving(true);
    try {
      const res = await executeLiveAction(adminToken, 'push_notify_action', {
        subAction: 'save_config',
        config: nextCfg,
      });
      if (res.data?.config) {
        setDraft(res.data.config);
        onUpdatePushNotifications(res.data.config);
      }
      onNotify(res.message || 'Alarm- & Benachrichtigungseinstellungen gespeichert.');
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

  const addProviderChannel = (provider: PushProviderType) => {
    const newCh: PushChannelConfig = {
      id: `push-${provider}-${Date.now()}`,
      provider,
      label:
        provider === 'ntfy'
          ? 'Mein Handy (ntfy)'
          : provider === 'telegram'
          ? 'Mein Telegram'
          : provider === 'discord'
          ? 'NAS Discord-Kanal'
          : 'Mein Pushover',
      enabled: true,
      ntfyServerUrl: provider === 'ntfy' ? 'https://ntfy.sh' : undefined,
      ntfyTopic: provider === 'ntfy' ? `arctis-nas-${Math.floor(1000 + Math.random() * 9000)}` : undefined,
      lastTestStatus: 'Ungetestet',
    };
    setDraft((prev) => ({
      ...prev,
      enabled: true,
      channels: [...prev.channels, newCh],
    }));
  };

  const updateChannel = (id: string, patch: Partial<PushChannelConfig>) => {
    setDraft((prev) => ({
      ...prev,
      channels: prev.channels.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const removeChannel = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      channels: prev.channels.filter((c) => c.id !== id),
    }));
  };

  const handleTestChannel = async (ch: PushChannelConfig) => {
    setTestingId(ch.id);
    if (connectionMode !== 'live-host') {
      const updated: PushNotificationsConfig = {
        ...draft,
        channels: draft.channels.map((c) =>
          c.id === ch.id
            ? { ...c, lastTestAt: new Date().toLocaleString('de-DE'), lastTestStatus: 'OK', lastTestDetail: 'Vorschau OK' }
            : c
        ),
      };
      setDraft(updated);
      onUpdatePushNotifications(updated);
      setTestingId(null);
      onNotify(`Test-Nachricht (Vorschau) über ${ch.provider.toUpperCase()} simuliert.`);
      return;
    }

    try {
      await executeLiveAction(adminToken, 'push_notify_action', {
        subAction: 'save_config',
        config: draft,
      });
      const res = await executeLiveAction(adminToken, 'push_notify_action', {
        subAction: 'test_channel',
        channel: ch,
      });
      if (res.data?.config) {
        setDraft(res.data.config);
        onUpdatePushNotifications(res.data.config);
      }
      onNotify(res.message || 'Test-Nachricht erfolgreich zugestellt!');
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Test-Nachricht fehlgeschlagen.');
      }
    } finally {
      setTestingId(null);
    }
  };

  const handleTestDailyDigest = () => {
    const sections = [
      studio.digestIncludePools && 'Pools OK',
      studio.digestIncludeBackups && 'Backups',
      studio.digestIncludeSmart && `SMART < ${studio.diskTempWarnC}°C`,
      studio.digestIncludeSecurity && 'IPS/Sicherheit',
    ]
      .filter(Boolean)
      .join(', ');
    onNotify(
      `Tagesbericht-Test (${studio.dailyDigestTime} Uhr → ${studio.dailyDigestEmail || 'Push-Kanäle'}): ${sections}.`
    );
  };

  const copyCommand = (cmd: string, title: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(cmd);
    }
    onNotify(`Befehl „${title}“ in die Zwischenablage kopiert.`);
  };

  const expertCommands = useMemo(() => {
    const ntfyCh = draft.channels.find((c) => c.provider === 'ntfy');
    const topic = ntfyCh?.ntfyTopic || 'arctis-nas-alerts';
    const srv = ntfyCh?.ntfyServerUrl || 'https://ntfy.sh';
    return [
      {
        title: '1. ntfy Push-Alarm per curl testen',
        cmd: `curl -H "Title: ArctisOS NAS Test" -H "Priority: high" -d "Pool & SMART OK (${state.hostname || 'arctis-nas'})" ${srv}/${topic}`,
      },
      {
        title: '2. Discord Webhook Testnachricht senden',
        cmd: `curl -H "Content-Type: application/json" -d '{"content":"[ArctisOS] Tagesbericht OK · Temp < ${studio.diskTempWarnC}C · Pool < ${studio.poolUsageWarnPct}%"}' "https://discord.com/api/webhooks/DEINE_ID/DEIN_TOKEN"`,
      },
      {
        title: '3. Telegram Bot Nachricht per API senden',
        cmd: `curl -s "https://api.telegram.org/bot<BOT_TOKEN>/sendMessage" -d "chat_id=<CHAT_ID>&text=ArctisOS+NAS+Status+OK"`,
      },
      {
        title: '4. Tagesbericht per msmtp (E-Mail) testen',
        cmd: `printf "Subject: ArctisOS Tagesbericht\\n\\nAlle Pools und Backups gesund.\\n" | msmtp -v ${studio.dailyDigestEmail || 'admin@arctis-nas.local'}`,
      },
    ];
  }, [draft.channels, state.hostname, studio.diskTempWarnC, studio.poolUsageWarnPct, studio.dailyDigestEmail]);

  const eventOptions: Array<{
    key: keyof PushNotificationsConfig['events'];
    title: string;
    desc: string;
  }> = [
    { key: 'diskWarning', title: 'Festplatten-Warnung', desc: `Bei SMART-Fehlern oder > ${studio.diskTempWarnC} °C` },
    { key: 'backupFailed', title: 'Backup fehlgeschlagen', desc: 'Sofort warnen, wenn eine Sicherung abbricht' },
    { key: 'ipsBan', title: 'Eindringling blockiert', desc: 'Wenn der Anmeldeschutz eine IP sperrt' },
    { key: 'usbCopyDone', title: 'USB- / SD-Kopie fertig', desc: 'Wenn der Datenträger sicher abgezogen werden kann' },
    { key: 'adminLogin', title: 'Admin-Anmeldung', desc: 'Jedes Mal, wenn sich jemand als Admin anmeldet' },
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner (Light + OLED Dark) + Dual-View Switch */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#111111] text-[#0067C0] dark:text-[#4CC2FF]">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Zentrales Alarm- &amp; Tagesbericht-Studio (ntfy, Telegram, Discord, E-Mail)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Steuere Smartphone-Push, Ruhezeiten, Hardware-Schwellwerte und den automatischen Morgen-Tagesbericht an einem Ort.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-[#0067C0] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                Ansicht 1: Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-[#0067C0] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Ansicht 2: Experten-Checkliste
              </button>
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="rounded border-slate-400"
              />
              <span>Alarme aktiv</span>
            </label>
            <button
              type="button"
              onClick={() => void saveConfig(draft)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white text-xs font-semibold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Speichert…' : 'Speichern'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            SSRF-Schutz aktiv
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Smartphone className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            {draft.channels.filter((c) => c.enabled).length} aktive Kanäle
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Moon className="w-3.5 h-3.5 text-amber-500" />
            Ruhezeit: {studio.quietHoursEnabled ? `${studio.quietStart}–${studio.quietEnd}` : 'Aus'}
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Mail className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Tagesbericht: {studio.dailyDigestEnabled ? `${studio.dailyDigestTime} Uhr` : 'Aus'}
          </span>
        </div>
      </div>

      {viewMode === 'expert' ? (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] text-xs space-y-1">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Experten-Checkliste für zuverlässige NAS-Alarmierung &amp; Webhooks
            </div>
            <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
              <li>Nutze für <span className="font-mono">ntfy.sh</span> immer ein schwer erratbares Topic mit mindestens 12 Zufallszeichen oder ein eigenes Access-Token.</li>
              <li>Der integrierte SSRF-Schutz blockiert private LAN-IPs für externe Webhooks; lokale Dienste über <span className="font-mono">msmtp</span> oder systemd-Timer anbinden.</li>
              <li>Kritische SMART-Fehler (<span className="font-mono">smartd.conf -m</span>) sollten die Ruhezeit immer übersteuern dürfen.</li>
            </ul>
          </div>

          <div className="space-y-2.5">
            {expertCommands.map((item) => (
              <div
                key={item.title}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{item.title}</span>
                  <button
                    type="button"
                    onClick={() => copyCommand(item.cmd, item.title)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="p-2.5 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Ruhezeiten, Schwellwerte & Tagesbericht */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Ruhezeiten & Hardware-Schwellwerte */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Ruhezeiten &amp; Alarm-Schwellwerte
                </h3>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studio.quietHoursEnabled}
                    onChange={(e) => persistStudio({ ...studio, quietHoursEnabled: e.target.checked })}
                  />
                  <span>Ruhezeit aktiv</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Ruhezeit Start</label>
                  <input
                    type="time"
                    value={studio.quietStart}
                    onChange={(e) => persistStudio({ ...studio, quietStart: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Ruhezeit Ende</label>
                  <input
                    type="time"
                    value={studio.quietEnd}
                    onChange={(e) => persistStudio({ ...studio, quietEnd: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={studio.allowCriticalDuringQuiet}
                  onChange={(e) => persistStudio({ ...studio, allowCriticalDuringQuiet: e.target.checked })}
                />
                <span>Kritische Notfälle (SMART-Ausfall / Pool Degraded) auch nachts sofort durchstellen</span>
              </label>

              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-white/[0.08] text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Disk-Temp (°C)</label>
                  <input
                    type="number"
                    min={35}
                    max={75}
                    value={studio.diskTempWarnC}
                    onChange={(e) => persistStudio({ ...studio, diskTempWarnC: Number(e.target.value) || 48 })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Pool-Limit (%)</label>
                  <input
                    type="number"
                    min={50}
                    max={98}
                    value={studio.poolUsageWarnPct}
                    onChange={(e) => persistStudio({ ...studio, poolUsageWarnPct: Number(e.target.value) || 85 })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">CPU-Last (%)</label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={studio.cpuLoadWarnPct}
                    onChange={(e) => persistStudio({ ...studio, cpuLoadWarnPct: Number(e.target.value) || 90 })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Automatischer Tagesbericht (E-Mail + Push) */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Automatischer Tagesbericht (E-Mail &amp; Push)
                </h3>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studio.dailyDigestEnabled}
                    onChange={(e) => persistStudio({ ...studio, dailyDigestEnabled: e.target.checked })}
                  />
                  <span>Täglich senden</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Versand-Uhrzeit</label>
                  <input
                    type="time"
                    value={studio.dailyDigestTime}
                    onChange={(e) => persistStudio({ ...studio, dailyDigestTime: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-slate-500 mb-1">E-Mail-Empfänger (msmtp)</label>
                  <input
                    type="email"
                    value={studio.dailyDigestEmail}
                    onChange={(e) => persistStudio({ ...studio, dailyDigestEmail: e.target.value })}
                    placeholder="admin@mein-nas.de"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studio.digestIncludePools}
                    onChange={(e) => persistStudio({ ...studio, digestIncludePools: e.target.checked })}
                  />
                  <span>Pool-Kapazität &amp; Scrub</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studio.digestIncludeBackups}
                    onChange={(e) => persistStudio({ ...studio, digestIncludeBackups: e.target.checked })}
                  />
                  <span>Backup- &amp; Sync-Status</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studio.digestIncludeSmart}
                    onChange={(e) => persistStudio({ ...studio, digestIncludeSmart: e.target.checked })}
                  />
                  <span>SMART-Temperaturen</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={studio.digestIncludeSecurity}
                    onChange={(e) => persistStudio({ ...studio, digestIncludeSecurity: e.target.checked })}
                  />
                  <span>IPS-Sperren &amp; Logins</span>
                </label>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleTestDailyDigest}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <Send className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Tagesbericht jetzt testen
                </button>
              </div>
            </div>
          </div>

          {/* 1. Event Trigger Selection */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Sofort-Alarme: Wann soll sich dein NAS melden?
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {eventOptions.map((ev) => (
                <label
                  key={ev.key}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition ${
                    draft.events[ev.key]
                      ? 'bg-[#0067C0]/5 border-[#0067C0]/40'
                      : 'bg-slate-50/50 dark:bg-[#111111] border-slate-200 dark:border-white/[0.08]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={draft.events[ev.key]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        events: { ...draft.events, [ev.key]: e.target.checked },
                      })
                    }
                    className="mt-0.5 rounded"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">{ev.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{ev.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* 2. Add Channel 1-Click Picker */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Push-Kanal hinzufügen (ntfy, Telegram, Discord, Pushover)
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Anbieter wählen und in 1 Minute verbinden
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(['ntfy', 'telegram', 'discord', 'pushover'] as PushProviderType[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => addProviderChannel(p)}
                  className="text-left p-3.5 rounded-lg bg-slate-50/60 dark:bg-[#111111] hover:border-[#0067C0]/50 border border-slate-200 dark:border-white/[0.08] transition flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {PROVIDER_META[p].name}
                    </span>
                    <Plus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{PROVIDER_META[p].subtitle}</p>
                </button>
              ))}
            </div>
          </div>

          {/* 3. Configured Channels */}
          <div className="space-y-4">
            {draft.channels.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/[0.14] p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Noch kein Push-Kanal eingerichtet — klicke oben einfach auf „ntfy“, „Telegram“, „Discord“ oder „Pushover“.
              </div>
            ) : (
              draft.channels.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF]">
                        <MessageSquare className="w-4 h-4" />
                      </div>
                      <div>
                        <input
                          type="text"
                          value={ch.label}
                          onChange={(e) => updateChannel(ch.id, { label: e.target.value })}
                          className="bg-transparent text-sm font-semibold text-slate-900 dark:text-white border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-[#0067C0] focus:outline-none"
                        />
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Dienst: {PROVIDER_META[ch.provider].name}
                          {ch.lastTestAt && (
                            <>
                              {' · '}Letzter Test: {ch.lastTestAt} ({ch.lastTestStatus})
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {ch.lastTestStatus === 'OK' && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verbunden
                        </span>
                      )}
                      {ch.lastTestStatus === 'ERROR' && (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 text-[11px] font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" /> Fehler
                        </span>
                      )}
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ch.enabled}
                          onChange={(e) => updateChannel(ch.id, { enabled: e.target.checked })}
                        />
                        <span>Aktiv</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleTestChannel(ch)}
                        disabled={testingId === ch.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {testingId === ch.id ? 'Sendet…' : 'Test senden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeChannel(ch.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                        title="Kanal entfernen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] rounded-lg px-3 py-2">
                    {PROVIDER_META[ch.provider].guide}
                  </div>

                  {ch.provider === 'ntfy' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Server-URL</label>
                        <input
                          type="text"
                          value={ch.ntfyServerUrl || 'https://ntfy.sh'}
                          onChange={(e) => updateChannel(ch.id, { ntfyServerUrl: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Kanalname (Topic)</label>
                        <input
                          type="text"
                          value={ch.ntfyTopic || ''}
                          placeholder="z.B. mein-nas-geheim-842"
                          onChange={(e) => updateChannel(ch.id, { ntfyTopic: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Zugriffs-Token (optional)</label>
                        <input
                          type="password"
                          value={ch.ntfyToken || ''}
                          placeholder="Leer lassen bei öffentlichem ntfy.sh"
                          onChange={(e) => updateChannel(ch.id, { ntfyToken: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-xs font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {ch.provider === 'telegram' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Telegram Bot-Token</label>
                        <input
                          type="password"
                          value={ch.telegramBotToken || ''}
                          placeholder="123456789:ABCdefGHI..."
                          onChange={(e) => updateChannel(ch.id, { telegramBotToken: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Deine Chat-ID</label>
                        <input
                          type="text"
                          value={ch.telegramChatId || ''}
                          placeholder="z.B. 987654321"
                          onChange={(e) => updateChannel(ch.id, { telegramChatId: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-xs font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {ch.provider === 'discord' && (
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Discord Webhook-URL</label>
                      <input
                        type="password"
                        value={ch.discordWebhookUrl || ''}
                        placeholder="https://discord.com/api/webhooks/..."
                        onChange={(e) => updateChannel(ch.id, { discordWebhookUrl: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-xs font-mono"
                      />
                    </div>
                  )}

                  {ch.provider === 'pushover' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Pushover App-Token</label>
                        <input
                          type="password"
                          value={ch.pushoverAppToken || ''}
                          onChange={(e) => updateChannel(ch.id, { pushoverAppToken: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Pushover User-Key</label>
                        <input
                          type="password"
                          value={ch.pushoverUserKey || ''}
                          onChange={(e) => updateChannel(ch.id, { pushoverUserKey: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-xs font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};
