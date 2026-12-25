import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  RefreshCw,
  Shield,
  Sparkles,
  Terminal,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  fetchLiveUserOnboardingStatus,
  runLiveUserOnboardingAction,
  type UserOnboardingProfileItem,
  type UserOnboardingStatusResponse,
} from '../../utils/liveHostClient';

interface FamilyTeamOnboardingPanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

interface RoleOnboardingPreset {
  id: 'family' | 'team' | 'guest';
  label: string;
  detail: string;
  quotaGb: string;
  createZfsHome: boolean;
  createLinuxUser: boolean;
}

const ROLE_PRESETS: RoleOnboardingPreset[] = [
  {
    id: 'family',
    label: 'Familienmitglied (500 GB)',
    detail: 'Privates ZFS-Home + SMB3-Netzlaufwerk + WireGuard',
    quotaGb: '500',
    createZfsHome: true,
    createLinuxUser: true,
  },
  {
    id: 'team',
    label: 'Team-Mitglied (1 TB)',
    detail: 'Projekt-Quota 1.000 GB + nologin-Konto + VPN-Profil',
    quotaGb: '1000',
    createZfsHome: true,
    createLinuxUser: true,
  },
  {
    id: 'guest',
    label: 'Temporärer Gast (50 GB)',
    detail: 'Isolierter Austausch-Ordner mit engem Speicherlimit',
    quotaGb: '50',
    createZfsHome: true,
    createLinuxUser: true,
  },
];

const ONBOARDING_EXPERT_CHECKLIST = [
  {
    id: 'ob-zfs',
    title: 'Eigenes ZFS-Home-Dataset mit refquota anlegen',
    detail: 'Verhindert, dass ein einzelnes Endgerät oder Foto-Sync den gesamten Pool vollschreibt.',
  },
  {
    id: 'ob-nologin',
    title: 'Systemkonto strikt ohne Shell-Zugang (/usr/sbin/nologin)',
    detail: 'Benutzer dürfen SMB/SFTP nutzen, aber niemals interaktiv per SSH auf die Host-Konsole gelangen.',
  },
  {
    id: 'ob-smbpass',
    title: 'Samba-Passwort getrennt setzen (smbpasswd -a)',
    detail: 'SMB3-Verschlüsselung aktivieren und Freigaberechte mit testparm -s verifizieren.',
  },
  {
    id: 'ob-wg',
    title: 'WireGuard-Schlüsselpaar lokal auf dem Endgerät erzeugen',
    detail: 'Der PrivateKey wird direkt in der Client-App generiert; nur der PublicKey wird am NAS eingetragen.',
  },
  {
    id: 'ob-welcome',
    title: 'Willkommenspaket & Mount-Skripte sicher übergeben',
    detail: 'Windows .bat, macOS .command oder Linux-CIFS-Befehl direkt aus dem Paket bereitstellen.',
  },
];

const PREVIEW_ONBOARDING: UserOnboardingStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  lanIp: '192.168.1.50',
  hostname: 'arctis-nas',
  zfsPools: ['tank', 'nvme-fast'],
  profiles: [
    {
      id: 'onboard-1',
      username: 'anna',
      displayName: 'Anna Nord',
      role: 'family',
      quotaGb: 500,
      zfsDataset: 'tank/homes/anna',
      shareName: 'anna',
      createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
      scripts: {
        winBat:
          '@echo off\r\necho Verbinde ArctisOS NAS (arctis-nas) fuer anna...\r\nnet use Z: /delete /y >nul 2>&1\r\nnet use Z: \\\\192.168.1.50\\anna /user:anna * /persistent:yes\r\npause\r\n',
        macCmd:
          '#!/bin/bash\n# ArctisOS NAS SMB Auto-Mount fuer anna\nopen "smb://anna@192.168.1.50/anna"\n',
        wgTemplate:
          '[Interface]\n# Client-Name: anna@arctis-nas\nAddress = 10.66.66.0/32\nDNS = 192.168.1.50\nPrivateKey = <IN_WIREGUARD_APP_GENERIEREN>\n\n[Peer]\nEndpoint = arctis-nas.local:51820\nAllowedIPs = 192.168.1.50/32, 10.66.66.0/24\nPersistentKeepalive = 25\n',
      },
    },
  ],
};

function buildLinuxCifsScript(lanIp: string, prof: UserOnboardingProfileItem): string {
  return [
    '#!/usr/bin/env bash',
    `# ArctisOS NAS SMB3 Auto-Mount (Linux / Arch / GNOME) fuer ${prof.username}`,
    `sudo mkdir -p /mnt/nas-${prof.shareName}`,
    `sudo mount -t cifs //${lanIp}/${prof.shareName} /mnt/nas-${prof.shareName} -o username=${prof.username},vers=3.1.1,seal,uid=$(id -u),gid=$(id -g)`,
  ].join('\n');
}

function buildWelcomeBundleText(data: UserOnboardingStatusResponse, prof: UserOnboardingProfileItem): string {
  const linuxCmd = buildLinuxCifsScript(data.lanIp, prof);
  return [
    '====================================================================',
    `ArctisOS NAS — Willkommenspaket für ${prof.displayName} (@${prof.username})`,
    '====================================================================',
    `NAS-Host    : ${data.hostname} (${data.lanIp})`,
    `Rolle       : ${prof.role}`,
    `ZFS-Quota   : ${prof.quotaGb} GB${prof.zfsDataset ? ` (${prof.zfsDataset})` : ''}`,
    `SMB-Freigabe: \\\\${data.lanIp}\\${prof.shareName}`,
    '',
    '--- 1. Windows Netzlaufwerk (.bat) ---',
    prof.scripts.winBat.trim(),
    '',
    '--- 2. macOS Finder SMB-Mount (.command) ---',
    prof.scripts.macCmd.trim(),
    '',
    '--- 3. Linux / Arch CIFS-Mount ---',
    linuxCmd,
    '',
    '--- 4. WireGuard VPN-Profil (.conf) ---',
    prof.scripts.wgTemplate.trim(),
    '====================================================================',
  ].join('\n');
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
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

export const FamilyTeamOnboardingPanel: React.FC<FamilyTeamOnboardingPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<UserOnboardingStatusResponse>(isLive, PREVIEW_ONBOARDING);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(isLive ? null : PREVIEW_ONBOARDING.profiles[0]?.id || null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'ob-zfs': true,
    'ob-nologin': true,
    'ob-smbpass': true,
  });

  // Wizard Form
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'family' | 'team' | 'guest'>('family');
  const [quotaGb, setQuotaGb] = useState('500');
  const [zfsPool, setZfsPool] = useState('tank');
  const [shareName, setShareName] = useState('');
  const [createZfsHome, setCreateZfsHome] = useState(true);
  const [createLinuxUser, setCreateLinuxUser] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setData(PREVIEW_ONBOARDING);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveUserOnboardingStatus(adminToken);
      setData(res);
      if (res.zfsPools[0]) setZfsPool((prev) => prev || res.zfsPools[0]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Onboarding-Daten konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const applyRolePreset = (preset: RoleOnboardingPreset) => {
    setRole(preset.id);
    setQuotaGb(preset.quotaGb);
    setCreateZfsHome(preset.createZfsHome);
    setCreateLinuxUser(preset.createLinuxUser);
    onNotify(`Rollen-Vorlage „${preset.label}“ ausgewählt.`);
  };

  const handleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_-]{1,24}$/.test(cleanUser)) {
      onNotify('Bitte gültigen Benutzernamen eingeben (Kleinbuchstaben, Zahlen, _ oder -, 2–25 Zeichen).');
      return;
    }
    const cleanShare = shareName.trim().replace(/[^a-zA-Z0-9_-]/g, '') || cleanUser;
    const quotaNum = Math.max(5, Math.min(20000, Number(quotaGb) || 250));

    if (!isLive) {
      const profile: UserOnboardingProfileItem = {
        id: `onboard-${Date.now()}`,
        username: cleanUser,
        displayName: displayName.trim() || cleanUser,
        role,
        quotaGb: quotaNum,
        zfsDataset: createZfsHome && zfsPool ? `${zfsPool}/homes/${cleanUser}` : null,
        shareName: cleanShare,
        createdAt: new Date().toISOString(),
        scripts: {
          winBat: `@echo off\r\necho Verbinde ArctisOS NAS (${data?.hostname || 'arctis-nas'}) fuer ${cleanUser}...\r\nnet use Z: /delete /y >nul 2>&1\r\nnet use Z: \\\\${data?.lanIp || '192.168.1.10'}\\${cleanShare} /user:${cleanUser} * /persistent:yes\r\npause\r\n`,
          macCmd: `#!/bin/bash\n# ArctisOS NAS SMB Auto-Mount fuer ${cleanUser}\nopen "smb://${cleanUser}@${data?.lanIp || '192.168.1.10'}/${cleanShare}"\n`,
          wgTemplate: `[Interface]\n# Client-Name: ${cleanUser}@${data?.hostname || 'arctis-nas'}\nAddress = 10.66.66.0/32\nDNS = ${data?.lanIp || '192.168.1.10'}\nPrivateKey = <IN_WIREGUARD_APP_GENERIEREN>\n\n[Peer]\nEndpoint = ${data?.hostname || 'arctis-nas'}.local:51820\nAllowedIPs = ${data?.lanIp || '192.168.1.10'}/32, 10.66.66.0/24\nPersistentKeepalive = 25\n`,
        },
      };
      setData((prev) => ({
        ...prev,
        profiles: [profile, ...prev.profiles.filter((p) => p.username !== cleanUser)],
      }));
      setExpandedId(profile.id);
      setUsername('');
      setDisplayName('');
      setShareName('');
      onNotify(`Vorschau: Onboarding-Paket für ${profile.displayName} (${quotaNum} GB Quota) erstellt.`);
      return;
    }

    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setSubmitting(true);
    try {
      const res = await runLiveUserOnboardingAction(adminToken, {
        action: 'onboard_user',
        username: cleanUser,
        displayName: displayName.trim() || cleanUser,
        role,
        quotaGb: quotaNum,
        zfsPool,
        shareName: cleanShare,
        createZfsHome,
        createLinuxUser,
      });
      setData(res.status);
      if (res.profile?.id) setExpandedId(res.profile.id);
      setUsername('');
      setDisplayName('');
      setShareName('');
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Benutzer-Onboarding fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveProfile = async (id: string) => {
    if (!isLive) {
      setData((prev) => ({ ...prev, profiles: prev.profiles.filter((p) => p.id !== id) }));
      onNotify('Vorschau: Onboarding-Eintrag entfernt.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    try {
      const res = await runLiveUserOnboardingAction(adminToken, { action: 'remove_profile', id });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Eintrag konnte nicht entfernt werden.');
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
      onNotify('Konfiguration in die Zwischenablage kopiert.');
    } catch {
      onNotify('Kopieren nicht möglich — bitte Download-Button nutzen.');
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

  const sampleUser = username.trim().toLowerCase() || data.profiles[0]?.username || 'maria';
  const checkedCount = ONBOARDING_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;
  const expertCliCommands = [
    {
      id: 'ob-cmd-zfs',
      label: 'ZFS-Home-Dataset mit harter refquota anlegen',
      cmd: `sudo zfs create -p -o refquota=${quotaGb || '500'}G -o compression=zstd ${zfsPool || 'tank'}/homes/${sampleUser}`,
    },
    {
      id: 'ob-cmd-user',
      label: 'Isoliertes Linux-Konto ohne Shell-Login anlegen',
      cmd: `sudo useradd -M -s /usr/sbin/nologin -d /${zfsPool || 'tank'}/homes/${sampleUser} ${sampleUser} && sudo chown ${sampleUser}:${sampleUser} /${zfsPool || 'tank'}/homes/${sampleUser}`,
    },
    {
      id: 'ob-cmd-smb',
      label: 'Samba-Passwort setzen & Konfiguration prüfen',
      cmd: `sudo smbpasswd -a ${sampleUser} && sudo testparm -s`,
    },
    {
      id: 'ob-cmd-wg',
      label: 'WireGuard-Schlüsselpaar & Quota-Auslastung prüfen',
      cmd: `wg genkey | tee ${sampleUser}.key | wg pubkey && zfs list -o name,used,avail,refquota ${zfsPool || 'tank'}/homes/${sampleUser}`,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Dual-View Switch */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Familien- &amp; Team-Onboarding (ZFS-Quota, Netzlaufwerk-Skripte &amp; WireGuard)
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Richtet ZFS-Home-Datasets mit fester Quota sowie isolierte Konten (`nologin`) ein und erzeugt fertige Windows- (`.bat`), macOS- (`.command`), Linux-CIFS- &amp; WireGuard-Pakete.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Ansichtsmodus Familien- und Team-Onboarding"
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
              onClick={() => void loadStatus()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Aktualisieren
            </button>
          </div>
        </div>

        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          Host {data.hostname} · LAN {data.lanIp} · ZFS-Pools: {data.zfsPools.join(', ') || 'tank'} · {data.profiles.length} aktive Onboarding-Pakete
        </div>

        {viewMode === 'guided' ? (
          <div className="space-y-5">
            {/* 1-Klick Rollen-Vorlagen */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                1. Rollen- &amp; Quota-Vorlage auswählen
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {ROLE_PRESETS.map((preset) => {
                  const selected = role === preset.id && quotaGb === preset.quotaGb;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyRolePreset(preset)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08]'
                          : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-1">
                        <span>{preset.label}</span>
                        {selected && <CheckCircle2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {preset.detail}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Onboarding Form */}
            <form onSubmit={(e) => void handleOnboard(e)} className="space-y-4">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                2. Benutzer &amp; Speicher-Quota festlegen
              </div>
              <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Benutzername (Linux/SMB)
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="z. B. maria"
                    className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Anzeigename
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="z. B. Maria Nord"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Rolle
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'family' | 'team' | 'guest')}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  >
                    <option value="family">Familie</option>
                    <option value="team">Team</option>
                    <option value="guest">Gast</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    ZFS-Quota (GB)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={20000}
                    value={quotaGb}
                    onChange={(e) => setQuotaGb(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Ziel-ZFS-Pool
                  </label>
                  <select
                    value={zfsPool}
                    onChange={(e) => setZfsPool(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  >
                    {(data.zfsPools.length > 0 ? data.zfsPools : ['tank']).map((pool) => (
                      <option key={pool} value={pool}>
                        {pool}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    SMB-Freigabename (optional)
                  </label>
                  <input
                    type="text"
                    value={shareName}
                    onChange={(e) => setShareName(e.target.value)}
                    placeholder="Standard: Benutzername"
                    className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="md:col-span-2 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {submitting ? 'Erstelle…' : 'Onboarding-Paket erstellen'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-300 pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createZfsHome}
                    onChange={(e) => setCreateZfsHome(e.target.checked)}
                  />
                  ZFS-Home-Dataset mit Quota (`refquota`) automatisch anlegen
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createLinuxUser}
                    onChange={(e) => setCreateLinuxUser(e.target.checked)}
                  />
                  Linux-Benutzer ohne Shell-Login (`nologin`) anlegen
                </label>
              </div>
            </form>
          </div>
        ) : (
          /* Ansicht 2: Experten-Checkliste */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  ZFS-Quota &amp; Konten-Hardening Checkliste
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {checkedCount}/{ONBOARDING_EXPERT_CHECKLIST.length} geprüft
                </span>
              </div>
              <div className="space-y-2">
                {ONBOARDING_EXPERT_CHECKLIST.map((item) => (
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
                Arch-Linux / ZFS / Samba Onboarding-Befehle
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
                        onClick={() => void handleCopy(item.id, item.cmd)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline shrink-0"
                      >
                        {copiedId === item.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedId === item.id ? 'Kopiert' : 'Kopieren'}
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

      {/* Generierte Onboarding-Pakete */}
      {viewMode === 'guided' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              3. Erstellte Onboarding-Pakete &amp; Client-Skripte ({data.profiles.length})
            </h4>
          </div>

          {data.profiles.length === 0 ? (
            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 text-xs text-slate-500 dark:text-slate-400">
              Noch keine Onboarding-Pakete angelegt. Nutze den Assistenten oben, um ein Familien- oder Teammitglied in einem Schritt einzurichten.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.08] border border-slate-200 dark:border-white/[0.08] rounded-lg">
              {data.profiles.map((prof) => {
                const isOpen = expandedId === prof.id;
                const linuxScript = buildLinuxCifsScript(data.lanIp, prof);
                const welcomeBundle = buildWelcomeBundleText(data, prof);
                return (
                  <div key={prof.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {prof.displayName}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            @{prof.username} · {prof.role} · {prof.quotaGb} GB Quota
                            {prof.zfsDataset ? ` · ${prof.zfsDataset}` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          Freigabe: \\{data.lanIp}\{prof.shareName} · Erstellt:{' '}
                          {new Date(prof.createdAt).toLocaleDateString('de-DE')}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(`${prof.username}-willkommenspaket.txt`, welcomeBundle)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white"
                        >
                          <FileText className="w-3 h-3" />
                          Willkommenspaket (.txt)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(`${prof.username}-nas-mount.bat`, prof.scripts.winBat)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-800 dark:text-slate-100 hover:border-[#0067C0]"
                        >
                          <Download className="w-3 h-3" />
                          Windows .bat
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(`${prof.username}-nas-mount.command`, prof.scripts.macCmd)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-800 dark:text-slate-100 hover:border-[#0067C0]"
                        >
                          <Download className="w-3 h-3" />
                          macOS .command
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(`${prof.username}-wireguard.conf`, prof.scripts.wgTemplate)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                        >
                          <Shield className="w-3 h-3" />
                          WireGuard .conf
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : prof.id)}
                          className="px-2.5 py-1.5 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        >
                          {isOpen ? 'Ausblenden' : 'Vorschau'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveProfile(prof.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                          title="Eintrag entfernen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2">
                        {[
                          { key: 'win', title: 'Windows Netzlaufwerk (.bat)', text: prof.scripts.winBat },
                          { key: 'mac', title: 'macOS SMB Auto-Mount (.command)', text: prof.scripts.macCmd },
                          { key: 'linux', title: 'Linux / Arch CIFS-Mount (.sh)', text: linuxScript },
                          { key: 'wg', title: 'WireGuard Client-Vorlage (.conf)', text: prof.scripts.wgTemplate },
                        ].map((block) => {
                          const copyKey = `${prof.id}-${block.key}`;
                          return (
                            <div
                              key={copyKey}
                              className="border border-slate-200 dark:border-white/[0.08] rounded-lg bg-slate-50 dark:bg-[#050505] p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  {block.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(copyKey, block.text)}
                                  className="inline-flex items-center gap-1 text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                                >
                                  {copiedId === copyKey ? (
                                    <>
                                      <Check className="w-3 h-3" /> Kopiert
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" /> Kopieren
                                    </>
                                  )}
                                </button>
                              </div>
                              <pre className="text-[10px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all overflow-x-auto">
                                {block.text}
                              </pre>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
