import React, { useEffect, useState } from 'react';
import {
  Archive,
  Camera,
  ClipboardCheck,
  Copy,
  Download,
  RefreshCw,
  Server,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  fetchLiveKvmBackupVaultStatus,
  KvmBackupVaultStatusResponse,
  runLiveKvmBackupVaultAction,
} from '../../utils/liveHostClient';

interface KvmVmBackupVaultPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_KVM_BACKUP_VAULT: KvmBackupVaultStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  virshAvailable: true,
  qemuImgAvailable: true,
  backupDir: '/var/lib/arctisos/kvm-backups',
  domains: [
    {
      name: 'home-assistant-os',
      state: 'running',
      disks: ['/var/lib/libvirt/images/haos_ova-13.2.qcow2'],
      snapshots: ['pre-update-2026-12-20', 'weekly-auto-2026-12-15'],
    },
    {
      name: 'ubuntu-docker-01',
      state: 'running',
      disks: ['/var/lib/libvirt/images/ubuntu-docker-01.qcow2'],
      snapshots: ['clean-baseline-2026-12-10'],
    },
  ],
  backups: [
    {
      id: 'haos-20261221-0300',
      domain: 'home-assistant-os',
      sourceDisk: '/var/lib/libvirt/images/haos_ova-13.2.qcow2',
      qcow2Path: '/var/lib/arctisos/kvm-backups/haos-20261221-0300.qcow2',
      xmlPath: '/var/lib/arctisos/kvm-backups/haos-20261221-0300.xml',
      sizeMb: 2840,
      sha256: 'a4f8910c3e7d52b610f843a19e2c77d05b98e1f4c236d71a904e5b2c1d8f3a11',
      fsFrozen: true,
      createdAt: new Date(Date.now() - 86400_000).toISOString(),
    },
    {
      id: 'ubuntu-docker-20261219-0230',
      domain: 'ubuntu-docker-01',
      sourceDisk: '/var/lib/libvirt/images/ubuntu-docker-01.qcow2',
      qcow2Path: '/var/lib/arctisos/kvm-backups/ubuntu-docker-20261219-0230.qcow2',
      xmlPath: '/var/lib/arctisos/kvm-backups/ubuntu-docker-20261219-0230.xml',
      sizeMb: 6120,
      sha256: '7c2e481b9a0f63d12e58c9b410a7f63e8d902b4c1f57e3a89d604b2c7e1f9042',
      fsFrozen: true,
      createdAt: new Date(Date.now() - 3 * 86400_000).toISOString(),
    },
  ],
};

const KVM_EXPERT_CHECKLIST = [
  {
    id: 'guest-agent',
    title: 'QEMU Guest Agent (qemu-guest-agent) in jeder Linux-/Windows-VM installieren',
    detail: 'Ermöglicht virsh domfsfreeze vor dem Disk-Export, sodass Datenbanken und Dateisysteme anwendungskonsistent gesichert werden.',
  },
  {
    id: 'xml-dump',
    title: 'Domain-XML (virsh dumpxml) immer zusammen mit der qcow2-Datei ablegen',
    detail: 'Speichert vCPU-, RAM-, MAC-, VirtIO- und UEFI-NVRAM-Konfiguration für eine 1:1-Wiederherstellung auf einem Ersatz-Host.',
  },
  {
    id: 'qcow2-compress',
    title: 'Komprimierte qcow2-Exports (-O qcow2 -c) für den Backup-Tresor nutzen',
    detail: 'Reduziert typische VM-Images um 45–65 % ohne Verlust an Portabilität.',
  },
  {
    id: 'sha256-verify',
    title: 'SHA-256 Prüfsumme vor Offsite-Replikation oder USB-Cold-Backup sichern',
    detail: 'Erkennt stille Bitfehler oder abgebrochene Transfers zuverlässig vor dem Ernstfall.',
  },
  {
    id: 'restore-drill',
    title: 'Halbjährliche Restore-Probe mit isoliertem VirtIO-Netzwerk durchführen',
    detail: 'Startet ein Backup temporär unter neuem Domain-Namen zur Verifikation des Boot-Vorgangs.',
  },
];

const KVM_CLI_SNIPPETS = [
  {
    label: 'Anwendungskonsistentes Einfrieren & Auftauen via Guest-Agent',
    cmd: 'sudo virsh domfsfreeze home-assistant-os && sudo virsh dumpxml home-assistant-os > /var/lib/arctisos/kvm-backups/haos.xml && sudo virsh domfsthaw home-assistant-os',
  },
  {
    label: 'Komprimierten qcow2-Export inkl. SHA-256 Prüfsumme erzeugen',
    cmd: 'sudo qemu-img convert -O qcow2 -c /var/lib/libvirt/images/haos_ova-13.2.qcow2 /var/lib/arctisos/kvm-backups/haos-backup.qcow2 && sha256sum /var/lib/arctisos/kvm-backups/haos-backup.qcow2',
  },
  {
    label: 'Schnellen Live-Snapshot vor System-Update anlegen',
    cmd: 'sudo virsh snapshot-create-as --domain home-assistant-os --name "pre-update-$(date +%F)" --atomic',
  },
  {
    label: 'VM aus qcow2 + XML-Dump auf Ersatz-Host wiederherstellen',
    cmd: 'sudo cp /var/lib/arctisos/kvm-backups/haos-backup.qcow2 /var/lib/libvirt/images/ && sudo virsh define /var/lib/arctisos/kvm-backups/haos.xml && sudo virsh start home-assistant-os',
  },
];

export const KvmVmBackupVaultPanel: React.FC<KvmVmBackupVaultPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<KvmBackupVaultStatusResponse | null>(isLive ? null : PREVIEW_KVM_BACKUP_VAULT);
  const [busy, setBusy] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'guest-agent': true,
    'xml-dump': true,
  });

  const load = async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    try {
      const res = await fetchLiveKvmBackupVaultStatus(adminToken);
      setStatus(res);
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isLive, adminToken]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) {
      const action = String(payload.action || '');
      const domain = String(payload.domain || '');
      if (action === 'create_snapshot' && domain) {
        const snapName = `snap-${new Date().toISOString().slice(0, 10)}`;
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                domains: prev.domains.map((d) =>
                  d.name === domain ? { ...d, snapshots: [snapName, ...d.snapshots] } : d
                ),
              }
            : prev
        );
        onNotify(`Vorschau: Live-Snapshot „${snapName}“ für ${domain} angelegt.`);
        return;
      }
      if (action === 'backup_vm' && domain) {
        const id = `${domain}-${Date.now().toString(36)}`;
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                backups: [
                  {
                    id,
                    domain,
                    sourceDisk: `/var/lib/libvirt/images/${domain}.qcow2`,
                    qcow2Path: `${prev.backupDir}/${id}.qcow2`,
                    xmlPath: `${prev.backupDir}/${id}.xml`,
                    sizeMb: 3180,
                    sha256: 'e91c40b27d8a3f15c604e2b98a71d5f3c04e8a92b1d7f360a5c8e4b291d0f734',
                    fsFrozen: true,
                    createdAt: new Date().toISOString(),
                  },
                  ...prev.backups,
                ],
              }
            : prev
        );
        onNotify(`Vorschau: qcow2-Backup ${id}.qcow2 inkl. fsfreeze & SHA-256 erstellt.`);
        return;
      }
      if (action === 'delete_backup') {
        const id = String(payload.id || '');
        setStatus((prev) => (prev ? { ...prev, backups: prev.backups.filter((b) => b.id !== id) } : prev));
        onNotify(`Vorschau: qcow2-Backup ${id} entfernt.`);
        return;
      }
      onNotify('Live KVM-Backup & Snapshot-Tresor erfordert eine aktive Arch-Host-Verbindung.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveKvmBackupVaultAction(adminToken, payload);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const downloadSha256Receipt = () => {
    const backups = status?.backups || [];
    const lines = [
      'ArctisOS NAS — KVM VM-Backup-Tresor · SHA-256 Integritätsnachweis',
      `Erstellt: ${new Date().toLocaleString('de-DE')}`,
      `Ziel-Tresor: ${status?.backupDir || '/var/lib/arctisos/kvm-backups'}`,
      `Gesicherte qcow2-Archive: ${backups.length}`,
      '--------------------------------------------------------------------',
      ...backups.map(
        (b) =>
          `${b.sha256}  ${b.id}.qcow2  (${b.domain} · ${b.sizeMb} MiB · ${b.fsFrozen ? 'fsfreeze-konsistent' : 'crash-konsistent'} · ${b.createdAt})`
      ),
      '--------------------------------------------------------------------',
      'Prüfung auf Arch Linux Host: cd /var/lib/arctisos/kvm-backups && sha256sum -c <datei>',
    ];
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-kvm-backup-sha256-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('SHA-256 KVM-Backup-Nachweis (.txt) heruntergeladen.');
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} in die Zwischenablage kopiert.`);
    } catch {
      onNotify('Kopieren fehlgeschlagen.');
    }
  };

  const domains = status?.domains || [];
  const backups = status?.backups || [];
  const totalBackupGb = (backups.reduce((sum, b) => sum + b.sizeMb, 0) / 1024).toFixed(1);
  const fsFrozenCount = backups.filter((b) => b.fsFrozen).length;
  const completedChecks = KVM_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              KVM-VM-Snapshot-Backup &amp; qcow2-Export-Tresor
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            virsh domfsfreeze · qemu-img convert -O qcow2 -c · XML-Domain-Dump &amp; SHA-256 Prüfsumme
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#141414] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            disabled={backups.length === 0}
            onClick={downloadSha256Receipt}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            SHA-256 Nachweis (.txt)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Erkannte KVM-VMs</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {domains.length}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">qcow2-Backups</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {backups.length} <span className="text-xs font-normal text-slate-500">({totalBackupGb} GiB)</span>
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">fsfreeze-Konsistenz</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {fsFrozenCount}/{backups.length}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">libvirt / qemu-img</div>
          <div className="text-xs font-semibold mt-1.5 text-slate-800 dark:text-slate-100">
            {status?.virshAvailable && status?.qemuImgAvailable ? 'Bereit (Live)' : 'Warte auf Host'}
          </div>
        </div>
      </div>

      {viewMode === 'expert' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Konsistente KVM-VM-Backups &amp; Restore
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {completedChecks}/{KVM_EXPERT_CHECKLIST.length} geprüft
            </span>
          </div>

          <div className="space-y-2">
            {KVM_EXPERT_CHECKLIST.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#111111] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[item.id])}
                  onChange={(e) => setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Arch / libvirt / QEMU CLI-Befehle
            </div>
            {KVM_CLI_SNIPPETS.map((snippet) => (
              <div
                key={snippet.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{snippet.label}</span>
                  <button
                    type="button"
                    onClick={() => void copyText(snippet.cmd, 'Befehl')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all">
                  {snippet.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* 1-Click Backup Strategy Presets */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              disabled={busy || domains.length === 0}
              onClick={() => domains[0] && void runAction({ action: 'backup_vm', domain: domains[0].name })}
              className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#111111] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] disabled:opacity-50 space-y-1"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                1-Klick Live-Export (fsfreeze + qcow2)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Friert Dateisystem der ersten VM ein, exportiert komprimiertes qcow2 + XML &amp; SHA-256.
              </div>
            </button>
            <button
              type="button"
              disabled={busy || domains.length === 0}
              onClick={() => domains[0] && void runAction({ action: 'create_snapshot', domain: domains[0].name })}
              className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#111111] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] disabled:opacity-50 space-y-1"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Schneller Snapshot vor VM-Update
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Sofortiger Rollback-Punkt innerhalb weniger Sekunden vor Kernel- oder App-Upgrades.
              </div>
            </button>
            <button
              type="button"
              disabled={backups.length === 0}
              onClick={downloadSha256Receipt}
              className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#111111] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] disabled:opacity-50 space-y-1"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Offsite-Prüfbericht (SHA-256 .txt)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Exportiert Prüfsummen aller qcow2-Backups für USB-Cold-Backup oder Hetzner/S3-Sync.
              </div>
            </button>
          </div>

          {/* Live libvirt Domains */}
          <div className="space-y-2">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-slate-500" />
              Live libvirt/KVM-VMs ({domains.length})
            </div>
            {domains.length === 0 ? (
              <div className="p-3 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] text-xs text-slate-500">
                {isLive
                  ? 'Keine libvirt-VMs über virsh erkannt (oder libvirtd inaktiv).'
                  : 'Live-KVM-VMs werden bei Verbindung mit einem Arch-Linux-Host geladen.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg">
                {domains.map((dom) => (
                  <div key={dom.name} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {dom.name} · <span className="text-slate-500">{dom.state}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Disks: {dom.disks.length > 0 ? dom.disks.join(', ') : 'keine'} · Snapshots: {dom.snapshots.length}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction({ action: 'create_snapshot', domain: dom.name })}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] font-medium hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Snapshot
                      </button>
                      <button
                        type="button"
                        disabled={busy || dom.disks.length === 0}
                        onClick={() => void runAction({ action: 'backup_vm', domain: dom.name })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-40"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        qcow2-Backup
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Stored qcow2 Backups */}
          <div className="space-y-2">
            <div className="text-xs font-semibold">
              Gespeicherte qcow2-Backups ({backups.length}) · Ziel:{' '}
              <span className="font-mono text-slate-500">{status?.backupDir || '/var/lib/arctisos/kvm-backups'}</span>
            </div>
            {backups.length === 0 ? (
              <div className="p-3 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] text-xs text-slate-500">
                Noch keine qcow2-Sicherungen im Tresor vorhanden.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg">
                {backups.map((b) => (
                  <div key={b.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {b.domain} · {b.id}.qcow2 ({b.sizeMb} MiB)
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {b.createdAt.slice(0, 19).replace('T', ' ')} ·{' '}
                        {b.fsFrozen ? 'fsfreeze konsistent' : 'Crash-konsistent'} · SHA-256:{' '}
                        {b.sha256.slice(0, 16)}…
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyText(b.sha256, 'SHA-256 Prüfsumme')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                      >
                        <Copy className="w-3 h-3" />
                        SHA-256
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction({ action: 'delete_backup', id: b.id })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Löschen
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
