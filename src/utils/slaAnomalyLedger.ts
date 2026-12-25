import type { NasState, NavSectionId } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type SlaWindowDays = 7 | 30 | 90;
export type SlaTargetPct = 99.5 | 99.9 | 99.95;

export interface CorrelatedAnomalyItem {
  id: string;
  severity: 'KRITISCH' | 'WARNUNG' | 'HINWEIS';
  domain: 'Storage' | 'Thermal/SMART' | 'Security/IPS' | 'USV/Strom' | 'Backup';
  title: string;
  correlation: string;
  impactMinutes: number;
  targetSection: NavSectionId;
  targetSubTab?: string;
  recommendedAction: string;
}

export interface SlaDailyPoint {
  label: string;
  availabilityPct: number;
  downtimeMinutes: number;
  anomalyCount: number;
}

export interface SlaLedgerAssessment {
  windowDays: SlaWindowDays;
  targetPct: SlaTargetPct;
  totalMinutes: number;
  allowedDowntimeMinutes: number;
  estimatedDowntimeMinutes: number;
  remainingBudgetMinutes: number;
  availabilityPct: number;
  slaMet: boolean;
  grade: 'A+' | 'A' | 'B' | 'C' | 'KRITISCH';
  mtbfHours: number;
  mttrMinutes: number;
  anomalies: CorrelatedAnomalyItem[];
  timeline: SlaDailyPoint[];
  evaluatedAtIso: string;
}

export interface SlaLedgerReport {
  filename: string;
  sha256: string;
  text: string;
}

export function evaluateSlaAnomalyLedger(
  state: NasState,
  windowDays: SlaWindowDays = 30,
  targetPct: SlaTargetPct = 99.9,
  evaluatedAtIso?: string
): SlaLedgerAssessment {
  const timestamp = evaluatedAtIso || new Date().toISOString();
  const totalMinutes = windowDays * 24 * 60;
  const allowedDowntimeMinutes = Math.round(totalMinutes * ((100 - targetPct) / 100) * 10) / 10;

  const anomalies: CorrelatedAnomalyItem[] = [];

  // 1. Storage Pool health & capacity correlation
  state.pools.forEach((pool) => {
    const usagePct = pool.totalGb > 0 ? Math.round((pool.usedGb / pool.totalGb) * 100) : 0;
    if (pool.status === 'DEGRADED') {
      anomalies.push({
        id: `sla-pool-degraded-${pool.id}`,
        severity: 'KRITISCH',
        domain: 'Storage',
        title: `Pool „${pool.name}“ im DEGRADED-Zustand (${pool.topology})`,
        correlation: 'Redundanz-Verlust korreliert direkt mit erhöhtem Resilver-Risiko und I/O-Latenz.',
        impactMinutes: windowDays === 7 ? 14 : windowDays === 30 ? 32 : 58,
        targetSection: 'storage',
        targetSubTab: 'pools',
        recommendedAction: 'Defektes Laufwerk in Drive-Bay & S.M.A.R.T. ersetzen und zpool scrub prüfen.',
      });
    } else if (usagePct >= 85) {
      anomalies.push({
        id: `sla-pool-cap-${pool.id}`,
        severity: 'WARNUNG',
        domain: 'Storage',
        title: `Pool „${pool.name}“ bei ${usagePct}% Belegung`,
        correlation: 'Hohe Copy-on-Write-Fragmentierung ab 85 % reduziert Schreib-IOPS und verlängert Scrub-Zeiten.',
        impactMinutes: 6,
        targetSection: 'storage',
        targetSubTab: 'pools',
        recommendedAction: 'Alte Snapshots bereinigen oder Kapazität im RAID- & IOPS-Planer erweitern.',
      });
    }
  });

  // 2. Disk SMART / NVMe thermal & health correlation
  state.disks.forEach((disk) => {
    if (disk.healthStatus === 'FEHLER') {
      anomalies.push({
        id: `sla-disk-err-${disk.id}`,
        severity: 'KRITISCH',
        domain: 'Thermal/SMART',
        title: `S.M.A.R.T.-Fehler auf ${disk.devicePath} (${disk.model})`,
        correlation: `Laufwerk im Pool ${disk.poolName || 'Reserve'} meldet Medienfehler — drohender Pool-Ausfall.`,
        impactMinutes: windowDays === 7 ? 18 : 42,
        targetSection: 'smartctl',
        targetSubTab: 'drive-bays',
        recommendedAction: 'Sofortigen Austausch einleiten und aktuellen 3-2-1 Backup-Stand im DR-Simulator verifizieren.',
      });
    } else if (disk.temperatureC >= 52 || disk.healthStatus === 'WARNUNG') {
      anomalies.push({
        id: `sla-disk-temp-${disk.id}`,
        severity: 'WARNUNG',
        domain: 'Thermal/SMART',
        title: `Thermik-/SMART-Auffälligkeit ${disk.devicePath} (${disk.temperatureC} °C)`,
        correlation: 'Erhöhte Laufwerkstemperatur korreliert mit beschleunigter Alterung und NVMe-Throttling.',
        impactMinutes: 4,
        targetSection: 'sensors',
        recommendedAction: 'PWM-Lüfterkurve erhöhen und Luftstrom im Gehäuse prüfen.',
      });
    }
  });

  // 3. UPS / Power correlation
  const upsStatus = (state.upsNut?.status || '').toUpperCase();
  if (upsStatus.includes('LB')) {
    anomalies.push({
      id: 'sla-ups-lb',
      severity: 'KRITISCH',
      domain: 'USV/Strom',
      title: `USV „${state.upsNut.model}“ im kritischen Batteriezustand (${state.upsNut.batteryChargePct}%)`,
      correlation: 'Unmittelbares Risiko einer harten Abschaltung — korreliert mit ZFS-Transaktions-Unterbrechung.',
      impactMinutes: 25,
      targetSection: 'operations',
      targetSubTab: 'ups-nut',
      recommendedAction: 'Geordneten Shutdown sicherstellen und Netzversorgung prüfen.',
    });
  } else if (upsStatus.includes('OB')) {
    anomalies.push({
      id: 'sla-ups-ob',
      severity: 'WARNUNG',
      domain: 'USV/Strom',
      title: `USV „${state.upsNut.model}“ läuft auf Batterie (${state.upsNut.runtimeMinutes} Min. Restzeit)`,
      correlation: 'Netzstrom-Unterbrechung aktiv — Shutdown-Schwelle bei ' + state.upsNut.shutdownBatteryPct + '%.',
      impactMinutes: 8,
      targetSection: 'operations',
      targetSubTab: 'ups-nut',
      recommendedAction: 'Stromversorgung prüfen und nicht-kritische VMs/Container pausieren.',
    });
  }

  // 4. Backup / DR freshness correlation
  const warnBackups = state.cloudBackups.filter((b) => b.lastStatus === 'Warnung');
  if (warnBackups.length > 0) {
    anomalies.push({
      id: 'sla-backup-warn',
      severity: 'WARNUNG',
      domain: 'Backup',
      title: `${warnBackups.length} Cloud-Backup-Job(s) mit Warnstatus`,
      correlation: 'Verzögerte Offsite-Sicherung vergrößert den effektiven RPO-Abstand im Katastrophenfall.',
      impactMinutes: 3,
      targetSection: 'backups',
      recommendedAction: 'Backup-Log prüfen und Integritäts-Prüfung (restic/borg check) starten.',
    });
  } else if (state.cloudBackups.length === 0 && state.zfsReplications.length === 0) {
    anomalies.push({
      id: 'sla-backup-missing',
      severity: 'HINWEIS',
      domain: 'Backup',
      title: 'Keine Offsite-Sicherung oder ZFS-Replikation aktiv',
      correlation: 'Bei einem Host-Defekt fehlt ein zweites Medium gemäß 3-2-1-Regel.',
      impactMinutes: 2,
      targetSection: 'backups',
      recommendedAction: 'Mindestens ein verschlüsseltes Offsite-Backup-Ziel einrichten.',
    });
  }

  // 5. Security / 2FA correlation
  if (!state.twoFactor?.enabled) {
    anomalies.push({
      id: 'sla-security-2fa',
      severity: 'HINWEIS',
      domain: 'Security/IPS',
      title: 'Hardware-2FA / TOTP für Administratoren nicht aktiv',
      correlation: 'Fehlende Mehr-Faktor-Absicherung erhöht das Risiko unautorisierter Konfigurationsänderungen.',
      impactMinutes: 1,
      targetSection: 'identity',
      targetSubTab: 'security-advisor',
      recommendedAction: 'FIDO2/WebAuthn oder TOTP im Sicherheits-Berater erzwingen.',
    });
  }

  const estimatedDowntimeMinutes =
    Math.round(anomalies.reduce((sum, item) => sum + item.impactMinutes, 0) * 10) / 10;
  const remainingBudgetMinutes =
    Math.round((allowedDowntimeMinutes - estimatedDowntimeMinutes) * 10) / 10;
  const availabilityPct = Math.max(
    90,
    Math.min(100, Math.round(((totalMinutes - estimatedDowntimeMinutes) / totalMinutes) * 100000) / 1000)
  );
  const slaMet = availabilityPct >= targetPct;

  const grade: SlaLedgerAssessment['grade'] =
    availabilityPct >= 99.95 && anomalies.filter((a) => a.severity === 'KRITISCH').length === 0
      ? 'A+'
      : availabilityPct >= targetPct
      ? 'A'
      : availabilityPct >= 99.5
      ? 'B'
      : availabilityPct >= 98.5
      ? 'C'
      : 'KRITISCH';

  const incidentCount = Math.max(1, anomalies.filter((a) => a.severity !== 'HINWEIS').length);
  const mtbfHours = Math.round((windowDays * 24) / incidentCount);
  const mttrMinutes =
    anomalies.length > 0 ? Math.max(2, Math.round(estimatedDowntimeMinutes / anomalies.length)) : 0;

  // Build deterministic 7-bucket rolling timeline for clean tabular/sparkline display
  const bucketCount = 7;
  const bucketSpanDays = Math.max(1, Math.round(windowDays / bucketCount));
  const bucketTotalMinutes = bucketSpanDays * 24 * 60;
  const timeline: SlaDailyPoint[] = Array.from({ length: bucketCount }, (_, idx) => {
    const bucketAnomalies = anomalies.filter((_, aIdx) => aIdx % bucketCount === idx);
    const downMin = Math.round(bucketAnomalies.reduce((s, a) => s + a.impactMinutes, 0) * 10) / 10;
    const pct =
      Math.round(((bucketTotalMinutes - Math.min(bucketTotalMinutes, downMin)) / bucketTotalMinutes) * 10000) / 100;
    const daysAgo = (bucketCount - 1 - idx) * bucketSpanDays;
    return {
      label: daysAgo === 0 ? 'Heute' : `-${daysAgo}T`,
      availabilityPct: pct,
      downtimeMinutes: downMin,
      anomalyCount: bucketAnomalies.length,
    };
  });

  return {
    windowDays,
    targetPct,
    totalMinutes,
    allowedDowntimeMinutes,
    estimatedDowntimeMinutes,
    remainingBudgetMinutes,
    availabilityPct,
    slaMet,
    grade,
    mtbfHours,
    mttrMinutes,
    anomalies,
    timeline,
    evaluatedAtIso: timestamp,
  };
}

export function buildSlaLedgerReport(
  assessment: SlaLedgerAssessment,
  state: NasState
): SlaLedgerReport {
  const hostname = state.hostname || 'arctis-nas';
  const lines: string[] = [
    '========================================================================',
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — UPTIME & SLA-LEDGER BERICHT`,
    '========================================================================',
    `Host:                  ${hostname}`,
    `Zeitpunkt:             ${assessment.evaluatedAtIso}`,
    `Auswertungsfenster:    ${assessment.windowDays} Tage (${assessment.totalMinutes} Min.)`,
    `SLA-Zielwert:          ${assessment.targetPct.toFixed(2)} % (Budget: ${assessment.allowedDowntimeMinutes} Min.)`,
    `Erreichte Verfügb.:    ${assessment.availabilityPct.toFixed(3)} % (Note: ${assessment.grade})`,
    `SLA-Status:            ${assessment.slaMet ? 'EINGEHALTEN' : 'BUDGET ÜBERSCHRITTEN'}`,
    `Korrelierte Ausfallz.: ${assessment.estimatedDowntimeMinutes} Min. (Restbudget: ${assessment.remainingBudgetMinutes} Min.)`,
    `MTBF / MTTR:           ${assessment.mtbfHours} Std. / ${assessment.mttrMinutes} Min.`,
    '',
    `--- KORRELIERTE ANOMALIEN (${assessment.anomalies.length}) ---`,
  ];

  if (assessment.anomalies.length === 0) {
    lines.push('Keine kritischen oder warnenden Anomalien im Bewertungsfenster erkannt.');
  } else {
    assessment.anomalies.forEach((item, idx) => {
      lines.push(
        `${idx + 1}. [${item.severity}] (${item.domain}) ${item.title}`,
        `   Korrelation: ${item.correlation}`,
        `   Auswirkung:  ${item.impactMinutes} Min. SLA-Budget`,
        `   Empfehlung:  ${item.recommendedAction}`
      );
    });
  }

  const body = lines.join('\n');
  const sha256 = sha256HexSync(body);
  const safeHost = hostname.replace(/[^a-zA-Z0-9._-]/g, '-');
  return {
    filename: `arctisos-sla-ledger-${safeHost}-${assessment.windowDays}d.txt`,
    sha256,
    text: `${body}\n\nSHA-256: ${sha256}\n`,
  };
}
