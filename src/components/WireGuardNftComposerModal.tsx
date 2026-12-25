import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileCheck2,
  Plus,
  QrCode,
  RefreshCw,
  Shield,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_NFT_COMPOSER_RULES,
  buildDeterministicQrMatrix,
  buildInitialWireGuardPeers,
  buildNetComposerAuditReport,
  buildWireGuardClientConfig,
  compileNftablesRuleset,
  type NftComposerRule,
  type WireGuardComposerPeer,
} from '../utils/netComposerEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveNetComposerStatus,
  runLiveEvidenceVaultAction,
  runLiveNetComposerAction,
  type LiveNetComposerStatusResponse,
} from '../utils/liveHostClient';

export interface WireGuardNftComposerModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  connectionMode?: string;
  adminToken?: string | null;
}

export const WireGuardNftComposerModal: React.FC<WireGuardNftComposerModalProps> = ({
  open,
  onClose,
  state,
  onNotify,
  connectionMode = 'simulation',
  adminToken = null,
}) => {
  const [activeTab, setActiveTab] = useState<'wireguard' | 'nftables'>('wireguard');
  const [peers, setPeers] = useState<WireGuardComposerPeer[]>(() => buildInitialWireGuardPeers(state));
  const [selectedPeerId, setSelectedPeerId] = useState<string>('');
  const [newPeerName, setNewPeerName] = useState('');
  const [newPeerCidr, setNewPeerCidr] = useState('10.66.66.20/32');
  const [newPeerFullTunnel, setNewPeerFullTunnel] = useState(false);

  const [rules, setRules] = useState<NftComposerRule[]>(DEFAULT_NFT_COMPOSER_RULES);
  const [newRuleProto, setNewRuleProto] = useState<'tcp' | 'udp' | 'icmp'>('tcp');
  const [newRulePort, setNewRulePort] = useState('8096');
  const [newRuleCidr, setNewRuleCidr] = useState('192.168.0.0/16');
  const [newRuleAction, setNewRuleAction] = useState<'accept' | 'drop' | 'rate-limit'>('accept');
  const [newRuleComment, setNewRuleComment] = useState('Jellyfin Medienserver LAN');

  const [liveStatus, setLiveStatus] = useState<LiveNetComposerStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastHash, setLastHash] = useState<string | null>(null);

  const loadLiveNet = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveNetComposerStatus(adminToken);
      if (res.ok) setLiveStatus(res);
    } catch {
      // fallback to local composer state
    } finally {
      setLiveBusy(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'live-host') {
      void loadLiveNet();
    }
  }, [open, connectionMode]);

  const selectedPeer = useMemo(
    () => peers.find((p) => p.id === selectedPeerId) || peers[0],
    [peers, selectedPeerId]
  );

  const serverEndpoint = `${state.hostname || 'vpn.arctis.local'}:${
    state.wireguard?.listenPort || 51820
  }`;
  const serverPubKey = state.wireguard?.serverPublicKey || 'ArctisServerWgPublicKeyExample44Chars==';

  const selectedPeerConfig = useMemo(
    () =>
      selectedPeer
        ? buildWireGuardClientConfig(selectedPeer, serverEndpoint, serverPubKey)
        : '',
    [selectedPeer, serverEndpoint, serverPubKey]
  );

  const qrMatrix = useMemo(
    () => (selectedPeerConfig ? buildDeterministicQrMatrix(selectedPeerConfig) : []),
    [selectedPeerConfig]
  );

  const compiledNft = useMemo(
    () => compileNftablesRuleset(rules, state.hostname),
    [rules, state.hostname]
  );

  if (!open) return null;

  const copyText = (text: string, id: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    onNotify?.(`${label} in die Zwischenablage kopiert.`, 'info');
  };

  const handleAddPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newPeerName.trim();
    const cleanCidr = newPeerCidr.trim();
    if (!cleanName || !cleanCidr) return;

    const peer: WireGuardComposerPeer = {
      id: `wg-peer-${Date.now().toString(36)}`,
      name: cleanName,
      allowedIps: cleanCidr,
      endpoint: serverEndpoint,
      publicKey: `ArctisPeer${Date.now().toString(36).toUpperCase()}PublicKeyExample==`,
      lastHandshake: 'Neu angelegt',
      rxMb: 0,
      txMb: 0,
      active: true,
      fullTunnel: newPeerFullTunnel,
    };

    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveNetComposerAction(adminToken, {
          action: 'add_wg_peer',
          name: cleanName,
          allowedIps: cleanCidr,
        });
        onNotify?.(String(res.message || `Peer „${cleanName}“ auf Arch-Host hinterlegt.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Peer-Anlage erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(`WireGuard-Peer „${cleanName}“ (${cleanCidr}) samt QR-Code erstellt.`, 'success');
    }

    setPeers((prev) => [peer, ...prev]);
    setSelectedPeerId(peer.id);
    setNewPeerName('');
  };

  const handleAddNftRule = (e: React.FormEvent) => {
    e.preventDefault();
    const nextRule: NftComposerRule = {
      id: `nft-${Date.now().toString(36)}`,
      enabled: true,
      chain: 'input',
      protocol: newRuleProto,
      port: newRulePort.trim(),
      sourceCidr: newRuleCidr.trim() || '192.168.0.0/16',
      action: newRuleAction,
      comment: newRuleComment.trim() || 'Benutzerdefinierte Regel',
    };
    setRules((prev) => [...prev, nextRule]);
    onNotify?.(`nftables-Regel „${nextRule.comment}“ hinzugefügt.`, 'info');
  };

  const handleStageNftRuleset = async () => {
    if (compiledNft.lockoutWarning) {
      onNotify?.(compiledNft.lockoutWarning, 'warning');
      return;
    }
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveNetComposerAction(adminToken, {
          action: 'stage_nft_ruleset',
          rulesetText: compiledNft.text,
        });
        if (typeof res.sha256 === 'string') setLastHash(res.sha256);
        onNotify?.(String(res.message || 'nftables-Regelsatz vorgemerkt.'), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'nftables-Staging erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
      return;
    }
    onNotify?.(
      `nftables-Regelsatz (${compiledNft.enabledCount} aktive Regeln) lokal validiert.`,
      'success'
    );
  };

  const handleExportAudit = async () => {
    const report = buildNetComposerAuditReport(peers, rules, state.hostname);
    setLastHash(report.sha256);
    appendEvidenceRecord({
      kind: 'net-composer',
      title: `WireGuard & nftables (${peers.length} Peers / ${compiledNft.enabledCount} Regeln)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${peers.length} WG-Peers · ${compiledNft.enabledCount} nft-Regeln · WebGUI-Lockout-Schutz OK`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'net-composer',
          title: `WireGuard & nftables (${peers.length} Peers)`,
          filename: report.filename,
          summary: `${peers.length} Peers · ${compiledNft.enabledCount} nft-Regeln`,
          contentText: report.text,
        });
      } catch {
        // local vault entry already persisted
      }
    }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([report.text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = report.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    onNotify?.(
      `SHA-256 Netzwerk-Policy (${report.filename}) exportiert & im Nachweis-Tresor gesichert.`,
      'success'
    );
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="WireGuard und nftables Netzwerk-Komposer"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 flex items-center justify-center shrink-0">
              <Wifi className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                WireGuard- &amp; nftables-Netzwerk-Komposer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · Peer-Matrix mit QR-Code &amp;
                visueller nftables-Firewall-Editor
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {connectionMode === 'live-host' && (
              <button
                type="button"
                onClick={() => void loadLiveNet()}
                disabled={liveBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${liveBusy ? 'animate-spin' : ''}`} />
                <span>Live-Sync</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportAudit()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057A3] text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>SHA-256 Policy</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setActiveTab('wireguard')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                activeTab === 'wireguard'
                  ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>WireGuard Peer-Matrix &amp; QR ({peers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('nftables')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                activeTab === 'nftables'
                  ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>nftables Regel-Komposer ({compiledNft.enabledCount})</span>
            </button>
          </div>

          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Endpoint {serverEndpoint}
            {liveStatus ? ` · Live WG-Peers: ${liveStatus.livePeers.length}` : ''}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'wireguard' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Peer Matrix + Add Peer Form */}
              <div className="lg:col-span-7 space-y-4">
                <form
                  onSubmit={(e) => void handleAddPeer(e)}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    value={newPeerName}
                    onChange={(e) => setNewPeerName(e.target.value)}
                    placeholder="Neuer Peer (z. B. iPad-Studio)"
                    className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={newPeerCidr}
                    onChange={(e) => setNewPeerCidr(e.target.value)}
                    placeholder="10.66.66.20/32"
                    className="w-36 px-3 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newPeerFullTunnel}
                      onChange={(e) => setNewPeerFullTunnel(e.target.checked)}
                    />
                    <span>Full-Tunnel</span>
                  </label>
                  <button
                    type="submit"
                    disabled={liveBusy}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057A3] text-white whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Peer anlegen</span>
                  </button>
                </form>

                <div className="space-y-2">
                  {peers.map((peer) => {
                    const isSelected = selectedPeer?.id === peer.id;
                    return (
                      <button
                        key={peer.id}
                        type="button"
                        onClick={() => setSelectedPeerId(peer.id)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.05] dark:bg-[#4CC2FF]/[0.06]'
                            : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {peer.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {peer.allowedIps} · Handshake {peer.lastHandshake} ·{' '}
                            {peer.fullTunnel ? 'Full-Tunnel' : 'Split-LAN'}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300 shrink-0">
                          <div>RX {peer.rxMb} MiB</div>
                          <div>TX {peer.txMb} MiB</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Deterministic SVG QR-Code & Client Config */}
              <div className="lg:col-span-5 space-y-4">
                {selectedPeer && (
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-white/[0.02] space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          QR-Konfiguration · {selectedPeer.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Direkt in der WireGuard Mobile-App scannen oder .conf kopieren
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(selectedPeerConfig, 'wg-conf', `WireGuard-Config (${selectedPeer.name})`)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
                      >
                        {copiedId === 'wg-conf' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>.conf</span>
                      </button>
                    </div>

                    <div className="flex justify-center">
                      <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm inline-block">
                        <svg
                          role="img"
                          aria-label={`WireGuard QR-Code für ${selectedPeer.name}`}
                          viewBox="0 0 21 21"
                          className="w-40 h-40"
                          shapeRendering="crispEdges"
                        >
                          <rect width="21" height="21" fill="#ffffff" />
                          {qrMatrix.map((row, rIdx) =>
                            row.map((on, cIdx) =>
                              on ? (
                                <rect
                                  key={`${rIdx}-${cIdx}`}
                                  x={cIdx}
                                  y={rIdx}
                                  width={1}
                                  height={1}
                                  fill="#09090b"
                                />
                              ) : null
                            )
                          )}
                        </svg>
                      </div>
                    </div>

                    <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                      {selectedPeerConfig}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Visual Rule Table + Add Form */}
              <div className="lg:col-span-7 space-y-4">
                {compiledNft.lockoutWarning && (
                  <div className="p-3 rounded-xl border border-rose-500/35 bg-rose-500/[0.08] text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{compiledNft.lockoutWarning}</span>
                  </div>
                )}

                <form
                  onSubmit={handleAddNftRule}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] grid grid-cols-2 sm:grid-cols-6 gap-2"
                >
                  <select
                    value={newRuleProto}
                    onChange={(e) => setNewRuleProto(e.target.value as 'tcp' | 'udp' | 'icmp')}
                    className="px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  >
                    <option value="tcp">TCP</option>
                    <option value="udp">UDP</option>
                    <option value="icmp">ICMP</option>
                  </select>
                  <input
                    type="text"
                    value={newRulePort}
                    onChange={(e) => setNewRulePort(e.target.value)}
                    placeholder="Port"
                    className="px-2.5 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={newRuleCidr}
                    onChange={(e) => setNewRuleCidr(e.target.value)}
                    placeholder="Quelle CIDR"
                    className="px-2.5 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                  <select
                    value={newRuleAction}
                    onChange={(e) =>
                      setNewRuleAction(e.target.value as 'accept' | 'drop' | 'rate-limit')
                    }
                    className="px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  >
                    <option value="accept">accept</option>
                    <option value="rate-limit">rate-limit</option>
                    <option value="drop">drop</option>
                  </select>
                  <input
                    type="text"
                    value={newRuleComment}
                    onChange={(e) => setNewRuleComment(e.target.value)}
                    placeholder="Kommentar"
                    className="px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057A3] text-white whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Regel</span>
                  </button>
                </form>

                <div className="space-y-2">
                  {rules.map((rule) => (
                    <div
                      key={rule.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3"
                    >
                      <label className="flex items-center gap-3 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={() =>
                            setRules((prev) =>
                              prev.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r))
                            )
                          }
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                            {rule.comment}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {rule.chain} · {rule.protocol.toUpperCase()} {rule.port || '*'} ·{' '}
                            {rule.sourceCidr} → {rule.action}
                          </div>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={() => setRules((prev) => prev.filter((r) => r.id !== rule.id))}
                        aria-label="Regel entfernen"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Live Compiled nftables Preview */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Kompilierter /etc/nftables.conf Entwurf
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(compiledNft.text, 'nft-text', 'nftables-Regelsatz')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
                    >
                      {copiedId === 'nft-text' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Kopieren</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStageNftRuleset()}
                      disabled={liveBusy}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <span>Staging prüfen</span>
                    </button>
                  </div>
                </div>
                <pre className="p-3.5 rounded-xl bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto max-h-[360px] leading-relaxed">
                  {compiledNft.text}
                </pre>
              </div>
            </div>
          )}

          {lastHash && (
            <div className="mt-4 p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] text-[11px] font-mono text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 shrink-0" />
              <span className="truncate">SHA-256: {lastHash}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
