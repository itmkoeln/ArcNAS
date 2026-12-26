import React, { useEffect, useMemo, useState } from 'react';
import { Package, ShieldCheck, X } from 'lucide-react';
import type { NasState } from '../types/nas';
import {
  fetchLiveLocalRegistryMirrorStatus,
  runLiveLocalRegistryMirrorAction,
  type LiveConnectionMode,
} from '../utils/liveHostClient';
import {
  buildLocalRegistryMirrorEvidenceReport,
  DEFAULT_LOCAL_MIRROR_SERVICES,
  evaluateMirrorCacheSummary,
  generatePacmanLanMirrorlistSnippet,
  isSafeExternalUpstreamUrl,
  type LocalMirrorKind,
  type LocalMirrorService,
} from '../utils/localRegistryMirrorEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface LocalRegistryMirrorModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const LocalRegistryMirrorModal: React.FC<LocalRegistryMirrorModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>('guided');
  const [mirrors, setMirrors] = useState<LocalMirrorService[]>(DEFAULT_LOCAL_MIRROR_SERVICES);
  const [name, setName] = useState('GHCR Pull-Through Cache');
  const [kind, setKind] = useState<LocalMirrorKind>('oci-registry');
  const [upstreamUrl, setUpstreamUrl] = useState('https://ghcr.io');
  const [cacheQuotaGb, setCacheQuotaGb] = useState(150);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    void fetchLiveLocalRegistryMirrorStatus(adminToken)
      .then((res) => {
        if (active && res.ok && Array.isArray(res.mirrors)) {
          setMirrors(res.mirrors);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const summary = useMemo(() => evaluateMirrorCacheSummary(mirrors), [mirrors]);
  const clientSnippet = useMemo(() => generatePacmanLanMirrorlistSnippet(mirrors), [mirrors]);

  if (!open) return null;

  const handleSaveMirror = async () => {
    if (!name.trim() || !isSafeExternalUpstreamUrl(upstreamUrl)) {
      onNotify?.('Bitte Dienstnamen und gültige externe HTTPS-Upstream-URL angeben.', 'warning');
      return;
    }
    setBusy(true);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveLocalRegistryMirrorAction(adminToken, {
          action: 'upsert_mirror',
          name,
          kind,
          upstreamUrl,
          cacheQuotaGb,
        });
        if (Array.isArray(res.mirrors)) setMirrors(res.mirrors as LocalMirrorService[]);
        onNotify?.(String(res.message || 'Cache-Dienst gespeichert.'), 'success');
      } else {
        const created: LocalMirrorService = {
          id: `mir-${Date.now().toString(36)}`,
          name: name.trim(),
          kind,
          upstreamUrl: upstreamUrl.trim(),
          localEndpoint: `https://mirror.corp.local/${kind}`,
          cacheQuotaGb,
          usedGb: 0,
          hitRatioPct: 100,
          lastSyncIso: new Date().toISOString(),
        };
        setMirrors((prev) => [created, ...prev.filter((m) => m.name !== created.name)]);
        onNotify?.(`Lokaler Spiegel „${created.name}“ hinzugefügt.`, 'success');
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordEvidence = () => {
    const report = buildLocalRegistryMirrorEvidenceReport(nasState.hostname, mirrors);
    appendEvidenceRecord({
      kind: 'local-registry-mirror',
      title: `OCI-Registry & Pacman-LAN-Cache (${summary.avgHitRatioPct}% Hit-Rate)`,
      hostname: nasState.hostname,
      filename: report.filename,
      summary: `${summary.totalMirrors} Dienste · ${summary.totalUsedGb}/${summary.totalQuotaGb} GB`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    onNotify?.(`SHA-256 Nachweis im Tresor gespeichert (${report.sha256.slice(0, 12)}…).`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#080808] border border-slate-200 dark:border-white/[0.12] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-white/[0.08] text-white flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-950 dark:text-white truncate">
                Lokale Container-Registry, Pacman-LAN-Cache &amp; Git-Spiegel
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                OCI Pull-Through Registry · Arch Pacoloco LAN-Cache · Lokaler Forgejo/Git-Spiegel
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-xs">
              {(['guided', 'expert'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    viewMode === m
                      ? 'bg-white dark:bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {m === 'guided' ? 'Geführt' : 'Experte'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Aktive Spiegel &amp; Caches</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {summary.totalMirrors}
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Cache-Belegung</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white mt-1">
                {summary.totalUsedGb} / {summary.totalQuotaGb} GB
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03]">
              <div className="text-xs text-slate-500 dark:text-zinc-400">Durchschn. LAN-Hit-Rate</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {summary.avgHitRatioPct}%
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {mirrors.map((m) => (
              <div
                key={m.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-950 dark:text-white">
                    {m.name} <span className="text-xs font-mono text-slate-500 dark:text-zinc-400">· {m.kind}</span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                    Lokal: {m.localEndpoint} · Upstream: {m.upstreamUrl}
                  </div>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-zinc-200">
                  {m.usedGb}/{m.cacheQuotaGb} GB · Hit {m.hitRatioPct}%
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] space-y-3">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Neuen Registry-Cache oder Git-Spiegel anlegen
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dienstname"
                className="px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as LocalMirrorKind)}
                className="px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              >
                <option value="oci-registry">OCI Registry</option>
                <option value="pacman-cache">Pacman LAN-Cache</option>
                <option value="git-mirror">Git-Spiegel</option>
              </select>
              <input
                type="url"
                value={upstreamUrl}
                onChange={(e) => setUpstreamUrl(e.target.value)}
                placeholder="https://ghcr.io"
                className="px-3 py-2 rounded-lg text-xs font-mono border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
              <input
                type="number"
                min={10}
                max={4000}
                value={cacheQuotaGb}
                onChange={(e) => setCacheQuotaGb(Number(e.target.value))}
                className="px-3 py-2 rounded-lg text-xs font-mono tabular-nums border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#111] text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveMirror()}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-950 dark:bg-white text-white dark:text-black hover:opacity-90"
            >
              Spiegel speichern
            </button>
          </div>

          {viewMode === 'expert' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Arch-Client Mirrorlist &amp; Docker Pull-Through Snippet
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-950 text-zinc-100 text-[11px] font-mono overflow-x-auto border border-white/[0.1]">
                {clientSnippet}
              </pre>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleRecordEvidence}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.16] text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            SHA-256 Nachweis sichern
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/[0.08] text-slate-800 dark:text-white hover:bg-slate-200 dark:hover:bg-white/[0.14]"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
};
