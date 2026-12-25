import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface ObservabilityScrapeTarget {
  id: string;
  jobName: string;
  endpoint: string;
  exporter: 'node_exporter' | 'zfs_exporter' | 'smartctl_exporter' | 'cadvisor' | 'otel_collector';
  tlsVerify: boolean;
}

export interface ObservabilityConfigDraft {
  scrapeIntervalSec: number;
  retentionDays: number;
  otelOtlpGrpcPort: number;
  alertmanagerReceiver: string;
  webhookUrl: string;
  targets: ObservabilityScrapeTarget[];
}

export const DEFAULT_OBSERVABILITY_CONFIG: ObservabilityConfigDraft = {
  scrapeIntervalSec: 15,
  retentionDays: 30,
  otelOtlpGrpcPort: 4317,
  alertmanagerReceiver: 'gotify-ops',
  webhookUrl: 'https://gotify.arctis.local/message',
  targets: [
    { id: 'obs-node', jobName: 'arctis-node-exporter', endpoint: '127.0.0.1:9100', exporter: 'node_exporter', tlsVerify: true },
    { id: 'obs-zfs', jobName: 'arctis-zfs-exporter', endpoint: '127.0.0.1:9134', exporter: 'zfs_exporter', tlsVerify: true },
    { id: 'obs-smart', jobName: 'arctis-smartctl-exporter', endpoint: '127.0.0.1:9633', exporter: 'smartctl_exporter', tlsVerify: true },
    { id: 'obs-otel', jobName: 'arctis-otel-collector', endpoint: '127.0.0.1:8889', exporter: 'otel_collector', tlsVerify: true },
  ],
};

export function generatePrometheusAndOtelYaml(cfg: ObservabilityConfigDraft): string {
  const interval = Math.max(5, Math.min(300, cfg.scrapeIntervalSec || 15));
  return [
    `# /etc/prometheus/prometheus.yml — Generiert von ArctisOS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME})`,
    `global:`,
    `  scrape_interval: ${interval}s`,
    `  evaluation_interval: ${interval}s`,
    `alerting:`,
    `  alertmanagers:`,
    `    - static_configs:`,
    `        - targets: ['127.0.0.1:9093']`,
    `rule_files:`,
    `  - /etc/prometheus/rules/arctis-nas-alerts.yml`,
    `scrape_configs:`,
    ...cfg.targets.flatMap((t) => [
      `  - job_name: '${t.jobName}'`,
      `    static_configs:`,
      `      - targets: ['${t.endpoint}']`,
      `        labels:`,
      `          exporter: '${t.exporter}'`,
    ]),
    '',
    `# /etc/otelcol/config.yaml — OpenTelemetry OTLP Collector`,
    `receivers:`,
    `  otlp:`,
    `    protocols:`,
    `      grpc:`,
    `        endpoint: 127.0.0.1:${cfg.otelOtlpGrpcPort}`,
    `exporters:`,
    `  prometheus:`,
    `    endpoint: 127.0.0.1:8889`,
    `service:`,
    `  pipelines:`,
    `    metrics:`,
    `      receivers: [otlp]`,
    `      exporters: [prometheus]`,
  ].join('\n');
}

export function buildObservabilityEvidenceReport(
  hostname: string,
  cfg: ObservabilityConfigDraft
): { text: string; sha256: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Prometheus, Alertmanager & OTel Nachweis`,
    '========================================================================',
    `Host:             ${hostname}`,
    `Scrape-Intervall: ${cfg.scrapeIntervalSec}s | TSDB-Retention: ${cfg.retentionDays} Tage`,
    `OTel OTLP gRPC:   127.0.0.1:${cfg.otelOtlpGrpcPort}`,
    `Alert-Receiver:   ${cfg.alertmanagerReceiver}`,
    `Targets (${cfg.targets.length}):`,
    ...cfg.targets.map((t) => `  • ${t.jobName} (${t.exporter}) -> ${t.endpoint}`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return { text: `${unsigned}\nSHA-256:          ${sha256}\n`, sha256 };
}
