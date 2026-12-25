import React, { useEffect, useState } from 'react';
import { useLiveArrayState } from './LiveHostPendingCard';
import {
  Check,
  Eye,
  EyeOff,
  History,
  Layers,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { NavSectionId } from '../types/nas';
import {
  AutoFilterRecommendationItem,
  fetchLiveAutoFilterRecommendations,
  LiveConnectionMode,
  WorkspaceProfileId,
} from '../utils/liveHostClient';

export interface WorkspaceAppSummary {
  id: NavSectionId;
  label: string;
  shortLabel: string;
  group: string;
}

export interface WorkspaceProfileSpec {
  id: WorkspaceProfileId;
  label: string;
  shortLabel: string;
  description: string;
  sections: NavSectionId[] | null; // null => all sections
}

export const WORKSPACE_PROFILES: WorkspaceProfileSpec[] = [
  {
    id: 'all',
    label: 'Alle Module (Vollansicht)',
    shortLabel: 'Alle',
    description: 'Zeigt sämtliche freigegebenen NAS-Apps und Fachmodule ohne Vorfilter.',
    sections: null,
  },
  {
    id: 'consolidated',
    label: 'Konsolidierter Kern-Modus (9 Haupt-Cockpits)',
    shortLabel: '9 Cockpits',
    description: 'Bündelt alle Module in 9 aufgeräumten Haupt-Cockpits (Dashboard, Speicher, Freigaben, Backups, Netzwerk, Virt, Betrieb, Sicherheit, Updates).',
    sections: ['dashboard', 'storage', 'shares', 'backups', 'network', 'virtualization', 'operations', 'security', 'updates'],
  },
  {
    id: 'daily',
    label: 'Fokus: Täglicher Betrieb',
    shortLabel: 'Alltag',
    description: 'Reduziert die Oberfläche auf Dashboard, Dateien, Freigaben, Speicher, Backups, Sicherheit, Container & Updates.',
    sections: ['dashboard', 'files', 'shares', 'storage', 'backups', 'security', 'docker', 'updates', 'terminal'],
  },
  {
    id: 'storage',
    label: 'Speicher & ZFS-Engineer',
    shortLabel: 'Speicher',
    description: 'Fokus auf Speicherpools, ZFS/Btrfs-Datasets, SMART-Diagnose, Snapshots, Backups & Sensoren.',
    sections: ['dashboard', 'storage', 'smartctl', 'snapshots', 'backups', 'shares', 'sensors', 'terminal'],
  },
  {
    id: 'virtualization',
    label: 'Container, K3s & KVM',
    shortLabel: 'Virt & GPU',
    description: 'Fokus auf Docker, K3s, KVM/QEMU, IOMMU/VFIO-Passthrough, Gast-Agenten & Netzwerk.',
    sections: ['dashboard', 'docker', 'virtualization', 'network', 'storage', 'sensors', 'terminal'],
  },
  {
    id: 'maintenance',
    label: 'Boot, Updates & Recovery',
    shortLabel: 'Wartung',
    description: 'Fokus auf Pacman-Updates, Boot-Environments, Sicherheit & Config-Rollback, Rescue-ISO, PXE, Betrieb & Notfall-Terminal.',
    sections: ['dashboard', 'updates', 'security', 'snapshots', 'isobuilder', 'pxe', 'operations', 'system', 'terminal'],
  },
];

interface WorkspaceManagerModalProps {
  open: boolean;
  onClose: () => void;
  allPermittedApps: WorkspaceAppSummary[];
  workspaceProfile: WorkspaceProfileId;
  onChangeWorkspaceProfile: (profile: WorkspaceProfileId) => void;
  hiddenSections: NavSectionId[];
  onToggleHiddenSection: (id: NavSectionId) => void;
  onApplyHiddenSections?: (ids: NavSectionId[]) => void;
  onResetHiddenSections: () => void;
  pinnedFavorites: NavSectionId[];
  onToggleFavorite: (id: NavSectionId) => void;
  recentSections: NavSectionId[];
  onJumpToSection: (id: NavSectionId) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
}

const PREVIEW_AUTO_FILTER: AutoFilterRecommendationItem[] = [
  { sectionId: 'print-scan', label: 'Drucker- & Scanner-Hub', detected: false, reason: 'Kein CUPS/SANE-Dienst erkannt' },
  { sectionId: 'caldav', label: 'CalDAV / CardDAV', detected: false, reason: 'Kein Radicale-Dienst eingerichtet' },
  { sectionId: 'family-budget', label: 'Familienbudget', detected: false, reason: 'Kein Budget-Datensatz vorhanden' },
  { sectionId: 'pxe', label: 'PXE Netboot Server', detected: false, reason: 'Kein /srv/tftp Verzeichnis vorhanden' },
];

export const WorkspaceManagerModal: React.FC<WorkspaceManagerModalProps> = ({
  open,
  onClose,
  allPermittedApps,
  workspaceProfile,
  onChangeWorkspaceProfile,
  hiddenSections,
  onToggleHiddenSection,
  onApplyHiddenSections,
  onResetHiddenSections,
  pinnedFavorites,
  onToggleFavorite,
  recentSections,
  onJumpToSection,
  connectionMode = 'preview',
  adminToken = null,
}) => {
  const [autoChecks, setAutoChecks] = useLiveArrayState<AutoFilterRecommendationItem>(connectionMode === 'live-host', PREVIEW_AUTO_FILTER);
  const [loadingAuto, setLoadingAuto] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (connectionMode !== 'live-host' || !adminToken) {
      setAutoChecks(PREVIEW_AUTO_FILTER);
      return;
    }
    let cancelled = false;
    setLoadingAuto(true);
    fetchLiveAutoFilterRecommendations(adminToken)
      .then((res) => {
        if (!cancelled && Array.isArray(res.checks)) setAutoChecks(res.checks);
      })
      .catch(() => {
        // fallback gracefully
      })
      .finally(() => {
        if (!cancelled) setLoadingAuto(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const activeProfileSpec =
    WORKSPACE_PROFILES.find((p) => p.id === workspaceProfile) ?? WORKSPACE_PROFILES[0];

  const recentApps = recentSections
    .map((id) => allPermittedApps.find((a) => a.id === id))
    .filter((a): a is WorkspaceAppSummary => Boolean(a));

  const unusedRecommendedIds = autoChecks
    .filter((c) => !c.detected && allPermittedApps.some((a) => a.id === c.sectionId))
    .map((c) => c.sectionId as NavSectionId);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 truncate">
                Arbeitsbereiche, Modul-Sichtbarkeit &amp; Schnellzugriff
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Halte über 110 Module übersichtlich: Fokus-Profil wählen, ungenutzte Apps ausblenden und Favoriten verwalten (über Strg+K bleibt immer alles erreichbar).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 1. Workspace Focus Profiles */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Arbeitsbereich-Profile (Fokus-Modi)
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Aktiv: {activeProfileSpec.label}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {WORKSPACE_PROFILES.map((profile) => {
                const selected = profile.id === workspaceProfile;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => onChangeWorkspaceProfile(profile.id)}
                    className={`text-left p-3.5 rounded-xl border transition-colors ${
                      selected
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/6 dark:bg-[#4CC2FF]/10'
                        : 'border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/[0.2]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {profile.shortLabel}
                      </span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-snug">
                      {profile.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Recent History */}
          {recentApps.length > 0 && (
            <section className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                Zuletzt besucht
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {recentApps.map((app) => (
                  <button
                    key={`recent-${app.id}`}
                    type="button"
                    onClick={() => {
                      onJumpToSection(app.id);
                      onClose();
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:border-[#0067C0] dark:hover:border-[#4CC2FF] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors whitespace-nowrap"
                  >
                    {app.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* 3. Individual Module Visibility & Pinning */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Einzelne Module ein- / ausblenden &amp; Favoriten anheften
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {hiddenSections.length} Modul(e) manuell ausgeblendet · {pinnedFavorites.length} Favorit(en) angeheftet
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onApplyHiddenSections && unusedRecommendedIds.length > 0 && (
                  <button
                    type="button"
                    disabled={loadingAuto}
                    onClick={() => {
                      const merged = Array.from(new Set([...hiddenSections, ...unusedRecommendedIds])).filter(
                        (id) => id !== 'dashboard'
                      );
                      onApplyHiddenSections(merged);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white whitespace-nowrap disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Host-Auto-Filter ({unusedRecommendedIds.length} ungenutzte ausblenden)
                  </button>
                )}
                {hiddenSections.length > 0 && (
                  <button
                    type="button"
                    onClick={onResetHiddenSections}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Alle einblenden
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {allPermittedApps.map((app) => {
                const isDashboard = app.id === 'dashboard';
                const isManuallyHidden = hiddenSections.includes(app.id);
                const inProfile =
                  !activeProfileSpec.sections || activeProfileSpec.sections.includes(app.id);
                const isPinned = pinnedFavorites.includes(app.id);
                const effectivelyVisible = !isManuallyHidden && inProfile;

                return (
                  <div
                    key={app.id}
                    className={`px-3 py-2.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                      effectivelyVisible
                        ? 'border-slate-200 dark:border-white/[0.09] bg-white dark:bg-white/[0.02]'
                        : 'border-slate-200/70 dark:border-white/[0.05] bg-slate-50/80 dark:bg-white/[0.01] opacity-65'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToSection(app.id);
                        onClose();
                      }}
                      className="min-w-0 text-left flex-1"
                    >
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {app.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {app.group}
                        {!inProfile ? ' · nicht im Fokus-Profil' : ''}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(app.id)}
                        title={isPinned ? 'Aus Favoriten lösen' : 'Als Favorit anheften'}
                        className={`p-1.5 rounded-md transition-colors ${
                          isPinned
                            ? 'text-amber-500 bg-amber-500/10'
                            : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        disabled={isDashboard}
                        onClick={() => onToggleHiddenSection(app.id)}
                        title={
                          isDashboard
                            ? 'Dashboard bleibt immer sichtbar'
                            : isManuallyHidden
                            ? 'Modul wieder einblenden'
                            : 'Modul aus Seitenleiste ausblenden'
                        }
                        className={`p-1.5 rounded-md transition-colors disabled:opacity-35 ${
                          isManuallyHidden
                            ? 'text-slate-400 bg-slate-200/70 dark:bg-white/[0.08]'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        {isManuallyHidden ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Einstellungen werden automatisch lokal und im Live-Host-Profil gespeichert.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white whitespace-nowrap"
          >
            Fertig
          </button>
        </div>
      </div>
    </div>
  );
};
