import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  HardDrive,
  Lightbulb,
  RefreshCw,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Thermometer,
  Play,
  Link2,
} from 'lucide-react';
import { DiskDevice } from '../../types/nas';
import {
  DriveBaySmartCheckResult,
  fetchLiveDriveBayTopology,
  LiveConnectionMode,
  LiveDriveBayTopologyResponse,
  runLiveDriveBayAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface DriveBayTopologyPanelProps {
  disks: DiskDevice[];
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

type BayFilter = 'all' | 'nvme' | 'sata' | 'warn' | 'empty';

function buildPreviewTopology(disks: DiskDevice[], bayCount = 8): LiveDriveBayTopologyResponse {
  const bays = Array.from({ length: bayCount }, (_, idx) => {
    const d = disks[idx] || null;
    return {
      slot: idx + 1,
      serial: d?.serial || null,
      disk: d
        ? {
            devicePath: d.devicePath,
            model: d.model,
            serial: d.serial,
            capacityGb: d.capacityGb,
            interfaceType: d.interfaceType,
            temperatureC: d.temperatureC,
            healthStatus: d.healthStatus,
            poolName: d.poolName,
            isBootDisk: Boolean(d.isBootDisk),
          }
        : null,
      ledLocateActive: false,
    };
  });
  const assignedSerials = new Set(bays.map((b) => b.serial).filter(Boolean));
  const unassignedDisks = disks
    .filter((d) => !assignedSerials.has(d.serial))
    .map((d) => ({
      devicePath: d.devicePath,
      model: d.model,
      serial: d.serial,
      capacityGb: d.capacityGb,
      interfaceType: d.interfaceType,
      temperatureC: d.temperatureC,
      healthStatus: d.healthStatus,
      poolName: d.poolName,
      isBootDisk: Boolean(d.isBootDisk),
    }));
  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    ledctlAvailable: true,
    enclosureCount: 1,
    bayCount,
    chassisName: `ArctisOS ${bayCount}-Bay Hot-Swap Chassis`,
    bays,
    unassignedDisks,
  };
}

export const DriveBayTopologyPanel: React.FC<DriveBayTopologyPanelProps> = ({
  disks,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [topo, setTopo] = useState<LiveDriveBayTopologyResponse>(() => buildPreviewTopology(disks, 8));
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bayFilter, setBayFilter] = useState<BayFilter>('all');
  const [selectedSlot, setSelectedSlot] = useState<number>(() => 1);
  const [smartResults, setSmartResults] = useState<Record<string, DriveBaySmartCheckResult>>({});

  const load = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLiveDriveBayTopology(adminToken);
      setTopo(res);
    } catch {
      // ignore until auth
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void load();
  }, [load]);

  const diskMetaByPath = useMemo(() => {
    const map = new Map<string, DiskDevice>();
    for (const d of disks) map.set(d.devicePath, d);
    return map;
  }, [disks]);

  const occupiedCount = topo.bays.filter((b) => Boolean(b.disk)).length;
  const warnCount = topo.bays.filter(
    (b) => b.disk && (b.disk.healthStatus !== 'PASSED' || b.disk.temperatureC >= 52)
  ).length;
  const healthyCount = occupiedCount - warnCount;
  const ledActiveCount = topo.bays.filter((b) => b.ledLocateActive).length;

  const filteredBays = useMemo(() => {
    return topo.bays.filter((bay) => {
      const d = bay.disk;
      if (bayFilter === 'empty') return !d;
      if (bayFilter === 'nvme') return Boolean(d && d.interfaceType.toUpperCase().includes('NVME'));
      if (bayFilter === 'sata') return Boolean(d && !d.interfaceType.toUpperCase().includes('NVME'));
      if (bayFilter === 'warn') return Boolean(d && (d.healthStatus !== 'PASSED' || d.temperatureC >= 52));
      return true;
    });
  }, [bayFilter, topo.bays]);

  const selectedBay = topo.bays.find((b) => b.slot === selectedSlot) || topo.bays[0] || null;
  const selectedSmart = selectedBay?.disk ? smartResults[selectedBay.disk.devicePath] || null : null;

  const handleBayCountChange = async (bayCount: number) => {
    setBusyKey('chassis');
    try {
      if (!isLive) {
        setTopo(buildPreviewTopology(disks, bayCount));
        if (selectedSlot > bayCount) setSelectedSlot(1);
        onNotify?.(`Gehäuse-Raster auf ${bayCount} Einschübe umgestellt (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveDriveBayAction(adminToken, { action: 'configure_chassis', bayCount });
      setTopo(res.topology);
      if (selectedSlot > bayCount) setSelectedSlot(1);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Einschub-Layout konnte nicht geändert werden.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleLed = async (devicePath: string, enable: boolean) => {
    setBusyKey(`led:${devicePath}`);
    try {
      if (!isLive) {
        setTopo((prev) => ({
          ...prev,
          bays: prev.bays.map((b) =>
            b.disk?.devicePath === devicePath ? { ...b, ledLocateActive: enable } : b
          ),
        }));
        onNotify?.(`Ortung-LED für ${devicePath} ${enable ? 'eingeschaltet (blinkt)' : 'ausgeschaltet'} (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveDriveBayAction(adminToken, {
        action: 'toggle_led',
        devicePath,
        enable,
      });
      setTopo(res.topology);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'LED-Ortung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const readSmartAttrRaw = (disk: DiskDevice | undefined, attrId: number): number => {
    const hit = disk?.smartAttributes?.find((a) => Number(a.id) === attrId);
    const parsed = hit ? Number(String(hit.rawValue).replace(/[^\d]/g, '')) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const handleSmartCheck = async (devicePath: string, runShortTest = false) => {
    setBusyKey(`smart:${devicePath}`);
    try {
      if (!isLive) {
        const refDisk = diskMetaByPath.get(devicePath);
        const passed = refDisk ? refDisk.healthStatus === 'PASSED' : true;
        const wear = refDisk?.nvmeLog?.percentageUsed ?? null;
        const realloc = readSmartAttrRaw(refDisk, 5);
        const pending = readSmartAttrRaw(refDisk, 197);
        const previewRes: DriveBaySmartCheckResult = {
          devicePath,
          checkedAt: new Date().toISOString(),
          smartctlAvailable: true,
          healthPassed: passed,
          temperatureC: refDisk?.temperatureC ?? 36,
          powerOnHours: refDisk?.powerOnHours ?? 4280,
          reallocatedSectors: realloc,
          pendingSectors: pending,
          nvmePercentUsed: wear,
          shortTestStarted: runShortTest,
          summary: runShortTest
            ? `S.M.A.R.T. Kurz-Selbsttest (-t short) für ${devicePath} gestartet (~2 Min.).`
            : `${passed ? 'PASSED' : refDisk?.healthStatus || 'WARNUNG'} · ${refDisk?.temperatureC ?? 36} °C · ${refDisk?.powerOnHours ?? 4280} h${wear !== null ? ` · Wear ${wear}%` : ` · Realloc ${realloc}`}`,
        };
        setSmartResults((prev) => ({ ...prev, [devicePath]: previewRes }));
        onNotify?.(`S.M.A.R.T.-Schnellcheck (${devicePath}): ${previewRes.summary}`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveDriveBayAction(adminToken, {
        action: runShortTest ? 'smart_short_test' : 'smart_quick_check',
        devicePath,
      });
      setTopo(res.topology);
      if (res.smartCheck) {
        setSmartResults((prev) => ({ ...prev, [devicePath]: res.smartCheck! }));
      }
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'S.M.A.R.T.-Schnellcheck fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAssignSlot = async (slot: number, serial: string) => {
    setBusyKey(`assign:${slot}`);
    try {
      if (!isLive) {
        const disk = disks.find((d) => d.serial === serial) || null;
        setTopo((prev) => ({
          ...prev,
          bays: prev.bays.map((b) => {
            if (b.slot === slot) {
              return {
                ...b,
                serial: disk?.serial || null,
                disk: disk
                  ? {
                      devicePath: disk.devicePath,
                      model: disk.model,
                      serial: disk.serial,
                      capacityGb: disk.capacityGb,
                      interfaceType: disk.interfaceType,
                      temperatureC: disk.temperatureC,
                      healthStatus: disk.healthStatus,
                      poolName: disk.poolName,
                      isBootDisk: Boolean(disk.isBootDisk),
                    }
                  : null,
              };
            }
            if (serial && b.serial === serial) {
              return { ...b, serial: null, disk: null, ledLocateActive: false };
            }
            return b;
          }),
        }));
        onNotify?.(serial ? `Laufwerk ${serial} Einschub #${slot} zugewiesen.` : `Einschub #${slot} freigegeben.`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveDriveBayAction(adminToken, { action: 'assign_slot', slot, serial });
      setTopo(res.topology);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Slot-Zuweisung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-5">
      <DualViewStudioBanner
        title="Laufwerks-Slots, Backplane & LED-Ortung Studio"
        subtitle="Interaktiver Hot-Swap-Einschubplan, ledctl SES/SGPIO-Ortung & S.M.A.R.T.-Schnellcheck."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-drive-bay-topology.txt"
        buildReportText={() =>
          [
            `ArctisOS Laufwerks-Slot-Plan (${topo.chassisName})`,
            `Belegt: ${occupiedCount}/${topo.bayCount} · Gesund: ${healthyCount} · Warnungen: ${warnCount} · Locate-LEDs: ${ledActiveCount}`,
            ...topo.bays.map(
              (b) =>
                `  Slot ${b.slot}: ${b.disk ? `${b.disk.devicePath} · ${b.disk.model} · ${b.disk.serial} · ${b.disk.temperatureC} °C · ${b.disk.healthStatus}` : 'Leer'}`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'Belegte Einschübe', value: `${occupiedCount} / ${topo.bayCount}`, sublabel: topo.chassisName },
          { label: 'Gesunde Laufwerke', value: `${healthyCount}`, sublabel: `${warnCount} Auffälligkeiten`, tone: warnCount > 0 ? 'warn' : 'ok' },
          { label: 'Locate-LEDs aktiv', value: `${ledActiveCount}`, sublabel: topo.ledctlAvailable ? 'SES/SGPIO bereit' : 'Software-Plan' },
          { label: 'Nicht zugeordnet', value: `${topo.unassignedDisks.length}`, sublabel: 'Freie Blockgeräte' },
        ]}
        templates={[
          {
            id: 'bay-filter-warn',
            title: 'Auffällige Slots isolieren',
            description: 'Filtert den Einschubplan sofort auf Laufwerke mit SMART-Warnung oder >= 52 °C.',
            actionLabel: 'Warn-Filter aktivieren',
            onApply: () => {
              setBayFilter('warn');
              onNotify?.('Slot-Ansicht auf auffällige oder warme Laufwerke gefiltert.');
            },
          },
          {
            id: 'bay-8-chassis',
            title: '8-Bay Standard-Backplane',
            description: 'Wechselt das Einschubraster auf klassische 8-Bay Home-/Pro-NAS-Gehäuse.',
            actionLabel: '8-Bay Raster setzen',
            onApply: () => void handleBayCountChange(8),
          },
          {
            id: 'bay-12-chassis',
            title: '12-Bay Rack-Chassis',
            description: 'Erweitert die Ansicht für 2U/4U-Rackserver mit 12 Hot-Swap-Schächten.',
            actionLabel: '12-Bay Raster setzen',
            onApply: () => void handleBayCountChange(12),
          },
        ]}
        expertChecks={[
          {
            id: 'bay-ledctl',
            title: 'Backplane Locate-LED direkt testen',
            description: 'Lässt die Einschub-LED des gewählten Laufwerks per ledmon/ledctl blinken.',
            command: 'ledctl locate=/dev/sda',
          },
          {
            id: 'bay-lsblk',
            title: 'HCTL-Port & Seriennummern abgleichen',
            description: 'Listet physische SATA/SAS/NVMe-Topologie inkl. eindeutiger Seriennummern.',
            command: 'lsblk -o NAME,SERIAL,MODEL,HCTL,TRAN',
          },
          {
            id: 'bay-smart',
            title: 'SMART-Gesundheitsstatus prüfen',
            description: 'Liest den SMART-Gesamtstatus des Laufwerks vor einem Hot-Swap aus.',
            command: 'smartctl -H /dev/sda',
          },
        ]}
      />

      {/* Header & Bay Size Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
            Interaktiver Laufwerks-Slot-Plan, S.M.A.R.T.-Schnellcheck &amp; LED-Ortung
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {topo.chassisName} · {occupiedCount}/{topo.bayCount} belegt · {healthyCount} gesund ·{' '}
            {warnCount > 0 ? `${warnCount} Warnung(en)` : '0 Warnungen'} · {ledActiveCount} LED aktiv ·{' '}
            {topo.ledctlAvailable ? 'ledctl (SES/SGPIO) bereit' : 'Software-Zuordnung aktiv'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
            {[4, 8, 12, 16, 24].map((cnt) => (
              <button
                key={cnt}
                type="button"
                disabled={busyKey === 'chassis'}
                onClick={() => void handleBayCountChange(cnt)}
                className={`px-2 py-1 rounded-md text-xs font-mono tabular-nums transition-colors ${
                  topo.bayCount === cnt
                    ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white font-semibold shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cnt}B
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/10"
            title="Topologie aktualisieren"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-white/[0.07]">
        <div className="inline-flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'all', label: `Alle (${topo.bayCount})` },
              { id: 'nvme', label: 'NVMe' },
              { id: 'sata', label: 'SATA / SAS' },
              { id: 'warn', label: `Warnung (${warnCount})` },
              { id: 'empty', label: `Frei (${topo.bayCount - occupiedCount})` },
            ] as Array<{ id: BayFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setBayFilter(f.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                bayFilter === f.id
                  ? 'bg-[#0067C0] text-white dark:bg-[#0078D4]'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Einschub anklicken für S.M.A.R.T.-Schnellcheck &amp; Slot-Zuordnung
        </span>
      </div>

      {/* Chassis Slot Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {filteredBays.map((bay) => {
          const d = bay.disk;
          const isWarn = Boolean(d && (d.healthStatus !== 'PASSED' || d.temperatureC >= 52));
          const isSelected = selectedBay?.slot === bay.slot;
          const tempPct = d ? Math.min(100, Math.max(12, Math.round(((d.temperatureC - 20) / 50) * 100))) : 0;
          const quickCheck = d ? smartResults[d.devicePath] : null;
          return (
            <div
              key={bay.slot}
              onClick={() => setSelectedSlot(bay.slot)}
              className={`cursor-pointer rounded-lg border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                isSelected
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] ring-1 ring-[#0067C0]/30 dark:ring-[#4CC2FF]/30 bg-[#0067C0]/[0.04]'
                  : bay.ledLocateActive
                  ? 'border-[#0077e6] dark:border-[#4CC2FF] bg-[#0077e6]/[0.06]'
                  : isWarn
                  ? 'border-amber-400/60 dark:border-amber-500/40 bg-amber-500/[0.04]'
                  : 'border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-black hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div>
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>Bay #{String(bay.slot).padStart(2, '0')}</span>
                    {d && (
                      <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        {d.interfaceType}
                      </span>
                    )}
                  </span>
                  {d ? (
                    <span
                      className={
                        d.healthStatus === 'FEHLER'
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : d.healthStatus === 'WARNUNG' || d.temperatureC >= 52
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {d.healthStatus} · {d.temperatureC} °C
                    </span>
                  ) : (
                    <span className="text-slate-400">Frei</span>
                  )}
                </div>

                {d ? (
                  <div className="mt-2 space-y-1.5">
                    <div className="text-xs font-medium text-slate-900 dark:text-white truncate" title={d.model}>
                      {d.model}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {d.devicePath} · {(d.capacityGb / 1000).toFixed(1)} TB
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {d.poolName ? `Pool: ${d.poolName}` : d.isBootDisk ? 'System-Boot' : 'Unzugewiesen'} · SN {d.serial}
                    </div>
                    {/* Compact Thermal Bar */}
                    <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          d.temperatureC >= 55
                            ? 'bg-red-500'
                            : d.temperatureC >= 46
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${tempPct}%` }}
                      />
                    </div>
                    {quickCheck && (
                      <div className="text-[10px] font-mono text-[#0067C0] dark:text-[#4CC2FF] truncate">
                        S.M.A.R.T.: {quickCheck.summary}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 text-xs text-slate-400 dark:text-slate-500">
                    Leerer Hot-Swap-Einschub
                  </div>
                )}
              </div>

              {d && (
                <div className="grid grid-cols-2 gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={busyKey === `smart:${d.devicePath}`}
                    onClick={() => {
                      setSelectedSlot(bay.slot);
                      void handleSmartCheck(d.devicePath, false);
                    }}
                    className="py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/10 disabled:opacity-50"
                  >
                    <Activity className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                    S.M.A.R.T.
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `led:${d.devicePath}`}
                    onClick={() => void handleToggleLed(d.devicePath, !bay.ledLocateActive)}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-50 ${
                      bay.ledLocateActive
                        ? 'bg-[#0077e6] text-white'
                        : 'border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/10'
                    }`}
                  >
                    <Lightbulb className="w-3 h-3" />
                    {bay.ledLocateActive ? 'LED Aus' : 'LED Ortung'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Interactive Bay Detail & S.M.A.R.T. Quick-Check Inspector */}
      {selectedBay && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#050505] p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                  BAY #{String(selectedBay.slot).padStart(2, '0')}
                </span>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {selectedBay.disk ? selectedBay.disk.model : 'Freier Hot-Swap-Einschub'}
                </h4>
              </div>
              {selectedBay.disk ? (
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedBay.disk.devicePath} · {selectedBay.disk.interfaceType} ·{' '}
                  {(selectedBay.disk.capacityGb / 1000).toFixed(2)} TB · SN {selectedBay.disk.serial} ·{' '}
                  {selectedBay.disk.poolName ? `Pool ${selectedBay.disk.poolName}` : selectedBay.disk.isBootDisk ? 'Boot-Laufwerk' : 'Unzugewiesen'}
                </p>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Diesem Einschub ist aktuell kein physisches Laufwerk zugeordnet.
                </p>
              )}
            </div>

            {selectedBay.disk ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyKey === `smart:${selectedBay.disk.devicePath}`}
                  onClick={() => void handleSmartCheck(selectedBay.disk!.devicePath, false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] disabled:opacity-50"
                >
                  <Activity className="w-3.5 h-3.5" />
                  S.M.A.R.T.-Schnellcheck starten
                </button>
                <button
                  type="button"
                  disabled={busyKey === `smart:${selectedBay.disk.devicePath}`}
                  onClick={() => void handleSmartCheck(selectedBay.disk!.devicePath, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/10 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  Kurz-Selbsttest (-t short)
                </button>
                <button
                  type="button"
                  disabled={busyKey === `assign:${selectedBay.slot}`}
                  onClick={() => void handleAssignSlot(selectedBay.slot, '')}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  Slot lösen
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Link2 className="w-3.5 h-3.5 text-slate-400" />
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) void handleAssignSlot(selectedBay.slot, e.target.value);
                  }}
                  className="px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-200"
                >
                  <option value="">Laufwerk diesem Bay zuweisen...</option>
                  {disks.map((d) => (
                    <option key={d.serial} value={d.serial}>
                      {d.devicePath} · {d.model} (SN {d.serial})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {selectedBay.disk && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
              <div className="p-2.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A]">
                <div className="text-[10.5px] text-slate-500">S.M.A.R.T. Status</div>
                <div className="mt-0.5 font-semibold flex items-center gap-1 text-slate-900 dark:text-white">
                  {selectedSmart?.healthPassed === false || selectedBay.disk.healthStatus === 'FEHLER' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  )}
                  <span>{selectedSmart ? (selectedSmart.healthPassed === false ? 'FEHLER' : 'PASSED') : selectedBay.disk.healthStatus}</span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A]">
                <div className="text-[10.5px] text-slate-500 flex items-center gap-1">
                  <Thermometer className="w-3 h-3" /> Temperatur
                </div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {selectedSmart?.temperatureC ?? selectedBay.disk.temperatureC} °C
                </div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A]">
                <div className="text-[10.5px] text-slate-500">Betriebsstunden</div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {(selectedSmart?.powerOnHours ?? diskMetaByPath.get(selectedBay.disk.devicePath)?.powerOnHours ?? 0).toLocaleString('de-DE')} h
                </div>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A]">
                <div className="text-[10.5px] text-slate-500">
                  {selectedBay.disk.interfaceType.toUpperCase().includes('NVME') ? 'NVMe Verschleiß' : 'Realloc / Pending'}
                </div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {selectedBay.disk.interfaceType.toUpperCase().includes('NVME')
                    ? `${selectedSmart?.nvmePercentUsed ?? diskMetaByPath.get(selectedBay.disk.devicePath)?.nvmeLog?.percentageUsed ?? 0} %`
                    : `${selectedSmart?.reallocatedSectors ?? readSmartAttrRaw(diskMetaByPath.get(selectedBay.disk.devicePath), 5)} / ${selectedSmart?.pendingSectors ?? readSmartAttrRaw(diskMetaByPath.get(selectedBay.disk.devicePath), 197)}`}
                </div>
              </div>
            </div>
          )}

          {selectedSmart && (
            <div className="px-3 py-2 rounded-lg border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 bg-[#0067C0]/[0.05] text-xs font-mono text-slate-800 dark:text-slate-200">
              Letzter Schnellcheck ({new Date(selectedSmart.checkedAt).toLocaleTimeString('de-DE')}): {selectedSmart.summary}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
