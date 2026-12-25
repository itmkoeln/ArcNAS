import type { AppLanguage } from './LanguageContext';
import { translateArchLexiconExact } from './archTranslations';

export interface FirstRunTranslationBundle {
  stepCounter: (step: number, total: number) => string;
  stepsNavAria: string;
  close: string;
  skip: string;
  back: string;
  next: string;
  modeLabel: string;
  modeLive: string;
  modePreview: string;
  kernelLabel: string;
  steps: {
    1: { title: string; subtitle: string };
    2: { title: string; subtitle: string };
    3: { title: string; subtitle: string };
    4: { title: string; subtitle: string };
    5: { title: string; subtitle: string };
  };
  pwStrength: {
    empty: string;
    weak: string;
    medium: string;
    good: string;
    strong: string;
  };
  step1: {
    heading: string;
    intro: string;
    uiLangHeading: string;
    uiLangSub: string;
    localeInputHeading: string;
    localeLabel: (count: number) => string;
    localePlaceholder: string;
    localeAria: string;
    keymapLabel: (count: number) => string;
    keymapPlaceholder: string;
    keymapAria: string;
    timezoneLabel: (count: number) => string;
    timezonePlaceholder: string;
    timezoneAria: string;
    recommendedFor: (name: string) => string;
    applyRecommended: string;
    recommendedApplied: string;
    appearanceHeading: string;
    appearanceSub: string;
    themeDark: string;
    themeLight: string;
    hwHeading: string;
    hwCpuRam: string;
    hwCoresRam: (cores: number, ramGb: number) => string;
    hwPreviewCpu: string;
    hwDrives: string;
    hwDrivesCount: (total: number, free: number) => string;
    hwExistingPools: (count: number) => string;
    hwActivePools: (count: number) => string;
    hwNetwork: string;
    hwIfacesDetected: (count: number) => string;
    hwSecurity: string;
    hwSecUnset: string;
    hwSecConfigured: string;
    hwSecPreview: string;
    hwSecSub: string;
  };
  step2: {
    claimTitle: string;
    loginTitle: string;
    activeTitle: (user: string) => string;
    previewTitle: string;
    claimSub: string;
    loginSub: string;
    defaultSub: string;
    webUserLabel: string;
    webUserPlaceholder: string;
    pw1LoginLabel: string;
    pw1NewLabel: string;
    pw1Placeholder: string;
    pw1RepeatLabel: string;
    pw1RepeatPlaceholder: string;
    showPasswordsAria: string;
    pw2LoginLabel: string;
    pw2NewLabel: string;
    pw2Placeholder: string;
    pw2RepeatLabel: string;
    pw2RepeatPlaceholder: string;
    rootContextTitle: string;
    rootContextSub: string;
    alreadyAuth: (user: string, isRoot: boolean) => string;
    firstUserToggleTitle: string;
    firstUserToggleSub: string;
    usernameLabel: string;
    usernamePlaceholder: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    smbPassLabel: string;
    smbPassPlaceholder: string;
  };
  step3: {
    identityHeading: string;
    hostnameLabel: string;
    hostnameHint: string;
    regionSummaryLabel: string;
    changeRegionBtn: string;
    networkHeading: string;
    ifaceLabel: string;
    ipv4ModeLabel: string;
    ipv6ModeLabel: string;
    keepUnchanged: string;
    dhcpv4Auto: string;
    staticIpv4: string;
    slaacOption: string;
    dhcpv6Option: string;
    staticIpv6: string;
    disableIpv6: string;
    ipv4CidrLabel: string;
    ipv4GwLabel: string;
    ipv4DnsLabel: string;
    ipv6CidrLabel: string;
    ipv6GwLabel: string;
    ipv6GwPlaceholder: string;
    ipv6DnsLabel: string;
  };
  step4: {
    existingPoolsHeading: (count: number) => string;
    existingPoolsSub: string;
    mountedLabel: (mp: string) => string;
    unmountedImportable: string;
    devicesDetected: string;
    actionForPoolAria: (name: string) => string;
    actionKeepMounted: string;
    actionKeepUnmounted: string;
    actionImportOnApply: string;
    actionWipeOnApply: string;
    importNowBtn: string;
    wipeNowBtn: string;
    wipeWarnPrefix: string;
    wipeWarnSuffix: string;
    wipeConfirmBtn: string;
    scheduledWipeConfirm: (names: string) => string;
    createPoolTitle: string;
    freeDisksAvail: (count: number) => string;
    allDisksInPools: string;
    noFreeDisks: string;
    poolNameLabel: string;
    fsLabel: string;
    raidLabel: string;
    fsBtrfs: string;
    fsZfs: string;
    fsXfs: string;
    btrfsRaid56Note: (raid: string) => string;
    selectDisksLabel: string;
    deselectAll: string;
    selectAllFree: (count: number) => string;
    selectedUsable: (count: number, tb: string) => string;
    firstShareTitle: string;
    sharePathPrefix: string;
    coreServicesTitle: string;
    raidOptions: {
      btrfsSingle: string;
      btrfsRaid0: string;
      btrfsRaid1: string;
      btrfsRaid1c3: string;
      btrfsRaid1c4: string;
      btrfsRaid10: string;
      btrfsRaid5: string;
      btrfsRaid6: string;
      zfsSingle: string;
      zfsMirror: string;
      zfsRaid10: string;
      zfsRaidz1: string;
      zfsRaidz2: string;
      zfsRaidz3: string;
      xfsSingle: string;
      xfsRaid0: string;
      xfsRaid1: string;
      xfsRaid5: string;
      xfsRaid6: string;
      xfsRaid10: string;
    };
  };
  step5: {
    summaryRegion: string;
    summarySecurity: string;
    secWillSave: string;
    secAuthenticated: string;
    secPreview: string;
    summaryNetwork: (iface: string) => string;
    unchanged: string;
    off: string;
    summaryStorage: string;
    storageLater: string;
    noNewPool: string;
    newPoolSummary: (fs: string, raid: string, name: string, count: number) => string;
    doneBannerTitle: string;
    doneBannerSub: string;
    applyingBtn: string;
    applyNowBtn: string;
    openDesktopBtn: string;
  };
  errors: {
    needStep2AuthClaim: string;
    needStep2AuthLogin: string;
    wipeKeywordRequired: string;
    importFailed: (name: string) => string;
    wipeFailed: (name: string) => string;
    invalidWebUser: string;
    pw1Min8: string;
    pw1Mismatch: string;
    pw2Min8: string;
    pw2Mismatch: string;
    pwSameError: string;
    pw1LoginMin6: string;
    pw2LoginMin6: string;
    invalidNasUser: string;
    invalidHostname: string;
    invalidIpv4Cidr: string;
    invalidIpv6Cidr: string;
    invalidIpv6Gw: string;
    invalidIpv6Dns: string;
    confirmScheduledWipe: (names: string) => string;
    invalidPoolName: string;
    selectOneDisk: string;
    raidMinDisks: (raid: string, min: number) => string;
    zfsRaid10Even: string;
    zfsRaidz3Min5: string;
    invalidShareName: string;
    setupFailed: string;
  };
  exec: {
    authClaim: string;
    authVerify: string;
    hostRegion: (host: string, tz: string) => string;
    network: (iface: string, v4: string, v6: string) => string;
    createUser: (user: string) => string;
    wipePool: (name: string, fs: string) => string;
    importPool: (name: string, fs: string) => string;
    createPool: (name: string, fs: string) => string;
    createShare: (name: string, path: string) => string;
    services: string;
    finish: string;
    detailWebUserCreated: (user: string, isRoot: boolean) => string;
    detailAuthenticated: (user: string, isRoot: boolean) => string;
    detailExistingSession: string;
    detailPreviewUser: (user: string, isRoot: boolean) => string;
    detailPartial: string;
    detailNetWritten: (iface: string) => string;
    detailNetFailed: string;
    detailUserCreated: (user: string) => string;
    detailUserExists: string;
    detailPreviewCreated: (user: string) => string;
    detailPoolMounted: (name: string) => string;
    detailPoolSkipped: string;
    detailPoolCreatedPreview: (fs: string, name: string) => string;
    detailShareSkipped: string;
    detailServicesStarted: (ok: number, total: number, list: string) => string;
    detailNoExtraServices: string;
    detailSavedLive: string;
    detailSavedPreview: string;
    poolImportedMsg: (name: string, mount: string) => string;
    poolImportedPreview: (name: string) => string;
    poolWipedMsg: (name: string) => string;
    poolWipedPreview: (name: string, devs: string) => string;
  };
}

export const FIRST_RUN_TRANSLATIONS: Record<string, FirstRunTranslationBundle> = {
  de: {
    stepCounter: (step, total) => `SCHRITT ${step} VON ${total} · ERSTEINRICHTUNG`,
    stepsNavAria: 'Ersteinrichtung Schritte',
    close: 'Schließen',
    skip: 'Überspringen',
    back: 'Zurück',
    next: 'Weiter',
    modeLabel: 'Betriebsmodus',
    modeLive: 'Live Arch-Host',
    modePreview: 'Vorschau',
    kernelLabel: 'Kernel',
    steps: {
      1: { title: 'Sprache & Eingabe', subtitle: 'Sprache, Tastatur, Zeitzone & Hardware' },
      2: { title: 'Administrator', subtitle: 'Zugang & NAS-Benutzer' },
      3: { title: 'System & Netz', subtitle: 'Hostname, IPv4 & IPv6' },
      4: { title: 'Speicher & Dienste', subtitle: 'Pool, Freigabe & Dienste' },
      5: { title: 'Einrichten', subtitle: 'Zusammenfassung & Start' },
    },
    pwStrength: {
      empty: 'Noch kein Passwort',
      weak: 'Schwach (mind. 8 Zeichen)',
      medium: 'Mittel',
      good: 'Gut',
      strong: 'Stark',
    },
    step1: {
      heading: 'Willkommen bei ArctisOS NAS',
      intro: 'Wähle zuerst Sprache, Eingabeschema (Tastaturlayout) und Zeitzone. Anschließend sichern wir den Admin-Zugang, konfigurieren das Netzwerk und richten optional deinen Speicher-Pool ein.',
      uiLangHeading: 'Oberflächensprache (WebUI & Assistent)',
      uiLangSub: 'Wechselt den gesamten Einrichtungsassistenten und die WebUI sofort um.',
      localeInputHeading: 'Systemsprache, Eingabeschema & Zeitzone',
      localeLabel: (c) => `Systemsprache / POSIX Locale (${c} Sprachen)`,
      localePlaceholder: 'Sprache suchen (z. B. Deutsch, English, Français, 日本語)...',
      localeAria: 'Systemsprache wählen',
      keymapLabel: (c) => `Eingabeschema / Tastaturlayout (${c} Layouts)`,
      keymapPlaceholder: 'QWERTZ, QWERTY, AZERTY, BÉPO, Dvorak, Colemak...',
      keymapAria: 'Eingabeschema / Tastaturlayout wählen',
      timezoneLabel: (c) => `Zeitzone weltweit (${c} IANA-Zonen)`,
      timezonePlaceholder: 'Stadt, Land oder UTC-Offset suchen...',
      timezoneAria: 'Zeitzone wählen',
      recommendedFor: (name) => `Empfohlen für ${name}:`,
      applyRecommended: 'Passendes Layout & Zeitzone übernehmen',
      recommendedApplied: 'Übernommen',
      appearanceHeading: 'Erscheinungsbild wählen',
      appearanceSub: 'Kann jederzeit in der oberen Leiste umgeschaltet werden.',
      themeDark: 'True OLED Dark',
      themeLight: 'DSM Light',
      hwHeading: 'Erkannte Hardware',
      hwCpuRam: 'Prozessor & Arbeitsspeicher',
      hwCoresRam: (cores, ram) => `${cores} Kerne · ${ram} GB RAM`,
      hwPreviewCpu: '8 Kerne · 32 GB RAM (Vorschau)',
      hwDrives: 'Erkannte Laufwerke',
      hwDrivesCount: (total, free) => `${total} Blockgeräte · ${free} frei wählbar`,
      hwExistingPools: (c) => `${c} bestehende Datenpools erkannt · Root geschützt`,
      hwActivePools: (c) => `${c} aktive Pools · Root-Laufwerk geschützt`,
      hwNetwork: 'Primäres Netzwerk',
      hwIfacesDetected: (c) => `${c} Schnittstellen erkannt`,
      hwSecurity: 'Sicherheitsstatus',
      hwSecUnset: 'Admin-Passwort noch nicht gesetzt',
      hwSecConfigured: 'Admin-Passwort bereits konfiguriert',
      hwSecPreview: 'Interaktiver Vorschau-Modus',
      hwSecSub: 'Scrypt-Passwort-Hash · Bearer-Sitzung im RAM',
    },
    step2: {
      claimTitle: 'Administrator-Konto & Standard-Root-Login (sudo -i) festlegen',
      loginTitle: 'Administrator anmelden (Standardmäßig Root sudo -i)',
      activeTitle: (u) => `Administrator-Sitzung aktiv (${u})`,
      previewTitle: 'Administrator-Konto & Standard-Root-Login (Vorschau)',
      claimSub: 'Legt das Linux-Konto in wheel & /etc/sudoers.d/90-arctis-webuser an. Standardmäßig erfolgt der Login direkt im Root-Kontext (sudo -i) mit demselben Passwort.',
      loginSub: 'Erforderlich, damit die nächsten Einrichtungsschritte direkt auf dem Arch-Host im Root-Kontext (sudo -i) ausgeführt werden können.',
      defaultSub: 'Standardmäßig meldet sich die WebUI mit demselben Passwort direkt im Root-Kontext (sudo -i) an.',
      webUserLabel: 'Web-Benutzername (wird in sudoers / wheel angelegt)',
      webUserPlaceholder: 'z. B. nasadmin',
      pw1LoginLabel: 'Passwort (WebUI & Root sudo -i)',
      pw1NewLabel: 'Admin- & Sudo-Passwort (mind. 8 Zeichen)',
      pw1Placeholder: 'Admin- / Root-Passwort eingeben...',
      pw1RepeatLabel: 'Passwort wiederholen',
      pw1RepeatPlaceholder: 'Passwort bestätigen...',
      showPasswordsAria: 'Passwörter anzeigen',
      pw2LoginLabel: 'Abweichendes Sudo-Passwort (optional, falls getrennt)',
      pw2NewLabel: 'Abweichendes 2. Sudo-Passwort (optional · mind. 8 Zeichen)',
      pw2Placeholder: 'Nur falls abweichend vom Login-Passwort...',
      pw2RepeatLabel: 'Abweichendes Sudo-Passwort wiederholen',
      pw2RepeatPlaceholder: 'Sudo-Passwort bestätigen...',
      rootContextTitle: 'Standardmäßig im Root-Kontext (sudo -i) mit demselben Passwort anmelden',
      rootContextSub: 'Standardmäßig aktiv: Führt Systemverwaltung, Pools, Netzwerk und Dienste direkt via sudo -i aus. Bei späteren Logins jederzeit umschaltbar.',
      alreadyAuth: (u, isRoot) => `Du bist bereits als ${u} angemeldet${isRoot ? ' (Root-Kontext sudo -i aktiv)' : ''} und kannst direkt fortfahren.`,
      firstUserToggleTitle: 'Ersten NAS-Benutzer für Samba/Dateifreigaben anlegen (optional)',
      firstUserToggleSub: 'Erstellt ein Linux-Konto ohne Shell-Login (/usr/bin/nologin) + optionales SMB-Passwort.',
      usernameLabel: 'Benutzername',
      usernamePlaceholder: 'z. B. thomas',
      fullNameLabel: 'Anzeigename',
      fullNamePlaceholder: 'Vollständiger Name',
      smbPassLabel: 'SMB-Passwort (optional)',
      smbPassPlaceholder: 'Mind. 6 Zeichen',
    },
    step3: {
      identityHeading: 'Server-Identität (Hostname)',
      hostnameLabel: 'NAS Hostname',
      hostnameHint: 'Erlaubt: Kleinbuchstaben (a–z), Ziffern (0–9), Bindestrich und Punkt.',
      regionSummaryLabel: 'Gewählte Sprache, Tastatur & Zeitzone (Schritt 1)',
      changeRegionBtn: 'Ändern',
      networkHeading: 'Netzwerk-Konfiguration (systemd-networkd)',
      ifaceLabel: 'Netzwerkschnittstelle',
      ipv4ModeLabel: 'IPv4-Modus',
      ipv6ModeLabel: 'IPv6-Modus',
      keepUnchanged: 'Unverändert lassen',
      dhcpv4Auto: 'DHCPv4 (automatisch)',
      staticIpv4: 'Manuell / Statische IPv4',
      slaacOption: 'SLAAC (Router Advertisement)',
      dhcpv6Option: 'DHCPv6 (Automatisch)',
      staticIpv6: 'Manuell / Statische IPv6',
      disableIpv6: 'IPv6 deaktivieren',
      ipv4CidrLabel: 'IPv4 / CIDR',
      ipv4GwLabel: 'IPv4-Gateway',
      ipv4DnsLabel: 'IPv4 DNS-Server',
      ipv6CidrLabel: 'IPv6 / Präfix (CIDR)',
      ipv6GwLabel: 'IPv6-Gateway (optional)',
      ipv6GwPlaceholder: 'fe80::1 oder fd00::1',
      ipv6DnsLabel: 'IPv6 DNS-Server (optional)',
    },
    step4: {
      existingPoolsHeading: (c) => `Bestehende Speicher-Pools erkannt (${c})`,
      existingPoolsSub: 'Du kannst vorhandene Daten-Pools direkt importieren/beibehalten oder sauber wipen, um die Laufwerke neu einzurichten. System-/Boot-Laufwerke bleiben geschützt.',
      mountedLabel: (mp) => `Eingehängt (${mp})`,
      unmountedImportable: 'Nicht eingehängt · Importierbar',
      devicesDetected: 'Geräte erkannt',
      actionForPoolAria: (n) => `Aktion für Pool ${n}`,
      actionKeepMounted: 'Beibehalten',
      actionKeepUnmounted: 'Unverändert lassen',
      actionImportOnApply: 'Bei Einrichtung importieren',
      actionWipeOnApply: 'Bei Einrichtung wipen',
      importNowBtn: 'Jetzt importieren',
      wipeNowBtn: 'Jetzt wipen',
      wipeWarnPrefix: 'Alle Daten auf',
      wipeWarnSuffix: 'werden unwiderruflich gelöscht. Tippe WIPE:',
      wipeConfirmBtn: 'Endgültig wipen',
      scheduledWipeConfirm: (names) => `Ich bestätige, dass die zum Wipen markierten Pools (${names}) bei der Einrichtung unwiderruflich gelöscht werden.`,
      createPoolTitle: 'Ersten Speicher-Pool jetzt formatieren & einhängen',
      freeDisksAvail: (c) => `${c} freie Laufwerke erkannt. System-/Boot-Laufwerke bleiben geschützt.`,
      allDisksInPools: 'Alle Datenlaufwerke gehören derzeit zu bestehenden Pools — oben importieren oder wipen, um sie neu zu formatieren.',
      noFreeDisks: 'Keine ungenutzten Datenlaufwerke frei — du kannst den Speicher jederzeit später im Speicher-Manager anlegen.',
      poolNameLabel: 'Pool-Name',
      fsLabel: 'Dateisystem',
      raidLabel: 'RAID-Profil',
      fsBtrfs: 'Btrfs (Snapshots + zstd)',
      fsZfs: 'OpenZFS (RAIDZ1/2/3 + lz4)',
      fsXfs: 'XFS (+ mdadm RAID 0/1/5/6/10)',
      btrfsRaid56Note: (raid) => `Hinweis: Bei Btrfs ${raid} werden Metadaten automatisch als RAID1C3 angelegt (Schutz gegen Write-Hole). Für maximale Paritäts-Stabilität bei 4+ Laufwerken empfiehlt sich OpenZFS RAIDZ1/RAIDZ2 oder XFS + mdadm RAID5/6.`,
      selectDisksLabel: 'Laufwerke auswählen (werden formatiert)',
      deselectAll: 'Alle abwählen',
      selectAllFree: (c) => `Alle ${c} freien wählen`,
      selectedUsable: (c, tb) => `${c} gewählt · Nutzbar: ca. ${tb} TB`,
      firstShareTitle: 'Erste Samba-Freigabe anlegen',
      sharePathPrefix: 'Pfad:',
      coreServicesTitle: 'Basisdienste beim Start aktivieren',
      raidOptions: {
        btrfsSingle: 'Single / JBOD (1+ Disk)',
        btrfsRaid0: 'RAID0 Stripe (2+ Disks)',
        btrfsRaid1: 'RAID1 Spiegelung (2+ Disks · 1 Ausfall)',
        btrfsRaid1c3: 'RAID1C3 3-fach (3+ Disks · 2 Ausfälle)',
        btrfsRaid1c4: 'RAID1C4 4-fach (4+ Disks · 3 Ausfälle)',
        btrfsRaid10: 'RAID10 Stripe+Mirror (4+ Disks)',
        btrfsRaid5: 'RAID5 Parität (3+ Disks · 1 Ausfall)',
        btrfsRaid6: 'RAID6 Doppel-Parität (4+ Disks · 2 Ausfälle)',
        zfsSingle: 'Stripe / JBOD (1+ Disk)',
        zfsMirror: 'ZFS Mirror / RAID1 (2+ Disks)',
        zfsRaid10: 'ZFS RAID10 Striped Mirrors (4+ gerade)',
        zfsRaidz1: 'RAIDZ1 (3+ Disks · 1 Ausfall)',
        zfsRaidz2: 'RAIDZ2 (4+ Disks · 2 Ausfälle)',
        zfsRaidz3: 'RAIDZ3 (5+ Disks · 3 Ausfälle)',
        xfsSingle: 'Einzelvolume (1 Disk)',
        xfsRaid0: 'mdadm RAID0 + XFS (2+ Disks)',
        xfsRaid1: 'mdadm RAID1 + XFS (2+ Disks · 1 Ausfall)',
        xfsRaid5: 'mdadm RAID5 + XFS (3+ Disks · 1 Ausfall)',
        xfsRaid6: 'mdadm RAID6 + XFS (4+ Disks · 2 Ausfälle)',
        xfsRaid10: 'mdadm RAID10 + XFS (4+ Disks)',
      },
    },
    step5: {
      summaryRegion: 'Hostname, Sprache & Eingabe',
      summarySecurity: 'Administrator-Sicherheit',
      secWillSave: 'Neues Scrypt Admin-Passwort wird gespeichert',
      secAuthenticated: 'Authentifiziert',
      secPreview: 'Vorschau-Konfiguration',
      summaryNetwork: (iface) => `Netzwerk (${iface})`,
      unchanged: 'Unverändert',
      off: 'Aus',
      summaryStorage: 'Speicher & Freigabe',
      storageLater: 'Speicher später',
      noNewPool: 'Kein neuer Pool',
      newPoolSummary: (fs, raid, name, c) => `Neu: ${fs} ${raid} „${name}“ (${c} Disks)`,
      doneBannerTitle: 'Ersteinrichtung erfolgreich abgeschlossen',
      doneBannerSub: 'Dein ArctisOS NAS ist bereit. Du kannst jetzt die vollständige WebGUI öffnen.',
      applyingBtn: 'Richte ArctisOS ein...',
      applyNowBtn: 'ArctisOS jetzt einrichten',
      openDesktopBtn: 'ArctisOS Desktop öffnen',
    },
    errors: {
      needStep2AuthClaim: 'Bitte zuerst in Schritt 2 Web-Benutzer, WebUI-Passwort und 2. Sudo-Passwort festlegen.',
      needStep2AuthLogin: 'Bitte zuerst in Schritt 2 das WebUI-Passwort eingeben.',
      wipeKeywordRequired: 'Bitte exakt „WIPE“ eingeben, um das Löschen zu bestätigen.',
      importFailed: (n) => `Import von „${n}“ fehlgeschlagen.`,
      wipeFailed: (n) => `Wipe von „${n}“ fehlgeschlagen.`,
      invalidWebUser: 'Ungültiger Web-Benutzername (2–31 Zeichen: a-z, 0-9, _ oder -, kein Systemkonto wie root).',
      pw1Min8: 'Bitte ein WebUI-Login-Passwort mit mindestens 8 Zeichen festlegen.',
      pw1Mismatch: 'Die beiden WebUI-Passwörter stimmen nicht überein.',
      pw2Min8: 'Bitte ein 2. Passwort (Linux & Sudo / sudo -i) mit mindestens 8 Zeichen festlegen.',
      pw2Mismatch: 'Die beiden Sudo-Passwörter stimmen nicht überein.',
      pwSameError: 'Das 2. Passwort (Linux/Sudo) muss sich vom WebUI-Login-Passwort unterscheiden.',
      pw1LoginMin6: 'Bitte das bestehende WebUI-Passwort zur Authentifizierung eingeben.',
      pw2LoginMin6: 'Für den Root-Kontext (sudo -i) bitte das 2. Passwort (Linux/Sudo) eingeben.',
      invalidNasUser: 'Ungültiger NAS-Benutzername (nur Kleinbuchstaben, Zahlen, _ oder -).',
      invalidHostname: 'Ungültiger Hostname (erlaubt: a-z, 0-9, Bindestrich, Punkt).',
      invalidIpv4Cidr: 'Bitte eine gültige IPv4 CIDR-Adresse eingeben (z. B. 192.168.10.50/24).',
      invalidIpv6Cidr: 'Bitte eine gültige IPv6 CIDR-Adresse eingeben (z. B. fd00::10/64 oder 2001:db8::10/64).',
      invalidIpv6Gw: 'Bitte ein gültiges IPv6-Gateway eingeben (z. B. fe80::1 oder fd00::1).',
      invalidIpv6Dns: 'Bitte einen gültigen IPv6 DNS-Server eingeben (z. B. 2606:4700:4700::1111).',
      confirmScheduledWipe: (names) => `Bitte bestätige das unwiderrufliche Wipen der markierten Pools (${names}).`,
      invalidPoolName: 'Ungültiger Pool-Name (2–32 Zeichen: Buchstaben, Zahlen, _ oder -).',
      selectOneDisk: 'Bitte mindestens ein freies Laufwerk wählen oder „Speicher später einrichten“ nutzen.',
      raidMinDisks: (raid, min) => `${raid} benötigt mindestens ${min} freie Laufwerke.`,
      zfsRaid10Even: 'ZFS RAID10 (Striped Mirrors) benötigt eine gerade Anzahl von mindestens 4 Laufwerken.',
      zfsRaidz3Min5: 'ZFS RAIDZ3 benötigt mindestens 5 freie Laufwerke.',
      invalidShareName: 'Ungültiger Freigabename (nur Buchstaben, Zahlen, ., _, -).',
      setupFailed: 'Einrichtung fehlgeschlagen.',
    },
    exec: {
      authClaim: 'Admin-Passwort (Scrypt) sichern',
      authVerify: 'Admin-Sitzung verifizieren',
      hostRegion: (h, tz) => `Hostname (${h}), Sprache & Region (${tz}) anwenden`,
      network: (i, v4, v6) => `Netzwerk ${i} (IPv4: ${v4} · IPv6: ${v6}) konfigurieren`,
      createUser: (u) => `NAS-Benutzer „${u}“ anlegen`,
      wipePool: (n, fs) => `Bestehenden Pool „${n}“ (${fs}) wipen`,
      importPool: (n, fs) => `Bestehenden Pool „${n}“ (${fs}) importieren`,
      createPool: (n, fs) => `Speicher-Pool „${n}“ (${fs}) erstellen`,
      createShare: (n, p) => `Erste Samba-Freigabe [${n}] (${p})`,
      services: 'Gewählte Systemdienste aktivieren',
      finish: 'Ersteinrichtung abschließen & speichern',
      detailWebUserCreated: (u, r) => `Webnutzer „${u}“ in sudoers angelegt${r ? ' · sudo -i aktiv' : ''}`,
      detailAuthenticated: (u, r) => `Authentifiziert als ${u}${r ? ' (sudo -i)' : ''}`,
      detailExistingSession: 'Bestehende Admin-Sitzung aktiv',
      detailPreviewUser: (u, r) => `Vorschau · Webnutzer „${u}“ (${r ? 'sudo -i' : 'Standard'})`,
      detailPartial: 'Teilweise angewendet',
      detailNetWritten: (i) => `20-arctis-${i}.network geschrieben`,
      detailNetFailed: 'Netzwerk konnte nicht geändert werden',
      detailUserCreated: (u) => `Benutzer „${u}“ erstellt`,
      detailUserExists: 'Benutzer existiert ggf. bereits',
      detailPreviewCreated: (u) => `Vorschau: „${u}“ angelegt`,
      detailPoolMounted: (n) => `/mnt/${n} gemountet`,
      detailPoolSkipped: 'Pool-Erstellung übersprungen',
      detailPoolCreatedPreview: (fs, n) => `${fs} Pool „${n}“ erstellt`,
      detailShareSkipped: 'Freigabe übersprungen',
      detailServicesStarted: (ok, tot, list) => `${ok}/${tot} Dienste gestartet (${list})`,
      detailNoExtraServices: 'Keine zusätzlichen Dienste gewählt',
      detailSavedLive: '/var/lib/arctisos/first-run.json gespeichert',
      detailSavedPreview: 'Lokal abgeschlossen',
      poolImportedMsg: (n, m) => `Pool „${n}“ importiert (${m}).`,
      poolImportedPreview: (n) => `Vorschau: Pool „${n}“ unter /mnt/${n} importiert.`,
      poolWipedMsg: (n) => `Pool „${n}“ gewiped — Laufwerke sind jetzt frei für einen neuen Pool.`,
      poolWipedPreview: (n, d) => `Vorschau: Pool „${n}“ gewiped — Laufwerke (${d}) jetzt frei.`,
    },
  },

  en: {
    stepCounter: (step, total) => `STEP ${step} OF ${total} · FIRST-RUN SETUP`,
    stepsNavAria: 'First-Run Setup Steps',
    close: 'Close',
    skip: 'Skip',
    back: 'Back',
    next: 'Continue',
    modeLabel: 'Operating Mode',
    modeLive: 'Live Arch Host',
    modePreview: 'Preview',
    kernelLabel: 'Kernel',
    steps: {
      1: { title: 'Language & Input', subtitle: 'Language, Keyboard, Timezone & Hardware' },
      2: { title: 'Administrator', subtitle: 'Access & NAS User' },
      3: { title: 'System & Network', subtitle: 'Hostname, IPv4 & IPv6' },
      4: { title: 'Storage & Services', subtitle: 'Pool, Share & Services' },
      5: { title: 'Finish Setup', subtitle: 'Summary & Launch' },
    },
    pwStrength: {
      empty: 'No password entered yet',
      weak: 'Weak (min. 8 characters)',
      medium: 'Fair',
      good: 'Good',
      strong: 'Strong',
    },
    step1: {
      heading: 'Welcome to ArctisOS NAS',
      intro: 'Start by choosing your language, keyboard input scheme, and timezone. Next we will secure administrator access, configure networking, and optionally set up your first storage pool and share.',
      uiLangHeading: 'Interface Language (WebUI & Setup Wizard)',
      uiLangSub: 'Switches the entire installation wizard and WebUI immediately.',
      localeInputHeading: 'System Language, Input Scheme & Timezone',
      localeLabel: (c) => `System Language / POSIX Locale (${c} languages)`,
      localePlaceholder: 'Search language (e.g. English, Deutsch, Français, 日本語)...',
      localeAria: 'Select system language',
      keymapLabel: (c) => `Input Scheme / Keyboard Layout (${c} layouts)`,
      keymapPlaceholder: 'QWERTY, QWERTZ, AZERTY, Dvorak, Colemak...',
      keymapAria: 'Select input scheme / keyboard layout',
      timezoneLabel: (c) => `World Timezone (${c} IANA zones)`,
      timezonePlaceholder: 'Search city, country, or UTC offset...',
      timezoneAria: 'Select timezone',
      recommendedFor: (name) => `Recommended for ${name}:`,
      applyRecommended: 'Apply matching layout & timezone',
      recommendedApplied: 'Applied',
      appearanceHeading: 'Choose Appearance',
      appearanceSub: 'Can be toggled anytime in the top menu bar.',
      themeDark: 'True OLED Dark',
      themeLight: 'DSM Light',
      hwHeading: 'Detected Hardware',
      hwCpuRam: 'Processor & Memory',
      hwCoresRam: (cores, ram) => `${cores} Cores · ${ram} GB RAM`,
      hwPreviewCpu: '8 Cores · 32 GB RAM (Preview)',
      hwDrives: 'Detected Drives',
      hwDrivesCount: (total, free) => `${total} block devices · ${free} available`,
      hwExistingPools: (c) => `${c} existing data pools detected · Root protected`,
      hwActivePools: (c) => `${c} active pools · Root drive protected`,
      hwNetwork: 'Primary Network',
      hwIfacesDetected: (c) => `${c} interfaces detected`,
      hwSecurity: 'Security Status',
      hwSecUnset: 'Admin password not configured yet',
      hwSecConfigured: 'Admin password already configured',
      hwSecPreview: 'Interactive Preview Mode',
      hwSecSub: 'Scrypt password hash · In-RAM Bearer session',
    },
    step2: {
      claimTitle: 'Configure Administrator Account & Default Root (sudo -i) Login',
      loginTitle: 'Sign In Administrator (Default Root sudo -i)',
      activeTitle: (u) => `Administrator Session Active (${u})`,
      previewTitle: 'Administrator Account & Default Root Login (Preview)',
      claimSub: 'Creates the Linux account in wheel & /etc/sudoers.d/90-arctis-webuser. By default, signing in elevates directly to root (sudo -i) using the same password.',
      loginSub: 'Required so the following setup steps can be executed directly on the Arch Linux host in root context (sudo -i).',
      defaultSub: 'By default, WebUI sign-in elevates directly to root context (sudo -i) using the same password.',
      webUserLabel: 'Web Username (added to sudoers / wheel)',
      webUserPlaceholder: 'e.g. nasadmin',
      pw1LoginLabel: 'Password (WebUI & Root sudo -i)',
      pw1NewLabel: 'Admin & Sudo Password (min. 8 characters)',
      pw1Placeholder: 'Enter admin / root password...',
      pw1RepeatLabel: 'Confirm Password',
      pw1RepeatPlaceholder: 'Repeat password...',
      showPasswordsAria: 'Toggle password visibility',
      pw2LoginLabel: 'Separate Sudo Password (optional, only if different)',
      pw2NewLabel: 'Separate 2nd Sudo Password (optional · min. 8 chars)',
      pw2Placeholder: 'Only if different from login password...',
      pw2RepeatLabel: 'Confirm Separate Sudo Password',
      pw2RepeatPlaceholder: 'Repeat sudo password...',
      rootContextTitle: 'Sign in directly as root (sudo -i) by default using the same password',
      rootContextSub: 'Enabled by default: executes storage pools, networking, and services via sudo -i. Can be toggled anytime on sign-in.',
      alreadyAuth: (u, isRoot) => `You are already signed in as ${u}${isRoot ? ' (root context sudo -i active)' : ''} and can proceed directly.`,
      firstUserToggleTitle: 'Create first NAS user for Samba/file shares (optional)',
      firstUserToggleSub: 'Creates a Linux account without shell login (/usr/bin/nologin) + optional SMB password.',
      usernameLabel: 'Username',
      usernamePlaceholder: 'e.g. alex',
      fullNameLabel: 'Display Name',
      fullNamePlaceholder: 'Full Name',
      smbPassLabel: 'SMB Password (optional)',
      smbPassPlaceholder: 'Min. 6 characters',
    },
    step3: {
      identityHeading: 'Server Identity (Hostname)',
      hostnameLabel: 'NAS Hostname',
      hostnameHint: 'Allowed: lowercase letters (a–z), digits (0–9), hyphen, and dot.',
      regionSummaryLabel: 'Selected Language, Keyboard & Timezone (Step 1)',
      changeRegionBtn: 'Edit',
      networkHeading: 'Network Configuration (systemd-networkd)',
      ifaceLabel: 'Network Interface',
      ipv4ModeLabel: 'IPv4 Mode',
      ipv6ModeLabel: 'IPv6 Mode',
      keepUnchanged: 'Keep unchanged',
      dhcpv4Auto: 'DHCPv4 (Automatic)',
      staticIpv4: 'Manual / Static IPv4',
      slaacOption: 'SLAAC (Router Advertisement)',
      dhcpv6Option: 'DHCPv6 (Automatic)',
      staticIpv6: 'Manual / Static IPv6',
      disableIpv6: 'Disable IPv6',
      ipv4CidrLabel: 'IPv4 / CIDR',
      ipv4GwLabel: 'IPv4 Gateway',
      ipv4DnsLabel: 'IPv4 DNS Server',
      ipv6CidrLabel: 'IPv6 / Prefix (CIDR)',
      ipv6GwLabel: 'IPv6 Gateway (optional)',
      ipv6GwPlaceholder: 'fe80::1 or fd00::1',
      ipv6DnsLabel: 'IPv6 DNS Server (optional)',
    },
    step4: {
      existingPoolsHeading: (c) => `Existing Storage Pools Detected (${c})`,
      existingPoolsSub: 'You can keep/import existing data pools immediately or wipe them cleanly to reuse the drives. System/boot drives remain protected.',
      mountedLabel: (mp) => `Mounted (${mp})`,
      unmountedImportable: 'Unmounted · Importable',
      devicesDetected: 'Devices detected',
      actionForPoolAria: (n) => `Action for pool ${n}`,
      actionKeepMounted: 'Keep mounted',
      actionKeepUnmounted: 'Leave unchanged',
      actionImportOnApply: 'Import during setup',
      actionWipeOnApply: 'Wipe during setup',
      importNowBtn: 'Import now',
      wipeNowBtn: 'Wipe now',
      wipeWarnPrefix: 'All data on',
      wipeWarnSuffix: 'will be permanently erased. Type WIPE:',
      wipeConfirmBtn: 'Confirm wipe',
      scheduledWipeConfirm: (names) => `I confirm that the pools marked for wipe (${names}) will be permanently erased during setup.`,
      createPoolTitle: 'Format & mount first storage pool now',
      freeDisksAvail: (c) => `${c} free drives detected. System/boot drives remain protected.`,
      allDisksInPools: 'All data drives currently belong to existing pools — import or wipe them above to reformat.',
      noFreeDisks: 'No unused data drives available — you can create storage anytime later in Storage Manager.',
      poolNameLabel: 'Pool Name',
      fsLabel: 'Filesystem',
      raidLabel: 'RAID Profile',
      fsBtrfs: 'Btrfs (Snapshots + zstd)',
      fsZfs: 'OpenZFS (RAIDZ1/2/3 + lz4)',
      fsXfs: 'XFS (+ mdadm RAID 0/1/5/6/10)',
      btrfsRaid56Note: (raid) => `Note: For Btrfs ${raid}, metadata is automatically created as RAID1C3 (write-hole protection). For maximum parity stability with 4+ drives, OpenZFS RAIDZ1/RAIDZ2 or XFS + mdadm RAID5/6 is recommended.`,
      selectDisksLabel: 'Select drives (will be formatted)',
      deselectAll: 'Deselect all',
      selectAllFree: (c) => `Select all ${c} free`,
      selectedUsable: (c, tb) => `${c} selected · Usable: approx. ${tb} TB`,
      firstShareTitle: 'Create initial Samba share',
      sharePathPrefix: 'Path:',
      coreServicesTitle: 'Enable core services on boot',
      raidOptions: {
        btrfsSingle: 'Single / JBOD (1+ Disk)',
        btrfsRaid0: 'RAID0 Stripe (2+ Disks)',
        btrfsRaid1: 'RAID1 Mirror (2+ Disks · 1 failure)',
        btrfsRaid1c3: 'RAID1C3 3-way (3+ Disks · 2 failures)',
        btrfsRaid1c4: 'RAID1C4 4-way (4+ Disks · 3 failures)',
        btrfsRaid10: 'RAID10 Stripe+Mirror (4+ Disks)',
        btrfsRaid5: 'RAID5 Parity (3+ Disks · 1 failure)',
        btrfsRaid6: 'RAID6 Dual Parity (4+ Disks · 2 failures)',
        zfsSingle: 'Stripe / JBOD (1+ Disk)',
        zfsMirror: 'ZFS Mirror / RAID1 (2+ Disks)',
        zfsRaid10: 'ZFS RAID10 Striped Mirrors (4+ even)',
        zfsRaidz1: 'RAIDZ1 (3+ Disks · 1 failure)',
        zfsRaidz2: 'RAIDZ2 (4+ Disks · 2 failures)',
        zfsRaidz3: 'RAIDZ3 (5+ Disks · 3 failures)',
        xfsSingle: 'Single Volume (1 Disk)',
        xfsRaid0: 'mdadm RAID0 + XFS (2+ Disks)',
        xfsRaid1: 'mdadm RAID1 + XFS (2+ Disks · 1 failure)',
        xfsRaid5: 'mdadm RAID5 + XFS (3+ Disks · 1 failure)',
        xfsRaid6: 'mdadm RAID6 + XFS (4+ Disks · 2 failures)',
        xfsRaid10: 'mdadm RAID10 + XFS (4+ Disks)',
      },
    },
    step5: {
      summaryRegion: 'Hostname, Language & Input',
      summarySecurity: 'Administrator Security',
      secWillSave: 'New Scrypt admin password will be saved',
      secAuthenticated: 'Authenticated',
      secPreview: 'Preview Configuration',
      summaryNetwork: (iface) => `Network (${iface})`,
      unchanged: 'Unchanged',
      off: 'Off',
      summaryStorage: 'Storage & Share',
      storageLater: 'Configure storage later',
      noNewPool: 'No new pool',
      newPoolSummary: (fs, raid, name, c) => `New: ${fs} ${raid} “${name}” (${c} disks)`,
      doneBannerTitle: 'First-Run Setup Completed Successfully',
      doneBannerSub: 'Your ArctisOS NAS is ready. You can now open the full WebUI desktop.',
      applyingBtn: 'Configuring ArctisOS...',
      applyNowBtn: 'Apply ArctisOS Setup Now',
      openDesktopBtn: 'Open ArctisOS Desktop',
    },
    errors: {
      needStep2AuthClaim: 'Please set Web Username, WebUI Password, and 2nd Sudo Password in Step 2 first.',
      needStep2AuthLogin: 'Please enter the WebUI password in Step 2 first.',
      wipeKeywordRequired: 'Please type “WIPE” exactly to confirm permanent erasure.',
      importFailed: (n) => `Failed to import “${n}”.`,
      wipeFailed: (n) => `Failed to wipe “${n}”.`,
      invalidWebUser: 'Invalid Web Username (2–31 chars: a-z, 0-9, _ or -, no reserved account like root).',
      pw1Min8: 'Please set a WebUI login password with at least 8 characters.',
      pw1Mismatch: 'The two WebUI passwords do not match.',
      pw2Min8: 'Please set a 2nd password (Linux & Sudo / sudo -i) with at least 8 characters.',
      pw2Mismatch: 'The two sudo passwords do not match.',
      pwSameError: 'The 2nd password (Linux/Sudo) must differ from the WebUI login password.',
      pw1LoginMin6: 'Please enter the existing WebUI password to authenticate.',
      pw2LoginMin6: 'Please enter the 2nd password (Linux/Sudo) for root context (sudo -i).',
      invalidNasUser: 'Invalid NAS username (lowercase letters, digits, _ or - only).',
      invalidHostname: 'Invalid hostname (allowed: a-z, 0-9, hyphen, dot).',
      invalidIpv4Cidr: 'Please enter a valid IPv4 CIDR address (e.g. 192.168.10.50/24).',
      invalidIpv6Cidr: 'Please enter a valid IPv6 CIDR address (e.g. fd00::10/64 or 2001:db8::10/64).',
      invalidIpv6Gw: 'Please enter a valid IPv6 gateway (e.g. fe80::1 or fd00::1).',
      invalidIpv6Dns: 'Please enter a valid IPv6 DNS server (e.g. 2606:4700:4700::1111).',
      confirmScheduledWipe: (names) => `Please confirm permanent erasure of the pools marked for wipe (${names}).`,
      invalidPoolName: 'Invalid pool name (2–32 chars: letters, digits, _ or -).',
      selectOneDisk: 'Please select at least one free drive or skip pool creation for now.',
      raidMinDisks: (raid, min) => `${raid} requires at least ${min} free drives.`,
      zfsRaid10Even: 'ZFS RAID10 (Striped Mirrors) requires an even number of at least 4 drives.',
      zfsRaidz3Min5: 'ZFS RAIDZ3 requires at least 5 free drives.',
      invalidShareName: 'Invalid share name (letters, digits, ., _, - only).',
      setupFailed: 'Setup failed.',
    },
    exec: {
      authClaim: 'Save Admin Password (Scrypt)',
      authVerify: 'Verify Admin Session',
      hostRegion: (h, tz) => `Apply Hostname (${h}), Language & Region (${tz})`,
      network: (i, v4, v6) => `Configure Network ${i} (IPv4: ${v4} · IPv6: ${v6})`,
      createUser: (u) => `Create NAS User “${u}”`,
      wipePool: (n, fs) => `Wipe Existing Pool “${n}” (${fs})`,
      importPool: (n, fs) => `Import Existing Pool “${n}” (${fs})`,
      createPool: (n, fs) => `Create Storage Pool “${n}” (${fs})`,
      createShare: (n, p) => `Create Initial Samba Share [${n}] (${p})`,
      services: 'Enable Selected System Services',
      finish: 'Finalize & Persist First-Run State',
      detailWebUserCreated: (u, r) => `Web user “${u}” added to sudoers${r ? ' · sudo -i active' : ''}`,
      detailAuthenticated: (u, r) => `Authenticated as ${u}${r ? ' (sudo -i)' : ''}`,
      detailExistingSession: 'Existing admin session active',
      detailPreviewUser: (u, r) => `Preview · Web user “${u}” (${r ? 'sudo -i' : 'Standard'})`,
      detailPartial: 'Partially applied',
      detailNetWritten: (i) => `20-arctis-${i}.network written`,
      detailNetFailed: 'Unable to update network',
      detailUserCreated: (u) => `User “${u}” created`,
      detailUserExists: 'User may already exist',
      detailPreviewCreated: (u) => `Preview: “${u}” created`,
      detailPoolMounted: (n) => `/mnt/${n} mounted`,
      detailPoolSkipped: 'Pool creation skipped',
      detailPoolCreatedPreview: (fs, n) => `${fs} pool “${n}” created`,
      detailShareSkipped: 'Share creation skipped',
      detailServicesStarted: (ok, tot, list) => `${ok}/${tot} services started (${list})`,
      detailNoExtraServices: 'No additional services selected',
      detailSavedLive: '/var/lib/arctisos/first-run.json saved',
      detailSavedPreview: 'Completed locally',
      poolImportedMsg: (n, m) => `Pool “${n}” imported (${m}).`,
      poolImportedPreview: (n) => `Preview: Pool “${n}” imported at /mnt/${n}.`,
      poolWipedMsg: (n) => `Pool “${n}” wiped — drives are now available for a new pool.`,
      poolWipedPreview: (n, d) => `Preview: Pool “${n}” wiped — drives (${d}) now free.`,
    },
  },

  fr: {
    stepCounter: (step, total) => `ÉTAPE ${step} SUR ${total} · CONFIGURATION INITIALE`,
    stepsNavAria: 'Étapes de configuration initiale',
    close: 'Fermer',
    skip: 'Ignorer',
    back: 'Retour',
    next: 'Continuer',
    modeLabel: 'Mode d’exécution',
    modeLive: 'Hôte Arch Live',
    modePreview: 'Aperçu',
    kernelLabel: 'Noyau',
    steps: {
      1: { title: 'Langue & Saisie', subtitle: 'Langue, clavier, fuseau & matériel' },
      2: { title: 'Administrateur', subtitle: 'Accès & utilisateur NAS' },
      3: { title: 'Système & Réseau', subtitle: 'Nom d’hôte, IPv4 & IPv6' },
      4: { title: 'Stockage & Services', subtitle: 'Pool, partage & services' },
      5: { title: 'Configurer', subtitle: 'Résumé & démarrage' },
    },
    pwStrength: {
      empty: 'Aucun mot de passe saisi',
      weak: 'Faible (min. 8 caractères)',
      medium: 'Moyen',
      good: 'Bon',
      strong: 'Fort',
    },
    step1: {
      heading: 'Bienvenue dans ArctisOS NAS',
      intro: 'Commencez par choisir la langue, le schéma de saisie (disposition clavier) et le fuseau horaire. Nous sécuriserons ensuite l’accès administrateur, le réseau et votre premier pool de stockage.',
      uiLangHeading: 'Langue de l’interface (WebUI & Assistant)',
      uiLangSub: 'Traduit immédiatement tout l’assistant d’installation et la WebUI.',
      localeInputHeading: 'Langue système, schéma de saisie & fuseau horaire',
      localeLabel: (c) => `Langue système / Locale POSIX (${c} langues)`,
      localePlaceholder: 'Rechercher une langue (ex. Français, Deutsch, English)...',
      localeAria: 'Choisir la langue système',
      keymapLabel: (c) => `Schéma de saisie / Disposition clavier (${c} dispositions)`,
      keymapPlaceholder: 'AZERTY, BÉPO, QWERTY, QWERTZ, Dvorak...',
      keymapAria: 'Choisir la disposition du clavier',
      timezoneLabel: (c) => `Fuseau horaire mondial (${c} zones IANA)`,
      timezonePlaceholder: 'Rechercher une ville, un pays ou UTC...',
      timezoneAria: 'Choisir le fuseau horaire',
      recommendedFor: (name) => `Recommandé pour ${name} :`,
      applyRecommended: 'Appliquer clavier & fuseau associés',
      recommendedApplied: 'Appliqué',
      appearanceHeading: 'Choisir l’apparence',
      appearanceSub: 'Modifiable à tout moment dans la barre supérieure.',
      themeDark: 'True OLED Dark',
      themeLight: 'DSM Clair',
      hwHeading: 'Matériel détecté',
      hwCpuRam: 'Processeur & Mémoire vive',
      hwCoresRam: (cores, ram) => `${cores} cœurs · ${ram} Go RAM`,
      hwPreviewCpu: '8 cœurs · 32 Go RAM (Aperçu)',
      hwDrives: 'Disques détectés',
      hwDrivesCount: (total, free) => `${total} disques · ${free} disponibles`,
      hwExistingPools: (c) => `${c} pools de données détectés · Racine protégée`,
      hwActivePools: (c) => `${c} pools actifs · Disque système protégé`,
      hwNetwork: 'Réseau principal',
      hwIfacesDetected: (c) => `${c} interfaces détectées`,
      hwSecurity: 'État de sécurité',
      hwSecUnset: 'Mot de passe admin non défini',
      hwSecConfigured: 'Mot de passe admin déjà configuré',
      hwSecPreview: 'Mode aperçu interactif',
      hwSecSub: 'Hachage Scrypt · Session Bearer en RAM',
    },
    step2: {
      claimTitle: 'Définir l’utilisateur Web Sudoers & 2 mots de passe',
      loginTitle: 'Connexion utilisateur Web & contexte Root (sudo -i)',
      activeTitle: (u) => `Session administrateur active (${u})`,
      previewTitle: 'Utilisateur Web Sudoers & 2 mots de passe (Aperçu)',
      claimSub: 'Crée le compte Linux dans wheel & /etc/sudoers.d/90-arctis-webuser avec un 2e mot de passe sudo distinct pour toutes les connexions.',
      loginSub: 'Requis afin d’exécuter les étapes suivantes directement sur l’hôte Arch Linux.',
      defaultSub: 'Un mot de passe WebUI et un 2e mot de passe Linux/sudo distincts protègent le contexte root (sudo -i).',
      webUserLabel: 'Nom d’utilisateur Web (ajouté à sudoers / wheel)',
      webUserPlaceholder: 'ex. nasadmin',
      pw1LoginLabel: '1er mot de passe : Connexion WebUI',
      pw1NewLabel: '1er mot de passe : Connexion WebUI (min. 8 caractères)',
      pw1Placeholder: 'Saisir le mot de passe WebUI...',
      pw1RepeatLabel: 'Confirmer le mot de passe WebUI',
      pw1RepeatPlaceholder: 'Répéter le mot de passe WebUI...',
      showPasswordsAria: 'Afficher ou masquer les mots de passe',
      pw2LoginLabel: '2e mot de passe : Linux & Sudo (sudo -i)',
      pw2NewLabel: '2e mot de passe : Linux & Sudo (sudo -i · distinct, min. 8 car.)',
      pw2Placeholder: 'Mot de passe sudo distinct pour le contexte root...',
      pw2RepeatLabel: 'Confirmer le 2e mot de passe (Sudo)',
      pw2RepeatPlaceholder: 'Répéter le mot de passe sudo...',
      rootContextTitle: 'Exécuter tous les processus de la session en contexte root (sudo -i)',
      rootContextSub: 'Recommandé pour l’installation initiale (pools, réseau, services). Modifiable lors des prochaines connexions.',
      alreadyAuth: (u, isRoot) => `Vous êtes déjà connecté en tant que ${u}${isRoot ? ' (contexte root sudo -i actif)' : ''} et pouvez continuer.`,
      firstUserToggleTitle: 'Créer un premier utilisateur NAS pour Samba/partages (optionnel)',
      firstUserToggleSub: 'Crée un compte Linux sans shell (/usr/bin/nologin) + mot de passe SMB optionnel.',
      usernameLabel: 'Nom d’utilisateur',
      usernamePlaceholder: 'ex. claire',
      fullNameLabel: 'Nom complet',
      fullNamePlaceholder: 'Nom complet',
      smbPassLabel: 'Mot de passe SMB (optionnel)',
      smbPassPlaceholder: 'Min. 6 caractères',
    },
    step3: {
      identityHeading: 'Identité du serveur (Nom d’hôte)',
      hostnameLabel: 'Nom d’hôte NAS',
      hostnameHint: 'Autorisé : lettres minuscules (a–z), chiffres (0–9), tiret et point.',
      regionSummaryLabel: 'Langue, clavier et fuseau sélectionnés (Étape 1)',
      changeRegionBtn: 'Modifier',
      networkHeading: 'Configuration réseau (systemd-networkd)',
      ifaceLabel: 'Interface réseau',
      ipv4ModeLabel: 'Mode IPv4',
      ipv6ModeLabel: 'Mode IPv6',
      keepUnchanged: 'Ne pas modifier',
      dhcpv4Auto: 'DHCPv4 (Automatique)',
      staticIpv4: 'Manuel / IPv4 statique',
      slaacOption: 'SLAAC (Annonce routeur)',
      dhcpv6Option: 'DHCPv6 (Automatique)',
      staticIpv6: 'Manuel / IPv6 statique',
      disableIpv6: 'Désactiver IPv6',
      ipv4CidrLabel: 'IPv4 / CIDR',
      ipv4GwLabel: 'Passerelle IPv4',
      ipv4DnsLabel: 'Serveur DNS IPv4',
      ipv6CidrLabel: 'IPv6 / Préfixe (CIDR)',
      ipv6GwLabel: 'Passerelle IPv6 (optionnel)',
      ipv6GwPlaceholder: 'fe80::1 ou fd00::1',
      ipv6DnsLabel: 'Serveur DNS IPv6 (optionnel)',
    },
    step4: {
      existingPoolsHeading: (c) => `Pools de stockage existants détectés (${c})`,
      existingPoolsSub: 'Vous pouvez importer ou conserver les pools existants, ou les effacer proprement pour réutiliser les disques. Les disques système restent protégés.',
      mountedLabel: (mp) => `Monté (${mp})`,
      unmountedImportable: 'Non monté · Importable',
      devicesDetected: 'Disques détectés',
      actionForPoolAria: (n) => `Action pour le pool ${n}`,
      actionKeepMounted: 'Conserver',
      actionKeepUnmounted: 'Laisser inchangé',
      actionImportOnApply: 'Importer à l’installation',
      actionWipeOnApply: 'Effacer (wipe) à l’installation',
      importNowBtn: 'Importer maintenant',
      wipeNowBtn: 'Effacer maintenant',
      wipeWarnPrefix: 'Toutes les données sur',
      wipeWarnSuffix: 'seront définitivement effacées. Saisissez WIPE :',
      wipeConfirmBtn: 'Effacer définitivement',
      scheduledWipeConfirm: (names) => `Je confirme que les pools marqués (${names}) seront définitivement effacés lors de la configuration.`,
      createPoolTitle: 'Formater et monter le premier pool maintenant',
      freeDisksAvail: (c) => `${c} disques libres détectés. Les disques système restent protégés.`,
      allDisksInPools: 'Tous les disques appartiennent à des pools existants — importez ou effacez-les ci-dessus pour reformater.',
      noFreeDisks: 'Aucun disque libre disponible — vous pourrez créer un pool plus tard dans le Gestionnaire de stockage.',
      poolNameLabel: 'Nom du pool',
      fsLabel: 'Système de fichiers',
      raidLabel: 'Profil RAID',
      fsBtrfs: 'Btrfs (Instantanés + zstd)',
      fsZfs: 'OpenZFS (RAIDZ1/2/3 + lz4)',
      fsXfs: 'XFS (+ mdadm RAID 0/1/5/6/10)',
      btrfsRaid56Note: (raid) => `Remarque : avec Btrfs ${raid}, les métadonnées sont créées en RAID1C3 (protection write-hole). Pour 4+ disques, OpenZFS RAIDZ1/RAIDZ2 ou XFS + mdadm RAID5/6 est recommandé.`,
      selectDisksLabel: 'Sélectionner les disques (seront formatés)',
      deselectAll: 'Tout désélectionner',
      selectAllFree: (c) => `Tout sélectionner (${c})`,
      selectedUsable: (c, tb) => `${c} choisis · Utilisable : env. ${tb} To`,
      firstShareTitle: 'Créer le premier partage Samba',
      sharePathPrefix: 'Chemin :',
      coreServicesTitle: 'Activer les services de base au démarrage',
      raidOptions: {
        btrfsSingle: 'Single / JBOD (1+ disque)',
        btrfsRaid0: 'RAID0 Stripe (2+ disques)',
        btrfsRaid1: 'RAID1 Miroir (2+ disques · 1 panne)',
        btrfsRaid1c3: 'RAID1C3 Triple (3+ disques · 2 pannes)',
        btrfsRaid1c4: 'RAID1C4 Quadruple (4+ disques · 3 pannes)',
        btrfsRaid10: 'RAID10 Stripe+Miroir (4+ disques)',
        btrfsRaid5: 'RAID5 Parité (3+ disques · 1 panne)',
        btrfsRaid6: 'RAID6 Double parité (4+ disques · 2 pannes)',
        zfsSingle: 'Stripe / JBOD (1+ disque)',
        zfsMirror: 'ZFS Mirror / RAID1 (2+ disques)',
        zfsRaid10: 'ZFS RAID10 Miroirs agrégés (4+ pairs)',
        zfsRaidz1: 'RAIDZ1 (3+ disques · 1 panne)',
        zfsRaidz2: 'RAIDZ2 (4+ disques · 2 pannes)',
        zfsRaidz3: 'RAIDZ3 (5+ disques · 3 pannes)',
        xfsSingle: 'Volume unique (1 disque)',
        xfsRaid0: 'mdadm RAID0 + XFS (2+ disques)',
        xfsRaid1: 'mdadm RAID1 + XFS (2+ disques · 1 panne)',
        xfsRaid5: 'mdadm RAID5 + XFS (3+ disques · 1 panne)',
        xfsRaid6: 'mdadm RAID6 + XFS (4+ disques · 2 pannes)',
        xfsRaid10: 'mdadm RAID10 + XFS (4+ disques)',
      },
    },
    step5: {
      summaryRegion: 'Hôte, Langue & Saisie',
      summarySecurity: 'Sécurité administrateur',
      secWillSave: 'Nouveau mot de passe admin Scrypt enregistré',
      secAuthenticated: 'Authentifié',
      secPreview: 'Configuration aperçu',
      summaryNetwork: (iface) => `Réseau (${iface})`,
      unchanged: 'Inchangé',
      off: 'Désactivé',
      summaryStorage: 'Stockage & Partage',
      storageLater: 'Configurer plus tard',
      noNewPool: 'Aucun nouveau pool',
      newPoolSummary: (fs, raid, name, c) => `Nouveau : ${fs} ${raid} « ${name} » (${c} disques)`,
      doneBannerTitle: 'Configuration initiale terminée avec succès',
      doneBannerSub: 'Votre NAS ArctisOS est prêt. Vous pouvez maintenant ouvrir le bureau WebUI.',
      applyingBtn: 'Configuration d’ArctisOS...',
      applyNowBtn: 'Configurer ArctisOS maintenant',
      openDesktopBtn: 'Ouvrir le bureau ArctisOS',
    },
    errors: {
      needStep2AuthClaim: 'Veuillez d’abord définir l’utilisateur Web et les 2 mots de passe à l’étape 2.',
      needStep2AuthLogin: 'Veuillez d’abord saisir le mot de passe WebUI à l’étape 2.',
      wipeKeywordRequired: 'Veuillez saisir exactement « WIPE » pour confirmer l’effacement.',
      importFailed: (n) => `Échec de l’importation de « ${n} ».`,
      wipeFailed: (n) => `Échec de l’effacement de « ${n} ».`,
      invalidWebUser: 'Nom d’utilisateur Web invalide (2–31 car. : a-z, 0-9, _ ou -, pas de compte système comme root).',
      pw1Min8: 'Veuillez définir un mot de passe WebUI d’au moins 8 caractères.',
      pw1Mismatch: 'Les deux mots de passe WebUI ne correspondent pas.',
      pw2Min8: 'Veuillez définir un 2e mot de passe (Linux & Sudo / sudo -i) d’au moins 8 caractères.',
      pw2Mismatch: 'Les deux mots de passe sudo ne correspondent pas.',
      pwSameError: 'Le 2e mot de passe (Linux/Sudo) doit être différent du mot de passe WebUI.',
      pw1LoginMin6: 'Veuillez saisir le mot de passe WebUI existant pour vous authentifier.',
      pw2LoginMin6: 'Veuillez saisir le 2e mot de passe (Linux/Sudo) pour le contexte root (sudo -i).',
      invalidNasUser: 'Nom d’utilisateur NAS invalide (lettres minuscules, chiffres, _ ou - uniquement).',
      invalidHostname: 'Nom d’hôte invalide (autorisé : a-z, 0-9, tiret, point).',
      invalidIpv4Cidr: 'Veuillez saisir une adresse IPv4 CIDR valide (ex. 192.168.10.50/24).',
      invalidIpv6Cidr: 'Veuillez saisir une adresse IPv6 CIDR valide (ex. fd00::10/64).',
      invalidIpv6Gw: 'Veuillez saisir une passerelle IPv6 valide (ex. fe80::1).',
      invalidIpv6Dns: 'Veuillez saisir un serveur DNS IPv6 valide (ex. 2606:4700:4700::1111).',
      confirmScheduledWipe: (names) => `Veuillez confirmer l’effacement définitif des pools sélectionnés (${names}).`,
      invalidPoolName: 'Nom de pool invalide (2–32 car. : lettres, chiffres, _ ou -).',
      selectOneDisk: 'Veuillez sélectionner au moins un disque libre ou ignorer la création du pool.',
      raidMinDisks: (raid, min) => `${raid} nécessite au moins ${min} disques libres.`,
      zfsRaid10Even: 'ZFS RAID10 nécessite un nombre pair d’au moins 4 disques.',
      zfsRaidz3Min5: 'ZFS RAIDZ3 nécessite au moins 5 disques libres.',
      invalidShareName: 'Nom de partage invalide (lettres, chiffres, ., _, - uniquement).',
      setupFailed: 'La configuration a échoué.',
    },
    exec: {
      authClaim: 'Enregistrer le mot de passe admin (Scrypt)',
      authVerify: 'Vérifier la session administrateur',
      hostRegion: (h, tz) => `Appliquer nom d’hôte (${h}), langue & région (${tz})`,
      network: (i, v4, v6) => `Configurer le réseau ${i} (IPv4 : ${v4} · IPv6 : ${v6})`,
      createUser: (u) => `Créer l’utilisateur NAS « ${u} »`,
      wipePool: (n, fs) => `Effacer le pool existant « ${n} » (${fs})`,
      importPool: (n, fs) => `Importer le pool existant « ${n} » (${fs})`,
      createPool: (n, fs) => `Créer le pool de stockage « ${n} » (${fs})`,
      createShare: (n, p) => `Premier partage Samba [${n}] (${p})`,
      services: 'Activer les services système sélectionnés',
      finish: 'Finaliser et enregistrer la configuration initiale',
      detailWebUserCreated: (u, r) => `Utilisateur Web « ${u} » ajouté à sudoers${r ? ' · sudo -i actif' : ''}`,
      detailAuthenticated: (u, r) => `Authentifié en tant que ${u}${r ? ' (sudo -i)' : ''}`,
      detailExistingSession: 'Session admin existante active',
      detailPreviewUser: (u, r) => `Aperçu · Utilisateur Web « ${u} » (${r ? 'sudo -i' : 'Standard'})`,
      detailPartial: 'Partiellement appliqué',
      detailNetWritten: (i) => `20-arctis-${i}.network écrit`,
      detailNetFailed: 'Impossible de modifier le réseau',
      detailUserCreated: (u) => `Utilisateur « ${u} » créé`,
      detailUserExists: 'L’utilisateur existe peut-être déjà',
      detailPreviewCreated: (u) => `Aperçu : « ${u} » créé`,
      detailPoolMounted: (n) => `/mnt/${n} monté`,
      detailPoolSkipped: 'Création du pool ignorée',
      detailPoolCreatedPreview: (fs, n) => `Pool ${fs} « ${n} » créé`,
      detailShareSkipped: 'Création du partage ignorée',
      detailServicesStarted: (ok, tot, list) => `${ok}/${tot} services démarrés (${list})`,
      detailNoExtraServices: 'Aucun service supplémentaire sélectionné',
      detailSavedLive: '/var/lib/arctisos/first-run.json enregistré',
      detailSavedPreview: 'Terminé localement',
      poolImportedMsg: (n, m) => `Pool « ${n} » importé (${m}).`,
      poolImportedPreview: (n) => `Aperçu : Pool « ${n} » importé sous /mnt/${n}.`,
      poolWipedMsg: (n) => `Pool « ${n} » effacé — les disques sont désormais libres.`,
      poolWipedPreview: (n, d) => `Aperçu : Pool « ${n} » effacé — disques (${d}) libres.`,
    },
  },

  it: {
    stepCounter: (step, total) => `PASSAGGIO ${step} DI ${total} · CONFIGURAZIONE INIZIALE`,
    stepsNavAria: 'Passaggi configurazione iniziale',
    close: 'Chiudi',
    skip: 'Salta',
    back: 'Indietro',
    next: 'Avanti',
    modeLabel: 'Modalità',
    modeLive: 'Host Arch Live',
    modePreview: 'Anteprima',
    kernelLabel: 'Kernel',
    steps: {
      1: { title: 'Lingua e Input', subtitle: 'Lingua, tastiera, fuso e hardware' },
      2: { title: 'Amministratore', subtitle: 'Accesso e utente NAS' },
      3: { title: 'Sistema e Rete', subtitle: 'Hostname, IPv4 e IPv6' },
      4: { title: 'Storage e Servizi', subtitle: 'Pool, condivisione e servizi' },
      5: { title: 'Configura', subtitle: 'Riepilogo e avvio' },
    },
    pwStrength: {
      empty: 'Nessuna password inserita',
      weak: 'Debole (min. 8 caratteri)',
      medium: 'Media',
      good: 'Buona',
      strong: 'Forte',
    },
    step1: {
      heading: 'Benvenuto in ArctisOS NAS',
      intro: 'Scegli innanzitutto la lingua, lo schema di input (layout tastiera) e il fuso orario. Successivamente proteggeremo l’accesso amministratore, configureremo la rete e il primo pool di archiviazione.',
      uiLangHeading: 'Lingua dell’interfaccia (WebUI e Procedura guidata)',
      uiLangSub: 'Traduce immediatamente l’intera procedura di installazione e la WebUI.',
      localeInputHeading: 'Lingua di sistema, schema di input e fuso orario',
      localeLabel: (c) => `Lingua di sistema / Locale POSIX (${c} lingue)`,
      localePlaceholder: 'Cerca lingua (es. Italiano, Deutsch, English, Français)...',
      localeAria: 'Seleziona lingua di sistema',
      keymapLabel: (c) => `Schema di input / Layout tastiera (${c} layout)`,
      keymapPlaceholder: 'QWERTY, QWERTZ, AZERTY, Dvorak, Colemak...',
      keymapAria: 'Seleziona layout tastiera',
      timezoneLabel: (c) => `Fuso orario mondiale (${c} zone IANA)`,
      timezonePlaceholder: 'Cerca città, paese o offset UTC...',
      timezoneAria: 'Seleziona fuso orario',
      recommendedFor: (name) => `Consigliato per ${name}:`,
      applyRecommended: 'Applica layout e fuso orario corrispondenti',
      recommendedApplied: 'Applicato',
      appearanceHeading: 'Scegli aspetto',
      appearanceSub: 'Modificabile in qualsiasi momento dalla barra superiore.',
      themeDark: 'True OLED Dark',
      themeLight: 'DSM Chiaro',
      hwHeading: 'Hardware rilevato',
      hwCpuRam: 'Processore e Memoria',
      hwCoresRam: (cores, ram) => `${cores} core · ${ram} GB RAM`,
      hwPreviewCpu: '8 core · 32 GB RAM (Anteprima)',
      hwDrives: 'Unità rilevate',
      hwDrivesCount: (total, free) => `${total} dispositivi · ${free} disponibili`,
      hwExistingPools: (c) => `${c} pool dati esistenti rilevati · Root protetto`,
      hwActivePools: (c) => `${c} pool attivi · Unità di sistema protetta`,
      hwNetwork: 'Rete principale',
      hwIfacesDetected: (c) => `${c} interfacce rilevate`,
      hwSecurity: 'Stato sicurezza',
      hwSecUnset: 'Password amministratore non ancora impostata',
      hwSecConfigured: 'Password amministratore già configurata',
      hwSecPreview: 'Modalità anteprima interattiva',
      hwSecSub: 'Hash password Scrypt · Sessione Bearer in RAM',
    },
    step2: {
      claimTitle: 'Configura utente Web Sudoers dedicato e 2 password',
      loginTitle: 'Accedi come utente Web e scegli contesto Root (sudo -i)',
      activeTitle: (u) => `Sessione amministratore attiva (${u})`,
      previewTitle: 'Utente Web Sudoers dedicato e 2 password (Anteprima)',
      claimSub: 'Crea l’account Linux in wheel e /etc/sudoers.d/90-arctis-webuser con una 2ª password sudo separata per tutti gli accessi futuri.',
      loginSub: 'Necessario affinché i passaggi successivi vengano eseguiti direttamente sull’host Arch Linux.',
      defaultSub: 'Una password WebUI e una 2ª password Linux/sudo separate proteggono il contesto root (sudo -i).',
      webUserLabel: 'Nome utente Web (aggiunto a sudoers / wheel)',
      webUserPlaceholder: 'es. nasadmin',
      pw1LoginLabel: '1ª Password: Login WebUI',
      pw1NewLabel: '1ª Password: Login WebUI (min. 8 caratteri)',
      pw1Placeholder: 'Inserisci password login WebUI...',
      pw1RepeatLabel: 'Ripeti password WebUI',
      pw1RepeatPlaceholder: 'Conferma password WebUI...',
      showPasswordsAria: 'Mostra o nascondi password',
      pw2LoginLabel: '2ª Password: Linux & Sudo (sudo -i)',
      pw2NewLabel: '2ª Password: Linux & Sudo (sudo -i · diversa, min. 8 car.)',
      pw2Placeholder: 'Password sudo separata per il contesto root...',
      pw2RepeatLabel: 'Ripeti 2ª Password (Sudo)',
      pw2RepeatPlaceholder: 'Conferma password sudo...',
      rootContextTitle: 'Esegui tutti i processi della sessione corrente nel contesto root (sudo -i)',
      rootContextSub: 'Consigliato per la configurazione iniziale (pool, rete, servizi). Modificabile a ogni accesso successivo.',
      alreadyAuth: (u, isRoot) => `Hai già effettuato l’accesso come ${u}${isRoot ? ' (contesto root sudo -i attivo)' : ''} e puoi procedere.`,
      firstUserToggleTitle: 'Crea il primo utente NAS per condivisioni Samba/file (opzionale)',
      firstUserToggleSub: 'Crea un account Linux senza shell (/usr/bin/nologin) + password SMB opzionale.',
      usernameLabel: 'Nome utente',
      usernamePlaceholder: 'es. marco',
      fullNameLabel: 'Nome visualizzato',
      fullNamePlaceholder: 'Nome completo',
      smbPassLabel: 'Password SMB (opzionale)',
      smbPassPlaceholder: 'Min. 6 caratteri',
    },
    step3: {
      identityHeading: 'Identità del server (Hostname)',
      hostnameLabel: 'Hostname NAS',
      hostnameHint: 'Consentiti: lettere minuscole (a–z), cifre (0–9), trattino e punto.',
      regionSummaryLabel: 'Lingua, tastiera e fuso orario selezionati (Passaggio 1)',
      changeRegionBtn: 'Modifica',
      networkHeading: 'Configurazione di rete (systemd-networkd)',
      ifaceLabel: 'Interfaccia di rete',
      ipv4ModeLabel: 'Modalità IPv4',
      ipv6ModeLabel: 'Modalità IPv6',
      keepUnchanged: 'Lascia invariato',
      dhcpv4Auto: 'DHCPv4 (Automatico)',
      staticIpv4: 'Manuale / IPv4 statico',
      slaacOption: 'SLAAC (Router Advertisement)',
      dhcpv6Option: 'DHCPv6 (Automatico)',
      staticIpv6: 'Manuale / IPv6 statico',
      disableIpv6: 'Disabilita IPv6',
      ipv4CidrLabel: 'IPv4 / CIDR',
      ipv4GwLabel: 'Gateway IPv4',
      ipv4DnsLabel: 'Server DNS IPv4',
      ipv6CidrLabel: 'IPv6 / Prefisso (CIDR)',
      ipv6GwLabel: 'Gateway IPv6 (opzionale)',
      ipv6GwPlaceholder: 'fe80::1 oppure fd00::1',
      ipv6DnsLabel: 'Server DNS IPv6 (opzionale)',
    },
    step4: {
      existingPoolsHeading: (c) => `Pool di archiviazione esistenti rilevati (${c})`,
      existingPoolsSub: 'Puoi importare o mantenere i pool dati esistenti, oppure formattarli (wipe) per riutilizzare i dischi. Le unità di sistema restano protette.',
      mountedLabel: (mp) => `Montato (${mp})`,
      unmountedImportable: 'Non montato · Importabile',
      devicesDetected: 'Dispositivi rilevati',
      actionForPoolAria: (n) => `Azione per il pool ${n}`,
      actionKeepMounted: 'Mantieni',
      actionKeepUnmounted: 'Lascia invariato',
      actionImportOnApply: 'Importa durante la configurazione',
      actionWipeOnApply: 'Cancella (wipe) durante la configurazione',
      importNowBtn: 'Importa ora',
      wipeNowBtn: 'Cancella ora',
      wipeWarnPrefix: 'Tutti i dati su',
      wipeWarnSuffix: 'verranno eliminati definitivamente. Digita WIPE:',
      wipeConfirmBtn: 'Cancella definitivamente',
      scheduledWipeConfirm: (names) => `Confermo che i pool contrassegnati (${names}) verranno cancellati definitivamente durante la configurazione.`,
      createPoolTitle: 'Formatta e monta il primo pool di archiviazione ora',
      freeDisksAvail: (c) => `${c} unità libere rilevate. Le unità di sistema/avvio restano protette.`,
      allDisksInPools: 'Tutte le unità appartengono a pool esistenti — importale o cancellale sopra per riformattare.',
      noFreeDisks: 'Nessuna unità libera disponibile — puoi creare un pool in seguito nel Gestore Archiviazione.',
      poolNameLabel: 'Nome Pool',
      fsLabel: 'File System',
      raidLabel: 'Profilo RAID',
      fsBtrfs: 'Btrfs (Snapshot + zstd)',
      fsZfs: 'OpenZFS (RAIDZ1/2/3 + lz4)',
      fsXfs: 'XFS (+ mdadm RAID 0/1/5/6/10)',
      btrfsRaid56Note: (raid) => `Nota: con Btrfs ${raid}, i metadati vengono creati automaticamente in RAID1C3 (protezione write-hole). Con 4+ dischi si consiglia OpenZFS RAIDZ1/RAIDZ2 o XFS + mdadm RAID5/6.`,
      selectDisksLabel: 'Seleziona unità (verranno formattate)',
      deselectAll: 'Deseleziona tutte',
      selectAllFree: (c) => `Seleziona tutte le ${c} libere`,
      selectedUsable: (c, tb) => `${c} selezionate · Utilizzabile: circa ${tb} TB`,
      firstShareTitle: 'Crea la prima condivisione Samba',
      sharePathPrefix: 'Percorso:',
      coreServicesTitle: 'Abilita servizi di base all’avvio',
      raidOptions: {
        btrfsSingle: 'Single / JBOD (1+ disco)',
        btrfsRaid0: 'RAID0 Stripe (2+ dischi)',
        btrfsRaid1: 'RAID1 Mirror (2+ dischi · 1 guasto)',
        btrfsRaid1c3: 'RAID1C3 Triplo (3+ dischi · 2 guasti)',
        btrfsRaid1c4: 'RAID1C4 Quadruplo (4+ dischi · 3 guasti)',
        btrfsRaid10: 'RAID10 Stripe+Mirror (4+ dischi)',
        btrfsRaid5: 'RAID5 Parità (3+ dischi · 1 guasto)',
        btrfsRaid6: 'RAID6 Doppia parità (4+ dischi · 2 guasti)',
        zfsSingle: 'Stripe / JBOD (1+ disco)',
        zfsMirror: 'ZFS Mirror / RAID1 (2+ dischi)',
        zfsRaid10: 'ZFS RAID10 Mirror distribuiti (4+ pari)',
        zfsRaidz1: 'RAIDZ1 (3+ dischi · 1 guasto)',
        zfsRaidz2: 'RAIDZ2 (4+ dischi · 2 guasti)',
        zfsRaidz3: 'RAIDZ3 (5+ dischi · 3 guasti)',
        xfsSingle: 'Volume singolo (1 disco)',
        xfsRaid0: 'mdadm RAID0 + XFS (2+ dischi)',
        xfsRaid1: 'mdadm RAID1 + XFS (2+ dischi · 1 guasto)',
        xfsRaid5: 'mdadm RAID5 + XFS (3+ dischi · 1 guasto)',
        xfsRaid6: 'mdadm RAID6 + XFS (4+ dischi · 2 guasti)',
        xfsRaid10: 'mdadm RAID10 + XFS (4+ dischi)',
      },
    },
    step5: {
      summaryRegion: 'Hostname, Lingua e Input',
      summarySecurity: 'Sicurezza amministratore',
      secWillSave: 'Nuova password admin Scrypt verrà salvata',
      secAuthenticated: 'Autenticato',
      secPreview: 'Configurazione anteprima',
      summaryNetwork: (iface) => `Rete (${iface})`,
      unchanged: 'Invariato',
      off: 'Disattivato',
      summaryStorage: 'Storage e Condivisione',
      storageLater: 'Configura storage più tardi',
      noNewPool: 'Nessun nuovo pool',
      newPoolSummary: (fs, raid, name, c) => `Nuovo: ${fs} ${raid} «${name}» (${c} dischi)`,
      doneBannerTitle: 'Configurazione iniziale completata con successo',
      doneBannerSub: 'Il tuo NAS ArctisOS è pronto. Ora puoi aprire il desktop WebUI completo.',
      applyingBtn: 'Configurazione di ArctisOS...',
      applyNowBtn: 'Configura ArctisOS ora',
      openDesktopBtn: 'Apri desktop ArctisOS',
    },
    errors: {
      needStep2AuthClaim: 'Imposta prima utente Web, password WebUI e 2ª password sudo nel Passaggio 2.',
      needStep2AuthLogin: 'Inserisci prima la password WebUI nel Passaggio 2.',
      wipeKeywordRequired: 'Digita esattamente «WIPE» per confermare la cancellazione.',
      importFailed: (n) => `Importazione di «${n}» non riuscita.`,
      wipeFailed: (n) => `Cancellazione di «${n}» non riuscita.`,
      invalidWebUser: 'Nome utente Web non valido (2–31 caratteri: a-z, 0-9, _ o -, nessun account di sistema come root).',
      pw1Min8: 'Imposta una password di accesso WebUI di almeno 8 caratteri.',
      pw1Mismatch: 'Le due password WebUI non corrispondono.',
      pw2Min8: 'Imposta una 2ª password (Linux & Sudo / sudo -i) di almeno 8 caratteri.',
      pw2Mismatch: 'Le due password sudo non corrispondono.',
      pwSameError: 'La 2ª password (Linux/Sudo) deve essere diversa dalla password WebUI.',
      pw1LoginMin6: 'Inserisci la password WebUI esistente per l’autenticazione.',
      pw2LoginMin6: 'Inserisci la 2ª password (Linux/Sudo) per il contesto root (sudo -i).',
      invalidNasUser: 'Nome utente NAS non valido (solo lettere minuscole, cifre, _ o -).',
      invalidHostname: 'Hostname non valido (consentiti: a-z, 0-9, trattino, punto).',
      invalidIpv4Cidr: 'Inserisci un indirizzo IPv4 CIDR valido (es. 192.168.10.50/24).',
      invalidIpv6Cidr: 'Inserisci un indirizzo IPv6 CIDR valido (es. fd00::10/64).',
      invalidIpv6Gw: 'Inserisci un gateway IPv6 valido (es. fe80::1).',
      invalidIpv6Dns: 'Inserisci un server DNS IPv6 valido (es. 2606:4700:4700::1111).',
      confirmScheduledWipe: (names) => `Conferma la cancellazione definitiva dei pool selezionati (${names}).`,
      invalidPoolName: 'Nome pool non valido (2–32 caratteri: lettere, cifre, _ o -).',
      selectOneDisk: 'Seleziona almeno un’unità libera oppure salta la creazione del pool.',
      raidMinDisks: (raid, min) => `${raid} richiede almeno ${min} unità libere.`,
      zfsRaid10Even: 'ZFS RAID10 richiede un numero pari di almeno 4 unità.',
      zfsRaidz3Min5: 'ZFS RAIDZ3 richiede almeno 5 unità libere.',
      invalidShareName: 'Nome condivisione non valido (solo lettere, cifre, ., _, -).',
      setupFailed: 'Configurazione non riuscita.',
    },
    exec: {
      authClaim: 'Salva password amministratore (Scrypt)',
      authVerify: 'Verifica sessione amministratore',
      hostRegion: (h, tz) => `Applica hostname (${h}), lingua e regione (${tz})`,
      network: (i, v4, v6) => `Configura rete ${i} (IPv4: ${v4} · IPv6: ${v6})`,
      createUser: (u) => `Crea utente NAS «${u}»`,
      wipePool: (n, fs) => `Cancella pool esistente «${n}» (${fs})`,
      importPool: (n, fs) => `Importa pool esistente «${n}» (${fs})`,
      createPool: (n, fs) => `Crea pool di archiviazione «${n}» (${fs})`,
      createShare: (n, p) => `Prima condivisione Samba [${n}] (${p})`,
      services: 'Abilita servizi di sistema selezionati',
      finish: 'Completa e salva la configurazione iniziale',
      detailWebUserCreated: (u, r) => `Utente Web «${u}» aggiunto a sudoers${r ? ' · sudo -i attivo' : ''}`,
      detailAuthenticated: (u, r) => `Autenticato come ${u}${r ? ' (sudo -i)' : ''}`,
      detailExistingSession: 'Sessione admin esistente attiva',
      detailPreviewUser: (u, r) => `Anteprima · Utente Web «${u}» (${r ? 'sudo -i' : 'Standard'})`,
      detailPartial: 'Applicato parzialmente',
      detailNetWritten: (i) => `20-arctis-${i}.network scritto`,
      detailNetFailed: 'Impossibile modificare la rete',
      detailUserCreated: (u) => `Utente «${u}» creato`,
      detailUserExists: 'L’utente potrebbe esistere già',
      detailPreviewCreated: (u) => `Anteprima: «${u}» creato`,
      detailPoolMounted: (n) => `/mnt/${n} montato`,
      detailPoolSkipped: 'Creazione pool saltata',
      detailPoolCreatedPreview: (fs, n) => `Pool ${fs} «${n}» creato`,
      detailShareSkipped: 'Creazione condivisione saltata',
      detailServicesStarted: (ok, tot, list) => `${ok}/${tot} servizi avviati (${list})`,
      detailNoExtraServices: 'Nessun servizio aggiuntivo selezionato',
      detailSavedLive: '/var/lib/arctisos/first-run.json salvato',
      detailSavedPreview: 'Completato localmente',
      poolImportedMsg: (n, m) => `Pool «${n}» importato (${m}).`,
      poolImportedPreview: (n) => `Anteprima: Pool «${n}» importato in /mnt/${n}.`,
      poolWipedMsg: (n) => `Pool «${n}» cancellato — le unità sono ora disponibili.`,
      poolWipedPreview: (n, d) => `Anteprima: Pool «${n}» cancellato — unità (${d}) libere.`,
    },
  },
};

export function getFirstRunTranslations(lang: AppLanguage): FirstRunTranslationBundle {
  if (FIRST_RUN_TRANSLATIONS[lang]) {
    return FIRST_RUN_TRANSLATIONS[lang];
  }
  const base = FIRST_RUN_TRANSLATIONS.en;
  const tr = (deKey: string, enFallback: string) =>
    translateArchLexiconExact(deKey, lang) || enFallback;

  return {
    ...base,
    close: tr('Schließen', base.close),
    skip: tr('Überspringen', base.skip),
    back: tr('Zurück', base.back),
    next: tr('Weiter', base.next),
    steps: {
      1: { title: tr('Sprache & Eingabe', base.steps[1].title), subtitle: base.steps[1].subtitle },
      2: { title: tr('Administrator', base.steps[2].title), subtitle: base.steps[2].subtitle },
      3: { title: tr('System & Netz', base.steps[3].title), subtitle: base.steps[3].subtitle },
      4: { title: tr('Speicher & Dienste', base.steps[4].title), subtitle: base.steps[4].subtitle },
      5: { title: tr('Einrichten', base.steps[5].title), subtitle: base.steps[5].subtitle },
    },
    step1: {
      ...base.step1,
      heading: tr('Willkommen bei ArctisOS NAS', base.step1.heading),
      keymapLabel: (c) => `${tr('Tastaturlayout', 'Keyboard Layout')} (${c})`,
      timezoneLabel: (c) => `${tr('Zeitzone', 'Timezone')} (${c})`,
      hwDrives: tr('Laufwerke', base.step1.hwDrives),
      hwNetwork: tr('Netzwerk', base.step1.hwNetwork),
    },
  };
}

