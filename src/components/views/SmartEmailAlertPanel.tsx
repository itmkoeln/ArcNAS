import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Flame,
  Mail,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  NasState,
  NvmeAlertingConfig,
  NvmeAlertMetric,
  NvmeAlertRule,
  SmartEmailDispatchRecord,
  SmartEmailPolicy,
  SmartEmailRecipientRoute,
} from '../../types/nas';
import {
  generateSmartdConfFromRules,
  getThermalThresholdsFromRules,
} from '../../utils/predictiveDriveHealth';
import {
  buildSmartAlertEmailPayload,
  EmailPreviewScenario,
  generateFullSmartEmailDeployScript,
  generateMsmtprcConfig,
  generateSmartEmailHandlerScript,
  resolveSmartEmailPolicy,
  SMTP_PROVIDER_PRESETS,
} from '../../utils/smartEmailAlerting';

import { LiveConnectionMode, sendLiveAlertEmail } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface SmartEmailAlertPanelProps {
  state: NasState;
  onUpdateAlerting?: (cfg: NvmeAlertingConfig) => void;
  onNotify?: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

type ConfigScriptTab = 'msmtprc' | 'handler' | 'smartd' | 'deploy';

const TRIGGER_DEFINITIONS: Array<{
  key: keyof SmartEmailPolicy['triggers'];
  title: string;
  detail: string;
  group: 'nvme' | 'smart';
}> = [
  {
    key: 'nvmeTempWarn',
    title: 'NVMe Temperatur-Warnung',
    detail: 'Composite-Sensor überschreitet Warnschwelle (Log Page 0x02)',
    group: 'nvme',
  },
  {
    key: 'nvmeTempCrit',
    title: 'NVMe Kritische Übertemperatur',
    detail: 'Thermal-Throttling-Grenze erreicht — Sofortalarm an alle Eskalationsstufen',
    group: 'nvme',
  },
  {
    key: 'hddTempCrit',
    title: 'HDD / SATA Übertemperatur',
    detail: 'Spindel-Laufwerk erreicht kritische Lagertemperatur',
    group: 'nvme',
  },
  {
    key: 'nvmeCriticalWarningBit',
    title: 'NVMe Critical Warning Bitmask (> 0x00)',
    detail: 'Controller meldet Spare-, Thermal-, Reliability- oder Read-Only-Flag',
    group: 'smart',
  },
  {
    key: 'nvmeMediaIntegrityErrors',
    title: 'NVMe Media & Data Integrity Errors (> 0)',
    detail: 'Unkorrigierbare NAND-Lese-/Prüfsummenfehler erkannt',
    group: 'smart',
  },
  {
    key: 'nvmeLowSpare',
    title: 'NVMe Available Spare niedrig (<= 15%)',
    detail: 'Reserveblöcke nähern sich der Hersteller-Untergrenze',
    group: 'smart',
  },
  {
    key: 'smartReallocatedSectors',
    title: 'SMART Reallocated Sectors (ID 5)',
    detail: 'Neue defekte Sektoren auf Ersatzbereich umgelagert',
    group: 'smart',
  },
  {
    key: 'smartPendingUncorrectable',
    title: 'SMART Pending / Uncorrectable (ID 197 / 198)',
    detail: 'Akutes Datenverlust-Risiko — sofortige ZFS/Btrfs-Sicherung empfohlen',
    group: 'smart',
  },
  {
    key: 'predictiveFailureRisk',
    title: 'Prädiktives 90-Tage Ausfallrisiko (>= 35%)',
    detail: 'Kombiniertes Risikomodell aus Alter, Verschleiß, Sektoren & Thermik',
    group: 'smart',
  },
];

function formatGermanTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export const SmartEmailAlertPanel: React.FC<SmartEmailAlertPanelProps> = ({
  state,
  onUpdateAlerting,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const cfg = state.nvmeAlerting;
  const policy = useMemo(() => resolveSmartEmailPolicy(state), [state]);
  const dispatchLog = cfg.emailDispatchLog ?? [];

  const nvmeThermal = useMemo(
    () => getThermalThresholdsFromRules(cfg.rules, 'nvme'),
    [cfg.rules]
  );
  const hddThermal = useMemo(
    () => getThermalThresholdsFromRules(cfg.rules, 'hdd'),
    [cfg.rules]
  );

  // Add recipient form
  const [newEmail, setNewEmail] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newSeverity, setNewSeverity] = useState<'Warnung' | 'Kritisch'>('Warnung');

  // Preview & simulation state
  const [previewScenario, setPreviewScenario] = useState<EmailPreviewScenario>(
    isLiveHost ? 'test' : 'nvme-thermal'
  );
  const [simNvmeTempC, setSimNvmeTempC] = useState<number>(Math.max(nvmeThermal.warnC + 4, 69));
  const [smtpPassword, setSmtpPassword] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  // Dispatch log filter & inspect
  const [logSearch, setLogSearch] = useState('');
  const [logCategoryFilter, setLogCategoryFilter] = useState<
    'Alle' | SmartEmailDispatchRecord['category']
  >('Alle');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(dispatchLog[0]?.id ?? null);

  // Arch Linux config preview
  const [showConfigBundle, setShowConfigBundle] = useState(false);
  const [configTab, setConfigTab] = useState<ConfigScriptTab>('msmtprc');
  const [copiedConfig, setCopiedConfig] = useState(false);

  const activeTriggerCount = useMemo(
    () => Object.values(policy.triggers).filter(Boolean).length,
    [policy.triggers]
  );

  const previewEmail = useMemo(
    () =>
      buildSmartAlertEmailPayload(state, previewScenario, {
        simulatedTempC: previewScenario === 'nvme-thermal' ? simNvmeTempC : undefined,
        simulatedAnomaly: previewScenario === 'smart-anomaly',
      }),
    [state, previewScenario, simNvmeTempC]
  );

  const configContent = useMemo(() => {
    switch (configTab) {
      case 'msmtprc':
        return generateMsmtprcConfig(state);
      case 'handler':
        return generateSmartEmailHandlerScript(state);
      case 'smartd':
        return generateSmartdConfFromRules(state);
      case 'deploy':
        return generateFullSmartEmailDeployScript(state);
    }
  }, [configTab, state]);

  const filteredLog = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return dispatchLog.filter((item) => {
      if (logCategoryFilter !== 'Alle' && item.category !== logCategoryFilter) return false;
      if (!q) return true;
      return (
        item.subject.toLowerCase().includes(q) ||
        item.devicePath.toLowerCase().includes(q) ||
        item.metricSummary.toLowerCase().includes(q) ||
        item.recipients.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [dispatchLog, logCategoryFilter, logSearch]);

  const updatePolicy = (updater: (prev: SmartEmailPolicy) => SmartEmailPolicy) => {
    if (!onUpdateAlerting) return;
    const nextPolicy = updater(policy);
    const syncedEmails = nextPolicy.recipientRoutes.map((r) => r.email);
    onUpdateAlerting({
      ...cfg,
      smtp: {
        ...cfg.smtp,
        recipients: syncedEmails,
      },
      emailPolicy: nextPolicy,
    });
  };

  const updateSmtp = (patch: Partial<NvmeAlertingConfig['smtp']>) => {
    if (!onUpdateAlerting) return;
    onUpdateAlerting({
      ...cfg,
      smtp: {
        ...cfg.smtp,
        ...patch,
      },
      emailPolicy: policy,
    });
  };

  const updateThermalRule = (
    kind: 'nvme' | 'hdd',
    severity: 'Warnung' | 'Kritisch',
    nextTempC: number
  ) => {
    if (!onUpdateAlerting || Number.isNaN(nextTempC)) return;
    const clamped = Math.max(30, Math.min(95, Math.round(nextTempC)));
    const metric: NvmeAlertMetric = kind === 'nvme' ? 'nvme_temp_c' : 'hdd_temp_c';
    const existing = cfg.rules.find((r) => r.metric === metric && r.severity === severity);
    let nextRules: NvmeAlertRule[];
    if (existing) {
      nextRules = cfg.rules.map((r) =>
        r.id === existing.id ? { ...r, threshold: clamped, enabled: true } : r
      );
    } else {
      nextRules = [
        ...cfg.rules,
        {
          id: `rule-${kind}-temp-${severity.toLowerCase()}-${Date.now()}`,
          name: `${kind === 'nvme' ? 'NVMe' : 'HDD / SATA'} Temperatur ${severity}`,
          metric,
          operator: '>=',
          threshold: clamped,
          unit: '°C',
          durationSec: severity === 'Kritisch' ? 15 : 60,
          severity,
          targetScope: kind === 'nvme' ? 'Alle NVMe-Laufwerke' : 'Alle HDD-Laufwerke',
          channels: ['email', 'webhook'],
          cooldownMin: policy.cooldownMin,
          enabled: true,
        },
      ];
    }
    onUpdateAlerting({ ...cfg, rules: nextRules, emailPolicy: policy });
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = SMTP_PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    updateSmtp({
      host: preset.host,
      port: preset.port,
      tlsMode: preset.tlsMode,
    });
    onNotify?.(`SMTP-Vorlage „${preset.name}“ (${preset.host}:${preset.port}) übernommen.`);
  };

  const handleAddRecipient = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      onNotify?.('Bitte eine gültige E-Mail-Adresse eingeben.');
      return;
    }
    if (policy.recipientRoutes.some((r) => r.email.toLowerCase() === cleaned)) {
      onNotify?.('Diese E-Mail-Adresse ist bereits als Alarm-Empfänger hinterlegt.');
      return;
    }
    const route: SmartEmailRecipientRoute = {
      email: cleaned,
      label: newLabel.trim() || 'Storage Operator',
      minSeverity: newSeverity,
      includeDailyDigest: newSeverity === 'Warnung',
    };
    updatePolicy((prev) => ({
      ...prev,
      recipientRoutes: [...prev.recipientRoutes, route],
    }));
    setNewEmail('');
    setNewLabel('');
    onNotify?.(`Empfänger „${cleaned}“ für SMART- & NVMe-Alarme hinzugefügt.`);
  };

  const handleRemoveRecipient = (email: string) => {
    updatePolicy((prev) => ({
      ...prev,
      recipientRoutes: prev.recipientRoutes.filter((r) => r.email !== email),
    }));
    onNotify?.(`Empfänger „${email}“ entfernt.`);
  };

  const dispatchEmail = async (
    scenario: EmailPreviewScenario,
    opts?: { simulatedTempC?: number; simulatedAnomaly?: boolean }
  ) => {
    if (!onUpdateAlerting || sendingEmail) return;
    if (!cfg.smtp.enabled) {
      onNotify?.('SMTP-Versand ist aktuell deaktiviert. Bitte zuerst oben aktivieren.');
      return;
    }
    if (!cfg.smtp.host.trim() || policy.recipientRoutes.length === 0) {
      onNotify?.('Bitte SMTP-Host und mindestens einen E-Mail-Empfänger konfigurieren.');
      return;
    }

    const rendered = buildSmartAlertEmailPayload(state, scenario, opts);
    const ts = formatGermanTimestamp(new Date());

    if (isLiveHost) {
      setSendingEmail(true);
      try {
        const res = await sendLiveAlertEmail(adminToken, {
          host: cfg.smtp.host.trim(),
          port: cfg.smtp.port,
          tlsMode: cfg.smtp.tlsMode,
          username: cfg.smtp.username.trim() || undefined,
          password: smtpPassword || undefined,
          from: cfg.smtp.fromAddress.trim(),
          to: rendered.to,
          subject: rendered.subject,
          body: rendered.body,
        });
        const newRecord: SmartEmailDispatchRecord = {
          id: `mail-${Date.now()}`,
          timestamp: ts,
          category: rendered.category,
          severity: rendered.severity,
          devicePath: rendered.devicePath,
          subject: rendered.subject,
          recipients: rendered.to,
          smtpRelay: `${cfg.smtp.host}:${cfg.smtp.port} (${cfg.smtp.tlsMode})`,
          metricSummary: rendered.metricSummary,
          bodyPreview: rendered.body,
          deliveryStatus: 'Zugestellt',
          latencyMs: res.latencyMs,
        };
        const eventSeverity: 'Warnung' | 'Kritisch' | 'Test' =
          scenario === 'test' || scenario === 'daily-digest'
            ? 'Test'
            : rendered.severity === 'Kritisch'
              ? 'Kritisch'
              : 'Warnung';
        onUpdateAlerting({
          ...cfg,
          emailPolicy: policy,
          emailDispatchLog: [newRecord, ...dispatchLog].slice(0, 40),
          history: [
            {
              id: `evt-mail-${Date.now()}`,
              timestamp: ts,
              ruleName:
                scenario === 'daily-digest'
                  ? 'SMART Tagesbericht (Live SMTP)'
                  : 'SMTP Live-Verbindungstest',
              devicePath: rendered.devicePath,
              metricSummary: rendered.metricSummary,
              severity: eventSeverity,
              channelSummary: `E-Mail → ${rendered.to.join(', ')}`,
              deliveryStatus: (scenario === 'test' ? 'Test erfolgreich' : 'Zugestellt') as
                | 'Test erfolgreich'
                | 'Zugestellt',
            },
            ...cfg.history,
          ].slice(0, 30),
        });
        setPreviewScenario(scenario);
        setExpandedLogId(newRecord.id);
        onNotify?.(
          `E-Mail (${rendered.category}) real über ${cfg.smtp.host} an ${rendered.to.length} Empfänger zugestellt (${res.latencyMs} ms).`
        );
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify?.('Admin-Anmeldung erforderlich, um E-Mails über den Live-Host zu versenden.');
          return;
        }
        const errMsg = err instanceof Error ? err.message : 'SMTP-Versand fehlgeschlagen';
        const failRecord: SmartEmailDispatchRecord = {
          id: `mail-${Date.now()}`,
          timestamp: ts,
          category: rendered.category,
          severity: rendered.severity,
          devicePath: rendered.devicePath,
          subject: rendered.subject,
          recipients: rendered.to,
          smtpRelay: `${cfg.smtp.host}:${cfg.smtp.port} (${cfg.smtp.tlsMode})`,
          metricSummary: errMsg,
          bodyPreview: rendered.body,
          deliveryStatus: 'Fehlgeschlagen',
          latencyMs: 0,
        };
        onUpdateAlerting({
          ...cfg,
          emailPolicy: policy,
          emailDispatchLog: [failRecord, ...dispatchLog].slice(0, 40),
        });
        setExpandedLogId(failRecord.id);
        onNotify?.(`SMTP-Versand fehlgeschlagen: ${errMsg}`);
      } finally {
        setSendingEmail(false);
      }
      return;
    }

    const latencyMs = 210 + Math.floor(Math.random() * 240);
    const isSimulated = scenario === 'nvme-thermal' || scenario === 'smart-anomaly';

    const newRecord: SmartEmailDispatchRecord = {
      id: `mail-${Date.now()}`,
      timestamp: ts,
      category: rendered.category,
      severity: rendered.severity,
      devicePath: rendered.devicePath,
      subject: rendered.subject,
      recipients: rendered.to,
      smtpRelay: `${cfg.smtp.host}:${cfg.smtp.port} (${cfg.smtp.tlsMode})`,
      metricSummary: rendered.metricSummary,
      bodyPreview: rendered.body,
      deliveryStatus: isSimulated ? 'Simuliert' : 'Zugestellt',
      latencyMs,
    };

    const eventSeverity: 'Warnung' | 'Kritisch' | 'Test' =
      scenario === 'test' || scenario === 'daily-digest'
        ? 'Test'
        : rendered.severity === 'Kritisch'
          ? 'Kritisch'
          : 'Warnung';

    onUpdateAlerting({
      ...cfg,
      emailPolicy: policy,
      emailDispatchLog: [newRecord, ...dispatchLog].slice(0, 40),
      history: [
        {
          id: `evt-mail-${Date.now()}`,
          timestamp: ts,
          ruleName:
            scenario === 'nvme-thermal'
              ? 'NVMe Temperatur E-Mail-Alarm'
              : scenario === 'smart-anomaly'
                ? 'Kritische SMART-Anomalie E-Mail-Alarm'
                : scenario === 'daily-digest'
                  ? 'SMART Tagesbericht (E-Mail)'
                  : 'SMTP / msmtp Verbindungstest',
          devicePath: rendered.devicePath,
          metricSummary: rendered.metricSummary,
          severity: eventSeverity,
          channelSummary: `E-Mail → ${rendered.to.join(', ')}`,
          deliveryStatus: (scenario === 'test' ? 'Test erfolgreich' : 'Zugestellt') as
            | 'Test erfolgreich'
            | 'Zugestellt',
        },
        ...cfg.history,
      ].slice(0, 30),
    });

    setPreviewScenario(scenario);
    setExpandedLogId(newRecord.id);
    onNotify?.(
      `E-Mail (${rendered.category}) über ${cfg.smtp.host} an ${rendered.to.length} Empfänger zugestellt (${latencyMs} ms).`
    );
  };

  const handleCopyConfig = () => {
    navigator.clipboard?.writeText(configContent);
    setCopiedConfig(true);
    window.setTimeout(() => setCopiedConfig(false), 1800);
    onNotify?.('Konfiguration in die Zwischenablage kopiert.');
  };

  const handleDownloadDeployScript = () => {
    const script = generateFullSmartEmailDeployScript(state);
    const blob = new Blob([script], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `arctis-smart-email-alerting-${state.hostname}.sh`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify?.('Provisioning-Skript „arctis-smart-email-alerting.sh“ heruntergeladen.');
  };

  return (
    <div className="space-y-4">
      <div className="px-6 pt-5">
        <DualViewStudioBanner
          title="SMART E-Mail-Alarm- & msmtp-Studio"
          subtitle="SMTP-Zustellung, Empfänger-Routing, smartd-Trigger und fertige Arch-Provisioning-Skripte."
          versionTag="v3.6.0 Norda Kardelo"
          mode={studioMode}
          onModeChange={setStudioMode}
          onNotify={onNotify}
          reportFilename={`arctis-smart-email-policy-${state.hostname}.txt`}
          buildReportText={() =>
            [
              `ArctisOS SMART E-Mail-Alarmierungsbericht`,
              `Host: ${state.hostname} · SMTP aktiv: ${cfg.smtp.enabled ? 'Ja' : 'Nein'}`,
              `Aktive Trigger: ${activeTriggerCount}/${TRIGGER_DEFINITIONS.length}`,
              `Versandprotokoll-Einträge: ${dispatchLog.length}`,
            ].join('\n')
          }
          kpis={[
            {
              label: 'SMTP-Dienst',
              value: cfg.smtp.enabled ? 'Aktiv' : 'Deaktiviert',
              sublabel: cfg.smtp.host || 'Kein Relay hinterlegt',
              tone: cfg.smtp.enabled ? 'ok' : 'warn',
            },
            {
              label: 'Aktive Trigger',
              value: `${activeTriggerCount}/${TRIGGER_DEFINITIONS.length}`,
              sublabel: 'NVMe & SMART-Ereignisse',
              tone: activeTriggerCount > 0 ? 'ok' : 'warn',
            },
            {
              label: 'SMTP-Empfänger',
              value: `${cfg.smtp.recipients.length}`,
              sublabel: cfg.smtp.recipients[0] || 'Keine Empfängeradresse',
            },
            {
              label: 'Versand-Protokoll',
              value: `${dispatchLog.length}`,
              sublabel: 'Gesendete Alarm-E-Mails',
            },
          ]}
          templates={[
            {
              id: 'smart-email-script-download',
              title: 'Arch msmtp/smartd-Skript laden',
              description: 'Exportiert das komplette Provisioning-Skript für /etc/msmtprc & smartd.',
              actionLabel: 'Skript exportieren',
              onApply: () => handleDownloadDeployScript(),
            },
            {
              id: 'smart-email-enable-smtp',
              title: 'SMTP-Alarmierung aktivieren',
              description: 'Schaltet den E-Mail-Versand für kritische SMART/NVMe-Ausfälle ein.',
              actionLabel: 'SMTP aktivieren',
              onApply: () => {
                onUpdateAlerting?.({
                  ...cfg,
                  smtp: { ...cfg.smtp, enabled: true },
                });
                onNotify?.('SMTP-Alarmierung für SMART- & NVMe-Warnungen aktiviert.');
              },
            },
            {
              id: 'smart-email-test-payload',
              title: 'msmtprc-Konfiguration prüfen',
              description: 'Zeigt die generierte /etc/msmtprc-Vorlage für TLS-gesicherten Versand.',
              actionLabel: 'msmtprc öffnen',
              onApply: () => {
                setConfigTab('msmtprc');
                setShowConfigBundle(true);
                onNotify?.('msmtprc-Konfigurationsvorschau geöffnet.');
              },
            },
          ]}
          expertChecks={[
            {
              id: 'msmtp-test-cli',
              title: 'msmtp-Relay mit Test-Mail verifizieren',
              description: 'Prüft TLS-Handshake und Authentifizierung direkt gegen den konfigurierten SMTP-Server.',
              command: `printf "Subject: ArctisOS SMART Test\\n\\nTest erfolgreich." | sudo msmtp -v ${cfg.smtp.recipients[0] || 'admin@example.local'}`,
            },
            {
              id: 'smartd-conf-check',
              title: 'smartd.conf Syntax & E-Mail-Handler prüfen',
              description: 'Validiert /etc/smartd.conf und prüft Rechte des Handler-Skripts.',
              command: 'sudo smartd -q onecheck && ls -l /etc/msmtprc /usr/local/sbin/arctis-smart-alert.sh',
            },
            {
              id: 'msmtp-log-tail',
              title: 'Letzte msmtp-Zustellungslogs prüfen',
              description: 'Zeigt aktuelle SMTP-Antwortcodes und eventuelle Relay-Fehler.',
              command: 'sudo tail -n 30 /var/log/msmtp.log',
            },
          ]}
        />
      </div>

      <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
      {/* Summary & Primary Action Strip */}
      <div className="px-6 py-4 bg-slate-50/70 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
              <span>E-Mail-Alarmierung (SMTP / msmtp · smartd)</span>
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span
              className={`font-mono font-semibold ${
                cfg.smtp.enabled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {cfg.smtp.enabled ? 'Aktiv' : 'Pausiert'}
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
              {cfg.smtp.host}:{cfg.smtp.port} ({cfg.smtp.tlsMode})
            </span>
          </div>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {policy.recipientRoutes.length} Empfänger · {activeTriggerCount}/{TRIGGER_DEFINITIONS.length}{' '}
            SMART/NVMe-Auslöser aktiv · NVMe {nvmeThermal.warnC}/{nvmeThermal.critC} °C ·{' '}
            {dispatchLog.length} protokollierte Mails
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={cfg.smtp.enabled}
              onChange={(e) => updateSmtp({ enabled: e.target.checked })}
              className="accent-[#0077e6]"
            />
            <span>SMTP aktiv</span>
          </label>
          {connectionMode !== 'live-host' && (
            <button
              type="button"
              onClick={() => setShowConfigBundle((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>{showConfigBundle ? 'msmtp / smartd ausblenden' : 'msmtp & Handler-Skript'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={sendingEmail}
            onClick={() => void dispatchEmail('test')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sendingEmail ? 'Sende SMTP...' : 'Test-E-Mail senden'}</span>
          </button>
        </div>
      </div>

      {/* Arch Linux Config Bundle Drawer (Mockup/Preview only) */}
      {connectionMode !== 'live-host' && showConfigBundle && (
        <div className="px-6 py-4 bg-[#050505] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#141414] rounded-lg text-xs">
              {(
                [
                  { id: 'msmtprc', label: '/etc/msmtprc' },
                  { id: 'handler', label: 'arctis-smart-email.sh' },
                  { id: 'smartd', label: '/etc/smartd.conf' },
                  { id: 'deploy', label: 'Komplett-Installer (.sh)' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setConfigTab(tab.id)}
                  className={`px-2.5 py-1 font-mono text-[11px] rounded-md transition-colors whitespace-nowrap ${
                    configTab === tab.id
                      ? 'bg-[#0078D4] text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyConfig}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 rounded-md whitespace-nowrap"
              >
                {copiedConfig ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedConfig ? 'Kopiert' : 'Kopieren'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadDeployScript}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Installer laden</span>
              </button>
            </div>
          </div>
          <pre className="text-[11px] font-mono text-slate-200 leading-relaxed overflow-x-auto max-h-72">
            {configContent}
          </pre>
        </div>
      )}

      {/* 2-Column Main Configuration: Left SMTP & Recipients | Right SMART & NVMe Triggers */}
      <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-100 dark:divide-white/[0.08]">
        {/* Left Column: SMTP Relay & Recipient Routing */}
        <div className="p-6 space-y-5">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. SMTP-Relay &amp; Versandrichtlinie
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Passwörter werden niemals im Klartext exportiert, sondern über{' '}
              <span className="font-mono">/etc/arctisos/secrets/smtp.pass</span> (chmod 600) gelesen.
            </p>
          </div>

          {/* Quick SMTP Provider Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Provider-Schnellvorlagen
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SMTP_PROVIDER_PRESETS.map((preset) => {
                const isSelected =
                  cfg.smtp.host === preset.host && cfg.smtp.port === preset.port;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset.id)}
                    title={preset.hint}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'border-[#0077e6] bg-[#0077e6]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                        : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* SMTP Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 text-xs">
            <label className="space-y-1 sm:col-span-4">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">SMTP-Host</span>
              <input
                type="text"
                value={cfg.smtp.host}
                onChange={(e) => updateSmtp({ host: e.target.value })}
                className="w-full px-3 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Port</span>
              <input
                type="number"
                value={cfg.smtp.port}
                onChange={(e) => updateSmtp({ port: Number(e.target.value) })}
                className="w-full px-3 py-1.5 font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">TLS-Modus</span>
              <select
                value={cfg.smtp.tlsMode}
                onChange={(e) =>
                  updateSmtp({
                    tlsMode: e.target.value as NvmeAlertingConfig['smtp']['tlsMode'],
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              >
                <option value="STARTTLS">STARTTLS</option>
                <option value="SMTPS (TLS 1.3)">SMTPS (TLS 1.3)</option>
                <option value="Keine">Keine</option>
              </select>
            </label>

            <label className="space-y-1 sm:col-span-4">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                SMTP-Benutzername (Auth)
              </span>
              <input
                type="text"
                value={cfg.smtp.username}
                onChange={(e) => updateSmtp({ username: e.target.value })}
                placeholder="alerts@domain.de"
                className="w-full px-3 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>

            <label className="space-y-1 sm:col-span-3">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Absender (From)</span>
              <input
                type="text"
                value={cfg.smtp.fromAddress}
                onChange={(e) => updateSmtp({ fromAddress: e.target.value })}
                className="w-full px-3 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>

            <label className="space-y-1 sm:col-span-3">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Betreff-Präfix</span>
              <input
                type="text"
                value={policy.subjectPrefix}
                onChange={(e) =>
                  updatePolicy((prev) => ({ ...prev, subjectPrefix: e.target.value }))
                }
                className="w-full px-3 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>

            {isLiveHost && (
              <label className="space-y-1 sm:col-span-6">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  SMTP-Passwort (optional für Auth — wird nur im Arbeitsspeicher für Live-Versand genutzt, nicht gespeichert)
                </span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={smtpPassword}
                  onChange={(e) => setSmtpPassword(e.target.value)}
                  placeholder="Optional bei Relay ohne Auth oder für AUTH LOGIN"
                  className="w-full px-3 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                />
              </label>
            )}
          </div>

          {/* Cooldown, Digest & Attachment Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-white/[0.07]">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Cooldown pro Drive (Min.)
              </span>
              <input
                type="number"
                min={1}
                max={1440}
                value={policy.cooldownMin}
                onChange={(e) =>
                  updatePolicy((prev) => ({
                    ...prev,
                    cooldownMin: Math.max(1, Number(e.target.value) || 15),
                  }))
                }
                className="w-full px-3 py-1.5 font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Tagesbericht Uhrzeit
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={policy.dailyDigestEnabled}
                  onChange={(e) =>
                    updatePolicy((prev) => ({ ...prev, dailyDigestEnabled: e.target.checked }))
                  }
                  aria-label="Täglichen SMART-Bericht aktivieren"
                  className="accent-[#0077e6]"
                />
                <input
                  type="time"
                  value={policy.dailyDigestTime}
                  disabled={!policy.dailyDigestEnabled}
                  onChange={(e) =>
                    updatePolicy((prev) => ({ ...prev, dailyDigestTime: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>
            </label>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={policy.attachSmartRawReport}
                  onChange={(e) =>
                    updatePolicy((prev) => ({
                      ...prev,
                      attachSmartRawReport: e.target.checked,
                    }))
                  }
                  className="accent-[#0077e6]"
                />
                <span>smartctl -a anhängen</span>
              </label>
            </div>
          </div>

          {/* Recipient Routing List */}
          <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-white/[0.07]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Empfänger &amp; Schweregrad-Routing ({policy.recipientRoutes.length})
              </span>
              <span className="text-[11px] text-slate-500">
                Synchron mit smartd.conf (-m)
              </span>
            </div>

            {policy.recipientRoutes.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/[0.12] rounded-lg">
                Keine Empfänger hinterlegt. Fügen Sie unten mindestens eine Adresse hinzu.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
                {policy.recipientRoutes.map((route) => (
                  <div
                    key={route.email}
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-slate-900 dark:text-slate-100 truncate">
                        {route.email}
                      </div>
                      <div className="text-[11px] text-slate-500">{route.label}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={route.minSeverity}
                        onChange={(e) =>
                          updatePolicy((prev) => ({
                            ...prev,
                            recipientRoutes: prev.recipientRoutes.map((r) =>
                              r.email === route.email
                                ? {
                                    ...r,
                                    minSeverity: e.target.value as 'Warnung' | 'Kritisch',
                                  }
                                : r
                            ),
                          }))
                        }
                        aria-label={`Schweregrad für ${route.email}`}
                        className="px-2 py-1 text-[11px] rounded-md bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
                      >
                        <option value="Warnung">Warnung &amp; Kritisch</option>
                        <option value="Kritisch">Nur Kritisch</option>
                      </select>
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={route.includeDailyDigest}
                          onChange={(e) =>
                            updatePolicy((prev) => ({
                              ...prev,
                              recipientRoutes: prev.recipientRoutes.map((r) =>
                                r.email === route.email
                                  ? { ...r, includeDailyDigest: e.target.checked }
                                  : r
                              ),
                            }))
                          }
                          className="accent-[#0077e6]"
                        />
                        <span>Digest</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleRemoveRecipient(route.email)}
                        aria-label={`${route.email} entfernen`}
                        className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddRecipient} className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="admin@domain.de"
                className="sm:col-span-5 px-3 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Rolle (z. B. Bereitschaft)"
                className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
              <select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value as 'Warnung' | 'Kritisch')}
                className="sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
              >
                <option value="Warnung">Alle</option>
                <option value="Kritisch">Kritisch</option>
              </select>
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Critical SMART Anomaly & NVMe Thermal Trigger Matrix */}
        <div className="p-6 space-y-5">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Auslöser für SMART-Anomalien &amp; NVMe-Temperaturen
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Änderungen an Temperaturgrenzen aktualisieren automatisch die aktiven{' '}
              <span className="font-mono">smartd -W</span> Regeln.
            </p>
          </div>

          {/* Direct NVMe & HDD Thermal Limit Strip */}
          <div className="grid grid-cols-3 gap-3 text-xs p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                <Flame className="w-3 h-3" />
                <span>NVMe Warn (°C)</span>
              </span>
              <input
                type="number"
                min={45}
                max={85}
                value={nvmeThermal.warnC}
                onChange={(e) => updateThermalRule('nvme', 'Warnung', Number(e.target.value))}
                className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-md bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-red-600 dark:text-red-400 inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                <span>NVMe Krit (°C)</span>
              </span>
              <input
                type="number"
                min={55}
                max={95}
                value={nvmeThermal.critC}
                onChange={(e) => updateThermalRule('nvme', 'Kritisch', Number(e.target.value))}
                className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-md bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                HDD Krit (°C)
              </span>
              <input
                type="number"
                min={40}
                max={75}
                value={hddThermal.critC}
                onChange={(e) => updateThermalRule('hdd', 'Kritisch', Number(e.target.value))}
                className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-md bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
              />
            </label>
          </div>

          {/* Trigger Checkboxes */}
          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
            {TRIGGER_DEFINITIONS.map((item) => {
              const checked = policy.triggers[item.key];
              return (
                <label
                  key={item.key}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-3 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {item.group === 'nvme' ? 'Thermik' : 'SMART'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.detail}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      updatePolicy((prev) => ({
                        ...prev,
                        triggers: {
                          ...prev.triggers,
                          [item.key]: e.target.checked,
                        },
                      }))
                    }
                    className="mt-0.5 accent-[#0077e6] shrink-0"
                  />
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live RFC-5322 Email Preview & Dispatch */}
      <div className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isLiveHost
                ? '3. Live E-Mail-Vorschau & Echter SMTP-Versand'
                : '3. Live E-Mail-Vorschau & Alarm-Simulation'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isLiveHost
                ? 'Prüfen Sie RFC-5322 Header und senden Sie echte Test-E-Mails oder Tagesberichte direkt über Ihr konfiguriertes SMTP-Relay.'
                : 'Prüfen Sie RFC-5322 Header, Empfänger-Routing und simulieren Sie einen echten NVMe-Temperatur- oder SMART-Anomalie-Versand.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg text-xs">
              {(isLiveHost
                ? ([
                    { id: 'daily-digest', label: 'Tagesbericht' },
                    { id: 'test', label: 'SMTP-Test' },
                  ] as const)
                : ([
                    { id: 'nvme-thermal', label: 'NVMe-Temperatur' },
                    { id: 'smart-anomaly', label: 'SMART-Anomalie' },
                    { id: 'daily-digest', label: 'Tagesbericht' },
                    { id: 'test', label: 'SMTP-Test' },
                  ] as const)
              ).map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setPreviewScenario(sc.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    previewScenario === sc.id
                      ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] text-xs">
          {!isLiveHost ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2">
                <span className="text-slate-600 dark:text-slate-400">Simulierte NVMe-Temp:</span>
                <input
                  type="range"
                  min={55}
                  max={88}
                  value={simNvmeTempC}
                  onChange={(e) => {
                    setSimNvmeTempC(Number(e.target.value));
                    setPreviewScenario('nvme-thermal');
                  }}
                  className="w-28 accent-amber-500"
                />
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    simNvmeTempC >= nvmeThermal.critC
                      ? 'text-red-600 dark:text-red-400'
                      : simNvmeTempC >= nvmeThermal.warnC
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {simNvmeTempC} °C
                </span>
              </label>
            </div>
          ) : (
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Live-SMTP-Relay: {cfg.smtp.host || 'nicht gesetzt'}:{cfg.smtp.port} ({cfg.smtp.tlsMode})
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!isLiveHost && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void dispatchEmail('nvme-thermal', { simulatedTempC: simNvmeTempC })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 rounded-lg whitespace-nowrap"
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>NVMe-Warnung mailen ({simNvmeTempC} °C)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void dispatchEmail('smart-anomaly', { simulatedAnomaly: true })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-red-500/40 text-red-700 dark:text-red-400 hover:bg-red-500/10 rounded-lg whitespace-nowrap"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>SMART-Anomalie simulieren &amp; mailen</span>
                </button>
              </>
            )}
            <button
              type="button"
              disabled={sendingEmail}
              onClick={() => void dispatchEmail('daily-digest')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Tagesbericht senden</span>
            </button>
          </div>
        </div>

        {/* RFC-5322 Email Preview Surface */}
        <div className="border border-slate-200 dark:border-white/[0.1] rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 dark:bg-[#050505] border-b border-slate-200/80 dark:border-white/[0.08] space-y-1 text-[11px] font-mono">
            {previewEmail.headers.map((h) => (
              <div key={h.key} className="flex gap-2">
                <span className="w-32 shrink-0 text-slate-500">{h.key}:</span>
                <span
                  className={
                    h.key === 'Subject'
                      ? 'font-semibold text-slate-900 dark:text-white break-all'
                      : 'text-slate-700 dark:text-slate-300 break-all'
                  }
                >
                  {h.value}
                </span>
              </div>
            ))}
          </div>
          <pre className="p-4 text-[11.5px] font-mono leading-relaxed bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap">
            {previewEmail.body}
          </pre>
        </div>
      </div>

      {/* Email Delivery Log (Zustellprotokoll) */}
      <div className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              4. E-Mail-Zustellprotokoll ({dispatchLog.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Klicken Sie auf einen Eintrag, um den versendeten Diagnose-Inhalt und das SMTP-Relay zu prüfen.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Laufwerk, Betreff, Empfänger..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white w-52"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg text-xs">
              {(['Alle', 'NVMe-Temperatur', 'SMART-Anomalie', 'Tagesbericht', 'Test'] as const).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setLogCategoryFilter(cat)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      logCategoryFilter === cat
                        ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white font-semibold shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {filteredLog.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/[0.12] rounded-lg">
            Keine E-Mail-Einträge für diesen Filter vorhanden. Senden Sie oben eine Test- oder Simulations-E-Mail.
          </div>
        ) : (
          <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Zeitpunkt</th>
                    <th className="py-2.5 px-4 font-medium">Kategorie &amp; Schweregrad</th>
                    <th className="py-2.5 px-4 font-medium">Laufwerk &amp; Betreff</th>
                    <th className="py-2.5 px-4 font-medium">Empfänger</th>
                    <th className="py-2.5 px-4 font-medium text-right">Status &amp; Latenz</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {filteredLog.map((rec) => {
                    const isExpanded = expandedLogId === rec.id;
                    const sevClass =
                      rec.severity === 'Kritisch'
                        ? 'text-red-600 dark:text-red-400 font-semibold'
                        : rec.severity === 'Warnung'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-sky-700 dark:text-sky-400 font-medium';
                    return (
                      <React.Fragment key={rec.id}>
                        <tr
                          onClick={() => setExpandedLogId(isExpanded ? null : rec.id)}
                          className={`cursor-pointer transition-colors ${
                            isExpanded
                              ? 'bg-slate-50 dark:bg-white/[0.04]'
                              : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {rec.timestamp}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="text-slate-800 dark:text-slate-200 font-medium">
                              {rec.category}
                            </span>
                            <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                            <span className={sevClass}>{rec.severity}</span>
                          </td>
                          <td className="py-2.5 px-4 min-w-[240px]">
                            <div className="font-mono text-slate-900 dark:text-slate-100 truncate max-w-md">
                              {rec.subject}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {rec.devicePath} · {rec.metricSummary}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {rec.recipients.join(', ')}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                rec.deliveryStatus === 'Fehlgeschlagen'
                                  ? 'text-red-600 dark:text-red-400 font-semibold'
                                  : 'text-emerald-700 dark:text-emerald-400 font-medium'
                              }
                            >
                              {rec.deliveryStatus}
                            </span>
                            <span className="ml-2 text-slate-400">{rec.latencyMs} ms</span>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/60 dark:bg-[#050505]">
                            <td colSpan={5} className="px-4 py-3">
                              <div className="text-[11px] font-mono text-slate-500 mb-1.5">
                                Relay: {rec.smtpRelay} · Empfänger: {rec.recipients.join(', ')}
                              </div>
                              <pre className="text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto">
                                {rec.bodyPreview}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
