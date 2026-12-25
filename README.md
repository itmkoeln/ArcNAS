# ArctisOS NAS (`v3.20.0` · *Norda Podicepo*)

![Version](https://img.shields.io/badge/version-3.20.0-black?style=flat-square)
![Codename](https://img.shields.io/badge/codename-Norda%20Podicepo-111111?style=flat-square)
![License: MIT](https://img.shields.io/badge/License-MIT-white?style=flat-square)
![Node](https://img.shields.io/badge/node-%3E%3D20-black?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-black?style=flat-square)

**ArctisOS NAS** ist eine moderne Arch-Linux-NAS-Steuerzentrale im True-OLED-Desktop-Design (`#000000`) mit vollwertigem Live-Arch-Host-Backend (`src/server/arctis-server.mjs`), NVMe-/PCIe-/ZFS-ARC-Tiefendiagnose, lokaler Volltextsuche, Familien- & Team-Kontingenten, globalem Live-Aktivitäts- & Audit-Zeitstrahl, verbesserter mobiler Notfall-Schnellsteuerung, Alltags-Fokus-Deck, Interaktiver Live-Topologie, Snapshot-Diff-Dateisuche, Wartungs- & Energie/PV-Autopilot, WireGuard-Mesh-Flotten-Update, Circle Dock 2.0, Multi-Tab-Split-View, SHA-256 Nachweis-Tresor und 3-Runden Pre-Shipment Release-Audit.

---

## Highlights (v3.20.0 „Norda Podicepo“ — Ohrentaucher)

### Hardware-Tiefendiagnose, Lokale Volltextsuche, Kontingente, Audit-Zeitstrahl & Mobile Schnellsteuerung
- **NVMe-SMART-, PCIe-Lane- & ZFS-ARC-Tiefendiagnose (`HwNvmeZfsDiagnosticsModal`)**: NVMe-Wear/TBW-Restlebensdauer, PCIe-Link-Breiten- & Gen-Engpass-Audit, ZFS-ARC Min/Max-Tuning (`1–256 GiB`), `primarycache`, L2ARC-Schreiblimit, `/etc/modprobe.d/zfs.conf` Generator und SHA-256 Nachweis (`/api/hw-nvme-zfs/*`).
- **Lokale Volltextsuche für Fotos, PDFs & Freigaben (`LocalFulltextSearchModal`)**: 100 % lokale Offline-Suche über OCR-PDFs, EXIF-Fotos & SMB-Freigaben mit Kategorie-Filtern und pfadgeschütztem Bereichs-Reindex (`/api/local-search/*`).
- **Familien- & Team-Freigaben mit Speicher-Kontingenten (`FamilyQuotaSharesModal`)**: Rollenbasierte ZFS-`refquota`/Btrfs-`qgroup`-Kontingente, Soft-Limit-Warnungen, Schutz des letzten aktiven Administrators und Skript-Export (`/api/family-quotas/*`).
- **Globaler Live-Aktivitäts- & Audit-Zeitstrahl (`GlobalActivityTimelineModal`)**: Einheitlicher Echtzeit-Stream über Hardware-, Speicher-, Sicherheits-, Netzwerk-, Backup- & Kontingent-Ereignisse mit Kategorie-/Schweregrad-Filtern, manuellen Admin-Audit-Notizen und Aufbewahrungsdauer (`/api/activity-timeline/*`).
- **Verbesserte Mobile Notfall- & Schnellsteuerung (`MobileEmergencyView`)**: Touch-first 1-Tap-Sofortaktionen (`Sofort-Snapshot`, `SMB-Panik-Isolierung`, `Scrub pausieren/fortsetzen`, `Wake-on-LAN` mit MAC-Prüfung, `/api/mobile-emergency-ops/*`) sowie direkte Einbettung aller v3.20.0 Studios in **Alltags-Fokus-Deck** und **Interaktive Live-Topologie** mit erweitertem `React.lazy` Code-Splitting (`arctis-studios-lazy`).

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
   - **Version**: automatisch synchron (`v3.20.0` · *Norda Podicepo*)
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
