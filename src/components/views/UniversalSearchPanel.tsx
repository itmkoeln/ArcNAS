import React, { useMemo, useState } from 'react';
import {
  File,
  FileCode2,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  LiveConnectionMode,
  LiveFileRoot,
  runLiveUniversalSearch,
  UniversalSearchHit,
  UniversalSearchKind,
  UniversalSearchResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface UniversalSearchPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  roots: LiveFileRoot[];
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  onOpenFolder?: (dirPath: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_SEARCH_HITS: UniversalSearchHit[] = [
  {
    path: '/srv/dokumente/Steuererklaerung-2026.pdf',
    dir: '/srv/dokumente',
    name: 'Steuererklaerung-2026.pdf',
    ext: '.pdf',
    kind: 'pdf',
    sizeBytes: 482_120,
    mtimeIso: new Date(Date.now() - 2 * 86400 * 1000).toISOString(),
    matchType: 'both',
    matchLine: 3,
    snippet: '…Anlage N und Belege für das Kalenderjahr 2026 wurden vollständig auf dem NAS archiviert…',
  },
  {
    path: '/srv/dokumente/Heimnetz-Passwortplan.md',
    dir: '/srv/dokumente',
    name: 'Heimnetz-Passwortplan.md',
    ext: '.md',
    kind: 'documents',
    sizeBytes: 4_820,
    mtimeIso: new Date(Date.now() - 5 * 86400 * 1000).toISOString(),
    matchType: 'content',
    matchLine: 14,
    snippet: '…Router-Backup, WireGuard-Zugang und Familien-NAS Freigaben liegen verschlüsselt im Tresor…',
  },
  {
    path: '/srv/fotos/Sommerurlaub-Nordsee-014.jpg',
    dir: '/srv/fotos',
    name: 'Sommerurlaub-Nordsee-014.jpg',
    ext: '.jpg',
    kind: 'images',
    sizeBytes: 4_920_400,
    mtimeIso: new Date(Date.now() - 18 * 86400 * 1000).toISOString(),
    matchType: 'filename',
    matchLine: null,
    snippet: null,
  },
  {
    path: '/srv/backups/compose-immich.yml',
    dir: '/srv/backups',
    name: 'compose-immich.yml',
    ext: '.yml',
    kind: 'code',
    sizeBytes: 2_610,
    mtimeIso: new Date(Date.now() - 1 * 86400 * 1000).toISOString(),
    matchType: 'content',
    matchLine: 8,
    snippet: '…UPLOAD_LOCATION=/srv/fotos/handy · Automatische Sicherung für iPhone & Android…',
  },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const cleanQ = query.trim();
  if (!cleanQ) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = cleanQ.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerQ, cursor);
  let keyIdx = 0;
  while (matchIdx !== -1 && keyIdx < 16) {
    if (matchIdx > cursor) {
      parts.push(<React.Fragment key={`t-${keyIdx}`}>{text.slice(cursor, matchIdx)}</React.Fragment>);
    }
    parts.push(
      <mark
        key={`m-${keyIdx}`}
        className="bg-[#0067C0]/20 dark:bg-[#4CC2FF]/25 text-slate-900 dark:text-white rounded px-0.5 font-medium"
      >
        {text.slice(matchIdx, matchIdx + cleanQ.length)}
      </mark>
    );
    cursor = matchIdx + cleanQ.length;
    matchIdx = lowerText.indexOf(lowerQ, cursor);
    keyIdx += 1;
  }
  if (cursor < text.length) {
    parts.push(<React.Fragment key="tail">{text.slice(cursor)}</React.Fragment>);
  }
  return parts;
}

function kindIcon(kind: UniversalSearchHit['kind']) {
  switch (kind) {
    case 'pdf':
    case 'documents':
      return <FileText className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />;
    case 'images':
      return <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
    case 'videos':
      return <Film className="w-4 h-4 text-violet-600 dark:text-violet-400" />;
    case 'code':
      return <FileCode2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
    default:
      return <File className="w-4 h-4 text-slate-500" />;
  }
}

export const UniversalSearchPanel: React.FC<UniversalSearchPanelProps> = ({
  connectionMode,
  adminToken,
  roots,
  onRequireAuth,
  onNotify,
  onOpenFolder,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [query, setQuery] = useState('');
  const [selectedRoot, setSelectedRoot] = useState('');
  const [kind, setKind] = useState<UniversalSearchKind>('all');
  const [modifiedDays, setModifiedDays] = useState<number>(0);
  const [minSizeKb, setMinSizeKb] = useState<number>(0);
  const [searchContent, setSearchContent] = useState<boolean>(true);

  const [searching, setSearching] = useState(false);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [response, setResponse] = useState<UniversalSearchResponse | null>(null);

  const kindOptions: Array<{ id: UniversalSearchKind; label: string }> = useMemo(
    () => [
      { id: 'all', label: 'Alle Dateien' },
      { id: 'documents', label: 'Dokumente' },
      { id: 'pdf', label: 'PDF' },
      { id: 'images', label: 'Bilder' },
      { id: 'videos', label: 'Videos' },
      { id: 'code', label: 'Code & Text' },
    ],
    []
  );

  const executeSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanQ = query.trim();
    if (!cleanQ) {
      onNotify('Bitte gib einen Suchbegriff ein (z. B. Dateiname oder Wort aus einem Dokument).');
      return;
    }

    if (!isLive) {
      const qLower = cleanQ.toLowerCase();
      const filtered = PREVIEW_SEARCH_HITS.filter((hit) => {
        if (kind !== 'all') {
          if (kind === 'documents' && hit.kind !== 'documents' && hit.kind !== 'pdf') return false;
          if (kind !== 'documents' && hit.kind !== kind) return false;
        }
        if (minSizeKb > 0 && hit.sizeBytes < minSizeKb * 1024) return false;
        const inName = hit.name.toLowerCase().includes(qLower) || hit.path.toLowerCase().includes(qLower);
        const inSnippet = searchContent && (hit.snippet || '').toLowerCase().includes(qLower);
        return inName || inSnippet;
      });
      setResponse({
        ok: true,
        query: cleanQ,
        kind,
        searchedRoots: ['/srv/dokumente', '/srv/fotos', '/srv/backups'],
        scannedFiles: 142,
        truncated: false,
        durationMs: 18,
        pdfSearchAvailable: true,
        results: filtered,
      });
      return;
    }

    setSearching(true);
    setErrorMsg(null);
    setAuthNeeded(false);
    try {
      const data = await runLiveUniversalSearch(adminToken, {
        query: cleanQ,
        rootPath: selectedRoot || undefined,
        kind,
        modifiedDays,
        minSizeKb,
        searchContent,
        limit: 60,
      });
      setResponse(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Suche fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Universal Search & Volltext-Index Studio"
        subtitle="Blitzschnelle Volltext- & PDF-Dateisuche über alle NAS-Freigaben mit Datums-, Typ- und Größenfiltern."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-universal-search.txt"
        buildReportText={() =>
          [
            `ArctisOS Universal Search Protokoll`,
            `Suchbegriff: ${response?.query || query || '(keiner)'} · Filter: ${kind} · Volltext: ${searchContent ? 'Ja' : 'Nein'}`,
            `Durchsuchte Freigaben: ${roots.length || 3} · Treffer: ${response?.results.length ?? 0} · Dauer: ${response?.durationMs ?? 0} ms`,
            ...(response?.results || []).map((h) => `  [${h.kind.toUpperCase()}] ${h.path} (${formatBytes(h.sizeBytes)})`),
          ].join('\n')
        }
        kpis={[
          { label: 'Freigabe-Wurzeln', value: `${roots.length || 3}`, sublabel: selectedRoot || 'Alle NAS-Freigaben' },
          { label: 'Such-Treffer', value: `${response?.results.length ?? 0}`, sublabel: response ? `${response.scannedFiles} geprüft` : 'Bereit', tone: response && response.results.length > 0 ? 'ok' : 'default' },
          { label: 'PDF-Volltext', value: searchContent ? 'Aktiv' : 'Nur Namen', sublabel: response?.pdfSearchAvailable === false ? 'poppler optional' : 'pdftotext bereit', tone: searchContent ? 'ok' : 'default' },
          { label: 'Modus', value: isLive ? 'Live-Host' : 'Vorschau', sublabel: response ? `${response.durationMs} ms` : 'Sofortsuche' },
        ]}
        templates={[
          {
            id: 'usearch-tax-pdf',
            title: 'Steuer- & PDF-Belege (Volltext)',
            description: 'Setzt den PDF-Filter inkl. Inhalts-Suche und lädt eine Beispiel-Abfrage für Belege.',
            actionLabel: 'PDF-Suche laden',
            onApply: () => {
              setKind('pdf');
              setSearchContent(true);
              setQuery('Steuer');
              onNotify('PDF-Volltext-Suchvorlage („Steuer“) vorbereitet.');
            },
          },
          {
            id: 'usearch-recent-large',
            title: 'Große neue Dateien (7 Tage, >1 MB)',
            description: 'Findet rasch große Medien-, Backup- oder Projektdateien der letzten Woche.',
            actionLabel: 'Filter setzen',
            onApply: () => {
              setKind('all');
              setModifiedDays(7);
              setMinSizeKb(1024);
              onNotify('Filter auf letzte 7 Tage & ab 1 MB gesetzt.');
            },
          },
          {
            id: 'usearch-configs',
            title: 'Compose- & Konfigurationsdateien',
            description: 'Durchsucht YAML-, JSON- und Markdown-Dateien nach Diensten wie WireGuard oder Immich.',
            actionLabel: 'Code-Suche laden',
            onApply: () => {
              setKind('code');
              setSearchContent(true);
              setQuery('immich');
              onNotify('Code- & Konfigurationssuche („immich“) vorbereitet.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'usearch-rg',
            title: 'Ripgrep Volltext-Suche über /srv',
            command: 'rg -n --hidden --glob \'!.git\' "Steuer" /srv',
            description: 'Durchsucht Millionen Zeilen Code, Markdown und Logs in Millisekunden.',
          },
          {
            id: 'usearch-pdf',
            title: 'PDF-Textextraktion prüfen (poppler)',
            command: 'pdftotext /srv/dokumente/Steuererklaerung-2026.pdf - | head -n 40',
            description: 'Verifiziert, ob PDF-Dokumente durchsuchbaren Text oder OCR enthalten.',
          },
          {
            id: 'usearch-find',
            title: 'Große aktuelle Dateien per find ermitteln',
            command: 'find /srv -type f -mtime -7 -size +1M',
            description: 'Listet alle Dateien >1 MB auf, die in den letzten 7 Tagen geändert wurden.',
          },
        ]}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Universal Search — Zentrale Volltext-Dateisuche
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Findet blitzschnell Dateien auf allen NAS-Freigaben — nach Dateinamen und direkt im Inhalt von Text-, Markdown-, JSON-, CSV- und PDF-Dokumenten.
            </p>
          </div>
          {response && (
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {response.scannedFiles.toLocaleString('de-DE')} Dateien geprüft · {response.durationMs} ms
            </div>
          )}
        </div>

        <form onSubmit={executeSearch} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="z. B. Steuer 2026, Rechnung, Urlaub, WireGuard oder Dateiname…"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-[#121212] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0] dark:focus:border-[#4CC2FF]"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#0067C0] hover:bg-[#005A9E] text-white rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {searching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              {searching ? 'Suche läuft…' : 'NAS durchsuchen'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {kindOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKind(opt.id)}
                className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
                  kind === opt.id
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Suchbereich
              </label>
              <select
                value={selectedRoot}
                onChange={(e) => setSelectedRoot(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-800 dark:text-slate-200"
              >
                <option value="">Alle NAS-Freigaben</option>
                {roots.map((r) => (
                  <option key={r.path} value={r.path}>
                    {r.label} ({r.path})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Zeitraum (geändert)
              </label>
              <select
                value={modifiedDays}
                onChange={(e) => setModifiedDays(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-800 dark:text-slate-200"
              >
                <option value={0}>Jederzeit</option>
                <option value={7}>Letzte 7 Tage</option>
                <option value={30}>Letzte 30 Tage</option>
                <option value={365}>Letztes Jahr</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Mindestgröße
              </label>
              <select
                value={minSizeKb}
                onChange={(e) => setMinSizeKb(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-800 dark:text-slate-200"
              >
                <option value={0}>Alle Größen</option>
                <option value={100}>Ab 100 KB</option>
                <option value={1024}>Ab 1 MB</option>
                <option value={51200}>Ab 50 MB</option>
              </select>
            </div>

            <div className="flex items-end">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-1.5">
                <input
                  type="checkbox"
                  checked={searchContent}
                  onChange={(e) => setSearchContent(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-[#0067C0]"
                />
                Auch in Dateiinhalten & PDFs suchen
              </label>
            </div>
          </div>
        </form>

        {authNeeded && (
          <div className="flex items-center justify-between gap-3 p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
            <span className="flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              Für die Volltext-Suche auf dem Live-NAS ist die Admin-Anmeldung erforderlich.
            </span>
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-3 py-1.5 bg-[#0067C0] text-white rounded-md font-medium whitespace-nowrap"
            >
              Jetzt anmelden
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
      </section>

      {response && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {response.results.length} Treffer für „{response.query}“
              {response.truncated && (
                <span className="ml-2 text-xs font-normal text-amber-600 dark:text-amber-400">
                  (Ergebnisse begrenzt — Suchbegriff oder Ordner verfeinern)
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              PDF-Volltext: {response.pdfSearchAvailable ? 'Aktiv (pdftotext)' : 'Optional (poppler nachinstallierbar)'}
            </div>
          </div>

          {response.results.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Keine passenden Dateien oder Textstellen gefunden. Versuche einen kürzeren Begriff oder wähle „Alle Dateien“.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {response.results.map((hit) => (
                <div
                  key={hit.path}
                  className="px-6 py-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.03] transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {kindIcon(hit.kind)}
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-all">
                        {renderHighlightedText(hit.name, response.query)}
                      </span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300">
                        {hit.matchType === 'both'
                          ? 'Name & Inhalt'
                          : hit.matchType === 'content'
                          ? `Im Inhalt${hit.matchLine ? ` · Zeile ${hit.matchLine}` : ''}`
                          : 'Dateiname'}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                      {hit.dir} · {formatBytes(hit.sizeBytes)} ·{' '}
                      {new Date(hit.mtimeIso).toLocaleDateString('de-DE')}
                    </div>
                    {hit.snippet && (
                      <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#121212] border border-slate-200/70 dark:border-white/[0.07] rounded-lg px-3 py-2 leading-relaxed">
                        {renderHighlightedText(hit.snippet, response.query)}
                      </p>
                    )}
                  </div>

                  {onOpenFolder && (
                    <button
                      type="button"
                      onClick={() => onOpenFolder(hit.dir)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      Ordner öffnen
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
