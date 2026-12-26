import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  ArrowLeft,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Compass,
  CornerUpRight,
  Cpu,
  Disc,
  FileCheck2,
  FolderKanban,
  FolderOpen,
  Gauge,
  GitBranch,
  GitCompareArrows,
  HardDrive,
  History,
  Layers,
  LifeBuoy,
  Minimize2,
  Move,
  Network,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Server,
  Settings2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Terminal,
  Wifi,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  CIRCLE_DOCK_DEFAULT_X_PCT,
  CIRCLE_DOCK_DEFAULT_Y_PCT,
  CIRCLE_DOCK_SUBRINGS,
  clampDockCoord,
  computeCircleDockHudMetrics,
  cycleCircleDockGlassPreset,
  openCircleDockSubRing,
  resolveCircleDockItems,
  rotateCircleDock,
  toggleCircleDockFavorite,
  toggleFirstRunDockStep,
  type CircleDockGlassPreset,
  type CircleDockIconKey,
  type CircleDockItem,
  type CircleDockMode,
  type CircleDockState,
} from '../utils/circleDockStore';
import { DASHBOARD_FAVORITE_CATALOG } from '../utils/dashboardFavoritesStore';

export interface DesktopCircleDockProps {
  dockState: CircleDockState;
  nasState?: NasState;
  onChangeState: (next: CircleDockState) => void;
  onLaunchItem: (item: CircleDockItem, options?: { openInSplit?: boolean }) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  liveSynced?: boolean;
  onManualSync?: () => void;
}

const RING_RADIUS_PX = 126;

const GLASS_PRESET_STYLES: Record<
  CircleDockGlassPreset,
  { label: string; halo: string; hub: string; bar: string }
> = {
  frost: {
    label: 'Milchglas',
    halo: 'bg-white/50 dark:bg-zinc-950/38 backdrop-blur-2xl border-white/55 dark:border-white/[0.16]',
    hub: 'bg-white/78 dark:bg-zinc-950/72 backdrop-blur-2xl border-white/65 dark:border-white/[0.20]',
    bar: 'bg-white/72 dark:bg-zinc-950/62 backdrop-blur-2xl border-white/55 dark:border-white/[0.16]',
  },
  crystal: {
    label: 'Kristall',
    halo: 'bg-white/30 dark:bg-sky-950/24 backdrop-blur-3xl border-white/70 dark:border-sky-300/25',
    hub: 'bg-white/62 dark:bg-zinc-950/56 backdrop-blur-3xl border-white/75 dark:border-sky-300/30',
    bar: 'bg-white/58 dark:bg-zinc-950/50 backdrop-blur-3xl border-white/70 dark:border-sky-300/25',
  },
  obsidian: {
    label: 'Obsidian',
    halo: 'bg-slate-900/72 dark:bg-black/78 backdrop-blur-2xl border-slate-700/60 dark:border-white/[0.14]',
    hub: 'bg-slate-950/88 dark:bg-black/92 backdrop-blur-2xl border-slate-700/70 dark:border-white/[0.18]',
    bar: 'bg-slate-950/86 dark:bg-black/88 backdrop-blur-2xl border-slate-700/65 dark:border-white/[0.16]',
  },
};

function renderDockIcon(iconKey: CircleDockIconKey, className = 'w-5 h-5') {
  switch (iconKey) {
    case 'storage':
      return <HardDrive className={className} />;
    case 'users':
    case 'shares':
      return <Share2 className={className} />;
    case 'backup':
      return <Archive className={className} />;
    case 'shield':
      return <ShieldCheck className={className} />;
    case 'calculator':
      return <Calculator className={className} />;
    case 'iso':
      return <Disc className={className} />;
    case 'sre':
      return <Compass className={className} />;
    case 'files':
      return <FolderOpen className={className} />;
    case 'terminal':
      return <Terminal className={className} />;
    case 'snapshots':
      return <Layers className={className} />;
    case 'network':
      return <Network className={className} />;
    case 'docker':
      return <Server className={className} />;
    case 'sensors':
      return <Cpu className={className} />;
    case 'updates':
      return <RefreshCw className={className} />;
    case 'system':
      return <Settings2 className={className} />;
    case 'vault':
      return <FileCheck2 className={className} />;
    case 'sla':
      return <Activity className={className} />;
    case 'dr':
      return <LifeBuoy className={className} />;
    case 'diff':
      return <GitCompareArrows className={className} />;
    case 'fleet':
      return <Network className={className} />;
    case 'folder':
      return <FolderKanban className={className} />;
    case 'split':
      return <Columns2 className={className} />;
    case 'tree':
      return <GitBranch className={className} />;
    case 'cve':
      return <ShieldAlert className={className} />;
    case 'wireguard':
      return <Wifi className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

export const DesktopCircleDock: React.FC<DesktopCircleDockProps> = ({
  dockState,
  nasState,
  onChangeState,
  onLaunchItem,
  onNotify,
  liveSynced = false,
  onManualSync,
}) => {
  const [hoveredItem, setHoveredItem] = useState<CircleDockItem | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showFavoritesEditor, setShowFavoritesEditor] = useState(false);
  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
    moved: boolean;
  } | null>(null);

  const items = useMemo(() => resolveCircleDockItems(dockState), [dockState]);
  const hud = useMemo(() => computeCircleDockHudMetrics(nasState), [nasState]);
  const activeSubRing = useMemo(
    () =>
      dockState.mode === 'stacks' && dockState.activeSubRingId
        ? CIRCLE_DOCK_SUBRINGS.find((r) => r.id === dockState.activeSubRingId) || null
        : null,
    [dockState.mode, dockState.activeSubRingId]
  );

  const glassStyle = GLASS_PRESET_STYLES[dockState.glassPreset || 'frost'];
  const isObsidian = dockState.glassPreset === 'obsidian';

  const stepAngleDeg = useMemo(
    () => (items.length > 0 ? Math.round(360 / items.length) : 45),
    [items.length]
  );

  const firstRunDoneCount = dockState.firstRunCompletedSteps.length;

  useEffect(() => {
    if (!isDragging) return;
    const handlePointerMove = (e: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin || typeof window === 'undefined') return;
      const dx = e.clientX - origin.startX;
      const dy = e.clientY - origin.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        origin.moved = true;
      }
      const nextXPct = clampDockCoord(
        origin.origXPct + (dx / Math.max(320, window.innerWidth)) * 100,
        12,
        90,
        origin.origXPct
      );
      const nextYPct = clampDockCoord(
        origin.origYPct + (dy / Math.max(320, window.innerHeight)) * 100,
        16,
        84,
        origin.origYPct
      );
      onChangeState({
        ...dockState,
        xPct: nextXPct,
        yPct: nextYPct,
      });
    };

    const handlePointerUp = () => {
      setIsDragging(false);
      dragOriginRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isDragging, dockState, onChangeState]);

  if (!dockState.visible) return null;

  const handleHubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-no-drag="true"]')) return;
    e.preventDefault();
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origXPct: dockState.xPct,
      origYPct: dockState.yPct,
      moved: false,
    };
    setIsDragging(true);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const direction = e.deltaY > 0 ? 1 : -1;
    onChangeState(rotateCircleDock(dockState, direction * stepAngleDeg));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onChangeState(rotateCircleDock(dockState, stepAngleDeg));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onChangeState(rotateCircleDock(dockState, -stepAngleDeg));
    } else if (e.key === 'Escape' && activeSubRing) {
      e.preventDefault();
      onChangeState(openCircleDockSubRing(dockState, null));
    }
  };

  const setMode = (mode: CircleDockMode) => {
    setShowFavoritesEditor(false);
    onChangeState({
      ...dockState,
      mode,
      activeSubRingId: mode === 'stacks' ? dockState.activeSubRingId : null,
      collapsed: false,
    });
  };

  const handleItemClick = (item: CircleDockItem, evt: React.MouseEvent<HTMLButtonElement>) => {
    if (item.kind === 'stack-folder' && item.subRingId) {
      setHoveredItem(null);
      onChangeState(openCircleDockSubRing(dockState, item.subRingId));
      return;
    }
    if (dockState.mode === 'first-run' && !dockState.firstRunCompletedSteps.includes(item.id)) {
      onChangeState(toggleFirstRunDockStep(dockState, item.id));
    }
    onLaunchItem(item, { openInSplit: evt.shiftKey });
  };

  const modeLabel =
    dockState.mode === 'first-run'
      ? `Erst-Start (${firstRunDoneCount}/${items.length})`
      : dockState.mode === 'favorites'
      ? 'Favoriten'
      : dockState.mode === 'stacks'
      ? activeSubRing
        ? activeSubRing.shortLabel
        : 'Unter-Ringe'
      : 'Verlauf';

  // Telemetry arc geometry for SVG Live-HUD ring (3 concentric thin arcs around the center hub)
  const renderHudArc = (radius: number, pct: number, strokeClass: string, startAngleDeg: number) => {
    const circ = 2 * Math.PI * radius;
    const maxSpan = circ * 0.29;
    const filled = Math.max(4, (Math.min(100, Math.max(0, pct)) / 100) * maxSpan);
    return (
      <circle
        cx="172"
        cy="172"
        r={radius}
        fill="none"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray={`${filled} ${circ}`}
        transform={`rotate(${startAngleDeg} 172 172)`}
        className={`${strokeClass} transition-all duration-500 motion-reduce:transition-none`}
      />
    );
  };

  // Collapsed Compact Live-Telemetry-HUD Orb on Desktop
  if (dockState.collapsed) {
    return (
      <div
        data-circle-dock="collapsed"
        style={{
          left: `clamp(148px, ${dockState.xPct}%, calc(100vw - 156px))`,
          top: `clamp(72px, ${dockState.yPct}%, calc(100vh - 34px))`,
          transform: 'translate(-50%, -50%)',
        }}
        onPointerDown={handleHubPointerDown}
        className="fixed z-30 select-none touch-none"
      >
        <div
          className={`flex items-center gap-2.5 px-3.5 py-2 rounded-full border shadow-[0_18px_48px_rgba(0,0,0,0.42)] cursor-grab active:cursor-grabbing ${glassStyle.bar}`}
        >
          <button
            type="button"
            data-no-drag="true"
            onClick={() => onChangeState({ ...dockState, collapsed: false })}
            className={`flex items-center gap-2 text-xs font-medium hover:opacity-85 transition-opacity whitespace-nowrap ${
              isObsidian ? 'text-white' : 'text-slate-900 dark:text-white'
            }`}
            title="Circle Dock 2.0 öffnen (Alt+C)"
          >
            <Compass className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>Circle Dock</span>
            {dockState.hudEnabled ? (
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  isObsidian ? 'text-zinc-300' : 'text-slate-600 dark:text-zinc-300'
                }`}
              >
                CPU {hud.cpuPct}% · RAM {hud.ramPct}% · Pool {hud.poolPct}% · {hud.maxTempC}°C
              </span>
            ) : (
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                · {modeLabel}
              </span>
            )}
          </button>
          <button
            type="button"
            data-no-drag="true"
            onClick={() => onChangeState({ ...dockState, visible: false })}
            aria-label="Circle Dock ausblenden"
            className="p-1 rounded-full text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-circle-dock="expanded"
      data-circle-dock-hud={dockState.hudEnabled ? 'on' : 'off'}
      data-circle-dock-glass={dockState.glassPreset}
      tabIndex={0}
      role="region"
      aria-label="ArctisOS Desktop Circle Dock 2.0 Live-HUD"
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
      style={{
        left: `clamp(192px, ${dockState.xPct}%, calc(100vw - 196px))`,
        top: `clamp(244px, ${dockState.yPct}%, calc(100vh - 208px))`,
        transform: 'translate(-50%, -50%)',
      }}
      className="fixed z-30 select-none focus:outline-none"
    >
      <div className="relative flex flex-col items-center">
        {/* Outer Frosted Glass Circular Ring */}
        <div className="relative w-[344px] h-[344px] flex items-center justify-center">
          {/* Translucent Milchglas / Kristall / Obsidian Halo Backing */}
          <div
            aria-hidden="true"
            className={`absolute inset-2 rounded-full border shadow-[0_28px_72px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.42)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.74),inset_0_1px_0_rgba(255,255,255,0.14)] pointer-events-none transition-colors duration-300 ${glassStyle.halo}`}
          />

          {/* Compact Live-Telemetry-HUD SVG Arc Ring (CPU / RAM / Pool) */}
          {dockState.hudEnabled && (
            <svg
              aria-hidden="true"
              viewBox="0 0 344 344"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <circle
                cx="172"
                cy="172"
                r="82"
                fill="none"
                strokeWidth="3.5"
                className="stroke-slate-400/20 dark:stroke-white/[0.08]"
              />
              {renderHudArc(82, hud.cpuPct, 'stroke-[#0067C0] dark:stroke-[#4CC2FF]', -145)}
              {renderHudArc(82, hud.ramPct, 'stroke-emerald-500 dark:stroke-emerald-400', -25)}
              {renderHudArc(
                82,
                hud.poolPct,
                hud.poolPct >= 85
                  ? 'stroke-rose-500 dark:stroke-rose-400'
                  : 'stroke-amber-500 dark:stroke-amber-400',
                95
              )}
            </svg>
          )}

          {/* Inner Orbital Track Guide */}
          <div
            aria-hidden="true"
            className="absolute inset-[46px] rounded-full border border-dashed border-slate-400/35 dark:border-white/[0.14] pointer-events-none"
          />

          {/* Rotating Orbital Ring */}
          <div
            style={{ transform: `rotate(${dockState.rotationDeg}deg)` }}
            className="absolute inset-0 transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          >
            {items.map((item, idx) => {
              const angleRad = (idx / Math.max(1, items.length)) * 2 * Math.PI - Math.PI / 2;
              const x = Math.round(Math.cos(angleRad) * RING_RADIUS_PX);
              const y = Math.round(Math.sin(angleRad) * RING_RADIUS_PX);
              const isHovered = hoveredItem?.id === item.id;
              const isFolder = item.kind === 'stack-folder';

              return (
                <div
                  key={`${dockState.mode}-${dockState.activeSubRingId || 'root'}-${item.id}`}
                  style={{
                    left: `calc(50% + ${x}px)`,
                    top: `calc(50% + ${y}px)`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute"
                >
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredItem(item)}
                    onMouseLeave={() => setHoveredItem((cur) => (cur?.id === item.id ? null : cur))}
                    onFocus={() => setHoveredItem(item)}
                    onClick={(e) => handleItemClick(item, e)}
                    title={`${item.label} — ${item.description}${
                      isFolder ? '' : ' (Shift+Klick für Split-View)'
                    }`}
                    style={{ transform: `rotate(${-dockState.rotationDeg}deg)` }}
                    className={`group relative w-14 h-14 rounded-full flex flex-col items-center justify-center transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none border shadow-lg backdrop-blur-xl ${
                      isHovered
                        ? 'scale-110 bg-white/95 dark:bg-zinc-900/92 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                        : isObsidian
                        ? 'bg-zinc-900/85 border-white/[0.16] text-zinc-100 hover:bg-zinc-800/90'
                        : 'bg-white/78 dark:bg-zinc-950/68 border-white/60 dark:border-white/[0.18] text-slate-800 dark:text-zinc-100 hover:bg-white/92 dark:hover:bg-zinc-900/86'
                    }`}
                  >
                    {renderDockIcon(item.iconKey, 'w-5 h-5')}
                    <span className="text-[9px] font-medium leading-none mt-1 max-w-[48px] truncate">
                      {item.shortLabel}
                    </span>

                    {/* Sub-Ring Stack Indicator */}
                    {isFolder && (
                      <span
                        aria-label="Unter-Ring"
                        className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#0067C0] dark:bg-[#0078D4] text-white text-[8px] font-mono font-bold flex items-center justify-center shadow"
                      >
                        +
                      </span>
                    )}

                    {/* First-Run Completed Check */}
                    {item.kind === 'first-run' && item.completed && (
                      <span
                        aria-label="Erledigt"
                        className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow"
                      >
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}

                    {/* Recent Ledger Visit Count */}
                    {item.kind === 'recent' && typeof item.hits === 'number' && item.hits > 1 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-slate-900/85 dark:bg-white/90 text-white dark:text-black text-[9px] font-mono tabular-nums font-semibold flex items-center justify-center">
                        {item.hits > 99 ? '99' : item.hits}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Center Frosted Glass Hub (Drag Handle + Compact Live-Telemetry-HUD Readout) */}
          <div
            onPointerDown={handleHubPointerDown}
            onDoubleClick={() =>
              onChangeState({
                ...dockState,
                xPct: CIRCLE_DOCK_DEFAULT_X_PCT,
                yPct: CIRCLE_DOCK_DEFAULT_Y_PCT,
                rotationDeg: 0,
              })
            }
            title="Ziehen zum Verschieben · Doppelklick zentriert · Mausrad dreht den Ring"
            className={`relative z-10 w-[144px] h-[144px] rounded-full border shadow-[0_14px_38px_rgba(0,0,0,0.35)] flex flex-col items-center justify-center text-center px-3 touch-none transition-colors ${
              glassStyle.hub
            } ${
              isDragging
                ? 'cursor-grabbing ring-2 ring-[#0067C0]/50 dark:ring-[#4CC2FF]/50'
                : 'cursor-grab'
            }`}
          >
            {activeSubRing ? (
              <button
                type="button"
                data-no-drag="true"
                onClick={() => onChangeState(openCircleDockSubRing(dockState, null))}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline mb-0.5"
              >
                <ArrowLeft className="w-2.5 h-2.5" />
                <span>Zurück</span>
              </button>
            ) : (
              <div
                className={`flex items-center gap-1 text-[10px] font-mono tracking-wide ${
                  isObsidian ? 'text-zinc-400' : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                <Move className="w-2.5 h-2.5" />
                <span>{modeLabel}</span>
              </div>
            )}

            {hoveredItem ? (
              <>
                <div
                  className={`mt-0.5 text-xs font-semibold leading-tight line-clamp-2 ${
                    isObsidian ? 'text-white' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {hoveredItem.label}
                </div>
                <div
                  className={`mt-0.5 text-[10px] leading-tight line-clamp-2 ${
                    isObsidian ? 'text-zinc-300' : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {hoveredItem.description}
                </div>
              </>
            ) : dockState.hudEnabled ? (
              <>
                <div
                  className={`mt-0.5 text-[11px] font-semibold leading-tight ${
                    isObsidian ? 'text-white' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {activeSubRing ? activeSubRing.label : 'Live-HUD'}
                </div>
                <div className="mt-1 grid grid-cols-2 gap-x-2.5 gap-y-0.5 text-[10px] font-mono tabular-nums">
                  <span className="text-[#0067C0] dark:text-[#4CC2FF]">CPU {hud.cpuPct}%</span>
                  <span className="text-emerald-600 dark:text-emerald-400">RAM {hud.ramPct}%</span>
                  <span className="text-amber-600 dark:text-amber-400">Pool {hud.poolPct}%</span>
                  <span className={isObsidian ? 'text-zinc-300' : 'text-slate-600 dark:text-zinc-300'}>
                    {hud.maxTempC}°C
                  </span>
                </div>
              </>
            ) : (
              <>
                <div
                  className={`mt-1 text-xs font-semibold leading-tight ${
                    isObsidian ? 'text-white' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {activeSubRing ? activeSubRing.label : 'Circle Dock'}
                </div>
                <div
                  className={`mt-0.5 text-[10px] font-mono tabular-nums ${
                    isObsidian ? 'text-zinc-400' : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  Mausrad · {dockState.rotationDeg}°
                </div>
              </>
            )}

            {/* Subtle Hub Quick Actions */}
            <div className="mt-1.5 flex items-center gap-0.5">
              <button
                type="button"
                data-no-drag="true"
                onClick={() => onChangeState(rotateCircleDock(dockState, -stepAngleDeg))}
                aria-label="Ring gegen den Uhrzeigersinn drehen"
                className={`p-1 rounded-full transition-colors ${
                  isObsidian
                    ? 'text-zinc-300 hover:bg-white/12'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/12'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
              </button>
              <button
                type="button"
                data-no-drag="true"
                onClick={() => onChangeState({ ...dockState, hudEnabled: !dockState.hudEnabled })}
                aria-label="Live-Telemetrie-HUD umschalten"
                title={dockState.hudEnabled ? 'Live-HUD ausblenden' : 'Live-HUD anzeigen'}
                className={`p-1 rounded-full transition-colors ${
                  dockState.hudEnabled
                    ? 'text-[#0067C0] dark:text-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15'
                    : isObsidian
                    ? 'text-zinc-400 hover:bg-white/12'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/12'
                }`}
              >
                <Gauge className="w-3 h-3" />
              </button>
              <button
                type="button"
                data-no-drag="true"
                onClick={() => onChangeState({ ...dockState, collapsed: true })}
                aria-label="Circle Dock einklappen"
                className={`p-1 rounded-full transition-colors ${
                  isObsidian
                    ? 'text-zinc-300 hover:bg-white/12'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/12'
                }`}
              >
                <Minimize2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                data-no-drag="true"
                onClick={() => onChangeState(rotateCircleDock(dockState, stepAngleDeg))}
                aria-label="Ring im Uhrzeigersinn drehen"
                className={`p-1 rounded-full transition-colors ${
                  isObsidian
                    ? 'text-zinc-300 hover:bg-white/12'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/12'
                }`}
              >
                <RotateCw className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Frosted Glass Mode Switcher, Glass Preset & Spin Control Bar */}
        <div
          className={`mt-2 flex items-center gap-1 px-2 py-1.5 rounded-full border shadow-[0_14px_34px_rgba(0,0,0,0.38)] ${glassStyle.bar}`}
        >
          <button
            type="button"
            onClick={() => onChangeState(rotateCircleDock(dockState, -stepAngleDeg))}
            aria-label="Links drehen"
            className={`p-1.5 rounded-full transition-colors ${
              isObsidian
                ? 'text-zinc-300 hover:bg-white/10'
                : 'text-slate-700 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          {(
            [
              ['first-run', 'Start', Sparkles],
              ['recent', 'Verlauf', History],
              ['stacks', 'Ringe', FolderKanban],
              ['favorites', 'Favoriten', Star],
            ] as const
          ).map(([modeKey, label, Icon]) => {
            const active = dockState.mode === modeKey;
            return (
              <button
                key={modeKey}
                type="button"
                onClick={() => setMode(modeKey)}
                title={modeKey === 'first-run' ? 'Erst-Start-Checkliste' : label}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0067C0] text-white dark:bg-[#0078D4] shadow-sm'
                    : isObsidian
                    ? 'text-zinc-300 hover:bg-white/10'
                    : 'text-slate-700 dark:text-zinc-300 hover:bg-black/6 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              const next = cycleCircleDockGlassPreset(dockState);
              onChangeState(next);
              onNotify?.(
                `Circle Dock Glas-Stil: ${GLASS_PRESET_STYLES[next.glassPreset].label}`,
                'info'
              );
            }}
            aria-label="Glas-Stil wechseln"
            title={`Glas-Stil wechseln (aktuell: ${glassStyle.label})`}
            className={`px-2 py-1 rounded-full text-[10px] font-mono transition-colors whitespace-nowrap shrink-0 ${
              isObsidian
                ? 'text-zinc-300 hover:bg-white/10'
                : 'text-slate-700 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            {glassStyle.label}
          </button>

          {dockState.mode === 'favorites' && (
            <button
              type="button"
              onClick={() => setShowFavoritesEditor((prev) => !prev)}
              aria-label="Ring-Favoriten anpassen"
              title="Ring-Favoriten anpassen"
              className={`p-1.5 rounded-full transition-colors ${
                showFavoritesEditor
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-black'
                  : isObsidian
                  ? 'text-zinc-300 hover:bg-white/10'
                  : 'text-slate-700 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/10'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
            </button>
          )}

          {onManualSync && (
            <button
              type="button"
              onClick={onManualSync}
              title={
                liveSynced
                  ? 'Mit Arch-Backend synchronisiert (erneut laden)'
                  : 'Lokal gespeichert'
              }
              aria-label="Backend synchronisieren"
              className={`p-1.5 rounded-full transition-colors ${
                isObsidian
                  ? 'text-zinc-300 hover:bg-white/10'
                  : 'text-slate-700 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/10'
              }`}
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onChangeState({
                ...dockState,
                xPct: CIRCLE_DOCK_DEFAULT_X_PCT,
                yPct: CIRCLE_DOCK_DEFAULT_Y_PCT,
                rotationDeg: 0,
              })
            }
            aria-label="Circle Dock oben rechts andocken"
            title="Oben rechts andocken (Standardposition)"
            className={`p-1.5 rounded-full transition-colors ${
              isObsidian
                ? 'text-zinc-300 hover:bg-white/10'
                : 'text-slate-700 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            <CornerUpRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onChangeState(rotateCircleDock(dockState, stepAngleDeg))}
            aria-label="Rechts drehen"
            className={`p-1.5 rounded-full transition-colors ${
              isObsidian
                ? 'text-zinc-300 hover:bg-white/10'
                : 'text-slate-700 dark:text-zinc-300 hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Optional Frosted Favorites Editor Popover */}
        {showFavoritesEditor && (
          <div className="mt-2 w-[316px] max-h-[220px] overflow-y-auto p-3 rounded-2xl bg-white/90 dark:bg-zinc-950/88 backdrop-blur-2xl border border-white/60 dark:border-white/[0.16] shadow-2xl">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-semibold text-slate-900 dark:text-white">
                Ring-Favoriten auswählen ({dockState.favoriteIds.length}/10)
              </span>
              <button
                type="button"
                onClick={() => setShowFavoritesEditor(false)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DASHBOARD_FAVORITE_CATALOG.slice(0, 18).map((fav) => {
                const pinned = dockState.favoriteIds.includes(fav.id);
                return (
                  <button
                    key={fav.id}
                    type="button"
                    onClick={() => {
                      onChangeState(toggleCircleDockFavorite(dockState, fav.id));
                      onNotify?.(
                        pinned
                          ? `„${fav.label}“ vom Circle Dock entfernt.`
                          : `„${fav.label}“ an das Circle Dock angeheftet.`,
                        'info'
                      );
                    }}
                    className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-[11px] text-left transition-colors border ${
                      pinned
                        ? 'bg-[#0067C0]/12 border-[#0067C0]/40 text-[#0067C0] dark:bg-[#4CC2FF]/15 dark:border-[#4CC2FF]/40 dark:text-[#4CC2FF] font-medium'
                        : 'bg-white/60 dark:bg-white/[0.04] border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="truncate">{fav.label}</span>
                    {pinned && <Check className="w-3 h-3 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
