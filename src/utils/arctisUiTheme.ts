import type { CircleDockGlassPreset } from './circleDockStore';

export type ArctisUiDensity = 'standard' | 'compact';

export interface ArctisGlassSurfaceTokens {
  preset: CircleDockGlassPreset;
  isObsidian: boolean;
  /** Top taskbar & mobile navigation bar */
  bar: string;
  /** Floating desktop panels (Icon Rail, Widgets, Status Sidebar, Release Emblem) */
  panel: string;
  /** Popovers & overlays (Main Menu, Command Palette, Notifications, Language, User Menu) */
  popover: string;
  /** Main application window outer shell */
  windowShell: string;
  /** Application window title bar */
  windowHeader: string;
  /** Application window left category sidebar */
  windowSidebar: string;
  /** Application window main scrollable canvas */
  windowMain: string;
  /** Sub-bars inside windows & popovers (Split-View bar, Pinned tabs, Quick filters) */
  subBar: string;
  /** Monochrome glass icon medallion (resting) */
  iconMedallion: string;
  /** Monochrome glass icon medallion (focused/active with Arch Blue accent) */
  iconMedallionActive: string;
  /** Segmented control outer track */
  segmentedTrack: string;
  /** Segmented control active pill/tab (Arch Blue focus accent) */
  segmentedActive: string;
  /** Segmented control inactive option */
  segmentedInactive: string;
  /** Unified taskbar/toolbar ghost button */
  barBtn: string;
  /** Unified taskbar/toolbar active soft button (Arch Blue tint) */
  barBtnActiveSoft: string;
  /** Unified taskbar/toolbar active solid button (Arch Blue) */
  barBtnActiveSolid: string;
  /** Unified primary CTA button (Arch Blue) */
  primaryBtn: string;
  /** Unified secondary glass button */
  secondaryBtn: string;
  /** Row hover highlight inside floating desktop panels */
  panelRowHover: string;
  /** Hairline divider inside floating desktop panels */
  panelDivider: string;
  /** Primary text inside floating desktop panels */
  panelText: string;
  /** Secondary text inside floating desktop panels */
  panelSubText: string;
  /** Muted text inside floating desktop panels */
  panelMuted: string;
  /** Progress track inside floating desktop panels */
  panelTrack: string;
}

const ARCH_BLUE_PRIMARY_BTN =
  'bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] dark:hover:bg-[#1688f5] text-white font-semibold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4CC2FF]';

const ARCH_BLUE_ACTIVE_SOLID =
  'bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold shadow-2xs';

const ARCH_BLUE_ACTIVE_SOFT =
  'bg-[#0067C0]/12 dark:bg-[#4CC2FF]/16 text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/25 dark:border-[#4CC2FF]/30 font-semibold';

export const ARCTIS_GLASS_TOKENS: Record<CircleDockGlassPreset, ArctisGlassSurfaceTokens> = {
  frost: {
    preset: 'frost',
    isObsidian: false,
    bar: 'bg-white/76 dark:bg-zinc-950/76 backdrop-blur-2xl border-slate-900/10 dark:border-white/[0.14] shadow-[0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[0_1px_0_rgba(255,255,255,0.06)]',
    panel:
      'bg-white/74 dark:bg-zinc-950/66 backdrop-blur-2xl border-white/60 dark:border-white/[0.16] shadow-[0_16px_42px_rgba(0,0,0,0.18)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.14)]',
    popover:
      'bg-white/90 dark:bg-zinc-950/88 backdrop-blur-2xl border-slate-900/12 dark:border-white/[0.16] shadow-[0_22px_60px_rgba(0,0,0,0.24)] dark:shadow-[0_26px_70px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.14)]',
    windowShell:
      'bg-white/88 dark:bg-zinc-950/86 backdrop-blur-2xl border-slate-900/14 dark:border-white/[0.15] shadow-[0_24px_64px_-12px_rgba(15,23,42,0.32)] dark:shadow-[0_28px_84px_-8px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.12)]',
    windowHeader:
      'bg-white/78 dark:bg-zinc-950/72 backdrop-blur-xl border-slate-900/10 dark:border-white/[0.11]',
    windowSidebar:
      'bg-slate-100/72 dark:bg-zinc-950/62 backdrop-blur-xl border-slate-900/10 dark:border-white/[0.1]',
    windowMain: 'bg-slate-50/55 dark:bg-black/58',
    subBar: 'bg-white/70 dark:bg-zinc-950/65 backdrop-blur-xl border-slate-900/10 dark:border-white/[0.1]',
    iconMedallion:
      'bg-white/78 dark:bg-zinc-900/80 border border-slate-900/12 dark:border-white/[0.18] text-slate-800 dark:text-zinc-100 shadow-2xs group-hover:border-[#0067C0] dark:group-hover:border-[#4CC2FF] group-hover:text-[#0067C0] dark:group-hover:text-[#4CC2FF]',
    iconMedallionActive:
      'bg-[#0067C0]/14 dark:bg-[#4CC2FF]/18 border border-[#0067C0]/45 dark:border-[#4CC2FF]/50 text-[#0067C0] dark:text-[#4CC2FF] shadow-2xs',
    segmentedTrack:
      'bg-slate-900/[0.06] dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/[0.12]',
    segmentedActive:
      'bg-white dark:bg-white/[0.14] text-[#0067C0] dark:text-[#4CC2FF] font-semibold shadow-2xs border border-slate-900/10 dark:border-[#4CC2FF]/30',
    segmentedInactive:
      'text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white',
    barBtn:
      'text-slate-700 dark:text-zinc-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.09] transition-colors',
    barBtnActiveSoft: ARCH_BLUE_ACTIVE_SOFT,
    barBtnActiveSolid: ARCH_BLUE_ACTIVE_SOLID,
    primaryBtn: ARCH_BLUE_PRIMARY_BTN,
    secondaryBtn:
      'border border-slate-900/12 dark:border-white/[0.15] bg-white/70 dark:bg-white/[0.06] text-slate-800 dark:text-zinc-100 hover:border-[#0067C0]/55 dark:hover:border-[#4CC2FF]/55 hover:bg-white/90 dark:hover:bg-white/[0.12] transition-colors',
    panelRowHover: 'hover:bg-white/55 dark:hover:bg-white/[0.08]',
    panelDivider: 'border-slate-900/10 dark:border-white/[0.1]',
    panelText: 'text-slate-900 dark:text-zinc-100',
    panelSubText: 'text-slate-700 dark:text-zinc-200',
    panelMuted: 'text-slate-500 dark:text-zinc-400',
    panelTrack: 'bg-slate-900/12 dark:bg-white/10',
  },
  crystal: {
    preset: 'crystal',
    isObsidian: false,
    bar: 'bg-sky-50/68 dark:bg-sky-950/48 backdrop-blur-3xl border-sky-900/12 dark:border-sky-300/22 shadow-[0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_1px_0_rgba(125,211,252,0.14)]',
    panel:
      'bg-white/60 dark:bg-sky-950/34 backdrop-blur-3xl border-white/75 dark:border-sky-300/25 shadow-[0_16px_42px_rgba(0,0,0,0.18)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.56),inset_0_1px_0_rgba(255,255,255,0.22)]',
    popover:
      'bg-white/84 dark:bg-[#051829]/86 backdrop-blur-3xl border-sky-900/15 dark:border-sky-300/26 shadow-[0_22px_60px_rgba(2,24,43,0.24)] dark:shadow-[0_26px_70px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(186,230,253,0.2)]',
    windowShell:
      'bg-sky-50/82 dark:bg-[#041321]/82 backdrop-blur-3xl border-sky-900/15 dark:border-sky-300/24 shadow-[0_24px_64px_-12px_rgba(2,24,43,0.3)] dark:shadow-[0_28px_84px_-8px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(186,230,253,0.18)]',
    windowHeader:
      'bg-white/66 dark:bg-sky-950/46 backdrop-blur-2xl border-sky-900/10 dark:border-sky-300/18',
    windowSidebar:
      'bg-sky-100/52 dark:bg-sky-950/38 backdrop-blur-2xl border-sky-900/10 dark:border-sky-300/16',
    windowMain: 'bg-white/46 dark:bg-[#030d17]/58',
    subBar: 'bg-white/62 dark:bg-sky-950/42 backdrop-blur-2xl border-sky-900/10 dark:border-sky-300/18',
    iconMedallion:
      'bg-white/74 dark:bg-sky-950/65 border border-white/80 dark:border-sky-300/28 text-slate-800 dark:text-zinc-100 shadow-2xs group-hover:border-[#0067C0] dark:group-hover:border-[#4CC2FF] group-hover:text-[#0067C0] dark:group-hover:text-[#4CC2FF]',
    iconMedallionActive:
      'bg-[#0067C0]/16 dark:bg-[#4CC2FF]/22 border border-[#0067C0]/50 dark:border-[#4CC2FF]/60 text-[#0067C0] dark:text-[#4CC2FF] shadow-2xs',
    segmentedTrack:
      'bg-sky-950/[0.06] dark:bg-sky-300/[0.08] border border-sky-900/12 dark:border-sky-300/20',
    segmentedActive:
      'bg-white/95 dark:bg-sky-400/18 text-[#0067C0] dark:text-[#4CC2FF] font-semibold shadow-2xs border border-sky-900/10 dark:border-[#4CC2FF]/40',
    segmentedInactive:
      'text-slate-600 dark:text-sky-100/70 hover:text-slate-950 dark:hover:text-white',
    barBtn:
      'text-slate-700 dark:text-sky-50/90 hover:bg-sky-950/[0.06] dark:hover:bg-sky-300/[0.12] transition-colors',
    barBtnActiveSoft: ARCH_BLUE_ACTIVE_SOFT,
    barBtnActiveSolid: ARCH_BLUE_ACTIVE_SOLID,
    primaryBtn: ARCH_BLUE_PRIMARY_BTN,
    secondaryBtn:
      'border border-sky-900/14 dark:border-sky-300/22 bg-white/66 dark:bg-sky-300/[0.07] text-slate-800 dark:text-zinc-100 hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 hover:bg-white/90 dark:hover:bg-sky-300/[0.14] transition-colors',
    panelRowHover: 'hover:bg-white/50 dark:hover:bg-sky-200/[0.1]',
    panelDivider: 'border-slate-900/10 dark:border-sky-300/18',
    panelText: 'text-slate-900 dark:text-zinc-100',
    panelSubText: 'text-slate-700 dark:text-zinc-200',
    panelMuted: 'text-slate-600 dark:text-zinc-300',
    panelTrack: 'bg-slate-900/12 dark:bg-sky-200/14',
  },
  obsidian: {
    preset: 'obsidian',
    isObsidian: true,
    bar: 'bg-slate-100/90 dark:bg-black/92 backdrop-blur-2xl border-slate-900/14 dark:border-white/[0.14] shadow-[0_1px_0_rgba(255,255,255,0.4)] dark:shadow-[0_1px_0_rgba(255,255,255,0.08)]',
    panel:
      'bg-slate-950/88 dark:bg-black/86 backdrop-blur-2xl border-slate-700/65 dark:border-white/[0.15] shadow-[0_18px_48px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.1)]',
    popover:
      'bg-white/96 dark:bg-[#050507]/96 backdrop-blur-2xl border-slate-900/16 dark:border-white/[0.16] shadow-[0_24px_64px_rgba(0,0,0,0.34)] dark:shadow-[0_28px_80px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.1)]',
    windowShell:
      'bg-slate-50/95 dark:bg-[#040406]/96 backdrop-blur-2xl border-slate-900/16 dark:border-white/[0.14] shadow-[0_26px_70px_-10px_rgba(15,23,42,0.36)] dark:shadow-[0_32px_90px_-8px_rgba(0,0,0,0.96),inset_0_1px_0_rgba(255,255,255,0.09)]',
    windowHeader:
      'bg-white/92 dark:bg-[#060608]/94 backdrop-blur-xl border-slate-900/12 dark:border-white/[0.11]',
    windowSidebar:
      'bg-slate-100/92 dark:bg-[#050507]/92 backdrop-blur-xl border-slate-900/12 dark:border-white/[0.1]',
    windowMain: 'bg-slate-50/85 dark:bg-black/92',
    subBar: 'bg-white/88 dark:bg-[#070709]/92 backdrop-blur-xl border-slate-900/12 dark:border-white/[0.11]',
    iconMedallion:
      'bg-zinc-900/92 border border-white/[0.16] text-zinc-100 shadow-2xs group-hover:border-[#4CC2FF] group-hover:text-[#4CC2FF]',
    iconMedallionActive:
      'bg-[#0067C0]/20 dark:bg-[#4CC2FF]/18 border border-[#0067C0]/55 dark:border-[#4CC2FF]/55 text-[#0067C0] dark:text-[#4CC2FF] shadow-2xs',
    segmentedTrack:
      'bg-slate-900/[0.08] dark:bg-white/[0.06] border border-slate-900/14 dark:border-white/[0.13]',
    segmentedActive:
      'bg-white dark:bg-white/[0.12] text-[#0067C0] dark:text-[#4CC2FF] font-semibold shadow-2xs border border-slate-900/12 dark:border-[#4CC2FF]/35',
    segmentedInactive:
      'text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white',
    barBtn:
      'text-slate-700 dark:text-zinc-200 hover:bg-slate-900/[0.07] dark:hover:bg-white/[0.09] transition-colors',
    barBtnActiveSoft: ARCH_BLUE_ACTIVE_SOFT,
    barBtnActiveSolid: ARCH_BLUE_ACTIVE_SOLID,
    primaryBtn: ARCH_BLUE_PRIMARY_BTN,
    secondaryBtn:
      'border border-slate-900/15 dark:border-white/[0.15] bg-white/85 dark:bg-white/[0.05] text-slate-800 dark:text-zinc-100 hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 hover:bg-white dark:hover:bg-white/[0.12] transition-colors',
    panelRowHover: 'hover:bg-white/[0.08]',
    panelDivider: 'border-white/[0.1]',
    panelText: 'text-zinc-100',
    panelSubText: 'text-zinc-200',
    panelMuted: 'text-zinc-400',
    panelTrack: 'bg-white/12',
  },
};

export function getArctisGlassTokens(preset: CircleDockGlassPreset | undefined): ArctisGlassSurfaceTokens {
  if (preset === 'crystal') return ARCTIS_GLASS_TOKENS.crystal;
  if (preset === 'obsidian') return ARCTIS_GLASS_TOKENS.obsidian;
  return ARCTIS_GLASS_TOKENS.frost;
}

/**
 * Monochrome icon badge for light/dark-aware chrome (Top Taskbar, Window Title, Main Menu, Search)
 * so every app icon matches the Desktop Icon Rail aesthetic while respecting light/dark contrast.
 */
export function getUnifiedChromeIconBadgeClass(
  preset: CircleDockGlassPreset | undefined,
  active = false
): string {
  if (active) {
    return 'bg-[#0067C0]/14 dark:bg-[#4CC2FF]/18 border border-[#0067C0]/45 dark:border-[#4CC2FF]/50 text-[#0067C0] dark:text-[#4CC2FF] shadow-2xs';
  }
  if (preset === 'crystal') {
    return 'bg-white/76 dark:bg-sky-950/65 border border-sky-900/14 dark:border-sky-300/26 text-slate-800 dark:text-zinc-100 shadow-2xs group-hover:border-[#0067C0] dark:group-hover:border-[#4CC2FF] group-hover:text-[#0067C0] dark:group-hover:text-[#4CC2FF]';
  }
  if (preset === 'obsidian') {
    return 'bg-slate-100 dark:bg-zinc-900/92 border border-slate-900/16 dark:border-white/[0.16] text-slate-800 dark:text-zinc-100 shadow-2xs group-hover:border-[#0067C0] dark:group-hover:border-[#4CC2FF] group-hover:text-[#0067C0] dark:group-hover:text-[#4CC2FF]';
  }
  return 'bg-white/82 dark:bg-zinc-900/80 border border-slate-900/12 dark:border-white/[0.18] text-slate-800 dark:text-zinc-100 shadow-2xs group-hover:border-[#0067C0] dark:group-hover:border-[#4CC2FF] group-hover:text-[#0067C0] dark:group-hover:text-[#4CC2FF]';
}

export function applyArctisGlassPresetToDocument(preset: CircleDockGlassPreset): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.arctisGlass = preset;
}

export function applyArctisDensityToDocument(compact: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('arctis-compact', compact);
  document.documentElement.dataset.arctisDensity = compact ? 'compact' : 'standard';
}
