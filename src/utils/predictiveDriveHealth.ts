import { DiskDevice, NasState, NvmeAlertMetric, NvmeAlertRule } from '../types/nas';

export interface PredictiveFactor {
  code: string;
  label: string;
  impactPct: number;
  severity: 'ok' | 'warn' | 'crit';
}

export type PredictiveRiskLevel = 'Optimal' | 'Beobachten' | 'Handlungsbedarf' | 'Kritisch';

export interface DiskPredictiveAssessment {
  disk: DiskDevice;
  isNvme: boolean;
  effectiveTempC: number;
  warnTempC: number;
  critTempC: number;
  thermalState: 'Normal' | 'Warnung' | 'Kritisch';
  riskPct: number;
  riskLevel: PredictiveRiskLevel;
  estimatedRemainingMonths: number;
  reallocatedSectors: number;
  pendingSectors: number;
  uncorrectableSectors: number;
  crcErrors: number;
  primaryFactor: string;
  recommendedAction: string;
  factors: PredictiveFactor[];
}

export interface SmartMetricMeta {
  label: string;
  shortLabel: string;
  category: 'Thermik' | 'Prädiktiv & SMART';
  defaultUnit: NvmeAlertRule['unit'];
  defaultOp: NvmeAlertRule['operator'];
  defaultThreshold: number;
  defaultScope: string;
}

export const SMART_ALERT_METRIC_META: Record<NvmeAlertMetric, SmartMetricMeta> = {
  hdd_temp_c: {
    label: 'HDD / SATA Temperatur (smartd -W)',
    shortLabel: 'HDD-Temp',
    category: 'Thermik',
    defaultUnit: '°C',
    defaultOp: '>=',
    defaultThreshold: 45,
    defaultScope: 'Alle HDD-Laufwerke',
  },
  nvme_temp_c: {
    label: 'NVMe Composite Temperatur (hwmon / Log 0x02)',
    shortLabel: 'NVMe-Temp',
    category: 'Thermik',
    defaultUnit: '°C',
    defaultOp: '>=',
    defaultThreshold: 65,
    defaultScope: 'Alle NVMe-Laufwerke',
  },
  nvme_throttling_min: {
    label: 'NVMe Thermal Throttling Warnzeit',
    shortLabel: 'Throttling',
    category: 'Thermik',
    defaultUnit: 'min',
    defaultOp: '>=',
    defaultThreshold: 5,
    defaultScope: 'Alle NVMe-Laufwerke',
  },
  failure_risk_pct: {
    label: 'Prädiktives 90-Tage Ausfallrisiko',
    shortLabel: 'Ausfallrisiko',
    category: 'Prädiktiv & SMART',
    defaultUnit: '%',
    defaultOp: '>=',
    defaultThreshold: 35,
    defaultScope: 'Alle Laufwerke',
  },
  reallocated_sectors: {
    label: 'SMART ID 5 · Wiederzugewiesene Sektoren',
    shortLabel: 'Reallocated',
    category: 'Prädiktiv & SMART',
    defaultUnit: 'Sektoren',
    defaultOp: '>=',
    defaultThreshold: 1,
    defaultScope: 'Alle HDD-Laufwerke',
  },
  pending_sectors: {
    label: 'SMART ID 197/198 · Schwebende / Unkorrigierbare Sektoren',
    shortLabel: 'Pending/Uncorr',
    category: 'Prädiktiv & SMART',
    defaultUnit: 'Sektoren',
    defaultOp: '>',
    defaultThreshold: 0,
    defaultScope: 'Alle HDD-Laufwerke',
  },
  nvme_wear_pct: {
    label: 'NVMe SMART Wear-Level (Percentage Used)',
    shortLabel: 'NVMe-Wear',
    category: 'Prädiktiv & SMART',
    defaultUnit: '%',
    defaultOp: '>=',
    defaultThreshold: 70,
    defaultScope: 'Alle NVMe-Laufwerke',
  },
  nvme_spare_pct: {
    label: 'NVMe Available Spare (Reserveblöcke)',
    shortLabel: 'NVMe-Spare',
    category: 'Prädiktiv & SMART',
    defaultUnit: '%',
    defaultOp: '<=',
    defaultThreshold: 15,
    defaultScope: 'Alle NVMe-Laufwerke',
  },
  nvme_media_errors: {
    label: 'NVMe Medien- & Integritätsfehler',
    shortLabel: 'Medienfehler',
    category: 'Prädiktiv & SMART',
    defaultUnit: 'Fehler',
    defaultOp: '>',
    defaultThreshold: 0,
    defaultScope: 'Alle NVMe-Laufwerke',
  },
};

function parseRawSmartInt(disk: DiskDevice, attrId: number): number {
  const attr = disk.smartAttributes.find((a) => a.id === attrId);
  if (!attr) return 0;
  const match = String(attr.rawValue).match(/^\d+/);
  return match ? Number.parseInt(match[0], 10) : 0;
}

export function getThermalThresholdsFromRules(
  rules: NvmeAlertRule[],
  kind: 'hdd' | 'nvme'
): { warnC: number; critC: number } {
  const metric: NvmeAlertMetric = kind === 'nvme' ? 'nvme_temp_c' : 'hdd_temp_c';
  const enabled = rules.filter((r) => r.enabled && r.metric === metric);
  const warnRule = enabled.find((r) => r.severity === 'Warnung');
  const critRule = enabled.find((r) => r.severity === 'Kritisch');

  if (kind === 'nvme') {
    return {
      warnC: warnRule?.threshold ?? 65,
      critC: critRule?.threshold ?? 75,
    };
  }
  return {
    warnC: warnRule?.threshold ?? 45,
    critC: critRule?.threshold ?? 55,
  };
}

export function evaluateDiskPredictiveHealth(
  disk: DiskDevice,
  state: NasState,
  tempOffsetC = 0
): DiskPredictiveAssessment {
  const isNvme = Boolean(disk.nvmeLog);
  const effectiveTempC = Math.round((disk.temperatureC + tempOffsetC) * 10) / 10;
  const { warnC: warnTempC, critC: critTempC } = getThermalThresholdsFromRules(
    state.nvmeAlerting?.rules ?? [],
    isNvme ? 'nvme' : 'hdd'
  );

  const thermalState: 'Normal' | 'Warnung' | 'Kritisch' =
    effectiveTempC >= critTempC
      ? 'Kritisch'
      : effectiveTempC >= warnTempC
      ? 'Warnung'
      : 'Normal';

  const factors: PredictiveFactor[] = [];
  let riskScore = 2; // Baseline fleet AFR floor

  const reallocatedSectors = parseRawSmartInt(disk, 5);
  const reportedUncorrect = parseRawSmartInt(disk, 187);
  const pendingSectors = parseRawSmartInt(disk, 197);
  const uncorrectableSectors = parseRawSmartInt(disk, 198);
  const crcErrors = parseRawSmartInt(disk, 199);

  if (isNvme && disk.nvmeLog) {
    const n = disk.nvmeLog;
    if (n.criticalWarning !== '0x00') {
      riskScore += 55;
      factors.push({
        code: 'NVMe CW',
        label: `Critical Warning Bitmask aktiv (${n.criticalWarning})`,
        impactPct: 55,
        severity: 'crit',
      });
    }
    if (n.mediaErrors > 0) {
      const impact = Math.min(50, 28 + n.mediaErrors * 8);
      riskScore += impact;
      factors.push({
        code: 'MediaErr',
        label: `${n.mediaErrors} unkorrigierbare NAND/ECC-Medienfehler`,
        impactPct: impact,
        severity: 'crit',
      });
    }
    if (n.availableSparePct <= n.availableSpareThresholdPct + 15) {
      const crit = n.availableSparePct <= n.availableSpareThresholdPct + 5;
      const impact = crit ? 40 : 18;
      riskScore += impact;
      factors.push({
        code: 'Spare',
        label: `Verbleibende Reserveblöcke niedrig (${n.availableSparePct}%)`,
        impactPct: impact,
        severity: crit ? 'crit' : 'warn',
      });
    }
    if (n.percentageUsed >= 65) {
      const crit = n.percentageUsed >= 85;
      const impact = crit ? 32 : 14;
      riskScore += impact;
      factors.push({
        code: 'Wear',
        label: `NAND-Verschleiß erhöht (${n.percentageUsed}% TBW genutzt)`,
        impactPct: impact,
        severity: crit ? 'crit' : 'warn',
      });
    } else if (n.percentageUsed >= 10) {
      const impact = Math.round(n.percentageUsed * 0.35);
      riskScore += impact;
      factors.push({
        code: 'Wear',
        label: `Moderate Schreiblast (${n.percentageUsed}% TBW · WAF ${(n.nandWriteAmplification ?? 1.2).toFixed(2)}x)`,
        impactPct: impact,
        severity: 'ok',
      });
    }
    if ((n.thermalMgmtT1Count ?? 0) > 0 || (n.warningCompositeTempMin ?? 0) > 0) {
      const impact = (n.thermalMgmtT2Count ?? 0) > 0 ? 22 : 9;
      riskScore += impact;
      factors.push({
        code: 'Throttle',
        label: `Thermal Throttling T1:${n.thermalMgmtT1Count ?? 0} / T2:${n.thermalMgmtT2Count ?? 0} (${n.warningCompositeTempMin ?? 0} min Warnzeit)`,
        impactPct: impact,
        severity: (n.thermalMgmtT2Count ?? 0) > 0 ? 'crit' : 'warn',
      });
    }
  } else {
    // SATA / SAS HDD predictive attributes (Backblaze / smartd failure precursors)
    if (reallocatedSectors > 0) {
      const crit = reallocatedSectors >= 10;
      const impact = crit ? 52 : Math.min(42, 22 + reallocatedSectors * 6);
      riskScore += impact;
      factors.push({
        code: 'ID 5',
        label: `${reallocatedSectors} wiederzugewiesene Sektoren (Reallocated_Sector_Ct)`,
        impactPct: impact,
        severity: crit ? 'crit' : 'warn',
      });
    }
    if (pendingSectors > 0 || uncorrectableSectors > 0 || reportedUncorrect > 0) {
      const total = pendingSectors + uncorrectableSectors + reportedUncorrect;
      const impact = Math.min(55, 30 + total * 10);
      riskScore += impact;
      factors.push({
        code: 'ID 197/198',
        label: `${total} schwebende / unkorrigierbare Sektoren erkannt`,
        impactPct: impact,
        severity: 'crit',
      });
    }
    if (crcErrors > 0) {
      const impact = Math.min(14, 5 + crcErrors * 3);
      riskScore += impact;
      factors.push({
        code: 'ID 199',
        label: `${crcErrors} UDMA-CRC Übertragungsfehler (SATA-Kabel/Backplane prüfen)`,
        impactPct: impact,
        severity: 'warn',
      });
    }
    if (disk.powerOnHours >= 30000) {
      const impact = 12;
      riskScore += impact;
      factors.push({
        code: 'ID 9',
        label: `Erhöhte Betriebsdauer (${disk.powerOnHours.toLocaleString('de-DE')} h)`,
        impactPct: impact,
        severity: 'warn',
      });
    } else if (disk.powerOnHours >= 12000) {
      riskScore += 3;
    }
  }

  // Thermal contribution (active threshold rules)
  if (thermalState === 'Kritisch') {
    const delta = Math.round((effectiveTempC - critTempC) * 10) / 10;
    const impact = 34;
    riskScore += impact;
    factors.push({
      code: 'Thermik',
      label: `Kritische Temperatur ${effectiveTempC} °C (Schwelle ${critTempC} °C, +${delta} °C)`,
      impactPct: impact,
      severity: 'crit',
    });
  } else if (thermalState === 'Warnung') {
    const delta = Math.round((effectiveTempC - warnTempC) * 10) / 10;
    const impact = 16;
    riskScore += impact;
    factors.push({
      code: 'Thermik',
      label: `Temperatur oberhalb Warnschwelle ${effectiveTempC} °C (>= ${warnTempC} °C, +${delta} °C)`,
      impactPct: impact,
      severity: 'warn',
    });
  }

  if (disk.healthStatus === 'FEHLER') {
    riskScore = Math.max(riskScore, 88);
  } else if (disk.healthStatus === 'WARNUNG') {
    riskScore = Math.max(riskScore, 36);
  }

  const riskPct = Math.max(1, Math.min(99, Math.round(riskScore)));

  const riskLevel: PredictiveRiskLevel =
    riskPct >= 65 || thermalState === 'Kritisch'
      ? 'Kritisch'
      : riskPct >= 35 || thermalState === 'Warnung'
      ? 'Handlungsbedarf'
      : riskPct >= 14
      ? 'Beobachten'
      : 'Optimal';

  // Estimated remaining service months
  const estimatedRemainingMonths = isNvme
    ? Math.max(
        3,
        Math.round(
          (disk.nvmeLog?.estimatedRemainingLifeMonths ?? 60) *
            Math.max(0.15, 1 - riskPct / 115)
        )
      )
    : Math.max(
        2,
        Math.round(
          Math.max(12, 66 - disk.powerOnHours / 730) *
            Math.max(0.12, 1 - riskPct / 105)
        )
      );

  const sortedFactors = [...factors].sort((a, b) => b.impactPct - a.impactPct);
  const primaryFactor =
    sortedFactors.length > 0
      ? sortedFactors
          .slice(0, 2)
          .map((f) => `${f.code}: ${f.label}`)
          .join(' · ')
      : 'Keine Ausfall- oder Thermik-Indikatoren';

  let recommendedAction = 'Regelbetrieb — geplante smartd-Selbsttests beibehalten.';
  if (riskLevel === 'Kritisch') {
    recommendedAction =
      thermalState === 'Kritisch'
        ? 'Sofort Kühlung/Lüfterkurve erhöhen, Pool-Last reduzieren und Hot-Spare einplanen.'
        : 'Sofortiges Backup / ZFS-Resilver auf Ersatzlaufwerk einleiten und Laufwerk tauschen.';
  } else if (riskLevel === 'Handlungsbedarf') {
    recommendedAction =
      reallocatedSectors > 0
        ? 'Erweiterten SMART-Test ausführen, ZFS-Scrub prüfen und Ersatz-HDD bereithalten.'
        : thermalState === 'Warnung'
        ? 'Gehäuse-Airflow und PWM-Lüfterkurve prüfen; Temperaturtrend beobachten.'
        : 'Erweiterten Selbsttest planen und Attribut-Entwicklung engmaschig überwachen.';
  } else if (riskLevel === 'Beobachten') {
    recommendedAction =
      'Unkritisch, aber unter Beobachtung — wöchentlichen kurzen SMART-Test aktiv lassen.';
  }

  return {
    disk,
    isNvme,
    effectiveTempC,
    warnTempC,
    critTempC,
    thermalState,
    riskPct,
    riskLevel,
    estimatedRemainingMonths,
    reallocatedSectors,
    pendingSectors,
    uncorrectableSectors,
    crcErrors,
    primaryFactor,
    recommendedAction,
    factors: sortedFactors,
  };
}

export function evaluateAlertRuleAgainstFleet(
  rule: NvmeAlertRule,
  state: NasState,
  tempOffsetC = 0
): {
  triggered: boolean;
  currentSummary: string;
  worstDevice: string;
  breachingDevices: string[];
} {
  const assessments = state.disks.map((d) =>
    evaluateDiskPredictiveHealth(d, state, tempOffsetC)
  );

  const scoped = assessments.filter((a) => {
    if (rule.targetScope === 'Alle Laufwerke') return true;
    if (rule.targetScope === 'Alle NVMe-Laufwerke') return a.isNvme;
    if (rule.targetScope === 'Alle HDD-Laufwerke') return !a.isNvme;
    return a.disk.devicePath === rule.targetScope;
  });

  if (scoped.length === 0) {
    return { triggered: false, currentSummary: '—', worstDevice: '—', breachingDevices: [] };
  }

  const compare = (val: number) => {
    if (rule.operator === '>=') return val >= rule.threshold;
    if (rule.operator === '<=') return val <= rule.threshold;
    return val > rule.threshold;
  };

  const valueOf = (a: DiskPredictiveAssessment): number => {
    switch (rule.metric) {
      case 'nvme_temp_c':
      case 'hdd_temp_c':
        return a.effectiveTempC;
      case 'nvme_wear_pct':
        return a.disk.nvmeLog?.percentageUsed ?? 0;
      case 'nvme_spare_pct':
        return a.disk.nvmeLog?.availableSparePct ?? 100;
      case 'nvme_media_errors':
        return a.disk.nvmeLog?.mediaErrors ?? 0;
      case 'nvme_throttling_min':
        return a.disk.nvmeLog?.warningCompositeTempMin ?? 0;
      case 'reallocated_sectors':
        return a.reallocatedSectors;
      case 'pending_sectors':
        return a.pendingSectors + a.uncorrectableSectors;
      case 'failure_risk_pct':
        return a.riskPct;
    }
  };

  const isLowerWorse = rule.operator === '<=';
  const sorted = [...scoped].sort((a, b) =>
    isLowerWorse ? valueOf(a) - valueOf(b) : valueOf(b) - valueOf(a)
  );
  const worst = sorted[0];
  const worstVal = valueOf(worst);
  const breachingDevices = scoped
    .filter((a) => compare(valueOf(a)))
    .map((a) => a.disk.devicePath);

  const formatVal = (v: number) => {
    if (rule.unit === '°C') return `${v.toFixed(1)} °C`;
    if (rule.unit === '%') return `${v}%`;
    return `${v} ${rule.unit}`;
  };

  return {
    triggered: breachingDevices.length > 0,
    currentSummary: formatVal(worstVal),
    worstDevice: worst.disk.devicePath,
    breachingDevices,
  };
}

export function generateSmartdConfFromRules(state: NasState): string {
  const rules = state.nvmeAlerting?.rules ?? [];
  const hdd = getThermalThresholdsFromRules(rules, 'hdd');
  const nvme = getThermalThresholdsFromRules(rules, 'nvme');
  const recipients =
    state.nvmeAlerting?.smtp?.recipients?.length > 0
      ? state.nvmeAlerting.smtp.recipients.join(',')
      : 'root@localhost';

  const lines: string[] = [
    `# /etc/smartd.conf — Automatisch generiert von ArctisOS (${state.hostname})`,
    `# Prädiktive SMART-Überwachung & Thermische Schwellenwerte (smartmontools 7.4)`,
    ``,
    `# Globale Standardregel (HDD/SATA):`,
    `#   -H          : SMART Health Status überwachen`,
    `#   -l error    : Fehler-Log prüfen`,
    `#   -l selftest : Selbsttest-Log prüfen`,
    `#   -C 197+     : Sofortwarnung bei Current_Pending_Sector > 0`,
    `#   -U 198+     : Sofortwarnung bei Offline_Uncorrectable > 0`,
    `#   -W 4,${hdd.warnC},${hdd.critC}  : Thermische Meldung bei +/-4 °C Diff, Info >= ${hdd.warnC} °C, Kritisch >= ${hdd.critC} °C`,
    `DEFAULT -a -o on -S on -H -l error -l selftest -C 197+ -U 198+ -W 4,${hdd.warnC},${hdd.critC} -n standby,q -m ${recipients} -M exec /usr/local/bin/arctis-smart-email.sh`,
    ``,
    `# NVMe-Laufwerke (Composite-Temperatur-Schwellenwerte: Warnung ${nvme.warnC} °C, Kritisch ${nvme.critC} °C)`,
  ];

  state.disks
    .filter((d) => Boolean(d.nvmeLog))
    .forEach((d) => {
      lines.push(
        `${d.devicePath} -d nvme -H -l error -W 5,${nvme.warnC},${nvme.critC} -s (S/../.././02|L/../../6/03) -m ${recipients} -M exec /usr/local/bin/arctis-smart-email.sh`
      );
    });

  lines.push('');
  lines.push(`# SATA / SAS HDD-Laufwerke (Warnung ${hdd.warnC} °C, Kritisch ${hdd.critC} °C)`);
  state.disks
    .filter((d) => !d.nvmeLog)
    .forEach((d) => {
      lines.push(
        `${d.devicePath} -d sat -a -o on -S on -H -C 197+ -U 198+ -W 4,${hdd.warnC},${hdd.critC} -s (S/../.././01|L/../../7/02) -m ${recipients} -M exec /usr/local/bin/arctis-smart-email.sh`
      );
    });

  return lines.join('\n');
}
