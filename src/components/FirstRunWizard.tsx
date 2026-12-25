import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  HardDrive,
  KeyRound,
  Keyboard,
  Languages,
  Lock,
  Moon,
  Network,
  RefreshCw,
  Server,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { IsoBuilderConfig, NasState, NasUser, SmbShare, StoragePool } from '../types/nas';
import { ArctisLogo } from './ArctisLogo';
import { ARCTIS_CURRENT_VERSION, ARCTIS_LATEST_RELEASE } from '../data/releaseHistory';
import {
  AuthSessionResult,
  completeHostFirstRun,
  executeHostAction,
  ExistingPoolCandidate,
  LiveAuthStatus,
  LiveConnectionMode,
  LiveFirstRunStatus,
  LiveHostInventory,
  loginAdmin,
  setupAdminPassword,
} from '../utils/liveHostClient';
import { AutocompleteSelect } from './AutocompleteSelect';
import {
  getArchUiLanguageOptions,
  getWorldKeymapOptions,
  getWorldLanguageOptions,
  getWorldTimezoneOptions,
  isVerifiedUiLanguage,
  WORLD_LANGUAGES,
} from '../data/worldLocaleCatalog';
import { AppLanguage, getLanguageMeta, useI18n } from '../i18n/LanguageContext';
import { getMachineTranslationNotice } from '../i18n/archTranslations';
import { FirstRunTranslationBundle, getFirstRunTranslations } from '../i18n/firstRunTranslations';

export interface FirstRunApplyResult {
  hostname: string;
  locale: string;
  timezone: string;
  keymap: IsoBuilderConfig['keymap'];
  createdUser?: NasUser;
  createdPool?: StoragePool;
  createdShare?: SmbShare;
  adminToken?: string | null;
}

interface FirstRunWizardProps {
  open: boolean;
  state: NasState;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  connectionMode: LiveConnectionMode;
  liveInventory: LiveHostInventory | null;
  firstRunStatus: LiveFirstRunStatus | null;
  authStatus: LiveAuthStatus | null;
  adminToken: string | null;
  canDismiss: boolean;
  onAuthenticated: (token: string, meta?: Partial<AuthSessionResult>) => void;
  onRefreshLiveHost?: () => Promise<void> | void;
  onComplete: (result: FirstRunApplyResult) => void;
  onSkip: () => void;
}

type StepId = 1 | 2 | 3 | 4 | 5;

interface ExecutionStepLog {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'warn';
  detail?: string;
}

function getUiLangDefaults(code: AppLanguage): { locale: string; keymap: string; timezone: string } {
  const meta = getLanguageMeta(code);
  return {
    locale: meta.defaultLocale,
    keymap: meta.defaultKeymap,
    timezone: meta.defaultTimezone,
  };
}

function computePasswordStrength(
  pw: string,
  labels: FirstRunTranslationBundle['pwStrength']
): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: labels.empty, color: 'bg-slate-200 dark:bg-white/[0.1]' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { score: 1, label: labels.weak, color: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: labels.medium, color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: labels.good, color: 'bg-[#0067C0] dark:bg-[#4CC2FF]' };
  return { score: 4, label: labels.strong, color: 'bg-emerald-500' };
}

export const FirstRunWizard: React.FC<FirstRunWizardProps> = ({
  open,
  state,
  darkMode,
  onToggleDarkMode,
  connectionMode,
  liveInventory,
  firstRunStatus,
  authStatus,
  adminToken,
  canDismiss,
  onAuthenticated,
  onRefreshLiveHost,
  onComplete,
  onSkip,
}) => {
  const { lang, setLang } = useI18n();
  const t = useMemo(() => getFirstRunTranslations(lang), [lang]);
  const activeLangMeta = useMemo(() => getLanguageMeta(lang), [lang]);
  const isCurrentLangVerified = isVerifiedUiLanguage(lang);

  const isLive = connectionMode === 'live-host';
  const needsAdminClaim = isLive && !(authStatus?.configured ?? firstRunStatus?.authConfigured ?? false);
  const needsAdminLogin = isLive && !needsAdminClaim && !adminToken;

  const [step, setStep] = useState<StepId>(1);

  // Step 1: Arch UI Languages, POSIX Locales, Input Schemes (Keyboard), Timezone & Hardware
  const uiLanguageOptions = useMemo(() => getArchUiLanguageOptions(), []);
  const languageOptions = useMemo(() => getWorldLanguageOptions(), []);
  const timezoneOptions = useMemo(() => getWorldTimezoneOptions(), []);
  const keymapOptions = useMemo(() => getWorldKeymapOptions(), []);

  const initialLangDefs = getUiLangDefaults(lang);
  const [locale, setLocale] = useState(
    firstRunStatus?.locale || state.isoConfig.locale || initialLangDefs.locale
  );
  const [timezone, setTimezone] = useState(
    firstRunStatus?.timezone || state.isoConfig.timezone || initialLangDefs.timezone
  );
  const [keymap, setKeymap] = useState<string>(
    firstRunStatus?.keymap || state.isoConfig.keymap || initialLangDefs.keymap
  );
  const [appliedRecFlash, setAppliedRecFlash] = useState(false);

  // Step 2: Administrator Web-User + Default Root-Context (sudo -i with same password) + optional NAS share user
  const [webUsername, setWebUsername] = useState(authStatus?.webUser || 'nasadmin');
  const [adminPass, setAdminPass] = useState('');
  const [adminPassConfirm, setAdminPassConfirm] = useState('');
  const [useSeparateSudoPass, setUseSeparateSudoPass] = useState(false);
  const [sudoPass, setSudoPass] = useState('');
  const [sudoPassConfirm, setSudoPassConfirm] = useState('');
  const [sessionRootContext, setSessionRootContext] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [createFirstUser, setCreateFirstUser] = useState(false);
  const [nasUsername, setNasUsername] = useState('nasuser');
  const [nasFullName, setNasFullName] = useState('NAS User');
  const [nasUserSmbPass, setNasUserSmbPass] = useState('');

  // Step 3: Hostname & Network
  const [hostname, setHostname] = useState(
    firstRunStatus?.hostname || liveInventory?.hostname || state.hostname || 'arctis-nas-01'
  );
  const primaryNic =
    firstRunStatus?.primaryIface ||
    state.networkInterfaces.find((n) => n.linkUp)?.name ||
    state.networkInterfaces[0]?.name ||
    'eth0';
  const [netIface, setNetIface] = useState(primaryNic);
  const [netMode, setNetMode] = useState<'keep' | 'dhcp' | 'static'>('keep');
  const [staticCidr, setStaticCidr] = useState('192.168.10.50/24');
  const [staticGateway, setStaticGateway] = useState('192.168.10.1');
  const [staticDns, setStaticDns] = useState('1.1.1.1');
  const [ipv6Mode, setIpv6Mode] = useState<'keep' | 'slaac' | 'dhcpv6' | 'static' | 'disabled'>('keep');
  const [staticIpv6Cidr, setStaticIpv6Cidr] = useState('fd00::10/64');
  const [staticIpv6Gateway, setStaticIpv6Gateway] = useState('');
  const [staticIpv6Dns, setStaticIpv6Dns] = useState('2606:4700:4700::1111');

  // Step 4: Storage Pool, First Share & Core Services
  const protectedDiskSet = useMemo(() => {
    const set = new Set<string>(firstRunStatus?.protectedDisks ?? []);
    for (const p of state.pools) {
      if (p.mountpoint === '/' || p.name === 'ARCTIS_ROOT') {
        for (const dev of p.devices) set.add(dev);
      }
    }
    return set;
  }, [firstRunStatus, state.pools]);

  const isBootOrSystemDisk = (d: NasState['disks'][number]) =>
    Boolean(d.isBootDisk) ||
    protectedDiskSet.has(d.devicePath) ||
    d.poolName === 'ARCTIS_ROOT' ||
    d.poolName === 'System (/)';

  const nonBootDisks = useMemo(
    () => state.disks.filter((d) => !isBootOrSystemDisk(d)),
    [state.disks, protectedDiskSet]
  );

  const [localWipedIds, setLocalWipedIds] = useState<string[]>([]);
  const [localWipedDevices, setLocalWipedDevices] = useState<string[]>([]);
  const [localImportedMounts, setLocalImportedMounts] = useState<Record<string, string>>({});
  const [poolDecisions, setPoolDecisions] = useState<Record<string, 'keep' | 'import' | 'wipe'>>({});
  const [poolBusyId, setPoolBusyId] = useState<string | null>(null);
  const [poolFeedback, setPoolFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmWipePoolId, setConfirmWipePoolId] = useState<string | null>(null);
  const [confirmWipeInput, setConfirmWipeInput] = useState('');
  const [confirmScheduledWipe, setConfirmScheduledWipe] = useState(false);

  const detectedExistingPools = useMemo<ExistingPoolCandidate[]>(() => {
    const rawList: ExistingPoolCandidate[] =
      isLive && Array.isArray(firstRunStatus?.existingPools)
        ? firstRunStatus.existingPools
        : state.pools
            .filter(
              (p) =>
                p.mountpoint !== '/' &&
                p.name !== 'ARCTIS_ROOT' &&
                p.name !== 'btrfs-root' &&
                !p.devices.some((dev) => protectedDiskSet.has(dev))
            )
            .map((p) => ({
              id: `existing-${p.id}`,
              name: p.name,
              fsType: p.fsType,
              status: 'mounted' as const,
              mountpoint: p.mountpoint,
              uuid: '',
              devices: p.devices,
              totalGb: p.totalGb,
              detail: `${p.topology} · ${p.mountpoint}`,
            }));
    return rawList
      .filter((p) => !localWipedIds.includes(p.id))
      .map((p) =>
        localImportedMounts[p.id]
          ? {
              ...p,
              status: 'mounted' as const,
              mountpoint: localImportedMounts[p.id],
              detail: localImportedMounts[p.id],
            }
          : p
      );
  }, [isLive, firstRunStatus, state.pools, protectedDiskSet, localWipedIds, localImportedMounts]);

  const effectiveEligibleDisks = useMemo(() => {
    const wipedSet = new Set(localWipedDevices);
    return nonBootDisks.filter(
      (d) => !d.poolName || d.poolName === 'Frei' || wipedSet.has(d.devicePath) || !isLive
    );
  }, [nonBootDisks, localWipedDevices, isLive]);

  const scheduledPoolImports = detectedExistingPools.filter(
    (p) => poolDecisions[p.id] === 'import' && p.status === 'unmounted'
  );
  const scheduledPoolWipes = detectedExistingPools.filter((p) => poolDecisions[p.id] === 'wipe');

  type FirstRunRaidProfile =
    | 'single'
    | 'raid0'
    | 'raid1'
    | 'raid1c3'
    | 'raid1c4'
    | 'raid5'
    | 'raid6'
    | 'raid10'
    | 'mirror'
    | 'raidz1'
    | 'raidz2'
    | 'raidz3';

  const [setupPoolNow, setSetupPoolNow] = useState(false);
  const [poolName, setPoolName] = useState('tank');
  const [poolFs, setPoolFs] = useState<'Btrfs' | 'ZFS' | 'XFS'>('Btrfs');
  const [poolRaid, setPoolRaid] = useState<FirstRunRaidProfile>('raid1');
  const [selectedDisks, setSelectedDisks] = useState<string[]>([]);

  const [createInitialShare, setCreateInitialShare] = useState(true);
  const [shareName, setShareName] = useState('Daten');
  const [svcSmb, setSvcSmb] = useState(true);
  const [svcNfs, setSvcNfs] = useState(false);
  const [svcDocker, setSvcDocker] = useState(false);
  const [svcSsh, setSvcSsh] = useState(true);

  // Step 5: Execution state
  const [validationError, setValidationError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [execLogs, setExecLogs] = useState<ExecutionStepLog[]>([]);
  const [finalPayload, setFinalPayload] = useState<FirstRunApplyResult | null>(null);

  // Reset wizard cleanly to Step 1 whenever opened (critical after Factory Reset)
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setFinished(false);
    setApplying(false);
    setExecLogs([]);
    setValidationError(null);
    setFinalPayload(null);
    setPoolFeedback(null);
    setConfirmWipePoolId(null);
    setConfirmWipeInput('');
    setConfirmScheduledWipe(false);
  }, [open]);

  const selectedLocaleEntry = useMemo(
    () => WORLD_LANGUAGES.find((entry) => entry.locale === locale) || null,
    [locale]
  );

  const stepsList = useMemo<Array<{ id: StepId; title: string; subtitle: string }>>(
    () => [
      { id: 1, title: t.steps[1].title, subtitle: t.steps[1].subtitle },
      { id: 2, title: t.steps[2].title, subtitle: t.steps[2].subtitle },
      { id: 3, title: t.steps[3].title, subtitle: t.steps[3].subtitle },
      { id: 4, title: t.steps[4].title, subtitle: t.steps[4].subtitle },
      { id: 5, title: t.steps[5].title, subtitle: t.steps[5].subtitle },
    ],
    [t]
  );

  if (!open) return null;

  const handleSelectUiLanguage = (nextLang: AppLanguage) => {
    setLang(nextLang);
    const defs = getUiLangDefaults(nextLang);
    setLocale(defs.locale);
    setKeymap(defs.keymap);
    setTimezone(defs.timezone);
    setAppliedRecFlash(false);
  };

  const handleSelectPosixLocale = (nextLocale: string) => {
    setLocale(nextLocale);
    const found = WORLD_LANGUAGES.find((entry) => entry.locale === nextLocale);
    if (found) {
      setLang(found.uiLang);
      setAppliedRecFlash(false);
    }
  };

  const handleApplyRecommendedRegion = () => {
    if (!selectedLocaleEntry) return;
    setKeymap(selectedLocaleEntry.defaultKeymap);
    setTimezone(selectedLocaleEntry.defaultTimezone);
    setAppliedRecFlash(true);
    window.setTimeout(() => setAppliedRecFlash(false), 1800);
  };

  const ensureWizardAdminToken = async (): Promise<string | null> => {
    if (!isLive) return null;
    if (adminToken) return adminToken;
    const effectiveSudoPassword = useSeparateSudoPass ? sudoPass : adminPass;
    if (needsAdminClaim) {
      if (adminPass.trim().length < 8 || (useSeparateSudoPass && sudoPass.trim().length < 8)) {
        throw new Error(t.errors.needStep2AuthClaim);
      }
      const claimed = await setupAdminPassword({
        username: webUsername.trim().toLowerCase(),
        passcode: adminPass,
        sudoPassword: effectiveSudoPassword,
        rootContext: sessionRootContext,
      });
      onAuthenticated(claimed.token, claimed);
      return claimed.token;
    }
    if (needsAdminLogin) {
      if (adminPass.trim().length < 6) {
        throw new Error(t.errors.needStep2AuthLogin);
      }
      const logged = await loginAdmin({
        username: webUsername.trim().toLowerCase() || undefined,
        passcode: adminPass,
        rootContext: sessionRootContext,
        sudoPassword: sessionRootContext ? effectiveSudoPassword : undefined,
      });
      onAuthenticated(logged.token, logged);
      return logged.token;
    }
    return adminToken;
  };

  const handleImmediateImportPool = async (pool: ExistingPoolCandidate) => {
    if (poolBusyId) return;
    setPoolFeedback(null);
    setPoolBusyId(pool.id);
    try {
      if (isLive) {
        const token = await ensureWizardAdminToken();
        const res = await executeHostAction(token, 'import_existing_pool', {
          fsType: pool.fsType,
          name: pool.name,
          uuid: pool.uuid,
          devices: pool.devices,
        });
        const mount = (res as { mountpoint?: string }).mountpoint || `/mnt/${pool.name}`;
        setLocalImportedMounts((prev) => ({ ...prev, [pool.id]: mount }));
        setPoolDecisions((prev) => ({ ...prev, [pool.id]: 'keep' }));
        setPoolFeedback({ type: 'ok', text: res.message || t.exec.poolImportedMsg(pool.name, mount) });
        await onRefreshLiveHost?.();
      } else {
        await new Promise((r) => window.setTimeout(r, 200));
        setLocalImportedMounts((prev) => ({ ...prev, [pool.id]: `/mnt/${pool.name}` }));
        setPoolDecisions((prev) => ({ ...prev, [pool.id]: 'keep' }));
        setPoolFeedback({ type: 'ok', text: t.exec.poolImportedPreview(pool.name) });
      }
    } catch (err) {
      setPoolFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t.errors.importFailed(pool.name),
      });
    } finally {
      setPoolBusyId(null);
    }
  };

  const handleImmediateWipePool = async (pool: ExistingPoolCandidate) => {
    if (poolBusyId) return;
    if (confirmWipeInput.trim().toUpperCase() !== 'WIPE') {
      setPoolFeedback({ type: 'err', text: t.errors.wipeKeywordRequired });
      return;
    }
    setPoolFeedback(null);
    setPoolBusyId(pool.id);
    try {
      if (isLive) {
        const token = await ensureWizardAdminToken();
        const res = await executeHostAction(token, 'wipe_existing_pool', {
          fsType: pool.fsType,
          name: pool.name,
          uuid: pool.uuid,
          mountpoint: pool.mountpoint || '',
          devices: pool.devices,
          confirmText: 'WIPE',
        });
        setLocalWipedIds((prev) => [...prev, pool.id]);
        setLocalWipedDevices((prev) => Array.from(new Set([...prev, ...pool.devices])));
        setPoolDecisions((prev) => {
          const next = { ...prev };
          delete next[pool.id];
          return next;
        });
        setConfirmWipePoolId(null);
        setConfirmWipeInput('');
        setPoolFeedback({
          type: 'ok',
          text: res.message || t.exec.poolWipedMsg(pool.name),
        });
        await onRefreshLiveHost?.();
      } else {
        await new Promise((r) => window.setTimeout(r, 200));
        setLocalWipedIds((prev) => [...prev, pool.id]);
        setLocalWipedDevices((prev) => Array.from(new Set([...prev, ...pool.devices])));
        setConfirmWipePoolId(null);
        setConfirmWipeInput('');
        setPoolFeedback({
          type: 'ok',
          text: t.exec.poolWipedPreview(pool.name, pool.devices.join(', ')),
        });
      }
    } catch (err) {
      setPoolFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t.errors.wipeFailed(pool.name),
      });
    } finally {
      setPoolBusyId(null);
    }
  };

  const strength = computePasswordStrength(adminPass, t.pwStrength);

  const selectedDiskObjs = state.disks.filter((d) => selectedDisks.includes(d.devicePath));
  const rawSelectedGb = selectedDiskObjs.reduce((acc, d) => acc + d.capacityGb, 0);
  const minSelectedDiskGb =
    selectedDiskObjs.length > 0 ? Math.min(...selectedDiskObjs.map((d) => d.capacityGb)) : 0;
  const usablePoolGb = (() => {
    const n = selectedDiskObjs.length;
    if (n === 0) return 0;
    if (poolRaid === 'single' || poolRaid === 'raid0') return rawSelectedGb;
    if (poolRaid === 'raid1' || poolRaid === 'mirror' || poolRaid === 'raid10') {
      return Math.floor(rawSelectedGb / 2);
    }
    if (poolRaid === 'raid1c3') return Math.floor(rawSelectedGb / 3);
    if (poolRaid === 'raid1c4') return Math.floor(rawSelectedGb / 4);
    if (poolRaid === 'raid5' || poolRaid === 'raidz1') {
      return n >= 3 ? Math.floor((n - 1) * minSelectedDiskGb) : 0;
    }
    if (poolRaid === 'raid6' || poolRaid === 'raidz2') {
      return n >= 4 ? Math.floor((n - 2) * minSelectedDiskGb) : 0;
    }
    if (poolRaid === 'raidz3') {
      return n >= 5 ? Math.floor((n - 3) * minSelectedDiskGb) : 0;
    }
    return rawSelectedGb;
  })();

  const toggleDiskSelection = (devicePath: string) => {
    setSelectedDisks((prev) =>
      prev.includes(devicePath) ? prev.filter((p) => p !== devicePath) : [...prev, devicePath]
    );
  };

  const validateAndNext = () => {
    setValidationError(null);
    if (step === 2) {
      const cleanWebUser = webUsername.trim().toLowerCase();
      const reservedWeb = new Set(['root', 'daemon', 'bin', 'sys', 'nobody', 'http', 'nginx']);
      if (needsAdminClaim || !isLive) {
        if (!/^[a-z_][a-z0-9_-]{1,30}$/.test(cleanWebUser) || reservedWeb.has(cleanWebUser)) {
          setValidationError(t.errors.invalidWebUser);
          return;
        }
      }
      if (needsAdminClaim) {
        if (adminPass.trim().length < 8) {
          setValidationError(t.errors.pw1Min8);
          return;
        }
        if (adminPass !== adminPassConfirm) {
          setValidationError(t.errors.pw1Mismatch);
          return;
        }
        if (useSeparateSudoPass) {
          if (sudoPass.trim().length < 8) {
            setValidationError(t.errors.pw2Min8);
            return;
          }
          if (sudoPass !== sudoPassConfirm) {
            setValidationError(t.errors.pw2Mismatch);
            return;
          }
        }
      } else if (needsAdminLogin) {
        if (adminPass.trim().length < 6) {
          setValidationError(t.errors.pw1LoginMin6);
          return;
        }
        if (sessionRootContext && useSeparateSudoPass && sudoPass.trim().length < 6) {
          setValidationError(t.errors.pw2LoginMin6);
          return;
        }
      } else if (!isLive) {
        if (adminPass.length > 0 && adminPass.length < 8) {
          setValidationError(t.errors.pw1Min8);
          return;
        }
        if (useSeparateSudoPass && sudoPass.length > 0 && sudoPass.length < 8) {
          setValidationError(t.errors.pw2Min8);
          return;
        }
      }
      if (createFirstUser && !/^[a-z_][a-z0-9_-]{1,31}$/.test(nasUsername.trim().toLowerCase())) {
        setValidationError(t.errors.invalidNasUser);
        return;
      }
    }

    if (step === 3) {
      const cleanHost = hostname.trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9.-]{1,62}$/.test(cleanHost)) {
        setValidationError(t.errors.invalidHostname);
        return;
      }
      if (netMode === 'static' && !/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(staticCidr.trim())) {
        setValidationError(t.errors.invalidIpv4Cidr);
        return;
      }
      const isValidIpv6 = (ip: string) => {
        if (!ip || ip.length > 45 || !/^[0-9a-fA-F:]+$/.test(ip) || !ip.includes(':')) return false;
        if ((ip.match(/::/g) || []).length > 1) return false;
        const groups = ip.split(':').filter((g) => g.length > 0);
        return groups.length >= 1 && groups.length <= 8 && groups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g));
      };
      if (ipv6Mode === 'static') {
        const [v6Addr, v6Prefix] = staticIpv6Cidr.trim().split('/');
        const pNum = Number(v6Prefix);
        if (!v6Addr || !v6Prefix || !isValidIpv6(v6Addr) || !Number.isInteger(pNum) || pNum < 1 || pNum > 128) {
          setValidationError(t.errors.invalidIpv6Cidr);
          return;
        }
        if (staticIpv6Gateway.trim() && !isValidIpv6(staticIpv6Gateway.trim())) {
          setValidationError(t.errors.invalidIpv6Gw);
          return;
        }
        if (staticIpv6Dns.trim() && !isValidIpv6(staticIpv6Dns.trim())) {
          setValidationError(t.errors.invalidIpv6Dns);
          return;
        }
      }
    }

    if (step === 4) {
      if (scheduledPoolWipes.length > 0 && !confirmScheduledWipe) {
        setValidationError(t.errors.confirmScheduledWipe(scheduledPoolWipes.map((p) => p.name).join(', ')));
        return;
      }
      if (setupPoolNow) {
        if (!/^[a-zA-Z0-9_-]{2,32}$/.test(poolName.trim())) {
          setValidationError(t.errors.invalidPoolName);
          return;
        }
        if (selectedDisks.length === 0) {
          setValidationError(t.errors.selectOneDisk);
          return;
        }
        if ((poolRaid === 'raid0' || poolRaid === 'raid1' || poolRaid === 'mirror') && selectedDisks.length < 2) {
          setValidationError(t.errors.raidMinDisks(poolRaid.toUpperCase(), 2));
          return;
        }
        if ((poolRaid === 'raid1c3' || poolRaid === 'raid5' || poolRaid === 'raidz1') && selectedDisks.length < 3) {
          setValidationError(t.errors.raidMinDisks(poolRaid.toUpperCase(), 3));
          return;
        }
        if ((poolRaid === 'raid1c4' || poolRaid === 'raid6' || poolRaid === 'raidz2' || poolRaid === 'raid10') && selectedDisks.length < 4) {
          setValidationError(t.errors.raidMinDisks(poolRaid.toUpperCase(), 4));
          return;
        }
        if (poolFs === 'ZFS' && poolRaid === 'raid10' && selectedDisks.length % 2 !== 0) {
          setValidationError(t.errors.zfsRaid10Even);
          return;
        }
        if (poolRaid === 'raidz3' && selectedDisks.length < 5) {
          setValidationError(t.errors.zfsRaidz3Min5);
          return;
        }
      }
      if (createInitialShare && !/^[a-zA-Z0-9._-]{1,48}$/.test(shareName.trim())) {
        setValidationError(t.errors.invalidShareName);
        return;
      }
    }

    setStep((prev) => (prev < 5 ? ((prev + 1) as StepId) : prev));
  };

  const updateLog = (id: string, patch: Partial<ExecutionStepLog>) => {
    setExecLogs((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleApplyFirstRun = async () => {
    if (applying) return;
    setValidationError(null);
    setApplying(true);

    const cleanHost = hostname.trim().toLowerCase();
    const cleanShare = shareName.trim() || 'Daten';
    const cleanPool = poolName.trim() || 'tank';
    const firstActiveExistingPool =
      detectedExistingPools.find(
        (p) => poolDecisions[p.id] !== 'wipe' && (p.status === 'mounted' || poolDecisions[p.id] === 'import')
      ) || null;
    const sharePath = setupPoolNow
      ? `/mnt/${cleanPool}/${cleanShare.toLowerCase()}`
      : firstActiveExistingPool
      ? `${firstActiveExistingPool.mountpoint || `/mnt/${firstActiveExistingPool.name}`}/${cleanShare.toLowerCase()}`
      : `/srv/${cleanShare.toLowerCase()}`;

    const plan: ExecutionStepLog[] = [
      { id: 'auth', label: needsAdminClaim ? t.exec.authClaim : t.exec.authVerify, status: 'pending' },
      { id: 'host', label: t.exec.hostRegion(cleanHost, timezone), status: 'pending' },
      ...(netMode !== 'keep' || ipv6Mode !== 'keep'
        ? [
            {
              id: 'net',
              label: t.exec.network(netIface, netMode.toUpperCase(), ipv6Mode.toUpperCase()),
              status: 'pending' as const,
            },
          ]
        : []),
      ...(createFirstUser
        ? [{ id: 'user', label: t.exec.createUser(nasUsername.trim().toLowerCase()), status: 'pending' as const }]
        : []),
      ...scheduledPoolWipes.map((p) => ({
        id: `wipe-${p.id}`,
        label: t.exec.wipePool(p.name, p.fsType),
        status: 'pending' as const,
      })),
      ...scheduledPoolImports.map((p) => ({
        id: `import-${p.id}`,
        label: t.exec.importPool(p.name, p.fsType),
        status: 'pending' as const,
      })),
      ...(setupPoolNow
        ? [{ id: 'pool', label: t.exec.createPool(cleanPool, poolFs), status: 'pending' as const }]
        : []),
      ...(createInitialShare
        ? [{ id: 'share', label: t.exec.createShare(cleanShare, sharePath), status: 'pending' as const }]
        : []),
      { id: 'services', label: t.exec.services, status: 'pending' },
      { id: 'finish', label: t.exec.finish, status: 'pending' },
    ];
    setExecLogs(plan);

    let activeToken = adminToken;

    try {
      // 1. Auth setup (dedicated sudoers Web-User + 2nd password) or login
      updateLog('auth', { status: 'running' });
      if (isLive) {
        const effectiveSudoPassword = useSeparateSudoPass ? sudoPass : adminPass;
        if (needsAdminClaim) {
          const claimed = await setupAdminPassword({
            username: webUsername.trim().toLowerCase(),
            passcode: adminPass,
            sudoPassword: effectiveSudoPassword,
            rootContext: sessionRootContext,
          });
          activeToken = claimed.token;
          onAuthenticated(claimed.token, claimed);
          updateLog('auth', {
            status: 'done',
            detail: t.exec.detailWebUserCreated(
              claimed.webUser || webUsername.trim().toLowerCase(),
              sessionRootContext
            ),
          });
        } else if (needsAdminLogin) {
          const logged = await loginAdmin({
            username: webUsername.trim().toLowerCase() || undefined,
            passcode: adminPass,
            rootContext: sessionRootContext,
            sudoPassword: sessionRootContext ? effectiveSudoPassword : undefined,
          });
          activeToken = logged.token;
          onAuthenticated(logged.token, logged);
          updateLog('auth', {
            status: 'done',
            detail: t.exec.detailAuthenticated(logged.sessionUser || webUsername, Boolean(logged.rootContext)),
          });
        } else {
          updateLog('auth', { status: 'done', detail: t.exec.detailExistingSession });
        }
      } else {
        await new Promise((r) => window.setTimeout(r, 220));
        const cleanWeb = webUsername.trim().toLowerCase() || 'nasadmin';
        onAuthenticated('preview-session', {
          webUser: cleanWeb,
          hasSudoPassword: true,
          sessionUser: cleanWeb,
          rootContext: sessionRootContext,
        });
        updateLog('auth', {
          status: 'done',
          detail: t.exec.detailPreviewUser(cleanWeb, sessionRootContext),
        });
      }

      // 2. Hostname & Locale/Timezone/Keymap
      updateLog('host', { status: 'running' });
      if (isLive) {
        try {
          await executeHostAction(activeToken, 'set_hostname', { hostname: cleanHost });
          await executeHostAction(activeToken, 'set_locale_timezone', { timezone, keymap, locale });
          updateLog('host', { status: 'done', detail: `${cleanHost} · ${locale} · ${timezone} · ${keymap}` });
        } catch (err) {
          updateLog('host', {
            status: 'warn',
            detail: err instanceof Error ? err.message : t.exec.detailPartial,
          });
        }
      } else {
        await new Promise((r) => window.setTimeout(r, 180));
        updateLog('host', { status: 'done', detail: `${cleanHost} · ${locale} · ${timezone} · ${keymap}` });
      }

      // 3. Network (optional IPv4 / IPv6)
      if (netMode !== 'keep' || ipv6Mode !== 'keep') {
        updateLog('net', { status: 'running' });
        if (isLive) {
          try {
            await executeHostAction(activeToken, 'apply_networkd_config', {
              iface: netIface,
              mode: netMode,
              ipv4Cidr: netMode === 'static' ? staticCidr.trim() : '',
              gateway: netMode === 'static' ? staticGateway.trim() : '',
              dns: netMode === 'static' ? staticDns.trim() || '1.1.1.1' : '',
              ipv6Mode,
              ipv6Cidr: ipv6Mode === 'static' ? staticIpv6Cidr.trim() : '',
              ipv6Gateway: ipv6Mode === 'static' ? staticIpv6Gateway.trim() : '',
              ipv6Dns: ipv6Mode === 'static' ? staticIpv6Dns.trim() : '',
            });
            updateLog('net', { status: 'done', detail: t.exec.detailNetWritten(netIface) });
          } catch (err) {
            updateLog('net', {
              status: 'warn',
              detail: err instanceof Error ? err.message : t.exec.detailNetFailed,
            });
          }
        } else {
          await new Promise((r) => window.setTimeout(r, 150));
          updateLog('net', {
            status: 'done',
            detail: `${netIface}: IPv4 ${netMode === 'static' ? staticCidr : netMode.toUpperCase()} · IPv6 ${
              ipv6Mode === 'static' ? staticIpv6Cidr : ipv6Mode.toUpperCase()
            }`,
          });
        }
      }

      // 4. Optional first NAS user
      let createdUserObj: NasUser | undefined;
      if (createFirstUser) {
        updateLog('user', { status: 'running' });
        const uname = nasUsername.trim().toLowerCase();
        const userFullName = nasFullName.trim() || uname;
        const nextUser: NasUser = {
          id: `usr-fr-${Date.now()}`,
          username: uname,
          fullName: userFullName,
          uid: 1001,
          primaryGroup: 'nasusers',
          groups: ['nasusers', 'sambashare'],
          source: 'Lokal',
          smbEnabled: true,
          sftpChroot: false,
          webGuiRole: 'Operator',
          sshKeyConfigured: false,
          active: true,
        };
        createdUserObj = nextUser;
        if (isLive) {
          try {
            await executeHostAction(activeToken, 'create_user', {
              username: uname,
              fullName: nextUser.fullName,
            });
            if (nasUserSmbPass.length >= 6) {
              await executeHostAction(activeToken, 'set_smb_password', {
                username: uname,
                password: nasUserSmbPass,
              });
            }
            updateLog('user', { status: 'done', detail: t.exec.detailUserCreated(uname) });
          } catch (err) {
            updateLog('user', {
              status: 'warn',
              detail: err instanceof Error ? err.message : t.exec.detailUserExists,
            });
          }
        } else {
          await new Promise((r) => window.setTimeout(r, 150));
          updateLog('user', { status: 'done', detail: t.exec.detailPreviewCreated(uname) });
        }
      }

      // 4b. Scheduled existing pool wipes
      for (const p of scheduledPoolWipes) {
        const logId = `wipe-${p.id}`;
        updateLog(logId, { status: 'running' });
        if (isLive) {
          try {
            const res = await executeHostAction(activeToken, 'wipe_existing_pool', {
              fsType: p.fsType,
              name: p.name,
              uuid: p.uuid,
              mountpoint: p.mountpoint || '',
              devices: p.devices,
              confirmText: 'WIPE',
            });
            updateLog(logId, { status: 'done', detail: res.message || p.devices.join(', ') });
          } catch (err) {
            updateLog(logId, {
              status: 'warn',
              detail: err instanceof Error ? err.message : t.errors.wipeFailed(p.name),
            });
          }
        } else {
          await new Promise((r) => window.setTimeout(r, 150));
          updateLog(logId, { status: 'done', detail: t.exec.poolWipedPreview(p.name, p.devices.join(', ')) });
        }
      }

      // 4c. Scheduled existing pool imports
      for (const p of scheduledPoolImports) {
        const logId = `import-${p.id}`;
        updateLog(logId, { status: 'running' });
        if (isLive) {
          try {
            const res = await executeHostAction(activeToken, 'import_existing_pool', {
              fsType: p.fsType,
              name: p.name,
              uuid: p.uuid,
              devices: p.devices,
            });
            updateLog(logId, {
              status: 'done',
              detail: res.message || t.exec.detailPoolMounted(p.name),
            });
          } catch (err) {
            updateLog(logId, {
              status: 'warn',
              detail: err instanceof Error ? err.message : t.errors.importFailed(p.name),
            });
          }
        } else {
          await new Promise((r) => window.setTimeout(r, 150));
          updateLog(logId, { status: 'done', detail: t.exec.poolImportedPreview(p.name) });
        }
      }

      // 5. Optional storage pool
      let createdPoolObj: StoragePool | undefined;
      if (setupPoolNow) {
        updateLog('pool', { status: 'running' });
        createdPoolObj = {
          id: `pool-fr-${Date.now()}`,
          name: cleanPool,
          fsType: poolFs,
          topology:
            poolFs === 'ZFS'
              ? poolRaid === 'mirror'
                ? 'Mirror'
                : poolRaid === 'single'
                ? 'Stripe'
                : poolRaid.toUpperCase()
              : poolFs === 'XFS' && poolRaid !== 'single'
              ? `mdadm ${poolRaid.toUpperCase()}`
              : poolRaid.toUpperCase(),
          mountpoint: `/mnt/${cleanPool}`,
          status: 'ONLINE',
          totalGb: Math.max(100, usablePoolGb || 1000),
          usedGb: 1,
          compression: poolFs === 'ZFS' ? 'lz4' : 'zstd',
          dedup: false,
          atime: false,
          devices: selectedDisks,
          lastScrub: 'Neu erstellt',
          readIops: 0,
          writeIops: 0,
          mountOptions: poolFs === 'Btrfs' ? 'noatime,space_cache=v2,compress=zstd:3' : 'defaults,noatime',
        };
        if (isLive) {
          try {
            await executeHostAction(activeToken, 'create_pool', {
              name: cleanPool,
              fsType: poolFs,
              raidProfile: poolRaid,
              devices: selectedDisks,
            });
            updateLog('pool', { status: 'done', detail: t.exec.detailPoolMounted(cleanPool) });
          } catch (err) {
            updateLog('pool', {
              status: 'warn',
              detail: err instanceof Error ? err.message : t.exec.detailPoolSkipped,
            });
          }
        } else {
          await new Promise((r) => window.setTimeout(r, 180));
          updateLog('pool', { status: 'done', detail: t.exec.detailPoolCreatedPreview(poolFs, cleanPool) });
        }
      }

      // 6. Optional initial SMB Share
      let createdShareObj: SmbShare | undefined;
      if (createInitialShare) {
        updateLog('share', { status: 'running' });
        const nextShare: SmbShare = {
          id: `smb-fr-${Date.now()}`,
          name: cleanShare,
          path: sharePath,
          comment: 'ArctisOS First-Run Share',
          enabled: true,
          readonly: false,
          browseable: true,
          guestOk: false,
          encryption: 'desired',
          recycleBin: true,
          shadowCopies: true,
          timeMachine: false,
          multichannelOverride: false,
          validUsers: createFirstUser ? [nasUsername.trim().toLowerCase()] : ['@nasusers'],
          activeClients: 0,
        };
        createdShareObj = nextShare;
        if (isLive) {
          try {
            await executeHostAction(activeToken, 'create_smb_share', {
              name: cleanShare,
              path: sharePath,
              comment: nextShare.comment,
              readonly: false,
              guestOk: false,
            });
            updateLog('share', { status: 'done', detail: `[${cleanShare}] → ${sharePath}` });
          } catch (err) {
            updateLog('share', {
              status: 'warn',
              detail: err instanceof Error ? err.message : t.exec.detailShareSkipped,
            });
          }
        } else {
          await new Promise((r) => window.setTimeout(r, 150));
          updateLog('share', { status: 'done', detail: `[${cleanShare}] → ${sharePath}` });
        }
      }

      // 7. Start enabled core services
      updateLog('services', { status: 'running' });
      const chosenUnits: string[] = [];
      if (svcSmb) chosenUnits.push('smb');
      if (svcNfs) chosenUnits.push('nfs-server');
      if (svcDocker) chosenUnits.push('docker');
      if (svcSsh) chosenUnits.push('sshd');

      if (isLive && chosenUnits.length > 0) {
        let okCount = 0;
        for (const unit of chosenUnits) {
          try {
            await executeHostAction(activeToken, 'service_action', { service: unit, subAction: 'start' });
            okCount += 1;
          } catch {
            // Optional unit might not be installed on minimal image
          }
        }
        updateLog('services', {
          status: okCount === chosenUnits.length ? 'done' : 'warn',
          detail: t.exec.detailServicesStarted(okCount, chosenUnits.length, chosenUnits.join(', ')),
        });
      } else {
        await new Promise((r) => window.setTimeout(r, 150));
        updateLog('services', {
          status: 'done',
          detail: chosenUnits.length > 0 ? chosenUnits.join(', ') : t.exec.detailNoExtraServices,
        });
      }

      // 8. Persist First-Run completion
      updateLog('finish', { status: 'running' });
      if (isLive) {
        await completeHostFirstRun(activeToken, {
          hostname: cleanHost,
          locale,
          timezone,
          keymap,
          createdPool: setupPoolNow ? cleanPool : null,
          createdShare: createInitialShare ? cleanShare : null,
        });
      }
      updateLog('finish', {
        status: 'done',
        detail: isLive ? t.exec.detailSavedLive : t.exec.detailSavedPreview,
      });

      setFinalPayload({
        hostname: cleanHost,
        locale,
        timezone,
        keymap,
        createdUser: createdUserObj,
        createdPool: createdPoolObj,
        createdShare: createdShareObj,
        adminToken: activeToken,
      });
      setFinished(true);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : t.errors.setupFailed);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="notranslate fixed inset-0 z-[70] bg-[#ECF1F7] dark:bg-[#04070D] text-slate-900 dark:text-slate-100 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-xl bg-white dark:bg-[#0B111C] border border-slate-300/90 dark:border-[#1E324B] shadow-2xl overflow-hidden flex flex-col min-h-[640px] max-h-[93vh]">
        {/* Top ArctisOS Accent Strip (Subiquity-inspired, Arctis Ice-Blue instead of Ubuntu Orange) */}
        <div className="h-1 w-full bg-gradient-to-r from-[#004E8C] via-[#0078D4] to-[#4CC2FF]" />

        {/* Ubuntu-Server (Subiquity) Style Top Command Banner in ArctisOS Colors */}
        <header className="px-5 py-3.5 bg-[#0A2540] dark:bg-[#0E1828] border-b border-[#0078D4]/30 dark:border-[#1E324B] text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <Terminal className="w-4 h-4 text-[#4CC2FF]" />
              <ArctisLogo className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-mono font-semibold tracking-tight text-white">
                  ArctisOS Server Installer
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-sm font-mono font-semibold text-[#4CC2FF] truncate">
                  {stepsList[step - 1].title}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-300/80 truncate mt-0.5">
                {t.stepCounter(step, stepsList.length)} · {stepsList[step - 1].subtitle} · v{ARCTIS_CURRENT_VERSION} ({ARCTIS_LATEST_RELEASE.codename})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Persistent compact language switcher in header across all steps */}
            <div className="hidden sm:flex items-center rounded-md border border-white/15 bg-black/25 p-0.5">
              {(['de', 'en'] as AppLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleSelectUiLanguage(code)}
                  className={`px-2 py-1 text-[11px] font-mono font-semibold rounded transition-colors ${
                    lang === code
                      ? 'bg-[#0078D4] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {getLanguageMeta(code).code}
                </button>
              ))}
              {!isCurrentLangVerified && (
                <span className="px-2 py-1 text-[11px] font-mono font-semibold rounded bg-[#0078D4] text-white">
                  {activeLangMeta.code}
                </span>
              )}
            </div>

            {canDismiss && !applying && !finished && (
              <button
                type="button"
                onClick={onSkip}
                className="text-xs font-mono text-slate-300 hover:text-white inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-white/10 transition-colors"
                aria-label={t.close}
              >
                <span className="hidden sm:inline">{t.skip}</span>
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {/* Horizontal Subiquity Step Progress Bar (ArctisOS Ice-Blue active indicator) */}
        <nav
          aria-label={t.stepsNavAria}
          className="px-5 py-2.5 bg-slate-100 dark:bg-[#080E18] border-b border-slate-200 dark:border-[#1B2C42] flex items-center gap-1.5 sm:gap-2 overflow-x-auto"
        >
          {stepsList.map((s) => {
            const isActive = step === s.id;
            const isDone = step > s.id || finished;
            return (
              <button
                key={s.id}
                type="button"
                disabled={applying || finished || s.id > step}
                onClick={() => s.id < step && setStep(s.id)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md font-mono text-xs transition-colors whitespace-nowrap shrink-0 border ${
                  isActive
                    ? 'bg-[#0067C0]/10 dark:bg-[#0078D4]/20 border-[#0067C0] dark:border-[#4CC2FF] text-[#005A9E] dark:text-[#4CC2FF] font-semibold'
                    : isDone
                    ? 'border-transparent text-emerald-700 dark:text-emerald-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.05] cursor-pointer'
                    : 'border-transparent text-slate-400 dark:text-slate-500 cursor-default'
                }`}
              >
                {isDone ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                ) : (
                  <span className="tabular-nums">{s.id}.</span>
                )}
                <span>{s.title}</span>
              </button>
            );
          })}
        </nav>

        {/* Scrollable Subiquity Content Surface */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-[#F8FAFC] dark:bg-[#0B111C] space-y-5">
            {validationError && (
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {/* STEP 1: LANGUAGE, INPUT SCHEMES, TIMEZONE, APPEARANCE & HARDWARE */}
            {step === 1 && (
              <div className="space-y-4">
                {isLive && firstRunStatus?.freshInstallPending && (
                  <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 text-xs text-slate-800 dark:text-slate-100">
                    <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">
                        Erstinstallation erkannt (v{firstRunStatus.installedVersion || firstRunStatus.apiVersion} · Base {firstRunStatus.baseVersion || '2.71'}):
                      </span>{' '}
                      Der First-Run Assistant wurde automatisch gestartet, um Admin-Zugang, Sprache, Netzwerk und Speicherpools sicher einzurichten.
                    </div>
                  </div>
                )}
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {t.step1.heading}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {t.step1.intro}
                  </p>
                </div>

                {/* 1. Interface Language (All Arch Linux Languages) & Keyboard Layout Autocomplete */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Languages className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {t.step1.uiLangHeading} ({uiLanguageOptions.length} Arch-Linux-Sprachen)
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t.step1.uiLangSub}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(['de', 'en'] as AppLanguage[]).map((code) => {
                        const active = lang === code;
                        const meta = getLanguageMeta(code);
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => handleSelectUiLanguage(code)}
                            className={`px-2.5 py-1 text-[11px] font-mono font-semibold rounded-md border transition-colors ${
                              active
                                ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#0078D4]/20 text-slate-900 dark:text-white'
                                : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/[0.2]'
                            }`}
                          >
                            {meta.nativeName} ({meta.code})
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Primary Autocomplete Pair: Arch WebUI Language + Keyboard Layout */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        WebUI-Sprache — Alle Arch-Linux-Sprachen ({uiLanguageOptions.length})
                      </label>
                      <AutocompleteSelect
                        value={lang}
                        onChange={handleSelectUiLanguage}
                        options={uiLanguageOptions}
                        placeholder="Sprache suchen (Deutsch, English, Polski, Español, 日本語, العربية...)"
                        ariaLabel="WebUI-Sprache wählen (alle Arch-Linux-Sprachen)"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {t.step1.keymapLabel(keymapOptions.length)}
                      </label>
                      <AutocompleteSelect
                        value={keymap}
                        onChange={setKeymap}
                        options={keymapOptions}
                        placeholder={t.step1.keymapPlaceholder}
                        ariaLabel={t.step1.keymapAria}
                        allowCustomValue
                      />
                    </div>
                  </div>

                  {/* Explicit Verification Notice: ONLY German & English are manually verified & not machine-translated */}
                  <div
                    className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-[11px] leading-relaxed ${
                      isCurrentLangVerified
                        ? 'bg-white dark:bg-[#141414] border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        isCurrentLangVerified ? 'text-[#0067C0] dark:text-[#4CC2FF]' : 'text-amber-500'
                      }`}
                    />
                    <div className="space-y-0.5">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {isCurrentLangVerified
                          ? `Aktiv: ${activeLangMeta.nativeName} (${activeLangMeta.code}) — manuell verifiziert`
                          : `Aktiv: ${activeLangMeta.nativeName} (${activeLangMeta.code}) — automatisch übersetzt`}
                      </div>
                      <div>{getMachineTranslationNotice(lang)}</div>
                    </div>
                  </div>
                </div>

                {/* 2. System POSIX Locale & World Timezone */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-3 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <Keyboard className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    {t.step1.localeInputHeading}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t.step1.localeLabel(languageOptions.length)}
                      </label>
                      <AutocompleteSelect
                        value={locale}
                        onChange={handleSelectPosixLocale}
                        options={languageOptions}
                        placeholder={t.step1.localePlaceholder}
                        ariaLabel={t.step1.localeAria}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t.step1.timezoneLabel(timezoneOptions.length)}
                      </label>
                      <AutocompleteSelect
                        value={timezone}
                        onChange={setTimezone}
                        options={timezoneOptions}
                        placeholder={t.step1.timezonePlaceholder}
                        ariaLabel={t.step1.timezoneAria}
                      />
                    </div>
                  </div>

                  {selectedLocaleEntry &&
                    (keymap !== selectedLocaleEntry.defaultKeymap ||
                      timezone !== selectedLocaleEntry.defaultTimezone ||
                      appliedRecFlash) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08] text-[11px]">
                        <div className="text-slate-600 dark:text-slate-400">
                          {t.step1.recommendedFor(selectedLocaleEntry.nativeName)}{' '}
                          <span className="font-mono text-slate-900 dark:text-white">
                            {selectedLocaleEntry.defaultKeymap}
                          </span>{' '}
                          ·{' '}
                          <span className="font-mono text-slate-900 dark:text-white">
                            {selectedLocaleEntry.defaultTimezone}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleApplyRecommendedRegion}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#0067C0]/40 dark:border-[#4CC2FF]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 font-medium"
                        >
                          {appliedRecFlash ? (
                            <>
                              <Check className="w-3 h-3" />
                              {t.step1.recommendedApplied}
                            </>
                          ) : (
                            t.step1.applyRecommended
                          )}
                        </button>
                      </div>
                    )}
                </div>

                {/* 3. Theme Preference */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {t.step1.appearanceHeading}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.step1.appearanceSub}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => !darkMode && onToggleDarkMode()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        darkMode
                          ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white border-transparent'
                          : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      {t.step1.themeDark}
                    </button>
                    <button
                      type="button"
                      onClick={() => darkMode && onToggleDarkMode()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        !darkMode
                          ? 'bg-[#0067C0] text-white border-transparent'
                          : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      {t.step1.themeLight}
                    </button>
                  </div>
                </div>

                {/* 4. Compact Detected Hardware Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Cpu className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      {t.step1.hwCpuRam}
                    </div>
                    <div className="mt-1 text-xs font-mono font-semibold text-slate-900 dark:text-white truncate">
                      {liveInventory?.cpu.model || 'Arch Linux NAS Host'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5 truncate">
                      {liveInventory
                        ? t.step1.hwCoresRam(liveInventory.cpu.cores, liveInventory.memory.totalGb)
                        : t.step1.hwPreviewCpu}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <HardDrive className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      {t.step1.hwDrives}
                    </div>
                    <div className="mt-1 text-xs font-mono font-semibold text-slate-900 dark:text-white tabular-nums truncate">
                      {t.step1.hwDrivesCount(state.disks.length, effectiveEligibleDisks.length)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                      {detectedExistingPools.length > 0
                        ? t.step1.hwExistingPools(detectedExistingPools.length)
                        : t.step1.hwActivePools(state.pools.length)}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Network className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      {t.step1.hwNetwork}
                    </div>
                    <div className="mt-1 text-xs font-mono font-semibold text-slate-900 dark:text-white truncate">
                      {primaryNic} · {firstRunStatus?.primaryIp || state.networkInterfaces[0]?.ipv4 || 'DHCP'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                      {firstRunStatus?.primaryIpv6
                        ? `IPv6: ${firstRunStatus.primaryIpv6}`
                        : t.step1.hwIfacesDetected(state.networkInterfaces.length)}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      {t.step1.hwSecurity}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {needsAdminClaim
                        ? t.step1.hwSecUnset
                        : isLive
                        ? t.step1.hwSecConfigured
                        : t.step1.hwSecPreview}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {t.step1.hwSecSub}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: ADMIN PASSWORD & OPTIONAL FIRST USER */}
            {step === 2 && (
              <div className="space-y-5">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-4">
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {needsAdminClaim
                          ? t.step2.claimTitle
                          : needsAdminLogin
                          ? t.step2.loginTitle
                          : isLive
                          ? t.step2.activeTitle(authStatus?.sessionUser || authStatus?.webUser || 'admin')
                          : t.step2.previewTitle}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {needsAdminClaim
                          ? t.step2.claimSub
                          : needsAdminLogin
                          ? t.step2.loginSub
                          : t.step2.defaultSub}
                      </div>
                    </div>
                  </div>

                  {(!isLive || needsAdminClaim || needsAdminLogin) ? (
                    <div className="space-y-3 text-xs">
                      {/* Web-Username */}
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          {t.step2.webUserLabel}
                        </label>
                        <input
                          type="text"
                          value={webUsername}
                          onChange={(e) => setWebUsername(e.target.value)}
                          placeholder={t.step2.webUserPlaceholder}
                          autoComplete="username"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>

                      {/* 1st Password: WebUI Login */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className={needsAdminLogin ? 'sm:col-span-2' : ''}>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {needsAdminLogin ? t.step2.pw1LoginLabel : t.step2.pw1NewLabel}
                          </label>
                          <div className="relative">
                            <input
                              type={showPass ? 'text' : 'password'}
                              value={adminPass}
                              onChange={(e) => setAdminPass(e.target.value)}
                              placeholder={t.step2.pw1Placeholder}
                              autoComplete={needsAdminLogin ? 'current-password' : 'new-password'}
                              className="w-full px-3 py-2 pr-9 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPass((v) => !v)}
                              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              aria-label={t.step2.showPasswordsAria}
                            >
                              {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                          {!needsAdminLogin && (
                            <div className="mt-2 space-y-1">
                              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                                <div
                                  className={`h-full transition-all ${strength.color}`}
                                  style={{ width: `${(strength.score / 4) * 100}%` }}
                                />
                              </div>
                              <div className="text-[11px] text-slate-500">{strength.label}</div>
                            </div>
                          )}
                        </div>

                        {!needsAdminLogin && (
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              {t.step2.pw1RepeatLabel}
                            </label>
                            <input
                              type={showPass ? 'text' : 'password'}
                              value={adminPassConfirm}
                              onChange={(e) => setAdminPassConfirm(e.target.value)}
                              placeholder={t.step2.pw1RepeatPlaceholder}
                              autoComplete="new-password"
                              className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                            />
                          </div>
                        )}
                      </div>

                      {/* Checkbox: Default Root-Context (sudo -i) with Same Password */}
                      <label className="flex items-start gap-2.5 p-3 rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sessionRootContext}
                          onChange={(e) => setSessionRootContext(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-[#0067C0] dark:accent-[#4CC2FF] shrink-0"
                        />
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {t.step2.rootContextTitle}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {t.step2.rootContextSub}
                          </div>
                        </div>
                      </label>

                      {/* Optional toggle for separate 2nd sudo password (off by default — same password used for sudo -i) */}
                      {sessionRootContext && (
                        <div className="space-y-2.5">
                          <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={useSeparateSudoPass}
                              onChange={(e) => setUseSeparateSudoPass(e.target.checked)}
                              className="w-3.5 h-3.5 accent-[#0067C0] dark:accent-[#4CC2FF]"
                            />
                            <span>Abweichendes 2. Sudo-Passwort verwenden (optional · Standard: selbes Passwort)</span>
                          </label>

                          {useSeparateSudoPass && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className={needsAdminLogin ? 'sm:col-span-2' : ''}>
                                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                                  {needsAdminLogin ? t.step2.pw2LoginLabel : t.step2.pw2NewLabel}
                                </label>
                                <input
                                  type={showPass ? 'text' : 'password'}
                                  value={sudoPass}
                                  onChange={(e) => setSudoPass(e.target.value)}
                                  placeholder={t.step2.pw2Placeholder}
                                  autoComplete={needsAdminLogin ? 'current-password' : 'new-password'}
                                  className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                                />
                              </div>

                              {!needsAdminLogin && (
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                                    {t.step2.pw2RepeatLabel}
                                  </label>
                                  <input
                                    type={showPass ? 'text' : 'password'}
                                    value={sudoPassConfirm}
                                    onChange={(e) => setSudoPassConfirm(e.target.value)}
                                    placeholder={t.step2.pw2RepeatPlaceholder}
                                    autoComplete="new-password"
                                    className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="w-4 h-4" />
                      {t.step2.alreadyAuth(
                        authStatus?.sessionUser || authStatus?.webUser || 'Administrator',
                        Boolean(authStatus?.rootContext)
                      )}
                    </div>
                  )}
                </div>

                {/* Optional First NAS User */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-3 text-xs">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <UserPlus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {t.step2.firstUserToggleTitle}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {t.step2.firstUserToggleSub}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={createFirstUser}
                      onChange={(e) => setCreateFirstUser(e.target.checked)}
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                  </label>

                  {createFirstUser && (
                    <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step2.usernameLabel}
                        </label>
                        <input
                          type="text"
                          value={nasUsername}
                          onChange={(e) => setNasUsername(e.target.value)}
                          placeholder={t.step2.usernamePlaceholder}
                          className="w-full px-3 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step2.fullNameLabel}
                        </label>
                        <input
                          type="text"
                          value={nasFullName}
                          onChange={(e) => setNasFullName(e.target.value)}
                          placeholder={t.step2.fullNamePlaceholder}
                          className="w-full px-3 py-1.5 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step2.smbPassLabel}
                        </label>
                        <input
                          type="password"
                          value={nasUserSmbPass}
                          onChange={(e) => setNasUserSmbPass(e.target.value)}
                          placeholder={t.step2.smbPassPlaceholder}
                          autoComplete="new-password"
                          className="w-full px-3 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 3: HOSTNAME & NETWORK */}
            {step === 3 && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    {t.step3.identityHeading}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t.step3.hostnameLabel}
                      </label>
                      <input
                        type="text"
                        value={hostname}
                        onChange={(e) => setHostname(e.target.value)}
                        placeholder="arctis-nas-01"
                        className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                      />
                      <div className="text-[11px] text-slate-500 mt-1">{t.step3.hostnameHint}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.1] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500">{t.step3.regionSummaryLabel}</div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                          {locale} · {keymap} · {timezone}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="shrink-0 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                      >
                        {t.step3.changeRegionBtn}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                    {t.step3.networkHeading}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t.step3.ifaceLabel}
                      </label>
                      <select
                        value={netIface}
                        onChange={(e) => setNetIface(e.target.value)}
                        className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                      >
                        {(state.networkInterfaces.length > 0
                          ? state.networkInterfaces.map((n) => n.name)
                          : [primaryNic]
                        ).map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t.step3.ipv4ModeLabel}
                      </label>
                      <select
                        value={netMode}
                        onChange={(e) => setNetMode(e.target.value as 'keep' | 'dhcp' | 'static')}
                        className="w-full px-3 py-2 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                      >
                        <option value="keep">{t.step3.keepUnchanged}</option>
                        <option value="dhcp">{t.step3.dhcpv4Auto}</option>
                        <option value="static">{t.step3.staticIpv4}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t.step3.ipv6ModeLabel}
                      </label>
                      <select
                        value={ipv6Mode}
                        onChange={(e) =>
                          setIpv6Mode(e.target.value as 'keep' | 'slaac' | 'dhcpv6' | 'static' | 'disabled')
                        }
                        className="w-full px-3 py-2 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                      >
                        <option value="keep">{t.step3.keepUnchanged}</option>
                        <option value="slaac">{t.step3.slaacOption}</option>
                        <option value="dhcpv6">{t.step3.dhcpv6Option}</option>
                        <option value="static">{t.step3.staticIpv6}</option>
                        <option value="disabled">{t.step3.disableIpv6}</option>
                      </select>
                    </div>
                  </div>

                  {netMode === 'static' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step3.ipv4CidrLabel}
                        </label>
                        <input
                          type="text"
                          value={staticCidr}
                          onChange={(e) => setStaticCidr(e.target.value)}
                          placeholder="192.168.10.50/24"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step3.ipv4GwLabel}
                        </label>
                        <input
                          type="text"
                          value={staticGateway}
                          onChange={(e) => setStaticGateway(e.target.value)}
                          placeholder="192.168.10.1"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step3.ipv4DnsLabel}
                        </label>
                        <input
                          type="text"
                          value={staticDns}
                          onChange={(e) => setStaticDns(e.target.value)}
                          placeholder="1.1.1.1"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  {ipv6Mode === 'static' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-slate-200/70 dark:border-white/[0.08]">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step3.ipv6CidrLabel}
                        </label>
                        <input
                          type="text"
                          value={staticIpv6Cidr}
                          onChange={(e) => setStaticIpv6Cidr(e.target.value)}
                          placeholder="fd00::10/64"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step3.ipv6GwLabel}
                        </label>
                        <input
                          type="text"
                          value={staticIpv6Gateway}
                          onChange={(e) => setStaticIpv6Gateway(e.target.value)}
                          placeholder={t.step3.ipv6GwPlaceholder}
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t.step3.ipv6DnsLabel}
                        </label>
                        <input
                          type="text"
                          value={staticIpv6Dns}
                          onChange={(e) => setStaticIpv6Dns(e.target.value)}
                          placeholder="2606:4700:4700::1111"
                          className="w-full px-3 py-2 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4: STORAGE POOL, FIRST SHARE & SERVICES */}
            {step === 4 && (
              <div className="space-y-4 text-xs">
                {/* Existing Pools Detection: Import or Wipe */}
                {detectedExistingPools.length > 0 && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-amber-500/35 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Database className="w-4 h-4 text-amber-500 shrink-0" />
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {t.step4.existingPoolsHeading(detectedExistingPools.length)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t.step4.existingPoolsSub}
                          </div>
                        </div>
                      </div>
                    </div>

                    {poolFeedback && (
                      <div
                        className={`px-3 py-2 rounded-lg text-[11px] flex items-center gap-2 ${
                          poolFeedback.type === 'ok'
                            ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {poolFeedback.type === 'ok' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{poolFeedback.text}</span>
                      </div>
                    )}

                    <div className="space-y-2.5">
                      {detectedExistingPools.map((pool) => {
                        const decision = poolDecisions[pool.id] ?? 'keep';
                        const isBusy = poolBusyId === pool.id;
                        const isConfirmingWipe = confirmWipePoolId === pool.id;
                        const canImport = pool.status === 'unmounted' && pool.fsType !== 'MD-RAID';
                        return (
                          <div
                            key={pool.id}
                            className="p-3 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                    {pool.name}
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                    {pool.fsType}
                                  </span>
                                  <span
                                    className={`text-[10px] font-mono font-semibold ${
                                      pool.status === 'mounted'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                    }`}
                                  >
                                    {pool.status === 'mounted'
                                      ? t.step4.mountedLabel(pool.mountpoint || '')
                                      : t.step4.unmountedImportable}
                                  </span>
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                                  {pool.devices.join(', ') || t.step4.devicesDetected} ·{' '}
                                  {pool.totalGb >= 1000
                                    ? `${(pool.totalGb / 1000).toFixed(2)} TB`
                                    : `${pool.totalGb} GB`}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 flex-wrap">
                                <select
                                  value={decision}
                                  disabled={isBusy}
                                  onChange={(e) =>
                                    setPoolDecisions((prev) => ({
                                      ...prev,
                                      [pool.id]: e.target.value as 'keep' | 'import' | 'wipe',
                                    }))
                                  }
                                  aria-label={t.step4.actionForPoolAria(pool.name)}
                                  className="px-2.5 py-1.5 text-[11px] bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                                >
                                  <option value="keep">
                                    {pool.status === 'mounted'
                                      ? t.step4.actionKeepMounted
                                      : t.step4.actionKeepUnmounted}
                                  </option>
                                  {canImport && <option value="import">{t.step4.actionImportOnApply}</option>}
                                  <option value="wipe">{t.step4.actionWipeOnApply}</option>
                                </select>

                                {canImport && (
                                  <button
                                    type="button"
                                    disabled={Boolean(poolBusyId)}
                                    onClick={() => void handleImmediateImportPool(pool)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50"
                                  >
                                    {isBusy ? (
                                      <RefreshCw className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Download className="w-3 h-3" />
                                    )}
                                    {t.step4.importNowBtn}
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={Boolean(poolBusyId)}
                                  onClick={() => {
                                    setConfirmWipePoolId(isConfirmingWipe ? null : pool.id);
                                    setConfirmWipeInput('');
                                    setPoolFeedback(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  {t.step4.wipeNowBtn}
                                </button>
                              </div>
                            </div>

                            {isConfirmingWipe && (
                              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-2">
                                <div className="text-[11px] text-rose-700 dark:text-rose-300">
                                  {t.step4.wipeWarnPrefix}{' '}
                                  <span className="font-mono font-semibold">{pool.devices.join(', ')}</span>{' '}
                                  {t.step4.wipeWarnSuffix}
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={confirmWipeInput}
                                    onChange={(e) => setConfirmWipeInput(e.target.value)}
                                    placeholder="WIPE"
                                    className="w-24 px-2 py-1 text-[11px] font-mono bg-white dark:bg-[#141414] border border-rose-500/40 rounded"
                                  />
                                  <button
                                    type="button"
                                    disabled={isBusy || confirmWipeInput.trim().toUpperCase() !== 'WIPE'}
                                    onClick={() => void handleImmediateWipePool(pool)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50"
                                  >
                                    {isBusy && <RefreshCw className="w-3 h-3 animate-spin" />}
                                    {t.step4.wipeConfirmBtn}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {scheduledPoolWipes.length > 0 && (
                      <label className="flex items-center gap-2 pt-1 text-[11px] text-rose-700 dark:text-rose-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmScheduledWipe}
                          onChange={(e) => setConfirmScheduledWipe(e.target.checked)}
                          className="accent-rose-600"
                        />
                        <span>
                          {t.step4.scheduledWipeConfirm(scheduledPoolWipes.map((p) => p.name).join(', '))}
                        </span>
                      </label>
                    )}
                  </div>
                )}

                {/* Storage Pool Toggle */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {t.step4.createPoolTitle}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {effectiveEligibleDisks.length > 0
                            ? t.step4.freeDisksAvail(effectiveEligibleDisks.length)
                            : detectedExistingPools.length > 0
                            ? t.step4.allDisksInPools
                            : t.step4.noFreeDisks}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={setupPoolNow}
                      disabled={effectiveEligibleDisks.length === 0}
                      onChange={(e) => setSetupPoolNow(e.target.checked)}
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                  </label>

                  {setupPoolNow && (
                    <div className="pt-2 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            {t.step4.poolNameLabel}
                          </label>
                          <input
                            type="text"
                            value={poolName}
                            onChange={(e) => setPoolName(e.target.value)}
                            className="w-full px-3 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            {t.step4.fsLabel}
                          </label>
                          <select
                            value={poolFs}
                            onChange={(e) => {
                              const nextFs = e.target.value as 'Btrfs' | 'ZFS' | 'XFS';
                              setPoolFs(nextFs);
                              const freeCnt = effectiveEligibleDisks.length;
                              if (nextFs === 'ZFS') {
                                setPoolRaid(freeCnt >= 4 ? 'raidz2' : freeCnt >= 3 ? 'raidz1' : freeCnt >= 2 ? 'mirror' : 'single');
                              } else if (nextFs === 'XFS') {
                                setPoolRaid(freeCnt >= 4 ? 'raid6' : freeCnt >= 3 ? 'raid5' : freeCnt >= 2 ? 'raid1' : 'single');
                              } else {
                                setPoolRaid(freeCnt >= 4 ? 'raid10' : freeCnt >= 2 ? 'raid1' : 'single');
                              }
                            }}
                            className="w-full px-3 py-1.5 bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                          >
                            <option value="Btrfs">{t.step4.fsBtrfs}</option>
                            <option value="ZFS">{t.step4.fsZfs}</option>
                            <option value="XFS">{t.step4.fsXfs}</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            {t.step4.raidLabel}
                          </label>
                          <select
                            value={poolRaid}
                            onChange={(e) => setPoolRaid(e.target.value as FirstRunRaidProfile)}
                            className="w-full px-3 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                          >
                            {poolFs === 'Btrfs' && (
                              <>
                                <option value="single">{t.step4.raidOptions.btrfsSingle}</option>
                                <option value="raid0">{t.step4.raidOptions.btrfsRaid0}</option>
                                <option value="raid1">{t.step4.raidOptions.btrfsRaid1}</option>
                                <option value="raid1c3">{t.step4.raidOptions.btrfsRaid1c3}</option>
                                <option value="raid1c4">{t.step4.raidOptions.btrfsRaid1c4}</option>
                                <option value="raid10">{t.step4.raidOptions.btrfsRaid10}</option>
                                <option value="raid5">{t.step4.raidOptions.btrfsRaid5}</option>
                                <option value="raid6">{t.step4.raidOptions.btrfsRaid6}</option>
                              </>
                            )}
                            {poolFs === 'ZFS' && (
                              <>
                                <option value="single">{t.step4.raidOptions.zfsSingle}</option>
                                <option value="mirror">{t.step4.raidOptions.zfsMirror}</option>
                                <option value="raid10">{t.step4.raidOptions.zfsRaid10}</option>
                                <option value="raidz1">{t.step4.raidOptions.zfsRaidz1}</option>
                                <option value="raidz2">{t.step4.raidOptions.zfsRaidz2}</option>
                                <option value="raidz3">{t.step4.raidOptions.zfsRaidz3}</option>
                              </>
                            )}
                            {poolFs === 'XFS' && (
                              <>
                                <option value="single">{t.step4.raidOptions.xfsSingle}</option>
                                <option value="raid0">{t.step4.raidOptions.xfsRaid0}</option>
                                <option value="raid1">{t.step4.raidOptions.xfsRaid1}</option>
                                <option value="raid5">{t.step4.raidOptions.xfsRaid5}</option>
                                <option value="raid6">{t.step4.raidOptions.xfsRaid6}</option>
                                <option value="raid10">{t.step4.raidOptions.xfsRaid10}</option>
                              </>
                            )}
                          </select>
                        </div>
                      </div>

                      {poolFs === 'Btrfs' && (poolRaid === 'raid5' || poolRaid === 'raid6') && (
                        <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-700 dark:text-amber-300">
                          {t.step4.btrfsRaid56Note(poolRaid.toUpperCase())}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <div className="flex items-center gap-2">
                            <span>{t.step4.selectDisksLabel}</span>
                            {effectiveEligibleDisks.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const allFree = effectiveEligibleDisks.map((d) => d.devicePath);
                                  const allSelected = allFree.every((p) => selectedDisks.includes(p));
                                  setSelectedDisks(allSelected ? [] : allFree);
                                }}
                                className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/[0.14] text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06]"
                              >
                                {effectiveEligibleDisks.every((d) => selectedDisks.includes(d.devicePath))
                                  ? t.step4.deselectAll
                                  : t.step4.selectAllFree(effectiveEligibleDisks.length)}
                              </button>
                            )}
                          </div>
                          <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {t.step4.selectedUsable(selectedDisks.length, (usablePoolGb / 1000).toFixed(2))}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                          {nonBootDisks.map((d) => {
                            const isUsed =
                              isLive &&
                              Boolean(d.poolName && d.poolName !== 'Frei') &&
                              !localWipedDevices.includes(d.devicePath);
                            const disabled = isUsed;
                            const checked = selectedDisks.includes(d.devicePath);
                            return (
                              <label
                                key={d.id}
                                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
                                  disabled
                                    ? 'opacity-50 border-slate-200 dark:border-white/[0.06] cursor-not-allowed'
                                    : checked
                                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 cursor-pointer'
                                    : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141414] cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    disabled={disabled}
                                    checked={checked}
                                    onChange={() => toggleDiskSelection(d.devicePath)}
                                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                                      {d.devicePath}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate">{d.model}</div>
                                  </div>
                                </div>
                                <div className="text-right shrink-0 font-mono text-[11px] tabular-nums">
                                  <div>{d.capacityGb >= 1000 ? `${(d.capacityGb / 1000).toFixed(2)} TB` : `${d.capacityGb} GB`}</div>
                                  {isUsed && d.poolName && (
                                    <div className="text-[10px] text-slate-400">{d.poolName}</div>
                                  )}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* First Share & Services */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                        <FolderOpen className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                        {t.step4.firstShareTitle}
                      </span>
                      <input
                        type="checkbox"
                        checked={createInitialShare}
                        onChange={(e) => setCreateInitialShare(e.target.checked)}
                        className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                      />
                    </label>
                    {createInitialShare && (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={shareName}
                          onChange={(e) => setShareName(e.target.value)}
                          placeholder="Daten"
                          className="w-full px-3 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                        />
                        <div className="text-[11px] font-mono text-slate-500">
                          {t.step4.sharePathPrefix}{' '}
                          {setupPoolNow
                            ? `/mnt/${poolName.trim() || 'tank'}/${(shareName.trim() || 'daten').toLowerCase()}`
                            : `/srv/${(shareName.trim() || 'daten').toLowerCase()}`}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] space-y-2.5">
                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                      <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      {t.step4.coreServicesTitle}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      {[
                        { label: 'Samba (SMB3)', checked: svcSmb, set: setSvcSmb },
                        { label: 'NFSv4 Server', checked: svcNfs, set: setSvcNfs },
                        { label: 'Docker Engine', checked: svcDocker, set: setSvcDocker },
                        { label: 'OpenSSH', checked: svcSsh, set: setSvcSsh },
                      ].map((svc) => (
                        <label
                          key={svc.label}
                          className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300"
                        >
                          <input
                            type="checkbox"
                            checked={svc.checked}
                            onChange={(e) => svc.set(e.target.checked)}
                            className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                          />
                          <span>{svc.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 5: SUMMARY & LIVE EXECUTION */}
            {step === 5 && (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-200/70 dark:divide-white/[0.07]">
                  <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                    <span className="text-slate-500">{t.step5.summaryRegion}</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white text-right">
                      {hostname.trim().toLowerCase()} · {locale} · {keymap} · {timezone}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                    <span className="text-slate-500">{t.step5.summarySecurity}</span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 text-right">
                      {needsAdminClaim
                        ? t.step5.secWillSave
                        : isLive
                        ? t.step5.secAuthenticated
                        : t.step5.secPreview}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                    <span className="text-slate-500">{t.step5.summaryNetwork(netIface)}</span>
                    <span className="font-mono text-slate-900 dark:text-white text-right">
                      IPv4:{' '}
                      {netMode === 'keep'
                        ? t.step5.unchanged
                        : netMode === 'dhcp'
                        ? 'DHCP'
                        : `${staticCidr} (GW ${staticGateway})`}
                      {' · '}IPv6:{' '}
                      {ipv6Mode === 'keep'
                        ? t.step5.unchanged
                        : ipv6Mode === 'slaac'
                        ? 'SLAAC'
                        : ipv6Mode === 'dhcpv6'
                        ? 'DHCPv6'
                        : ipv6Mode === 'disabled'
                        ? t.step5.off
                        : staticIpv6Cidr}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                    <span className="text-slate-500">{t.step5.summaryStorage}</span>
                    <span className="font-mono text-slate-900 dark:text-white text-right">
                      {scheduledPoolWipes.length > 0
                        ? `Wipe: ${scheduledPoolWipes.map((p) => p.name).join(', ')} · `
                        : ''}
                      {scheduledPoolImports.length > 0
                        ? `Import: ${scheduledPoolImports.map((p) => p.name).join(', ')} · `
                        : ''}
                      {setupPoolNow
                        ? t.step5.newPoolSummary(poolFs, poolRaid.toUpperCase(), poolName, selectedDisks.length)
                        : scheduledPoolImports.length === 0 && scheduledPoolWipes.length === 0
                        ? t.step5.storageLater
                        : t.step5.noNewPool}
                      {createInitialShare ? ` · Share [${shareName}]` : ''}
                    </span>
                  </div>
                </div>

                {/* Live Execution Log */}
                {execLogs.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                    {execLogs.map((item) => (
                      <div
                        key={item.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-[#0A0A0A]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.status === 'done' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : item.status === 'warn' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                          ) : item.status === 'running' ? (
                            <RefreshCw className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] animate-spin shrink-0" />
                          ) : (
                            <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-white/[0.2] shrink-0" />
                          )}
                          <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.label}
                          </span>
                        </div>
                        {item.detail && (
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                            {item.detail}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {finished && (
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-emerald-800 dark:text-emerald-300">
                    <ShieldCheck className="w-5 h-5 shrink-0" />
                    <div>
                      <div className="font-semibold">{t.step5.doneBannerTitle}</div>
                      <div className="text-[11px] opacity-90">{t.step5.doneBannerSub}</div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Subiquity Sticky Bottom Action Bar */}
          <footer className="px-5 py-3.5 border-t border-slate-200 dark:border-[#1B2C42] bg-slate-100/90 dark:bg-[#080E18] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {step > 1 && !finished ? (
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => {
                    setValidationError(null);
                    setStep((prev) => (prev - 1) as StepId);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono font-semibold rounded-lg border border-slate-300 dark:border-[#243B55] bg-white dark:bg-[#0E1726] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#152236] disabled:opacity-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t.back}
                </button>
              ) : (
                <div className="hidden sm:flex items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span
                    className={
                      isLive ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                    }
                  >
                    {isLive ? t.modeLive : t.modePreview}
                  </span>
                  <span>·</span>
                  <span className="truncate max-w-[200px]">{state.archKernel}</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {step > 1 && (
                <span className="hidden md:inline text-[11px] font-mono text-slate-500 dark:text-slate-400 mr-1">
                  {isLive ? t.modeLive : t.modePreview} · {state.archKernel}
                </span>
              )}

              {step < 5 && (
                <button
                  type="button"
                  onClick={validateAndNext}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-mono font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] shadow-xs"
                >
                  <span>{t.next}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              {step === 5 && !finished && (
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => void handleApplyFirstRun()}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-mono font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50 shadow-xs"
                >
                  {applying ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {t.step5.applyingBtn}
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      {t.step5.applyNowBtn}
                    </>
                  )}
                </button>
              )}

              {finished && finalPayload && (
                <button
                  type="button"
                  onClick={() => onComplete(finalPayload)}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-mono font-semibold rounded-lg text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {t.step5.openDesktopBtn}
                </button>
              )}
            </div>
          </footer>
      </div>
    </div>
  );
};
