import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Mail,
  Play,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Thermometer,
  Trash2,
} from 'lucide-react';
import {
  NasState,
  NvmeAlertingConfig,
  NvmeAlertMetric,
  NvmeAlertRule,
  SmartEmailDispatchRecord,
} from '../../types/nas';
import {
  DiskPredictiveAssessment,
  evaluateAlertRuleAgainstFleet,
  evaluateDiskPredictiveHealth,
  generateSmartdConfFromRules,
  getThermalThresholdsFromRules,
  PredictiveRiskLevel,
  SMART_ALERT_METRIC_META,
} from '../../utils/predictiveDriveHealth';
import {
  buildSmartAlertEmailPayload,
  resolveSmartEmailPolicy,
} from '../../utils/smartEmailAlerting';
import { SmartEmailAlertPanel } from './SmartEmailAlertPanel';
import { LiveConnectionMode, sendLiveAlertEmail } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface SmartPredictiveAlertPanelProps {
  state: NasState;
  onSelectDisk: (diskId: string) => void;
  onRunSelfTest: (diskId: string, testType: 'short' | 'long') => void;
  onUpdateAlerting?: (cfg: NvmeAlertingConfig) => void;
  onOpenFullAlertSettings?: () => void;
  onNotify?: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const RISK_FILTER_OPTIONS: Array<'Alle' | 'Auffällig' | 'Optimal'> = [
  'Alle',
  'Auffällig',
  'Optimal',
];

function getRiskTone(level: PredictiveRiskLevel): {
  textClass: string;
  barClass: string;
  rowHighlight: string;
} {
  switch (level) {
    case 'Kritisch':
      return {
        textClass: 'text-red-600 dark:text-red-400',
        barClass: 'bg-red-500',
        rowHighlight: 'bg-red-500/[0.04] dark:bg-red-500/[0.07]',
      };
    case 'Handlungsbedarf':
      return {
        textClass: 'text-amber-600 dark:text-amber-400',
        barClass: 'bg-amber-500',
        rowHighlight: 'bg-amber-500/[0.03] dark:bg-amber-500/[0.05]',
      };
    case 'Beobachten':
      return {
        textClass: 'text-sky-700 dark:text-sky-400',
        barClass: 'bg-sky-500',
        rowHighlight: '',
      };
    default:
      return {
        textClass: 'text-emerald-700 dark:text-emerald-400',
        barClass: 'bg-emerald-500',
        rowHighlight: '',
      };
  }
}

export const SmartPredictiveAlertPanel: React.FC<SmartPredictiveAlertPanelProps> = ({
  state,
  onSelectDisk,
  onRunSelfTest,
  onUpdateAlerting,
  onOpenFullAlertSettings,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [activeTab, setActiveTab] = useState<'predictive' | 'rules' | 'email'>('predictive');
  const [riskFilter, setRiskFilter] = useState<'Alle' | 'Auffällig' | 'Optimal'>('Alle');
  const [tempSimOffsetC, setTempSimOffsetC] = useState<number>(0);
  const effectiveTempSimOffsetC = isLiveHost ? 0 : tempSimOffsetC;
  const [acknowledgedDiskIds, setAcknowledgedDiskIds] = useState<Record<string, boolean>>({});
  const [showAddRuleForm, setShowAddRuleForm] = useState(false);
  const [showSmartdPreview, setShowSmartdPreview] = useState(false);
  const [copiedSmartd, setCopiedSmartd] = useState(false);

  // Add-rule form state
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleMetric, setNewRuleMetric] = useState<NvmeAlertMetric>('hdd_temp_c');
  const [newRuleOp, setNewRuleOp] = useState<NvmeAlertRule['operator']>('>=');
  const [newRuleThreshold, setNewRuleThreshold] = useState<number>(48);
  const [newRuleDuration, setNewRuleDuration] = useState<number>(60);
  const [newRuleSeverity, setNewRuleSeverity] = useState<'Warnung' | 'Kritisch'>('Warnung');
  const [newRuleScope, setNewRuleScope] = useState<string>('Alle HDD-Laufwerke');
  const [newRuleEmail, setNewRuleEmail] = useState(true);
  const [newRuleWebhook, setNewRuleWebhook] = useState(true);

  const cfg = state.nvmeAlerting;

  const assessments = useMemo<DiskPredictiveAssessment[]>(
    () =>
      state.disks
        .map((disk) => evaluateDiskPredictiveHealth(disk, state, effectiveTempSimOffsetC))
        .sort((a, b) => b.riskPct - a.riskPct),
    [state, effectiveTempSimOffsetC]
  );

  const flaggedAssessments = useMemo(
    () => assessments.filter((a) => a.riskLevel !== 'Optimal'),
    [assessments]
  );

  const activeUnackedAlerts = useMemo(
    () =>
      assessments.filter(
        (a) =>
          (a.riskLevel === 'Kritisch' || a.riskLevel === 'Handlungsbedarf') &&
          !acknowledgedDiskIds[a.disk.id]
      ),
    [assessments, acknowledgedDiskIds]
  );

  const visibleAssessments = useMemo(() => {
    if (riskFilter === 'Auffällig') return flaggedAssessments;
    if (riskFilter === 'Optimal') return assessments.filter((a) => a.riskLevel === 'Optimal');
    return assessments;
  }, [assessments, flaggedAssessments, riskFilter]);

  const evaluatedRules = useMemo(
    () =>
      cfg.rules.map((rule) => ({
        rule,
        evalResult: evaluateAlertRuleAgainstFleet(rule, state, effectiveTempSimOffsetC),
      })),
    [cfg.rules, state, effectiveTempSimOffsetC]
  );

  const triggeredRulesCount = evaluatedRules.filter(
    (item) => item.rule.enabled && item.evalResult.triggered
  ).length;

  const hddThermal = useMemo(
    () => getThermalThresholdsFromRules(cfg.rules, 'hdd'),
    [cfg.rules]
  );
  const nvmeThermal = useMemo(
    () => getThermalThresholdsFromRules(cfg.rules, 'nvme'),
    [cfg.rules]
  );

  const smartdConfText = useMemo(() => generateSmartdConfFromRules(state), [state]);

  const handleQuickThermalThresholdChange = (
    kind: 'hdd' | 'nvme',
    severity: 'Warnung' | 'Kritisch',
    nextTemp: number
  ) => {
    if (!onUpdateAlerting || Number.isNaN(nextTemp)) return;
    const clamped = Math.max(25, Math.min(95, Math.round(nextTemp)));
    const metric: NvmeAlertMetric = kind === 'nvme' ? 'nvme_temp_c' : 'hdd_temp_c';
    const existing = cfg.rules.find((r) => r.metric === metric && r.severity === severity);

    let updatedRules: NvmeAlertRule[];
    if (existing) {
      updatedRules = cfg.rules.map((r) =>
        r.id === existing.id ? { ...r, threshold: clamped, enabled: true } : r
      );
    } else {
      updatedRules = [
        ...cfg.rules,
        {
          id: `rule-${kind}-temp-${severity.toLowerCase()}-${Date.now()}`,
          name: `${kind === 'nvme' ? 'NVMe' : 'HDD / SATA'} Temperatur ${severity}`,
          metric,
          operator: '>=',
          threshold: clamped,
          unit: '°C',
          durationSec: severity === 'Kritisch' ? 30 : 120,
          severity,
          targetScope: kind === 'nvme' ? 'Alle NVMe-Laufwerke' : 'Alle HDD-Laufwerke',
          channels: ['email', 'webhook'],
          cooldownMin: severity === 'Kritisch' ? 10 : 30,
          enabled: true,
        },
      ];
    }

    onUpdateAlerting({ ...cfg, rules: updatedRules });
  };

  const handleToggleRule = (ruleId: string) => {
    if (!onUpdateAlerting) return;
    onUpdateAlerting({
      ...cfg,
      rules: cfg.rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r)),
    });
  };

  const handleInlineThresholdChange = (ruleId: string, val: number) => {
    if (!onUpdateAlerting || Number.isNaN(val)) return;
    onUpdateAlerting({
      ...cfg,
      rules: cfg.rules.map((r) => (r.id === ruleId ? { ...r, threshold: val } : r)),
    });
  };

  const handleToggleChannel = (ruleId: string, ch: 'email' | 'webhook') => {
    if (!onUpdateAlerting) return;
    onUpdateAlerting({
      ...cfg,
      rules: cfg.rules.map((r) => {
        if (r.id !== ruleId) return r;
        const has = r.channels.includes(ch);
        const nextChannels = has
          ? r.channels.filter((c) => c !== ch)
          : [...r.channels, ch];
        return { ...r, channels: nextChannels.length > 0 ? nextChannels : [ch] };
      }),
    });
  };

  const handleDeleteRule = (ruleId: string) => {
    if (!onUpdateAlerting) return;
    onUpdateAlerting({
      ...cfg,
      rules: cfg.rules.filter((r) => r.id !== ruleId),
    });
    onNotify?.('Benachrichtigungsregel wurde entfernt.');
  };

  const handleTriggerTestAlert = (rule: NvmeAlertRule, devicePath: string, summary: string) => {
    if (!onUpdateAlerting) return;
    const now = new Date();
    const ts = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}.${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const channelSummary = [
      rule.channels.includes('email') ? `E-Mail (${cfg.smtp.recipients.length})` : null,
      rule.channels.includes('webhook')
        ? `Webhooks (${cfg.webhooks.filter((w) => w.enabled).length})`
        : null,
    ]
      .filter(Boolean)
      .join(' + ');

    onUpdateAlerting({
      ...cfg,
      rules: cfg.rules.map((r) => (r.id === rule.id ? { ...r, lastTriggeredAt: ts } : r)),
      history: [
        {
          id: `evt-${Date.now()}`,
          timestamp: ts,
          ruleName: `${rule.name} (Test)`,
          devicePath: devicePath === '—' ? state.disks[0]?.devicePath ?? '/dev/sda' : devicePath,
          metricSummary: `${summary} (Schwelle ${rule.operator} ${rule.threshold} ${rule.unit})`,
          severity: 'Test' as const,
          channelSummary: channelSummary || 'DSM-Protokoll',
          deliveryStatus: 'Test erfolgreich' as const,
        },
        ...cfg.history,
      ].slice(0, 30),
    });
    onNotify?.(`Test-Benachrichtigung für "${rule.name}" über ${channelSummary || 'DSM'} gesendet.`);
  };

  const handleMetricSelectChange = (metric: NvmeAlertMetric) => {
    const meta = SMART_ALERT_METRIC_META[metric];
    setNewRuleMetric(metric);
    setNewRuleOp(meta.defaultOp);
    setNewRuleThreshold(meta.defaultThreshold);
    setNewRuleScope(meta.defaultScope);
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateAlerting) return;
    const meta = SMART_ALERT_METRIC_META[newRuleMetric];
    const channels: Array<'email' | 'webhook'> = [];
    if (newRuleEmail) channels.push('email');
    if (newRuleWebhook) channels.push('webhook');
    if (channels.length === 0) channels.push('email');

    const created: NvmeAlertRule = {
      id: `rule-smart-${Date.now()}`,
      name:
        newRuleName.trim() ||
        `${meta.shortLabel} ${newRuleSeverity} (${newRuleOp} ${newRuleThreshold} ${meta.defaultUnit})`,
      metric: newRuleMetric,
      operator: newRuleOp,
      threshold: newRuleThreshold,
      unit: meta.defaultUnit,
      durationSec: newRuleDuration,
      severity: newRuleSeverity,
      targetScope: newRuleScope,
      channels,
      cooldownMin: newRuleSeverity === 'Kritisch' ? 15 : 60,
      enabled: true,
    };

    onUpdateAlerting({
      ...cfg,
      rules: [created, ...cfg.rules],
    });
    setNewRuleName('');
    setShowAddRuleForm(false);
    onNotify?.(`Neue Alarmregel "${created.name}" gespeichert und aktiviert.`);
  };

  const handleCopySmartd = () => {
    navigator.clipboard?.writeText(smartdConfText);
    setCopiedSmartd(true);
    window.setTimeout(() => setCopiedSmartd(false), 1800);
  };

  const handleDispatchDriveIncidentEmail = async (item: DiskPredictiveAssessment) => {
    if (!onUpdateAlerting) return;
    if (!cfg.smtp.enabled) {
      setActiveTab('email');
      onNotify?.('SMTP-Versand ist deaktiviert — bitte im Tab „E-Mail-Alarmierung“ aktivieren.');
      return;
    }
    const isThermalIncident =
      Boolean(item.disk.nvmeLog) && item.effectiveTempC >= item.warnTempC;
    const scenario = isThermalIncident ? 'nvme-thermal' : 'smart-anomaly';
    const rendered = buildSmartAlertEmailPayload(state, scenario, {
      disk: item.disk,
      simulatedTempC: isThermalIncident ? item.effectiveTempC : undefined,
      simulatedAnomaly: !isThermalIncident && item.riskPct >= 35,
    });
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const ts = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}`;

    let latencyMs = 225 + Math.floor(Math.random() * 190);
    if (isLiveHost) {
      try {
        const res = await sendLiveAlertEmail(adminToken, {
          host: cfg.smtp.host.trim(),
          port: cfg.smtp.port,
          tlsMode: cfg.smtp.tlsMode,
          username: cfg.smtp.username.trim() || undefined,
          from: cfg.smtp.fromAddress.trim(),
          to: rendered.to,
          subject: rendered.subject,
          body: rendered.body,
        });
        latencyMs = res.latencyMs;
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify?.('Admin-Anmeldung erforderlich, um Alarm-E-Mails über den Live-Host zu versenden.');
          return;
        }
        onNotify?.(
          `SMTP-Versand fehlgeschlagen: ${err instanceof Error ? err.message : 'Unbekannter Fehler'}`
        );
        return;
      }
    }

    const rec: SmartEmailDispatchRecord = {
      id: `mail-drv-${Date.now()}`,
      timestamp: ts,
      category: rendered.category,
      severity: rendered.severity,
      devicePath: item.disk.devicePath,
      subject: rendered.subject,
      recipients: rendered.to,
      smtpRelay: `${cfg.smtp.host}:${cfg.smtp.port} (${cfg.smtp.tlsMode})`,
      metricSummary: rendered.metricSummary,
      bodyPreview: rendered.body,
      deliveryStatus: 'Zugestellt',
      latencyMs,
    };
    onUpdateAlerting({
      ...cfg,
      emailPolicy: resolveSmartEmailPolicy(state),
      emailDispatchLog: [rec, ...(cfg.emailDispatchLog ?? [])].slice(0, 40),
      history: [
        {
          id: `evt-drv-mail-${Date.now()}`,
          timestamp: ts,
          ruleName: `${rendered.category} (${item.disk.devicePath})`,
          devicePath: item.disk.devicePath,
          metricSummary: rendered.metricSummary,
          severity: (rendered.severity === 'Kritisch' ? 'Kritisch' : 'Warnung') as
            | 'Kritisch'
            | 'Warnung',
          channelSummary: `E-Mail → ${rendered.to.join(', ')}`,
          deliveryStatus: 'Zugestellt' as const,
        },
        ...cfg.history,
      ].slice(0, 30),
    });
    onNotify?.(
      `Alarm-E-Mail (${rendered.category}) für ${item.disk.devicePath} an ${rendered.to.length} Empfänger versendet (${latencyMs} ms).`
    );
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="SMART-Ausfallprognose & Frühwarn-Studio"
        subtitle="90-Tage-Risikobewertung für HDD/SSD/NVMe, thermische Schwellenwerte und direkte E-Mail-Eskalation."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-smart-predictive-${state.hostname}.txt`}
        buildReportText={() =>
          [
            `ArctisOS Prädiktiver SMART-Risikobericht`,
            `Host: ${state.hostname} · Laufwerke: ${state.disks.length}`,
            `Aktive Risikowarnungen: ${activeUnackedAlerts.length} · Ausgelöste Regeln: ${triggeredRulesCount}`,
            `Thermische Grenzen: HDD ${hddThermal.warnC}/${hddThermal.critC} °C · NVMe ${nvmeThermal.warnC}/${nvmeThermal.critC} °C`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Offene Risikowarnungen',
            value: `${activeUnackedAlerts.length}`,
            sublabel: activeUnackedAlerts.length > 0 ? 'Frühzeitiger Tausch prüfen' : 'Flotte unauffällig',
            tone: activeUnackedAlerts.length > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Ausgelöste Regeln',
            value: `${triggeredRulesCount}`,
            sublabel: 'smartd & NVMe-Sensorik',
            tone: triggeredRulesCount > 0 ? 'crit' : 'ok',
          },
          {
            label: 'HDD / NVMe Grenze',
            value: `${hddThermal.warnC}° / ${nvmeThermal.warnC}°C`,
            sublabel: `Kritisch ${hddThermal.critC}° / ${nvmeThermal.critC}°C`,
          },
          {
            label: 'Aktiver Bereich',
            value: activeTab === 'predictive' ? 'Prognose' : activeTab === 'rules' ? 'Regeln' : 'E-Mail',
            sublabel: `${state.disks.length} Laufwerke überwacht`,
          },
        ]}
        templates={[
          {
            id: 'smart-focus-risk',
            title: 'Nur auffällige Laufwerke filtern',
            description: 'Blendet unauffällige Platten aus und hebt Risiko-Laufwerke hervor.',
            actionLabel: 'Risiken zeigen',
            onApply: () => {
              setActiveTab('predictive');
              setRiskFilter('Auffällig');
              onNotify?.('SMART-Ausfallprognose auf auffällige Laufwerke gefiltert.');
            },
          },
          {
            id: 'smart-short-test-first',
            title: 'SMART Kurztest auf erstem Laufwerk',
            description: 'Startet sofort einen nicht-destruktiven 2-Minuten-Selbsttest.',
            actionLabel: 'Kurztest starten',
            onApply: () => {
              const first = state.disks[0];
              if (first) onRunSelfTest(first.id, 'short');
            },
          },
          {
            id: 'smart-open-email',
            title: 'E-Mail-Eskalation konfigurieren',
            description: 'Wechselt direkt zum integrierten SMART E-Mail-Alarm-Studio.',
            actionLabel: 'E-Mail-Tab öffnen',
            onApply: () => setActiveTab('email'),
          },
        ]}
        expertChecks={[
          {
            id: 'smartctl-scan-health',
            title: 'Alle Laufwerke per smartctl prüfen',
            description: 'Zeigt SMART-Gesamtstatus, Reallocated- und Pending-Sektoren aller Platten.',
            command: 'for d in /dev/sd? /dev/nvme?n1; do [ -e "$d" ] && sudo smartctl -H -A "$d"; done',
          },
          {
            id: 'smartd-service-check',
            title: 'smartd Hintergrund-Überwachung verifizieren',
            description: 'Prüft, ob der smartd-Daemon aktiv läuft und Regeln fehlerfrei lädt.',
            command: 'sudo smartd -q onecheck && systemctl status smartd --no-pager',
          },
          {
            id: 'nvme-smart-log',
            title: 'NVMe Critical Warning & Wear-Level abrufen',
            description: 'Liest NVMe Log Page 0x02 (Temperatur, Spare, Percentage Used, Media Errors).',
            command: 'sudo nvme smart-log /dev/nvme0',
          },
        ]}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      {/* Header + Segmented View Switch */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Prädiktive Ausfall-Alarme &amp; Thermische Schwellenwerte
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {activeUnackedAlerts.length} aktive Risikowarnungen · {triggeredRulesCount} ausgelöste Regeln · HDD {hddThermal.warnC}/{hddThermal.critC} °C · NVMe {nvmeThermal.warnC}/{nvmeThermal.critC} °C
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Interactive Thermal Stress Simulation Control (Preview only) */}
          {!isLiveHost && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg text-xs">
              <span className="px-2 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Thermik-Test:
              </span>
              {[0, 12, 24].map((offset) => (
                <button
                  key={offset}
                  type="button"
                  onClick={() => setTempSimOffsetC(offset)}
                  className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    tempSimOffsetC === offset
                      ? offset > 0
                        ? 'bg-amber-600 text-white font-semibold'
                        : 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {offset === 0 ? 'Live' : `+${offset} °C`}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('predictive')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'predictive'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
              <span>Ausfallprognose ({flaggedAssessments.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rules')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'rules'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Thermometer className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
              <span>Schwellenwerte &amp; Regeln ({cfg.rules.filter((r) => r.enabled).length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('email')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'email'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>E-Mail-Alarmierung ({cfg.smtp.recipients.length})</span>
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'predictive' ? (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
          {/* Active Predictive Failure Alert Strip */}
          {activeUnackedAlerts.length > 0 ? (
            <div className="px-6 py-4 bg-amber-500/[0.04] dark:bg-amber-500/[0.06] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {activeUnackedAlerts.length}{' '}
                    {activeUnackedAlerts.length === 1
                      ? 'Laufwerk mit erhöhtem Ausfall- oder Thermikrisiko'
                      : 'Laufwerke mit erhöhtem Ausfall- oder Thermikrisiko'}
                  </span>
                </div>
                {effectiveTempSimOffsetC > 0 && (
                  <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                    Simulation aktiv (+{effectiveTempSimOffsetC} °C Temperatur-Offset)
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {activeUnackedAlerts.map((item) => {
                  const tone = getRiskTone(item.riskLevel);
                  return (
                    <div
                      key={item.disk.id}
                      className="flex flex-wrap items-start justify-between gap-4 py-3 border-t border-amber-500/15 first:border-t-0 first:pt-0"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {item.disk.devicePath}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-700 dark:text-slate-300 font-medium">
                            {item.disk.model}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className={`font-mono font-semibold tabular-nums ${tone.textClass}`}>
                            {item.riskLevel} ({item.riskPct}% Risiko / 90 Tage)
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {item.effectiveTempC} °C (Limit {item.warnTempC}/{item.critTempC} °C)
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {item.primaryFactor}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Empfehlung: {item.recommendedAction}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectDisk(item.disk.id)}
                          className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.08] rounded-lg whitespace-nowrap"
                        >
                          Inspizieren
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDispatchDriveIncidentEmail(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 rounded-lg whitespace-nowrap"
                        >
                          <Mail className="w-3 h-3" />
                          <span>Per E-Mail melden</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRunSelfTest(item.disk.id, 'long')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap"
                        >
                          <Play className="w-3 h-3" />
                          <span>SMART-Test</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAcknowledgedDiskIds((prev) => ({ ...prev, [item.disk.id]: true }));
                            onNotify?.(`Risikowarnung für ${item.disk.devicePath} quittiert.`);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
                        >
                          Quittieren
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="px-6 py-3.5 bg-emerald-500/[0.03] dark:bg-emerald-500/[0.05] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Keine unquittierten prädiktiven Ausfallwarnungen aktiv. Alle überwachten Schwellenwerte im grünen Bereich.
                </span>
              </div>
              {Object.keys(acknowledgedDiskIds).length > 0 && (
                <button
                  type="button"
                  onClick={() => setAcknowledgedDiskIds({})}
                  className="text-[#0067C0] dark:text-[#4CC2FF] hover:underline font-medium"
                >
                  Quittierte Warnungen wieder einblenden
                </button>
              )}
            </div>
          )}

          {/* Filter Bar */}
          <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 dark:bg-[#050505]">
            <div className="flex items-center gap-1.5">
              {RISK_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setRiskFilter(opt)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    riskFilter === opt
                      ? 'bg-[#0077e6]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              Modell: Backblaze SMART-Korrelation (ID 5/187/197/198/199) + NVMe Log 0x02 + Thermik
            </span>
          </div>

          {/* Fleet Predictive Risk Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Laufwerk &amp; Pool</th>
                  <th className="py-2.5 px-4 font-medium min-w-[165px]">90-Tage Ausfallrisiko</th>
                  <th className="py-2.5 px-4 font-medium text-right">Thermik / Limit</th>
                  <th className="py-2.5 px-4 font-medium">Auslösende Faktoren</th>
                  <th className="py-2.5 px-4 font-medium text-right">Restlaufzeit</th>
                  <th className="py-2.5 px-6 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {visibleAssessments.map((item) => {
                  const tone = getRiskTone(item.riskLevel);
                  return (
                    <tr
                      key={item.disk.id}
                      onClick={() => onSelectDisk(item.disk.id)}
                      className={`cursor-pointer transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.04] ${tone.rowHighlight}`}
                    >
                      <td className="py-3 px-6">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {item.disk.devicePath}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {item.isNvme ? 'NVMe' : 'SATA HDD'} · {item.disk.poolName ?? 'Frei'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-between font-mono tabular-nums text-[11px] mb-1">
                          <span className={`font-semibold ${tone.textClass}`}>{item.riskPct}%</span>
                          <span className="text-slate-400">{item.riskLevel}</span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${tone.barClass}`}
                            style={{ width: `${Math.max(4, item.riskPct)}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            item.thermalState === 'Kritisch'
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : item.thermalState === 'Warnung'
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-slate-800 dark:text-slate-200'
                          }
                        >
                          {item.effectiveTempC} °C
                        </span>
                        <span className="text-slate-400">
                          {' '}
                          / {item.warnTempC}·{item.critTempC} °C
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-md">
                        <div className="truncate" title={item.primaryFactor}>
                          {item.primaryFactor}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        ~{item.estimatedRemainingMonths} Mon.
                      </td>
                      <td className="py-3 px-6 text-right font-semibold whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 ${tone.textClass}`}>
                          {item.riskLevel === 'Optimal' ? (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          ) : item.riskLevel === 'Beobachten' ? (
                            <Activity className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          <span>{item.riskLevel}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'rules' ? (
        /* Tab 2: Thermal Thresholds & Notification Rules */
        <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
          {/* Quick Thermal Threshold Controls (HDD + NVMe) */}
          <div className="px-6 py-4 bg-slate-50/70 dark:bg-[#050505] grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* HDD Thermal Limits */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Thermometer className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                  <span>HDD / SATA Thermische Grenzwerte (smartd -W)</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {state.disks.filter((d) => !d.nvmeLog).length} Laufwerke
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Warnschwelle (°C)
                  </span>
                  <input
                    type="number"
                    min={30}
                    max={65}
                    value={hddThermal.warnC}
                    onChange={(e) =>
                      handleQuickThermalThresholdChange('hdd', 'Warnung', Number(e.target.value))
                    }
                    className="w-full px-3 py-1.5 rounded-lg font-mono tabular-nums bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Kritisch (°C)
                  </span>
                  <input
                    type="number"
                    min={35}
                    max={75}
                    value={hddThermal.critC}
                    onChange={(e) =>
                      handleQuickThermalThresholdChange('hdd', 'Kritisch', Number(e.target.value))
                    }
                    className="w-full px-3 py-1.5 rounded-lg font-mono tabular-nums bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </label>
              </div>
            </div>

            {/* NVMe Thermal Limits */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>NVMe SSD Thermische Grenzwerte (Composite)</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {state.disks.filter((d) => Boolean(d.nvmeLog)).length} Laufwerke
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Warnschwelle (°C)
                  </span>
                  <input
                    type="number"
                    min={40}
                    max={85}
                    value={nvmeThermal.warnC}
                    onChange={(e) =>
                      handleQuickThermalThresholdChange('nvme', 'Warnung', Number(e.target.value))
                    }
                    className="w-full px-3 py-1.5 rounded-lg font-mono tabular-nums bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Kritisch (°C)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={95}
                    value={nvmeThermal.critC}
                    onChange={(e) =>
                      handleQuickThermalThresholdChange('nvme', 'Kritisch', Number(e.target.value))
                    }
                    className="w-full px-3 py-1.5 rounded-lg font-mono tabular-nums bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Rule Actions Toolbar */}
          <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Kanäle: SMTP {cfg.smtp.enabled ? `(${cfg.smtp.recipients.length} Empfänger)` : 'Aus'} · Webhooks ({cfg.webhooks.filter((w) => w.enabled).length} aktiv)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {connectionMode !== 'live-host' && (
                <button
                  type="button"
                  onClick={() => setShowSmartdPreview((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>{showSmartdPreview ? 'smartd.conf ausblenden' : 'smartd.conf anzeigen'}</span>
                </button>
              )}
              {onOpenFullAlertSettings && (
                <button
                  type="button"
                  onClick={onOpenFullAlertSettings}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>SMTP &amp; Webhooks</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddRuleForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Neue Regel</span>
              </button>
            </div>
          </div>

          {/* Add New Rule Inline Form */}
          {showAddRuleForm && (
            <form
              onSubmit={handleCreateRule}
              className="px-6 py-4 bg-slate-50/80 dark:bg-[#060606] space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Regelname</span>
                  <input
                    type="text"
                    value={newRuleName}
                    onChange={(e) => setNewRuleName(e.target.value)}
                    placeholder="z. B. RAIDZ2 HDD Übertemperatur > 48 °C"
                    className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Metrik</span>
                  <select
                    value={newRuleMetric}
                    onChange={(e) => handleMetricSelectChange(e.target.value as NvmeAlertMetric)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  >
                    {(Object.keys(SMART_ALERT_METRIC_META) as NvmeAlertMetric[]).map((m) => (
                      <option key={m} value={m}>
                        {SMART_ALERT_METRIC_META[m].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Zielbereich</span>
                  <select
                    value={newRuleScope}
                    onChange={(e) => setNewRuleScope(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  >
                    <option value="Alle Laufwerke">Alle Laufwerke</option>
                    <option value="Alle HDD-Laufwerke">Alle HDD-Laufwerke</option>
                    <option value="Alle NVMe-Laufwerke">Alle NVMe-Laufwerke</option>
                    {state.disks.map((d) => (
                      <option key={d.id} value={d.devicePath}>
                        {d.devicePath} ({d.model})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Operator</span>
                  <select
                    value={newRuleOp}
                    onChange={(e) => setNewRuleOp(e.target.value as NvmeAlertRule['operator'])}
                    className="w-full px-2.5 py-1.5 rounded-lg font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  >
                    <option value=">=">&gt;=</option>
                    <option value=">">&gt;</option>
                    <option value="<=">&lt;=</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Schwelle ({SMART_ALERT_METRIC_META[newRuleMetric].defaultUnit})
                  </span>
                  <input
                    type="number"
                    value={newRuleThreshold}
                    onChange={(e) => setNewRuleThreshold(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-lg font-mono tabular-nums bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Dauer (Sek.)</span>
                  <input
                    type="number"
                    min={0}
                    value={newRuleDuration}
                    onChange={(e) => setNewRuleDuration(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-lg font-mono tabular-nums bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Schweregrad</span>
                  <select
                    value={newRuleSeverity}
                    onChange={(e) => setNewRuleSeverity(e.target.value as 'Warnung' | 'Kritisch')}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  >
                    <option value="Warnung">Warnung</option>
                    <option value="Kritisch">Kritisch</option>
                  </select>
                </label>

                <div className="flex items-center gap-3 pb-1.5">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newRuleEmail}
                      onChange={(e) => setNewRuleEmail(e.target.checked)}
                    />
                    <span>E-Mail</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newRuleWebhook}
                      onChange={(e) => setNewRuleWebhook(e.target.checked)}
                    />
                    <span>Webhook</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddRuleForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.06]"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
                >
                  Regel speichern
                </button>
              </div>
            </form>
          )}

          {/* Live smartd.conf Preview (Mockup/Preview only) */}
          {connectionMode !== 'live-host' && showSmartdPreview && (
            <div className="px-6 py-4 bg-[#050505] relative">
              <button
                type="button"
                onClick={handleCopySmartd}
                className="absolute top-3 right-6 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 rounded-md"
              >
                {copiedSmartd ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedSmartd ? 'Kopiert' : 'Kopieren'}</span>
              </button>
              <pre className="text-[11px] font-mono text-slate-200 leading-relaxed overflow-x-auto pr-24">
                {smartdConfText}
              </pre>
            </div>
          )}

          {/* Rules Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Aktiv</th>
                  <th className="py-2.5 px-4 font-medium">Benachrichtigungsregel &amp; Bereich</th>
                  <th className="py-2.5 px-4 font-medium">Schwellenwert</th>
                  <th className="py-2.5 px-4 font-medium">Live-Wert</th>
                  <th className="py-2.5 px-4 font-medium">Kanäle</th>
                  <th className="py-2.5 px-6 font-medium text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {evaluatedRules.map(({ rule, evalResult }) => {
                  const isFiring = rule.enabled && evalResult.triggered;
                  return (
                    <tr
                      key={rule.id}
                      className={
                        isFiring
                          ? 'bg-amber-500/[0.05] dark:bg-amber-500/[0.08]'
                          : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.03]'
                      }
                    >
                      <td className="py-3 px-6">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={() => handleToggleRule(rule.id)}
                          aria-label={`Regel ${rule.name} umschalten`}
                          className="cursor-pointer accent-[#0077e6]"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {rule.name}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span
                            className={
                              rule.severity === 'Kritisch'
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : 'text-amber-600 dark:text-amber-400 font-semibold'
                            }
                          >
                            {rule.severity}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {SMART_ALERT_METRIC_META[rule.metric]?.shortLabel ?? rule.metric} · {rule.targetScope}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-slate-500">{rule.operator}</span>
                          <input
                            type="number"
                            value={rule.threshold}
                            onChange={(e) =>
                              handleInlineThresholdChange(rule.id, Number(e.target.value))
                            }
                            aria-label={`Schwellenwert für ${rule.name}`}
                            className="w-16 px-2 py-1 rounded-md text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white text-right"
                          />
                          <span className="text-slate-500">{rule.unit}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={
                            isFiring
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {isFiring ? `AUSGELÖST · ${evalResult.currentSummary}` : evalResult.currentSummary}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          {evalResult.worstDevice}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleToggleChannel(rule.id, 'email')}
                            className={
                              rule.channels.includes('email')
                                ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                                : 'text-slate-400 line-through'
                            }
                          >
                            E-Mail
                          </button>
                          <span className="text-slate-300 dark:text-slate-700">/</span>
                          <button
                            type="button"
                            onClick={() => handleToggleChannel(rule.id, 'webhook')}
                            className={
                              rule.channels.includes('webhook')
                                ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                                : 'text-slate-400 line-through'
                            }
                          >
                            Webhook
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleTriggerTestAlert(
                                rule,
                                evalResult.worstDevice,
                                evalResult.currentSummary
                              )
                            }
                            title="Test-Alarm für diese Regel auslösen"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-md"
                          >
                            <Send className="w-3 h-3" />
                            <span>Test</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRule(rule.id)}
                            title="Regel löschen"
                            aria-label={`Regel ${rule.name} löschen`}
                            className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <SmartEmailAlertPanel
          state={state}
          onUpdateAlerting={onUpdateAlerting}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}
      </section>
    </div>
  );
};
