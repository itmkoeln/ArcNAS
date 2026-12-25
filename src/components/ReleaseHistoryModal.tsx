import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  GitCommitHorizontal,
  Layers,
  Scale,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  ARCTIS_BUILD_CODE,
  ARCTIS_CURRENT_VERSION,
  ARCTIS_LATEST_RELEASE,
  ARCTIS_RELEASE_HISTORY_ASC,
  ARCTIS_RELEASE_HISTORY_DESC,
  ARCTIS_TOTAL_FEATURES,
  ARCTIS_TOTAL_ITERATIONS,
  FeatureCategory,
  generateChangelogMarkdown,
} from '../data/releaseHistory';
import {
  ARCTIS_COPYRIGHT,
  ARCTIS_TOTAL_THIRD_PARTY,
  generateThirdPartyNoticesText,
  LicenseScope,
  SPDX_LICENSE_SUMMARIES,
  THIRD_PARTY_LICENSES,
} from '../data/thirdPartyLicenses';
import { ArctisLogo } from './ArctisLogo';

export type AboutDialogTab = 'history' | 'licenses';

interface ReleaseHistoryModalProps {
  open: boolean;
  initialTab?: AboutDialogTab;
  onClose: () => void;
}

const CATEGORIES: Array<'Alle' | FeatureCategory> = [
  'Alle',
  'Speicher & ZFS',
  'Diagnose & UI',
  'ISO & Boot',
  'Netzwerk & VPN',
  'Virtualisierung',
  'System & Sicherheit',
];

const LICENSE_SCOPES: Array<'Alle' | LicenseScope> = [
  'Alle',
  'WebGUI & Frontend',
  'Arch Linux & NAS Stack',
];

export const ReleaseHistoryModal: React.FC<ReleaseHistoryModalProps> = ({
  open,
  initialTab = 'history',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<AboutDialogTab>(initialTab);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [categoryFilter, setCategoryFilter] = useState<'Alle' | FeatureCategory>('Alle');
  const [searchQuery, setSearchQuery] = useState('');

  const [licenseScope, setLicenseScope] = useState<'Alle' | LicenseScope>('Alle');
  const [licenseQuery, setLicenseQuery] = useState('');
  const [expandedLicenseIds, setExpandedLicenseIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const growthChartData = useMemo(
    () =>
      ARCTIS_RELEASE_HISTORY_ASC.map((r) => ({
        version: `v${r.version}`,
        cumulative: r.cumulativeFeatureCount,
        added: r.addedCount,
        codename: r.codename,
      })),
    []
  );

  const visibleReleases = useMemo(() => {
    const base = sortOrder === 'desc' ? ARCTIS_RELEASE_HISTORY_DESC : ARCTIS_RELEASE_HISTORY_ASC;
    const q = searchQuery.trim().toLowerCase();

    return base
      .map((rel) => {
        const matchedFeatures = rel.features.filter((f) => {
          if (categoryFilter !== 'Alle' && f.category !== categoryFilter) return false;
          if (
            q &&
            !f.title.toLowerCase().includes(q) &&
            !rel.version.toLowerCase().includes(q) &&
            !rel.codename.toLowerCase().includes(q) &&
            !String(f.number).includes(q.replace('#', ''))
          ) {
            return false;
          }
          return true;
        });
        return { ...rel, matchedFeatures };
      })
      .filter((rel) => rel.matchedFeatures.length > 0);
  }, [sortOrder, categoryFilter, searchQuery]);

  const visibleLicenses = useMemo(() => {
    const q = licenseQuery.trim().toLowerCase();
    return THIRD_PARTY_LICENSES.filter((item) => {
      if (licenseScope !== 'Alle' && item.scope !== licenseScope) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.version.toLowerCase().includes(q) &&
        !item.license.toLowerCase().includes(q) &&
        !item.author.toLowerCase().includes(q) &&
        !item.purpose.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [licenseScope, licenseQuery]);

  if (!open) return null;

  const triggerTextDownload = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadChangelog = () => {
    triggerTextDownload(
      generateChangelogMarkdown(),
      `ArctisOS-v${ARCTIS_CURRENT_VERSION}-CHANGELOG.md`,
      'text/markdown;charset=utf-8'
    );
  };

  const handleDownloadThirdPartyNotices = () => {
    triggerTextDownload(
      generateThirdPartyNoticesText(ARCTIS_CURRENT_VERSION),
      `ArctisOS-v${ARCTIS_CURRENT_VERSION}-THIRD-PARTY-NOTICES.txt`,
      'text/plain;charset=utf-8'
    );
  };

  const toggleLicenseRow = (id: string) => {
    setExpandedLicenseIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Über ArctisOS — Versionen, Feature-Historie und Third-Party License Notes"
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: Über ArctisOS + Copyright */}
        <div className="px-6 pt-5 pb-3 border-b border-slate-200 dark:border-white/[0.09] space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <ArctisLogo className="w-8 h-8 shrink-0 mt-0.5" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                    Über ArctisOS NAS
                  </h2>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono text-xs font-semibold text-[#0077e6] dark:text-[#4CC2FF]">
                    v{ARCTIS_CURRENT_VERSION} ({ARCTIS_LATEST_RELEASE.codename})
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-medium">
                  {ARCTIS_COPYRIGHT}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  Build {ARCTIS_BUILD_CODE} · {ARCTIS_TOTAL_FEATURES} Features (#01–#{ARCTIS_TOTAL_FEATURES}) · {ARCTIS_TOTAL_THIRD_PARTY} Third-Party-Komponenten
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeTab === 'history' ? (
                <button
                  type="button"
                  onClick={handleDownloadChangelog}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CHANGELOG.md</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDownloadThirdPartyNotices}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>THIRD-PARTY-NOTICES.txt</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Schließen"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-1 -mb-3">
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors ${
                activeTab === 'history'
                  ? 'border-[#0077e6] dark:border-[#4CC2FF] text-[#0077e6] dark:text-[#4CC2FF] font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Versions-Historie</span>
              <span className="font-mono text-[11px] opacity-80 tabular-nums">
                ({ARCTIS_TOTAL_FEATURES})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('licenses')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors ${
                activeTab === 'licenses'
                  ? 'border-[#0077e6] dark:border-[#4CC2FF] text-[#0077e6] dark:text-[#4CC2FF] font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Third-Party License Notes</span>
              <span className="font-mono text-[11px] opacity-80 tabular-nums">
                ({ARCTIS_TOTAL_THIRD_PARTY})
              </span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'history' ? (
            <>
              {/* Current Release Greyscale Esperanto Animal Banner */}
              {ARCTIS_LATEST_RELEASE.mascotImage && (
                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-black h-36 sm:h-44 flex items-end">
                  <img
                    src={ARCTIS_LATEST_RELEASE.mascotImage}
                    alt={`${ARCTIS_LATEST_RELEASE.codename}${ARCTIS_LATEST_RELEASE.animalNameDe ? ` — ${ARCTIS_LATEST_RELEASE.animalNameDe}` : ''}`}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-[72%_center] grayscale opacity-90"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/45 to-transparent" />
                  <div className="relative z-10 p-4 sm:p-5 max-w-md space-y-1">
                    <div className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
                      Release-Tier · Esperanto Edition
                    </div>
                    <div className="text-lg sm:text-xl font-semibold text-white tracking-tight">
                      v{ARCTIS_CURRENT_VERSION} — {ARCTIS_LATEST_RELEASE.codename}
                    </div>
                    <div className="text-xs text-slate-300">
                      {ARCTIS_LATEST_RELEASE.animalNameDe
                        ? `${ARCTIS_LATEST_RELEASE.animalNameDe} · Monochromes Greyscale-Artwork`
                        : 'Monochromes Greyscale-Artwork'}
                    </div>
                  </div>
                </div>
              )}

              {/* 3-KPI Strip + Cumulative Growth Curve */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Aktuelles Release</span>
                      <Sparkles className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                    </div>
                    <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                      v{ARCTIS_CURRENT_VERSION}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {ARCTIS_LATEST_RELEASE.date} · {ARCTIS_LATEST_RELEASE.channel}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Features kumulativ</span>
                      <Layers className="w-3.5 h-3.5 text-emerald-500" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-xl font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                        {ARCTIS_TOTAL_FEATURES}
                      </span>
                      <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                        +{ARCTIS_LATEST_RELEASE.addedCount} in v{ARCTIS_CURRENT_VERSION}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Fortlaufend #01 → #{ARCTIS_TOTAL_FEATURES}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Version-Iterationen</span>
                      <GitCommitHorizontal className="w-3.5 h-3.5 text-amber-500" />
                    </div>
                    <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                      {ARCTIS_TOTAL_ITERATIONS}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      v0.1.0 → v{ARCTIS_CURRENT_VERSION}
                    </div>
                  </div>
                </div>

                {/* Increasing Feature Growth Chart */}
                <div className="lg:col-span-8 p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Kumulatives Feature-Wachstum je Version
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      3 → {ARCTIS_TOTAL_FEATURES} Features
                    </span>
                  </div>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={growthChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                        <defs>
                          <linearGradient id="arctisFeatureGrowth" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0077e6" stopOpacity={0.32} />
                            <stop offset="95%" stopColor="#0077e6" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                        <XAxis
                          dataKey="version"
                          tick={{ fontSize: 10, fill: '#94a3b8' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          domain={[0, Math.ceil((ARCTIS_TOTAL_FEATURES + 4) / 5) * 5]}
                          tick={{ fontSize: 10, fill: '#94a3b8' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0A0A0A',
                            border: '1px solid rgba(255,255,255,0.14)',
                            borderRadius: '8px',
                            fontSize: '11px',
                            color: '#f8fafc',
                          }}
                          formatter={(value, _name, item) => [
                            `${value} Features gesamt (+${item?.payload?.added ?? 0} neu)`,
                            item?.payload?.codename ?? 'Release',
                          ]}
                        />
                        <Area
                          type="monotone"
                          dataKey="cumulative"
                          stroke="#0077e6"
                          strokeWidth={2.2}
                          fill="url(#arctisFeatureGrowth)"
                          dot={{ r: 3, fill: '#4CC2FF', strokeWidth: 0 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Filter & Sort Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                        categoryFilter === cat
                          ? 'border-[#0077e6] dark:border-[#4CC2FF] bg-[#0077e6]/10 dark:bg-[#4CC2FF]/15 text-[#0077e6] dark:text-[#4CC2FF] font-semibold'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Feature oder #Nr suchen..."
                      className="pl-8 pr-3 py-1.5 w-48 rounded-lg text-xs bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white focus:outline-none focus:border-[#0077e6]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>
                      {sortOrder === 'desc'
                        ? 'Neueste zuerst'
                        : `v0.1.0 → v${ARCTIS_CURRENT_VERSION}`}
                    </span>
                  </button>
                </div>
              </div>

              {/* Release Iteration Timeline */}
              <div className="space-y-3">
                {visibleReleases.map((rel) => {
                  const isLatest = rel.version === ARCTIS_CURRENT_VERSION;
                  return (
                    <div
                      key={rel.version}
                      className={`rounded-xl border p-4 ${
                        isLatest
                          ? 'border-[#0077e6]/45 dark:border-[#4CC2FF]/35 bg-[#0077e6]/[0.03] dark:bg-[#4CC2FF]/[0.04]'
                          : 'border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#080808]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-white/[0.07]">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {rel.mascotImage && (
                            <img
                              src={rel.mascotImage}
                              alt={rel.codename}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className={`w-12 h-8 rounded object-cover ${
                                rel.isWidescreenHero ? 'object-[72%_center]' : 'object-center'
                              } grayscale border border-slate-300/80 dark:border-white/15 bg-black shrink-0`}
                            />
                          )}
                          <span className="font-mono text-sm font-bold text-slate-950 dark:text-white tabular-nums">
                            v{rel.version}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {rel.codename}
                            {rel.animalNameDe ? ` (${rel.animalNameDe})` : ''}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            Iteration {rel.iterationIndex}/{ARCTIS_TOTAL_ITERATIONS}
                          </span>
                          {isLatest && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700">·</span>
                              <span className="font-mono font-semibold text-[#0077e6] dark:text-[#4CC2FF]">
                                Aktuell
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            +{rel.addedCount} neu
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="text-slate-900 dark:text-slate-100 font-semibold">
                            Gesamt: {rel.cumulativeFeatureCount} Features
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="text-slate-500 dark:text-slate-400">{rel.date}</span>
                        </div>
                      </div>

                      <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
                        {rel.summary}
                      </p>

                      <ul className="mt-3 space-y-1.5 text-xs">
                        {rel.matchedFeatures.map((feat) => (
                          <li
                            key={feat.number}
                            className="flex items-baseline justify-between gap-3 py-1 px-2 rounded-md bg-slate-50/70 dark:bg-white/[0.02]"
                          >
                            <div className="flex items-baseline gap-2.5 min-w-0">
                              <span className="font-mono text-[11px] font-bold tabular-nums text-[#0077e6] dark:text-[#4CC2FF] shrink-0">
                                #{String(feat.number).padStart(2, '0')}
                              </span>
                              <span className="text-slate-800 dark:text-slate-200">{feat.title}</span>
                            </div>
                            <span className="font-mono text-[10.5px] text-slate-400 dark:text-slate-500 shrink-0 hidden sm:inline">
                              {feat.category}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* Third-Party License Notes Tab */
            <div className="space-y-5">
              {/* Copyright & Notice Banner */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-950 dark:text-white">
                    {ARCTIS_COPYRIGHT}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {visibleLicenses.length} / {ARCTIS_TOTAL_THIRD_PARTY} Komponenten
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  ArctisOS integriert Open-Source-Bibliotheken für die Weboberfläche sowie bewährte
                  Arch-Linux- und Storage-Komponenten. Alle nachfolgenden Drittanbieter-Komponenten
                  unterliegen den jeweiligen Open-Source-Lizenzen ihrer Urheber.
                </p>
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {LICENSE_SCOPES.map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setLicenseScope(scope)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                        licenseScope === scope
                          ? 'border-[#0077e6] dark:border-[#4CC2FF] bg-[#0077e6]/10 dark:bg-[#4CC2FF]/15 text-[#0077e6] dark:text-[#4CC2FF] font-semibold'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {scope}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={licenseQuery}
                    onChange={(e) => setLicenseQuery(e.target.value)}
                    placeholder="Paket, Version, Autor oder Lizenz..."
                    className="pl-8 pr-3 py-1.5 w-56 rounded-lg text-xs bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white focus:outline-none focus:border-[#0077e6]"
                  />
                </div>
              </div>

              {/* License List */}
              <div className="divide-y divide-slate-200 dark:divide-white/[0.08] rounded-xl border border-slate-200 dark:border-white/[0.09] overflow-hidden bg-white dark:bg-[#080808]">
                {visibleLicenses.map((item) => {
                  const isExpanded = Boolean(expandedLicenseIds[item.id]);
                  const spdx = SPDX_LICENSE_SUMMARIES[item.license];
                  return (
                    <div key={item.id} className="text-xs">
                      <button
                        type="button"
                        onClick={() => toggleLicenseRow(item.id)}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {item.name}
                              </span>
                              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 tabular-nums">
                                v{item.version}
                              </span>
                              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">
                                ·
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline truncate">
                                {item.author}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                              {item.purpose}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px]">
                          <span className="text-slate-400 dark:text-slate-500 hidden md:inline">
                            {item.scope}
                          </span>
                          <span className="font-semibold text-[#0077e6] dark:text-[#4CC2FF]">
                            {item.license}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-10 pb-4 pt-1 bg-slate-50/70 dark:bg-[#050505] space-y-2 border-t border-slate-100 dark:border-white/[0.06]">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                            <span>
                              <strong className="font-semibold text-slate-800 dark:text-slate-100">
                                Version:
                              </strong>{' '}
                              <span className="font-mono">{item.version}</span>
                            </span>
                            <span>
                              <strong className="font-semibold text-slate-800 dark:text-slate-100">
                                Lizenz:
                              </strong>{' '}
                              {spdx.fullName} ({item.license})
                            </span>
                            <span>
                              <strong className="font-semibold text-slate-800 dark:text-slate-100">
                                Urheber:
                              </strong>{' '}
                              {item.author}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                            {spdx.summary}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            <strong className="font-semibold text-slate-700 dark:text-slate-300">
                              Hinweis zur Weitergabe:
                            </strong>{' '}
                            {spdx.obligations}
                          </p>
                          <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] font-mono">
                            <a
                              href={item.homepage}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#0077e6] dark:text-[#4CC2FF] hover:underline"
                            >
                              <span>Projektseite</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <a
                              href={spdx.spdxUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#0077e6] dark:text-[#4CC2FF] hover:underline"
                            >
                              <span>Offizieller SPDX-Lizenztext ({item.license})</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Copyright Bar */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-white/[0.09] bg-slate-50/80 dark:bg-[#060606] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {ARCTIS_COPYRIGHT} · Alle Rechte vorbehalten.
          </span>
          <span className="font-mono tabular-nums">
            ArctisOS v{ARCTIS_CURRENT_VERSION} · Arch Linux NAS Platform
          </span>
        </div>
      </div>
    </div>
  );
};
