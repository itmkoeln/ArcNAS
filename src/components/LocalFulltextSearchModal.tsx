import React, { useEffect, useMemo, useState } from 'react';
import { Search, FolderSync, ShieldCheck, X, FileText, Image as ImageIcon, Folder } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_LOCAL_SEARCH_SCOPES,
  LocalSearchItemKind,
  SEED_LOCAL_SEARCH_INDEX,
  buildLocalSearchEvidenceReport,
  buildLocalSearchIndexScript,
  filterLocalSearchDocuments,
} from '../utils/localFulltextSearchEngine';
import { fetchLiveLocalSearchStatus, runLiveLocalSearchAction } from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface LocalFulltextSearchModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const LocalFulltextSearchModal: React.FC<LocalFulltextSearchModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<LocalSearchItemKind | 'all'>('all');
  const [scopes, setScopes] = useState<string[]>(DEFAULT_LOCAL_SEARCH_SCOPES);
  const [indexedFiles, setIndexedFiles] = useState<number>(48210);
  const [newScope, setNewScope] = useState('/tank/documents');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveLocalSearchStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (Array.isArray(res.scopes) && res.scopes.length > 0) setScopes(res.scopes);
        if (typeof res.indexedFiles === 'number') setIndexedFiles(res.indexedFiles);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const results = useMemo(
    () => filterLocalSearchDocuments(SEED_LOCAL_SEARCH_INDEX, kindFilter, query),
    [kindFilter, query]
  );
  const scriptPreview = useMemo(() => buildLocalSearchIndexScript(scopes), [scopes]);

  if (!open) return null;

  const handleReindexScope = async () => {
    const clean = newScope.trim();
    if (!/^\/(tank|mnt|srv|home|data)\//.test(clean) || clean.includes('..')) {
      setFeedback('Suchpfad muss unter /tank, /mnt, /srv, /home oder /data liegen und darf kein „..“ enthalten.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveLocalSearchAction(adminToken, { action: 'reindex_scope', scopePath: clean });
        if (typeof res.indexedFiles === 'number') setIndexedFiles(res.indexedFiles);
        setScopes((prev) => Array.from(new Set([clean, ...prev])));
        const msg = String(res.message || `Index für ${clean} aktualisiert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        setScopes((prev) => Array.from(new Set([clean, ...prev])));
        setIndexedFiles((n) => n + 24);
        const msg = `Lokaler OCR/EXIF-Index für „${clean}“ aktualisiert (100 % offline).`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Neu-Indexierung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildLocalSearchEvidenceReport(nasState.hostname, scopes, indexedFiles, results);
    appendEvidenceRecord({
      kind: 'local-fulltext-search',
      title: `Lokale Volltext- & Foto-Suche (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${indexedFiles} Dateien indexiert · ${scopes.length} Pfade · ${results.length} Treffer`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveLocalSearchAction(adminToken, { action: 'search_report' }).catch(() => {});
    }
    const msg = `Suchindex-Nachweis im SHA-256 Tresor gesichert (${report.sha256.slice(0, 12)}…).`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Lokale Volltextsuche für Fotos, PDFs und Freigaben"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Lokale Volltextsuche für Fotos, PDFs &amp; Freigaben
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {indexedFiles.toLocaleString('de-DE')} indexierte Dateien · OCR &amp; EXIF lokal ohne Cloud
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          {/* Search Bar & Kind Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Suche in PDF-OCR, Foto-EXIF, Kamera, Ort oder SMB-Freigabe…"
                aria-label="Volltextsuche"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#0B0B0E] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E0E12] border border-slate-200/80 dark:border-white/[0.08]">
              {([
                ['all', 'Alle'],
                ['pdf', 'PDFs (OCR)'],
                ['photo', 'Fotos (EXIF)'],
                ['share', 'Freigaben'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setKindFilter(val)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    kindFilter === val
                      ? 'bg-white dark:bg-white text-slate-900 dark:text-black'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Results List */}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] divide-y divide-slate-200 dark:divide-white/[0.06]">
            {results.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Keine passenden Dateien für „{query}“ gefunden. Suchbegriff anpassen oder Pfad neu indexieren.
              </div>
            ) : (
              results.map((doc) => (
                <div key={doc.id} className="p-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-white">
                      {doc.kind === 'pdf' ? (
                        <FileText className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                      ) : doc.kind === 'photo' ? (
                        <ImageIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      )}
                      <span className="truncate">{doc.title}</span>
                      <span className="text-slate-400 font-normal">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-normal">{doc.shareName}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {doc.path}
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">{doc.snippet}</p>
                  </div>
                  <div className="text-right shrink-0 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    <div>{doc.sizeMb.toFixed(1)} MB</div>
                    <div className="mt-0.5">{doc.tags.join(' · ')}</div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Scope Reindex */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="text-xs font-medium">Freigabe-Pfad lokal neu indexieren</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value)}
                  placeholder="/tank/documents"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReindexScope}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-medium whitespace-nowrap disabled:opacity-50"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  Indexieren
                </button>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Aktive Pfade: {scopes.join(' · ')}
              </div>
            </div>
            <pre className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-900 dark:bg-[#020204] text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
              {scriptPreview}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
