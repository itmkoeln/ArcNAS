import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  HardDrive,
  ShieldCheck,
  AlertTriangle,
  Activity,
  Server,
  Cloud,
  Network,
  Cpu,
  Thermometer,
  Bell,
  Compass,
  Disc,
  Box,
  RefreshCw,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  RotateCcw,
  Check,
  Star,
  History,
  FolderOpen,
  Terminal,
  Home,
  FlaskConical,
  Film,
  Lock,
} from 'lucide-react';
import { DiskDevice, NasState, NavSectionId } from '../../types/nas';
import { useI18n } from '../../i18n/LanguageContext';
import {
  DashboardWidgetLayout,
  LiveConnectionMode,
  LiveHostInventory,
  fetchLiveDashboardLayout,
  saveLiveDashboardLayout,
} from '../../utils/liveHostClient';
import { useLiveTelemetryBus } from '../../hooks/useLiveTelemetryBus';
import { LiveHostControlCard } from './LiveHostControlCard';
import { PreFlightGuardPanel } from './PreFlightGuardPanel';
import {
  DASHBOARD_FAVORITE_CATALOG,
  DASHBOARD_FAVORITES_STORAGE_KEY,
  DashboardFavoriteItem,
  loadDashboardFavorites,
  moveFavoriteId,
  saveDashboardFavorites,
  toggleFavoriteSelection,
} from '../../utils/dashboardFavoritesStore';
import { LiveIncidentTimelinePanel } from './LiveIncidentTimelinePanel';
import { LiveProcessIoCockpitPanel } from './LiveProcessIoCockpitPanel';
import { GuidedWorkflowId } from '../GuidedWorkflowWizardModal';
import { useExperienceMode } from '../../context/ExperienceModeContext';
import { DailyFocusDeckPanel } from './DailyFocusDeckPanel';

export type DashboardProfileId = 'heim' | 'homelab' | 'studio';

const DASHBOARD_PROFILE_STORAGE_KEY = 'arctis_dashboard_profile_v1';

type DashboardWidgetId =
  | 'live-host-control'
  | 'quick-workflows'
  | 'preflight'
  | 'incidents'
  | 'kpis'
  | 'drive-bay-mini'
  | 'config-timemachine-mini'
  | 'nvme-health'
  | 'throughput-status'
  | 'pools-backups';

const DASHBOARD_WIDGET_DEFS: Array<{ id: DashboardWidgetId; label: string; hint: string }> = [
  { id: 'live-host-control', label: 'Live-Host-Steuerung', hint: 'Host-Verbindung & Systemdienste' },
  { id: 'quick-workflows', label: 'Assistenten & Schnellstarts', hint: 'Geführte Kern-Workflows & Strg+K' },
  { id: 'preflight', label: 'Pre-Flight & Selbstheilung', hint: 'System-Gesundheitscheck' },
  { id: 'incidents', label: 'Live-Incident-Timeline', hint: 'Echtzeit-SSE-Ereignisstrom' },
  { id: 'kpis', label: 'Kern-KPIs (4 Kacheln)', hint: 'Speicher, SMART, Clients & Dienste' },
  { id: 'drive-bay-mini', label: 'Laufwerks-Slot-Übersicht', hint: 'Einschub-Temperaturen & S.M.A.R.T.-Direktsprung' },
  { id: 'config-timemachine-mini', label: 'Konfigurations-Zeitreise', hint: 'System-Schnappschüsse, Diff & 1-Klick-Rollback' },
  { id: 'nvme-health', label: 'NVMe-Ausfallprognose', hint: 'Wear-Level, Temperatur & Spare' },
  { id: 'throughput-status', label: 'Live-Durchsatz & Systemstatus', hint: 'Speicher-/LAN-Chart & Arch-Matrix' },
  { id: 'pools-backups', label: 'Speicher-Pools & Cloud-Backups', hint: 'Tabellen für Pools & Sicherungen' },
];

// Dashboard favorites catalog & persistence are provided by ../../utils/dashboardFavoritesStore

interface DashboardProfilePreset {
  id: DashboardProfileId;
  label: string;
  tagline: string;
  density: 'comfortable' | 'compact';
  order: DashboardWidgetId[];
  hidden: DashboardWidgetId[];
  favorites: string[];
}

const DASHBOARD_PROFILES: Record<DashboardProfileId, DashboardProfilePreset> = {
  heim: {
    id: 'heim',
    label: 'Heim',
    tagline: 'Private Tresore, Familien-Medien, Downloads & ruhiger Alltag',
    density: 'comfortable',
    order: [
      'live-host-control',
      'kpis',
      'quick-workflows',
      'pools-backups',
      'drive-bay-mini',
      'preflight',
      'nvme-health',
      'throughput-status',
      'config-timemachine-mini',
      'incidents',
    ],
    hidden: ['incidents', 'config-timemachine-mini'],
    favorites: [
      'fav-private-safe',
      'fav-media-gallery',
      'fav-downloads',
      'fav-print-scan',
      'fav-backups',
      'fav-files',
    ],
  },
  homelab: {
    id: 'homelab',
    label: 'Homelab',
    tagline: 'Sicherheits-Härtegrad, Audit/Syslog, K3s-Cluster, V2V & ZeroTier Mesh',
    density: 'compact',
    order: [
      'live-host-control',
      'preflight',
      'incidents',
      'kpis',
      'throughput-status',
      'config-timemachine-mini',
      'pools-backups',
      'drive-bay-mini',
      'nvme-health',
      'quick-workflows',
    ],
    hidden: [],
    favorites: [
      'fav-security-advisor',
      'fav-audit-log',
      'fav-k3s',
      'fav-zerotier',
      'fav-v2v',
      'fav-terminal',
    ],
  },
  studio: {
    id: 'studio',
    label: 'Studio',
    tagline: 'NVMe-Thermik, PWM-Lüfterkurven, SSD-Cache-Tiering & 10GbE-Durchsatz',
    density: 'comfortable',
    order: [
      'live-host-control',
      'kpis',
      'throughput-status',
      'nvme-health',
      'drive-bay-mini',
      'pools-backups',
      'config-timemachine-mini',
      'preflight',
      'incidents',
      'quick-workflows',
    ],
    hidden: ['quick-workflows'],
    favorites: [
      'fav-storage',
      'fav-ssd-tiering',
      'fav-pwm-fans',
      'fav-drive-bays',
      'fav-sensors',
      'fav-veracrypt',
    ],
  },
};

function loadLocalDashboardProfile(): DashboardProfileId {
  if (typeof window === 'undefined') return 'homelab';
  try {
    const raw = window.localStorage.getItem(DASHBOARD_PROFILE_STORAGE_KEY);
    if (raw === 'heim' || raw === 'homelab' || raw === 'studio') return raw;
  } catch {
    // ignore storage errors
  }
  return 'homelab';
}

function loadLocalFavorites(): string[] {
  return loadDashboardFavorites();
}

const DEFAULT_WIDGET_ORDER: DashboardWidgetId[] = DASHBOARD_WIDGET_DEFS.map((w) => w.id);
const DASHBOARD_LAYOUT_STORAGE_KEY = 'arctis_dashboard_layout_v1';

function normalizeDashboardLayout(raw: Partial<DashboardWidgetLayout> | null | undefined): DashboardWidgetLayout {
  const validSet = new Set<string>(DEFAULT_WIDGET_ORDER);
  const rawOrder = Array.isArray(raw?.order) ? raw.order.filter((id) => validSet.has(id)) : [];
  const dedupedOrder = Array.from(new Set([...rawOrder, ...DEFAULT_WIDGET_ORDER]));
  const hidden = Array.isArray(raw?.hidden)
    ? Array.from(new Set(raw.hidden.filter((id) => validSet.has(id))))
    : [];
  const density = raw?.density === 'compact' ? 'compact' : 'comfortable';
  return { order: dedupedOrder, hidden, density };
}

function loadLocalDashboardLayout(): DashboardWidgetLayout {
  if (typeof window === 'undefined') return normalizeDashboardLayout(null);
  try {
    const raw = window.localStorage.getItem(DASHBOARD_LAYOUT_STORAGE_KEY);
    if (!raw) return normalizeDashboardLayout(null);
    return normalizeDashboardLayout(JSON.parse(raw) as Partial<DashboardWidgetLayout>);
  } catch {
    return normalizeDashboardLayout(null);
  }
}

interface DashboardViewProps {
  state: NasState;
  onNavigate: (section: NavSectionId, subTab?: string) => void;
  connectionMode?: LiveConnectionMode;
  liveInventory?: LiveHostInventory | null;
  adminToken?: string | null;
  isAdminAuthenticated?: boolean;
  onRefreshLiveHost?: () => void;
  onOpenAdminModal?: () => void;
  onOpenFirstRun?: () => void;
  onOpenWorkflowWizard?: (workflowId?: GuidedWorkflowId) => void;
  onNotify?: (msg: string) => void;
  onServiceAction?: (service: string, action: 'start' | 'stop' | 'restart') => Promise<void>;
  onRepairK3s?: () => Promise<void>;
  initialProfile?: DashboardProfileId;
}

interface TelemetryPoint {
  label: string;
  readMBs: number;
  writeMBs: number;
  netMbps: number;
}

interface NvmePredictiveItem {
  disk: DiskDevice;
  liveTempC: number;
  wearPct: number;
  remainingLifePct: number;
  sparePct: number;
  spareThreshPct: number;
  writtenTb: number;
  ratedTbwTb: number;
  mediaErrors: number;
  t1Throttle: number;
  t2Throttle: number;
  warnTempMin: number;
  critTempMin: number;
  estRemainingMonths: number;
  riskLevel: 'healthy' | 'warning' | 'critical';
  riskLabel: 'Unauffällig' | 'Frühwarnung' | 'Ausfallrisiko';
  reasons: string[];
  recommendation: string;
}

const INITIAL_SERIES: TelemetryPoint[] = [
  { label: '-50s', readMBs: 1420, writeMBs: 680, netMbps: 7850 },
  { label: '-45s', readMBs: 1580, writeMBs: 740, netMbps: 8420 },
  { label: '-40s', readMBs: 1390, writeMBs: 620, netMbps: 7610 },
  { label: '-35s', readMBs: 1840, writeMBs: 910, netMbps: 9840 },
  { label: '-30s', readMBs: 1710, writeMBs: 830, netMbps: 9120 },
  { label: '-25s', readMBs: 1620, writeMBs: 790, netMbps: 8690 },
  { label: '-20s', readMBs: 1930, writeMBs: 980, netMbps: 10420 },
  { label: '-15s', readMBs: 1790, writeMBs: 880, netMbps: 9410 },
  { label: '-10s', readMBs: 1880, writeMBs: 940, netMbps: 9980 },
  { label: '-5s', readMBs: 1740, writeMBs: 820, netMbps: 9190 },
  { label: 'Jetzt', readMBs: 1860, writeMBs: 895, netMbps: 9640 },
];

function formatLifespanHorizon(months: number): string {
  if (months >= 24) {
    return `${(months / 12).toFixed(1)} J.`;
  }
  return `${months} Mon.`;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onNavigate,
  connectionMode = 'preview',
  liveInventory = null,
  adminToken = null,
  isAdminAuthenticated = false,
  onRefreshLiveHost,
  onOpenAdminModal,
  onOpenFirstRun,
  onOpenWorkflowWizard,
  onNotify,
  onServiceAction,
  onRepairK3s,
  initialProfile,
}) => {
  const { isDailyMode } = useExperienceMode();
  const [showAllExpertWidgetsInDaily, setShowAllExpertWidgetsInDaily] = useState(false);
  const { t } = useI18n();
  const [series, setSeries] = useState<TelemetryPoint[]>(() =>
    connectionMode === 'live-host' ? [] : INITIAL_SERIES
  );
  const [metricMode, setMetricMode] = useState<'storage' | 'network'>('storage');
  const [activeProfile, setActiveProfile] = useState<DashboardProfileId>(() =>
    initialProfile ?? loadLocalDashboardProfile()
  );
  const [widgetLayout, setWidgetLayout] = useState<DashboardWidgetLayout>(() => loadLocalDashboardLayout());
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadLocalFavorites());
  const [favoritesEditorOpen, setFavoritesEditorOpen] = useState(false);

  const selectDashboardProfile = (profileId: DashboardProfileId) => {
    const preset = DASHBOARD_PROFILES[profileId];
    setActiveProfile(profileId);
    setFavoriteIds(preset.favorites);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(DASHBOARD_PROFILE_STORAGE_KEY, profileId);
        window.localStorage.setItem(DASHBOARD_FAVORITES_STORAGE_KEY, JSON.stringify(preset.favorites));
      } catch {
        // ignore storage quota errors
      }
    }
    void persistDashboardLayout(
      {
        order: preset.order,
        hidden: preset.hidden,
        density: preset.density,
      },
      false
    );
    onNotify?.(`Dashboard-Profil „${preset.label}“ aktiviert (${preset.tagline}).`);
  };

  const toggleFavoriteId = (favId: string) => {
    setFavoriteIds((prev) => {
      const next = toggleFavoriteSelection(prev, favId);
      saveDashboardFavorites(next);
      return next;
    });
  };

  const reorderFavorite = (favId: string, direction: 'left' | 'right') => {
    setFavoriteIds((prev) => {
      const next = moveFavoriteId(prev, favId, direction);
      saveDashboardFavorites(next);
      return next;
    });
  };

  const resetFavoritesToProfile = () => {
    const presetFavs = DASHBOARD_PROFILES[activeProfile].favorites;
    setFavoriteIds(presetFavs);
    saveDashboardFavorites(presetFavs);
    onNotify?.(`Favoriten auf Profil „${DASHBOARD_PROFILES[activeProfile].label}“ zurückgesetzt.`);
  };

  const triggerFavoriteItem = (fav: DashboardFavoriteItem) => {
    if (fav.customEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(fav.customEvent));
      return;
    }
    onNavigate(fav.section, fav.subTab);
  };

  const applyWidgetPreset = (preset: 'all' | 'storage-hw' | 'daily-compact') => {
    if (preset === 'all') {
      void persistDashboardLayout({ order: DEFAULT_WIDGET_ORDER, hidden: [], density: 'comfortable' }, true);
      return;
    }
    if (preset === 'storage-hw') {
      void persistDashboardLayout(
        {
          order: [
            'live-host-control',
            'kpis',
            'drive-bay-mini',
            'nvme-health',
            'pools-backups',
            'config-timemachine-mini',
            'throughput-status',
            'preflight',
            'quick-workflows',
            'incidents',
          ],
          hidden: ['quick-workflows'],
          density: 'comfortable',
        },
        true
      );
      return;
    }
    void persistDashboardLayout(
      {
        order: [
          'live-host-control',
          'kpis',
          'drive-bay-mini',
          'config-timemachine-mini',
          'pools-backups',
          'preflight',
          'quick-workflows',
          'incidents',
          'nvme-health',
          'throughput-status',
        ],
        hidden: ['incidents', 'nvme-health', 'throughput-status'],
        density: 'compact',
      },
      true
    );
  };

  useEffect(() => {
    if (connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    void fetchLiveDashboardLayout(adminToken)
      .then((res) => {
        if (cancelled || !res?.layout) return;
        const normalized = normalizeDashboardLayout(res.layout);
        setWidgetLayout(normalized);
        try {
          window.localStorage.setItem(DASHBOARD_LAYOUT_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // ignore storage quota errors
        }
      })
      .catch(() => {
        // fallback to localStorage layout silently
      });
    return () => {
      cancelled = true;
    };
  }, [connectionMode, adminToken]);

  const persistDashboardLayout = async (next: DashboardWidgetLayout, notifyUser = false) => {
    const normalized = normalizeDashboardLayout(next);
    setWidgetLayout(normalized);
    try {
      window.localStorage.setItem(DASHBOARD_LAYOUT_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore
    }
    if (connectionMode === 'live-host' && adminToken) {
      setSavingLayout(true);
      try {
        await saveLiveDashboardLayout(adminToken, normalized);
        if (notifyUser) onNotify?.('Dashboard-Layout am Host gespeichert.');
      } catch {
        if (notifyUser) onNotify?.('Dashboard-Layout lokal gespeichert.');
      } finally {
        setSavingLayout(false);
      }
    } else if (notifyUser) {
      onNotify?.('Dashboard-Layout gespeichert.');
    }
  };

  const moveWidget = (id: DashboardWidgetId, delta: -1 | 1) => {
    const idx = widgetLayout.order.indexOf(id);
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= widgetLayout.order.length) return;
    const nextOrder = [...widgetLayout.order];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(nextIdx, 0, moved);
    void persistDashboardLayout({ ...widgetLayout, order: nextOrder });
  };

  const toggleWidgetHidden = (id: DashboardWidgetId) => {
    const isHidden = widgetLayout.hidden.includes(id);
    const nextHidden = isHidden
      ? widgetLayout.hidden.filter((x) => x !== id)
      : [...widgetLayout.hidden, id];
    void persistDashboardLayout({ ...widgetLayout, hidden: nextHidden });
  };

  const setDensity = (density: 'comfortable' | 'compact') => {
    void persistDashboardLayout({ ...widgetLayout, density });
  };

  const resetDashboardLayout = () => {
    void persistDashboardLayout(
      { order: [...DEFAULT_WIDGET_ORDER], hidden: [], density: 'comfortable' },
      true
    );
  };

  const telemetryBus = useLiveTelemetryBus(connectionMode, 3500, 14);

  useEffect(() => {
    if (connectionMode === 'live-host') {
      if (telemetryBus.history.length > 0) {
        setSeries(
          telemetryBus.history.slice(-14).map((pt) => ({
            label: pt.label,
            readMBs: pt.readMBs,
            writeMBs: pt.writeMBs,
            netMbps: pt.netMbps,
          }))
        );
      }
      return;
    }

    // Preview-only fallback when no Arch Linux backend is reachable
    setSeries((prev) => (prev.length === 0 ? INITIAL_SERIES : prev));
    const timer = window.setInterval(() => {
      setSeries((prev) => {
        const baseList = prev.length > 0 ? prev : INITIAL_SERIES;
        const last = baseList[baseList.length - 1];
        const nextRead = Math.max(950, Math.min(2450, Math.round(last.readMBs + (Math.random() - 0.48) * 210)));
        const nextWrite = Math.max(420, Math.min(1350, Math.round(last.writeMBs + (Math.random() - 0.48) * 140)));
        const nextNet = Math.max(5200, Math.min(18200, Math.round(last.netMbps + (Math.random() - 0.48) * 1100)));
        return [...baseList.slice(1), { label: 'Jetzt', readMBs: nextRead, writeMBs: nextWrite, netMbps: nextNet }];
      });
    }, 3500);
    return () => window.clearInterval(timer);
  }, [connectionMode, telemetryBus.history]);

  const totalStorageGb = state.pools.reduce((acc, p) => acc + p.totalGb, 0);
  const usedStorageGb = state.pools.reduce((acc, p) => acc + p.usedGb, 0);
  const usedPct = totalStorageGb > 0 ? Math.round((usedStorageGb / totalStorageGb) * 100) : 0;

  const warningDisks = state.disks.filter((d) => d.healthStatus !== 'PASSED');
  const runningContainers = state.dockerContainers.filter((c) => c.status === 'running').length;
  const activePeers = state.wireguard.peers.filter((p) => p.enabled).length;
  const activeSchedules = state.snapshotSchedules.filter((s) => s.enabled).length;
  const activeNfsMounts = state.nfsExports.reduce((acc, e) => acc + (e.enabled ? e.activeMounts : 0), 0);
  const activeSmbClients = state.smbShares.reduce((acc, s) => acc + (s.enabled ? s.activeClients : 0), 0);

  const nvmeSummary = useMemo(() => {
    const nvmeWarnC = state.lmSensors?.alertThresholds?.nvmeWarnC ?? 65;
    const nvmeCritC = state.lmSensors?.alertThresholds?.nvmeCritC ?? 75;
    const nvmeSensors = (state.lmSensors?.sensors ?? []).filter((s) => s.category === 'nvme');

    const items: NvmePredictiveItem[] = state.disks
      .filter((d) => Boolean(d.nvmeLog))
      .map((disk) => {
        const log = disk.nvmeLog!;
        const matchedSensor = nvmeSensors.find((s) => s.deviceRef === disk.devicePath);
        const liveTempC = matchedSensor?.currentC ?? disk.temperatureC;
        const wearPct = log.percentageUsed ?? 0;
        const remainingLifePct = Math.max(0, 100 - wearPct);
        const sparePct = log.availableSparePct ?? 100;
        const spareThreshPct = log.availableSpareThresholdPct ?? 10;
        const writtenTb = log.dataUnitsWrittenTb ?? 0;
        const ratedTbwTb = log.ratedTbwTb ?? 2400;
        const mediaErrors = log.mediaErrors ?? 0;
        const t1Throttle = log.thermalMgmtT1Count ?? 0;
        const t2Throttle = log.thermalMgmtT2Count ?? 0;
        const warnTempMin = log.warningCompositeTempMin ?? 0;
        const critTempMin = log.criticalCompositeTempMin ?? 0;
        const estRemainingMonths =
          log.estimatedRemainingLifeMonths ??
          Math.max(6, Math.round((remainingLifePct / Math.max(1, wearPct || 1)) * 12));

        const reasons: string[] = [];
        let riskLevel: 'healthy' | 'warning' | 'critical' = 'healthy';

        if ((log.criticalWarning ?? '0x00') !== '0x00') {
          riskLevel = 'critical';
          reasons.push(`Critical Warning Byte ${log.criticalWarning}`);
        }
        if (mediaErrors > 0) {
          riskLevel = 'critical';
          reasons.push(`${mediaErrors} Medien- & Datenintegritätsfehler`);
        }
        if (sparePct <= spareThreshPct + 5) {
          riskLevel = 'critical';
          reasons.push(`Reserveblöcke kritisch (${sparePct}% / Schwelle ${spareThreshPct}%)`);
        }
        if (wearPct >= 80) {
          riskLevel = 'critical';
          reasons.push(`Hoher NAND-Verschleiß (${wearPct}%)`);
        } else if (wearPct >= 12) {
          if (riskLevel === 'healthy') riskLevel = 'warning';
          reasons.push(`Erhöhte Schreiblast (${wearPct}% Wear · ${writtenTb.toFixed(0)} TBW)`);
        }
        if (critTempMin > 0 || t2Throttle > 0 || liveTempC >= nvmeCritC) {
          riskLevel = 'critical';
          reasons.push(`Kritische Überhitzung (${liveTempC} °C / T2: ${t2Throttle}×)`);
        } else if (warnTempMin > 0 || t1Throttle > 0 || liveTempC >= nvmeWarnC) {
          if (riskLevel === 'healthy') riskLevel = 'warning';
          reasons.push(
            t1Throttle > 0 || warnTempMin > 0
              ? `Thermische Drosselung (T1: ${t1Throttle}× · ${warnTempMin} min > Schwelle)`
              : `Erhöhte Betriebstemperatur (${liveTempC} °C)`
          );
        }
        if (sparePct < 100 && sparePct > spareThreshPct + 5) {
          if (riskLevel === 'healthy' && sparePct <= 95) riskLevel = 'warning';
          reasons.push(`Available Spare bei ${sparePct}%`);
        }
        if (estRemainingMonths <= 6) {
          riskLevel = 'critical';
          reasons.push(`Restlebensdauer < 6 Monate`);
        } else if (estRemainingMonths <= 24) {
          if (riskLevel === 'healthy') riskLevel = 'warning';
          reasons.push(`Prognostizierte Restlaufzeit ~${estRemainingMonths} Mon.`);
        }
        if (disk.healthStatus !== 'PASSED' && riskLevel === 'healthy') {
          riskLevel = 'warning';
          reasons.push(`SMART-Status ${disk.healthStatus}`);
        }

        const riskLabel: NvmePredictiveItem['riskLabel'] =
          riskLevel === 'critical'
            ? 'Ausfallrisiko'
            : riskLevel === 'warning'
            ? 'Frühwarnung'
            : 'Unauffällig';

        const recommendation =
          riskLevel === 'critical'
            ? 'Ersatz-NVMe umgehend einplanen, Pool-Backup verifizieren & SMART-Langtest starten.'
            : riskLevel === 'warning'
            ? 'M.2-Kühlung / Luftstrom prüfen und Verschleißtrend im SmartCtl beobachten.'
            : 'Keine Anomalien — NAND-Reserve & Thermik im Sollbereich.';

        return {
          disk,
          liveTempC,
          wearPct,
          remainingLifePct,
          sparePct,
          spareThreshPct,
          writtenTb,
          ratedTbwTb,
          mediaErrors,
          t1Throttle,
          t2Throttle,
          warnTempMin,
          critTempMin,
          estRemainingMonths,
          riskLevel,
          riskLabel,
          reasons,
          recommendation,
        };
      });

    const avgRemainingLife =
      items.length > 0
        ? Math.round(items.reduce((acc, item) => acc + item.remainingLifePct, 0) / items.length)
        : 100;
    const peakTempC = items.length > 0 ? Math.max(...items.map((i) => i.liveTempC)) : 0;
    const criticalItems = items.filter((i) => i.riskLevel === 'critical');
    const warningItems = items.filter((i) => i.riskLevel === 'warning');
    const flaggedItems = [...criticalItems, ...warningItems];
    const activeAlertRules = (state.nvmeAlerting?.rules ?? []).filter((r) => r.enabled).length;

    return {
      items,
      avgRemainingLife,
      peakTempC,
      nvmeWarnC,
      criticalItems,
      warningItems,
      flaggedItems,
      activeAlertRules,
    };
  }, [state.disks, state.lmSensors, state.nvmeAlerting]);

  const latest: TelemetryPoint = series[series.length - 1] ?? {
    label: 'Jetzt',
    readMBs: 0,
    writeMBs: 0,
    netMbps: 0,
  };
  const chartSeries: TelemetryPoint[] =
    series.length >= 2
      ? series
      : series.length === 1
      ? [series[0], { ...series[0], label: 'Jetzt' }]
      : [
          { label: '-3s', readMBs: 0, writeMBs: 0, netMbps: 0 },
          { label: 'Jetzt', readMBs: 0, writeMBs: 0, netMbps: 0 },
        ];
  const peakObserved = chartSeries.reduce((acc, p) => {
    const v = metricMode === 'storage' ? Math.max(p.readMBs, p.writeMBs) : p.netMbps;
    return Math.max(acc, v);
  }, 0);
  const maxVal =
    connectionMode === 'live-host'
      ? Math.max(metricMode === 'storage' ? 50 : 100, Math.ceil(peakObserved * 1.25))
      : metricMode === 'storage'
      ? 2600
      : 20000;
  const svgW = 680;
  const svgH = 190;

  const toPoints = (getter: (p: TelemetryPoint) => number) =>
    chartSeries
      .map((pt, idx) => {
        const x = (idx / Math.max(1, chartSeries.length - 1)) * svgW;
        const clamped = Math.min(maxVal, Math.max(0, getter(pt)));
        const y = svgH - (clamped / maxVal) * (svgH - 22) - 10;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const primaryLine = toPoints((p) => (metricMode === 'storage' ? p.readMBs : p.netMbps));
  const secondaryLine = metricMode === 'storage' ? toPoints((p) => p.writeMBs) : '';

  const hiddenSet = new Set(widgetLayout.hidden);
  const visibleCount = widgetLayout.order.length - widgetLayout.hidden.length;
  const isCompact = widgetLayout.density === 'compact';

  const renderWidget = (widgetId: DashboardWidgetId): React.ReactNode => {
    if (hiddenSet.has(widgetId)) return null;

    if (widgetId === 'live-host-control') {
      if (connectionMode === 'preview' || !liveInventory) return null;
      return (
        <LiveHostControlCard
          key={widgetId}
          connectionMode={connectionMode}
          inventory={liveInventory}
          isAuthenticated={isAdminAuthenticated}
          onRefresh={() => onRefreshLiveHost?.()}
          onOpenAuthModal={() => onOpenAdminModal?.()}
          onServiceAction={async (svc, action) => {
            if (onServiceAction) await onServiceAction(svc, action);
          }}
          onRepairK3s={async () => {
            if (onRepairK3s) await onRepairK3s();
          }}
        />
      );
    }

    if (widgetId === 'quick-workflows') {
      return (
      <section key={widgetId} className="p-3.5 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <Compass className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>Geführte Assistenten &amp; Kern-Workflows</span>
          </div>
          <div className="flex items-center gap-3">
            {onOpenWorkflowWizard && (
              <button
                type="button"
                onClick={() => onOpenWorkflowWizard('safe-update')}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] hover:opacity-95 rounded-lg whitespace-nowrap shrink-0"
              >
                <Compass className="w-3.5 h-3.5" />
                Aufgaben-Assistent starten
              </button>
            )}
            <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
              Tipp: <kbd className="font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] border border-slate-200 dark:border-white/[0.12] text-[10px]">Strg+K</kbd> durchsucht alle Module &amp; Assistenten
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {onOpenFirstRun && (
            <button
              type="button"
              onClick={onOpenFirstRun}
              className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200/90 dark:border-white/[0.08] hover:border-[#0077e6] dark:hover:border-[#4CC2FF]/60 hover:bg-slate-50 dark:hover:bg-white/[0.04] text-left transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">Ersteinrichtung</div>
                <div className="text-[10.5px] text-slate-500 truncate">Host, Admin &amp; Basis</div>
              </div>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('storage', 'pools')}
            className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200/90 dark:border-white/[0.08] hover:border-[#0077e6] dark:hover:border-[#4CC2FF]/60 hover:bg-slate-50 dark:hover:bg-white/[0.04] text-left transition-colors"
          >
            <HardDrive className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">Pools &amp; Wartungs-Timer</div>
              <div className="text-[10.5px] text-slate-500 truncate">ZFS/Btrfs Scrub, TRIM &amp; RAID</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('snapshots', 'bootenvs')}
            className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200/90 dark:border-white/[0.08] hover:border-[#0077e6] dark:hover:border-[#4CC2FF]/60 hover:bg-slate-50 dark:hover:bg-white/[0.04] text-left transition-colors"
          >
            <RefreshCw className="w-4 h-4 text-sky-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">Boot-BEs &amp; Dry-Run</div>
              <div className="text-[10.5px] text-slate-500 truncate">GRUB Slot 42 &amp; 7-Punkte-Test</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('docker', 'docker')}
            className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200/90 dark:border-white/[0.08] hover:border-[#0077e6] dark:hover:border-[#4CC2FF]/60 hover:bg-slate-50 dark:hover:bg-white/[0.04] text-left transition-colors"
          >
            <Box className="w-4 h-4 text-blue-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">Docker, K3s, KVM &amp; VFIO</div>
              <div className="text-[10.5px] text-slate-500 truncate">Live-Health, GPU &amp; IOMMU</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('isobuilder')}
            className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200/90 dark:border-white/[0.08] hover:border-[#0077e6] dark:hover:border-[#4CC2FF]/60 hover:bg-slate-50 dark:hover:bg-white/[0.04] text-left transition-colors"
          >
            <Disc className="w-4 h-4 text-indigo-500 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                Live ISO-Lifecycle Studio
              </div>
              <div className="text-[10.5px] text-slate-500 truncate">
                SHA-256, Manifest &amp; Rescue-ISO
              </div>
            </div>
          </button>
        </div>
      </section>
      );
    }

    if (widgetId === 'preflight') {
      return (
      <PreFlightGuardPanel
        key={widgetId}
        connectionMode={connectionMode}
        adminToken={adminToken}
        hostname={state.hostname}
        defaultScope="all"
        compact
        onRequireAuth={onOpenAdminModal}
        onNotify={onNotify}
        onRefreshLiveHost={onRefreshLiveHost}
        onNavigate={onNavigate}
      />
      );
    }

    if (widgetId === 'incidents') {
      return (
        <div key={widgetId} className="space-y-4">
          <LiveIncidentTimelinePanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            hostname={state.hostname}
            onRequireAuth={onOpenAdminModal}
            onNotify={onNotify}
          />
          <LiveProcessIoCockpitPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onOpenAdminModal}
            onNotify={onNotify}
          />
        </div>
      );
    }

    if (widgetId === 'kpis') {
      return (
      <div key={widgetId} className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 ${isCompact ? 'gap-3' : 'gap-4'}`}>
        <button
          type="button"
          onClick={() => onNavigate('storage')}
          className="text-left p-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl hover:border-[#0067C0] dark:border-[#4CC2FF]/60 transition-colors group"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Gesamtspeicher ({state.pools.length} Pools)</span>
            <HardDrive className="w-4 h-4 text-slate-400 group-hover:text-[#0067C0] dark:text-[#4CC2FF] transition-colors" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
              {(usedStorageGb / 1000).toFixed(1)} TB
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              / {(totalStorageGb / 1000).toFixed(1)} TB
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 dark:bg-[#141414] rounded-full overflow-hidden">
            <div className="h-full bg-[#1793D1] rounded-full" style={{ width: `${usedPct}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {usedPct}% belegt · ZFS, Btrfs &amp; XFS aktiv
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('smartctl')}
          className="text-left p-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl hover:border-[#0067C0] dark:border-[#4CC2FF]/60 transition-colors group"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Laufwerke &amp; SmartCtl</span>
            {warningDisks.length > 0 ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
              {state.disks.length - warningDisks.length}/{state.disks.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Optimal</span>
          </div>
          <p
            className={`mt-3 text-xs font-medium ${
              warningDisks.length > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {warningDisks.length > 0
              ? `Warnung: ${warningDisks.map((d) => d.devicePath).join(', ')} prüfen`
              : 'Alle Laufwerke fehlerfrei (PASSED)'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Ø {Math.round(state.disks.reduce((a, d) => a + d.temperatureC, 0) / state.disks.length)} °C · smartd aktiv
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('shares')}
          className="text-left p-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl hover:border-[#0067C0] dark:border-[#4CC2FF]/60 transition-colors group"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Freigaben &amp; Protokolle</span>
            <Network className="w-4 h-4 text-slate-400 group-hover:text-[#0067C0] dark:text-[#4CC2FF] transition-colors" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
              {activeSmbClients + activeNfsMounts}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Aktive Clients</span>
          </div>
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            SMB3 Multichannel: {state.smbMultichannel.enabled ? 'Aktiv (20 GbE)' : 'Aus'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {state.smbShares.length} SMB · {state.nfsExports.length} NFS · SFTPS Port {state.sftps.sftpPort}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('pxe')}
          className="text-left p-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl hover:border-[#0067C0] dark:border-[#4CC2FF]/60 transition-colors group"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Dienste, PXE &amp; Virtualisierung</span>
            <Server className="w-4 h-4 text-slate-400 group-hover:text-[#0067C0] dark:text-[#4CC2FF] transition-colors" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
              {runningContainers}/{state.dockerContainers.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Docker aktiv</span>
          </div>
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 truncate">
            Gast-Agent: {state.activeHypervisor}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            PXE SecureBoot: {state.pxe.secureBootEnabled ? 'Aktiv' : 'Standard'} · WG Peers: {activePeers}
          </p>
        </button>
      </div>
      );
    }

    if (widgetId === 'nvme-health') {
      if (nvmeSummary.items.length === 0) return null;
      return (
        <section key={widgetId} className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Cpu className="w-4 h-4 mt-0.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  NVMe-Gesundheit &amp; Ausfallprognose
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  {nvmeSummary.items.length} NVMe-Arrays · Ø {nvmeSummary.avgRemainingLife}% Restlebensdauer · Spitze{' '}
                  {nvmeSummary.peakTempC} °C · {nvmeSummary.activeAlertRules} Alarmregeln aktiv
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('sensors')}
                className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors whitespace-nowrap shrink-0"
              >
                <Thermometer className="w-3.5 h-3.5" />
                Heatmap &amp; Alarme
              </button>
              <button
                type="button"
                onClick={() => onNavigate('smartctl')}
                className="inline-flex items-center gap-1.5 font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
              >
                SmartCtl öffnen
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Predictive Failure Warning Strip */}
          {nvmeSummary.flaggedItems.length > 0 ? (
            <div
              className={`px-6 py-3 border-b flex flex-wrap items-center justify-between gap-3 text-xs ${
                nvmeSummary.criticalItems.length > 0
                  ? 'bg-rose-50/75 dark:bg-rose-950/25 border-rose-200/70 dark:border-rose-500/20 text-rose-900 dark:text-rose-200'
                  : 'bg-amber-50/75 dark:bg-amber-950/20 border-amber-200/70 dark:border-amber-500/20 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    nvmeSummary.criticalItems.length > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
                <div className="min-w-0">
                  <span className="font-semibold">
                    {nvmeSummary.criticalItems.length > 0
                      ? `Prädiktive Ausfallwarnung (${nvmeSummary.criticalItems.length} kritisch): `
                      : `Prädiktive Frühwarnung (${nvmeSummary.flaggedItems.length} Laufwerk${nvmeSummary.flaggedItems.length > 1 ? 'e' : ''}): `}
                  </span>
                  <span className="font-mono">
                    {nvmeSummary.flaggedItems
                      .map((item) => `${item.disk.devicePath} (${item.reasons[0] ?? item.riskLabel})`)
                      .join(' · ')}
                  </span>
                  <span className="block text-[11px] opacity-85 mt-0.5">
                    Empfehlung: {nvmeSummary.flaggedItems[0].recommendation}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('sensors')}
                className="inline-flex items-center gap-1.5 font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                <Bell className="w-3.5 h-3.5" />
                Alarmregeln prüfen
              </button>
            </div>
          ) : (
            <div className="px-6 py-2.5 border-b border-slate-100 dark:border-white/[0.08] bg-emerald-50/50 dark:bg-emerald-950/15 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                Prädiktive Analyse unauffällig: Keine vorzeitige NAND-Alterung, Reserveblock-Abnahme oder Medienfehler erkannt.
              </span>
            </div>
          )}

          {/* Per-NVMe Quick-Glance Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-white/[0.08]">
            {nvmeSummary.items.map((item) => {
              const barColor =
                item.riskLevel === 'critical'
                  ? 'bg-rose-500'
                  : item.riskLevel === 'warning'
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
              const statusColor =
                item.riskLevel === 'critical'
                  ? 'text-rose-600 dark:text-rose-400'
                  : item.riskLevel === 'warning'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400';

              return (
                <div
                  key={item.disk.id}
                  className="p-5 flex flex-col justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold font-mono text-slate-900 dark:text-slate-100">
                        {item.disk.devicePath}
                      </span>
                      <span className={`text-xs font-semibold ${statusColor}`}>
                        {item.riskLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {item.disk.model} · {item.disk.poolName ?? 'Unzugewiesen'}
                    </p>

                    {/* Wear-Level & Remaining Life Bar */}
                    <div className="mt-3">
                      <div className="flex items-baseline justify-between text-xs tabular-nums">
                        <span className="text-slate-600 dark:text-slate-300">
                          Restlebensdauer{' '}
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {item.remainingLifePct}%
                          </span>
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {item.wearPct}% Wear
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full bg-slate-100 dark:bg-[#141414] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${item.remainingLifePct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Compact Telemetry Strip */}
                  <div className="pt-2.5 border-t border-slate-100 dark:border-white/[0.07] space-y-1.5">
                    <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                      <div>
                        <span className="block text-[10px] font-sans text-slate-400 dark:text-slate-500">
                          Temperatur
                        </span>
                        <span
                          className={
                            item.liveTempC >= nvmeSummary.nvmeWarnC
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-slate-800 dark:text-slate-200'
                          }
                        >
                          {item.liveTempC} °C
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-sans text-slate-400 dark:text-slate-500">
                          Spare
                        </span>
                        <span className="text-slate-800 dark:text-slate-200">
                          {item.sparePct}%
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-sans text-slate-400 dark:text-slate-500">
                          Prognose
                        </span>
                        <span className="text-slate-800 dark:text-slate-200">
                          ~{formatLifespanHorizon(item.estRemainingMonths)}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                      {item.reasons.length > 0
                        ? item.reasons[0]
                        : `${item.writtenTb.toFixed(1)} / ${item.ratedTbwTb} TBW · 0 Medienfehler`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      );
    }

    if (widgetId === 'throughput-status') {
      return (
      <div key={widgetId} className={`grid grid-cols-1 lg:grid-cols-3 ${isCompact ? 'gap-4' : 'gap-6'}`}>
        <section className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Live-Durchsatz &amp; I/O-Auslastung
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                {metricMode === 'storage'
                  ? `Lesen ${latest.readMBs} MB/s · Schreiben ${latest.writeMBs} MB/s · ZFS ARC Hit-Rate ${state.pools[0]?.arcHitRatio ?? 96}%`
                  : `SMB3 Multichannel + NFS Aggregat: ${(latest.netMbps / 1000).toFixed(2)} Gbit/s (2 × 10GbE Mellanox)`}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg">
              <button
                type="button"
                onClick={() => setMetricMode('storage')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  metricMode === 'storage'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Speicher-I/O
              </button>
              <button
                type="button"
                onClick={() => setMetricMode('network')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  metricMode === 'network'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Netzwerk-Durchsatz
              </button>
            </div>
          </div>

          <div className="mt-5">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-48 overflow-visible"
              role="img"
              aria-label="Live Durchsatzdiagramm"
            >
              {[0.25, 0.5, 0.75, 1].map((step) => {
                const y = svgH - step * (svgH - 22) - 10;
                return (
                  <g key={step}>
                    <line
                      x1="0"
                      y1={y}
                      x2={svgW}
                      y2={y}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeDasharray="3 4"
                      strokeWidth="1"
                    />
                    <text
                      x="0"
                      y={y - 4}
                      className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                    >
                      {metricMode === 'storage'
                        ? `${Math.round(maxVal * step)} MB/s`
                        : `${((maxVal * step) / 1000).toFixed(0)} Gbit/s`}
                    </text>
                  </g>
                );
              })}

              <polygon
                points={`0,${svgH - 10} ${primaryLine} ${svgW},${svgH - 10}`}
                fill="#1793D1"
                fillOpacity="0.12"
              />
              <polyline
                fill="none"
                stroke="#1793D1"
                strokeWidth="2.2"
                strokeLinejoin="round"
                points={primaryLine}
              />

              {secondaryLine && (
                <polyline
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth="2"
                  strokeDasharray="5 3"
                  strokeLinejoin="round"
                  points={secondaryLine}
                />
              )}
            </svg>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-5">
                <span className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-[#1793D1] inline-block" />
                  {metricMode === 'storage' ? 'Lesedurchsatz (MB/s)' : 'Gesamt-Netzwerkdurchsatz (Mbit/s)'}
                </span>
                {metricMode === 'storage' && (
                  <span className="flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-teal-700 inline-block" />
                    Schreibdurchsatz (MB/s)
                  </span>
                )}
              </div>
              <span className="font-mono tabular-nums">Kernel {state.archKernel}</span>
            </div>
          </div>
        </section>

        {/* System Status Summary */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Arch Linux Systemstatus
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
              {state.hostname} · Laufzeit {state.uptimeText}
            </p>

            <dl className="mt-5 divide-y divide-slate-100 dark:divide-white/[0.07] text-sm">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-600 dark:text-slate-400">AD Kerberos / SSSD</dt>
                <dd className="font-medium text-emerald-700 dark:text-emerald-400 text-xs font-mono">
                  {state.directoryServices.adKerberos.joinedStatus} ({state.directoryServices.adKerberos.realm})
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-600 dark:text-slate-400">LDAP / RADIUS Auth</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200 text-xs font-mono">
                  {state.directoryServices.ldap.status} · RADIUS {state.directoryServices.radius.status}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-600 dark:text-slate-400">PXE UEFI Secure Boot</dt>
                <dd className="font-medium text-emerald-700 dark:text-emerald-400 text-xs font-mono">
                  {state.pxe.enabled
                    ? `${state.pxe.dhcpMode === 'proxy-dhcp' ? 'Proxy-DHCP' : 'DHCP'} · ${state.pxe.images.filter((i) => i.secureBootSigned).length} signiert`
                    : 'Deaktiviert'}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-600 dark:text-slate-400">Snapshot-Automation</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200 text-xs font-mono tabular-nums">
                  {activeSchedules} Richtlinien · {state.snapshots.length} Snapshots
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-600 dark:text-slate-400">Cloud-Backups</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200 text-xs font-mono tabular-nums">
                  {state.cloudBackups.filter((b) => b.enabled).length} aktive Jobs (AES-256)
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-600 dark:text-slate-400">WireGuard VPN</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200 text-xs font-mono tabular-nums">
                  {state.wireguard.interfaceName} · Port {state.wireguard.listenPort}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-white/[0.09] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:text-[#127bb0] transition-colors"
            >
              {connectionMode === 'live-host'
                ? 'Sicherung & Wiederherstellung öffnen'
                : 'Arch-Konfigurationen & Skript prüfen'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </div>
      );
    }

    if (widgetId === 'pools-backups') {
      return (
      <div key={widgetId} className={`grid grid-cols-1 xl:grid-cols-2 ${isCompact ? 'gap-4' : 'gap-6'}`}>
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Aktive Speicher-Pools (ZFS / Btrfs / XFS)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('storage')}
              className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
            >
              Alle verwalten
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Pool</th>
                  <th className="py-2.5 px-4 font-medium">Dateisystem</th>
                  <th className="py-2.5 px-4 font-medium text-right">Auslastung</th>
                  <th className="py-2.5 px-6 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {state.pools.map((pool) => {
                  const pct = Math.round((pool.usedGb / pool.totalGb) * 100);
                  return (
                    <tr
                      key={pool.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <td className="py-3 px-6">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{pool.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {pool.mountpoint}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{pool.fsType}</span>
                        <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                        <span>{pool.topology}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {(pool.usedGb / 1000).toFixed(2)} / {(pool.totalGb / 1000).toFixed(1)} TB ({pct}%)
                      </td>
                      <td className="py-3 px-6 text-right text-xs font-medium">
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <span className="relative flex h-2 w-2">
                            {pool.status === 'SCRUBBING' && (
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#4CC2FF] opacity-75" />
                            )}
                            <span
                              className={`relative inline-flex rounded-full h-2 w-2 ${
                                pool.status === 'ONLINE'
                                  ? 'bg-emerald-500'
                                  : pool.status === 'SCRUBBING'
                                  ? 'bg-[#4CC2FF]'
                                  : 'bg-amber-500'
                              }`}
                            />
                          </span>
                          <span
                            className={
                              pool.status === 'ONLINE'
                                ? 'bg-gradient-to-r from-emerald-600 to-teal-500 dark:from-emerald-400 dark:to-teal-300 bg-clip-text text-transparent font-semibold'
                                : pool.status === 'SCRUBBING'
                                ? 'bg-gradient-to-r from-[#0067C0] to-cyan-500 dark:from-[#4CC2FF] dark:to-cyan-300 bg-clip-text text-transparent font-semibold animate-pulse'
                                : 'bg-gradient-to-r from-amber-600 to-orange-500 dark:from-amber-400 dark:to-orange-300 bg-clip-text text-transparent font-semibold'
                            }
                          >
                            {pool.status}
                          </span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Automatisierte Cloud-Backups
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('backups')}
              className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
            >
              Jobs öffnen
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Auftrag</th>
                  <th className="py-2.5 px-4 font-medium">Ziel</th>
                  <th className="py-2.5 px-4 font-medium text-right">Letzter Lauf</th>
                  <th className="py-2.5 px-6 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {state.cloudBackups.map((job) => (
                  <tr
                    key={job.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04] transition-colors"
                  >
                    <td className="py-3 px-6">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{job.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {job.engine} · {job.scheduleLabel}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {job.provider}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {job.lastRun}
                    </td>
                    <td className="py-3 px-6 text-right text-xs font-medium">
                      <span
                        className={
                          job.lastStatus === 'Erfolgreich'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : job.lastStatus === 'Läuft'
                            ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {job.lastStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      );
    }

    if (widgetId === 'drive-bay-mini') {
      const bayDisks = state.disks.slice(0, 8);
      return (
        <section
          key={widgetId}
          className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Laufwerks-Slot-Übersicht &amp; S.M.A.R.T.-Status
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                ({state.disks.length} Laufwerke)
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('smartctl', 'drive-bays')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
            >
              Slot-Plan &amp; S.M.A.R.T.-Check öffnen
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {bayDisks.map((disk, idx) => {
              const isWarn = disk.healthStatus !== 'PASSED' || disk.temperatureC >= 52;
              return (
                <button
                  key={disk.id}
                  type="button"
                  onClick={() => onNavigate('smartctl', 'drive-bays')}
                  className={`text-left p-2.5 rounded-lg border transition-colors ${
                    isWarn
                      ? 'border-amber-400/60 dark:border-amber-500/40 bg-amber-500/[0.05]'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#050505] hover:border-[#0067C0]/60'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={
                        isWarn
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {disk.temperatureC}°C
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-700 dark:text-slate-300 truncate">
                    {disk.devicePath.replace('/dev/', '')}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {disk.interfaceType} · {disk.poolName || 'Frei'}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      );
    }

    if (widgetId === 'config-timemachine-mini') {
      return (
        <section
          key={widgetId}
          className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-4 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Konfigurations-Zeitreise, Diff &amp; 1-Klick-Rollback
              </h3>
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Host {state.hostname} · {state.pools.length} Pools ·{' '}
                {state.smbShares.length + state.nfsExports.length} Freigaben · {state.users.length} Benutzer · SHA-256 gesichert
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('arctis:open-dr-simulator'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/15 transition-colors whitespace-nowrap shrink-0"
            >
              DR-Simulator
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('arctis:open-config-diff-rollback'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/15 transition-colors whitespace-nowrap shrink-0"
            >
              /etc/arctisos Diff
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('arctis:open-fleet-compliance'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/15 transition-colors whitespace-nowrap shrink-0"
            >
              Flotten-Drift
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('arctis:open-compliance-drift'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              Compliance &amp; Drift
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('arctis:open-maintenance-preflight'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              Pre-Flight-Gate
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('arctis:open-incident-runbooks'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              Notfall-Runbooks
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('arctis:open-handover-passport'));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              Übergabe-Pass (HTML)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('system', 'timemachine')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              Zeitreise &amp; Diff öffnen
            </button>
          </div>
        </section>
      );
    }

    return null;
  };

  const pinnedFavorites = favoriteIds
    .map((id) => DASHBOARD_FAVORITE_CATALOG.find((item) => item.id === id))
    .filter((item): item is DashboardFavoriteItem => Boolean(item));

  const currentProfileDef = DASHBOARD_PROFILES[activeProfile];
  const profileFocusCards: Array<{
    id: string;
    label: string;
    value: string;
    detail: string;
    section: NavSectionId;
    subTab?: string;
    tone?: 'ok' | 'warn' | 'default';
  }> =
    activeProfile === 'heim'
      ? [
          {
            id: 'heim-vaults',
            label: 'Private Tresore & Schutz',
            value: `${state.users.length} Konten`,
            detail: 'gocryptfs & VeraCrypt bereit',
            section: 'files',
            subTab: 'private-safe',
            tone: 'ok',
          },
          {
            id: 'heim-media',
            label: 'Medien & Heim-Freigaben',
            value: `${activeSmbClients + activeNfsMounts} Clients`,
            detail: `${state.smbShares.length} SMB-Ordner · Galerie`,
            section: 'files',
            subTab: 'gallery',
          },
          {
            id: 'heim-backup',
            label: 'Automatische Sicherung',
            value: `${activeSchedules} Pläne`,
            detail: `${state.cloudBackups.length} Cloud/Ziel-Jobs`,
            section: 'backups',
            tone: activeSchedules > 0 ? 'ok' : 'warn',
          },
          {
            id: 'heim-print',
            label: 'Downloads & Druck/Scan',
            value: 'Aktiv',
            detail: 'AirPrint, SANE & Download-Queue',
            section: 'shares',
            subTab: 'print-scan',
          },
        ]
      : activeProfile === 'studio'
      ? [
          {
            id: 'studio-io',
            label: 'Live-Speicherdurchsatz',
            value: `${latest.readMBs} / ${latest.writeMBs} MB/s`,
            detail: 'Lesen / Schreiben · SSD-Tiering',
            section: 'storage',
            subTab: 'ssd-tiering',
            tone: 'ok',
          },
          {
            id: 'studio-nvme',
            label: 'NVMe-Spitzentemperatur',
            value: `${nvmeSummary.peakTempC || 38} °C`,
            detail: `${nvmeSummary.avgRemainingLife}% NAND-Rest · PWM-Kurve`,
            section: 'operations',
            subTab: 'energy-profile',
            tone: nvmeSummary.peakTempC >= nvmeSummary.nvmeWarnC ? 'warn' : 'ok',
          },
          {
            id: 'studio-pools',
            label: 'Pool-Auslastung',
            value: `${usedPct}%`,
            detail: `${state.pools.length} Pools · ${warningDisks.length} Warnungen`,
            section: 'storage',
            subTab: 'pools',
            tone: usedPct >= 85 || warningDisks.length > 0 ? 'warn' : 'default',
          },
          {
            id: 'studio-net',
            label: 'LAN-Durchsatz',
            value: `${(latest.netMbps / 1000).toFixed(1)} Gbit/s`,
            detail: '10GbE / SMB3 Multichannel',
            section: 'network',
            subTab: 'net-diag',
          },
        ]
      : [
          {
            id: 'homelab-sec',
            label: 'Sicherheits-Härtegrad',
            value: 'Zero-Trust',
            detail: 'Sicherheits-Berater, Audit & Syslog',
            section: 'identity',
            subTab: 'security-advisor',
            tone: 'ok',
          },
          {
            id: 'homelab-k3s',
            label: 'Container & K3s-Cluster',
            value: `${runningContainers} aktiv`,
            detail: `${state.dockerContainers.length} Workloads · K3s Studio`,
            section: 'docker',
            subTab: 'k3s',
          },
          {
            id: 'homelab-mesh',
            label: 'VPN & ZeroTier Mesh',
            value: `${activePeers} Peers`,
            detail: 'WireGuard, ZeroTier & Jump-Konsole',
            section: 'network',
            subTab: 'zerotier',
          },
          {
            id: 'homelab-v2v',
            label: 'KVM VMs & V2V-Migration',
            value: `${state.kvmVms.length} VMs`,
            detail: 'KVM-Snapshot, V2V & USB/IP',
            section: 'virtualization',
            subTab: 'v2v-migration',
          },
        ];

  return (
    <div className={isCompact ? 'space-y-4' : 'space-y-6'}>
      {/* Individuelle Dashboard-Profile (Heim, Homelab, Studio) — v3.5.0 Arktika Paruo */}
      <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {t('Dashboard-Profil')} · v3.5.0 Arktika Paruo
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 flex flex-wrap items-center gap-2">
              <span>{t(`Profil: ${currentProfileDef.label}`)}</span>
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                · {currentProfileDef.tagline}
              </span>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Dashboard-Profile"
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] shrink-0"
          >
            {(
              [
                { id: 'heim', label: 'Heim', Icon: Home },
                { id: 'homelab', label: 'Homelab', Icon: FlaskConical },
                { id: 'studio', label: 'Studio', Icon: Film },
              ] as const
            ).map(({ id, label, Icon }) => {
              const selected = activeProfile === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => selectDashboardProfile(id)}
                  className={`min-h-[32px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t(label)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1 border-t border-slate-100 dark:border-white/[0.07]">
          {profileFocusCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.section, card.subTab)}
              className="text-left rounded-lg border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/50 dark:bg-white/[0.02] hover:border-[#0067C0] dark:hover:border-[#4CC2FF]/60 px-3 py-2.5 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate">{card.label}</span>
                {card.id === 'heim-vaults' || card.id === 'homelab-sec' ? (
                  <Lock className="w-3 h-3 text-emerald-500 shrink-0" />
                ) : (
                  <ArrowRight className="w-3 h-3 shrink-0 opacity-60" />
                )}
              </div>
              <div
                className={`mt-1 text-sm sm:text-base font-semibold font-mono tabular-nums truncate ${
                  card.tone === 'ok'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : card.tone === 'warn'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {card.value}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {card.detail}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Top Pinned Favorites & Quick-Actions Bar (v2.94.0 / v3.5.0 / v3.11.0 Personalizable Command Bar) */}
      <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] px-3.5 py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
              <Star className="w-3.5 h-3.5 text-amber-500" />
              {t('Schnellaktionen & Favoriten')}
            </span>
            {pinnedFavorites.map((fav) => (
              <button
                key={fav.id}
                type="button"
                onClick={() => triggerFavoriteItem(fav)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  fav.kind === 'action'
                    ? 'border-[#0067C0]/30 dark:border-[#4CC2FF]/30 bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/15'
                    : 'border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#141414] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] text-slate-800 dark:text-slate-100'
                }`}
              >
                {fav.kind === 'action' ? (
                  <ShieldCheck className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                ) : fav.section === 'files' ? (
                  <FolderOpen className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                ) : fav.section === 'terminal' ? (
                  <Terminal className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                ) : fav.subTab === 'timemachine' ? (
                  <History className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                ) : (
                  <HardDrive className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                )}
                {fav.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 hidden sm:inline">
              {pinnedFavorites.length} angepinnt
            </span>
            <button
              type="button"
              onClick={() => setFavoritesEditorOpen((v) => !v)}
              className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
            >
              {favoritesEditorOpen ? 'Fertig' : 'Favoriten anpassen'}
            </button>
          </div>
        </div>

        {favoritesEditorOpen && (
          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.07] space-y-3">
            {/* Active Order Reordering Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Reihenfolge der angepinnten Schnellaktionen &amp; Favoriten
              </div>
              <button
                type="button"
                onClick={resetFavoritesToProfile}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Profil-Standard wiederherstellen
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pinnedFavorites.map((fav, idx) => (
                <div
                  key={`ord-${fav.id}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#141414] text-[11px]"
                >
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => reorderFavorite(fav.id, 'left')}
                    aria-label={`${fav.label} nach links`}
                    className="px-1 text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                  >
                    ←
                  </button>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{fav.label}</span>
                  <button
                    type="button"
                    disabled={idx === pinnedFavorites.length - 1}
                    onClick={() => reorderFavorite(fav.id, 'right')}
                    aria-label={`${fav.label} nach rechts`}
                    className="px-1 text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                  >
                    →
                  </button>
                </div>
              ))}
            </div>

            {/* Pin/Unpin Catalog */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Plattform-Schnellaktionen (1-Klick-Cockpits)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DASHBOARD_FAVORITE_CATALOG.filter((item) => item.kind === 'action').map((item) => {
                  const active = favoriteIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleFavoriteId(item.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Star className={`w-3 h-3 ${active ? 'fill-current' : ''}`} />
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 pt-1">
                Fachmodule
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DASHBOARD_FAVORITE_CATALOG.filter((item) => item.kind !== 'action').map((item) => {
                  const active = favoriteIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleFavoriteId(item.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Star className={`w-3 h-3 ${active ? 'fill-current' : ''}`} />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Dashboard Widget Customizer Bar (v2.80.0 / v2.94.0 / v3.5.0) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] text-xs">
        <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300 font-mono tabular-nums">
          <span className="font-sans font-semibold text-slate-900 dark:text-white">
            Dashboard-Ansicht
          </span>
          <span className="text-slate-400">·</span>
          <span>
            {visibleCount}/{widgetLayout.order.length} Widgets aktiv
          </span>
          <span className="text-slate-400">·</span>
          <span>{isCompact ? 'Kompakt' : 'Standard'}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#141414]">
            <button
              type="button"
              onClick={() => setDensity('comfortable')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                !isCompact
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => setDensity('compact')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                isCompact
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Kompakt
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCustomizerOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
              customizerOpen
                ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                : 'border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Dashboard anpassen
          </button>
        </div>
      </div>

      {customizerOpen && (
        <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Widgets sortieren &amp; ein-/ausblenden
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Änderungen werden sofort lokal und im Live-Host-Modus pro Benutzer am Server gesichert.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyWidgetPreset('all')}
                disabled={savingLayout}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Alle Widgets
              </button>
              <button
                type="button"
                onClick={() => applyWidgetPreset('storage-hw')}
                disabled={savingLayout}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Speicher &amp; Hardware
              </button>
              <button
                type="button"
                onClick={() => applyWidgetPreset('daily-compact')}
                disabled={savingLayout}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                Kompakt-Alltag
              </button>
              <button
                type="button"
                onClick={resetDashboardLayout}
                disabled={savingLayout}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Standard
              </button>
              <button
                type="button"
                onClick={() => {
                  void persistDashboardLayout(widgetLayout, true);
                  setCustomizerOpen(false);
                }}
                disabled={savingLayout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold"
              >
                <Check className="w-3.5 h-3.5" />
                Fertig
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {widgetLayout.order.map((wid, index) => {
              const def = DASHBOARD_WIDGET_DEFS.find((d) => d.id === wid);
              if (!def) return null;
              const isHidden = hiddenSet.has(wid);
              return (
                <div
                  key={wid}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                    isHidden
                      ? 'border-slate-200/70 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.02] opacity-60'
                      : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D0D0D]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {index + 1}. {def.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {def.hint}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveWidget(def.id, -1)}
                      title="Nach oben"
                      className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-35"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === widgetLayout.order.length - 1}
                      onClick={() => moveWidget(def.id, 1)}
                      title="Nach unten"
                      className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-35"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWidgetHidden(def.id)}
                      title={isHidden ? 'Einblenden' : 'Ausblenden'}
                      className={`p-1.5 rounded-md border transition-colors ${
                        isHidden
                          ? 'border-slate-200 dark:border-white/[0.12] text-slate-400'
                          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {isDailyMode && (
        <DailyFocusDeckPanel
          nasState={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          showAllExpertWidgets={showAllExpertWidgetsInDaily}
          onToggleShowAllExpertWidgets={() => setShowAllExpertWidgetsInDaily((v) => !v)}
          onNavigate={(section) => onNavigate(section)}
          onNotify={onNotify}
        />
      )}

      {(isDailyMode && !showAllExpertWidgetsInDaily
        ? widgetLayout.order.filter((wid) =>
            ['live-host-control', 'kpis', 'pools-backups'].includes(wid)
          )
        : widgetLayout.order
      ).map((wid) => renderWidget(wid as DashboardWidgetId))}
    </div>
  );
};
