import React, { useState } from 'react';
import {
  Clock,
  FolderOpen,
  HardDrive,
  Image,
  Link2,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { NasState, NavSectionId } from '../../types/nas';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface PrivateCloudPortalPanelProps {
  state: NasState;
  currentUsername: string;
  onNavigate: (section: NavSectionId, subTab?: string | null) => void;
  onExitPrivateCloud?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const PrivateCloudPortalPanel: React.FC<PrivateCloudPortalPanelProps> = ({
  state,
  currentUsername,
  onNavigate,
  onExitPrivateCloud,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const totalTb = state.pools.reduce((acc, p) => acc + (p.totalGb || 0), 0) / 1000;
  const usedTb = state.pools.reduce((acc, p) => acc + (p.usedGb || 0), 0) / 1000;
  const pct = totalTb > 0 ? Math.min(100, Math.round((usedTb / totalTb) * 100)) : 0;

  const tiles: Array<{
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    target: NavSectionId;
    subTab?: string;
  }> = [
    {
      title: 'Meine Dateien & Ordner',
      subtitle: `${state.smbShares.length} persönliche und geteilte Freigaben durchsuchen & hochladen`,
      icon: <FolderOpen className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />,
      target: 'files',
      subTab: 'files',
    },
    {
      title: 'Datei-Zeitmaschine (ZFS)',
      subtitle: 'Versehentlich überschriebene Dokumente aus stündlichen Snapshots zurückholen',
      icon: <Clock className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
      target: 'files',
      subTab: 'timemachine',
    },
    {
      title: 'Volltext-Suche & Vorschau',
      subtitle: 'Dokumente, Rechnungen und Notizen blitzschnell im Browser finden & lesen',
      icon: <Search className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />,
      target: 'files',
      subTab: 'search',
    },
    {
      title: 'Fotos & Handy-Backup',
      subtitle: 'Automatische Smartphone-Fotomediathek und privates Familienalbum',
      icon: <Image className="w-5 h-5 text-amber-500" />,
      target: 'files',
      subTab: 'gallery',
    },
    {
      title: 'Temporäre Freigabelinks',
      subtitle: 'Passwortgeschützte Download-Links mit Ablaufdatum erstellen & widerrufen',
      icon: <Link2 className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />,
      target: 'files',
      subTab: 'share-links',
    },
    {
      title: 'Papierkorb wiederherstellen',
      subtitle: 'Gelöschte SMB-Dateien direkt zurück an ihren ursprünglichen Speicherort holen',
      icon: <Trash2 className="w-5 h-5 text-slate-500" />,
      target: 'files',
      subTab: 'recycle',
    },
  ];

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Privat-Cloud-Portal (Familie & Team) Studio"
        subtitle="Aufgeräumte Alltags-Oberfläche für Dateien, Fotos, Volltextsuche, Freigabelinks & Snapshot-Zeitreise."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-private-cloud-summary.txt"
        buildReportText={() =>
          [
            `ArctisOS Privat-Cloud Übersicht (${state.hostname})`,
            `Benutzer: ${currentUsername} · Speicher: ${usedTb.toFixed(2)} / ${totalTb.toFixed(2)} TB (${pct} %)`,
            `Freigaben: ${state.smbShares.length} SMB · Snapshots: ${state.snapshots.length} · Module: ${tiles.length}`,
          ].join('\n')
        }
        kpis={[
          { label: 'Aktiver Benutzer', value: currentUsername, sublabel: state.hostname },
          { label: 'Speicherbelegung', value: `${pct} %`, sublabel: `${usedTb.toFixed(2)} / ${totalTb.toFixed(2)} TB`, tone: pct >= 85 ? 'warn' : 'ok' },
          { label: 'Freigaben', value: `${state.smbShares.length}`, sublabel: 'Persönlich & Team' },
          { label: 'Zeitreise-Snapshots', value: `${state.snapshots.length}`, sublabel: 'Selbst-Wiederherstellung', tone: 'ok' },
        ]}
        templates={[
          {
            id: 'pc-open-files',
            title: 'Meine Dateien sofort öffnen',
            description: 'Springt direkt in den Web-Dateimanager für Uploads, Ordner und Freigaben.',
            actionLabel: 'Dateien öffnen',
            onApply: () => onNavigate('files', 'files'),
          },
          {
            id: 'pc-open-photos',
            title: 'Foto-Galerie & Handy-Backup',
            description: 'Öffnet das private Familienalbum und Smartphone-Auto-Upload.',
            actionLabel: 'Fotos öffnen',
            onApply: () => onNavigate('files', 'gallery'),
          },
          {
            id: 'pc-open-timemachine',
            title: 'Datei-Zeitmaschine öffnen',
            description: 'Stellt versehentlich geänderte oder gelöschte Dokumente aus ZFS-Snapshots wieder her.',
            actionLabel: 'Zeitreise starten',
            onApply: () => onNavigate('files', 'timemachine'),
          },
        ]}
        expertChecks={[
          {
            id: 'pc-zfs-quota',
            title: 'Benutzer-Datasets & freie Kapazität prüfen',
            description: 'Listet Belegung und Quotas aller Home- und Team-Datasets.',
            command: 'zfs list -o name,used,avail,quota',
          },
          {
            id: 'pc-smb-shares',
            title: 'Aktive SMB-Freigabeverbindungen anzeigen',
            description: 'Zeigt aktuell verbundene Familien- und Team-Geräte auf Dateifreigaben.',
            command: 'smbstatus -S',
          },
          {
            id: 'pc-srv-dirs',
            title: 'Freigabe-Verzeichnisbaum prüfen',
            description: 'Listet die obersten Daten- und Home-Ordner unter /srv.',
            command: 'find /srv -maxdepth 2 -type d',
          },
        ]}
      />

      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Willkommen in deiner Privat-Cloud, {currentUsername}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Host {state.hostname} · Vereinfachte Familien- &amp; Team-Oberfläche ohne Admin-Menüs
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
              {usedTb.toFixed(2)} TB / {totalTb.toFixed(2)} TB ({pct} %)
            </div>
            <div className="w-40 h-1.5 bg-slate-100 dark:bg-white/[0.08] rounded-full overflow-hidden mt-1">
              <div className="h-full bg-[#0067C0] dark:bg-[#4CC2FF]" style={{ width: `${pct}%` }} />
            </div>
          </div>
          {onExitPrivateCloud && (
            <button
              type="button"
              onClick={onExitPrivateCloud}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              Zur Vollansicht wechseln
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {tiles.map((tile) => (
          <button
            key={tile.title}
            type="button"
            onClick={() => onNavigate(tile.target, tile.subTab)}
            className="text-left bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] rounded-xl p-5 transition-colors space-y-2.5"
          >
            <div>{tile.icon}</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">{tile.title}</div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{tile.subtitle}</p>
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          Deine Daten liegen lokal auf deinem eigenen Arch-Linux-NAS — kein Drittanbieter-Cloud-Speicher.
        </span>
        <span className="inline-flex items-center gap-3 font-mono">
          <span className="inline-flex items-center gap-1">
            <HardDrive className="w-3.5 h-3.5" />
            {state.pools.length} Pools
          </span>
          <span className="inline-flex items-center gap-1">
            <Smartphone className="w-3.5 h-3.5" />
            PWA bereit
          </span>
        </span>
      </div>
    </div>
  );
};
