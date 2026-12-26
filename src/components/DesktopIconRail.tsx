import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, RotateCcw } from 'lucide-react';
import type { NavSectionId } from '../types/nas';
import type { CircleDockGlassPreset } from '../utils/circleDockStore';
import { getArctisGlassTokens } from '../utils/arctisUiTheme';

export interface DesktopIconRailAppItem {
  id: NavSectionId;
  shortLabel: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface DesktopIconRailPosition {
  dockedLeft: boolean;
  xPx: number;
  yPx: number;
}

export const DESKTOP_ICON_RAIL_STORAGE_KEY = 'arctis_desktop_icon_rail_pos_v1';

export const DEFAULT_DESKTOP_ICON_RAIL_POS: DesktopIconRailPosition = {
  dockedLeft: true,
  xPx: 12,
  yPx: 12,
};

export function loadDesktopIconRailPosition(): DesktopIconRailPosition {
  if (typeof window === 'undefined') return { ...DEFAULT_DESKTOP_ICON_RAIL_POS };
  try {
    const raw = window.localStorage.getItem(DESKTOP_ICON_RAIL_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DESKTOP_ICON_RAIL_POS };
    const parsed = JSON.parse(raw) as Partial<DesktopIconRailPosition>;
    if (parsed.dockedLeft !== false) return { ...DEFAULT_DESKTOP_ICON_RAIL_POS };
    return {
      dockedLeft: false,
      xPx: Number.isFinite(Number(parsed.xPx)) ? Math.max(8, Math.round(Number(parsed.xPx))) : 12,
      yPx: Number.isFinite(Number(parsed.yPx)) ? Math.max(8, Math.round(Number(parsed.yPx))) : 12,
    };
  } catch {
    return { ...DEFAULT_DESKTOP_ICON_RAIL_POS };
  }
}

export function saveDesktopIconRailPosition(pos: DesktopIconRailPosition): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DESKTOP_ICON_RAIL_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    // ignore storage quota errors
  }
}

export interface DesktopIconRailProps {
  apps: DesktopIconRailAppItem[];
  glassPreset: CircleDockGlassPreset;
  position: DesktopIconRailPosition;
  onChangePosition: (next: DesktopIconRailPosition) => void;
  onLaunchApp: (id: NavSectionId) => void;
  hidden?: boolean;
}

export const DesktopIconRail: React.FC<DesktopIconRailProps> = ({
  apps,
  glassPreset,
  position,
  onChangePosition,
  onLaunchApp,
  hidden = false,
}) => {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: PointerEvent) => {
      const origin = dragRef.current;
      const parent = railRef.current?.offsetParent as HTMLElement | null;
      if (!origin) return;
      const maxW = Math.max(240, (parent?.clientWidth || window.innerWidth) - 228);
      const maxH = Math.max(120, (parent?.clientHeight || window.innerHeight - 44) - 200);
      const nextX = Math.max(12, Math.min(maxW, Math.round(origin.origX + (e.clientX - origin.startX))));
      const nextY = Math.max(12, Math.min(maxH, Math.round(origin.origY + (e.clientY - origin.startY))));
      onChangePosition({
        dockedLeft: nextX <= 20 && nextY <= 20,
        xPx: nextX,
        yPx: nextY,
      });
    };
    const handleUp = () => {
      setDragging(false);
      dragRef.current = null;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragging, onChangePosition]);

  if (hidden) return null;

  const uiGlass = getArctisGlassTokens(glassPreset);
  const style = {
    panel: uiGlass.panel,
    iconCircle: uiGlass.iconMedallion,
    rowHover: uiGlass.panelRowHover,
    headerBorder: uiGlass.panelDivider,
    text: uiGlass.panelText,
    muted: uiGlass.panelMuted,
  };

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: position.dockedLeft ? 12 : position.xPx,
      origY: position.dockedLeft ? 12 : position.yPx,
    };
    setDragging(true);
  };

  return (
    <nav
      ref={railRef}
      data-testid="desktop-icons-zone"
      data-desktop-icon-style="circle-dock-glass"
      aria-label="Desktop-Anwendungen"
      onClick={(e) => e.stopPropagation()}
      style={
        position.dockedLeft
          ? { left: '12px', top: '12px', bottom: '58px' }
          : {
              left: `clamp(12px, ${position.xPx}px, calc(100% - 228px))`,
              top: `clamp(12px, ${position.yPx}px, calc(100% - 220px))`,
              maxHeight: 'calc(100% - 70px)',
            }
      }
      className={`hidden sm:flex flex-col absolute z-20 w-[214px] rounded-2xl border pointer-events-auto transition-shadow ${style.panel} ${
        dragging ? 'ring-2 ring-[#4CC2FF]/60 z-40' : ''
      }`}
    >
      {/* Draggable Header Strip */}
      <div
        onPointerDown={handleDragStart}
        onDoubleClick={() => onChangePosition({ ...DEFAULT_DESKTOP_ICON_RAIL_POS })}
        title="Ziehen zum Verschieben · Doppelklick dockt links an"
        className={`flex items-center justify-between gap-2 px-3 py-2 border-b shrink-0 cursor-grab active:cursor-grabbing select-none ${style.headerBorder}`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className={`w-3.5 h-3.5 shrink-0 ${style.muted}`} />
          <span className={`text-[11px] font-semibold tracking-tight truncate ${style.text}`}>
            Desktop-Apps
          </span>
        </div>
        {!position.dockedLeft && (
          <button
            type="button"
            onClick={() => onChangePosition({ ...DEFAULT_DESKTOP_ICON_RAIL_POS })}
            title="Icon-Leiste links andocken"
            aria-label="Icon-Leiste links andocken"
            className={`p-1 rounded-md transition-colors ${style.muted} hover:text-[#0067C0] dark:hover:text-[#4CC2FF]`}
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Compact Vertical Monochrome Glass App List (Icon left, label right) */}
      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
        {apps.map((app) => {
          const Icon = app.icon;
          return (
            <button
              key={app.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLaunchApp(app.id);
              }}
              title={app.label}
              className={`group w-full min-h-[38px] flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#4CC2FF] ${style.rowHover}`}
            >
              <span
                className={`w-8 h-8 rounded-full border shrink-0 flex items-center justify-center shadow-sm transition-colors duration-150 ${style.iconCircle}`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span className={`text-[12px] font-medium leading-tight truncate ${style.text}`}>
                {app.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
