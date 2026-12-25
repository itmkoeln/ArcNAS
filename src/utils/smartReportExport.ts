import { jsPDF } from 'jspdf';
import { DiskDevice, NasState } from '../types/nas';
import { generateSmartCtlRawOutput } from './archConfigGenerators';

export type SmartExportScope = 'all' | 'nvme' | 'selected';

export interface SmartExportOptions {
  scope: SmartExportScope;
  selectedDiskId?: string;
  includeRawLogs: boolean;
  includeSensorAndAlertConfig: boolean;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function resolveTargetDisks(state: NasState, options: SmartExportOptions): DiskDevice[] {
  if (options.scope === 'selected' && options.selectedDiskId) {
    const found = state.disks.find((d) => d.id === options.selectedDiskId);
    return found ? [found] : state.disks.slice(0, 1);
  }
  if (options.scope === 'nvme') {
    return state.disks.filter((d) => Boolean(d.nvmeLog));
  }
  return state.disks;
}

function formatDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
}

function sanitizePdfText(text: string): string {
  return text
    .replace(/°/g, ' deg ')
    .replace(/×/g, 'x')
    .replace(/·/g, '|')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/Ø/g, 'Avg')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=');
}

export function buildSmartDiagnosticPayload(state: NasState, options: SmartExportOptions) {
  const disks = resolveTargetDisks(state, options);
  const nvmeDisks = disks.filter((d) => Boolean(d.nvmeLog));
  const sensors = state.lmSensors?.sensors ?? [];

  const avgNvmeRemainingLifePct =
    nvmeDisks.length > 0
      ? Math.round(
          nvmeDisks.reduce((sum, d) => sum + Math.max(0, 100 - (d.nvmeLog?.percentageUsed ?? 0)), 0) /
            nvmeDisks.length
        )
      : null;

  const totalNvmeWrittenTb = Number(
    nvmeDisks.reduce((sum, d) => sum + (d.nvmeLog?.dataUnitsWrittenTb ?? 0), 0).toFixed(2)
  );
  const totalMediaErrors = nvmeDisks.reduce((sum, d) => sum + (d.nvmeLog?.mediaErrors ?? 0), 0);

  return {
    reportMetadata: {
      generator: 'ArctisOS NAS SmartCtl & NVMe Diagnostic Exporter',
      formatVersion: '2.0',
      generatedAt: new Date().toISOString(),
      hostname: state.hostname,
      archKernel: state.archKernel,
      uptime: state.uptimeText,
      scope: options.scope,
      includedDiskCount: disks.length,
    },
    fleetSummary: {
      totalDisks: disks.length,
      nvmeCount: nvmeDisks.length,
      sataSasCount: disks.length - nvmeDisks.length,
      healthyCount: disks.filter((d) => d.healthStatus === 'PASSED').length,
      warningOrErrorCount: disks.filter((d) => d.healthStatus !== 'PASSED').length,
      avgNvmeRemainingLifePct,
      totalNvmeWrittenTb,
      totalMediaErrors,
      peakTemperatureC: disks.length > 0 ? Math.max(...disks.map((d) => d.temperatureC)) : 0,
    },
    ...(options.includeSensorAndAlertConfig
      ? {
          thermalThresholds: state.lmSensors?.alertThresholds ?? null,
          nvmeAlerting: {
            enabled: state.nvmeAlerting?.enabled ?? false,
            smtpEnabled: state.nvmeAlerting?.smtp?.enabled ?? false,
            activeWebhooks: (state.nvmeAlerting?.webhooks ?? []).filter((w) => w.enabled).length,
            activeRules: (state.nvmeAlerting?.rules ?? [])
              .filter((r) => r.enabled)
              .map((r) => ({
                name: r.name,
                metric: r.metric,
                operator: r.operator,
                threshold: r.threshold,
                unit: r.unit,
                severity: r.severity,
                targetScope: r.targetScope,
              })),
          },
        }
      : {}),
    disks: disks.map((disk) => {
      const matchedSensor = sensors.find((s) => s.deviceRef === disk.devicePath);
      const n = disk.nvmeLog;
      const ratedTbwTb = n
        ? n.ratedTbwTb ?? Math.round((disk.capacityGb / 1000) * 1800)
        : undefined;
      return {
        id: disk.id,
        devicePath: disk.devicePath,
        model: disk.model,
        serial: disk.serial,
        firmware: disk.firmware,
        interfaceType: disk.interfaceType,
        capacityGb: disk.capacityGb,
        rpm: disk.rpm,
        poolName: disk.poolName,
        healthStatus: disk.healthStatus,
        temperatureC: matchedSensor?.currentC ?? disk.temperatureC,
        powerOnHours: disk.powerOnHours,
        lastSelfTest: disk.lastSelfTest,
        nvmeLogPage02: n
          ? {
              ...n,
              remainingLifePct: Math.max(0, 100 - n.percentageUsed),
              ratedTbwTb,
              tbwUtilizationPct:
                ratedTbwTb && ratedTbwTb > 0
                  ? Number(((n.dataUnitsWrittenTb / ratedTbwTb) * 100).toFixed(2))
                  : n.percentageUsed,
            }
          : null,
        smartAttributes: disk.smartAttributes,
        ...(options.includeRawLogs ? { rawSmartCtlOutput: generateSmartCtlRawOutput(disk) } : {}),
      };
    }),
  };
}

export function exportSmartDiagnosticJson(state: NasState, options: SmartExportOptions): string {
  const payload = buildSmartDiagnosticPayload(state, options);
  const scopeTag =
    options.scope === 'selected' && payload.disks[0]
      ? payload.disks[0].devicePath.replace(/[^a-zA-Z0-9]/g, '')
      : options.scope;
  const filename = `arctisos-smart-report_${scopeTag}_${formatDateStamp()}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, filename);
  return filename;
}

export function exportSmartDiagnosticPdf(state: NasState, options: SmartExportOptions): string {
  const payload = buildSmartDiagnosticPayload(state, options);
  const disks = resolveTargetDisks(state, options);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      y = 16;
    }
  };

  // Top Header Bar
  doc.setFillColor(10, 14, 22);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('ArctisOS NAS — S.M.A.R.T. & NVMe Diagnosebericht', margin, 12);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 200, 220);
  const scopeLabel =
    options.scope === 'all'
      ? `Alle Laufwerke (${disks.length})`
      : options.scope === 'nvme'
      ? `NVMe-Array (${disks.length})`
      : `Einzellaufwerk (${disks[0]?.devicePath ?? '-'})`;
  doc.text(
    sanitizePdfText(
      `Host: ${state.hostname} | Kernel: ${state.archKernel} | Umfang: ${scopeLabel}`
    ),
    margin,
    18.5
  );
  doc.text(
    `Erstellt: ${new Date().toLocaleString('de-DE')} | smartmontools 7.4 & nvme-cli Log Page 0x02`,
    margin,
    23.5
  );

  y = 35;

  // Fleet KPI Summary Boxes
  const kpis = [
    {
      label: 'LAUFWERKE',
      val: `${payload.fleetSummary.healthyCount}/${payload.fleetSummary.totalDisks} PASSED`,
      sub: `${payload.fleetSummary.nvmeCount} NVMe | ${payload.fleetSummary.sataSasCount} SATA/SAS`,
    },
    {
      label: 'NVME RESTLEBENSDAUER',
      val:
        payload.fleetSummary.avgNvmeRemainingLifePct !== null
          ? `${payload.fleetSummary.avgNvmeRemainingLifePct}%`
          : 'N/A',
      sub: 'Durchschnitt NAND-Reserve',
    },
    {
      label: 'GESAMT TBW (NVME)',
      val: `${payload.fleetSummary.totalNvmeWrittenTb.toFixed(1)} TB`,
      sub: `Spitzentemp.: ${payload.fleetSummary.peakTemperatureC} C`,
    },
    {
      label: 'MEDIENFEHLER',
      val: String(payload.fleetSummary.totalMediaErrors),
      sub:
        payload.fleetSummary.warningOrErrorCount > 0
          ? `${payload.fleetSummary.warningOrErrorCount} Warnung(en)`
          : 'Keine Anomalien',
    },
  ];

  const boxGap = 3.5;
  const boxW = (contentW - boxGap * 3) / 4;
  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (boxW + boxGap);
    doc.setFillColor(246, 248, 250);
    doc.setDrawColor(218, 224, 232);
    doc.roundedRect(x, y, boxW, 18, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3, y + 5);

    doc.setFont('courier', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.val, x + 3, y + 11.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(kpi.sub), x + 3, y + 15.5);
  });

  y += 24;

  // Disk Inventory Overview Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Laufwerks-Uebersicht', margin, y);
  y += 4;

  const colX = [margin, margin + 26, margin + 84, margin + 108, margin + 126, margin + 148, margin + 165];
  doc.setFillColor(238, 242, 247);
  doc.rect(margin, y, contentW, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  ['Geraet', 'Modell', 'Pool', 'Temp', 'Wear / Typ', 'POH', 'Status'].forEach((h, i) => {
    doc.text(h, colX[i] + 1.5, y + 4.4);
  });
  y += 6.5;

  disks.forEach((disk, idx) => {
    ensureSpace(6.5);
    if (idx % 2 === 1) {
      doc.setFillColor(250, 251, 253);
      doc.rect(margin, y, contentW, 6, 'F');
    }
    doc.setDrawColor(232, 236, 242);
    doc.line(margin, y + 6, margin + contentW, y + 6);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(15, 23, 42);
    doc.text(disk.devicePath, colX[0] + 1.5, y + 4.2);

    doc.setFont('helvetica', 'normal');
    const shortModel = disk.model.length > 31 ? `${disk.model.slice(0, 30)}...` : disk.model;
    doc.text(sanitizePdfText(shortModel), colX[1] + 1.5, y + 4.2);

    doc.setFont('courier', 'normal');
    doc.text(disk.poolName ?? 'Frei', colX[2] + 1.5, y + 4.2);
    doc.text(`${disk.temperatureC} C`, colX[3] + 1.5, y + 4.2);
    doc.text(
      disk.nvmeLog ? `${disk.nvmeLog.percentageUsed}% Wear` : disk.rpm,
      colX[4] + 1.5,
      y + 4.2
    );
    doc.text(`${disk.powerOnHours}h`, colX[5] + 1.5, y + 4.2);

    if (disk.healthStatus === 'PASSED') doc.setTextColor(5, 122, 85);
    else if (disk.healthStatus === 'WARNUNG') doc.setTextColor(180, 83, 9);
    else doc.setTextColor(185, 28, 28);
    doc.setFont('helvetica', 'bold');
    doc.text(disk.healthStatus, colX[6] + 1.5, y + 4.2);
    y += 6;
  });

  y += 7;

  // Detailed Per-Disk Sections
  disks.forEach((disk, idx) => {
    ensureSpace(46);

    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, contentW, 7, 'F');
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(
      sanitizePdfText(`2.${idx + 1}  ${disk.devicePath} — ${disk.model} (${disk.healthStatus})`),
      margin + 2.5,
      y + 4.8
    );
    y += 9.5;

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      sanitizePdfText(
        `SN: ${disk.serial} | FW: ${disk.firmware} | Bus: ${disk.interfaceType} | Kapazitaet: ${(disk.capacityGb / 1000).toFixed(2)} TB | POH: ${disk.powerOnHours} h`
      ),
      margin,
      y
    );
    y += 4.2;
    doc.text(
      sanitizePdfText(`Pool: ${disk.poolName ?? 'Unzugewiesen'} | Letzter Selbsttest: ${disk.lastSelfTest}`),
      margin,
      y
    );
    y += 5;

    if (disk.nvmeLog) {
      const n = disk.nvmeLog;
      const ratedTbw = n.ratedTbwTb ?? Math.round((disk.capacityGb / 1000) * 1800);
      const remPct = Math.max(0, 100 - n.percentageUsed);
      const tbwPct = ratedTbw > 0 ? ((n.dataUnitsWrittenTb / ratedTbw) * 100).toFixed(1) : '0.0';

      // Vector Wear-Level Bar
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `NVMe NAND Wear-Level: ${n.percentageUsed}% genutzt (${remPct}% Restlebensdauer) | ${n.dataUnitsWrittenTb.toFixed(1)} / ${ratedTbw} TBW (${tbwPct}%)`,
        margin,
        y
      );
      y += 2.2;
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(margin, y, contentW, 3.2, 1, 1, 'F');
      const fillW = Math.max(3, (contentW * Math.min(100, n.percentageUsed)) / 100);
      if (n.percentageUsed >= 85) doc.setFillColor(220, 38, 38);
      else if (n.percentageUsed >= 65) doc.setFillColor(217, 119, 6);
      else doc.setFillColor(16, 185, 129);
      doc.roundedRect(margin, y, fillW, 3.2, 1, 1, 'F');
      y += 6.5;

      // NVMe Log Page 0x02 Table
      const nvmeRows: Array<[string, string, string, string]> = [
        ['0x00 critical_warning', n.criticalWarning, '0x00', n.criticalWarning === '0x00' ? 'OK' : 'CRIT'],
        ['0x01 composite_temp', `${disk.temperatureC} C`, `< ${state.lmSensors?.alertThresholds?.nvmeWarnC ?? 65} C`, disk.temperatureC >= 65 ? 'WARN' : 'OK'],
        ['0x03 available_spare', `${n.availableSparePct}%`, `>= ${n.availableSpareThresholdPct}%`, n.availableSparePct <= n.availableSpareThresholdPct + 10 ? 'WARN' : 'OK'],
        ['0x05 percentage_used', `${n.percentageUsed}%`, '< 85%', n.percentageUsed >= 85 ? 'CRIT' : n.percentageUsed >= 65 ? 'WARN' : 'OK'],
        ['0x20 data_units_read', `${n.dataUnitsReadTb.toFixed(1)} TB`, 'Informativ', 'OK'],
        ['0x30 data_units_written', `${n.dataUnitsWrittenTb.toFixed(1)} TB`, `${ratedTbw} TBW`, Number(tbwPct) >= 85 ? 'WARN' : 'OK'],
        ['0x70 power_cycles / unsafe', `${n.powerCycles} / ${n.unsafeShutdowns}`, '<= 5 Unsafe', n.unsafeShutdowns > 5 ? 'WARN' : 'OK'],
        ['0xA0 media_errors', String(n.mediaErrors), '0', n.mediaErrors === 0 ? 'OK' : 'CRIT'],
        ['0xB0 err_log_entries', String(n.errorLogEntries ?? 0), '0', (n.errorLogEntries ?? 0) === 0 ? 'OK' : 'WARN'],
        ['0xC0 warn / crit_temp_min', `${n.warningCompositeTempMin ?? 0} / ${n.criticalCompositeTempMin ?? 0} min`, '0 / 0 min', (n.warningCompositeTempMin ?? 0) > 0 ? 'WARN' : 'OK'],
        ['0xD8 thermal_mgmt_t1_t2', `${n.thermalMgmtT1Count ?? 0} / ${n.thermalMgmtT2Count ?? 0}`, '0 / 0', (n.thermalMgmtT1Count ?? 0) > 0 ? 'WARN' : 'OK'],
        ['endurance_forecast', `~${n.estimatedRemainingLifeMonths ?? 60} Monate (WAF ${(n.nandWriteAmplification ?? 1.25).toFixed(2)}x)`, `DWPD ${(n.dwpdRating ?? 1.0).toFixed(1)}`, 'OK'],
      ];

      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentW, 5.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text('NVMe Log 0x02 Attribut', margin + 2, y + 3.8);
      doc.text('Wert', margin + 84, y + 3.8);
      doc.text('Referenz', margin + 132, y + 3.8);
      doc.text('Status', margin + 166, y + 3.8);
      y += 5.5;

      nvmeRows.forEach(([field, val, ref, st]) => {
        ensureSpace(5.2);
        doc.setDrawColor(235, 239, 245);
        doc.line(margin, y + 5, margin + contentW, y + 5);
        doc.setFont('courier', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(15, 23, 42);
        doc.text(field, margin + 2, y + 3.6);
        doc.setFont('courier', 'bold');
        doc.text(sanitizePdfText(val), margin + 84, y + 3.6);
        doc.setFont('courier', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text(sanitizePdfText(ref), margin + 132, y + 3.6);
        if (st === 'CRIT') doc.setTextColor(185, 28, 28);
        else if (st === 'WARN') doc.setTextColor(180, 83, 9);
        else doc.setTextColor(5, 122, 85);
        doc.setFont('helvetica', 'bold');
        doc.text(st, margin + 166, y + 3.6);
        y += 5;
      });
    } else if (disk.smartAttributes.length > 0) {
      // SATA / SAS SMART Attributes Table
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentW, 5.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(71, 85, 105);
      doc.text('ID', margin + 2, y + 3.8);
      doc.text('SMART Attribut', margin + 14, y + 3.8);
      doc.text('Wert', margin + 82, y + 3.8);
      doc.text('Worst', margin + 98, y + 3.8);
      doc.text('Thresh', margin + 114, y + 3.8);
      doc.text('Rohwert', margin + 132, y + 3.8);
      doc.text('Status', margin + 166, y + 3.8);
      y += 5.5;

      disk.smartAttributes.forEach((attr) => {
        ensureSpace(5.2);
        if (attr.status === 'WARN') {
          doc.setFillColor(255, 251, 235);
          doc.rect(margin, y, contentW, 5, 'F');
        } else if (attr.status === 'CRIT') {
          doc.setFillColor(254, 242, 242);
          doc.rect(margin, y, contentW, 5, 'F');
        }
        doc.setDrawColor(235, 239, 245);
        doc.line(margin, y + 5, margin + contentW, y + 5);

        doc.setFont('courier', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(71, 85, 105);
        doc.text(String(attr.id), margin + 2, y + 3.6);
        doc.setTextColor(15, 23, 42);
        doc.text(attr.name, margin + 14, y + 3.6);
        doc.text(String(attr.value), margin + 82, y + 3.6);
        doc.text(String(attr.worst), margin + 98, y + 3.6);
        doc.text(String(attr.thresh), margin + 114, y + 3.6);
        doc.setFont('courier', 'bold');
        doc.text(sanitizePdfText(attr.rawValue).slice(0, 22), margin + 132, y + 3.6);
        if (attr.status === 'CRIT') doc.setTextColor(185, 28, 28);
        else if (attr.status === 'WARN') doc.setTextColor(180, 83, 9);
        else doc.setTextColor(5, 122, 85);
        doc.setFont('helvetica', 'bold');
        doc.text(attr.status, margin + 166, y + 3.6);
        y += 5;
      });
    }

    if (options.includeRawLogs) {
      y += 4;
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`smartctl -a ${disk.devicePath} Rohausgabe:`, margin, y);
      y += 3.5;

      const rawLines = sanitizePdfText(generateSmartCtlRawOutput(disk)).split('\n');
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(51, 65, 85);
      rawLines.forEach((line) => {
        ensureSpace(3.4);
        doc.text(line.slice(0, 108), margin + 1.5, y);
        y += 3.2;
      });
    }

    y += 6;
  });

  // Sensor & Alert Thresholds Appendix
  if (options.includeSensorAndAlertConfig && state.lmSensors?.alertThresholds) {
    ensureSpace(26);
    const t = state.lmSensors.alertThresholds;
    const activeRules = (state.nvmeAlerting?.rules ?? []).filter((r) => r.enabled);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('3. Konfigurierte Sensor-Schwellenwerte & NVMe-Alarmregeln', margin, y);
    y += 5;
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `NVMe Warn/Krit: ${t.nvmeWarnC} C / ${t.nvmeCritC} C | CPU Warn/Krit: ${t.cpuWarnC} C / ${t.cpuCritC} C | Aktive Alarmregeln: ${activeRules.length}`,
      margin,
      y
    );
    y += 4.5;
    activeRules.forEach((rule) => {
      ensureSpace(4.2);
      doc.text(
        sanitizePdfText(
          `- [${rule.severity}] ${rule.name}: ${rule.metric} ${rule.operator} ${rule.threshold} ${rule.unit} (${rule.targetScope})`
        ),
        margin + 2,
        y
      );
      y += 4;
    });
  }

  // Page Footers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(`ArctisOS NAS Diagnosebericht | ${state.hostname}`),
      margin,
      pageH - 7.5
    );
    doc.text(`Seite ${p} / ${totalPages}`, pageW - margin, pageH - 7.5, { align: 'right' });
  }

  const scopeTag =
    options.scope === 'selected' && disks[0]
      ? disks[0].devicePath.replace(/[^a-zA-Z0-9]/g, '')
      : options.scope;
  const filename = `arctisos-smart-report_${scopeTag}_${formatDateStamp()}.pdf`;
  const pdfBlob = doc.output('blob');
  triggerBlobDownload(pdfBlob, filename);
  return filename;
}
