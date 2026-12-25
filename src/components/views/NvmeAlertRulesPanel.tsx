import React, { useMemo, useState } from 'react';
import {
  Bell,
  Mail,
  Webhook,
  Plus,
  Trash2,
  Send,
  CheckCircle2,
  AlertTriangle,
  Terminal,
  Copy,
  Check,
  ShieldAlert,
  Clock,
} from 'lucide-react';
import {
  HardwareSensorReading,
  NasState,
  NvmeAlertMetric,
  NvmeAlertRule,
  NvmeAlertingConfig,
  NvmeWebhookEndpoint,
} from '../../types/nas';
import { generateNvmeAlertingConf } from '../../utils/archConfigGenerators';
import {
  LiveConnectionMode,
  sendLiveAlertEmail,
  sendLiveAlertWebhook,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface NvmeAlertRulesPanelProps {
  state: NasState;
  liveNvmeSensors: HardwareSensorReading[];
  onUpdateAlerting: (cfg: NvmeAlertingConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const METRIC_META: Record<
  NvmeAlertMetric,
  {
    label: string;
    defaultUnit: NvmeAlertRule['unit'];
    defaultOp: NvmeAlertRule['operator'];
    defaultThreshold: number;
  }
> = {
  nvme_temp_c: {
    label: 'NVMe Temperatur (hwmon)',
    defaultUnit: '°C',
    defaultOp: '>=',
    defaultThreshold: 65,
  },
  hdd_temp_c: {
    label: 'HDD / SATA Temperatur (smartd)',
    defaultUnit: '°C',
    defaultOp: '>=',
    defaultThreshold: 45,
  },
  nvme_wear_pct: {
    label: 'NVMe SMART Wear-Level (Percentage Used)',
    defaultUnit: '%',
    defaultOp: '>=',
    defaultThreshold: 80,
  },
  nvme_spare_pct: {
    label: 'NVMe Available Spare (Reserveblöcke)',
    defaultUnit: '%',
    defaultOp: '<=',
    defaultThreshold: 15,
  },
  nvme_media_errors: {
    label: 'NVMe Medien- & Integritätsfehler',
    defaultUnit: 'Fehler',
    defaultOp: '>',
    defaultThreshold: 0,
  },
  nvme_throttling_min: {
    label: 'NVMe Thermal Throttling Warnzeit',
    defaultUnit: 'min',
    defaultOp: '>=',
    defaultThreshold: 5,
  },
  reallocated_sectors: {
    label: 'SMART ID 5 · Wiederzugewiesene Sektoren',
    defaultUnit: 'Sektoren',
    defaultOp: '>=',
    defaultThreshold: 1,
  },
  pending_sectors: {
    label: 'SMART ID 197/198 · Schwebende Sektoren',
    defaultUnit: 'Sektoren',
    defaultOp: '>',
    defaultThreshold: 0,
  },
  failure_risk_pct: {
    label: 'Prädiktives 90-Tage Ausfallrisiko',
    defaultUnit: '%',
    defaultOp: '>=',
    defaultThreshold: 35,
  },
};

function evaluateRuleLive(
  rule: NvmeAlertRule,
  state: NasState,
  liveNvmeSensors: HardwareSensorReading[]
): { triggered: boolean; currentSummary: string; worstDevice: string } {
  const compare = (val: number) => {
    if (rule.operator === '>=') return val >= rule.threshold;
    if (rule.operator === '<=') return val <= rule.threshold;
    return val > rule.threshold;
  };

  if (
    rule.metric === 'hdd_temp_c' ||
    rule.metric === 'reallocated_sectors' ||
    rule.metric === 'pending_sectors' ||
    rule.metric === 'failure_risk_pct'
  ) {
    const hddDisks = state.disks.filter((d) => {
      if (rule.targetScope === 'Alle HDD-Laufwerke') return !d.nvmeLog;
      if (rule.targetScope === 'Alle NVMe-Laufwerke') return Boolean(d.nvmeLog);
      if (rule.targetScope === 'Alle Laufwerke') return true;
      return d.devicePath === rule.targetScope;
    });
    if (hddDisks.length === 0) {
      return { triggered: false, currentSummary: '—', worstDevice: '—' };
    }
    if (rule.metric === 'hdd_temp_c') {
      const worst = [...hddDisks].sort((a, b) => b.temperatureC - a.temperatureC)[0];
      return {
        triggered: compare(worst.temperatureC),
        currentSummary: `${worst.temperatureC.toFixed(1)} °C`,
        worstDevice: worst.devicePath,
      };
    }
    if (rule.metric === 'reallocated_sectors') {
      const getRealloc = (d: NasState['disks'][number]) =>
        Number.parseInt(d.smartAttributes.find((a) => a.id === 5)?.rawValue ?? '0', 10) || 0;
      const worst = [...hddDisks].sort((a, b) => getRealloc(b) - getRealloc(a))[0];
      const val = getRealloc(worst);
      return {
        triggered: compare(val),
        currentSummary: `${val} Sektoren`,
        worstDevice: worst.devicePath,
      };
    }
    if (rule.metric === 'pending_sectors') {
      const getPend = (d: NasState['disks'][number]) =>
        (Number.parseInt(d.smartAttributes.find((a) => a.id === 197)?.rawValue ?? '0', 10) || 0) +
        (Number.parseInt(d.smartAttributes.find((a) => a.id === 198)?.rawValue ?? '0', 10) || 0);
      const worst = [...hddDisks].sort((a, b) => getPend(b) - getPend(a))[0];
      const val = getPend(worst);
      return {
        triggered: compare(val),
        currentSummary: `${val} Sektoren`,
        worstDevice: worst.devicePath,
      };
    }
    const worstRiskDisk =
      hddDisks.find((d) => d.healthStatus !== 'PASSED') ?? hddDisks[0];
    const approxRisk = worstRiskDisk.healthStatus === 'WARNUNG' ? 42 : 6;
    return {
      triggered: compare(approxRisk),
      currentSummary: `${approxRisk}%`,
      worstDevice: worstRiskDisk.devicePath,
    };
  }

  const nvmeDisks = state.disks.filter((d) => {
    if (!d.nvmeLog) return false;
    if (
      rule.targetScope !== 'Alle NVMe-Laufwerke' &&
      rule.targetScope !== 'Alle Laufwerke' &&
      d.devicePath !== rule.targetScope
    ) {
      return false;
    }
    return true;
  });

  if (nvmeDisks.length === 0) {
    return { triggered: false, currentSummary: '—', worstDevice: '—' };
  }

  if (rule.metric === 'nvme_temp_c') {
    let worstVal = -Infinity;
    let worstDev = nvmeDisks[0].devicePath;
    nvmeDisks.forEach((d) => {
      const matched = liveNvmeSensors.filter((s) => s.deviceRef === d.devicePath);
      const t =
        matched.length > 0 ? Math.max(...matched.map((s) => s.currentC)) : d.temperatureC;
      if (t > worstVal) {
        worstVal = t;
        worstDev = d.devicePath;
      }
    });
    return {
      triggered: compare(worstVal),
      currentSummary: `${worstVal.toFixed(1)} °C`,
      worstDevice: worstDev,
    };
  }

  if (rule.metric === 'nvme_wear_pct') {
    const worst = [...nvmeDisks].sort(
      (a, b) => (b.nvmeLog?.percentageUsed ?? 0) - (a.nvmeLog?.percentageUsed ?? 0)
    )[0];
    const val = worst.nvmeLog?.percentageUsed ?? 0;
    return {
      triggered: compare(val),
      currentSummary: `${val}%`,
      worstDevice: worst.devicePath,
    };
  }

  if (rule.metric === 'nvme_spare_pct') {
    const worst = [...nvmeDisks].sort(
      (a, b) => (a.nvmeLog?.availableSparePct ?? 100) - (b.nvmeLog?.availableSparePct ?? 100)
    )[0];
    const val = worst.nvmeLog?.availableSparePct ?? 100;
    return {
      triggered: compare(val),
      currentSummary: `${val}%`,
      worstDevice: worst.devicePath,
    };
  }

  if (rule.metric === 'nvme_media_errors') {
    const worst = [...nvmeDisks].sort(
      (a, b) => (b.nvmeLog?.mediaErrors ?? 0) - (a.nvmeLog?.mediaErrors ?? 0)
    )[0];
    const val = worst.nvmeLog?.mediaErrors ?? 0;
    return {
      triggered: compare(val),
      currentSummary: `${val} Fehler`,
      worstDevice: worst.devicePath,
    };
  }

  const worst = [...nvmeDisks].sort(
    (a, b) =>
      (b.nvmeLog?.warningCompositeTempMin ?? 0) - (a.nvmeLog?.warningCompositeTempMin ?? 0)
  )[0];
  const val = worst.nvmeLog?.warningCompositeTempMin ?? 0;
  return {
    triggered: compare(val),
    currentSummary: `${val} min`,
    worstDevice: worst.devicePath,
  };
}

export const NvmeAlertRulesPanel: React.FC<NvmeAlertRulesPanelProps> = ({
  state,
  liveNvmeSensors,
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
  const nvmeDisks = useMemo(() => state.disks.filter((d) => Boolean(d.nvmeLog)), [state.disks]);

  // New Rule Form State
  const [showAddRule, setShowAddRule] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleMetric, setRuleMetric] = useState<NvmeAlertMetric>('nvme_temp_c');
  const [ruleOp, setRuleOp] = useState<NvmeAlertRule['operator']>('>=');
  const [ruleThreshold, setRuleThreshold] = useState<number>(68);
  const [ruleSeverity, setRuleSeverity] = useState<'Warnung' | 'Kritisch'>('Kritisch');
  const [ruleScope, setRuleScope] = useState<string>('Alle NVMe-Laufwerke');
  const [ruleDuration, setRuleDuration] = useState<number>(30);
  const [ruleCooldown, setRuleCooldown] = useState<number>(15);
  const [ruleUseEmail, setRuleUseEmail] = useState(true);
  const [ruleUseWebhook, setRuleUseWebhook] = useState(true);

  // SMTP Recipient Input
  const [newRecipient, setNewRecipient] = useState('');

  // New Webhook Form State
  const [showAddWebhook, setShowAddWebhook] = useState(false);
  const [whName, setWhName] = useState('');
  const [whProvider, setWhProvider] = useState<NvmeWebhookEndpoint['provider']>('Slack');
  const [whUrl, setWhUrl] = useState('');
  const [whAuthHeader, setWhAuthHeader] = useState(false);

  // Config Preview Toggle
  const [showConfigPreview, setShowConfigPreview] = useState(false);
  const [copiedConf, setCopiedConf] = useState(false);

  const evaluations = useMemo(() => {
    const map: Record<string, ReturnType<typeof evaluateRuleLive>> = {};
    cfg.rules.forEach((r) => {
      map[r.id] = evaluateRuleLive(r, state, liveNvmeSensors);
    });
    return map;
  }, [cfg.rules, state, liveNvmeSensors]);

  const activeRulesCount = cfg.rules.filter((r) => r.enabled).length;
  const firingCount = cfg.rules.filter((r) => r.enabled && evaluations[r.id]?.triggered).length;
  const activeWebhooksCount = cfg.webhooks.filter((w) => w.enabled).length;

  const sampleWebhookPayload = useMemo(() => {
    const sampleDisk = nvmeDisks[nvmeDisks.length - 1] ?? nvmeDisks[0];
    return JSON.stringify(
      {
        source: 'ArctisOS-NVMe-Monitor',
        host: state.hostname,
        severity: 'critical',
        rule: 'NVMe SMART Kritischer Verschleiß / Temperatur',
        device: sampleDisk?.devicePath ?? '/dev/nvme2n1',
        model: sampleDisk?.model ?? 'Micron 7450 PRO',
        metrics: {
          temperature_c: sampleDisk?.temperatureC ?? 45.8,
          percentage_used: sampleDisk?.nvmeLog?.percentageUsed ?? 14,
          available_spare_pct: sampleDisk?.nvmeLog?.availableSparePct ?? 98,
          media_errors: sampleDisk?.nvmeLog?.mediaErrors ?? 0,
        },
        timestamp: new Date().toISOString(),
      },
      null,
      2
    );
  }, [nvmeDisks, state.hostname]);

  const nowStamp = () => {
    const d = new Date();
    return `${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = METRIC_META[ruleMetric];
    const channels: Array<'email' | 'webhook'> = [];
    if (ruleUseEmail) channels.push('email');
    if (ruleUseWebhook) channels.push('webhook');
    if (channels.length === 0) {
      onNotify('Bitte mindestens einen Kanal (E-Mail oder Webhook) auswählen.');
      return;
    }

    const newRule: NvmeAlertRule = {
      id: `rule-${Date.now()}`,
      name: ruleName.trim() || `${meta.label} (${ruleOp} ${ruleThreshold} ${meta.defaultUnit})`,
      metric: ruleMetric,
      operator: ruleOp,
      threshold: ruleThreshold,
      unit: meta.defaultUnit,
      durationSec: ruleDuration,
      severity: ruleSeverity,
      targetScope: ruleScope,
      channels,
      cooldownMin: ruleCooldown,
      enabled: true,
    };

    onUpdateAlerting({
      ...cfg,
      rules: [newRule, ...cfg.rules],
    });
    setRuleName('');
    setShowAddRule(false);
    onNotify(`NVMe Alarmregel „${newRule.name}“ gespeichert.`);
  };

  const handleTestRule = async (rule: NvmeAlertRule) => {
    const evalRes = evaluations[rule.id];
    const stamp = nowStamp();
    const chParts: string[] = [];
    const errors: string[] = [];
    const updatedWebhooks = [...cfg.webhooks];

    if (isLiveHost) {
      if (rule.channels.includes('email') && cfg.smtp.enabled) {
        if (!cfg.smtp.host.trim() || cfg.smtp.recipients.length === 0) {
          errors.push('SMTP unvollständig konfiguriert');
        } else {
          try {
            const res = await sendLiveAlertEmail(adminToken, {
              host: cfg.smtp.host.trim(),
              port: cfg.smtp.port,
              tlsMode: cfg.smtp.tlsMode,
              username: cfg.smtp.username.trim() || undefined,
              from: cfg.smtp.fromAddress.trim(),
              to: cfg.smtp.recipients,
              subject: `[ArctisOS ${state.hostname}] Test-Alarm: ${rule.name}`,
              body: `Host: ${state.hostname}\nRegel: ${rule.name}\nGerät: ${evalRes?.worstDevice ?? 'System'}\nAktuell: ${evalRes?.currentSummary ?? 'OK'} (Schwellenwert: ${rule.operator} ${rule.threshold} ${rule.unit})\nZeitpunkt: ${stamp}`,
            });
            chParts.push(`E-Mail (${res.latencyMs} ms)`);
          } catch (err) {
            if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
              onRequireAuth?.();
              onNotify('Admin-Anmeldung erforderlich, um Live-Alarme zu testen.');
              return;
            }
            errors.push(`SMTP: ${err instanceof Error ? err.message : 'Fehler'}`);
          }
        }
      }
      if (rule.channels.includes('webhook')) {
        const activeWhs = cfg.webhooks.filter((w) => w.enabled);
        for (const wh of activeWhs) {
          try {
            const res = await sendLiveAlertWebhook(adminToken, {
              url: wh.url,
              title: `ArctisOS Test-Alarm: ${rule.name}`,
              message: `Host ${state.hostname} · ${evalRes?.worstDevice ?? 'System'} · Ist: ${evalRes?.currentSummary ?? 'OK'}`,
            });
            chParts.push(`${wh.provider} (HTTP ${res.statusCode})`);
            const idx = updatedWebhooks.findIndex((item) => item.id === wh.id);
            if (idx >= 0) updatedWebhooks[idx] = { ...updatedWebhooks[idx], lastStatus: 'Zugestellt', lastSentAt: stamp };
          } catch (err) {
            if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
              onRequireAuth?.();
              onNotify('Admin-Anmeldung erforderlich, um Live-Webhooks zu testen.');
              return;
            }
            errors.push(`${wh.name}: ${err instanceof Error ? err.message : 'Fehler'}`);
            const idx = updatedWebhooks.findIndex((item) => item.id === wh.id);
            if (idx >= 0) updatedWebhooks[idx] = { ...updatedWebhooks[idx], lastStatus: 'Fehler', lastSentAt: stamp };
          }
        }
      }

      const channelSummary =
        chParts.length > 0
          ? chParts.join(' + ')
          : errors.length > 0
          ? `Fehlgeschlagen: ${errors.join(' | ')}`
          : 'Kein aktiver Kanal';
      const deliveryStatus = errors.length === 0 && chParts.length > 0 ? 'Zugestellt' : 'Fehlgeschlagen';

      onUpdateAlerting({
        ...cfg,
        rules: cfg.rules.map((r) => (r.id === rule.id ? { ...r, lastTriggeredAt: stamp } : r)),
        webhooks: updatedWebhooks,
        history: [
          {
            id: `evt-${Date.now()}`,
            timestamp: stamp,
            ruleName: `${rule.name} (Live-Test)`,
            devicePath: evalRes?.worstDevice ?? 'System',
            metricSummary: `Ist: ${evalRes?.currentSummary ?? 'OK'} · Regel: ${rule.operator} ${rule.threshold} ${rule.unit}`,
            severity: 'Test',
            channelSummary,
            deliveryStatus,
          },
          ...cfg.history.slice(0, 19),
        ],
      });
      onNotify(
        deliveryStatus === 'Zugestellt'
          ? `Live-Test-Alarm „${rule.name}“ real zugestellt über ${channelSummary}.`
          : `Live-Test-Alarm „${rule.name}“ fehlgeschlagen: ${errors.join(' | ') || 'Kein Kanal aktiv'}`
      );
      return;
    }

    if (rule.channels.includes('email') && cfg.smtp.enabled) {
      chParts.push(`E-Mail (${cfg.smtp.recipients.length} Empf.)`);
    }
    if (rule.channels.includes('webhook') && activeWebhooksCount > 0) {
      chParts.push(
        cfg.webhooks
          .filter((w) => w.enabled)
          .map((w) => w.provider)
          .join(', ')
      );
    }
    const channelSummary = chParts.length > 0 ? chParts.join(' + ') : 'Kein aktiver Kanal';
    onUpdateAlerting({
      ...cfg,
      rules: cfg.rules.map((r) => (r.id === rule.id ? { ...r, lastTriggeredAt: stamp } : r)),
      history: [
        {
          id: `evt-${Date.now()}`,
          timestamp: stamp,
          ruleName: `${rule.name} (Vorschau)`,
          devicePath: evalRes?.worstDevice ?? '/dev/nvme0n1',
          metricSummary: `Ist: ${evalRes?.currentSummary ?? 'OK'} · Regel: ${rule.operator} ${rule.threshold} ${rule.unit}`,
          severity: 'Test',
          channelSummary,
          deliveryStatus: 'Test erfolgreich',
        },
        ...cfg.history.slice(0, 19),
      ],
    });
    onNotify(`Vorschau-Test für „${rule.name}“ (echter Versand erfolgt auf dem Live-Host).`);
  };

  const handleToggleRuleChannel = (ruleId: string, channel: 'email' | 'webhook') => {
    onUpdateAlerting({
      ...cfg,
      rules: cfg.rules.map((r) => {
        if (r.id !== ruleId) return r;
        const has = r.channels.includes(channel);
        const nextChannels = has
          ? r.channels.filter((c) => c !== channel)
          : [...r.channels, channel];
        return { ...r, channels: nextChannels.length > 0 ? nextChannels : [channel] };
      }),
    });
  };

  const handleAddRecipient = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newRecipient.trim();
    if (!cleaned || !cleaned.includes('@')) {
      onNotify('Bitte eine gültige E-Mail-Adresse eingeben.');
      return;
    }
    if (cfg.smtp.recipients.includes(cleaned)) {
      setNewRecipient('');
      return;
    }
    onUpdateAlerting({
      ...cfg,
      smtp: {
        ...cfg.smtp,
        recipients: [...cfg.smtp.recipients, cleaned],
      },
    });
    setNewRecipient('');
    onNotify(`Empfänger ${cleaned} hinzugefügt.`);
  };

  const handleTestSmtp = async () => {
    if (!cfg.smtp.host.trim() || cfg.smtp.recipients.length === 0) {
      onNotify('Bitte SMTP-Host und mindestens einen Empfänger konfigurieren.');
      return;
    }
    const stamp = nowStamp();
    if (isLiveHost) {
      try {
        const res = await sendLiveAlertEmail(adminToken, {
          host: cfg.smtp.host.trim(),
          port: cfg.smtp.port,
          tlsMode: cfg.smtp.tlsMode,
          username: cfg.smtp.username.trim() || undefined,
          from: cfg.smtp.fromAddress.trim(),
          to: cfg.smtp.recipients,
          subject: `[ArctisOS ${state.hostname}] SMTP Verbindungstest`,
          body: `Erfolgreicher Live-SMTP-Verbindungstest vom ArctisOS NAS Host ${state.hostname} um ${stamp}.`,
        });
        onUpdateAlerting({
          ...cfg,
          history: [
            {
              id: `evt-smtp-${Date.now()}`,
              timestamp: stamp,
              ruleName: 'SMTP Live-Verbindungstest',
              devicePath: 'System',
              metricSummary: `${cfg.smtp.host}:${cfg.smtp.port} (${res.latencyMs} ms)`,
              severity: 'Test',
              channelSummary: `E-Mail → ${cfg.smtp.recipients.join(', ')}`,
              deliveryStatus: 'Zugestellt',
            },
            ...cfg.history.slice(0, 19),
          ],
        });
        onNotify(`Test-E-Mail real über ${cfg.smtp.host} zugestellt (${res.latencyMs} ms).`);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Admin-Anmeldung erforderlich für echten SMTP-Test.');
          return;
        }
        const errMsg = err instanceof Error ? err.message : 'SMTP-Fehler';
        onUpdateAlerting({
          ...cfg,
          history: [
            {
              id: `evt-smtp-${Date.now()}`,
              timestamp: stamp,
              ruleName: 'SMTP Live-Verbindungstest',
              devicePath: 'System',
              metricSummary: errMsg,
              severity: 'Test',
              channelSummary: `E-Mail → ${cfg.smtp.recipients.join(', ')}`,
              deliveryStatus: 'Fehlgeschlagen',
            },
            ...cfg.history.slice(0, 19),
          ],
        });
        onNotify(`SMTP-Test fehlgeschlagen: ${errMsg}`);
      }
      return;
    }
    onNotify('Vorschau-Modus: Echter SMTP-Versand erfolgt nur auf einem verbundenen ArctisOS Live-Host.');
  };

  const handleAddWebhook = (e: React.FormEvent) => {
    e.preventDefault();
    const urlTrimmed = whUrl.trim();
    if (!/^https?:\/\/.+/i.test(urlTrimmed)) {
      onNotify('Bitte eine gültige Webhook-URL (https:// oder http://) angeben.');
      return;
    }
    const endpoint: NvmeWebhookEndpoint = {
      id: `wh-${Date.now()}`,
      name: whName.trim() || `${whProvider} NVMe Webhook`,
      provider: whProvider,
      url: urlTrimmed,
      authHeaderEnabled: whAuthHeader,
      enabled: true,
      lastStatus: 'Bereit',
      lastSentAt: 'Noch nie',
    };
    onUpdateAlerting({
      ...cfg,
      webhooks: [...cfg.webhooks, endpoint],
    });
    setWhName('');
    setWhUrl('');
    setShowAddWebhook(false);
    onNotify(`Webhook-Endpunkt „${endpoint.name}“ angelegt.`);
  };

  const handleTestWebhook = async (wh: NvmeWebhookEndpoint) => {
    const stamp = nowStamp();
    if (isLiveHost) {
      try {
        const res = await sendLiveAlertWebhook(adminToken, {
          url: wh.url,
          title: `ArctisOS Webhook-Test (${wh.provider})`,
          message: `Verbindungstest vom Live-Host ${state.hostname} (${stamp}).`,
          payload: JSON.parse(sampleWebhookPayload),
        });
        onUpdateAlerting({
          ...cfg,
          webhooks: cfg.webhooks.map((item) =>
            item.id === wh.id ? { ...item, lastStatus: 'Zugestellt', lastSentAt: stamp } : item
          ),
          history: [
            {
              id: `evt-wh-${Date.now()}`,
              timestamp: stamp,
              ruleName: `Webhook Live-Test (${wh.provider})`,
              devicePath: nvmeDisks[0]?.devicePath ?? 'System',
              metricSummary: `HTTP ${res.statusCode} (${res.latencyMs} ms) · ${wh.url.slice(0, 38)}`,
              severity: 'Test',
              channelSummary: `${wh.name} (${wh.provider})`,
              deliveryStatus: 'Zugestellt',
            },
            ...cfg.history.slice(0, 19),
          ],
        });
        onNotify(`Webhook „${wh.name}“ real zugestellt (HTTP ${res.statusCode}, ${res.latencyMs} ms).`);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Admin-Anmeldung erforderlich für echten Webhook-Test.');
          return;
        }
        const errMsg = err instanceof Error ? err.message : 'Webhook-Fehler';
        onUpdateAlerting({
          ...cfg,
          webhooks: cfg.webhooks.map((item) =>
            item.id === wh.id ? { ...item, lastStatus: 'Fehler', lastSentAt: stamp } : item
          ),
          history: [
            {
              id: `evt-wh-${Date.now()}`,
              timestamp: stamp,
              ruleName: `Webhook Live-Test (${wh.provider})`,
              devicePath: nvmeDisks[0]?.devicePath ?? 'System',
              metricSummary: errMsg,
              severity: 'Test',
              channelSummary: `${wh.name} (${wh.provider})`,
              deliveryStatus: 'Fehlgeschlagen',
            },
            ...cfg.history.slice(0, 19),
          ],
        });
        onNotify(`Webhook-Test fehlgeschlagen: ${errMsg}`);
      }
      return;
    }
    onNotify('Vorschau-Modus: Echter HTTP-Webhook-Versand erfolgt nur auf einem verbundenen ArctisOS Live-Host.');
  };

  const exportedConf = useMemo(() => generateNvmeAlertingConf(state), [state]);

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="NVMe-Alarmregeln & Wear-Level-Studio"
        subtitle="Automatisierte Temperatur-, Spare-Block- und SMART-Wear-Regeln mit SMTP- & Webhook-Benachrichtigung."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-nvme-rules-${state.hostname}.txt`}
        buildReportText={() =>
          [
            `ArctisOS NVMe-Regelwerk-Bericht`,
            `Host: ${state.hostname} · Überwachte NVMe-Laufwerke: ${nvmeDisks.length}`,
            `Aktive Regeln: ${activeRulesCount} · Ausgelöst: ${firingCount}`,
            `SMTP: ${cfg.smtp.enabled ? 'Aktiv' : 'Aus'} · Aktive Webhooks: ${activeWebhooksCount}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Aktive Regeln',
            value: `${activeRulesCount}`,
            sublabel: `${cfg.rules.length} Regeln konfiguriert`,
            tone: activeRulesCount > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Aktuell ausgelöst',
            value: `${firingCount}`,
            sublabel: firingCount > 0 ? 'Schwellwert überschritten' : 'Alle Werte im Soll',
            tone: firingCount > 0 ? 'crit' : 'ok',
          },
          {
            label: 'NVMe-Sensoren',
            value: `${liveNvmeSensors.length}`,
            sublabel: `${nvmeDisks.length} NVMe-Laufwerke`,
          },
          {
            label: 'Alarm-Kanäle',
            value: `${(cfg.smtp.enabled ? 1 : 0) + activeWebhooksCount}`,
            sublabel: `SMTP ${cfg.smtp.enabled ? 'an' : 'aus'} · ${activeWebhooksCount} Webhook(s)`,
          },
        ]}
        templates={[
          {
            id: 'nvme-preset-thermal',
            title: 'Neue NVMe-Übertemperatur-Regel (68 °C)',
            description: 'Öffnet das Regel-Formular vorkonfiguriert für kritische NVMe-Temperatur.',
            actionLabel: 'Regel vorbereiten',
            onApply: () => {
              setRuleMetric('nvme_temp_c');
              setRuleOp('>=');
              setRuleThreshold(68);
              setRuleSeverity('Kritisch');
              setRuleName('NVMe Kritische Hitze >= 68 °C');
              setShowAddRule(true);
              onNotify('NVMe-Temperaturregel (68 °C) im Formular vorbereitet.');
            },
          },
          {
            id: 'nvme-preset-wear',
            title: 'NVMe Wear-Level Frühwarnung (80 %)',
            description: 'Warnt rechtzeitig, bevor TBW-Verschleiß das Herstellerlimit erreicht.',
            actionLabel: 'Wear-Regel laden',
            onApply: () => {
              setRuleMetric('nvme_wear_pct');
              setRuleOp('>=');
              setRuleThreshold(80);
              setRuleSeverity('Warnung');
              setRuleName('NVMe Verschleiß >= 80 %');
              setShowAddRule(true);
              onNotify('NVMe Wear-Level-Regel (80 %) im Formular vorbereitet.');
            },
          },
          {
            id: 'nvme-preset-spare',
            title: 'Available Spare Schutz (<= 15 %)',
            description: 'Meldet schwindende NAND-Reserveblöcke vor einem Read-Only-Ausfall.',
            actionLabel: 'Spare-Regel laden',
            onApply: () => {
              setRuleMetric('nvme_spare_pct');
              setRuleOp('<=');
              setRuleThreshold(15);
              setRuleSeverity('Kritisch');
              setRuleName('NVMe Reserveblöcke <= 15 %');
              setShowAddRule(true);
              onNotify('NVMe Available-Spare-Regel (<= 15 %) vorbereitet.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'nvme-list-cli',
            title: 'Alle NVMe-Namespaces & Firmware-Stände prüfen',
            description: 'Zeigt Modell, Seriennummer, Namespace-Größe und Firmware-Revision.',
            command: 'sudo nvme list',
          },
          {
            id: 'nvme-sensors-cli',
            title: 'hwmon NVMe-Temperatursensoren abfragen',
            description: 'Liest Composite- und Controller-Temperaturen direkt über lm-sensors.',
            command: 'sensors | grep -A 4 nvme',
          },
          {
            id: 'nvme-error-log',
            title: 'NVMe Controller-Fehlerlog prüfen',
            description: 'Zeigt die letzten 16 Hardware-/Transportfehler-Einträge des NVMe-Controllers.',
            command: 'sudo nvme error-log /dev/nvme0 -e 16',
          },
        ]}
      />

      {/* Top Status & Global Toggle Bar */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-lg bg-[#0077e6]/12 dark:bg-[#4CC2FF]/15 text-[#0077e6] dark:text-[#4CC2FF] inline-flex items-center justify-center shrink-0">
            <Bell className="w-4.5 h-4.5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Automatisierte NVMe Temperatur- &amp; SMART Wear-Level Alarme
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {activeRulesCount} aktive Regeln · {firingCount} aktuell ausgelöst · SMTP{' '}
              {cfg.smtp.enabled ? `(${cfg.smtp.recipients.length} Empf.)` : 'Aus'} · {activeWebhooksCount} Webhooks aktiv
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111]">
            <input
              type="checkbox"
              checked={cfg.enabled}
              onChange={(e) => onUpdateAlerting({ ...cfg, enabled: e.target.checked })}
              className="accent-[#0077e6]"
            />
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Alerting-Engine aktiv
            </span>
          </label>

          {connectionMode !== 'live-host' && (
            <button
              type="button"
              onClick={() => setShowConfigPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              <Terminal className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
              Alertmanager &amp; smartd Konfig
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAddRule((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Neue Regel
          </button>
        </div>
      </section>

      {/* Collapsible Alertmanager / smartd Config Preview (Mockup/Preview only) */}
      {connectionMode !== 'live-host' && showConfigPreview && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-semibold text-slate-900 dark:text-white">
              /etc/prometheus/rules/nvme_alerts.rules.yml · /etc/alertmanager/alertmanager.yml · /etc/smartd.conf
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(exportedConf);
                setCopiedConf(true);
                window.setTimeout(() => setCopiedConf(false), 1800);
                onNotify('Alertmanager & smartd Konfiguration kopiert.');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200"
            >
              {copiedConf ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedConf ? 'Kopiert' : 'Kopieren'}
            </button>
          </div>
          <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1] max-h-[320px]">
            {exportedConf}
          </pre>
        </section>
      )}

      {/* Collapsible Create Alert Rule Form */}
      {showAddRule && (
        <form
          onSubmit={handleCreateRule}
          className="bg-white dark:bg-[#0A0A0A] border border-[#0077e6]/40 dark:border-[#4CC2FF]/35 rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="font-semibold text-sm text-slate-900 dark:text-white">
            Neue NVMe Temperatur- oder SMART-Alarmregel anlegen
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="md:col-span-2">
              <label className="block text-slate-500 mb-1">Regelname</label>
              <input
                type="text"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="z. B. NVMe SLOG Temperatur über 68 °C"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Schweregrad</label>
              <select
                value={ruleSeverity}
                onChange={(e) => setRuleSeverity(e.target.value as 'Warnung' | 'Kritisch')}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                <option value="Warnung">Warnung</option>
                <option value="Kritisch">Kritisch</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Metrik</label>
              <select
                value={ruleMetric}
                onChange={(e) => {
                  const m = e.target.value as NvmeAlertMetric;
                  setRuleMetric(m);
                  setRuleOp(METRIC_META[m].defaultOp);
                  setRuleThreshold(METRIC_META[m].defaultThreshold);
                }}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                {(Object.keys(METRIC_META) as NvmeAlertMetric[]).map((k) => (
                  <option key={k} value={k}>
                    {METRIC_META[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">
                Bedingung &amp; Schwellenwert ({METRIC_META[ruleMetric].defaultUnit})
              </label>
              <div className="flex gap-2">
                <select
                  value={ruleOp}
                  onChange={(e) => setRuleOp(e.target.value as NvmeAlertRule['operator'])}
                  className="w-20 px-2 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value=">=">&gt;=</option>
                  <option value=">">&gt;</option>
                  <option value="<=">&lt;=</option>
                </select>
                <input
                  type="number"
                  value={ruleThreshold}
                  onChange={(e) => setRuleThreshold(Number(e.target.value))}
                  className="flex-1 px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Ziel-Laufwerke</label>
              <select
                value={ruleScope}
                onChange={(e) => setRuleScope(e.target.value)}
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                <option value="Alle NVMe-Laufwerke">Alle NVMe-Laufwerke</option>
                {nvmeDisks.map((d) => (
                  <option key={d.id} value={d.devicePath}>
                    {d.devicePath} ({d.model.split(' ').slice(0, 2).join(' ')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Haltezeit (Sekunden)</label>
              <input
                type="number"
                min={0}
                value={ruleDuration}
                onChange={(e) => setRuleDuration(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Cooldown (Minuten)</label>
              <input
                type="number"
                min={1}
                value={ruleCooldown}
                onChange={(e) => setRuleCooldown(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>

            <div className="flex items-end gap-4 pb-1.5">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ruleUseEmail}
                  onChange={(e) => setRuleUseEmail(e.target.checked)}
                  className="accent-[#0077e6]"
                />
                <span>E-Mail (SMTP)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ruleUseWebhook}
                  onChange={(e) => setRuleUseWebhook(e.target.checked)}
                  className="accent-[#0077e6]"
                />
                <span>Webhook</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowAddRule(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd]"
            >
              Regel speichern
            </button>
          </div>
        </form>
      )}

      {/* Alert Rules Matrix Table */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Konfigurierte NVMe Temperatur- &amp; SMART-Regeln ({cfg.rules.length})
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            Live-Auswertung gegen hwmon + NVMe Log 0x02
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
              <tr>
                <th className="py-2.5 px-5 font-medium">Aktiv</th>
                <th className="py-2.5 px-3 font-medium">Regel &amp; Umfang</th>
                <th className="py-2.5 px-3 font-medium">Schwellenwert</th>
                <th className="py-2.5 px-3 font-medium">Live-Istwert</th>
                <th className="py-2.5 px-3 font-medium">Kanäle</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-5 font-medium text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {cfg.rules.map((rule) => {
                const evalRes = evaluations[rule.id];
                const isFiring = cfg.enabled && rule.enabled && evalRes?.triggered;
                return (
                  <tr
                    key={rule.id}
                    className={`hover:bg-slate-50/70 dark:hover:bg-white/[0.03] ${
                      !rule.enabled ? 'opacity-55' : ''
                    }`}
                  >
                    <td className="py-3 px-5">
                      <input
                        type="checkbox"
                        aria-label={`${rule.name} umschalten`}
                        checked={rule.enabled}
                        onChange={(e) =>
                          onUpdateAlerting({
                            ...cfg,
                            rules: cfg.rules.map((r) =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                            ),
                          })
                        }
                        className="accent-[#0077e6]"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        {rule.severity === 'Kritisch' ? (
                          <ShieldAlert className="w-3.5 h-3.5 text-red-500 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                        <span>{rule.name}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {rule.targetScope} · Haltezeit {rule.durationSec}s · Cooldown {rule.cooldownMin}m
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      <div className="inline-flex items-center gap-1">
                        <span className="text-slate-500">{rule.operator}</span>
                        <input
                          type="number"
                          aria-label={`Schwellenwert für ${rule.name}`}
                          value={rule.threshold}
                          onChange={(e) =>
                            onUpdateAlerting({
                              ...cfg,
                              rules: cfg.rules.map((r) =>
                                r.id === rule.id
                                  ? { ...r, threshold: Number(e.target.value) }
                                  : r
                              ),
                            })
                          }
                          className="w-16 px-2 py-1 text-right bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-900 dark:text-white"
                        />
                        <span className="text-slate-500">{rule.unit}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {evalRes?.currentSummary ?? '—'}
                      </div>
                      <div className="text-[10px] text-slate-500">{evalRes?.worstDevice}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleToggleRuleChannel(rule.id, 'email')}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium transition-colors ${
                            rule.channels.includes('email')
                              ? 'text-[#0067C0] dark:text-[#4CC2FF] bg-[#0077e6]/10'
                              : 'text-slate-400 hover:text-slate-600'
                          }`}
                        >
                          <Mail className="w-3 h-3" />
                          E-Mail
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleRuleChannel(rule.id, 'webhook')}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium transition-colors ${
                            rule.channels.includes('webhook')
                              ? 'text-[#c2410c] dark:text-[#FF8C3A] bg-[#FF6B00]/12'
                              : 'text-slate-400 hover:text-slate-600'
                          }`}
                        >
                          <Webhook className="w-3 h-3" />
                          Webhook
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-semibold whitespace-nowrap">
                      {isFiring ? (
                        <span
                          className={
                            rule.severity === 'Kritisch'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          Ausgelöst ({rule.severity})
                        </span>
                      ) : rule.enabled ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Normal
                        </span>
                      ) : (
                        <span className="text-slate-400">Pausiert</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTestRule(rule)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                        >
                          <Send className="w-3 h-3 text-[#0077e6] dark:text-[#4CC2FF]" />
                          Test
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateAlerting({
                              ...cfg,
                              rules: cfg.rules.filter((r) => r.id !== rule.id),
                            });
                            onNotify(`Alarmregel „${rule.name}“ entfernt.`);
                          }}
                          title="Regel löschen"
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-500/10"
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
      </section>

      {/* 2-Column Notification Channels: SMTP E-Mail & Webhooks */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* E-Mail (SMTP) Channel */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  E-Mail Benachrichtigungen (SMTP / msmtp)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Zugangsdaten werden sicher aus <span className="font-mono">/etc/arctisos/secrets/smtp.pass</span> geladen
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.smtp.enabled}
                onChange={(e) =>
                  onUpdateAlerting({
                    ...cfg,
                    smtp: { ...cfg.smtp, enabled: e.target.checked },
                  })
                }
                className="accent-[#0077e6]"
              />
              <span>Aktiv</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-slate-500 mb-1">SMTP Server</label>
              <input
                type="text"
                value={cfg.smtp.host}
                onChange={(e) =>
                  onUpdateAlerting({
                    ...cfg,
                    smtp: { ...cfg.smtp, host: e.target.value },
                  })
                }
                className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Port</label>
              <input
                type="number"
                value={cfg.smtp.port}
                onChange={(e) =>
                  onUpdateAlerting({
                    ...cfg,
                    smtp: { ...cfg.smtp, port: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-1.5 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Verschlüsselung</label>
              <select
                value={cfg.smtp.tlsMode}
                onChange={(e) =>
                  onUpdateAlerting({
                    ...cfg,
                    smtp: {
                      ...cfg.smtp,
                      tlsMode: e.target.value as NvmeAlertingConfig['smtp']['tlsMode'],
                    },
                  })
                }
                className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                <option value="STARTTLS">STARTTLS</option>
                <option value="SMTPS (TLS 1.3)">SMTPS (TLS 1.3)</option>
                <option value="Keine">Keine</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-slate-500 mb-1">Absender (From)</label>
              <input
                type="text"
                value={cfg.smtp.fromAddress}
                onChange={(e) =>
                  onUpdateAlerting({
                    ...cfg,
                    smtp: { ...cfg.smtp, fromAddress: e.target.value },
                  })
                }
                className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
          </div>

          {/* Recipients Manager */}
          <div className="space-y-2 text-xs pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="font-medium text-slate-700 dark:text-slate-300">
              Alarm-Empfänger ({cfg.smtp.recipients.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] rounded-lg">
              {cfg.smtp.recipients.map((email) => (
                <div
                  key={email}
                  className="px-3 py-1.5 flex items-center justify-between font-mono text-slate-800 dark:text-slate-200"
                >
                  <span className="truncate">{email}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAlerting({
                        ...cfg,
                        smtp: {
                          ...cfg.smtp,
                          recipients: cfg.smtp.recipients.filter((r) => r !== email),
                        },
                      })
                    }
                    className="text-slate-400 hover:text-red-500 p-1"
                    aria-label={`${email} entfernen`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddRecipient} className="flex gap-2">
              <input
                type="email"
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                placeholder="weitere-adresse@domain.de"
                className="flex-1 px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
              <button
                type="submit"
                className="px-3 py-1.5 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Hinzufügen
              </button>
              <button
                type="button"
                onClick={handleTestSmtp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd] rounded-lg whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Test-Mail
              </button>
            </form>
          </div>
        </section>

        {/* Webhook Endpoints Channel */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Webhook className="w-4 h-4 text-[#FF6B00]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Webhook-Endpunkte (Slack, Discord, Gotify, ntfy, JSON)
                </h3>
                <p className="text-[11px] text-slate-500">
                  HTTP POST JSON-Benachrichtigungen bei Temperatur- oder SMART-Ereignissen
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAddWebhook((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#FF6B00] hover:bg-[#e05d00] rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Webhook
            </button>
          </div>

          {showAddWebhook && (
            <form
              onSubmit={handleAddWebhook}
              className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.1] space-y-2.5 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={whName}
                  onChange={(e) => setWhName(e.target.value)}
                  placeholder="Bezeichnung (z. B. Discord Ops)"
                  className="px-2.5 py-1.5 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                />
                <select
                  value={whProvider}
                  onChange={(e) =>
                    setWhProvider(e.target.value as NvmeWebhookEndpoint['provider'])
                  }
                  className="px-2.5 py-1.5 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                >
                  <option value="Slack">Slack</option>
                  <option value="Discord">Discord</option>
                  <option value="Gotify">Gotify</option>
                  <option value="ntfy">ntfy</option>
                  <option value="PagerDuty">PagerDuty</option>
                  <option value="Custom JSON">Custom JSON</option>
                </select>
              </div>
              <input
                type="url"
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://ntfy.sh/arctis-nvme-alerts"
                className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={whAuthHeader}
                    onChange={(e) => setWhAuthHeader(e.target.checked)}
                    className="accent-[#FF6B00]"
                  />
                  Bearer-Token aus Secret-Datei nutzen
                </label>
                <button
                  type="submit"
                  className="px-3 py-1 font-semibold text-white bg-[#FF6B00] hover:bg-[#e05d00] rounded-md"
                >
                  Speichern
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {cfg.webhooks.map((wh) => (
              <div
                key={wh.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={wh.enabled}
                    onChange={(e) =>
                      onUpdateAlerting({
                        ...cfg,
                        webhooks: cfg.webhooks.map((item) =>
                          item.id === wh.id ? { ...item, enabled: e.target.checked } : item
                        ),
                      })
                    }
                    className="mt-1 accent-[#FF6B00]"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {wh.name}{' '}
                      <span className="font-normal font-mono text-slate-500">· {wh.provider}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate max-w-[300px]">
                      {wh.url}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                      Status: {wh.lastStatus} · Zuletzt: {wh.lastSentAt}
                      {wh.authHeaderEnabled ? ' · Bearer Secret aktiv' : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTestWebhook(wh)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06]"
                  >
                    <Send className="w-3 h-3 text-[#FF6B00]" />
                    Test
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAlerting({
                        ...cfg,
                        webhooks: cfg.webhooks.filter((item) => item.id !== wh.id),
                      })
                    }
                    className="p-1.5 text-slate-400 hover:text-red-500"
                    aria-label={`${wh.name} löschen`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <details className="text-xs pt-1">
            <summary className="cursor-pointer font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
              Beispiel JSON Webhook-Payload anzeigen
            </summary>
            <pre className="mt-2 p-3 bg-[#050505] text-slate-300 font-mono text-[11px] rounded-lg overflow-x-auto border border-white/[0.08]">
              {sampleWebhookPayload}
            </pre>
          </details>
        </section>
      </div>

      {/* Alert Delivery History Log */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Alarm- &amp; Auslieferungsprotokoll ({cfg.history.length})
            </h3>
          </div>
          {cfg.history.length > 0 && (
            <button
              type="button"
              onClick={() => onUpdateAlerting({ ...cfg, history: [] })}
              className="text-xs text-slate-500 hover:text-red-500"
            >
              Protokoll leeren
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
              <tr>
                <th className="py-2 px-5 font-medium">Zeitpunkt</th>
                <th className="py-2 px-3 font-medium">Regel</th>
                <th className="py-2 px-3 font-medium">Gerät &amp; Messwert</th>
                <th className="py-2 px-3 font-medium">Kanäle</th>
                <th className="py-2 px-5 font-medium text-right">Zustellung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
              {cfg.history.map((evt) => (
                <tr key={evt.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]">
                  <td className="py-2.5 px-5 text-slate-500 whitespace-nowrap">{evt.timestamp}</td>
                  <td className="py-2.5 px-3 font-sans font-medium text-slate-900 dark:text-slate-100">
                    {evt.ruleName}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                    {evt.devicePath} · {evt.metricSummary}
                  </td>
                  <td className="py-2.5 px-3 font-sans text-slate-600 dark:text-slate-400">
                    {evt.channelSummary}
                  </td>
                  <td className={`py-2.5 px-5 text-right font-sans font-semibold whitespace-nowrap ${evt.deliveryStatus === 'Fehlgeschlagen' ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {evt.deliveryStatus}
                  </td>
                </tr>
              ))}
              {cfg.history.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center font-sans text-slate-500">
                    Noch keine protokollierten NVMe-Alarme. Nutzen Sie „Test“ bei einer Regel oder einem Kanal.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
