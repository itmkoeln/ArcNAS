import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  FileText,
  Copy,
  Check,
  RefreshCw,
  RotateCcw,
  Compass,
  Terminal,
  BookOpen,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import {
  EmergencyRecoveryStatus,
  EmergencyRecoveryVerifyResult,
  exportLiveEmergencyRecoveryVault,
  fetchLiveEmergencyRecoveryStatus,
  LiveConnectionMode,
  restoreLiveEmergencyRecoveryVault,
  verifyLiveEmergencyRecoveryVault,
} from '../../utils/liveHostClient';

interface EmergencyRecoveryPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_RECOVERY_STATUS: EmergencyRecoveryStatus = {
  ok: true,
  hostname: 'arctis-nas01',
  apiVersion: '2.97.0',
  codename: 'Arktika Lutra',
  lanIp: '192.168.178.42',
  meta: {
    lastExportAt: new Date(Date.now() - 86400_000).toISOString(),
    lastExportSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    lastRestoreAt: null,
    notes: 'USB-Tresor & Ausdruck im feuerfesten Ordner',
  },
  readiness: {
    configSectionsCount: 18,
    totalSectionsCount: 22,
    etcFilesCount: 9,
    etcFiles: [
      '/etc/samba/smb.conf',
      '/etc/exports',
      '/etc/nginx/conf.d/arctis-app-proxy.conf',
      '/etc/wireguard/wg0.conf',
      '/etc/radicale/config',
    ],
    disksCount: 4,
    poolsCount: 2,
    poolsSummary: ['tank (ONLINE · RAIDZ1)', 'nvme-fast (ONLINE · Mirror)'],
  },
  checklist: [
    { id: 'cfg', label: 'NAS-Konfiguration (Freigaben, Nutzer, Zeitpläne, Regeln)', ready: true },
    { id: 'etc', label: 'System-Dienste (9 aktive Konfigurationsdateien)', ready: true },
    { id: 'vault', label: 'Verschlüsselter Notfall-Tresor heruntergeladen', ready: true },
    { id: 'offline', label: 'Offline Notfall-Handbuch (PDF/HTML) außerhalb des NAS gesichert', ready: true },
  ],
};

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function downloadTextOrJson(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const EmergencyRecoveryPanel: React.FC<EmergencyRecoveryPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<EmergencyRecoveryStatus | null>(isLive ? null : PREVIEW_RECOVERY_STATUS);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedPass, setCopiedPass] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // Offline Handbook options
  const [handbookOwner, setHandbookOwner] = useState('Administrator / Heimnetz');
  const [includeBootFailback, setIncludeBootFailback] = useState(true);
  const [includeWireGuardNotes, setIncludeWireGuardNotes] = useState(true);

  // Export state
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [exportNotes, setExportNotes] = useState('');

  // Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedVault, setUploadedVault] = useState<Record<string, unknown> | null>(null);
  const [uploadedFilename, setUploadedFilename] = useState<string>('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [verifiedInfo, setVerifiedInfo] = useState<EmergencyRecoveryVerifyResult | null>(null);
  const [confirmPhrase, setConfirmPhrase] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveEmergencyRecoveryStatus(adminToken);
      setStatus(data);
      if (data.meta.notes) setExportNotes((prev) => prev || data.meta.notes);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich, um den Notfall-Assistenten zu öffnen.');
      } else {
        setError(err instanceof Error ? err.message : 'Notfall-Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive) void loadStatus();
  }, [isLive, loadStatus]);

  const handleExportVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (exportPassphrase.trim().length < 12) {
      onNotify('Das Tresor-Passwort muss mindestens 12 Zeichen lang sein.');
      return;
    }

    if (!isLive) {
      const demoVault = {
        format: 'ARCTISOS-EMERGENCY-VAULT-V1',
        preview: true,
        exportedAt: new Date().toISOString(),
        notes: exportNotes.trim(),
      };
      downloadTextOrJson(
        `arctisos-notfall-tresor-vorschau-${new Date().toISOString().slice(0, 10)}.arctis-vault.json`,
        JSON.stringify(demoVault, null, 2),
        'application/json'
      );
      onNotify('Vorschau: Beispiel-Tresor heruntergeladen (auf dem Live-Host mit AES-256-GCM & scrypt).');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await exportLiveEmergencyRecoveryVault(adminToken, {
        passphrase: exportPassphrase.trim(),
        notes: exportNotes.trim(),
      });
      downloadTextOrJson(res.filename, JSON.stringify(res.vault, null, 2), 'application/json');
      setStatus(res.status);
      setExportPassphrase('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Export fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      setUploadedVault(parsed);
      setUploadedFilename(file.name);
      setVerifiedInfo(null);
      setConfirmPhrase('');
      setError(null);
      onNotify(`Tresor-Datei "${file.name}" geladen. Jetzt Passwort eingeben und prüfen.`);
    } catch {
      setError('Die gewählte Datei ist kein gültiges JSON-Tresor-Format.');
    }
  };

  const handleVerifyVault = async () => {
    if (!uploadedVault || !restorePassphrase.trim()) {
      onNotify('Bitte zuerst eine Tresor-Datei wählen und das Passwort eingeben.');
      return;
    }
    if (!isLive) {
      setVerifiedInfo({
        ok: true,
        verified: true,
        sourceHostname: status?.hostname || 'arctis-nas01',
        sourceVersion: status?.apiVersion || '2.97.0',
        exportedAt: new Date().toISOString(),
        notes: 'Vorschau-Prüfung erfolgreich',
        configSectionsCount: 18,
        etcFilesCount: 9,
        etcFiles: ['/etc/samba/smb.conf', '/etc/exports'],
        message: 'Vorschau: Tresor erfolgreich entschlüsselt & Integrität bestätigt.',
      });
      onNotify('Vorschau: Tresor erfolgreich geprüft.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await verifyLiveEmergencyRecoveryVault(adminToken, {
        vault: uploadedVault,
        passphrase: restorePassphrase.trim(),
      });
      setVerifiedInfo(res);
      onNotify(res.message);
    } catch (err) {
      setVerifiedInfo(null);
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Tresor-Prüfung fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreVault = async () => {
    if (!uploadedVault || !verifiedInfo) return;
    if (confirmPhrase.trim().toUpperCase() !== 'WIEDERHERSTELLEN') {
      onNotify('Bitte exakt "WIEDERHERSTELLEN" zur Bestätigung eingeben.');
      return;
    }
    if (!isLive) {
      onNotify('Vorschau: Wiederherstellung simuliert abgeschlossen.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await restoreLiveEmergencyRecoveryVault(adminToken, {
        vault: uploadedVault,
        passphrase: restorePassphrase.trim(),
        confirmPhrase: confirmPhrase.trim(),
      });
      setStatus(res.status);
      setUploadedVault(null);
      setUploadedFilename('');
      setRestorePassphrase('');
      setVerifiedInfo(null);
      setConfirmPhrase('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Wiederherstellung fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const buildEmergencyPassText = (): string => {
    const s = status;
    return [
      '====================================================================',
      'ARCTISOS NAS — PERSÖNLICHER NOTFALL-PASS & UMZUGS-LEITFADEN',
      '====================================================================',
      `Hostname:        ${s?.hostname || '–'}`,
      `Verantwortlich:  ${handbookOwner.trim() || 'Administrator'}`,
      `ArctisOS Stand:  v${s?.apiVersion || '2.97.0'} (${s?.codename || 'Arktika Lutra'})`,
      `Heimnetz-IP:     ${s?.lanIp || '–'}`,
      `Speicher-Pools:  ${s?.readiness.poolsSummary.join(', ') || 'Keine ZFS-Pools erkannt'}`,
      `Laufwerke:       ${s?.readiness.disksCount ?? 0} physische Datenträger`,
      `Letzter Tresor:  ${s?.meta.lastExportAt ? new Date(s.meta.lastExportAt).toLocaleString('de-DE') : 'Noch nicht erstellt'}`,
      `Tresor SHA-256:  ${s?.meta.lastExportSha256 || '–'}`,
      `Aufbewahrung:    ${exportNotes.trim() || s?.meta.notes || '(Notiz eintragen, z. B. USB-Stick im Safe)'}`,
      '',
      'WIEDERHERSTELLUNG AUF NEUER HARDWARE (4 SCHRITTE):',
      '1. ArctisOS ISO auf dem neuen Rechner installieren & per Browser öffnen.',
      '2. Datenfestplatten anschließen → Speicher-Manager importiert ZFS/Btrfs-Pools (zpool import -f).',
      '3. Unter "System & Export → Notfall-Pass & Umzug" die .arctis-vault.json laden.',
      '4. Tresor-Passwort eingeben, Integrität prüfen & mit WIEDERHERSTELLEN übernehmen.',
      '',
      'HINWEIS: Das Tresor-Passwort wird aus Sicherheitsgründen NICHT hier gespeichert.',
      '         Bitte separat handschriftlich notieren oder im Passwort-Manager sichern.',
      '====================================================================',
    ].join('\n');
  };

  const buildOfflineHandbookHtml = (): string => {
    const s = status;
    const nowStr = new Date().toLocaleString('de-DE');
    const hostname = escapeHtml(s?.hostname || 'arctis-nas');
    const version = escapeHtml(`v${s?.apiVersion || '2.97.0'} (${s?.codename || 'Arktika Lutra'})`);
    const lanIp = escapeHtml(s?.lanIp || 'DHCP / siehe Router');
    const owner = escapeHtml(handbookOwner.trim() || 'Administrator');
    const notes = escapeHtml(exportNotes.trim() || s?.meta.notes || 'Offline auf USB-Stick & Ordner sichern');
    const poolsHtml = (s?.readiness.poolsSummary || ['Keine ZFS-Pools erkannt'])
      .map((p) => `<li><code>${escapeHtml(p)}</code></li>`)
      .join('');
    const etcHtml = (s?.readiness.etcFiles || [])
      .map((f) => `<li><code>${escapeHtml(f)}</code></li>`)
      .join('');

    return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>ArctisOS Offline Notfall-Handbuch — ${hostname}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #ffffff; max-width: 820px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
  header { border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 24px; }
  h1 { margin: 0; font-size: 22px; }
  h2 { font-size: 15px; margin-top: 24px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  .meta { font-size: 12px; color: #475569; margin-top: 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
  th, td { text-align: left; padding: 7px 10px; border: 1px solid #cbd5e1; }
  th { background: #f8fafc; width: 220px; }
  code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  pre { background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; overflow-x: auto; }
  .warn { border: 1px solid #b45309; background: #fffbeb; padding: 12px; border-radius: 6px; font-size: 13px; margin-top: 18px; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <header>
    <h1>ArctisOS NAS — Offline Notfall-Handbuch &amp; Recovery-Plan</h1>
    <div class="meta">Host: <strong>${hostname}</strong> · Stand: ${version} · Erstellt: ${escapeHtml(nowStr)} · Kontakt: ${owner}</div>
  </header>

  <h2>1. System-, Netzwerk- &amp; Speicher-Inventar</h2>
  <table>
    <tr><th>Hostname</th><td><code>${hostname}</code></td></tr>
    <tr><th>Heimnetz-IP / WebUI</th><td><code>http://${lanIp}:3000</code> (Nginx: <code>http://${lanIp}</code>)</td></tr>
    <tr><th>Physische Laufwerke</th><td>${Number(s?.readiness.disksCount ?? 0)} Datenträger · ${Number(s?.readiness.poolsCount ?? 0)} Pools</td></tr>
    <tr><th>Letzter Notfall-Tresor</th><td>${escapeHtml(s?.meta.lastExportAt ? new Date(s.meta.lastExportAt).toLocaleString('de-DE') : 'Ausstehend')}</td></tr>
    <tr><th>Tresor SHA-256</th><td><code>${escapeHtml(s?.meta.lastExportSha256 || '–')}</code></td></tr>
    <tr><th>Aufbewahrungsort</th><td>${notes}</td></tr>
  </table>

  <h2>2. Erkannte Speicher-Pools &amp; System-Dateien</h2>
  <ul>${poolsHtml}</ul>
  ${etcHtml ? `<p style="font-size:13px;margin-bottom:6px">Gesicherte System-Konfigurationen:</p><ul>${etcHtml}</ul>` : ''}

  ${
    includeBootFailback
      ? `<h2>3. Boot-Failback (GRUB Slot 42 &amp; Arch-ISO-Rettung)</h2>
  <ol style="font-size:13px">
    <li>Beim Start im GRUB-Menü den gesicherten Fallback-Eintrag <strong>ArctisOS Rescue / Slot 42 (LTS Kernel)</strong> wählen.</li>
    <li>Alternativ per ArctisOS Live-USB starten und ZFS-Pool importieren:
      <pre>zpool import -f -R /mnt tank\nsystemctl status arctisos-server nginx smbd</pre>
    </li>
    <li>Bei fehlerhaftem Kernel-Update Pre-Kernel-Snapshot prüfen:
      <pre>zfs list -t snapshot | grep arctis-prekernel\nzfs rollback tank@&lt;snapshot-name&gt;</pre>
    </li>
  </ol>`
      : ''
  }

  ${
    includeWireGuardNotes
      ? `<h2>4. SSH-, WireGuard- &amp; Hardware-Umzug (4 Schritte)</h2>
  <ol style="font-size:13px">
    <li>Neuen Host mit ArctisOS ISO installieren und Daten-Laufwerke anschließen.</li>
    <li>Speicher-Pools im WebUI oder per <code>zpool import</code> einbinden.</li>
    <li>Datei <code>.arctis-vault.json</code> im Notfall-Assistenten hochladen und mit dem separat verwahrten Passwort prüfen.</li>
    <li>Wiederherstellung mit <code>WIEDERHERSTELLEN</code> bestätigen und Restore-Drill-Check ausführen.</li>
  </ol>`
      : ''
  }

  <div class="warn">
    <strong>Sicherheitshinweis:</strong> Dieses Offline-Handbuch enthält bewusst <em>keine</em> Klartext-Passwörter oder privaten WireGuard-/SSH-Schlüssel. Tresor-Passwort handschriftlich ergänzen oder im Passwort-Manager hinterlegen.
  </div>
</body>
</html>`;
  };

  const handleDownloadHandbookHtml = () => {
    const html = buildOfflineHandbookHtml();
    const safeHost = (status?.hostname || 'nas').replace(/[^a-zA-Z0-9._-]/g, '-');
    downloadTextOrJson(
      `arctisos-notfall-handbuch-${safeHost}-${new Date().toISOString().slice(0, 10)}.html`,
      html,
      'text/html;charset=utf-8'
    );
    onNotify('Offline Notfall-Handbuch (.html, druckfertig) heruntergeladen.');
  };

  const handleDownloadHandbookPdf = () => {
    const s = status;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    let y = 18;
    const writeLine = (text: string, size = 10, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      const wrapped = doc.splitTextToSize(text, 174);
      doc.text(wrapped, 18, y);
      y += wrapped.length * (size * 0.45 + 1.4);
      if (y > 272) {
        doc.addPage();
        y = 18;
      }
    };

    writeLine('ArctisOS NAS — Offline Notfall-Handbuch & Recovery-Plan', 15, true);
    writeLine(
      `Host: ${s?.hostname || 'arctis-nas'} | Stand: v${s?.apiVersion || '2.97.0'} (${s?.codename || 'Arktika Lutra'}) | Erstellt: ${new Date().toLocaleDateString('de-DE')}`,
      9,
      false
    );
    y += 3;
    writeLine('1. System- & Netzwerk-Inventar', 12, true);
    writeLine(`Verantwortlich: ${handbookOwner.trim() || 'Administrator'}`);
    writeLine(`Heimnetz-IP / WebUI: http://${s?.lanIp || 'DHCP'}:3000`);
    writeLine(`Speicher-Pools: ${(s?.readiness.poolsSummary || ['Keine ZFS-Pools erkannt']).join(', ')}`);
    writeLine(`Datentraeger: ${s?.readiness.disksCount ?? 0} Laufwerke | ${s?.readiness.etcFilesCount ?? 0} gesicherte /etc-Dateien`);
    writeLine(`Tresor SHA-256: ${s?.meta.lastExportSha256 || 'Noch kein Export'}`);
    writeLine(`Aufbewahrung: ${exportNotes.trim() || s?.meta.notes || 'USB-Stick / Ordner'}`);
    y += 3;

    if (includeBootFailback) {
      writeLine('2. Boot-Failback (GRUB Slot 42 & Arch-ISO-Rettung)', 12, true);
      writeLine('- Beim Bootvorgang im GRUB-Menue den LTS-Fallback-Eintrag (Slot 42) starten.');
      writeLine('- Alternativ vom ArctisOS Live-ISO booten und Pool per "zpool import -f tank" einbinden.');
      writeLine('- Bei fehlerhaftem Kernel-Update "zfs rollback tank@arctis-prekernel-*" ausfuehren.');
      y += 3;
    }

    if (includeWireGuardNotes) {
      writeLine('3. Hardware-Umzug & Tresor-Wiederherstellung (4 Schritte)', 12, true);
      writeLine('1) ArctisOS ISO auf neuer Hardware installieren und Browser oeffnen.');
      writeLine('2) Daten-Festplatten anschliessen und Speicher-Pools importieren.');
      writeLine('3) Verschluesselte Datei .arctis-vault.json laden und Passwort pruefen.');
      writeLine('4) Mit WIEDERHERSTELLEN uebernehmen und Restore-Drill-Check pruefen.');
      y += 3;
    }

    writeLine('Hinweis: Passwoerter & private Schluessel werden nicht im PDF gespeichert.', 9, true);

    const safeHost = (s?.hostname || 'nas').replace(/[^a-zA-Z0-9._-]/g, '-');
    if (typeof document !== 'undefined') {
      doc.save(`arctisos-notfall-handbuch-${safeHost}-${new Date().toISOString().slice(0, 10)}.pdf`);
    }
    onNotify('Offline Notfall-Handbuch (.pdf) erfolgreich erstellt und heruntergeladen.');
  };

  const handleCopyPass = () => {
    const txt = buildEmergencyPassText();
    if (typeof navigator !== 'undefined' && navigator.clipboard) void navigator.clipboard.writeText(txt);
    setCopiedPass(true);
    onNotify('Notfall-Pass in die Zwischenablage kopiert.');
    setTimeout(() => setCopiedPass(false), 1800);
  };

  const handleDownloadPass = () => {
    downloadTextOrJson(
      `arctisos-notfall-pass-${status?.hostname || 'nas'}.txt`,
      buildEmergencyPassText(),
      'text/plain;charset=utf-8'
    );
    onNotify('Notfall-Pass (.txt) zum Ausdrucken heruntergeladen.');
  };

  const copyCommand = (cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(cmd);
    }
    setCopiedCmd(cmd);
    onNotify('Recovery-Befehl in die Zwischenablage kopiert.');
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  const readyCount = (status?.checklist || []).filter((c) => c.ready).length;
  const totalCheck = status?.checklist.length || 4;

  const expertRecoveryCommands = [
    {
      label: 'ZFS-Pools nach Hardware-Umzug scannen & importieren',
      cmd: 'sudo zpool import && sudo zpool import -f tank',
    },
    {
      label: 'Alle Pre-Update- & Pre-Kernel-Snapshots auflisten',
      cmd: 'zfs list -t snapshot -o name,creation,used -s creation | grep arctis-',
    },
    {
      label: 'GRUB-Einträge & installierte Arch-Kernel prüfen (Slot 42 Failback)',
      cmd: 'ls -lh /boot/vmlinuz-* /boot/initramfs-* && sudo grub-mkconfig -o /boot/grub/grub.cfg',
    },
    {
      label: 'ArctisOS Kerndienste & WebUI-Daemon prüfen / neu starten',
      cmd: 'sudo systemctl restart arctisos-server nginx smbd && sudo systemctl --failed',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Dual-View Switcher + Readiness KPIs */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Offline Notfall-Handbuch (PDF/HTML) &amp; NAS-Umzugs-Tresor
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Erstellt ein druckfertiges Offline-Notfall-Handbuch (PDF &amp; HTML) mit Pool-, Netzwerk- und Recovery-Plan sowie verschlüsselte <span className="font-mono">AES-256-GCM</span>-Tresore.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] p-0.5 bg-slate-50 dark:bg-[#141414]">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                Ansicht 1: Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Ansicht 2: Experten-Checkliste
              </button>
            </div>
            {isLive && (
              <button
                type="button"
                onClick={() => void loadStatus()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Aktualisieren
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Notfall-Bereitschaft</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {readyCount} / {totalCheck}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">NAS-Konfig-Bereiche</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {status?.readiness.configSectionsCount ?? 0} / {status?.readiness.totalSectionsCount ?? 0}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Pools &amp; Laufwerke</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {status?.readiness.poolsCount ?? 0} · {status?.readiness.disksCount ?? 0} Disks
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Letzter Tresor-Export</div>
            <div className="text-xs font-semibold mt-1.5 text-slate-800 dark:text-slate-100">
              {status?.meta.lastExportAt ? new Date(status.meta.lastExportAt).toLocaleDateString('de-DE') : 'Ausstehend'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
          {(status?.checklist || []).map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-white/[0.07] text-xs"
            >
              {item.ready ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              )}
              <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
            </div>
          ))}
        </div>
      </section>

      {viewMode === 'guided' ? (
        <>
          {/* Offline Notfall-Handbuch Generator (PDF / HTML) */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Offline Notfall-Handbuch Generator (PDF &amp; druckfertiges HTML)
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enthält Hostname, Heimnetz-IP, ZFS/Btrfs-Pool-Layout, GRUB-Slot-42-Failback und Arch-ISO-Wiederherstellung — komplett offline lesbar, ohne Klartext-Passwörter.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadHandbookHtml}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Offline-Handbuch (.html)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadHandbookPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Notfall-Handbuch (.pdf) erzeugen
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-1">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Verantwortliche Person / Kontakt</span>
                <input
                  type="text"
                  value={handbookOwner}
                  onChange={(e) => setHandbookOwner(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                />
              </label>
              <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={includeBootFailback}
                  onChange={(e) => setIncludeBootFailback(e.target.checked)}
                />
                GRUB Slot-42 &amp; ISO-Rettungsplan einbinden
              </label>
              <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={includeWireGuardNotes}
                  onChange={(e) => setIncludeWireGuardNotes(e.target.checked)}
                />
                SSH-/WireGuard- &amp; Hardware-Umzugs-Leitfaden
              </label>
            </div>
          </section>

          {/* Two-Column Action Grid: Export Vault + Restore / Migration */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Export AES-256-GCM Emergency Vault */}
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  1. Verschlüsselten Notfall-Tresor erstellen
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verschlüsselt Ihre komplette NAS-Konfiguration und Dienstdateien mit <span className="font-mono">AES-256-GCM + scrypt</span> und SHA-256-Prüfsumme.
              </p>

              <form onSubmit={handleExportVault} className="space-y-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Tresor-Passwort (mindestens 12 Zeichen)
                  </span>
                  <input
                    type="password"
                    value={exportPassphrase}
                    onChange={(e) => setExportPassphrase(e.target.value)}
                    minLength={12}
                    placeholder="Starkes Passwort für den Notfall-Tresor"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                    required
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Notiz / Aufbewahrungsort (optional)
                  </span>
                  <input
                    type="text"
                    value={exportNotes}
                    onChange={(e) => setExportNotes(e.target.value)}
                    placeholder="z. B. Kopie auf blauem USB-Stick im Safe"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  {busy ? 'Erstelle Tresor...' : 'Notfall-Tresor (.arctis-vault.json) herunterladen'}
                </button>
              </form>
            </section>

            {/* 2. Verify & Restore on New NAS */}
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  2. Tresor prüfen &amp; auf neuem NAS wiederherstellen
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Zuerst unverbindlich entschlüsseln &amp; Integrität prüfen — erst nach Eingabe von <span className="font-mono">WIEDERHERSTELLEN</span> werden Einstellungen (mit automatischer <span className="font-mono">.pre-restore.bak</span>-Sicherung) übernommen.
              </p>

              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.arctis-vault.json"
                  onChange={(e) => void handleFilePick(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-dashed border-slate-300 dark:border-white/[0.2] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadedFilename ? `Geladen: ${uploadedFilename}` : 'Tresor-Datei (.arctis-vault.json) auswählen'}
                </button>

                <div className="flex gap-2">
                  <input
                    type="password"
                    value={restorePassphrase}
                    onChange={(e) => setRestorePassphrase(e.target.value)}
                    placeholder="Tresor-Passwort zum Entschlüsseln"
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={busy || !uploadedVault}
                    onClick={() => void handleVerifyVault()}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
                  >
                    Prüfen
                  </button>
                </div>

                {verifiedInfo && (
                  <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 space-y-2.5 text-xs">
                    <div className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Tresor verifiziert: {verifiedInfo.sourceHostname} · v{verifiedInfo.sourceVersion}
                    </div>
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-200">
                      Enthält {verifiedInfo.configSectionsCount} NAS-Bereiche &amp; {verifiedInfo.etcFilesCount} Dienst-Konfigurationen.
                    </div>
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={confirmPhrase}
                        onChange={(e) => setConfirmPhrase(e.target.value)}
                        placeholder="WIEDERHERSTELLEN eintippen"
                        className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={busy || confirmPhrase.trim().toUpperCase() !== 'WIEDERHERSTELLEN'}
                        onClick={() => void handleRestoreVault()}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-40"
                      >
                        Übernehmen
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Printable / Downloadable Emergency Pass */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Persönlicher Notfall-Pass (Kurzübersicht als Klartext)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPass}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  {copiedPass ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  Kopieren
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPass}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Notfall-Pass (.txt) laden
                </button>
              </div>
            </div>

            <pre className="p-4 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto leading-relaxed">
              {buildEmergencyPassText()}
            </pre>
          </section>
        </>
      ) : (
        /* Ansicht 2: Experten-Recovery-Checkliste & direkte CLI-Befehle */
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Experten-Recovery-Checkliste &amp; Arch/ZFS-Notfallbefehle
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Kompakte Schrittfolge für Live-ISO-Rettung, ZFS-Pool-Import, GRUB-Failback und Dienst-Diagnose.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadHandbookHtml}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                HTML-Handbuch
              </button>
              <button
                type="button"
                onClick={handleDownloadHandbookPdf}
                className="px-3 py-1.5 text-xs font-semibold bg-[#0067C0] text-white rounded-lg"
              >
                PDF-Handbuch
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {expertRecoveryCommands.map((entry) => (
              <div
                key={entry.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{entry.label}</div>
                  <code className="block font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF] break-all">
                    {entry.cmd}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => copyCommand(entry.cmd)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  {copiedCmd === entry.cmd ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Kopieren
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
