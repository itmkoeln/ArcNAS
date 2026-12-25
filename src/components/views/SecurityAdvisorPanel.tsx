import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { NasState, NavSectionId } from '../../types/nas';
import {
  fetchLiveTlsAudit,
  fetchSecurityAdvisor,
  LiveConnectionMode,
  runSecurityAdvisorFix,
  SecurityAdvisorCheck,
  SecurityAdvisorReport,
  TlsAuditResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface SecurityAdvisorPanelProps {
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  onNavigateTab?: (tab: 'security-advisor' | 'directories' | 'acls' | 'users' | '2fa' | 'audit-log') => void;
  onNavigateSection?: (section: NavSectionId) => void;
  initialViewMode?: DualViewMode;
}

function buildPreviewReport(state: NasState): SecurityAdvisorReport {
  const ipsActive = Boolean(state.intrusionPrevention?.enabled);
  const twoFaActive = Boolean(state.twoFactor?.enabled);
  const pqcActive = Boolean(state.pqcSecurity?.enabled || state.pqcSecurity?.sshPqcKex);
  const leCount = state.letsEncrypt?.certificates?.length || 0;

  const checks: SecurityAdvisorCheck[] = [
    {
      id: 'ssh_root_login',
      category: 'Zugang & SSH',
      title: 'SSH Root-Passwortanmeldung',
      status: 'ok',
      weight: 16,
      currentValue: 'PermitRootLogin prohibit-password',
      summary: 'Direkte Root-Anmeldung per Passwort ist über SSH blockiert.',
      recommendation: 'Keine Aktion erforderlich — SSH-Schlüssel bleiben weiterhin nutzbar.',
      fixId: null,
      fixLabel: null,
    },
    {
      id: 'firewall_active',
      category: 'Netzwerk & Firewall',
      title: 'Firewall & Dienst-Freigaben',
      status: 'ok',
      weight: 16,
      currentValue: 'Aktiv · alle Dienste frei',
      summary: 'Host-Firewall ist aktiv und alle laufenden NAS-Dienste sind sauber erreichbar.',
      recommendation: 'Firewall-Schutz und Dienst-Erreichbarkeit sind optimal aufeinander abgestimmt.',
      fixId: null,
      fixLabel: null,
    },
    {
      id: 'ips_fail2ban',
      category: 'Netzwerk & Firewall',
      title: 'Angriffsschutz (IPS & Fail2ban)',
      status: ipsActive ? 'ok' : 'warn',
      weight: 12,
      currentValue: ipsActive ? 'ArctisOS IPS aktiv' : 'Deaktiviert',
      summary: ipsActive
        ? 'Automatische IP-Sperre bei wiederholten Fehlversuchen ist eingeschaltet.'
        : 'Automatische Brute-Force-Sperre (IPS) ist derzeit ausgeschaltet.',
      recommendation: ipsActive
        ? 'Fehlgeschlagene Anmeldungen werden automatisch zeitweise gesperrt.'
        : 'IPS aktivieren, um wiederholte Login-Angriffe automatisch abzuwehren.',
      fixId: ipsActive ? null : 'ips_fail2ban',
      fixLabel: ipsActive ? null : 'IPS aktivieren',
    },
    {
      id: 'two_factor_auth',
      category: 'Benutzer & Anmeldung',
      title: '2-Faktor-Authentifizierung (TOTP, FIDO2 & YubiKey)',
      status:
        twoFaActive ||
        (state.twoFactor.webAuthnCredentials?.length ?? 0) > 0 ||
        (state.twoFactor.smartCardBindings?.length ?? 0) > 0
          ? 'ok'
          : 'warn',
      weight: 12,
      currentValue:
        (state.twoFactor.webAuthnCredentials?.length ?? 0) > 0 ||
        (state.twoFactor.smartCardBindings?.length ?? 0) > 0
          ? `Hardware-2FA aktiv (${state.twoFactor.webAuthnCredentials?.length ?? 0} FIDO2 · ${state.twoFactor.smartCardBindings?.length ?? 0} YubiKey PIV)`
          : twoFaActive
          ? 'TOTP / Authenticator aktiv'
          : 'Nicht eingerichtet',
      summary:
        (state.twoFactor.webAuthnCredentials?.length ?? 0) > 0 ||
        (state.twoFactor.smartCardBindings?.length ?? 0) > 0
          ? 'Phishing-resistente Hardware-2FA per FIDO2/WebAuthn und YubiKey Smart-Card ist aktiv.'
          : twoFaActive
          ? 'Admin-Konten sind durch TOTP-Einmalcodes geschützt (Hardware-2FA empfohlen).'
          : 'Anmeldung erfolgt bisher nur mit Benutzername und Passwort.',
      recommendation:
        (state.twoFactor.webAuthnCredentials?.length ?? 0) > 0 ||
        (state.twoFactor.smartCardBindings?.length ?? 0) > 0
          ? 'Bewahren Sie einen zweiten YubiKey sowie Ihre Recovery-Codes sicher offline auf.'
          : 'Registrieren Sie im Tab „2FA (TOTP, FIDO2 & YubiKey)“ einen FIDO2-Schlüssel oder eine YubiKey Smart-Card.',
      fixId: null,
      navigateTarget:
        (state.twoFactor.webAuthnCredentials?.length ?? 0) > 0 ||
        (state.twoFactor.smartCardBindings?.length ?? 0) > 0
          ? null
          : 'identity:2fa',
      fixLabel:
        (state.twoFactor.webAuthnCredentials?.length ?? 0) > 0 ||
        (state.twoFactor.smartCardBindings?.length ?? 0) > 0
          ? null
          : 'Hardware-2FA einrichten',
    },
    {
      id: 'system_updates',
      category: 'System & Pakete',
      title: 'System- & Sicherheitsupdates',
      status: 'ok',
      weight: 12,
      currentValue: 'Aktuell (0 ausstehend)',
      summary: 'Alle Systempakete auf diesem Arch Linux NAS sind auf dem neuesten Stand.',
      recommendation: 'Regelmäßige Updates halten Kernel, OpenSSH und Samba sicher.',
      fixId: null,
      navigateTarget: null,
      fixLabel: null,
    },
    {
      id: 'tls_certificates',
      category: 'Verschlüsselung & TLS',
      title: 'HTTPS / TLS-Zertifikate',
      status: leCount > 0 ? 'ok' : 'warn',
      weight: 10,
      currentValue: leCount > 0 ? `Gültig (${leCount} Zertifikat)` : 'Selbstsigniert / nur HTTP',
      summary:
        leCount > 0
          ? `${leCount} gültige(s) Let’s Encrypt HTTPS-Zertifikat(e) aktiv.`
          : 'Noch kein öffentliches Let’s Encrypt-Zertifikat eingerichtet.',
      recommendation:
        leCount > 0
          ? 'Automatische Verlängerung im Blick behalten.'
          : 'Für externen Zugriff unter „Hardware & Energie → Let’s Encrypt“ ein Zertifikat ausstellen.',
      fixId: null,
      navigateTarget: leCount > 0 ? null : 'operations',
      fixLabel: leCount > 0 ? null : 'TLS einrichten',
    },
    {
      id: 'smb_encryption',
      category: 'Dateifreigaben',
      title: 'SMB3-Transportverschlüsselung',
      status: 'warn',
      weight: 10,
      currentValue: 'Unverschlüsselt',
      summary: 'Samba-Freigaben übertragen Daten derzeit ohne aktivierte SMB3-Verschlüsselung.',
      recommendation: 'SMB3-Verschlüsselung (desired) aktivieren — kompatibel mit Windows 10/11, macOS und Linux.',
      fixId: 'smb_encryption',
      fixLabel: 'SMB3 verschlüsseln',
    },
    {
      id: 'pqc_ssh_tls',
      category: 'Verschlüsselung & TLS',
      title: 'Post-Quantum-Schutz (ML-KEM-768)',
      status: pqcActive ? 'ok' : 'warn',
      weight: 12,
      currentValue: pqcActive ? 'ML-KEM-768 Hybrid aktiv' : 'Klassisch (Curve25519)',
      summary: pqcActive
        ? 'SSH verwendet quantensicheren hybriden ML-KEM-768-Schlüsselaustausch.'
        : 'SSH nutzt noch keinen hybriden Post-Quantum-Schlüsselaustausch.',
      recommendation: pqcActive
        ? 'Schützt Verbindungen vor zukünftiger Entschlüsselung.'
        : 'Hybriden ML-KEM-768-Schutz aktivieren (mit abwärtskompatiblem Curve25519-Fallback).',
      fixId: pqcActive ? null : 'pqc_ssh_tls',
      fixLabel: pqcActive ? null : 'PQC aktivieren',
    },
  ];

  const totalWeight = checks.reduce((s, c) => s + c.weight, 0);
  const earned = checks.reduce((s, c) => s + (c.status === 'ok' ? c.weight : c.status === 'warn' ? c.weight * 0.45 : 0), 0);
  const score = totalWeight > 0 ? Math.round((earned / totalWeight) * 100) : 100;
  return {
    ok: true,
    scannedAt: new Date().toISOString(),
    hostname: state.hostname || 'arctisos-nas',
    score,
    grade: score >= 85 ? 'Sehr sicher' : score >= 60 ? 'Verbesserung empfohlen' : 'Handlungsbedarf',
    counts: {
      ok: checks.filter((c) => c.status === 'ok').length,
      warn: checks.filter((c) => c.status === 'warn').length,
      critical: checks.filter((c) => c.status === 'critical').length,
    },
    checks,
  };
}

function recalculateReport(report: SecurityAdvisorReport, nextChecks: SecurityAdvisorCheck[]): SecurityAdvisorReport {
  const totalWeight = nextChecks.reduce((s, c) => s + c.weight, 0);
  const earned = nextChecks.reduce(
    (s, c) => s + (c.status === 'ok' ? c.weight : c.status === 'warn' ? c.weight * 0.45 : 0),
    0
  );
  const score = totalWeight > 0 ? Math.round((earned / totalWeight) * 100) : 100;
  return {
    ...report,
    scannedAt: new Date().toISOString(),
    score,
    grade: score >= 85 ? 'Sehr sicher' : score >= 60 ? 'Verbesserung empfohlen' : 'Handlungsbedarf',
    counts: {
      ok: nextChecks.filter((c) => c.status === 'ok').length,
      warn: nextChecks.filter((c) => c.status === 'warn').length,
      critical: nextChecks.filter((c) => c.status === 'critical').length,
    },
    checks: nextChecks,
  };
}

function buildPreviewTlsAudit(state: NasState): TlsAuditResponse {
  const now = Date.now();
  const host = state.hostname || 'arctisos-nas';
  const certs = [
    {
      id: 'preview-le-main',
      domain: `${host}.local`,
      issuer: 'ArctisOS Lokale Stamm-CA',
      path: `/etc/arctisos/local-ca/${host}.crt`,
      source: 'local-ca' as const,
      notBefore: new Date(now - 60 * 86400000).toISOString(),
      notAfter: new Date(now + 305 * 86400000).toISOString(),
      daysRemaining: 305,
      status: 'ok' as const,
    },
    {
      id: 'preview-le-ext',
      domain: `nas.${host}.example.de`,
      issuer: "Let's Encrypt R11",
      path: `/etc/letsencrypt/live/nas.${host}.example.de/fullchain.pem`,
      source: 'letsencrypt' as const,
      notBefore: new Date(now - 72 * 86400000).toISOString(),
      notAfter: new Date(now + 18 * 86400000).toISOString(),
      daysRemaining: 18,
      status: 'warn' as const,
    },
    {
      id: 'preview-proxy-immich',
      domain: `fotos.${host}.example.de`,
      issuer: "Let's Encrypt R11",
      path: `/etc/arctisos/proxy-certs/fotos.pem`,
      source: 'proxy' as const,
      notBefore: new Date(now - 85 * 86400000).toISOString(),
      notAfter: new Date(now + 5 * 86400000).toISOString(),
      daysRemaining: 5,
      status: 'critical' as const,
    },
  ];
  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    opensslAvailable: true,
    scanDirs: ['/etc/letsencrypt/live', '/etc/arctisos/local-ca', '/etc/arctisos/proxy-certs', '/etc/nginx/ssl'],
    summary: {
      total: certs.length,
      okCount: 1,
      warnCount: 1,
      criticalCount: 1,
      expiredCount: 0,
    },
    certificates: certs,
  };
}

export const SecurityAdvisorPanel: React.FC<SecurityAdvisorPanelProps> = ({
  state,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  onNavigateTab,
  onNavigateSection,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [report, setReport] = useState<SecurityAdvisorReport | null>(() =>
    isLive ? null : buildPreviewReport(state)
  );
  const [tlsAudit, setTlsAudit] = useState<TlsAuditResponse | null>(() =>
    isLive ? null : buildPreviewTlsAudit(state)
  );
  const [loading, setLoading] = useState(false);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fixingId, setFixingId] = useState<string | null>(null);
  const [batchHardening, setBatchHardening] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('Alle');
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);

  const runScan = useCallback(async () => {
    setErrorMsg(null);
    if (!isLive) {
      setReport(buildPreviewReport(state));
      setTlsAudit(buildPreviewTlsAudit(state));
      onNotify('Sicherheits-Scorecard & TLS-Ablaufprüfung abgeschlossen (Vorschau).');
      return;
    }
    if (!adminToken) {
      setAuthNeeded(true);
      return;
    }
    setLoading(true);
    setAuthNeeded(false);
    try {
      const [data, tlsData] = await Promise.all([
        fetchSecurityAdvisor(adminToken),
        fetchLiveTlsAudit(adminToken).catch(() => null),
      ]);
      setReport(data);
      if (tlsData) setTlsAudit(tlsData);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Sicherheitsprüfung fehlgeschlagen.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, state, onNotify]);

  useEffect(() => {
    if (!isLive) {
      setReport(buildPreviewReport(state));
      setAuthNeeded(false);
      return;
    }
    if (!adminToken) {
      setAuthNeeded(true);
      setReport(null);
      return;
    }
    void runScan();
  }, [isLive, adminToken]);

  const handleFix = async (check: SecurityAdvisorCheck) => {
    if (!check.fixId) return;
    setFixingId(check.id);
    setErrorMsg(null);
    try {
      if (!isLive) {
        setReport((prev) => {
          if (!prev) return prev;
          const updated = prev.checks.map((c) =>
            c.id === check.id
              ? {
                  ...c,
                  status: 'ok' as const,
                  currentValue: 'Abgesichert (Vorschau)',
                  summary: `${c.title} wurde erfolgreich gehärtet.`,
                  recommendation: 'Keine weitere Aktion erforderlich.',
                  fixId: null,
                  fixLabel: null,
                }
              : c
          );
          return recalculateReport(prev, updated);
        });
        onNotify(`${check.title} in der Vorschau behoben.`);
        return;
      }

      const res = await runSecurityAdvisorFix(adminToken, check.fixId);
      if (res.report) {
        setReport(res.report);
      } else {
        await runScan();
      }
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'Behebung fehlgeschlagen.';
        setErrorMsg(msg);
        onNotify(`Warnung: ${msg}`);
      }
    } finally {
      setFixingId(null);
    }
  };

  const handleHardenAll = async () => {
    if (!report) return;
    const fixable = report.checks.filter((c) => c.status !== 'ok' && Boolean(c.fixId));
    if (fixable.length === 0) {
      onNotify('Alle automatisch behebbaren Sicherheitspunkte sind bereits gehärtet.');
      return;
    }
    setBatchHardening(true);
    setErrorMsg(null);
    try {
      if (!isLive) {
        const fixableIds = new Set(fixable.map((f) => f.id));
        const nextChecks = report.checks.map((c) =>
          fixableIds.has(c.id)
            ? {
                ...c,
                status: 'ok' as const,
                currentValue: 'Abgesichert (1-Klick)',
                summary: `${c.title} wurde über die 1-Klick-Sammelhärtung abgesichert.`,
                recommendation: 'Keine weitere Aktion erforderlich.',
                fixId: null,
                fixLabel: null,
              }
            : c
        );
        setReport(recalculateReport(report, nextChecks));
        onNotify(`${fixable.length} Sicherheitspunkt(e) in 1 Klick gehärtet (Vorschau).`);
        return;
      }

      let hardenedCount = 0;
      let latestReport: SecurityAdvisorReport | null = null;
      for (const check of fixable) {
        if (!check.fixId) continue;
        const res = await runSecurityAdvisorFix(adminToken, check.fixId);
        hardenedCount += 1;
        if (res.report) latestReport = res.report;
      }
      if (latestReport) setReport(latestReport);
      else await runScan();
      onNotify(`1-Klick-Sammelhärtung abgeschlossen: ${hardenedCount} Punkt(e) abgesichert.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sammelhärtung fehlgeschlagen.';
      setErrorMsg(msg);
      onNotify(`Warnung: ${msg}`);
    } finally {
      setBatchHardening(false);
    }
  };

  const handleExportScorecard = () => {
    if (!report || typeof document === 'undefined') return;
    const payload = {
      exportedAt: new Date().toISOString(),
      hostname: report.hostname,
      score: report.score,
      grade: report.grade,
      counts: report.counts,
      checks: report.checks,
      tlsAudit,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-security-scorecard-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Sicherheits-Scorecard (.json) exportiert.');
  };

  const handleNavigateTarget = (target: string) => {
    if (target === 'identity:2fa') {
      onNavigateTab?.('2fa');
      return;
    }
    if (target === 'updates' || target === 'operations') {
      onNavigateSection?.(target as NavSectionId);
    }
  };

  const categories = useMemo(() => {
    if (!report) return ['Alle'];
    return ['Alle', ...Array.from(new Set(report.checks.map((c) => c.category)))];
  }, [report]);

  const visibleChecks = useMemo(() => {
    if (!report) return [];
    const list =
      selectedCategory === 'Alle'
        ? report.checks
        : report.checks.filter((c) => c.category === selectedCategory);
    const order = { critical: 0, warn: 1, ok: 2 };
    return [...list].sort((a, b) => order[a.status] - order[b.status]);
  }, [report, selectedCategory]);

  if (isLive && authNeeded) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-8 flex flex-col items-center text-center gap-4">
        <div className="w-12 h-12 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <div className="max-w-md space-y-1">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Admin-Anmeldung für den Sicherheitsberater erforderlich
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Der Sicherheitsberater prüft SSH, Firewall, Angriffsschutz, 2FA, Updates, TLS-Zertifikate und
            SMB3-Verschlüsselung direkt auf deinem Arch Linux NAS und kann erkannte Risiken per Klick beheben.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
        >
          <Lock className="w-3.5 h-3.5" />
          Als Administrator anmelden
        </button>
      </div>
    );
  }

  const score = report?.score ?? 0;
  const tone =
    score >= 85
      ? {
          ring: 'stroke-emerald-500',
          badge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
          text: 'text-emerald-600 dark:text-emerald-400',
          icon: ShieldCheck,
        }
      : score >= 60
      ? {
          ring: 'stroke-amber-500',
          badge: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
          text: 'text-amber-600 dark:text-amber-400',
          icon: AlertTriangle,
        }
      : {
          ring: 'stroke-rose-500',
          badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
          text: 'text-rose-600 dark:text-rose-400',
          icon: ShieldAlert,
        };
  const ToneIcon = tone.icon;
  const circumference = 2 * Math.PI * 44;
  const dashOffset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;

  const autoFixableCount =
    report?.checks.filter((c) => c.status !== 'ok' && Boolean(c.fixId)).length ?? 0;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Sicherheits-Berater & Härtungs-Studio"
        subtitle="Automatisierte Sicherheits-Prüfung, 1-Klick-Härtung (SMB3, IPS, Post-Quantum-SSH) und TLS-Ablaufüberwachung."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-security-advisor-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — Sicherheits-Berater & Härtungsbericht',
            `Host: ${report?.hostname || state.hostname} · Bewertung: ${score}/100 (${report?.grade || 'Prüfung'})`,
            `Prüfpunkte: ${report?.counts.ok ?? 0} OK · ${report?.counts.warn ?? 0} Warnungen · ${report?.counts.critical ?? 0} Kritisch`,
            `TLS-Zertifikate geprüft: ${tlsAudit?.certificates.length ?? 0}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Härtegrad-Index',
            value: `${score}/100`,
            sublabel: report?.grade || 'Prüfung aktiv',
            tone: score >= 85 ? 'ok' : score >= 60 ? 'warn' : 'crit',
          },
          {
            label: 'Bestandene Checks',
            value: `${report?.counts.ok ?? 0}/${report?.checks.length ?? 0}`,
            sublabel: `${report?.counts.warn ?? 0} Warn · ${report?.counts.critical ?? 0} Krit`,
            tone: (report?.counts.critical ?? 0) > 0 ? 'crit' : (report?.counts.warn ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: '1-Klick-Fixes offen',
            value: `${autoFixableCount}`,
            sublabel: autoFixableCount === 0 ? 'Alles gehärtet' : 'Sofort behebbar',
            tone: autoFixableCount === 0 ? 'ok' : 'warn',
          },
          {
            label: 'TLS-Zertifikate',
            value: `${tlsAudit?.certificates.length ?? 0}`,
            sublabel: 'Lokale CA & Let’s Encrypt',
          },
        ]}
        templates={[
          {
            id: 'sec-tpl-harden-all',
            title: 'Komplett-Härtung (1-Klick)',
            description: 'Aktiviert alle offenen automatischen Schutzmaßnahmen (IPS, SMB3-Verschlüsselung, ML-KEM-768 PQC).',
            actionLabel: 'Alle Punkte härten',
            onApply: () => void handleHardenAll(),
          },
          {
            id: 'sec-tpl-rescan',
            title: 'Tiefen-Audit & TLS-Ablaufscan',
            description: 'Prüft SSH-Konfiguration, Firewall, 2FA, Paketstand und Zertifikats-Restlaufzeiten neu.',
            actionLabel: 'Jetzt neu prüfen',
            onApply: () => void runScan(),
          },
          {
            id: 'sec-tpl-2fa',
            title: 'Hardware-2FA & FIDO2 öffnen',
            description: 'Wechselt direkt zur YubiKey-/Passkey-Verwaltung für Phishing-resistente Admin-Logins.',
            actionLabel: 'Zur 2FA-Verwaltung',
            onApply: () => onNavigateTab?.('2fa'),
          },
        ]}
        expertChecks={[
          {
            id: 'sec-chk-sshd',
            title: 'Effektive OpenSSH-Härtung & PQC-Kex prüfen',
            description: 'Prüft PermitRootLogin, PasswordAuthentication und mlkem768x25519-sha256.',
            command: 'sudo sshd -T | grep -iE "permitrootlogin|passwordauthentication|kexalgorithms"',
          },
          {
            id: 'sec-chk-nft',
            title: 'Aktives nftables-Regelwerk & offene Ports prüfen',
            description: 'Verifiziert, dass nur freigegebene NAS-Dienste nach außen lauschen.',
            command: 'sudo ss -tulpen && sudo nft list ruleset | head -n 40',
          },
          {
            id: 'sec-chk-tls',
            title: 'TLS-Zertifikatslaufzeiten lokal prüfen',
            description: 'Liest Ablaufdaten aller Let’s Encrypt- und lokalen CA-Zertifikate aus.',
            command: 'sudo certbot certificates || openssl x509 -enddate -noout -in /etc/arctisos/local-ca/*.crt',
          },
          {
            id: 'sec-chk-archaudit',
            title: 'Arch-Security-Advisories (arch-audit) prüfen',
            description: 'Meldet bekannte CVEs in installierten Arch-Linux-Paketen.',
            command: 'arch-audit --upgradable || pacman -Qu',
          },
        ]}
      />
      {/* Hero Summary Card with Traffic-Light Score Gauge */}
      <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-6">
            {/* Circular Score Gauge */}
            <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
              <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  strokeWidth="8"
                  className="stroke-slate-200 dark:stroke-white/[0.08]"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={loading && !report ? circumference : dashOffset}
                  className={`${tone.ring} transition-all duration-700`}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-2xl font-bold tabular-nums ${tone.text}`}>
                  {loading && !report ? '…' : score}
                </span>
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  von 100
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <ToneIcon className={`w-5 h-5 ${tone.text}`} />
                  Sicherheitsberater
                </h2>
                {report && (
                  <span
                    className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${tone.badge}`}
                  >
                    {report.grade}
                  </span>
                )}
                {!isLive && (
                  <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300">
                    Vorschau-Modus
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
                Prüft dein NAS verständlich auf häufige Sicherheitsrisiken (SSH-Zugang, Firewall &amp;
                Dienst-Freigaben, Angriffsschutz, 2FA, Systemupdates, HTTPS-Zertifikate, SMB3- und
                Post-Quantum-Verschlüsselung) und schließt Lücken auf Wunsch mit einem Klick — ohne aktive
                NAS-Dienste auszusperren.
              </p>

              {report && (
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {report.counts.ok} In Ordnung
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {report.counts.warn} Empfehlungen
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400 font-medium">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {report.counts.critical} Kritisch
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">
                    Letzte Prüfung:{' '}
                    {new Date(report.scannedAt).toLocaleTimeString('de-DE', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {autoFixableCount > 0 && (
              <button
                type="button"
                disabled={loading || fixingId !== null || batchHardening}
                onClick={() => void handleHardenAll()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
              >
                {batchHardening ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Alle {autoFixableCount} in 1 Klick härten
              </button>
            )}
            <button
              type="button"
              disabled={!report}
              onClick={handleExportScorecard}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Scorecard (.json)
            </button>
            <button
              type="button"
              disabled={loading || fixingId !== null || batchHardening}
              onClick={() => void runScan()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Erneut prüfen
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* TLS Certificate Expiry Countdown & Warnings */}
      {tlsAudit && (
        <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  TLS-Zertifikate &amp; Ablaufwarnung (X.509 Live-Audit)
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                {tlsAudit.summary.total} Zertifikat(e) geprüft · {tlsAudit.summary.okCount} gültig ·{' '}
                {tlsAudit.summary.warnCount} &lt;30 Tage · {tlsAudit.summary.criticalCount + tlsAudit.summary.expiredCount} kritisch/abgelaufen
              </p>
            </div>
            {(tlsAudit.summary.criticalCount > 0 || tlsAudit.summary.expiredCount > 0) && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                Dringende Erneuerung erforderlich (&lt;7 Tage)
              </span>
            )}
          </div>

          {tlsAudit.certificates.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-white/[0.08] rounded-lg">
              Noch keine X.509-Zertifikate in den Standardpfaden (/etc/letsencrypt/live, /etc/arctisos/local-ca, /etc/arctisos/proxy-certs) gefunden.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
              {tlsAudit.certificates.map((cert) => {
                const statusColor =
                  cert.status === 'expired' || cert.status === 'critical'
                    ? 'text-rose-600 dark:text-rose-400'
                    : cert.status === 'warn'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400';
                return (
                  <div
                    key={cert.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                        {cert.domain}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                        Aussteller: {cert.issuer} · {cert.path}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Läuft ab: {cert.notAfter ? cert.notAfter.slice(0, 10) : '-'}
                      </span>
                      <span className={`inline-flex items-center gap-1 font-semibold ${statusColor}`}>
                        <Clock className="w-3.5 h-3.5" />
                        {cert.daysRemaining <= 0
                          ? `Abgelaufen (${cert.daysRemaining}d)`
                          : `${cert.daysRemaining} Tage`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Category Filter Bar */}
      {report && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              const count =
                cat === 'Alle'
                  ? report.checks.length
                  : report.checks.filter((c) => c.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    active
                      ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white border-transparent'
                      : 'bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
          {autoFixableCount > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              {autoFixableCount} Punkt(e) direkt per 1-Klick behebbar
            </span>
          )}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !report && (
        <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-10 flex items-center justify-center gap-3 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#0067C0] dark:text-[#4CC2FF]" />
          Sicherheitsstatus wird direkt auf dem Arch Linux NAS geprüft…
        </div>
      )}

      {/* Security Check Cards */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleChecks.map((check) => {
            const isOk = check.status === 'ok';
            const isCrit = check.status === 'critical';
            const busy = fixingId === check.id;

            return (
              <article
                key={check.id}
                className={`rounded-xl bg-white dark:bg-[#0A0A0A] border p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isCrit
                    ? 'border-rose-500/40 dark:border-rose-500/35'
                    : !isOk
                    ? 'border-amber-500/35 dark:border-amber-500/30'
                    : 'border-slate-200 dark:border-white/[0.09]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center ${
                          isOk
                            ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                            : isCrit
                            ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                            : 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {isOk ? (
                          <CheckCircle2 className="w-4.5 h-4.5" />
                        ) : isCrit ? (
                          <ShieldAlert className="w-4.5 h-4.5" />
                        ) : (
                          <AlertTriangle className="w-4.5 h-4.5" />
                        )}
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {check.category}
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {check.title}
                        </h3>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md shrink-0 ${
                        isOk
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : isCrit
                          ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                          : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {check.currentValue}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {check.summary}
                  </p>

                  <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#111111] border border-slate-200/70 dark:border-white/[0.06] rounded-lg px-3 py-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Empfehlung:{' '}
                    </span>
                    {check.recommendation}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    Gewichtung: {check.weight} Punkte
                  </span>

                  {check.fixId ? (
                    <button
                      type="button"
                      disabled={fixingId !== null}
                      onClick={() => void handleFix(check)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg text-white transition-colors disabled:opacity-50 ${
                        isCrit
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]'
                      }`}
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wrench className="w-3.5 h-3.5" />
                      )}
                      {busy ? 'Wird behoben…' : check.fixLabel || 'Jetzt beheben'}
                    </button>
                  ) : check.navigateTarget ? (
                    <button
                      type="button"
                      onClick={() => handleNavigateTarget(check.navigateTarget!)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg text-[#0067C0] dark:text-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/20 transition-colors"
                    >
                      {check.fixLabel || 'Öffnen'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Abgesichert
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
