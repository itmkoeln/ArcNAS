import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Monitor,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  fetchLiveHostPlatformStatus,
  runLiveHostPlatformAction,
  type LiveConnectionMode,
  type LiveHostPlatformStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveHostPlatformPanelProps {
  mode: 'guest-agents' | 'mkinitcpio' | 'lxde';
  connectionMode?: LiveConnectionMode;
  authToken?: string | null;
  theme?: 'dark' | 'light';
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

function useResolvedDark(theme?: 'dark' | 'light'): boolean {
  const [domDark, setDomDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const sync = () => setDomDark(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  return theme ? theme === 'dark' : domDark;
}

export const LiveHostPlatformPanel: React.FC<LiveHostPlatformPanelProps> = ({
  mode,
  connectionMode = 'preview',
  authToken = null,
  theme,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isDark = useResolvedDark(theme);
  const isLive = connectionMode === 'live-host';
  const [data, setData] = useState<LiveHostPlatformStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [output, setOutput] = useState('');

  // LXDE deploy form
  const [lxdeName, setLxdeName] = useState('arctis-lxde-1');
  const [lxdePort, setLxdePort] = useState(6080);
  const [lxdePass, setLxdePass] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveHostPlatformStatus(authToken);
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [isLive, authToken, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveHostPlatformAction(authToken, payload);
      setData(res.status);
      setNotice(res.message);
      if (res.output) setOutput(res.output);
      if (payload.action === 'lxde_deploy') setLxdePass('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const cardCls = isDark
    ? 'bg-[#0A0A0A] border border-white/[0.08] text-zinc-100'
    : 'bg-white border border-slate-200 text-slate-900 shadow-xs';
  const subCardCls = isDark
    ? 'bg-[#050505] border border-white/[0.07]'
    : 'bg-slate-50 border border-slate-200';
  const inputCls = isDark
    ? 'bg-black border border-white/[0.12] text-zinc-100 rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-sky-400'
    : 'bg-white border border-slate-300 text-slate-900 rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-sky-500';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';

  const studioBanner = (
    <DualViewStudioBanner
      title="Host-Plattform, Gast-Agenten, Initramfs & LXDE Studio"
      subtitle="Hypervisor-Erkennung (systemd-detect-virt), /etc/mkinitcpio.conf Rebuild & Docker-LXDE Web-Desktop"
      versionTag="v3.11.0 Arktika Somaterio"
      mode={viewMode}
      onModeChange={setViewMode}
      kpis={[
        {
          label: 'Aktiver Bereich',
          value: mode === 'guest-agents' ? 'Gast-Agenten' : mode === 'mkinitcpio' ? 'mkinitcpio' : 'LXDE Web',
          sublabel: isLive ? 'Live-Host' : 'Vorschau-Modus',
          tone: isLive ? 'ok' : 'default',
        },
        {
          label: 'Virtualisierung',
          value: data?.detectedVirt || 'Bare-Metal / KVM',
          sublabel: 'systemd-detect-virt',
        },
        {
          label: 'LXDE-Port',
          value: String(lxdePort),
          sublabel: lxdeName,
        },
        {
          label: 'Status',
          value: busy ? 'Aktiv' : 'Bereit',
          sublabel: error ? 'Prüfen' : 'Stabil',
          tone: error ? 'warn' : 'ok',
        },
      ]}
      templates={[
        {
          id: 'tpl-host-refresh',
          title: 'Host-Plattform neu einlesen',
          actionLabel: 'Diagnostik starten',
          description: 'Liest Virtualisierungs-Typ, Gast-Agenten und mkinitcpio-Hooks frisch ein.',
          onApply: () => {
            if (isLive) void loadStatus();
            else setNotice('Host-Plattform-Diagnose in Vorschau ausgeführt.');
          },
        },
        {
          id: 'tpl-host-mkinitcpio',
          title: 'Initramfs Preset prüfen',
          actionLabel: 'Boot-Schutz prüfen',
          description: 'Bereitet sicheren mkinitcpio -P Lauf mit ZFS-/VFIO-Hooks vor.',
          onApply: () => {
            if (isLive && mode === 'mkinitcpio') void runAction({ action: 'mkinitcpio_rebuild' });
            else setNotice('mkinitcpio -P Checkliste im Expertenmodus bereit.');
          },
        },
        {
          id: 'tpl-host-lxde',
          title: 'LXDE noVNC Standard (6080)',
          actionLabel: 'Desktop anwenden',
          description: 'Setzt Standard-Port 6080 und Instanznamen arctis-lxde-1.',
          onApply: () => {
            setLxdeName('arctis-lxde-1');
            setLxdePort(6080);
            setNotice('LXDE-Standardprofil (Port 6080) übernommen.');
          },
        },
      ]}
      expertChecks={[
        {
          id: 'chk-host-virt',
          title: 'Hypervisor & Gast-Agenten prüfen',
          command: 'systemd-detect-virt || echo "none (bare-metal)"',
          description: 'Zeigt KVM, Proxmox, VMware oder Bare-Metal an.',
        },
        {
          id: 'chk-host-mkinitcpio',
          title: 'Initramfs Hooks & Presets inspizieren',
          command: 'grep -E "^(MODULES|HOOKS)=" /etc/mkinitcpio.conf && ls -lh /boot/initramfs-*.img',
          description: 'Zeigt aktive Kernel-Hooks und vorhandene Initramfs-Images.',
        },
        {
          id: 'chk-host-lxde',
          title: 'Aktive LXDE/noVNC Container auflisten',
          command: 'docker ps --filter "name=arctis-lxde" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"',
          description: 'Listet laufende Web-Desktop-Container mit Port-Bindings.',
        },
      ]}
      reportFilename={`arctisos-host-platform-${mode}.txt`}
      buildReportText={() =>
        [
          `ArctisOS v3.11.0 (Arktika Somaterio) — Host-Plattform-Audit (${mode})`,
          `Modus: ${isLive ? 'Live-Host' : 'Vorschau'}`,
          `Virtualisierung: ${data?.detectedVirt || 'unbekannt'}`,
          `LXDE-Ziel: ${lxdeName} (Port ${lxdePort})`,
        ].join('\n')
      }
      onNotify={(msg) => setNotice(msg)}
    />
  );

  if (!isLive) {
    return <section className={`${cardCls} rounded-lg p-5 space-y-4`}>{studioBanner}</section>;
  }

  return (
    <section className={`${cardCls} rounded-lg p-5 space-y-5`}>
      {studioBanner}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            {mode === 'guest-agents' && <Cpu className="w-4 h-4 text-sky-400" />}
            {mode === 'mkinitcpio' && <Wrench className="w-4 h-4 text-sky-400" />}
            {mode === 'lxde' && <Monitor className="w-4 h-4 text-sky-400" />}
            <h3 className="text-sm font-semibold tracking-tight">
              {mode === 'guest-agents'
                ? 'Live Hypervisor-Erkennung & Gast-Agenten (systemd-detect-virt)'
                : mode === 'mkinitcpio'
                ? 'Live Initramfs /etc/mkinitcpio.conf Inspektor & mkinitcpio -P'
                : 'Live LXDE Web-Desktop Container (Docker + noVNC)'}
            </h3>
          </div>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            {mode === 'guest-agents'
              ? `Erkannte Virtualisierung: ${data?.detectedVirt || 'prüfe…'} — direkte Steuerung echter systemd-Gastdienste.`
              : mode === 'mkinitcpio'
              ? 'Liest die echte /etc/mkinitcpio.conf des Arch-Hosts aus und baut Initramfs-Images live neu.'
              : 'Startet und verwaltet echte Docker LXDE-Desktop-Container mit 0600 Passwort-Env-Datei.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium ${
            isDark
              ? 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 border border-white/[0.1]'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Aktualisieren
        </button>
      </header>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-red-500/30 bg-red-500/10 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {mode === 'guest-agents' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(data?.guestAgents || []).map((ag) => {
            const active = ag.active === 'active';
            return (
              <div key={ag.unit} className={`${subCardCls} rounded p-3.5 flex flex-col justify-between gap-3`}>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold truncate">{ag.unit}</span>
                    <span className={`text-[11px] font-mono uppercase ${active ? 'text-emerald-400' : mutedCls}`}>
                      {ag.active}
                    </span>
                  </div>
                  <div className={`text-[11px] font-mono mt-1 ${mutedCls}`}>
                    Installiert: {ag.installed ? 'ja' : 'nein'} · Autostart: {ag.enabled}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busy || !ag.installed}
                    onClick={() => void runAction({ action: 'guest_agent_control', unit: ag.unit, op: active ? 'restart' : 'start' })}
                    className="px-2.5 py-1 rounded text-[11px] bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
                  >
                    {active ? 'Neustart' : 'Start'}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !active}
                    onClick={() => void runAction({ action: 'guest_agent_control', unit: ag.unit, op: 'stop' })}
                    className="px-2.5 py-1 rounded text-[11px] bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 disabled:opacity-40"
                  >
                    Stopp
                  </button>
                  <button
                    type="button"
                    disabled={busy || !ag.installed}
                    onClick={() =>
                      void runAction({
                        action: 'guest_agent_control',
                        unit: ag.unit,
                        op: ag.enabled === 'enabled' ? 'disable' : 'enable',
                      })
                    }
                    className={`px-2.5 py-1 rounded text-[11px] border disabled:opacity-40 ${
                      isDark ? 'bg-white/[0.04] border-white/[0.08] text-zinc-200' : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    {ag.enabled === 'enabled' ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {mode === 'mkinitcpio' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className={`${subCardCls} rounded p-3.5`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>MODULES</div>
              <div className="mt-1 font-mono text-xs break-all">{data?.mkinitcpioConf.modules || '—'}</div>
            </div>
            <div className={`${subCardCls} rounded p-3.5`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>HOOKS</div>
              <div className="mt-1 font-mono text-xs break-all">{data?.mkinitcpioConf.hooks || '—'}</div>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy || !data?.mkinitcpioAvailable}
              onClick={() => void runAction({ action: 'mkinitcpio_rebuild' })}
              className="px-4 py-2 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
            >
              {busy ? 'Baue Initramfs neu (mkinitcpio -P)…' : 'Alle Initramfs-Images live neu bauen (mkinitcpio -P)'}
            </button>
          </div>
          <pre className={`rounded p-3 text-[11px] font-mono overflow-x-auto max-h-64 whitespace-pre-wrap ${isDark ? 'bg-black border border-white/[0.08]' : 'bg-slate-950 text-slate-100'}`}>
            {output || data?.mkinitcpioConf.rawPreview || 'Keine /etc/mkinitcpio.conf gefunden.'}
          </pre>
        </div>
      )}

      {mode === 'lxde' && (
        <div className="space-y-4">
          <div className={`${subCardCls} rounded p-4 space-y-3`}>
            <div className="text-xs font-semibold">Neuen LXDE Web-Desktop Container bereitstellen</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Container-Name</span>
                <input value={lxdeName} onChange={(e) => setLxdeName(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Host-Port (noVNC HTTP)</span>
                <input
                  type="number"
                  value={lxdePort}
                  onChange={(e) => setLxdePort(Number(e.target.value))}
                  className={`w-full ${inputCls}`}
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>VNC-Passwort (mind. 8 Zeichen)</span>
                <input
                  type="password"
                  value={lxdePass}
                  onChange={(e) => setLxdePass(e.target.value)}
                  placeholder="••••••••"
                  className={`w-full ${inputCls}`}
                />
              </label>
            </div>
            <button
              type="button"
              disabled={busy || !data?.dockerAvailable || lxdePass.length < 8}
              onClick={() => void runAction({ action: 'lxde_deploy', name: lxdeName, webPort: lxdePort, password: lxdePass })}
              className="px-3.5 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
            >
              LXDE Container live starten
            </button>
          </div>

          {!data || data.lxdeContainers.length === 0 ? (
            <div className={`${subCardCls} rounded p-4 text-xs ${mutedCls}`}>
              Aktuell keine laufenden oder angelegten LXDE-Desktop-Container auf Docker.
            </div>
          ) : (
            <div className="space-y-2">
              {data.lxdeContainers.map((c) => (
                <div key={c.id} className={`${subCardCls} rounded p-3.5 flex flex-wrap items-center justify-between gap-3`}>
                  <div className="font-mono text-xs">
                    <div className="font-semibold">
                      {c.name} <span className={c.state === 'running' ? 'text-emerald-400' : mutedCls}>({c.state})</span>
                    </div>
                    <div className={`text-[11px] ${mutedCls}`}>
                      {c.image} · {c.ports || 'keine Ports'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: 'lxde_control', name: c.name, op: c.state === 'running' ? 'restart' : 'start' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30"
                    >
                      <Play className="w-3 h-3" />
                      {c.state === 'running' ? 'Neustart' : 'Start'}
                    </button>
                    <button
                      type="button"
                      disabled={busy || c.state !== 'running'}
                      onClick={() => void runAction({ action: 'lxde_control', name: c.name, op: 'stop' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 disabled:opacity-40"
                    >
                      <Square className="w-3 h-3" />
                      Stopp
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: 'lxde_control', name: c.name, op: 'rm' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30"
                    >
                      <Trash2 className="w-3 h-3" />
                      Entfernen
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
