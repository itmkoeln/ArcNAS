import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Container,
  Eye,
  EyeOff,
  Globe,
  GripHorizontal,
  HardDrive,
  Maximize2,
  Minimize2,
  RotateCcw,
  Thermometer,
  Zap,
} from 'lucide-react';
import type { NasState, NavSectionId } from '../types/nas';
import type {
  DesktopWidgetId,
  DesktopWidgetsStoreState,
} from '../utils/desktopWidgetsStore';
import { createDefaultDesktopWidgetsState } from '../utils/desktopWidgetsStore';
import { buildDriveWearPredictions, calculatePowerCostEstimate } from '../utils/powerBurninLabEngine';

interface DesktopGlassWidgetsProps {
  nasState: NasState;
  widgetsState: DesktopWidgetsStoreState;
  onChangeState: (next: DesktopWidgetsStoreState) => void;
  onNavigateSection: (section: NavSectionId) => void;
  onTriggerEvent: (eventName: string) => void;
}

const WIDGET_META: Record<
  DesktopWidgetId,
  { title: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }
> = {
  'storage-health': {
    title: 'Speicher & Pools',
    subtitle: 'ZFS / Btrfs Live-Status',
    icon: HardDrive,
  },
  'power-thermals': {
    title: 'Energie & Thermik',
    subtitle: 'Watt, Stromkosten & °C',
    icon: Zap,
  },
  'ops-ingress': {
    title: 'Container & Ingress',
    subtitle: 'Docker, Proxy & ACME',
    icon: Container,
  },
  'systemd-pulse': {
    title: 'Systemd & Journald',
    subtitle: 'Host-Puls & Dienste',
    icon: Activity,
  },
};

export const DesktopGlassWidgets: React.FC<DesktopGlassWidgetsProps> = ({
  nasState,
  widgetsState,
  onChangeState,
  onNavigateSection,
  onTriggerEvent,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draggingId, setDraggingId] = useState<DesktopWidgetId | null>(null);
  const dragOriginRef = useRef<{
    id: DesktopWidgetId;
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
  } | null>(null);

  const metrics = useMemo(() => {
    const pools = nasState.pools || [];
    const totalGb = pools.reduce((acc, p) => acc + (p.totalGb || 0), 0);
    const usedGb = pools.reduce((acc, p) => acc + (p.usedGb || 0), 0);
    const usedPct = totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0;
    const drives = buildDriveWearPredictions(nasState);
    const power = calculatePowerCostEstimate(drives, 0.34, 20);
    const hottestC = drives.reduce((m, d) => Math.max(m, d.tempC), 32);
    const runningContainers = (nasState.dockerContainers || []).filter((c) => c.status === 'running').length;
    const totalContainers = (nasState.dockerContainers || []).length;
    const cpuPct = Math.round(nasState.liveTelemetry?.cpuUsagePct ?? 14);
    const memPct = Math.round(nasState.liveTelemetry?.memoryUsedPct ?? 38);
    return {
      poolCount: pools.length,
      usedPct,
      usedTb: (usedGb / 1024).toFixed(1),
      totalTb: (totalGb / 1024).toFixed(1),
      watts: power.avgWattsWithSpindown,
      eurMonth: power.eurPerMonth,
      hottestC,
      runningContainers,
      totalContainers,
      cpuPct,
      memPct,
    };
  }, [nasState]);

  const glassSurfaceClass =
    widgetsState.glassPreset === 'crystal'
      ? 'bg-white/[0.11] border-white/30 shadow-[0_14px_38px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.28)]'
      : widgetsState.glassPreset === 'obsidian'
        ? 'bg-black/70 border-white/15 shadow-[0_14px_38px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.1)]'
        : 'bg-white/[0.07] border-white/20 shadow-[0_14px_38px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.18)]';

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    id: DesktopWidgetId,
    xPct: number,
    yPct: number
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDraggingId(id);
    dragOriginRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: xPct,
      origYPct: yPct,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragOriginRef.current;
    const host = containerRef.current;
    if (!drag || !host) return;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dxPct = ((e.clientX - drag.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startY) / rect.height) * 100;
    const nextX = Math.max(2, Math.min(76, Number((drag.origXPct + dxPct).toFixed(1))));
    const nextY = Math.max(6, Math.min(74, Number((drag.origYPct + dyPct).toFixed(1))));
    onChangeState({
      ...widgetsState,
      widgets: widgetsState.widgets.map((w) =>
        w.id === drag.id ? { ...w, xPct: nextX, yPct: nextY } : w
      ),
      updatedAtIso: new Date().toISOString(),
    });
  };

  const handlePointerUp = () => {
    setDraggingId(null);
    dragOriginRef.current = null;
  };

  const toggleCompact = (id: DesktopWidgetId) => {
    onChangeState({
      ...widgetsState,
      widgets: widgetsState.widgets.map((w) => (w.id === id ? { ...w, compact: !w.compact } : w)),
      updatedAtIso: new Date().toISOString(),
    });
  };

  const toggleVisible = (id: DesktopWidgetId) => {
    onChangeState({
      ...widgetsState,
      widgets: widgetsState.widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)),
      updatedAtIso: new Date().toISOString(),
    });
  };

  const resetLayout = () => {
    const def = createDefaultDesktopWidgetsState();
    onChangeState({
      ...def,
      glassPreset: widgetsState.glassPreset,
      pinnedSplitTabs: widgetsState.pinnedSplitTabs,
    });
  };

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none"
      aria-label="ArctisOS Desktop Milchglas-Widgets"
    >
      {/* Compact Widget Control Strip (top-left) */}
      <div className="pointer-events-auto absolute top-3 left-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/15 bg-black/55 px-2.5 py-1.5 backdrop-blur-xl text-[11px] text-neutral-200">
        <button
          type="button"
          onClick={() =>
            onChangeState({
              ...widgetsState,
              enabled: !widgetsState.enabled,
              updatedAtIso: new Date().toISOString(),
            })
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 font-medium text-white hover:bg-white/[0.12] transition-colors"
          title="Desktop-Widgets ein- oder ausblenden"
        >
          {widgetsState.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span>Widgets</span>
        </button>

        {widgetsState.enabled && (
          <>
            {widgetsState.widgets.map((w) => {
              const meta = WIDGET_META[w.id];
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => toggleVisible(w.id)}
                  className={`rounded-lg border px-2 py-1 transition-colors ${
                    w.visible
                      ? 'border-white/25 bg-white/[0.12] text-white'
                      : 'border-white/10 bg-transparent text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  {meta.title.split(' ')[0]}
                </button>
              );
            })}
            <button
              type="button"
              onClick={resetLayout}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-neutral-400 hover:text-white hover:border-white/25 transition-colors"
              title="Widget-Positionen zurücksetzen"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </>
        )}
      </div>

      {/* Draggable Frosted-Glass Telemetry Cards */}
      {widgetsState.enabled &&
        widgetsState.widgets
          .filter((w) => w.visible)
          .map((widget) => {
            const meta = WIDGET_META[widget.id];
            const Icon = meta.icon;
            const isDragging = draggingId === widget.id;

            return (
              <div
                key={widget.id}
                style={{ left: `${widget.xPct}%`, top: `${widget.yPct}%` }}
                className={`pointer-events-auto absolute w-64 rounded-2xl border backdrop-blur-2xl transition-shadow ${glassSurfaceClass} ${
                  isDragging ? 'ring-2 ring-white/50 z-30' : 'z-20'
                }`}
              >
                {/* Drag Handle Header */}
                <div
                  onPointerDown={(e) => handlePointerDown(e, widget.id, widget.xPct, widget.yPct)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2 cursor-grab active:cursor-grabbing"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GripHorizontal className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
                    <Icon className="h-3.5 w-3.5 text-white shrink-0" />
                    <div className="truncate">
                      <p className="text-[11px] font-semibold text-white truncate">{meta.title}</p>
                      {!widget.compact && (
                        <p className="text-[10px] text-neutral-400 truncate">{meta.subtitle}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => toggleCompact(widget.id)}
                      className="rounded p-1 text-neutral-400 hover:bg-white/10 hover:text-white"
                      title={widget.compact ? 'Aufklappen' : 'Kompakt'}
                    >
                      {widget.compact ? (
                        <Maximize2 className="h-3 w-3" />
                      ) : (
                        <Minimize2 className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Widget Telemetry Body */}
                <div className="px-3 py-2.5 text-xs text-neutral-200">
                  {widget.id === 'storage-health' && (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between font-mono">
                        <span className="text-lg font-bold text-white tabular-nums">{metrics.usedPct}%</span>
                        <span className="text-[11px] text-neutral-400 tabular-nums">
                          {metrics.usedTb} / {metrics.totalTb} TB · {metrics.poolCount} Pools
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-white/85 transition-all"
                          style={{ width: `${Math.min(100, metrics.usedPct)}%` }}
                        />
                      </div>
                      {!widget.compact && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onNavigateSection('storage')}
                            className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-white hover:bg-white/[0.14]"
                          >
                            Pools öffnen
                          </button>
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-protocol-s3-studio')}
                            className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-neutral-200 hover:bg-white/[0.14]"
                          >
                            SMB / S3
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {widget.id === 'power-thermals' && (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between font-mono">
                        <span className="text-lg font-bold text-white tabular-nums">{metrics.watts} W</span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-neutral-300 tabular-nums">
                          <Thermometer className="h-3 w-3" /> {metrics.hottestC}°C · {metrics.eurMonth.toFixed(1)} €/Mon
                        </span>
                      </div>
                      {!widget.compact && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-power-burnin-lab')}
                            className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-white hover:bg-white/[0.14]"
                          >
                            Energie & Burn-In
                          </button>
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-thermal-ups-guard')}
                            className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-neutral-200 hover:bg-white/[0.14]"
                          >
                            Lüfter & USV
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {widget.id === 'ops-ingress' && (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between font-mono">
                        <span className="text-lg font-bold text-white tabular-nums">
                          {metrics.runningContainers}/{metrics.totalContainers}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-neutral-300">
                          <Globe className="h-3 w-3" /> Container & ACME
                        </span>
                      </div>
                      {!widget.compact && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-proxy-acme-studio')}
                            className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-white hover:bg-white/[0.14]"
                          >
                            Proxy & TLS
                          </button>
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-rbac-sftp-manager')}
                            className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-neutral-200 hover:bg-white/[0.14]"
                          >
                            RBAC & SFTP
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {widget.id === 'systemd-pulse' && (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between font-mono">
                        <span className="text-lg font-bold text-white tabular-nums">CPU {metrics.cpuPct}%</span>
                        <span className="text-[11px] text-neutral-300 tabular-nums">RAM {metrics.memPct}%</span>
                      </div>
                      {!widget.compact && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-boot-journal-analyzer')}
                            className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-white hover:bg-white/[0.14]"
                          >
                            Boot & Journald
                          </button>
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-sre-command-center')}
                            className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-neutral-200 hover:bg-white/[0.14]"
                          >
                            SRE-Cockpit
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
    </div>
  );
};
