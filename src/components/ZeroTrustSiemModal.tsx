import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileCheck2,
  Fingerprint,
  KeyRound,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveZeroTrustSiemStatus,
  runLiveEvidenceVaultAction,
  runLiveZeroTrustSiemAction,
} from '../utils/liveHostClient';
import {
  buildZeroTrustSiemEvidenceReport,
  DEFAULT_FIDO2_KEYS,
  DEFAULT_ZERO_TRUST_SIEM,
  generateZeroTrustSshCaAndSiemConfig,
  type Fido2HardwareKeyRecord,
  type ZeroTrustSiemDraft,
} from '../utils/zeroTrustSiemEngine';

interface ZeroTrustSiemModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const ZeroTrustSiemModal: React.FC<ZeroTrustSiemModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [fidoKeys, setFidoKeys] = useState<Fido2HardwareKeyRecord[]>(DEFAULT_FIDO2_KEYS);
  const [draft, setDraft] = useState<ZeroTrustSiemDraft>(DEFAULT_ZERO_TRUST_SIEM);
  const [newKeyLabel, setNewKeyLabel] = useState('YubiKey 5 Nano (Notfall-Tresor)');
  const [newKeyUser, setNewKeyUser] = useState('admin');
  const [sshCaFingerprint, setSshCaFingerprint] = useState('SHA256:arctis-ed25519-ca-verified');
  const [issuedCerts, setIssuedCerts] = useState<
    Array<{ id: string; serial: number; principal: string; ttlHours: number; expiresAtIso: string }>
  >([]);
  const [siemLogs, setSiemLogs] = useState<
    Array<{ id: string; host: string; port: number; protocol: string; sampleEvent: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const configSnippet = useMemo(() => generateZeroTrustSshCaAndSiemConfig(draft), [draft]);
  const evidence = useMemo(
    () => buildZeroTrustSiemEvidenceReport(nasState.hostname, fidoKeys, draft),
    [nasState.hostname, fidoKeys, draft]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveZeroTrustSiemStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res.fidoKeys) && res.fidoKeys.length > 0) {
          setFidoKeys(
            res.fidoKeys.map((k) => ({
              id: k.id,
              label: k.label,
              user: k.user,
              residentKey: k.residentKey,
              aaguid: k.aaguid,
              enrolledAt: k.enrolledAtIso.slice(0, 10),
            }))
          );
        }
        if (res.sshCaFingerprint) setSshCaFingerprint(res.sshCaFingerprint);
        setIssuedCerts(Array.isArray(res.issuedCerts) ? res.issuedCerts : []);
        if (res.siemTarget) {
          setDraft((prev) => ({
            ...prev,
            siemHost: res.siemTarget.host || prev.siemHost,
            siemPort: res.siemTarget.port || prev.siemPort,
            siemProtocol: (['tls-rfc5424', 'tcp-rfc5424', 'udp-rfc5424'].includes(res.siemTarget.protocol)
              ? res.siemTarget.protocol
              : 'tls-rfc5424') as ZeroTrustSiemDraft['siemProtocol'],
            cefFormat: res.siemTarget.cefFormat,
          }));
        }
        setSiemLogs(Array.isArray(res.siemTestLogs) ? res.siemTestLogs : []);
      })
      .catch(() => {
        // Keep defaults
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleEnrollKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!newKeyLabel.trim() || !/^[a-z_][a-z0-9_-]{0,31}$/.test(newKeyUser.trim())) {
      setErrorMsg('Gültige Schlüsselbezeichnung und POSIX-Benutzername erforderlich.');
      return;
    }
    const created: Fido2HardwareKeyRecord = {
      id: `fido-${Date.now().toString(36)}`,
      label: newKeyLabel.trim(),
      user: newKeyUser.trim(),
      residentKey: true,
      aaguid: 'ee882879-721c-4913-9775-3dfcce97072a',
      enrolledAt: new Date().toISOString().slice(0, 10),
    };
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveZeroTrustSiemAction(adminToken, {
          action: 'enroll_fido2_key',
          label: created.label,
          user: created.user,
          residentKey: true,
        });
        const refreshed = await fetchLiveZeroTrustSiemStatus(adminToken);
        setFidoKeys(
          refreshed.fidoKeys.map((k) => ({
            id: k.id,
            label: k.label,
            user: k.user,
            residentKey: k.residentKey,
            aaguid: k.aaguid,
            enrolledAt: k.enrolledAtIso.slice(0, 10),
          }))
        );
        const msg = String(res.message || `FIDO2-Key „${created.label}“ registriert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'FIDO2-Key konnte nicht registriert werden.');
      } finally {
        setBusy(false);
      }
    } else {
      setFidoKeys((prev) => [created, ...prev]);
      const msg = `FIDO2-Hardware-Key „${created.label}“ für Benutzer ${created.user} registriert.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleRevokeKey = async (keyId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    if (fidoKeys.length <= 1) {
      setErrorMsg('Der letzte aktive Admin-FIDO2-Hardware-Key kann nicht widerrufen werden (Aussperrschutz).');
      return;
    }
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveZeroTrustSiemAction(adminToken, {
          action: 'revoke_fido2_key',
          keyId,
        });
        setFidoKeys((prev) => prev.filter((k) => k.id !== keyId));
        const msg = String(res.message || 'FIDO2-Hardware-Key widerrufen.');
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Widerruf fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      setFidoKeys((prev) => prev.filter((k) => k.id !== keyId));
      const msg = 'FIDO2-Hardware-Key sicher widerrufen.';
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleSignSshCert = async () => {
    setErrorMsg(null);
    setFeedback(null);
    if (!Number.isFinite(draft.sshCaTtlHours) || draft.sshCaTtlHours < 1 || draft.sshCaTtlHours > 720) {
      setErrorMsg('SSH-CA-Zertifikat-TTL muss zwischen 1 und 720 Stunden liegen.');
      return;
    }
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveZeroTrustSiemAction(adminToken, {
          action: 'sign_ssh_cert',
          principal: draft.sshCaPrincipal,
          ttlHours: draft.sshCaTtlHours,
        });
        const refreshed = await fetchLiveZeroTrustSiemStatus(adminToken);
        setIssuedCerts(refreshed.issuedCerts || []);
        const msg = String(res.message || 'Kurzzeit-SSH-Zertifikat signiert.');
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'SSH-Zertifikat konnte nicht signiert werden.');
      } finally {
        setBusy(false);
      }
    } else {
      const serial = Math.floor(Date.now() / 1000);
      const cert = {
        id: `sshcert-${serial.toString(36)}`,
        serial,
        principal: draft.sshCaPrincipal,
        ttlHours: draft.sshCaTtlHours,
        expiresAtIso: new Date(Date.now() + draft.sshCaTtlHours * 3600 * 1000).toISOString(),
      };
      setIssuedCerts((prev) => [cert, ...prev].slice(0, 10));
      const msg = `Kurzzeit-SSH-Zertifikat #${serial} für ${cert.principal} (${cert.ttlHours}h TTL) über lokale Ed25519-CA signiert.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleTestSiem = async () => {
    setErrorMsg(null);
    setFeedback(null);
    if (!/^[a-zA-Z0-9.-]{2,120}$/.test(draft.siemHost.trim()) || draft.siemHost.trim() === '169.254.169.254') {
      setErrorMsg('Gültiger SIEM-Zielhost (ohne Metadata-IPs) erforderlich.');
      return;
    }
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveZeroTrustSiemAction(adminToken, {
          action: 'test_siem_syslog',
          host: draft.siemHost.trim(),
          port: draft.siemPort,
          protocol: draft.siemProtocol,
          cefFormat: draft.cefFormat,
        });
        const refreshed = await fetchLiveZeroTrustSiemStatus(adminToken);
        setSiemLogs(refreshed.siemTestLogs || []);
        const msg = String(res.message || 'RFC-5424/CEF-Testevent versendet.');
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'SIEM-Testevent fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const sampleEvent = `<134>1 ${new Date().toISOString()} ${nasState.hostname} arctisos-audit - ID47 CEF:0|ArctisOS|NAS|${ARCTIS_CURRENT_VERSION}|100|SIEM-Heartbeat|1|dst=${draft.siemHost} dpt=${draft.siemPort}`;
      setSiemLogs((prev) => [
        {
          id: `siem-${Date.now().toString(36)}`,
          host: draft.siemHost,
          port: draft.siemPort,
          protocol: draft.siemProtocol,
          sampleEvent,
        },
        ...prev,
      ].slice(0, 8));
      const msg = `RFC-5424/CEF-Testevent an ${draft.siemHost}:${draft.siemPort} (${draft.siemProtocol}) verifiziert.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleArchiveVault = async () => {
    const filename = `zero-trust-fido2-siem-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'zero-trust-siem',
      title: `Zero-Trust FIDO2, SSH-CA & SIEM Nachweis (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${fidoKeys.length} FIDO2-Keys · SSH-CA ${draft.sshCaTtlHours}h · SIEM ${draft.siemHost}:${draft.siemPort}`,
      contentText: evidence.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'zero-trust-siem',
          title: `Zero-Trust FIDO2, SSH-CA & SIEM Nachweis (${nasState.hostname})`,
          hostname: nasState.hostname,
          filename,
          summary: `${fidoKeys.length} FIDO2-Keys aktiv`,
          contentText: evidence.text,
          sha256: evidence.sha256,
        });
      } catch {
        // Local archive already saved
      }
    }
    const msg = `Zero-Trust- & SIEM-Nachweis (${evidence.sha256.slice(0, 12)}…) archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const handleCopyConfig = async () => {
    try {
      await navigator.clipboard.writeText(configSnippet);
      setFeedback('SSH-CA- & RFC-5424-SIEM-Konfiguration kopiert.');
    } catch {
      setFeedback('Konfiguration bereit zur Übernahme.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="FIDO2-Hardware-Keys, SSH-Zertifikatsstelle und SIEM-Syslog-Export"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#0A0A0A] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-white">
              Zero-Trust FIDO2-Hardware-Keys, OpenSSH-CA &amp; SIEM-Syslog
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>YubiKey/Nitrokey mit Aussperrschutz · Kurzzeit-SSH-Zertifikate (1–720h) · RFC 5424 TLS/CEF</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleArchiveVault()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#141414] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1C1C1C] whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              SHA-256 archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="rounded-lg border border-white/[0.1] p-2 text-slate-400 hover:bg-[#161616] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-800/70 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}
          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Section 1: FIDO2 Hardware Keys */}
          <div className="space-y-3 border-b border-white/[0.08] pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Fingerprint className="h-4 w-4 text-sky-400" />
                Registrierte FIDO2-Hardware-Keys ({fidoKeys.length})
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                SSH-CA: {sshCaFingerprint}
              </span>
            </div>

            <form onSubmit={handleEnrollKey} className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <input
                type="text"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder="YubiKey / Nitrokey Bezeichnung"
                className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 text-xs text-white md:col-span-6"
              />
              <input
                type="text"
                value={newKeyUser}
                onChange={(e) => setNewKeyUser(e.target.value)}
                placeholder="admin"
                className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-3"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0078D4] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0067C0] disabled:opacity-50 md:col-span-3"
              >
                <Plus className="h-3.5 w-3.5" />
                Hardware-Key anlernen
              </button>
            </form>

            <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#050505] text-xs">
              {fidoKeys.map((k) => (
                <div key={k.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="font-medium text-white">{k.label}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      Benutzer: {k.user} · Resident Key: {k.residentKey ? 'Ja' : 'Nein'} · Seit {k.enrolledAt}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || fidoKeys.length <= 1}
                    onClick={() => void handleRevokeKey(k.id)}
                    title={fidoKeys.length <= 1 ? 'Letzter Admin-Key ist durch Aussperrschutz gesichert' : 'Widerrufen'}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 px-2.5 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-40 shrink-0"
                  >
                    <Trash2 className="h-3 w-3" />
                    Widerrufen
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: OpenSSH CA & SIEM Syslog */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#050505] p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <KeyRound className="h-3.5 w-3.5 text-sky-400" />
                OpenSSH Zertifikatsstelle (Kurzzeit-Zertifikat)
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Principal</label>
                  <input
                    type="text"
                    value={draft.sshCaPrincipal}
                    onChange={(e) => setDraft({ ...draft, sshCaPrincipal: e.target.value })}
                    className="w-full rounded-lg border border-white/[0.12] bg-black px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Gültigkeit (1–720 Std.)</label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={draft.sshCaTtlHours}
                    onChange={(e) => setDraft({ ...draft, sshCaTtlHours: Number(e.target.value) })}
                    className="w-full rounded-lg border border-white/[0.12] bg-black px-3 py-2 font-mono text-xs tabular-nums text-white"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSignSshCert()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#141414] px-3 py-2 text-xs font-medium text-white hover:bg-[#1E1E1E] disabled:opacity-50"
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />}
                Kurzzeit-SSH-Zertifikat signieren
              </button>
              {issuedCerts.length > 0 && (
                <div className="divide-y divide-white/[0.06] border-t border-white/[0.08] pt-2 text-[11px] font-mono">
                  {issuedCerts.slice(0, 3).map((c) => (
                    <div key={c.id} className="flex items-center justify-between py-1.5 text-slate-300">
                      <span>
                        #{c.serial} · {c.principal}
                      </span>
                      <span className="tabular-nums text-emerald-400">TTL {c.ttlHours}h</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#050505] p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Radio className="h-3.5 w-3.5 text-sky-400" />
                SIEM-Syslog-Export (RFC 5424 TLS / CEF)
              </div>
              <div className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  value={draft.siemHost}
                  onChange={(e) => setDraft({ ...draft, siemHost: e.target.value })}
                  placeholder="siem.corp.local"
                  className="col-span-6 rounded-lg border border-white/[0.12] bg-black px-3 py-2 font-mono text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={draft.siemPort}
                  onChange={(e) => setDraft({ ...draft, siemPort: Number(e.target.value) })}
                  className="col-span-2 rounded-lg border border-white/[0.12] bg-black px-2 py-2 font-mono text-xs tabular-nums text-white"
                />
                <select
                  value={draft.siemProtocol}
                  onChange={(e) =>
                    setDraft({ ...draft, siemProtocol: e.target.value as ZeroTrustSiemDraft['siemProtocol'] })
                  }
                  className="col-span-4 rounded-lg border border-white/[0.12] bg-black px-2 py-2 font-mono text-xs text-white"
                >
                  <option value="tls-rfc5424">TLS RFC 5424</option>
                  <option value="tcp-rfc5424">TCP RFC 5424</option>
                  <option value="udp-rfc5424">UDP RFC 5424</option>
                </select>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTestSiem()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#141414] px-3 py-2 text-xs font-medium text-white hover:bg-[#1E1E1E] disabled:opacity-50"
              >
                <Radio className="h-3.5 w-3.5 text-sky-400" />
                RFC-5424 / CEF-Testevent senden
              </button>
              {siemLogs.length > 0 && (
                <div className="rounded-md border border-white/[0.08] bg-black p-2 font-mono text-[10px] text-emerald-300 break-all">
                  {siemLogs[0].sampleEvent}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Gehärtete OpenSSH-CA &amp; rsyslog RFC-5424 Konfiguration
              </span>
              <button
                type="button"
                onClick={() => void handleCopyConfig()}
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
              >
                <Copy className="h-3.5 w-3.5" />
                Kopieren
              </button>
            </div>
            <pre className="max-h-48 overflow-auto rounded-lg border border-white/[0.08] bg-black p-3 font-mono text-xs text-slate-200">
              {configSnippet}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
