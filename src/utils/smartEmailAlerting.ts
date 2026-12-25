import {
  DiskDevice,
  NasState,
  SmartEmailPolicy,
} from '../types/nas';
import {
  evaluateDiskPredictiveHealth,
  generateSmartdConfFromRules,
  getThermalThresholdsFromRules,
} from './predictiveDriveHealth';

export interface SmtpProviderPreset {
  id: string;
  name: string;
  host: string;
  port: number;
  tlsMode: 'STARTTLS' | 'SMTPS (TLS 1.3)' | 'Keine';
  hint: string;
}

export const SMTP_PROVIDER_PRESETS: SmtpProviderPreset[] = [
  {
    id: 'mailbox',
    name: 'Mailbox.org',
    host: 'smtp.mailbox.org',
    port: 587,
    tlsMode: 'STARTTLS',
    hint: 'DSGVO-konformer EU-Relay · STARTTLS Port 587',
  },
  {
    id: 'gmail',
    name: 'Gmail / Google Workspace',
    host: 'smtp.gmail.com',
    port: 587,
    tlsMode: 'STARTTLS',
    hint: 'Erfordert 16-stelliges Google App-Passwort in smtp.pass',
  },
  {
    id: 'm365',
    name: 'Microsoft 365 / Exchange',
    host: 'smtp.office365.com',
    port: 587,
    tlsMode: 'STARTTLS',
    hint: 'SMTP AUTH für Absenderkonto im Exchange Admin Center aktivieren',
  },
  {
    id: 'hetzner',
    name: 'Hetzner Mail',
    host: 'mail.your-server.de',
    port: 465,
    tlsMode: 'SMTPS (TLS 1.3)',
    hint: 'Direktes Implicit TLS (SMTPS) auf Port 465',
  },
  {
    id: 'posteo',
    name: 'Posteo / IONOS',
    host: 'posteo.de',
    port: 587,
    tlsMode: 'STARTTLS',
    hint: 'TLS 1.3 STARTTLS · Zertifikatsprüfung aktiv',
  },
  {
    id: 'local',
    name: 'Lokales Postfix / LAN Relay',
    host: 'mailrelay.corp.local',
    port: 25,
    tlsMode: 'Keine',
    hint: 'Internes Firmen-Relay ohne externe Authentifizierung',
  },
];

export const DEFAULT_SMART_EMAIL_POLICY: SmartEmailPolicy = {
  subjectPrefix: '[ArctisOS SMART-ALERT]',
  replyTo: 'noc-ops@corp.local',
  cooldownMin: 15,
  dailyDigestEnabled: true,
  dailyDigestTime: '07:30',
  attachSmartRawReport: true,
  triggers: {
    nvmeTempWarn: true,
    nvmeTempCrit: true,
    hddTempCrit: true,
    smartReallocatedSectors: true,
    smartPendingUncorrectable: true,
    nvmeCriticalWarningBit: true,
    nvmeMediaIntegrityErrors: true,
    nvmeLowSpare: true,
    predictiveFailureRisk: true,
  },
  recipientRoutes: [
    {
      email: 'admin@arctisos.local',
      label: 'Primary NAS Admin',
      minSeverity: 'Warnung',
      includeDailyDigest: true,
    },
    {
      email: 'noc-ops@corp.local',
      label: '24/7 Storage NOC',
      minSeverity: 'Kritisch',
      includeDailyDigest: false,
    },
  ],
};

export function resolveSmartEmailPolicy(state: NasState): SmartEmailPolicy {
  const existing = state.nvmeAlerting?.emailPolicy;
  if (!existing) {
    const baseRecipients = state.nvmeAlerting?.smtp?.recipients ?? [];
    return {
      ...DEFAULT_SMART_EMAIL_POLICY,
      recipientRoutes:
        baseRecipients.length > 0
          ? baseRecipients.map((email, idx) => ({
              email,
              label: idx === 0 ? 'Primary Admin' : 'Storage Alert Empfänger',
              minSeverity: idx === 0 ? 'Warnung' : 'Kritisch',
              includeDailyDigest: idx === 0,
            }))
          : DEFAULT_SMART_EMAIL_POLICY.recipientRoutes,
    };
  }
  return {
    ...DEFAULT_SMART_EMAIL_POLICY,
    ...existing,
    triggers: {
      ...DEFAULT_SMART_EMAIL_POLICY.triggers,
      ...existing.triggers,
    },
    recipientRoutes:
      existing.recipientRoutes && existing.recipientRoutes.length > 0
        ? existing.recipientRoutes
        : DEFAULT_SMART_EMAIL_POLICY.recipientRoutes,
  };
}

export function getRecipientsForSeverity(
  state: NasState,
  severity: 'Kritisch' | 'Warnung' | 'Info',
  isDigest = false
): string[] {
  const policy = resolveSmartEmailPolicy(state);
  const smtpRecipients = state.nvmeAlerting?.smtp?.recipients ?? [];

  const matched = policy.recipientRoutes
    .filter((route) => {
      if (isDigest) return route.includeDailyDigest;
      if (severity === 'Kritisch') return true;
      return route.minSeverity === 'Warnung';
    })
    .map((r) => r.email);

  if (matched.length > 0) return matched;
  return smtpRecipients.length > 0 ? smtpRecipients : ['root@localhost'];
}

export type EmailPreviewScenario =
  | 'nvme-thermal'
  | 'smart-anomaly'
  | 'daily-digest'
  | 'test';

export interface RenderedAlertEmail {
  from: string;
  to: string[];
  replyTo: string;
  subject: string;
  severity: 'Kritisch' | 'Warnung' | 'Info';
  category: 'SMART-Anomalie' | 'NVMe-Temperatur' | 'Prädiktiv' | 'Test' | 'Tagesbericht';
  devicePath: string;
  metricSummary: string;
  headers: Array<{ key: string; value: string }>;
  body: string;
}

export function buildSmartAlertEmailPayload(
  state: NasState,
  scenario: EmailPreviewScenario,
  opts?: {
    disk?: DiskDevice;
    simulatedTempC?: number;
    simulatedAnomaly?: boolean;
  }
): RenderedAlertEmail {
  const cfg = state.nvmeAlerting;
  const policy = resolveSmartEmailPolicy(state);
  const nvmeThermal = getThermalThresholdsFromRules(cfg.rules, 'nvme');
  const hddThermal = getThermalThresholdsFromRules(cfg.rules, 'hdd');

  const nvmeDisks = state.disks.filter((d) => Boolean(d.nvmeLog));
  const targetNvme =
    (opts?.disk && opts.disk.nvmeLog ? opts.disk : undefined) ??
    [...nvmeDisks].sort((a, b) => b.temperatureC - a.temperatureC)[0] ??
    state.disks[0];

  const assessments = state.disks
    .map((d) => evaluateDiskPredictiveHealth(d, state, 0))
    .sort((a, b) => b.riskPct - a.riskPct);

  const targetAnomalyDisk =
    opts?.disk ??
    assessments[0]?.disk ??
    state.disks[0];
  const anomalyEval = targetAnomalyDisk
    ? evaluateDiskPredictiveHealth(targetAnomalyDisk, state, 0)
    : null;

  const nowIso = new Date().toUTCString();

  if (scenario === 'nvme-thermal' && targetNvme) {
    const liveTemp = opts?.simulatedTempC ?? Math.max(targetNvme.temperatureC, nvmeThermal.warnC + 4);
    const isCritical = liveTemp >= nvmeThermal.critC;
    const severity: 'Kritisch' | 'Warnung' = isCritical ? 'Kritisch' : 'Warnung';
    const to = getRecipientsForSeverity(state, severity);
    const subject = `${policy.subjectPrefix} [${severity.toUpperCase()}] NVMe Temperatur ${liveTemp.toFixed(1)} °C auf ${targetNvme.devicePath} (${state.hostname})`;
    const wear = targetNvme.nvmeLog?.percentageUsed ?? 0;
    const spare = targetNvme.nvmeLog?.availableSparePct ?? 100;
    const sensor1 = Math.round(liveTemp - 2);
    const sensor2 = Math.round(liveTemp + 4);
    const throttleMin = (targetNvme.nvmeLog?.warningCompositeTempMin ?? 0) + (isCritical ? 6 : 2);

    const body = [
      `ArctisOS Storage Health & Thermal Alert`,
      `====================================================================`,
      `Host:               ${state.hostname} (${state.archKernel})`,
      `Ereignis:           ${isCritical ? 'NVMe KRITISCHE ÜBERTEMPERATUR (Thermal Throttling Risiko)' : 'NVMe Composite-Temperatur Warnschwelle überschritten'}`,
      `Schweregrad:        ${severity.toUpperCase()}`,
      `Laufwerk:           ${targetNvme.devicePath} — ${targetNvme.model}`,
      `Seriennummer:       ${targetNvme.serial} · Pool: ${targetNvme.poolName ?? 'Unzugewiesen'}`,
      ``,
      `NVMe Log Page 0x02 Telemetrie`,
      `--------------------------------------------------------------------`,
      `Composite Temp:     ${liveTemp.toFixed(1)} °C  (Warnung >= ${nvmeThermal.warnC} °C | Kritisch >= ${nvmeThermal.critC} °C)`,
      `Sensor 1 / NAND:    ${sensor1} °C`,
      `Sensor 2 / Ctrl:    ${sensor2} °C`,
      `Wear-Level (TBW):   ${wear}% genutzt · Available Spare: ${spare}%`,
      `Warning Temp Zeit:  ${throttleMin} min kumuliert`,
      `Media Errors:       ${targetNvme.nvmeLog?.mediaErrors ?? 0}`,
      ``,
      `Empfohlene Sofortmaßnahmen`,
      `--------------------------------------------------------------------`,
      `1. Gehäuselüfter / PWM-Kurve im Hardware-Sensor-Monitor auf >= 80% anheben.`,
      `2. Laufende ZFS-Scrubs oder intensive NVMe-Writes prüfen (zpool status).`,
      `3. M.2-Kühlkörper & Luftstrom auf ${targetNvme.devicePath} kontrollieren.`,
      policy.attachSmartRawReport
        ? `\n[Anhang angefordert: smartctl -a -d nvme ${targetNvme.devicePath} · Cooldown ${policy.cooldownMin} min]`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      from: cfg.smtp.fromAddress,
      to,
      replyTo: policy.replyTo,
      subject,
      severity,
      category: 'NVMe-Temperatur',
      devicePath: targetNvme.devicePath,
      metricSummary: `Composite ${liveTemp.toFixed(1)} °C (Limit ${nvmeThermal.warnC}/${nvmeThermal.critC} °C) · Wear ${wear}%`,
      headers: [
        { key: 'From', value: cfg.smtp.fromAddress },
        { key: 'To', value: to.join(', ') },
        { key: 'Reply-To', value: policy.replyTo },
        { key: 'Date', value: nowIso },
        { key: 'Subject', value: subject },
        { key: 'X-Priority', value: isCritical ? '1 (Highest)' : '2 (High)' },
        { key: 'X-ArctisOS-Event', value: 'NVME_THERMAL_WARNING' },
        { key: 'X-ArctisOS-Device', value: targetNvme.devicePath },
      ],
      body,
    };
  }

  if (scenario === 'smart-anomaly' && targetAnomalyDisk && anomalyEval) {
    const isSimulated = Boolean(opts?.simulatedAnomaly);
    const pending = isSimulated ? Math.max(4, anomalyEval.pendingSectors) : anomalyEval.pendingSectors;
    const realloc = isSimulated ? Math.max(12, anomalyEval.reallocatedSectors) : anomalyEval.reallocatedSectors;
    const uncorr = isSimulated ? Math.max(2, anomalyEval.uncorrectableSectors) : anomalyEval.uncorrectableSectors;
    const riskPct = isSimulated ? Math.max(78, anomalyEval.riskPct) : anomalyEval.riskPct;
    const severity: 'Kritisch' | 'Warnung' =
      riskPct >= 50 || pending > 0 || uncorr > 0 ? 'Kritisch' : 'Warnung';
    const to = getRecipientsForSeverity(state, severity);
    const subject = `${policy.subjectPrefix} [${severity.toUpperCase()}] SMART-Anomalie auf ${targetAnomalyDisk.devicePath} (90T-Risiko ${riskPct}%)`;

    const body = [
      `ArctisOS Critical SMART Anomaly Report`,
      `====================================================================`,
      `Host:               ${state.hostname} (${state.archKernel})`,
      `Ereignis:           Kritische SMART-Anomalie / Prädiktive Ausfallwarnung`,
      `Schweregrad:        ${severity.toUpperCase()}`,
      `Laufwerk:           ${targetAnomalyDisk.devicePath} — ${targetAnomalyDisk.model}`,
      `Seriennummer:       ${targetAnomalyDisk.serial} · Pool: ${targetAnomalyDisk.poolName ?? 'Unzugewiesen'}`,
      `Betriebsstunden:    ${targetAnomalyDisk.powerOnHours.toLocaleString('de-DE')} h · Temp: ${targetAnomalyDisk.temperatureC} °C`,
      ``,
      `Erkannte SMART-Anomalien`,
      `--------------------------------------------------------------------`,
      `Reallocated_Sector_Ct (ID 5):    ${realloc}`,
      `Current_Pending_Sector (ID 197): ${pending}`,
      `Offline_Uncorrectable (ID 198):  ${uncorr}`,
      `90-Tage Ausfallrisiko:           ${riskPct}% (${isSimulated ? 'Kritisch' : anomalyEval.riskLevel})`,
      `Primärfaktor:                    ${isSimulated ? 'Anstieg von Current_Pending_Sector & Offline_Uncorrectable erkannt' : anomalyEval.primaryFactor}`,
      ``,
      `Empfohlene Sofortmaßnahmen`,
      `--------------------------------------------------------------------`,
      `1. Sofortigen ZFS/Btrfs-Snapshot & Offsite-Replikation anstoßen.`,
      `2. Ersatzlaufwerk bereitlegen und 'zpool replace ${targetAnomalyDisk.poolName ?? 'tank'} ${targetAnomalyDisk.devicePath} <NEW_DEV>' vorbereiten.`,
      `3. Erweiterten Selbsttest ausführen: smartctl -t long ${targetAnomalyDisk.devicePath}`,
      policy.attachSmartRawReport
        ? `\n[Anhang angefordert: smartctl -a ${targetAnomalyDisk.devicePath} · Cooldown ${policy.cooldownMin} min]`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      from: cfg.smtp.fromAddress,
      to,
      replyTo: policy.replyTo,
      subject,
      severity,
      category: 'SMART-Anomalie',
      devicePath: targetAnomalyDisk.devicePath,
      metricSummary: `ID5=${realloc} · ID197=${pending} · ID198=${uncorr} · Risiko ${riskPct}%`,
      headers: [
        { key: 'From', value: cfg.smtp.fromAddress },
        { key: 'To', value: to.join(', ') },
        { key: 'Reply-To', value: policy.replyTo },
        { key: 'Date', value: nowIso },
        { key: 'Subject', value: subject },
        { key: 'X-Priority', value: '1 (Highest)' },
        { key: 'X-ArctisOS-Event', value: 'SMART_CRITICAL_ANOMALY' },
        { key: 'X-ArctisOS-Device', value: targetAnomalyDisk.devicePath },
      ],
      body,
    };
  }

  if (scenario === 'daily-digest') {
    const to = getRecipientsForSeverity(state, 'Info', true);
    const maxNvmeTemp = nvmeDisks.reduce((m, d) => Math.max(m, d.temperatureC), 0);
    const maxHddTemp = state.disks
      .filter((d) => !d.nvmeLog)
      .reduce((m, d) => Math.max(m, d.temperatureC), 0);
    const flaggedCount = assessments.filter((a) => a.riskLevel !== 'Optimal').length;
    const subject = `${policy.subjectPrefix} [TAGESBERICHT] ${state.disks.length} Laufwerke geprüft · ${flaggedCount} Auffälligkeiten (${state.hostname})`;

    const diskLines = assessments.map(
      (a) =>
        `  ${a.disk.devicePath.padEnd(13)} ${a.disk.model.slice(0, 26).padEnd(27)} ${`${a.disk.temperatureC}°C`.padEnd(6)} Risiko ${String(a.riskPct).padStart(2)}% · ${a.riskLevel}`
    );

    const body = [
      `ArctisOS Täglicher SMART & NVMe Thermik-Bericht`,
      `====================================================================`,
      `Host:            ${state.hostname} · Versandzeit: täglich ${policy.dailyDigestTime} Uhr`,
      `Laufwerke:       ${state.disks.length} gesamt (${nvmeDisks.length} NVMe · ${state.disks.length - nvmeDisks.length} HDD/SATA)`,
      `Max. NVMe Temp:  ${maxNvmeTemp} °C (Limits ${nvmeThermal.warnC}/${nvmeThermal.critC} °C)`,
      `Max. HDD Temp:   ${maxHddTemp} °C (Limits ${hddThermal.warnC}/${hddThermal.critC} °C)`,
      ``,
      `Laufwerksstatus im Überblick`,
      `--------------------------------------------------------------------`,
      ...diskLines,
      ``,
      `SMTP-Relay: ${cfg.smtp.host}:${cfg.smtp.port} (${cfg.smtp.tlsMode}) · smartd.service aktiv`,
    ].join('\n');

    return {
      from: cfg.smtp.fromAddress,
      to,
      replyTo: policy.replyTo,
      subject,
      severity: 'Info',
      category: 'Tagesbericht',
      devicePath: 'Alle Laufwerke',
      metricSummary: `${state.disks.length} Laufwerke · Max NVMe ${maxNvmeTemp} °C · ${flaggedCount} Auffälligkeiten`,
      headers: [
        { key: 'From', value: cfg.smtp.fromAddress },
        { key: 'To', value: to.join(', ') },
        { key: 'Reply-To', value: policy.replyTo },
        { key: 'Date', value: nowIso },
        { key: 'Subject', value: subject },
        { key: 'X-Priority', value: '3 (Normal)' },
        { key: 'X-ArctisOS-Event', value: 'SMART_DAILY_DIGEST' },
      ],
      body,
    };
  }

  // Test email
  const to = getRecipientsForSeverity(state, 'Kritisch');
  const subject = `${policy.subjectPrefix} [TEST] SMTP / msmtp Verbindungstest erfolgreich (${state.hostname})`;
  const body = [
    `ArctisOS SMTP & SMART-Alarmierung — Verbindungstest`,
    `====================================================================`,
    `Host:          ${state.hostname}`,
    `SMTP Relay:    ${cfg.smtp.host}:${cfg.smtp.port} (${cfg.smtp.tlsMode})`,
    `Benutzer:      ${cfg.smtp.username || '(ohne Authentifizierung)'}`,
    `Absender:      ${cfg.smtp.fromAddress}`,
    `Empfänger:     ${to.join(', ')}`,
    `NVMe Limits:   Warnung >= ${nvmeThermal.warnC} °C · Kritisch >= ${nvmeThermal.critC} °C`,
    `HDD Limits:    Warnung >= ${hddThermal.warnC} °C · Kritisch >= ${hddThermal.critC} °C`,
    `Cooldown:      ${policy.cooldownMin} Minuten pro Laufwerk`,
    ``,
    `Diese Test-E-Mail bestätigt, dass smartd und msmtp kritische SMART-Anomalien`,
    `und NVMe-Temperaturwarnungen zuverlässig zustellen können.`,
  ].join('\n');

  return {
    from: cfg.smtp.fromAddress,
    to,
    replyTo: policy.replyTo,
    subject,
    severity: 'Info',
    category: 'Test',
    devicePath: 'SMTP Relay',
    metricSummary: `${cfg.smtp.host}:${cfg.smtp.port} (${cfg.smtp.tlsMode})`,
    headers: [
      { key: 'From', value: cfg.smtp.fromAddress },
      { key: 'To', value: to.join(', ') },
      { key: 'Reply-To', value: policy.replyTo },
      { key: 'Date', value: nowIso },
      { key: 'Subject', value: subject },
      { key: 'X-Priority', value: '3 (Normal)' },
      { key: 'X-ArctisOS-Event', value: 'SMTP_CONNECTIVITY_TEST' },
    ],
    body,
  };
}

export function generateMsmtprcConfig(state: NasState): string {
  const smtp = state.nvmeAlerting.smtp;
  const tlsOn = smtp.tlsMode !== 'Keine';
  const starttlsOn = smtp.tlsMode === 'STARTTLS';

  return [
    `# /etc/msmtprc — ArctisOS SMTP Relay für SMART- & NVMe-Alarmierung`,
    `# Berechtigungen: chmod 640 /etc/msmtprc && chown root:mail /etc/msmtprc`,
    `defaults`,
    `auth           ${smtp.username ? 'on' : 'off'}`,
    `tls            ${tlsOn ? 'on' : 'off'}`,
    ...(tlsOn
      ? [
          `tls_starttls   ${starttlsOn ? 'on' : 'off'}`,
          `tls_trust_file /etc/ssl/certs/ca-certificates.crt`,
        ]
      : []),
    `syslog         LOG_MAIL`,
    ``,
    `account        arctis-alerts`,
    `host           ${smtp.host}`,
    `port           ${smtp.port}`,
    `from           ${smtp.fromAddress}`,
    ...(smtp.username
      ? [
          `user           ${smtp.username}`,
          `passwordeval   "cat /etc/arctisos/secrets/smtp.pass"`,
        ]
      : []),
    ``,
    `account default : arctis-alerts`,
  ].join('\n');
}

export function generateSmartEmailHandlerScript(state: NasState): string {
  const cfg = state.nvmeAlerting;
  const policy = resolveSmartEmailPolicy(state);
  const nvmeThermal = getThermalThresholdsFromRules(cfg.rules, 'nvme');
  const critRecipients = getRecipientsForSeverity(state, 'Kritisch').join(',');
  const warnRecipients = getRecipientsForSeverity(state, 'Warnung').join(',');

  return [
    `#!/usr/bin/env bash`,
    `# /usr/local/bin/arctis-smart-email.sh`,
    `# Wird direkt von smartd (-M exec) bei SMART-Anomalien & NVMe-Temperaturwarnungen aufgerufen`,
    `set -euo pipefail`,
    ``,
    `HOST_NAME="${state.hostname}"`,
    `SUBJECT_PREFIX="${policy.subjectPrefix}"`,
    `FROM_ADDR="${cfg.smtp.fromAddress}"`,
    `REPLY_TO="${policy.replyTo}"`,
    `COOLDOWN_SEC=$(( ${policy.cooldownMin} * 60 ))`,
    `NVME_WARN_C=${nvmeThermal.warnC}`,
    `NVME_CRIT_C=${nvmeThermal.critC}`,
    `WARN_RECIPIENTS="${warnRecipients}"`,
    `CRIT_RECIPIENTS="${critRecipients}"`,
    `ATTACH_RAW="${policy.attachSmartRawReport ? '1' : '0'}"`,
    ``,
    `DEVICE="\${SMARTD_DEVICE:-/dev/nvme0n1}"`,
    `FAILTYPE="\${SMARTD_FAILTYPE:-HealthCheck}"`,
    `MESSAGE="\${SMARTD_MESSAGE:-SMART Anomalie oder Temperaturgrenzwert überschritten}"`,
    `SAFE_DEV="$(echo "\${DEVICE}" | tr '/' '_')"`,
    `LOCK_DIR="/run/arctis-smart-alert"`,
    `LOCK_FILE="\${LOCK_DIR}/\${SAFE_DEV}_\${FAILTYPE}.ts"`,
    `mkdir -p "\${LOCK_DIR}"`,
    ``,
    `# Cooldown-Schutz pro Laufwerk & Ereignistyp`,
    `NOW_TS="$(date +%s)"`,
    `if [[ -f "\${LOCK_FILE}" ]]; then`,
    `  LAST_TS="$(cat "\${LOCK_FILE}" 2>/dev/null || echo 0)"`,
    `  if (( NOW_TS - LAST_TS < COOLDOWN_SEC )); then`,
    `    logger -t arctis-smart-email "Cooldown aktiv für \${DEVICE} (\${FAILTYPE}) — Versand übersprungen."`,
    `    exit 0`,
    `  fi`,
    `fi`,
    `echo "\${NOW_TS}" > "\${LOCK_FILE}"`,
    ``,
    `# Schweregrad und Empfänger-Routing bestimmen`,
    `SEVERITY="WARNUNG"`,
    `RECIPIENTS="\${WARN_RECIPIENTS}"`,
    `if echo "\${FAILTYPE} \${MESSAGE}" | grep -qiE "crit|fail|uncorrectable|pending|reallocated|media|spare|${nvmeThermal.critC}"; then`,
    `  SEVERITY="KRITISCH"`,
    `  RECIPIENTS="\${CRIT_RECIPIENTS}"`,
    `fi`,
    ``,
    `# Live NVMe/SMART Telemetrie anhängen`,
    `SMART_DUMP=""`,
    `if [[ "\${ATTACH_RAW}" == "1" ]] && command -v smartctl >/dev/null 2>&1; then`,
    `  SMART_DUMP="$(smartctl -a "\${DEVICE}" 2>&1 | head -n 90 || true)"`,
    `fi`,
    ``,
    `{`,
    `  echo "From: \${FROM_ADDR}"`,
    `  echo "To: \${RECIPIENTS}"`,
    `  echo "Reply-To: \${REPLY_TO}"`,
    `  echo "Subject: \${SUBJECT_PREFIX} [\${SEVERITY}] \${FAILTYPE} auf \${DEVICE} (\${HOST_NAME})"`,
    `  echo "X-Priority: \$([[ \"\${SEVERITY}\" == \"KRITISCH\" ]] && echo '1 (Highest)' || echo '2 (High)')"`,
    `  echo "Content-Type: text/plain; charset=UTF-8"`,
    `  echo ""`,
    `  echo "ArctisOS SMART & NVMe Thermal Alert"`,
    `  echo "============================================================"`,
    `  echo "Host:         \${HOST_NAME}"`,
    `  echo "Zeitstempel:  \$(date '+%Y-%m-%d %H:%M:%S %Z')"`,
    `  echo "Laufwerk:     \${DEVICE}"`,
    `  echo "Ereignis:     \${FAILTYPE} (Schweregrad: \${SEVERITY})"`,
    `  echo "NVMe Limits:  Warnung >= \${NVME_WARN_C} °C | Kritisch >= \${NVME_CRIT_C} °C"`,
    `  echo "Meldung:      \${MESSAGE}"`,
    `  if [[ -n "\${SMART_DUMP}" ]]; then`,
    `    echo ""`,
    `    echo "---- Auszug smartctl -a \${DEVICE} ----"`,
    `    echo "\${SMART_DUMP}"`,
    `  fi`,
    `} | msmtp --read-recipients`,
    ``,
    `logger -t arctis-smart-email "Alarm-E-Mail [\${SEVERITY}] für \${DEVICE} an \${RECIPIENTS} versendet."`,
  ].join('\n');
}

export function generateFullSmartEmailDeployScript(state: NasState): string {
  const msmtprc = generateMsmtprcConfig(state);
  const handler = generateSmartEmailHandlerScript(state);
  const smartd = generateSmartdConfFromRules(state);
  const policy = resolveSmartEmailPolicy(state);

  return [
    `#!/usr/bin/env bash`,
    `# ArctisOS Provisioning-Skript: E-Mail-Alarmierung für SMART-Anomalien & NVMe-Temperaturen`,
    `set -euo pipefail`,
    ``,
    `echo "[1/5] Installiere msmtp, smartmontools und nvme-cli..."`,
    `pacman -S --needed --noconfirm msmtp msmtp-mta smartmontools nvme-cli jq`,
    ``,
    `echo "[2/5] Lege geschütztes Secret-Verzeichnis für SMTP-Passwort an..."`,
    `install -d -m 700 /etc/arctisos/secrets`,
    `if [[ ! -f /etc/arctisos/secrets/smtp.pass ]]; then`,
    `  echo "BITTE_SMTP_PASSWORT_EINTRAGEN" > /etc/arctisos/secrets/smtp.pass`,
    `  chmod 600 /etc/arctisos/secrets/smtp.pass`,
    `fi`,
    ``,
    `echo "[3/5] Schreibe /etc/msmtprc..."`,
    `cat <<'EOF_MSMTP' > /etc/msmtprc`,
    msmtprc,
    `EOF_MSMTP`,
    `chmod 640 /etc/msmtprc`,
    ``,
    `echo "[4/5] Installiere /usr/local/bin/arctis-smart-email.sh & /etc/smartd.conf..."`,
    `cat <<'EOF_HANDLER' > /usr/local/bin/arctis-smart-email.sh`,
    handler,
    `EOF_HANDLER`,
    `chmod 755 /usr/local/bin/arctis-smart-email.sh`,
    ``,
    `cat <<'EOF_SMARTD' > /etc/smartd.conf`,
    smartd,
    `EOF_SMARTD`,
    ``,
    ...(policy.dailyDigestEnabled
      ? [
          `echo "[5/5] Aktiviere smartd & täglichen SMART-Digest Timer (${policy.dailyDigestTime} Uhr)..."`,
        ]
      : [`echo "[5/5] Aktiviere und starte smartd.service..."`]),
    `systemctl enable --now smartd.service`,
    `systemctl restart smartd.service`,
    `echo "Fertig! Testversand starten mit: SMARTD_FAILTYPE=Test SMARTD_DEVICE=/dev/nvme0n1 /usr/local/bin/arctis-smart-email.sh"`,
  ].join('\n');
}
