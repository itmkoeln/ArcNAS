import React, { useCallback, useEffect, useState } from 'react';
import { useLiveArrayState } from '../LiveHostPendingCard';
import {
  Check,
  CheckCircle2,
  Copy,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  createLiveFileShareLink,
  fetchLiveFileShareLinks,
  FileShareLinkItem,
  revokeLiveFileShareLink,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface FileShareLinksPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  defaultFilePath?: string;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_LINKS: FileShareLinkItem[] = [
  {
    id: 'share-demo-1',
    token: 'a4f9c2e1b87d6310a5e9f4d2c1b0a897654321fedcba9876',
    filePath: '/tank/media/Familien-Album-2026.zip',
    fileName: 'Familien-Album-2026.zip',
    sizeBytes: 428_000_000,
    createdBy: 'admin',
    createdAt: new Date(Date.now() - 3600_000 * 4).toISOString(),
    expiresAt: new Date(Date.now() + 3600_000 * 68).toISOString(),
    hasPassword: true,
    maxDownloads: 10,
    downloadCount: 2,
    active: true,
    expired: false,
    exhausted: false,
  },
];

function fmtBytes(b: number): string {
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GiB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MiB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KiB`;
  return `${b} B`;
}

export const FileShareLinksPanel: React.FC<FileShareLinksPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  defaultFilePath = '',
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [links, setLinks] = useLiveArrayState<FileShareLinkItem>(liveConnected, PREVIEW_LINKS);
  const [filePath, setFilePath] = useState(defaultFilePath);
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [maxDownloads, setMaxDownloads] = useState(5);
  const [password, setPassword] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (defaultFilePath) setFilePath(defaultFilePath);
  }, [defaultFilePath]);

  const loadLinks = useCallback(async () => {
    if (!liveConnected) return;
    try {
      const resp = await fetchLiveFileShareLinks(liveAuthToken);
      setLinks(resp.links);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Freigabelinks konnten nicht geladen werden.',
      });
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks]);

  const buildShareUrl = (token: string) =>
    `${window.location.origin}/api/public-share/${token}`;

  const handleCopy = async (item: FileShareLinkItem) => {
    try {
      await navigator.clipboard.writeText(buildShareUrl(item.token));
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 2000);
    } catch {}
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filePath.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const fakeToken = Array.from({ length: 48 }, () =>
          Math.floor(Math.random() * 16).toString(16)
        ).join('');
        const fname = filePath.trim().split('/').pop() || 'datei.bin';
        const item: FileShareLinkItem = {
          id: `share-${Date.now()}`,
          token: fakeToken,
          filePath: filePath.trim(),
          fileName: fname,
          sizeBytes: 18_400_000,
          createdBy: 'admin',
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + expiresInHours * 3600_000).toISOString(),
          hasPassword: password.length > 0,
          maxDownloads,
          downloadCount: 0,
          active: true,
          expired: false,
          exhausted: false,
        };
        setLinks((prev) => [item, ...prev]);
        setPassword('');
        const msg = `Vorschau: Freigabelink für „${fname}“ (${expiresInHours}h gültig) erstellt.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'Freigabelinks', msg);
        return;
      }
      const resp = await createLiveFileShareLink(liveAuthToken, {
        filePath: filePath.trim(),
        expiresInHours,
        maxDownloads,
        password: password || undefined,
      });
      setLinks(resp.links);
      setPassword('');
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'Freigabelinks', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Freigabelink konnte nicht erstellt werden.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        setLinks((prev) => prev.filter((l) => l.id !== id));
        setFeedback({ tone: 'ok', text: 'Vorschau: Freigabelink widerrufen.' });
        return;
      }
      const resp = await revokeLiveFileShareLink(liveAuthToken, id);
      setLinks(resp.links);
      setFeedback({ tone: 'ok', text: resp.message });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Widerrufen fehlgeschlagen.',
      });
    } finally {
      setBusy(false);
    }
  };

  const activeShareLinks = links.filter((l) => l.active).length;
  const protectedShareLinks = links.filter((l) => l.hasPassword).length;
  const totalShareDownloads = links.reduce((sum, l) => sum + l.downloadCount, 0);

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Sichere Datei-Freigabelinks Studio"
        subtitle="Zeitlich befristete Download-Links mit Passwortschutz, Abruf-Limit und sofortigem Widerruf für Familie & Teams."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={(msg) => {
          setFeedback({ tone: 'ok', text: msg });
          onAddLog?.('info', 'Freigabelinks', msg);
        }}
        reportFilename="arctis-file-share-links-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Datei-Freigabelinks Prüfbericht',
            `Links gesamt: ${links.length} (${activeShareLinks} aktiv, ${protectedShareLinks} passwortgeschützt)`,
            `Abrufe gesamt: ${totalShareDownloads}`,
            ...links.map(
              (l) => `- ${l.fileName} (${fmtBytes(l.sizeBytes)}) · Abrufe: ${l.downloadCount}/${l.maxDownloads || '∞'} · Passwort: ${l.hasPassword ? 'Ja' : 'Nein'} · Aktiv: ${l.active ? 'Ja' : 'Nein'}`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Aktive Links',
            value: `${activeShareLinks} / ${links.length}`,
            sublabel: 'öffentlich abrufbar',
            tone: activeShareLinks > 0 ? 'ok' : 'default',
          },
          {
            label: 'Passwortschutz',
            value: String(protectedShareLinks),
            sublabel: 'gesicherte Links',
            tone: 'ok',
          },
          {
            label: 'Downloads gesamt',
            value: String(totalShareDownloads),
            sublabel: 'gezählte Abrufe',
          },
          {
            label: 'Standard-Ablauf',
            value: `${expiresInHours} h`,
            sublabel: `Limit: ${maxDownloads || '∞'} Abrufe`,
          },
        ]}
        templates={[
          {
            id: 'tpl-link-onetime',
            title: 'Einmal-Transfer (1 Std. / 1 Download)',
            description: 'Setzt das Formular auf maximale Sicherheit für sensible Dokumente mit 1-maligem Abruf.',
            actionLabel: 'Einmal-Link laden',
            onApply: () => {
              setExpiresInHours(1);
              setMaxDownloads(1);
              setFeedback({ tone: 'ok', text: 'Vorlage „Einmal-Transfer“ (1 Std., max. 1 Download) übernommen.' });
            },
          },
          {
            id: 'tpl-link-family',
            title: 'Familien-Album (7 Tage / 10 Downloads)',
            description: 'Bequemes Zeitfenster für Fotoarchive und Videos im Familienkreis.',
            actionLabel: 'Familien-Vorlage laden',
            onApply: () => {
              setExpiresInHours(168);
              setMaxDownloads(10);
              setFeedback({ tone: 'ok', text: 'Vorlage „Familien-Album“ (7 Tage, 10 Downloads) übernommen.' });
            },
          },
          {
            id: 'tpl-link-team',
            title: 'Projekt-Freigabe (30 Tage / 50 Downloads)',
            description: 'Längerfristiger Link für externe Partner mit großzügigem Abruf-Kontingent.',
            actionLabel: 'Projekt-Vorlage laden',
            onApply: () => {
              setExpiresInHours(720);
              setMaxDownloads(50);
              setFeedback({ tone: 'ok', text: 'Vorlage „Projekt-Freigabe“ (30 Tage, 50 Downloads) übernommen.' });
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-share-files',
            title: 'Freigegebene Medien-Dateien prüfen',
            description: 'Überprüft Dateigrößen und Berechtigungen im Standard-Freigabeverzeichnis.',
            command: 'ls -lh /tank/media',
          },
          {
            id: 'chk-share-ports',
            title: 'Web- & HTTPS-Listening-Ports prüfen',
            description: 'Verifiziert, auf welchen Ports der ArctisOS Web-Endpunkt für Public-Shares lauscht.',
            command: "ss -tlnp | grep -E ':(3000|443|80)'",
          },
          {
            id: 'chk-share-audit',
            title: 'Public-Share-Zugriffe im Journal',
            description: 'Filtert die letzten 40 Download- und Token-Prüfungen im Host-Daemon-Protokoll.',
            command: 'journalctl -u arctis-nas.service -g public-share -n 40',
          },
        ]}
      />
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Sichere Datei-Freigabelinks (Familie &amp; Team)
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Zeitlich begrenzte Download-Links mit optionalem Passwortschutz &amp; Download-Limit
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLinks()}
          className="p-1.5 rounded border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.tone === 'ok' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Create Share Link Form */}
      <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
        <input
          type="text"
          required
          value={filePath}
          onChange={(e) => setFilePath(e.target.value)}
          placeholder="Dateipfad auf NAS (z. B. /tank/media/Dokument.pdf)"
          className="md:col-span-5 px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
        />
        <select
          value={expiresInHours}
          onChange={(e) => setExpiresInHours(Number(e.target.value) || 24)}
          className="md:col-span-2 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
        >
          <option value={1}>1 Stunde</option>
          <option value={24}>24 Stunden</option>
          <option value={168}>7 Tage</option>
          <option value={720}>30 Tage</option>
        </select>
        <input
          type="number"
          min={0}
          max={1000}
          value={maxDownloads}
          onChange={(e) => setMaxDownloads(Math.max(0, Number(e.target.value) || 0))}
          title="Max. Downloads (0 = unbegrenzt)"
          placeholder="Max. DL"
          className="md:col-span-1 px-2 py-1.5 font-mono tabular-nums rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Optionales Passwort"
          className="md:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
        />
        <button
          type="submit"
          disabled={busy}
          className="md:col-span-2 px-3 py-1.5 font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 text-white inline-flex items-center justify-center gap-1 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          Link erstellen
        </button>
      </form>

      {/* Active Links List */}
      <div className="divide-y divide-slate-200 dark:divide-zinc-800">
        {links.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-500 dark:text-zinc-500">
            Keine aktiven Freigabelinks vorhanden.
          </div>
        ) : (
          links.map((item) => (
            <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="font-mono font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                  {item.hasPassword && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                  <span className="truncate">{item.fileName}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 mt-0.5">
                  {fmtBytes(item.sizeBytes)} · Downloads: {item.downloadCount}/
                  {item.maxDownloads > 0 ? item.maxDownloads : '∞'} · Läuft ab:{' '}
                  {new Date(item.expiresAt).toLocaleString('de-DE')} ·{' '}
                  <span className={item.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                    {item.active ? 'Aktiv' : item.expired ? 'Abgelaufen' : 'Limit erreicht'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopy(item)}
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-1"
                >
                  {copiedId === item.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  {copiedId === item.id ? 'Kopiert' : 'Link kopieren'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRevoke(item.id)}
                  className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  title="Widerrufen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      </div>
    </div>
  );
};
