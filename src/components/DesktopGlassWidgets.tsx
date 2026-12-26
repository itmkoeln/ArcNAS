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
import { getArctisGlassTokens } from '../utils/arctisUiTheme';

interface DesktopGlassWidgetsProps {
  nasState: NasState;
  widgetsState: DesktopWidgetsStoreState;
  onChangeState: (next: DesktopWidgetsStoreState) => void;
  onNavigateSection: (section: NavSectionId) => void;
  onTriggerEvent: (eventName: string) => void;
  /** Number of left-side desktop icon columns to reserve so widgets never overlap desktop icons */
  iconColumnCount?: number;
  /** Reserve space for the compact left vertical glass icon rail */
  reserveLeftIconRail?: boolean;
  /** Reserve space for the right-side Circle Dock & collapsible system status column */
  reserveRightSidebar?: boolean;
  /** Optional callback to also reset other desktop zones (Circle Dock & Icon Rail) */
  onResetAllDesktopLayout?: () => void;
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
  iconColumnCount = 1,
  reserveLeftIconRail = true,
  reserveRightSidebar = false,
  onResetAllDesktopLayout,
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

  const uiGlass = getArctisGlassTokens(widgetsState.glassPreset);
  const isObsidian = uiGlass.isObsidian;

  const glassSurfaceClass = uiGlass.panel;
  const primaryTextClass = uiGlass.panelText;
  const mutedTextClass = uiGlass.panelMuted;
  const dividerBorderClass = uiGlass.panelDivider;
  const actionBtnClass = isObsidian
    ? 'border-white/15 bg-white/[0.06] text-zinc-100 hover:border-[#4CC2FF]/60 hover:bg-white/[0.12]'
    : 'border-slate-900/12 dark:border-white/15 bg-black/[0.04] dark:bg-white/[0.06] text-slate-800 dark:text-zinc-100 hover:border-[#0067C0]/55 dark:hover:border-[#4CC2FF]/60 hover:bg-black/[0.08] dark:hover:bg-white/[0.12]';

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
    const cardWidthPct = Math.min(82, (264 / rect.width) * 100);
    const maxXPct = Math.max(2, Number((100 - cardWidthPct).toFixed(1)));
    const nextX = Math.max(1, Math.min(maxXPct, Number((drag.origXPct + dxPct).toFixed(1))));
    const nextY = Math.max(8, Math.min(74, Number((drag.origYPct + dyPct).toFixed(1))));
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
    onResetAllDesktopLayout?.();
  };

  const leftZoneClass = !reserveLeftIconRail
    ? 'left-3'
    : iconColumnCount <= 1
      ? 'left-3 sm:left-[240px]'
      : iconColumnCount === 2
        ? 'left-3 sm:left-[260px]'
        : 'left-3 sm:left-[324px]';

  const rightZoneClass = reserveRightSidebar ? 'right-3 lg:right-[368px] xl:right-[400px]' : 'right-3';

  return (
    <div
      ref={containerRef}
      data-testid="desktop-widgets-zone"
      className={`pointer-events-none absolute inset-y-0 ${leftZoneClass} ${rightZoneClass} z-20 overflow-hidden select-none`}
      aria-label="ArctisOS Desktop Milchglas-Widgets"
    >
      {/* Compact Widget Control Strip (anchored top-left of the dedicated Widget Zone, strictly clear of Icon Rail & Circle Dock) */}
      <div
        className={`pointer-events-auto absolute top-3 left-0 flex flex-wrap items-center gap-1.5 rounded-xl border px-2.5 py-1.5 backdrop-blur-2xl text-[11px] shadow-lg ${glassSurfaceClass}`}
      >
        <button
          type="button"
          onClick={() =>
            onChangeState({
              ...widgetsState,
              enabled: !widgetsState.enabled,
              updatedAtIso: new Date().toISOString(),
            })
          }
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-medium transition-colors ${actionBtnClass}`}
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
                      ? isObsidian
                        ? 'border-[#4CC2FF]/45 bg-[#4CC2FF]/16 text-[#4CC2FF] font-semibold'
                        : 'border-[#0067C0]/35 dark:border-[#4CC2FF]/45 bg-[#0067C0]/12 dark:bg-[#4CC2FF]/16 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                      : isObsidian
                        ? 'border-white/10 bg-transparent text-zinc-500 hover:text-zinc-200'
                        : 'border-slate-900/10 dark:border-white/10 bg-transparent text-slate-500 dark:text-zinc-500 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {meta.title.split(' ')[0]}
                </button>
              );
            })}
            <button
              type="button"
              onClick={resetLayout}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 transition-colors ${
                isObsidian
                  ? 'border-white/12 text-zinc-300 hover:text-white hover:border-white/28'
                  : 'border-slate-900/12 dark:border-white/12 text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white hover:border-slate-900/25 dark:hover:border-white/25'
              }`}
              title="Widget-Raster und Desktop-Zonen zurücksetzen"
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
                style={{
                  left: `min(${widget.xPct}%, max(0px, calc(100% - 264px)))`,
                  top: `max(60px, ${widget.yPct}%)`,
                }}
                className={`pointer-events-auto absolute w-64 rounded-2xl border backdrop-blur-2xl transition-shadow ${glassSurfaceClass} ${
                  isDragging ? 'ring-2 ring-white/50 z-40' : 'z-20'
                }`}
              >
                {/* Drag Handle Header */}
                <div
                  onPointerDown={(e) => handlePointerDown(e, widget.id, widget.xPct, widget.yPct)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  className={`flex items-center justify-between gap-2 border-b ${dividerBorderClass} px-3 py-2 cursor-grab active:cursor-grabbing`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GripHorizontal className={`h-3.5 w-3.5 shrink-0 ${mutedTextClass}`} />
                    <Icon className={`h-3.5 w-3.5 shrink-0 ${primaryTextClass}`} />
                    <div className="truncate">
                      <p className={`text-[11px] font-semibold truncate ${primaryTextClass}`}>{meta.title}</p>
                      {!widget.compact && (
                        <p className={`text-[10px] truncate ${mutedTextClass}`}>{meta.subtitle}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => toggleCompact(widget.id)}
                      className={`rounded p-1 transition-colors ${
                        isObsidian
                          ? 'text-zinc-400 hover:bg-white/10 hover:text-white'
                          : 'text-slate-500 dark:text-zinc-400 hover:bg-black/8 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white'
                      }`}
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
                <div className={`px-3 py-2.5 text-xs ${isObsidian ? 'text-zinc-200' : 'text-slate-700 dark:text-zinc-200'}`}>
                  {widget.id === 'storage-health' && (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between font-mono">
                        <span className={`text-lg font-bold tabular-nums ${primaryTextClass}`}>{metrics.usedPct}%</span>
                        <span className={`text-[11px] tabular-nums ${mutedTextClass}`}>
                          {metrics.usedTb} / {metrics.totalTb} TB · {metrics.poolCount} Pools
                        </span>
                      </div>
                      <div className={`h-1.5 w-full overflow-hidden rounded-full ${uiGlass.panelTrack}`}>
                        <div
                          className="h-full rounded-full transition-all bg-[#0067C0] dark:bg-[#4CC2FF]"
                          style={{ width: `${Math.min(100, metrics.usedPct)}%` }}
                        />
                      </div>
                      {!widget.compact && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onNavigateSection('storage')}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${actionBtnClass}`}
                          >
                            Pools öffnen
                          </button>
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-protocol-s3-studio')}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${actionBtnClass}`}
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
                        <span className={`text-lg font-bold tabular-nums ${primaryTextClass}`}>{metrics.watts} W</span>
                        <span className={`inline-flex items-center gap-1 text-[11px] tabular-nums ${mutedTextClass}`}>
                          <Thermometer className="h-3 w-3" /> {metrics.hottestC}°C · {metrics.eurMonth.toFixed(1)} €/Mon
                        </span>
                      </div>
                      {!widget.compact && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-power-burnin-lab')}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${actionBtnClass}`}
                          >
                            Energie &amp; Burn-In
                          </button>
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-thermal-ups-guard')}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${actionBtnClass}`}
                          >
                            Lüfter &amp; USV
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {widget.id === 'ops-ingress' && (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between font-mono">
                        <span className={`text-lg font-bold tabular-nums ${primaryTextClass}`}>
                          {metrics.runningContainers}/{metrics.totalContainers}
                        </span>
                        <span className={`inline-flex items-center gap-1 text-[11px] ${mutedTextClass}`}>
                          <Globe className="h-3 w-3" /> Container &amp; ACME
                        </span>
                      </div>
                      {!widget.compact && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-proxy-acme-studio')}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${actionBtnClass}`}
                          >
                            Proxy &amp; TLS
                          </button>
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-rbac-sftp-manager')}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${actionBtnClass}`}
                          >
                            RBAC &amp; SFTP
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {widget.id === 'systemd-pulse' && (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between font-mono">
                        <span className={`text-lg font-bold tabular-nums ${primaryTextClass}`}>CPU {metrics.cpuPct}%</span>
                        <span className={`text-[11px] tabular-nums ${mutedTextClass}`}>RAM {metrics.memPct}%</span>
                      </div>
                      {!widget.compact && (
                        <div className="flex gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-boot-journal-analyzer')}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${actionBtnClass}`}
                          >
                            Boot &amp; Journald
                          </button>
                          <button
                            type="button"
                            onClick={() => onTriggerEvent('arctis:open-sre-command-center')}
                            className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors ${actionBtnClass}`}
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
