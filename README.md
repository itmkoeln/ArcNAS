# ArctisOS NAS (`v3.23.0` · *Arktika Pluvio*)

![Version](https://img.shields.io/badge/version-3.23.0-black?style=flat-square)
![Codename](https://img.shields.io/badge/codename-Arktika%20Pluvio-111111?style=flat-square)
![License: MIT](https://img.shields.io/badge/License-MIT-white?style=flat-square)
![Node](https://img.shields.io/badge/node-%3E%3D20-black?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-black?style=flat-square)

**ArctisOS NAS** ist eine moderne Arch-Linux-NAS-Steuerzentrale im True-OLED-Desktop-Design (`#000000`) mit vollwertigem Live-Arch-Host-Backend (`src/server/arctis-server.mjs`), ZFS-Verschlüsselung & TPM2-Key-Escrow-Studio, Time-Machine-/Borg-/Restic-Client-Backup-Zentrale, Heimnetz-DNS-, Ad-Blocker- & Split-Horizon-DHCP-Studio, Lokaler Container-Registry / Pacman-LAN-Cache & Git-Spiegel, KVM-Cloud-Init-Vorlagen & Labor-Sandboxes, Proaktivem Sicherheits-Härtungs- & Intrusion-Wächter, Offsite 3-2-1 Air-Gap-Tresor, Alltags-Fokus-Deck, Interaktiver Live-Topologie, Circle Dock 2.0, SHA-256 Nachweis-Tresor und 3-Runden Pre-Shipment Release-Audit.

---

## Highlights (v3.23.0 „Arktika Pluvio“ — Goldregenpfeifer)

### Heimnetz-Infrastruktur, Verschlüsselung, Client-Backups & KVM-Labor
- **ZFS-Verschlüsselung, TPM2-Autounlock & Key-Escrow-Studio (`ZfsTpmKeyEscrowModal`)**: Native ZFS AES-256-GCM Datasets, TPM2-PCR-Bindung (`0+2+7`), Sperr-/Entsperr-Steuerung, Offline-Notfall-Escrow, `systemd-cryptenroll`-Skriptgenerator und SHA-256 Nachweis (`/api/zfs-tpm-keyescrow/*`).
- **Time-Machine-, Borg- & Restic-Client-Backup-Zentrale (`ClientBackupHubModal`)**: Einheitliche Sicherung von macOS-, Linux- und Windows-Clients mit ZFS-Quotas, Pfad-Schutz, Setup-Snippets und Prüfsummen-Verify (`/api/client-backup-hub/*`).
- **Heimnetz-DNS, Ad-Blocker & Split-Horizon-DHCP-Studio (`LanDnsAdblockModal`)**: Lokale `.lan`-A/AAAA-Records, DNS-Blocklisten mit Blockrate-Telemetrie, DoT/DoH-Upstream, statische DHCP-Leases mit RFC1918-/MAC-Validierung und Unbound-/dnsmasq-Konfig-Export (`/api/lan-dns-adblock/*`).
- **Lokale Container-Registry, Pacman-LAN-Cache & Git-Spiegel (`LocalRegistryMirrorModal`)**: Lokale OCI-Registry, Arch Pacman-LAN-Cache & Offline-Git-Spiegel mit strikter SSRF-Upstream-Sperre, Cache-Quotas und Garbage Collection (`/api/local-registry-mirror/*`).
- **KVM-Cloud-Init-Vorlagen, Test-Klone & Labor-Sandboxes (`KvmCloudInitSandboxModal`)**: ZFS-Copy-on-Write Test-Klone, gehärtetes Cloud-Init-YAML, Snapshot-Rollback & Produktiv-VM-Schutz (`/api/kvm-cloudinit-sandbox/*`) — alle fünf Studios direkt eingebettet in **Alltags-Fokus-Deck**, **Live-Topologie** & **Circle Dock** mit `React.lazy` Code-Splitting.

### Sicherheitshärtung, 3-2-1-Air-Gap-Backup, Migration, Performance & Lokale Medien-Pipeline (v3.22.0)
- **Proaktiver Sicherheits-Härtungs- & Intrusion-Wächter (`SecurityHardeningGuardModal`)**: SSH-/SMB3-/nftables-/Kernel-Härtungs-Checkliste mit Sicherheits-Score, Port-Audit, Fail2ban-Sofort-Sperrliste mit Loopback-Aussperrschutz und SHA-256 Nachweis (`/api/security-hardening-guard/*`).
- **Offsite 3-2-1-Backup- & Air-Gap-USB-Tresor-Planer (`AirGapBackupVaultModal`)**: 3-2-1-1-0 Backup-Matrix, Registrierung & Prüfsummen-Verifikation verschlüsselter LUKS2-USB-Wechselplatten mit Mount-Pfad-Schutz und Offsite-Rotationsskript (`/api/airgap-backup-vault/*`).
- **Geführter Festplattentausch- & NAS-Migrations-Assistent (`DiskMigrationWizardModal`)**: ZFS-Replace-Assistent mit Boot-Disk-Schutz, Resilver-Prognose & SMART-Vorprüfung sowie Fremd-NAS-Import für Synology, QNAP, TrueNAS & Linux (`/api/disk-migration-wizard/*`).
- **Live-Performance- & Netzwerk-Engpass-Detektor (`LivePerfBottleneckModal`)**: Live-Sonden für 2.5/10GbE-MTU, SMB3-Multichannel, ZFS-I/O-Wait & Container-RAM-Guard mit Tuning-Skript und SHA-256 Diagnose (`/api/live-perf-bottleneck/*`).
- **Lokale Foto-, Medien- & OCR-Eingangs-Pipeline (`LocalMediaOcrPipelineModal`)**: 100 % lokale Foto-Deduplizierung, RAW-Vorschaubilder, PDF-OCR (Tesseract) & FFmpeg-Integritätsprüfung (`/api/local-media-ocr/*`).

### Kapazitätsplanung, GPU-Passthrough, Auto-TLS-Proxy, Dual-NAS-Failover & Webhook-Router (v3.21.0)
- **Speicher-Kapazitäts-, Kosten- & RAID-Ausbau-Planer (`CapacityRaidPlannerModal`)**: Netto-/Brutto-Rechner für OpenZFS (`RAIDZ1/2/3`, `Mirror`, `dRAID`), Btrfs & mdadm, 5-Jahres-TCO (Laufwerke + Strom), Runway-Prognose, Ausbau-Skriptgenerator und SHA-256 Nachweis (`/api/capacity-raid-planner/*`).
- **GPU-Transcoding- & Hardware-Passthrough-Studio (`GpuPassthroughStudioModal`)**: Verwaltung für Intel QuickSync/VA-API, NVIDIA NVENC, exklusives VFIO-KVM-Passthrough & SR-IOV vGPU mit Konfliktschutz gegen gleichzeitige Container-/VM-Belegung und Runtime-Snippet-Export (`/api/gpu-passthrough-studio/*`).
- **Docker-Compose- & Reverse-Proxy-Studio mit Auto-TLS (`ComposeProxyTlsModal`)**: Stack-zu-Domain-Routing für Caddy & Nginx mit ACME Let’s Encrypt, DNS-01-Wildcard & interner CA, HSTS/WebSocket-Optionen und LAN-/Container-Upstream-Schutz (`/api/compose-proxy-tls/*`).
- **Dual-NAS-Failover, Cluster-Quorum & DR-Übungs-Studio (`DualNasFailoverModal`)**: Primary/Standby-VIP-Cockpit, QDevice-/WireGuard-Arbiter-Quorum, automatisches Split-Brain-Fencing, Keepalived-Generator und bestätigungspflichtige DR-Umschalt-Übungen (`/api/dual-nas-failover/*`).
- **Benachrichtigungs- & Webhook-Router (`WebhookNotifyRouterModal`)**: Mehrkanal-Routing für `ntfy`/Push, Matrix, Telegram (mit Token-Maskierung), Webhook & E-Mail mit Ruhezeiten-Steuerung und externer HTTPS-Zielprüfung (`/api/webhook-notify-router/*`).

### Hardware-Tiefendiagnose, Lokale Volltextsuche, Kontingente & Audit-Zeitstrahl (v3.20.0)
- **NVMe-SMART-, PCIe-Lane- & ZFS-ARC-Tiefendiagnose (`HwNvmeZfsDiagnosticsModal`)**: NVMe-Wear/TBW-Restlebensdauer, PCIe-Link-Breiten- & Gen-Engpass-Audit, ZFS-ARC Min/Max-Tuning (`1–256 GiB`), `primarycache`, L2ARC-Schreiblimit, `/etc/modprobe.d/zfs.conf` Generator und SHA-256 Nachweis (`/api/hw-nvme-zfs/*`).
- **Lokale Volltextsuche für Fotos, PDFs & Freigaben (`LocalFulltextSearchModal`)**: 100 % lokale Offline-Suche über OCR-PDFs, EXIF-Fotos & SMB-Freigaben mit Kategorie-Filtern und pfadgeschütztem Bereichs-Reindex (`/api/local-search/*`).
- **Familien- & Team-Freigaben mit Speicher-Kontingenten (`FamilyQuotaSharesModal`)**: Rollenbasierte ZFS-`refquota`/Btrfs-`qgroup`-Kontingente, Soft-Limit-Warnungen, Schutz des letzten aktiven Administrators und Skript-Export (`/api/family-quotas/*`).
- **Globaler Live-Aktivitäts- & Audit-Zeitstrahl (`GlobalActivityTimelineModal`)**: Einheitlicher Echtzeit-Stream über Hardware-, Speicher-, Sicherheits-, Netzwerk-, Backup- & Kontingent-Ereignisse mit Kategorie-/Schweregrad-Filtern, manuellen Admin-Audit-Notizen und Aufbewahrungsdauer (`/api/activity-timeline/*`).
- **Verbesserte Mobile Notfall- & Schnellsteuerung (`MobileEmergencyView`)**: Touch-first 1-Tap-Sofortaktionen (`Sofort-Snapshot`, `SMB-Panik-Isolierung`, `Scrub pausieren/fortsetzen`, `Wake-on-LAN` mit MAC-Prüfung, `/api/mobile-emergency-ops/*`).

### Speicher-Intelligenz, Autopilot, Energie/PV & Multi-NAS WireGuard-Mesh (v3.19.0)
- **Speicher-Intelligenz & Snapshot-Diff-Dateisuche (`SnapshotDiffSearchModal`)**: ZFS-/Btrfs-Snapshot-Delta-Vergleich (`deleted`, `modified`, `added`, `renamed`), Reflink-/Dedupe-Ersparnis, Live-Dateisuche und sichere 1-Klick-Wiederherstellung gelöschter Dateien mit strikter Pfad-Präfix-Allowlist (`/api/snapshot-diff/*`).
- **Wartungs- & Selbstheilungs-Autopilot mit Ruhezeiten (`MaintenanceAutopilotModal`)**: Zeitachse für Scrubs, SMART-Tests & Backup-Verify mit konfigurierbaren Ruhezeiten (`HH:MM`), aktivem SMB-/KVM-I/O-Wächter, Dry-Run-Selbstheilungs-Simulation und `systemd`-Timer-Artefakt (`/api/maintenance-autopilot/*`).
- **Energie-, HDD-Spindown- & PV-Laststeuerung (`EnergyPvAutopilotModal`)**: `hdparm`-Spindown, NVMe-APST, CPU-Governor, Solar-PV-Überschuss-Schwelle (Watt) zum Verschieben von Scrubs/Backups sowie Jahresersparnis in kWh/EUR (`/api/energy-pv/*`).
- **Multi-NAS WireGuard-Mesh & Zentrales Flotten-Update (`FleetMeshRolloutModal`)**: Hub-/Spoke-WireGuard-Mesh-Matrix mit Versions-Drift & Latenz, Cloud-Metadata-IP-Sperre sowie Canary-/Rolling-Flotten-Update gegen `itmkoeln/ArcNAS` (`/api/fleet-mesh/*`).
- **Navigations-Entschlackung & schnellere Ladezeiten**: Alle vier Werkzeuge direkt im **Alltags-Fokus-Deck** und in der **Interaktiven Live-Topologie** (inkl. schichtabhängiger Knoten-Inspektor-Aktion) eingebettet; schwere Studios per `React.lazy` Code-Splitting (`arctis-studios-lazy`) erst bei Bedarf geladen.

### UX-Konsolidierung, Alltags-Fokus-Deck & Interaktive Live-Topologie
- **Alltags-Fokus-Deck im Daily-Modus (`DailyFocusDeckPanel`)**: 6 priorisierte Aufgabenkarten (Speicher/Snapshots, Updates/GitHub Mainline, Backups/Cloud-Sync, Zero-Trust FIDO2/SIEM, Interaktive Live-Topologie, SRE/Notfall-Check) mit Live-Ampelstatus, Abhak-Persistenz, SHA-256 Bereitschaftsbericht und ausblendbaren Experten-Widgets (`/api/daily-focus/*`).
- **Interaktives Live-Topologie-Studio (`LiveTopologyStudioModal`)**: 4-Schichten-SVG-Topologiekarte (`Hardware` → `Speicher-Pools` → `Netzwerk & Freigaben` → `Docker & KVM-VMs`) mit Layer-Filtern, Echtzeit-Suche, Zoom (`75–125 %`), Upstream-/Downstream-Impact-Pfad-Hervorhebung, Detail-Inspektor, Knoten-Pinning und Direkt-Sprüngen in Fachstudios (`/api/live-topology/*`).

### Zero-Trust-Sicherheit, GitHub-OTA, Multi-Cloud-Sync, KVM-Snapshots & Observability
- **FIDO2-Hardware-Keys, OpenSSH-Zertifikatsstelle (CA) & SIEM-Syslog-Export**: YubiKey-/Nitrokey-Verwaltung mit Aussperrschutz (letzter aktiver Hardware-Key geschützt), zeitlich begrenzte SSH-CA-Zertifikatssignierung (1–720 h TTL) und RFC 5424 TLS/CEF SIEM-Testevents (`/api/zero-trust-siem/*`).
- **GitHub-OTA-Updater für `itmkoeln/ArcNAS` & direkter Mainline-Update-Check**: Direkter Abgleich gegen GitHub Releases (`mainline`, `mainline-iso` & Stable-Tags) im Live-WebGUI-Updater und im OTA-Studio mit SHA-256-Prüfung und 1-Klick-Rollback (`/api/github-ota/*`).
- **Rclone- & S3-Multi-Cloud-Sync-Studio**: Zero-Knowledge-Crypt (`env_auth`), Tag-/Nacht-Bandbreiten-Zeitplan, systemd-Timer-Generator und Dry-Run für Backblaze B2, Cloudflare R2, Hetzner Object Storage & S3 (`/api/rclone-cloud/*`).
- **KVM-VM-Snapshot-Manager, Cloud-Init-Generator & VM-Kloning**: FS-Quiesce-/RAM-Snapshots, ZFS Thin-Clone / Full-Copy sowie gehärtetes Cloud-Init-YAML mit Ed25519/FIDO2 SSH-Key-Pflicht ohne Passwort-Login (`/api/kvm-snapshots/*`).
- **Prometheus-, Alertmanager- & OpenTelemetry-Observability-Studio**: Scrape-Targets, `prometheus.yml` + `otel-collector.yaml` Export, Metadata-IP-Sperre und HTTPS-Alertmanager-Testalarm-Drill (`/api/observability-stack/*`).

### Kernplattform & Enterprise-Module
- **Self-Hosted Apps, VFIO, Block-SAN, HA & Ransomware-Abwehr**: One-Click Self-Hosted App-Katalog mit GPU-Acceleration (QuickSync/VAAPI/NVENC), IOMMU/VFIO-Passthrough-Studio, iSCSI/NVMe-oF Block-Targets, Keepalived-VIP 2-Knoten-HA-Cockpit sowie Ransomware-Canary & Snapshot-Freeze-Wächter.
- **Speicher & Replikation**: OpenZFS (RAIDZ1/2/Mirror, dRAID, SLOG/L2ARC/Special VDEVs, Dataset-Baum & Snapshot-Zeitstrahl, SSH/Syncoid Offsite-Replikation), Btrfs, XFS, mdadm, MergerFS, SnapRAID, automatisierte Sandbox-Restore-Drills (ZFS-Clone/Borg/Restic mit SHA-256).
- **Dateidienste, Netzwerk & Sicherheit**: SMB3 Multichannel, NFSv4-ACL, MinIO/Garage S3 Object Storage (WORM), Caddy/Traefik/Nginx Reverse-Proxy & ACME-TLS, WireGuard & nftables-Komposer mit QR-Codes, Multi-User-RBAC, SFTP-Chroot-Jails, Arch-Pacman- & CVE-Sicherheits-Radar.
- **Orchestrierung & Betrieb**: Visuelles Docker-Compose-Studio mit Live-Logs & Rollback, Systemd-Boot-Analyzer & Journald-Korrelator, Thermik-/PWM-Lüfter- & NUT-USV-Steuerung, Energie-/Stromkosten- & SMART-Burn-In-Labor, Wenn-Dann-Regel-Engine, Desktop-Workspace-Profile und PWA Mobile-Notfallkonsole.

---

## Schnellstart (Lokal)

### Voraussetzungen
- **Node.js >= 20** (empfohlen: Node 22 LTS)
- **npm** (oder `bun`)

### Installation & Entwicklung
```bash
git clone https://github.com/<dein-user>/arctisos-nas.git
cd arctisos-nas
cp .env.example .env
npm install
npm run dev
```

Die Weboberfläche startet standardmäßig auf **`http://localhost:3000`**.

---

## Skripte & Qualitätssicherung

| Befehl | Beschreibung |
| --- | --- |
| `npm run dev` | Startet den Vite-Entwicklungsserver auf Port `3000` |
| `npm run build` | Baut das Produktions-Frontend (`dist/`) inkl. WebUI-Distributions-Bundles |
| `npm run lint` | Prüft alle TypeScript-Typen strikt via `tsc --noEmit` |
| `npm test` | Führt die komplette Backend- & UI-Smoke-Testsuite aus (`node --test tests/*.test.mjs`) |
| `npm run audit:release` | Startet das 3-Runden Pre-Shipment Audit (Bundle-Integrität, Routen-Verdrahtung, TypeScript, Tests, Live-HTTP) |
| `npm run preview` | Vorschau des gebauten `dist/`-Artefakts |

---

## Projektstruktur

```text
.
├── src/
│   ├── components/        # Desktop, Circle Dock 2.0, Split-View, Widgets & Admin-Studios
│   ├── data/              # Release-Historie, Befehlskatalog & Initial-Telemetrie
│   ├── i18n/              # Mehrsprachige Oberfläche (DE / EN)
│   ├── server/            # Live Arch-Linux Host-Backend (arctis-server.mjs)
│   ├── types/             # Zentrale TypeScript-Domänentypen
│   └── utils/             # Fach-Engines, Live-Host-Client & SHA-256 Nachweis-Tresor
├── scripts/               # 3-Runden Pre-Shipment Release-Audit
├── tests/                 # Automatisierte Server- & UI-Smoke-Tests
├── public/                # PWA-Icons, Service-Worker & statische Assets
└── .github/               # CI-Workflow sowie Issue- & PR-Vorlagen
```

---

## Mainline-Build & Offline-ISO Auslieferung via GitHub Actions

Das Repository enthält zwei aufeinander abgestimmte Auslieferungs-Workflows im Tab **Actions**:

1. **`ArctisOS Mainline Offline ISO Download`** (`.github/workflows/arctisos-iso-download.yml`):
   Baut vollautomatisch im privilegierten Arch-Linux-Docker-Container (`mkarchiso`) eine bootfähige **ArctisOS NAS Mainline Offline-ISO** mit allen Standardvorgaben:
   - **Version**: automatisch synchron (`v3.21.0` · *Glacia Sterkorario*)
   - **Kernel**: Arch Linux **Mainline** (`linux`)
   - **Root-Dateisystem**: **Btrfs**
   - **SquashFS-Kompression**: **XZ**
   - **Sprache & Zeitzone**: **DE-DE Deutsch** (`de_DE.UTF-8` / `de-latin1`) · **`Europe/Berlin`**
   - **Alle Offline-ISO-Optionen aktiv**: Lokales Pacman-Offline-Repo, K3s Airgap-Bundle, RustFS S3-Binary, eingebettete Live-WebGUI (`arctisos-dist.tar.gz`), SecureBoot-Shim, Hypervisor-Agents, NIC-/Chipset-/GPU-Treiber, PXE-Hooks, `mkinitcpio` Auto-Heal, In-Place-Upgrade & Rescue-Failback.
   - **Downloads**: ungeteilte Einzel-ISO unter **Actions → Artifacts** sowie direkt unter **Releases → `mainline-iso`** inklusive `SHA256SUMS.txt` (automatische Split-Behandlung bei > 2 GiB GitHub-Release-Limit).

2. **`Mainline Build & GitHub Release`** (`.github/workflows/mainline-release.yml`):
   Baut, testet und liefert das schlanke WebGUI- & Live-Host-Bundle (`arctisos-dist.tar.gz`, `arctisos-webui-bundle.bin`, `arctis-server.mjs`, `SHA256SUMS.txt`) unter **Releases → `mainline`** aus.

**1-Befehl Mainline-WebGUI-Update auf deinem Arch-Linux NAS-Host (inkl. SHA-256-Prüfung):**

```bash
sudo /usr/local/bin/arctis-deploy-webui.sh --github-mainline itmkoeln/ArcNAS --if-changed
```

Für feste Stable-Releases genügt ein Git-Tag im Format `v3.18.0` (`git tag v3.18.0 && git push origin v3.18.0`).

---

## Live Arch-Linux Host-Betrieb

Das enthaltene Backend `src/server/arctis-server.mjs` ist für den direkten Betrieb auf Arch-Linux-NAS-Hosts konzipiert:
- **Authentifizierung**: Sitzungs-Cookies (`HttpOnly`) mit `scrypt`-Passcode-Hashing (`/var/lib/arctisos/admin-auth.json` oder `ARCTIS_ADMIN_PASSCODE`).
- **Root-Context RBAC**: Privilegierte Systemänderungen verlangen expliziten Root-Kontext (`403 ROOT_CONTEXT_REQUIRED` für Nicht-Root-Rollen).
- **Sichere Befehlsausführung**: Alle Host-Kommandos laufen argumentbasiert über `execFileSync` mit `shell: false` (kein Shell-Injection-Vektor).
- **Audit-Nachweis**: Kritische Konfigurationen und Drills werden mit SHA-256-Prüfsumme im Evidence Vault protokolliert.

Weitere Details zur Sicherheitsarchitektur findest du in [SECURITY.md](SECURITY.md).

---

## Mitwirken

Beiträge, Bug-Reports und Feature-Vorschläge sind willkommen! Bitte lies vorher [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Lizenz

Dieses Projekt steht unter der **MIT-Lizenz** – siehe [LICENSE](LICENSE) für Details.

Copyright © 2026 Thomas Müller (itm).
