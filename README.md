# ArctisOS NAS (`v3.16.0` · *Glacia Hematopo*)

![Version](https://img.shields.io/badge/version-3.16.0-black?style=flat-square)
![Codename](https://img.shields.io/badge/codename-Glacia%20Hematopo-111111?style=flat-square)
![License: MIT](https://img.shields.io/badge/License-MIT-white?style=flat-square)
![Node](https://img.shields.io/badge/node-%3E%3D20-black?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-black?style=flat-square)

**ArctisOS NAS** ist eine moderne Arch-Linux-NAS-Steuerzentrale im True-OLED-Desktop-Design (`#000000`) mit vollwertigem Live-Arch-Host-Backend (`src/server/arctis-server.mjs`), Circle Dock 2.0, Multi-Tab-Split-View, verschiebbaren Milchglas-Desktop-Widgets, SHA-256 Nachweis-Tresor und 3-Runden Pre-Shipment Release-Audit.

---

## Highlights (v3.16.0 „Glacia Hematopo“ — Austernfischer)

### Self-Hosted App-Ökosystem, GPU-Passthrough, Block-SAN, HA & Ransomware-Abwehr
- **One-Click Self-Hosted App-Katalog & GPU-Media-Acceleration**: Kuratierte Bereitstellung für **Jellyfin**, **Immich**, **Ollama**, **Nextcloud**, **Paperless-ngx** & **Vaultwarden** inkl. ZFS-Dataset-Layout, Intel QuickSync / AMD VAAPI / NVIDIA NVENC Device-Mapping und Caddy Reverse-Proxy-Route (`/api/selfhosted-catalog/*`).
- **IOMMU- & VFIO-GPU/HBA-Passthrough-Studio für KVM**: PCIe-Gruppen-Explorer, Isolations-Kollisionsprüfung, Umschaltung zwischen Container-Shared und Exklusiv-VFIO, Kernel-Parameter-/mkinitcpio-Generator sowie Host-Boot-Geräte-Schutz (`/api/vfio-studio/*`).
- **iSCSI- & NVMe-oF-Block-Storage-Target-Studio**: ZVOL-LUN- und NVMe-oF-TCP/RDMA-Konfigurator mit IQN/NQN-Prüfung, CHAP-Authentifizierung, Initiator-ACLs für Proxmox/ESXi, Mounted-ZVOL-Sperre und `targetcli`/`nvmetcli`-Export (`/api/block-target/*`).
- **Keepalived-VIP & 2-Knoten-HA-Failover-Cockpit**: MASTER/BACKUP-Knotenstatus, VRRP `keepalived.conf` + Health-Check-Generator, Quorum-Split-Brain-Schutz und kontrollierter Failover-Drill (`/api/ha-failover/*`).
- **Ransomware-Canary & automatischer Snapshot-Freeze-Wächter**: Köderdateien auf SMB/NFS-Freigaben, Massen-Rename- & Entropie-Schwellenwerte sowie Sofort-ZFS-Snapshot-Freeze (`readonly=on`) mit SMB-Isolation (`/api/canary-freeze/*`).

### Kernplattform & Enterprise-Module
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
   - **Version**: automatisch synchron (`v3.16.0` · *Glacia Hematopo*)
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
sudo /usr/local/bin/arctis-deploy-webui.sh --github-mainline <dein-user>/arctisos-nas --if-changed
```

Für feste Stable-Releases genügt ein Git-Tag im Format `v3.16.0` (`git tag v3.16.0 && git push origin v3.16.0`).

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
