import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  FolderOpen,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ScanLine,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  fetchLivePrintScanStatus,
  LiveConnectionMode,
  manageLivePrintScanPrinter,
  PrintScanHubStatus,
  runLivePrintScan,
  saveLivePrintScanConfig,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface PrintScanHubPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function buildPreviewStatus(): PrintScanHubStatus {
  const nowIso = new Date().toISOString();
  return {
    ok: true,
    config: {
      airprintEnabled: true,
      sendToOcrInbox: true,
      scanTargetDir: '/srv/daten/Scans',
      defaultDpi: 300,
      defaultColorMode: 'Color',
      defaultFormat: 'pdf',
    },
    ocrInboxDir: '/srv/daten/Posteingang_OCR',
    lanIp: '192.168.178.40',
    cupsWebUrl: 'http://192.168.178.40:631',
    printers: [
      {
        name: 'Brother_HL_L2350DW',
        state: 'idle',
        uri: 'usb://Brother/HL-L2350DW%20series?serial=E78214K9N',
        airprintUrl: 'ipp://192.168.178.40:631/printers/Brother_HL_L2350DW',
        detail: 'Bereit · IPP Everywhere & Apple AirPrint aktiv',
      },
    ],
    discoveredPrinters: [
      { kind: 'direct', uri: 'usb://Brother/HL-L2350DW%20series?serial=E78214K9N' },
      { kind: 'network', uri: 'ipp://192.168.178.52:631/ipp/print' },
    ],
    scanners: [
      {
        device: 'airscan:e0:Brother DCP-L2530DW',
        model: 'Brother DCP-L2530DW (eSCL / USB)',
        type: 'Flachbett & Einzug',
      },
    ],
    scanHistory: [
      {
        id: 'prsc-prev-1',
        filename: 'Scan_2026-12-16T09-14-00.pdf',
        targetPath: '/srv/daten/Posteingang_OCR/Scan_2026-12-16T09-14-00.pdf',
        device: 'airscan:e0:Brother DCP-L2530DW',
        dpi: 300,
        colorMode: 'Color',
        sizeKb: 642,
        ocrTriggered: true,
        scannedAt: nowIso,
      },
    ],
    tools: {
      cups: true,
      cupsActive: true,
      avahi: true,
      avahiActive: true,
      sane: true,
      img2pdf: true,
    },
    availableRoots: [
      { path: '/srv/daten', label: 'Daten-Pool (/srv/daten)' },
      { path: '/mnt/tank', label: 'ZFS Tank (/mnt/tank)' },
    ],
  };
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return iso;
  }
}

export const PrintScanHubPanel: React.FC<PrintScanHubPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<PrintScanHubStatus | null>(() =>
    isLive ? null : buildPreviewStatus()
  );
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // Config drafts
  const [airprintEnabled, setAirprintEnabled] = useState(true);
  const [sendToOcrInbox, setSendToOcrInbox] = useState(true);
  const [scanTargetDir, setScanTargetDir] = useState('/srv/daten/Scans');
  const [defaultDpi, setDefaultDpi] = useState<150 | 300 | 600>(300);
  const [defaultColorMode, setDefaultColorMode] = useState<'Color' | 'Gray' | 'Lineart'>('Color');
  const [defaultFormat, setDefaultFormat] = useState<'pdf' | 'png' | 'jpeg'>('pdf');

  // Add printer form
  const [printerName, setPrinterName] = useState('');
  const [printerUri, setPrinterUri] = useState('');

  // Quick scan controls
  const [selectedScanner, setSelectedScanner] = useState('');

  const syncDrafts = useCallback((next: PrintScanHubStatus) => {
    setAirprintEnabled(next.config.airprintEnabled);
    setSendToOcrInbox(next.config.sendToOcrInbox);
    setScanTargetDir(next.config.scanTargetDir);
    setDefaultDpi(next.config.defaultDpi);
    setDefaultColorMode(next.config.defaultColorMode);
    setDefaultFormat(next.config.defaultFormat);
    setSelectedScanner((prev) => prev || next.scanners[0]?.device || '');
    setPrinterUri((prev) => prev || next.discoveredPrinters[0]?.uri || '');
  }, []);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      const prev = buildPreviewStatus();
      setStatus(prev);
      syncDrafts(prev);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLivePrintScanStatus(adminToken);
      setStatus(data);
      syncDrafts(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth, syncDrafts]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSaveConfig = async () => {
    setBusy('config');
    setErrorMsg(null);
    try {
      if (!isLive) {
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                config: {
                  airprintEnabled,
                  sendToOcrInbox,
                  scanTargetDir,
                  defaultDpi,
                  defaultColorMode,
                  defaultFormat,
                },
                tools: {
                  ...prev.tools,
                  cupsActive: airprintEnabled,
                  avahiActive: airprintEnabled,
                },
              }
            : prev
        );
        onNotify('AirPrint- & Scan-Hub Einstellungen in der Vorschau gespeichert.');
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await saveLivePrintScanConfig(adminToken, {
        airprintEnabled,
        sendToOcrInbox,
        scanTargetDir,
        defaultDpi,
        defaultColorMode,
        defaultFormat,
      });
      setStatus(res.status);
      syncDrafts(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleAddPrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = printerName.trim();
    const cleanUri = printerUri.trim();
    if (!cleanName || !cleanUri) {
      setErrorMsg('Bitte Druckernamen und Geräte-URI angeben.');
      return;
    }
    setBusy('add-printer');
    setErrorMsg(null);
    try {
      if (!isLive) {
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                printers: [
                  ...prev.printers.filter((p) => p.name !== cleanName),
                  {
                    name: cleanName,
                    state: 'idle',
                    uri: cleanUri,
                    airprintUrl: `ipp://${prev.lanIp}:631/printers/${cleanName}`,
                    detail: 'Bereit · IPP Everywhere & AirPrint',
                  },
                ],
              }
            : prev
        );
        setPrinterName('');
        onNotify(`Drucker „${cleanName}“ per AirPrint freigegeben (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await manageLivePrintScanPrinter(adminToken, {
        action: 'add',
        name: cleanName,
        uri: cleanUri,
      });
      setStatus(res.status);
      setPrinterName('');
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Drucker konnte nicht eingerichtet werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handlePrinterAction = async (action: 'testpage' | 'delete', name: string) => {
    setBusy(`${action}-${name}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        if (action === 'delete') {
          setStatus((prev) =>
            prev ? { ...prev, printers: prev.printers.filter((p) => p.name !== name) } : prev
          );
          onNotify(`Drucker „${name}“ entfernt (Vorschau).`);
        } else {
          onNotify(`Testseite an „${name}“ gesendet (Vorschau).`);
        }
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await manageLivePrintScanPrinter(adminToken, { action, name });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Drucker-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleRunScan = async () => {
    const dev = selectedScanner || status?.scanners[0]?.device || '';
    if (!dev) {
      setErrorMsg('Kein USB- oder Netzwerk-Scanner erkannt.');
      return;
    }
    setBusy('scan');
    setErrorMsg(null);
    try {
      if (!isLive) {
        const nowIso = new Date().toISOString();
        const filename = `Scan_${nowIso.replace(/[:.]/g, '-').slice(0, 19)}.${defaultFormat}`;
        const baseDir = sendToOcrInbox && status?.ocrInboxDir ? status.ocrInboxDir : scanTargetDir;
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                scanHistory: [
                  {
                    id: `scan-prev-${Date.now()}`,
                    filename,
                    targetPath: `${baseDir}/${filename}`,
                    device: dev,
                    dpi: defaultDpi,
                    colorMode: defaultColorMode,
                    sizeKb: 518,
                    ocrTriggered: sendToOcrInbox,
                    scannedAt: nowIso,
                  },
                  ...prev.scanHistory,
                ],
              }
            : prev
        );
        onNotify(
          sendToOcrInbox
            ? `Scan „${filename}“ erstellt & direkt an den Belege-Sortierer (OCR) übergeben.`
            : `Scan „${filename}“ erfolgreich gespeichert.`
        );
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLivePrintScan(adminToken, {
        device: dev,
        dpi: defaultDpi,
        colorMode: defaultColorMode,
        format: defaultFormat,
        sendToOcrInbox,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scan fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = (val: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    setCopiedUrl(val);
    onNotify('AirPrint-Adresse in die Zwischenablage kopiert.');
    setTimeout(() => setCopiedUrl((cur) => (cur === val ? null : cur)), 1800);
  };

  if (loading && !status) {
    return (
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2.5">
        <RefreshCw className="w-4 h-4 animate-spin text-[#0067C0] dark:text-[#4CC2FF]" />
        Lade CUPS-Drucker, AirPrint-Dienst &amp; SANE-Scanner vom Host…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Druck- & Scan-Hub Studio (AirPrint / SANE / OCR)"
        subtitle="Treiberlose CUPS/Avahi AirPrint-Brücke für USB-/LAN-Drucker und 1-Klick SANE-Scan direkt ins Auto-OCR-Archiv."
        versionTag="v3.5.0 Arktika Paruo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-print-scan-hub-pruefbericht.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Druck- & Scan-Hub Prüfbericht',
            `CUPS-Dienst: ${status?.tools.cupsActive ? 'Aktiv' : 'Inaktiv'} · Avahi/AirPrint: ${status?.tools.avahiActive ? 'Aktiv' : 'Inaktiv'}`,
            `Freigegebene Drucker: ${status?.printers.length ?? 0} · SANE-Scanner: ${status?.scanners.length ?? 0}`,
            `Standard-Scan: ${defaultDpi} DPI · ${defaultColorMode} · ${defaultFormat.toUpperCase()} · Auto-OCR: ${sendToOcrInbox ? 'Aktiv' : 'Aus'}`,
            `CUPS Web-URL: ${status?.cupsWebUrl || 'http://localhost:631'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'AirPrint-Drucker',
            value: `${status?.printers.length ?? 0}`,
            sublabel: status?.tools.cupsActive ? 'CUPS aktiv' : 'CUPS gestoppt',
            tone: status?.tools.cupsActive ? 'ok' : 'warn',
          },
          {
            label: 'SANE-Scanner',
            value: `${status?.scanners.length ?? 0}`,
            sublabel: `${defaultDpi} DPI · ${defaultFormat.toUpperCase()}`,
          },
          {
            label: 'Auto-OCR Brücke',
            value: sendToOcrInbox ? 'Aktiv' : 'Manuell',
            sublabel: status?.ocrInboxDir || scanTargetDir,
            tone: sendToOcrInbox ? 'ok' : 'default',
          },
          {
            label: 'mDNS / Avahi',
            value: status?.tools.avahiActive ? 'Sichtbar' : 'Inaktiv',
            sublabel: status?.lanIp ? `Port 631 (${status.lanIp})` : 'Port 631',
            tone: status?.tools.avahiActive ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'prsc-ocr-preset',
            title: 'AirPrint + Auto-OCR (300 DPI PDF)',
            description: 'Aktiviert AirPrint-Freigabe und leitet 300-DPI-Farbscans direkt als PDF an den OCR-Sortierer weiter.',
            actionLabel: 'OCR-Standard speichern',
            onApply: () => {
              setAirprintEnabled(true);
              setSendToOcrInbox(true);
              setDefaultDpi(300);
              setDefaultColorMode('Color');
              setDefaultFormat('pdf');
              void handleSaveConfig();
            },
          },
          {
            id: 'prsc-quick-scan',
            title: '1-Klick Dokumenten-Scan',
            description: 'Startet sofort einen PDF-Scan über den erkannten SANE-Scanner ins konfigurierte Zielverzeichnis.',
            actionLabel: 'Jetzt scannen',
            onApply: () => void handleRunScan(),
          },
          {
            id: 'prsc-discover',
            title: 'USB-/LAN-Geräte neu suchen',
            description: 'Fragt CUPS, Avahi und SANE nach neu angeschlossenen Druckern und eSCL-Scannern ab.',
            actionLabel: 'Geräte aktualisieren',
            onApply: () => void loadStatus(),
          },
        ]}
        expertChecks={[
          {
            id: 'prsc-lpstat',
            title: 'CUPS Drucker-Status & Warteschlangen prüfen',
            description: 'Listet alle eingerichteten Drucker, Standardziel und aktive Druckaufträge.',
            command: 'lpstat -p -d',
          },
          {
            id: 'prsc-sane',
            title: 'SANE & eSCL-AirScan Geräte erkennen',
            description: 'Zeigt sämtliche über USB oder Netzwerk erreichbaren Dokumentenscanner.',
            command: 'scanimage -L',
          },
          {
            id: 'prsc-avahi',
            title: 'AirPrint mDNS/Bonjour-Ankündigungen prüfen',
            description: 'Verifiziert, ob _ipp._tcp / _universal._sub._ipp._tcp im Heimnetz sichtbar ist.',
            command: 'avahi-browse -r -t _ipp._tcp',
          },
          {
            id: 'prsc-systemd',
            title: 'CUPS & Avahi Systemdienste prüfen',
            description: 'Kontrolliert den Laufstatus der zugrunde liegenden Arch-Linux-Daemons.',
            command: 'systemctl status cups.service avahi-daemon.service --no-pager',
          },
        ]}
      />
      {/* Kopfzeile */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Printer className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Drucker- &amp; Scanner-Brücke (AirPrint &amp; Scan-Hub)
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Macht USB- und ältere Netzwerkdrucker per CUPS &amp; Avahi ohne Treiber-Installation für iPhone, iPad, Mac, Windows &amp; Android druckbar — und scannt Dokumente per 1-Klick direkt als PDF in deinen Belege-Sortierer (Auto-OCR).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading || busy !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Geräte neu suchen
            </button>
          </div>
        </div>

        {/* Kompakte Status-Metrikzeile */}
        {status && (
          <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              {status.tools.cupsActive ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              )}
              CUPS-Dienst:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {status.tools.cupsActive ? 'Aktiv' : status.tools.cups ? 'Gestoppt' : 'Nicht installiert'}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Avahi / AirPrint:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {status.tools.avahiActive ? 'Sichtbar im Heimnetz' : 'Inaktiv'}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span>
              Freigegebene Drucker:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {status.printers.length}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span>
              SANE-Scanner:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {status.scanners.length}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              CUPS Port 631 ({status.lanIp})
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Haupt-Grid: Links AirPrint-Drucker, Rechts 1-Klick Scan-Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Karte 1: AirPrint-Drucker */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                AirPrint-Drucker im Heimnetz
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatische Freigabe via IPP Everywhere &amp; mDNS-Bonjour
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={airprintEnabled}
                onChange={(e) => setAirprintEnabled(e.target.checked)}
                className="rounded border-slate-300 dark:border-white/20 accent-[#0067C0]"
              />
              AirPrint aktiv
            </label>
          </div>

          {/* Liste aktiver Drucker */}
          {status && status.printers.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
              {status.printers.map((p) => (
                <div key={p.name} className="p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {p.detail || p.state} · <span className="font-mono">{p.uri}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePrinterAction('testpage', p.name)}
                        disabled={busy !== null}
                        className="px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
                      >
                        Testseite
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePrinterAction('delete', p.name)}
                        disabled={busy !== null}
                        title="Drucker entfernen"
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono truncate">{p.airprintUrl}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(p.airprintUrl)}
                      className="inline-flex items-center gap-1 text-[#0067C0] dark:text-[#4CC2FF] hover:underline shrink-0"
                    >
                      {copiedUrl === p.airprintUrl ? (
                        <>
                          <Check className="w-3 h-3" /> Kopiert
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> IPP-URL
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-white/[0.12] p-4 text-xs text-slate-500 dark:text-slate-400">
              Noch kein Drucker in CUPS eingerichtet. Schließe einen USB-Drucker an dein NAS an oder trage unten eine Netzwerk-URI (`ipp://` oder `socket://`) ein.
            </div>
          )}

          {/* Neuen Drucker hinzufügen */}
          <form onSubmit={handleAddPrinter} className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Drucker anbinden &amp; per AirPrint freigeben
            </div>
            {status && status.discoveredPrinters.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {status.discoveredPrinters.map((d) => (
                  <button
                    key={d.uri}
                    type="button"
                    onClick={() => setPrinterUri(d.uri)}
                    className="text-[11px] font-mono px-2 py-1 rounded border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:border-[#0067C0] dark:hover:border-[#4CC2FF] truncate max-w-full"
                  >
                    Gefunden ({d.kind}): {d.uri}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={printerName}
                onChange={(e) => setPrinterName(e.target.value)}
                placeholder="Name (z.B. Buero_Laser)"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={printerUri}
                onChange={(e) => setPrinterUri(e.target.value)}
                placeholder="usb://... oder ipp://192.168.x.x:631/ipp/print"
                className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Drucker freigeben
            </button>
          </form>
        </div>

        {/* Karte 2: 1-Klick Scan-Hub & OCR-Brücke */}
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1-Klick Dokumenten-Scanner (SANE)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Direkt vom USB-/Netzwerkscanner als PDF aufs NAS oder in den Auto-OCR-Posteingang
              </p>
            </div>
            <ScanLine className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Erkannter Scanner
              </label>
              <select
                value={selectedScanner}
                onChange={(e) => setSelectedScanner(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
              >
                {status && status.scanners.length > 0 ? (
                  status.scanners.map((sc) => (
                    <option key={sc.device} value={sc.device}>
                      {sc.model} ({sc.device})
                    </option>
                  ))
                ) : (
                  <option value="">Kein SANE-Scanner angeschlossen</option>
                )}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Auflösung
                </label>
                <select
                  value={defaultDpi}
                  onChange={(e) => setDefaultDpi(Number(e.target.value) as 150 | 300 | 600)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                >
                  <option value={150}>150 DPI</option>
                  <option value={300}>300 DPI</option>
                  <option value={600}>600 DPI</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Farbmodus
                </label>
                <select
                  value={defaultColorMode}
                  onChange={(e) =>
                    setDefaultColorMode(e.target.value as 'Color' | 'Gray' | 'Lineart')
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                >
                  <option value="Color">Farbe</option>
                  <option value="Gray">Graustufen</option>
                  <option value="Lineart">Schwarz-Weiß</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Dateiformat
                </label>
                <select
                  value={defaultFormat}
                  onChange={(e) => setDefaultFormat(e.target.value as 'pdf' | 'png' | 'jpeg')}
                  className="w-full px-2.5 py-1.5 text-xs uppercase font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                >
                  <option value="pdf">PDF</option>
                  <option value="png">PNG</option>
                  <option value="jpeg">JPEG</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendToOcrInbox}
                  onChange={(e) => setSendToOcrInbox(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 dark:border-white/20 accent-[#0067C0]"
                />
                <span>
                  <strong>Direkt an den Belege-Sortierer (Auto-OCR) übergeben</strong>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {status?.ocrInboxDir
                      ? `Zielordner: ${status.ocrInboxDir} (automatische Texterkennung & Einsortierung)`
                      : 'Wenn aktiv, landen Scans direkt im konfigurierten OCR-Posteingang.'}
                  </span>
                </span>
              </label>

              {!sendToOcrInbox && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Zielordner für Scans
                  </label>
                  <div className="flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={scanTargetDir}
                      onChange={(e) => setScanTargetDir(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleRunScan()}
                disabled={busy !== null || !selectedScanner}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0055a0] text-white disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {busy === 'scan' ? 'Scanne Dokument…' : 'Jetzt scannen'}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Standard-Einstellungen speichern
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Letzte Scans */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Letzte gescannte Dokumente
        </h3>
        {status && status.scanHistory.length > 0 ? (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status.scanHistory.map((item) => (
              <div
                key={item.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.filename}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {item.targetPath}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>{item.dpi} DPI</span>
                  <span>·</span>
                  <span>{item.sizeKb} KB</span>
                  <span>·</span>
                  <span
                    className={
                      item.ocrTriggered
                        ? 'text-emerald-600 dark:text-emerald-400 font-sans font-medium'
                        : 'font-sans'
                    }
                  >
                    {item.ocrTriggered ? 'Auto-OCR übergeben' : 'Gespeichert'}
                  </span>
                  <span>·</span>
                  <span>{formatTime(item.scannedAt)}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Noch keine Scans über diesen Hub durchgeführt.
          </p>
        )}
      </div>
    </div>
  );
};
