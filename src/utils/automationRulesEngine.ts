import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type RuleTriggerType =
  | 'pool-usage'
  | 'disk-temp'
  | 'ups-battery'
  | 'smart-health'
  | 'container-stopped';

export type RuleActionType =
  | 'zfs-snapshot'
  | 'offsite-sync'
  | 'fan-boost-100'
  | 'ups-graceful-poweroff'
  | 'docker-restart-notify';

export interface AutomationRule {
  id: string;
  name: string;
  triggerType: RuleTriggerType;
  threshold: number;
  actionType: RuleActionType;
  enabled: boolean;
  cooldownMinutes: number;
  lastTriggered: string | null;
}

export interface RuleDryRunEvaluation {
  ruleId: string;
  matched: boolean;
  observedValue: string;
  explanation: string;
}

export const TRIGGER_LABELS: Record<RuleTriggerType, { label: string; unit: string; defaultThreshold: number }> = {
  'pool-usage': { label: 'Pool-Belegung über', unit: '%', defaultThreshold: 80 },
  'disk-temp': { label: 'Max. Laufwerkstemp. über', unit: '°C', defaultThreshold: 50 },
  'ups-battery': { label: 'USV-Akkustand unter', unit: '%', defaultThreshold: 30 },
  'smart-health': { label: 'SMART-Warnungen mindestens', unit: 'Laufwerke', defaultThreshold: 1 },
  'container-stopped': { label: 'Gestoppte Container mindestens', unit: 'Container', defaultThreshold: 1 },
};

export const ACTION_LABELS: Record<RuleActionType, { label: string; cliPreview: string }> = {
  'zfs-snapshot': {
    label: 'Sofortigen ZFS-Schutz-Snapshot erstellen',
    cliPreview: 'zfs snapshot -r tank@arctis-rule-auto',
  },
  'offsite-sync': {
    label: 'Offsite-Syncoid-Replikation anstoßen',
    cliPreview: 'syncoid --compress=zstd-fast tank/finanzen zfs-sync@vault-offsite.lan:backup/finanzen',
  },
  'fan-boost-100': {
    label: 'PWM-Lüfterkurve auf 100% Kühlung anheben',
    cliPreview: 'arctis-fanctl --override-pwm=100 --ttl=15m',
  },
  'ups-graceful-poweroff': {
    label: 'Docker stoppen, ZFS synchronisieren & sicher herunterfahren',
    cliPreview: '/usr/local/bin/arctis-ups-emergency-poweroff.sh',
  },
  'docker-restart-notify': {
    label: 'Container-Healthcheck prüfen & Admin-Warnung senden',
    cliPreview: 'docker compose up -d --remove-orphans && logger -t arctis-rule "Container-Auto-Heal"',
  },
};

export const DEFAULT_AUTOMATION_RULES: AutomationRule[] = [
  {
    id: 'rule-pool-guard',
    name: 'Pool-Kapazität > 80% → Schutz-Snapshot & Offsite-Sync',
    triggerType: 'pool-usage',
    threshold: 80,
    actionType: 'offsite-sync',
    enabled: true,
    cooldownMinutes: 60,
    lastTriggered: 'Vor 2 Tagen',
  },
  {
    id: 'rule-thermal-boost',
    name: 'HDD/NVMe > 48 °C → Lüfter 100% Kühl-Boost',
    triggerType: 'disk-temp',
    threshold: 48,
    actionType: 'fan-boost-100',
    enabled: true,
    cooldownMinutes: 15,
    lastTriggered: null,
  },
  {
    id: 'rule-ups-shutdown',
    name: 'USV-Akku < 25% → ZFS-Sync & Notabschaltung',
    triggerType: 'ups-battery',
    threshold: 25,
    actionType: 'ups-graceful-poweroff',
    enabled: true,
    cooldownMinutes: 5,
    lastTriggered: null,
  },
  {
    id: 'rule-smart-snap',
    name: 'SMART-Warnung erkannt → Sofort-Snapshot anlegen',
    triggerType: 'smart-health',
    threshold: 1,
    actionType: 'zfs-snapshot',
    enabled: true,
    cooldownMinutes: 30,
    lastTriggered: null,
  },
];

export function evaluateRuleDryRun(rule: AutomationRule, state: NasState): RuleDryRunEvaluation {
  if (rule.triggerType === 'pool-usage') {
    const maxPct = state.pools.reduce((max, p) => {
      const pct = p.totalGb > 0 ? Math.round((p.usedGb / p.totalGb) * 100) : 0;
      return Math.max(max, pct);
    }, 0);
    const matched = maxPct >= rule.threshold;
    return {
      ruleId: rule.id,
      matched,
      observedValue: `${maxPct}%`,
      explanation: matched
        ? `Ausgelöst: Höchste Pool-Auslastung (${maxPct}%) >= ${rule.threshold}%.`
        : `Im grünen Bereich: Höchste Pool-Auslastung liegt bei ${maxPct}% (Schwelle ${rule.threshold}%).`,
    };
  }
  if (rule.triggerType === 'disk-temp') {
    const maxTemp = state.disks.reduce((max, d) => Math.max(max, Number(d.temperatureC) || 0), 0);
    const matched = maxTemp >= rule.threshold;
    return {
      ruleId: rule.id,
      matched,
      observedValue: `${maxTemp} °C`,
      explanation: matched
        ? `Ausgelöst: Wärmstes Laufwerk erreicht ${maxTemp} °C (>= ${rule.threshold} °C).`
        : `Stabil: Maximale Laufwerkstemperatur beträgt ${maxTemp} °C (Schwelle ${rule.threshold} °C).`,
    };
  }
  if (rule.triggerType === 'ups-battery') {
    const pct = state.upsNut?.batteryChargePct ?? 100;
    const matched = pct <= rule.threshold;
    return {
      ruleId: rule.id,
      matched,
      observedValue: `${pct}%`,
      explanation: matched
        ? `Ausgelöst: USV-Akku (${pct}%) liegt unterhalb der Schwelle (${rule.threshold}%).`
        : `Netzbetrieb/Voll: USV-Akku bei ${pct}% (Schwelle < ${rule.threshold}%).`,
    };
  }
  if (rule.triggerType === 'smart-health') {
    const warnCount = state.disks.filter((d) => d.healthStatus !== 'PASSED').length;
    const matched = warnCount >= rule.threshold;
    return {
      ruleId: rule.id,
      matched,
      observedValue: `${warnCount} Laufwerk(e)`,
      explanation: matched
        ? `Ausgelöst: ${warnCount} Laufwerk(e) melden SMART-Abweichung.`
        : `Alle Laufwerke melden SMART PASSED (0 Abweichungen).`,
    };
  }
  const stoppedCount = state.dockerContainers.filter((c) => c.status !== 'running').length;
  const matched = stoppedCount >= rule.threshold;
  return {
    ruleId: rule.id,
    matched,
    observedValue: `${stoppedCount} Container`,
    explanation: matched
      ? `Ausgelöst: ${stoppedCount} Docker-Container sind aktuell nicht im Zustand running.`
      : `Alle produktiven Container laufen fehlerfrei (${stoppedCount} gestoppt).`,
  };
}

export function buildAutomationRulesAuditReport(
  rules: AutomationRule[],
  state: NasState
): { filename: string; sha256: string; text: string } {
  const ts = new Date().toISOString();
  const activeCount = rules.filter((r) => r.enabled).length;
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Wenn-Dann-Regel-Engine Audit`,
    '========================================================================',
    `Host: ${state.hostname} | Zeitstempel: ${ts} | Aktive Regeln: ${activeCount}/${rules.length}`,
    '',
    ...rules.map((r) => {
      const ev = evaluateRuleDryRun(r, state);
      return `• [${r.enabled ? 'AKTIV' : 'AUS'}] ${r.name} | Dry-Run: ${ev.observedValue} (${ev.matched ? 'TREFFER' : 'OK'}) -> ${ACTION_LABELS[r.actionType].label}`;
    }),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-rule-engine-${state.hostname}-${ts.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\n\nSHA-256: ${sha256}\n`,
  };
}
