import React, { useMemo, useState } from 'react';
import { Keyboard, LayoutGrid, Search, X } from 'lucide-react';
import {
  DESKTOP_SHORTCUT_CATALOG,
  type DesktopShortcutItem,
  type DesktopWorkspaceTilingState,
  type VirtualWorkspaceSlot,
  type WindowTilingPreset,
} from '../utils/workspaceTilingStore';

interface DesktopShortcutHudModalProps {
  open: boolean;
  onClose: () => void;
  workspaceState: DesktopWorkspaceTilingState;
  onSelectWorkspace: (wsId: VirtualWorkspaceSlot['id']) => void;
  onSelectTilingPreset: (preset: WindowTilingPreset) => void;
  onRunShortcut: (item: DesktopShortcutItem) => void;
}

export const DesktopShortcutHudModal: React.FC<DesktopShortcutHudModalProps> = ({
  open,
  onClose,
  workspaceState,
  onSelectWorkspace,
  onSelectTilingPreset,
  onRunShortcut,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'Alle' | DesktopShortcutItem['category']>('Alle');

  const activeWs =
    workspaceState.workspaces.find((w) => w.id === workspaceState.activeWorkspaceId) ||
    workspaceState.workspaces[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DESKTOP_SHORTCUT_CATALOG.filter((item) => {
      if (category !== 'Alle' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keys.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[76] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        data-testid="desktop-shortcut-hud"
        className="arctis-surface-modal w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border overflow-hidden text-slate-900 dark:text-zinc-100"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-900/10 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full flex items-center justify-center border border-slate-900/12 dark:border-white/15 bg-white/75 dark:bg-zinc-900/80 text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
              <Keyboard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">Desktop-Fenster-Tiling, Arbeitsbereiche &amp; Shortcut-HUD</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                Aktiv: {activeWs.label} · Tiling: {activeWs.tilingPreset} · Sofortklick oder Tastenkürzel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Shortcut-HUD schließen"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="arctis-surface-card rounded-xl border p-3.5 space-y-2">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <LayoutGrid className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Virtuelle Arbeitsbereiche (Alt+1 bis Alt+4)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {workspaceState.workspaces.map((ws) => {
                  const isActive = ws.id === workspaceState.activeWorkspaceId;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => onSelectWorkspace(ws.id)}
                      className={`px-2.5 py-2 rounded-lg text-left text-xs border transition-colors ${
                        isActive
                          ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white border-transparent font-semibold'
                          : 'border-slate-900/12 dark:border-white/12 hover:border-[#0067C0] dark:hover:border-[#4CC2FF]'
                      }`}
                    >
                      <div className="truncate">{ws.shortLabel}</div>
                      <div className={`text-[10px] font-mono ${isActive ? 'text-white/80' : 'text-slate-500 dark:text-zinc-400'}`}>
                        {ws.tilingPreset} · {ws.openAppIds.length} Apps
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="arctis-surface-card rounded-xl border p-3.5 space-y-2">
              <div className="text-xs font-bold">Fenster-Tiling-Layout für „{activeWs.label}“</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'full', label: 'Vollbild', keys: 'Alt+M' },
                    { id: 'split-50', label: '50/50 Split', keys: 'Alt+S' },
                    { id: 'split-65', label: '65/35 Fokus', keys: 'Alt+F' },
                    { id: 'quad', label: '2×2 Kacheln', keys: 'Alt+Q' },
                  ] as const
                ).map((preset) => {
                  const isActive = activeWs.tilingPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectTilingPreset(preset.id)}
                      className={`px-2.5 py-2 rounded-lg text-left text-xs border transition-colors ${
                        isActive
                          ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white border-transparent font-semibold'
                          : 'border-slate-900/12 dark:border-white/12 hover:border-[#0067C0] dark:hover:border-[#4CC2FF]'
                      }`}
                    >
                      <div>{preset.label}</div>
                      <div className={`text-[10px] font-mono ${isActive ? 'text-white/80' : 'text-slate-500 dark:text-zinc-400'}`}>
                        {preset.keys}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tastenkürzel oder Studio filtern…"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white/80 dark:bg-black/50 text-xs"
              />
            </div>
            <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-slate-900/5 dark:bg-white/5 border border-slate-900/10 dark:border-white/10">
              {(['Alle', 'Navigation', 'Arbeitsbereiche', 'Tiling', 'v3.24.0 Studios'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] transition-colors ${
                    category === cat
                      ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="arctis-surface-card rounded-xl border divide-y divide-slate-900/10 dark:divide-white/10">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onRunShortcut(item);
                  onClose();
                }}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{item.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">{item.description}</div>
                </div>
                <kbd className="px-2 py-0.5 rounded-md border border-slate-900/15 dark:border-white/15 bg-white/70 dark:bg-zinc-900/80 font-mono text-[11px] shrink-0">
                  {item.keys}
                </kbd>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
