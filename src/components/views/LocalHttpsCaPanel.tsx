import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Laptop,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import {
  fetchLiveLocalCaStatus,
  runLiveLocalCaAction,
  type LocalCaStatusResponse,
  type LocalCaTrustGuide,
} from '../../utils/liveHostClient';

interface LocalHttpsCaPanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const SAN_PRESETS = [
  {
    id: 'wildcard',
    label: 'Wildcard LAN (*.nas.local)',
    detail: 'Deckt alle lokalen Subdomains mit einem Zertifikat ab',
    domains: '*.nas.local, nas.local',
  },
  {
    id: 'core-apps',
    label: 'NAS-Standard-Apps',
    detail: 'Immich, Jellyfin, Vaultwarden & Paperless-ngx',
    domains: 'nas.local, fotos.nas.local, kino.nas.local, vault.nas.local, docs.nas.local',
  },
  {
    id: 'homelab',
    label: 'Medien & Smart-Home',
    detail: 'Jellyfin, Home Assistant, Grafana & Proxmox-Proxy',
    domains: 'jellyfin.nas.local, immich.nas.local, home.nas.local, monitor.nas.local',
  },
];

const TLS_EXPERT_CHECKLIST = [
  {
    id: 'tls-key',
    title: 'Root-CA-Schlüssel streng auf 0600 (Root-only)',
    detail: '/etc/arctisos/local-ca/root-ca.key verlässt niemals das NAS und ist nur für root lesbar.',
  },
  {
    id: 'tls-san',
    title: 'SAN-Erweiterungen statt reinem Common Name',
    detail: 'Moderne Browser (Chrome, Safari, Firefox) verlangen DNS-Einträge im subjectAltName-Block.',
  },
  {
    id: 'tls-825',
    title: 'Laufzeit <= 825 Tage (Apple/Browser-konform)',
    detail: 'Leaf-Zertifikate werden automatisch auf 825 Tage begrenzt, damit macOS/iOS sie ohne Warnung akzeptieren.',
  },
  {
    id: 'tls-trust',
    title: 'Root-CA in Client-Trust-Stores importieren',
    detail: 'Nur die öffentliche root-ca.crt auf Windows, macOS, Linux, iOS und Android vertrauen.',
  },
  {
    id: 'tls-proxy',
    title: 'Reverse-Proxy (Nginx / Caddy) testen & neu laden',
    detail: 'Vor jedem Reload nginx -t ausführen und TLS 1.3 + moderne Cipher aktivieren.',
  },
];

const PREVIEW_LOCAL_CA: LocalCaStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  opensslInstalled: true,
  certbotInstalled: true,
  caInitialized: true,
  caCommonName: 'ArctisOS Local Root CA',
  caCreatedAt: new Date(Date.now() - 86400000 * 30).toISOString(),
  caFingerprint: 'A4:7E:12:9C:55:B0:3F:88:10:D4:6C:21:E9:08:7A:4B',
  caValidUntil: 'Dec 18 12:00:00 2036 GMT',
  rootCaPem:
    '-----BEGIN CERTIFICATE-----\nMIIFXjCCA0agAwIBAgIUArctisOSLocalRootCAPreviewCertificate001==\n-----END CERTIFICATE-----\n',
  issuedCerts: [
    {
      id: 'cert-1',
      primaryDomain: '*.nas.local',
      sans: ['*.nas.local', 'nas.local', 'fotos.nas.local', 'kino.nas.local', 'vault.nas.local'],
      certPath: '/etc/arctisos/local-ca/certs/wildcard.nas.local.crt',
      keyPath: '/etc/arctisos/local-ca/certs/wildcard.nas.local.key',
      issuedAt: new Date(Date.now() - 86400000 * 10).toISOString(),
      expiresAt: new Date(Date.now() + 86400000 * 815).toISOString(),
    },
  ],
};

function buildDefaultTrustGuide(ca: LocalCaStatusResponse): LocalCaTrustGuide {
  const certFileName = 'arctisos-local-root-ca.crt';
  return {
    generatedAt: new Date().toISOString(),
    caInitialized: ca.caInitialized,
    caCommonName: ca.caCommonName,
    caFingerprint: ca.caFingerprint || 'Noch nicht initialisiert',
    caValidUntil: ca.caValidUntil || '10 Jahre nach Initialisierung',
    certFileName,
    primaryExample: ca.issuedCerts[0]?.primaryDomain || '*.nas.local',
    commands: {
      windowsPowerShell: `certutil -addstore -f "Root" "$env:USERPROFILE\\Downloads\\${certFileName}"`,
      macosTerminal: `sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ~/Downloads/${certFileName}`,
      archLinux: `sudo trust anchor --store ~/Downloads/${certFileName} && sudo update-ca-trust`,
      debianUbuntu: `sudo cp ~/Downloads/${certFileName} /usr/local/share/ca-certificates/arctisos-root-ca.crt && sudo update-ca-certificates`,
      iosAndroidHint: `Datei ${certFileName} auf iOS/iPadOS öffnen -> Einstellungen -> Geladenes Profil installieren -> Allgemein -> Info -> Zertifikatsvertrauenseinstellungen aktivieren. Unter Android: Einstellungen -> Sicherheit -> Verschlüsselung & Anmeldedaten -> Zertifikat installieren -> CA-Zertifikat.`,
    },
  };
}

function downloadFile(filename: string, content: string, mime = 'application/x-x509-ca-cert') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const LocalHttpsCaPanel: React.FC<LocalHttpsCaPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<LocalCaStatusResponse>(isLive, PREVIEW_LOCAL_CA);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [caName, setCaName] = useState('ArctisOS Local Root CA');
  const [domainsInput, setDomainsInput] = useState('*.nas.local, nas.local');
  const [trustGuide, setTrustGuide] = useState<LocalCaTrustGuide | null>(null);
  const [trustOsTab, setTrustOsTab] = useState<'windows' | 'macos' | 'arch' | 'debian' | 'mobile'>('windows');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'tls-key': true,
    'tls-san': true,
    'tls-825': true,
  });

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setData(PREVIEW_LOCAL_CA);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveLocalCaStatus(adminToken);
      setData(res);
      if (res.caCommonName) setCaName(res.caCommonName);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'HTTPS-CA Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
      onNotify(`${label} in die Zwischenablage kopiert.`);
    } catch {
      onNotify('Kopieren nicht möglich.');
    }
  };

  const handleLoadTrustGuide = async () => {
    if (!data) return;
    if (!isLive) {
      const guide = buildDefaultTrustGuide(data);
      setTrustGuide(guide);
      onNotify(`Client-Trust-Export für ${guide.caCommonName} bereit.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy('trust_guide');
    try {
      const res = await runLiveLocalCaAction(adminToken, { action: 'trust_guide' });
      setData(res.status);
      if (res.trustGuide) setTrustGuide(res.trustGuide);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Client-Trust-Export fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleInitCa = async () => {
    if (!isLive) {
      setData((prev) => ({
        ...prev,
        caInitialized: true,
        caCommonName: caName.trim() || 'ArctisOS Local Root CA',
        caCreatedAt: new Date().toISOString(),
      }));
      onNotify(`Vorschau: Lokale 4096-Bit Root-CA „${caName}“ erstellt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy('init_ca');
    try {
      const res = await runLiveLocalCaAction(adminToken, { action: 'init_ca', commonName: caName.trim() });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Root-CA konnte nicht erstellt werden.');
    } finally {
      setBusy(null);
    }
  };

  const handleIssueLeaf = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = domainsInput
      .split(/[,\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (list.length === 0) {
      onNotify('Bitte mindestens eine Domain angeben (z. B. *.nas.local oder fotos.nas.local).');
      return;
    }
    if (!isLive) {
      const primary = list[0];
      const slug = primary.replace(/^\*\./, 'wildcard.');
      setData((prev) => ({
        ...prev,
        issuedCerts: [
          {
            id: `cert-${Date.now()}`,
            primaryDomain: primary,
            sans: list,
            certPath: `/etc/arctisos/local-ca/certs/${slug}.crt`,
            keyPath: `/etc/arctisos/local-ca/certs/${slug}.key`,
            issuedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 825 * 86400000).toISOString(),
          },
          ...prev.issuedCerts.filter((c) => c.primaryDomain !== primary),
        ],
      }));
      onNotify(`Vorschau: Wildcard-/SAN-Zertifikat für ${list.join(', ')} signiert.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy('issue_leaf');
    try {
      const res = await runLiveLocalCaAction(adminToken, { action: 'issue_leaf', domains: list });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Zertifikatsausstellung fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleCertbotRenew = async () => {
    if (!isLive) {
      onNotify('Vorschau: Let’s Encrypt Erneuerung (certbot renew) geprüft — alle Zertifikate aktuell.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy('certbot');
    try {
      const res = await runLiveLocalCaAction(adminToken, { action: 'certbot_renew' });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Certbot-Erneuerung fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const effectiveGuide = trustGuide ?? buildDefaultTrustGuide(data);
  const activeCert = data.issuedCerts[0];
  const checkedCount = TLS_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;

  const expertCliCommands = [
    {
      id: 'cli-ca-info',
      label: 'Lokale Root-CA Fingerabdruck & Laufzeit prüfen',
      cmd: 'openssl x509 -in /etc/arctisos/local-ca/root-ca.crt -noout -subject -dates -fingerprint -sha256',
    },
    {
      id: 'cli-san-check',
      label: 'Wildcard- & SAN-Einträge eines Server-Zertifikats prüfen',
      cmd: `openssl x509 -in ${activeCert?.certPath || '/etc/arctisos/local-ca/certs/wildcard.nas.local.crt'} -noout -text | grep -A2 "Subject Alternative Name"`,
    },
    {
      id: 'cli-verify',
      label: 'Zertifikatskette gegen Root-CA verifizieren',
      cmd: `openssl verify -CAfile /etc/arctisos/local-ca/root-ca.crt ${activeCert?.certPath || '/etc/arctisos/local-ca/certs/wildcard.nas.local.crt'}`,
    },
    {
      id: 'cli-nginx',
      label: 'Reverse-Proxy testen & Let’s Encrypt Dry-Run',
      cmd: 'sudo nginx -t && sudo systemctl reload nginx && sudo certbot renew --dry-run',
    },
  ];

  const activeTrustCommand =
    trustOsTab === 'windows'
      ? effectiveGuide.commands.windowsPowerShell
      : trustOsTab === 'macos'
        ? effectiveGuide.commands.macosTerminal
        : trustOsTab === 'arch'
          ? effectiveGuide.commands.archLinux
          : trustOsTab === 'debian'
            ? effectiveGuide.commands.debianUbuntu
            : effectiveGuide.commands.iosAndroidHint;

  const fullTrustGuideTxt = [
    '====================================================================',
    `ArctisOS NAS — LAN-HTTPS Client-Trust-Export (${effectiveGuide.caCommonName})`,
    '====================================================================',
    `SHA-256 Fingerprint : ${effectiveGuide.caFingerprint}`,
    `Gültig bis          : ${effectiveGuide.caValidUntil}`,
    `Zertifikatsdatei    : ${effectiveGuide.certFileName}`,
    '',
    '[Windows PowerShell (als Administrator)]',
    effectiveGuide.commands.windowsPowerShell,
    '',
    '[macOS Terminal]',
    effectiveGuide.commands.macosTerminal,
    '',
    '[Arch Linux]',
    effectiveGuide.commands.archLinux,
    '',
    '[Debian / Ubuntu]',
    effectiveGuide.commands.debianUbuntu,
    '',
    '[iOS / iPadOS / Android]',
    effectiveGuide.commands.iosAndroidHint,
    '====================================================================',
  ].join('\n');

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      {/* Header + Dual-View Switch */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Lokale LAN-HTTPS-CA (Wildcard *.nas.local &amp; Client-Trust-Export)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            4096-Bit Root-CA auf dem NAS, Wildcard-/SAN-Zertifikate ohne Browser-Warnung sowie 1-Klick Client-Trust-Befehle für Windows, macOS, Linux, iOS &amp; Android.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Ansichtsmodus Lokale LAN-HTTPS-CA"
            className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'guided'}
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#1F1F1F] text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/[0.12]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Geführter Assistent
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'expert'}
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#1F1F1F] text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/[0.12]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
              Experten-Checkliste
            </button>
          </div>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleCertbotRenew()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#181818]"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Let&apos;s Encrypt prüfen
          </button>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-600 dark:text-slate-300"
            title="Aktualisieren"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* Step 1 + Step 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Root-CA Status & Download */}
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  1. Lokale Root-Zertifizierungsstelle (CA)
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {data.caInitialized ? 'Aktiv · RSA-4096' : 'Nicht initialisiert'}
                </span>
              </div>

              {data.caInitialized ? (
                <div className="space-y-1.5 text-xs">
                  <div className="text-slate-800 dark:text-slate-200 font-medium">{data.caCommonName}</div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                    SHA-256: {data.caFingerprint || 'verifiziert'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Gültig bis: {data.caValidUntil || '10 Jahre'} · Private Key 0600 bleibt lokal
                  </div>
                  <div className="pt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!data.rootCaPem}
                      onClick={() => downloadFile('arctisos-local-root-ca.crt', data.rootCaPem)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Root-CA (.crt) laden
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleLoadTrustGuide()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                    >
                      <Laptop className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      Client-Trust aktualisieren
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={caName}
                    onChange={(e) => setCaName(e.target.value)}
                    placeholder="ArctisOS Local Root CA"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleInitCa()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] rounded-lg"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Root-CA jetzt erzeugen (RSA-4096)
                  </button>
                </div>
              )}
            </div>

            {/* Wildcard & SAN Zertifikat ausstellen */}
            <form onSubmit={(e) => void handleIssueLeaf(e)} className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                2. Wildcard- oder SAN-TLS-Zertifikat signieren
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {SAN_PRESETS.map((preset) => {
                  const selected = domainsInput.trim() === preset.domains;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setDomainsInput(preset.domains)}
                      className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08]'
                          : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-1">
                        <span className="truncate">{preset.label}</span>
                        {selected && <CheckCircle2 className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{preset.detail}</div>
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={domainsInput}
                onChange={(e) => setDomainsInput(e.target.value)}
                placeholder="*.nas.local, nas.local, fotos.nas.local"
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={busy !== null || !data.caInitialized}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {busy === 'issue_leaf' ? 'Signiere…' : 'Wildcard-/SAN-Zertifikat signieren (825 Tage)'}
              </button>
            </form>
          </div>

          {/* Step 3: Client-Trust-Export-Assistent */}
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Laptop className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  3. Client-Trust-Export-Assistent (Browser-Warnungen dauerhaft entfernen)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Nach dem Download von <span className="font-mono">{effectiveGuide.certFileName}</span> den passenden Befehl auf dem Endgerät ausführen.
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadFile('arctisos-client-trust-anleitung.txt', fullTrustGuideTxt, 'text/plain;charset=utf-8')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
              >
                <Download className="w-3.5 h-3.5" />
                Trust-Anleitung (.txt)
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'windows', label: 'Windows PowerShell' },
                  { id: 'macos', label: 'macOS' },
                  { id: 'arch', label: 'Arch Linux' },
                  { id: 'debian', label: 'Debian / Ubuntu' },
                  { id: 'mobile', label: 'iOS / Android' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTrustOsTab(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                    trustOsTab === tab.id
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.08] dark:bg-[#4CC2FF]/[0.12] text-[#0067C0] dark:text-[#4CC2FF]'
                      : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#050505] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all">
                {activeTrustCommand}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopy(`trust-${trustOsTab}`, activeTrustCommand, 'Client-Trust-Befehl')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] text-slate-700 dark:text-slate-200 shrink-0"
              >
                {copiedKey === `trust-${trustOsTab}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copiedKey === `trust-${trustOsTab}` ? 'Kopiert' : 'Kopieren'}
              </button>
            </div>
          </div>

          {/* Ausgestellte Zertifikate */}
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#111111] text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                  <tr>
                    <th className="px-3.5 py-2 font-medium">Hauptdomain &amp; SANs</th>
                    <th className="px-3.5 py-2 font-medium">Host-Pfad (Nginx / Caddy)</th>
                    <th className="px-3.5 py-2 font-medium text-right">Gültig bis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {data.issuedCerts.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3.5 py-4 text-center text-slate-500 dark:text-slate-400">
                        Noch keine lokalen Server-Zertifikate signiert.
                      </td>
                    </tr>
                  ) : (
                    data.issuedCerts.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                        <td className="px-3.5 py-2.5">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {c.primaryDomain}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            SANs: {c.sans.join(' · ')}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {c.certPath}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono tabular-nums text-[11px] text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {new Date(c.expiresAt).toLocaleDateString('de-DE')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Ansicht 2: Experten-Checkliste */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                LAN-TLS &amp; Root-CA Experten-Checkliste
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {checkedCount}/{TLS_EXPERT_CHECKLIST.length} geprüft
              </span>
            </div>
            <div className="space-y-2">
              {TLS_EXPERT_CHECKLIST.map((item) => (
                <label
                  key={item.id}
                  className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50/50 dark:bg-[#111111] cursor-pointer text-xs"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedItems[item.id])}
                    onChange={(e) =>
                      setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))
                    }
                    className="mt-0.5 accent-[#0067C0]"
                  />
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              OpenSSL-, Nginx- &amp; Certbot-Diagnosebefehle
            </div>
            <div className="space-y-2.5">
              {expertCliCommands.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#050505] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {item.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.id, item.cmd, item.label)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline shrink-0"
                    >
                      {copiedKey === item.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === item.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all">
                    {item.cmd}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
