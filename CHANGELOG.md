# Changelog

Alle wesentlichen Änderungen an **ArctisOS NAS** werden hier dokumentiert.  
Das Projekt nutzt semantische Versionierung (`MAJOR.MINOR.PATCH`) mit arktischen Esperanto-Codenamen für Feature-Releases.

---

## [3.20.0] — „Norda Podicepo“ (Ohrentaucher) — 2026-12-25
### Neu
- **NVMe-SMART-, PCIe-Lane- & ZFS-ARC-Tiefendiagnose (`HwNvmeZfsDiagnosticsModal`)**: NVMe-Wear/TBW-Restlebensdauer, PCIe-Link-Breiten- & Gen-Engpass-Audit, ZFS-ARC Min/Max-Tuning (`1–256 GiB`), `primarycache`, L2ARC-Schreiblimit, `/etc/modprobe.d/zfs.conf` Generator und `/api/hw-nvme-zfs/*`.
- **Lokale Volltextsuche für Fotos, PDFs & Freigaben (`LocalFulltextSearchModal`)**: 100 % lokale Offline-Suche über OCR-PDFs, EXIF-Fotos & SMB-Freigaben mit Kategorie-Filtern, strikter Pfad-Präfix-Allowlist (`/tank`, `/mnt`, `/srv`, `/home`, `/data`), Traversal-Sperre und `/api/local-search/*`.
- **Familien- & Team-Freigaben mit Speicher-Kontingenten (`FamilyQuotaSharesModal`)**: Rollenbasierte ZFS-`refquota`/Btrfs-`qgroup`-Limits, Soft-Limit-Warnungen, Schutz des letzten aktiven Administrators (`LAST_ADMIN_PROTECTED`), Skript-Export und `/api/family-quotas/*`.
- **Globaler Live-Aktivitäts- & Audit-Zeitstrahl (`GlobalActivityTimelineModal`)**: Einheitlicher Live-Stream über Hardware-, Speicher-, Sicherheits-, Netzwerk-, Backup- & Kontingent-Ereignisse mit Filtern, manuellen Admin-Audit-Notizen, Aufbewahrungsdauer (`7–3650` Tage) und `/api/activity-timeline/*`.
- **Verbesserte Mobile Notfall- & Schnellsteuerung & Fokus-/Topologie-Vertiefung**: Touch-first 1-Tap-Schnellsteuerung (`Sofort-Snapshot`, `SMB-Panik-Isolierung`, `Scrub pausieren/fortsetzen`, `Wake-on-LAN` mit MAC-Prüfung, `/api/mobile-emergency-ops/*`), direkte Einbettung aller v3.20.0 Studios in **Alltags-Fokus-Deck** & **Interaktive Live-Topologie** sowie erweitertes `React.lazy` Code-Splitting (`arctis-studios-lazy`).
- **Evidence Vault & Artwork**: Fünf neue Nachweis-Kategorien (`hw-nvme-zfs`, `local-fulltext-search`, `family-quota-shares`, `global-audit-timeline`, `mobile-quick-ops`) sowie neues monochromes 16:9-OLED-Hero-Artwork und 38×15 7-Bit-ASCII-TTY-Grafik für **Norda Podicepo** (Ohrentaucher).

---

## [3.19.0] — „Arktika Limozo“ (Pfuhlschnepfe) — 2026-12-25
### Neu
- **Speicher-Intelligenz & Snapshot-Diff-Dateisuche (`SnapshotDiffSearchModal`)**: ZFS-/Btrfs-Snapshot-Delta-Vergleich (`deleted`, `modified`, `added`, `renamed`), Reflink-/Dedupe-Ersparnis, Live-Dateisuche und sichere 1-Klick-Wiederherstellung gelöschter Dateien mit Pfad-Präfix-Allowlist (`/tank`, `/mnt`, `/srv`, `/home`, `/data`), Traversal-Sperre und `/api/snapshot-diff/*`.
- **Wartungs- & Selbstheilungs-Autopilot mit Ruhezeiten (`MaintenanceAutopilotModal`)**: Zeitachse für Scrubs, SMART-Tests & Backup-Verify mit konfigurierbaren Ruhezeiten (`HH:MM`), aktivem SMB-/KVM-I/O-Wächter, Dry-Run-Selbstheilungs-Simulation, `systemd`-Timer-Export und `/api/maintenance-autopilot/*`.
- **Energie-, HDD-Spindown- & PV-Laststeuerung (`EnergyPvAutopilotModal`)**: `hdparm`-Spindown, NVMe-APST, CPU-Governor, Solar-PV-Überschuss-Schwelle (Watt) für Scrub-/Backup-Verschiebung, kWh-/EUR-Jahresersparnis und `/api/energy-pv/*`.
- **Multi-NAS WireGuard-Mesh & Zentrales Flotten-Update (`FleetMeshRolloutModal`)**: Hub-/Spoke-WireGuard-Mesh-Matrix mit Versions-Drift & Latenz, Cloud-Metadata-IP-Sperre (SSRF-Schutz), Canary-/Rolling-Rollout gegen `itmkoeln/ArcNAS` und `/api/fleet-mesh/*`.
- **Direkt-Einbettung & Performance**: Alle vier Werkzeuge direkt in **Alltags-Fokus-Deck** & **Interaktive Live-Topologie** (inkl. schichtabhängigem Knoten-Inspektor) eingebettet; `React.lazy` Code-Splitting (`arctis-studios-lazy` Chunk) für schnellere Initial-Ladezeiten.
- **Evidence Vault & Artwork**: Vier neue Nachweis-Kategorien (`snapshot-diff`, `maintenance-autopilot`, `energy-pv`, `fleet-mesh`) sowie neues monochromes 16:9-OLED-Hero-Artwork und 38×15 7-Bit-ASCII-TTY-Grafik für **Arktika Limozo** (Pfuhlschnepfe).

---

## [3.18.0] — „Norda Numenio“ (Regenbrachvogel) — 2026-12-25
### Neu
- **Alltags-Fokus-Deck im Daily-Modus (`DailyFocusDeckPanel`)**: Entschlackte Startansicht mit 6 priorisierten Aufgabenkarten (Speicher/Snapshots, Updates/GitHub Mainline, Backups/Cloud-Sync, Zero-Trust FIDO2/SIEM, Interaktive Live-Topologie, SRE/Notfall-Check), Live-Ampelstatus, Abhak-Persistenz, SHA-256 Bereitschaftsbericht und umschaltbaren Experten-Widgets (`/api/daily-focus/*`).
- **Interaktives Live-Topologie-Studio (`LiveTopologyStudioModal`)**: 4-Schichten-SVG-Topologiekarte (`Hardware` → `Speicher-Pools` → `Netzwerk & Freigaben` → `Docker & KVM-VMs`) mit Layer-Filtern, Echtzeit-Suche, Zoom (`75–125 %`), Upstream-/Downstream-Auswirkungsanalyse, Detail-Inspektor, Knoten-Pinning und Direkt-Sprüngen in Fachstudios (`/api/live-topology/*`).
- **Live Arch-Host-APIs & SHA-256 Nachweis-Tresor**: Zwei neue authentifizierte Endpunktgruppen (`/api/live-topology/status|action` & `/api/daily-focus/status|action`) mit Root-Kontext-Prüfung (`403 ROOT_CONTEXT_REQUIRED`), strikter Eingabeprüfung, `0600`-Host-Persistenz und neuen Evidence-Vault-Kategorien (`live-topology`, `daily-focus`).
- Neues monochromes 16:9-OLED-Release-Artwork und 38×15 7-Bit-ASCII-TTY-Grafik für **Norda Numenio**.

---

## [3.17.0] — „Polusa Riso“ (Dreizehenmöwe) — 2026-12-25
### Neu
- **GitHub-OTA-Updater für `itmkoeln/ArcNAS` & direkter Mainline-Update-Check**: Direkter Abgleich im Live-WebGUI-Updater und OTA-Studio mit SHA-256-Prüfung, Mainline-/Stable-Kanalwahl, Offline-ISO-Verknüpfung (`mainline-iso`), 1-Klick-Rollback mit Pfad-Eingrenzung und `/api/github-ota/*`.
- **Rclone- & S3-Multi-Cloud-Sync-Studio**: Zero-Knowledge-Crypt (`env_auth`), Tag-/Nacht-Bandbreiten-Zeitplan, systemd-Timer-Generator, Dry-Run für Backblaze B2, Cloudflare R2, Hetzner Object Storage & S3 und `/api/rclone-cloud/*`.
- **KVM-VM-Snapshot-Manager, Cloud-Init-Generator & VM-Kloning**: FS-Quiesce-/RAM-Snapshots, ZFS Thin-Clone / Full-Copy, gehärtetes Cloud-Init-YAML (Ed25519/FIDO2 SSH-Key-Pflicht, kein Passwort-Login) und `/api/kvm-snapshots/*`.
- **Prometheus-, Alertmanager- & OpenTelemetry-Observability-Studio**: Scrape-Targets, `prometheus.yml` + `otel-collector.yaml` Export, Metadata-IP-Sperre, HTTPS-Alertmanager-Testalarm-Drill und `/api/observability-stack/*`.
- **FIDO2-Hardware-Keys, OpenSSH-Zertifikatsstelle (CA) & SIEM-Syslog-Export**: YubiKey-/Nitrokey-Verwaltung mit Aussperrschutz (`LAST_FIDO2_KEY_PROTECTED`), zeitlich begrenzte SSH-CA-Zertifikatssignierung (1–720 h TTL), RFC 5424 TLS/CEF SIEM-Testevent und `/api/zero-trust-siem/*`.
- Neues monochromes 16:9-OLED-Release-Artwork und 38×15 7-Bit-ASCII-TTY-Grafik für **Polusa Riso**.

---

## [3.16.0] — „Glacia Hematopo“ (Austernfischer) — 2026-12-25
### Neu
- **One-Click Self-Hosted App-Katalog & GPU-Media-Acceleration** (`Jellyfin`, `Immich`, `Ollama`, `Nextcloud`, `Paperless-ngx`, `Vaultwarden`) mit ZFS-Dataset-Layout, Intel QuickSync / AMD VAAPI / NVIDIA NVENC Mapping, Reverse-Proxy-Route und `/api/selfhosted-catalog/*`.
- **IOMMU- & VFIO-GPU/HBA-Passthrough-Studio für KVM** mit PCIe-Gruppen-Explorer, Isolations-Kollisionsprüfung, Container-Shared vs. Exklusiv-VFIO Toggle, Kernel-Parametern/`mkinitcpio`, Host-Boot-Geräte-Schutz und `/api/vfio-studio/*`.
- **iSCSI- & NVMe-oF-Block-Storage-Target-Studio** mit ZVOL-LUNs, IQN/NQN-Prüfung, CHAP, Proxmox/ESXi Initiator-ACLs, Mounted-ZVOL-Sperre, `targetcli`/`nvmetcli`-Skripten und `/api/block-target/*`.
- **Keepalived-VIP & 2-Knoten-HA-Failover-Cockpit** mit MASTER/BACKUP-Übersicht, VRRP `keepalived.conf`, Quorum-Split-Brain-Sperre, Failover-Drill und `/api/ha-failover/*`.
- **Ransomware-Canary & automatischer Snapshot-Freeze-Wächter** mit Köderdateien, Massen-Rename-/Entropie-Schwellen, ZFS `readonly=on` Sofort-Freeze, SMB-Isolation und `/api/canary-freeze/*`.
- Neues monochromes 16:9-OLED-Release-Artwork und 38×15 7-Bit-ASCII-TTY-Grafik für **Glacia Hematopo**.

---

## [3.15.0] — „Arktika Harlekeno“ (Kragenente) — 2026-12-24
### Neu
- Verschiebbare Milchglas-Desktop-Widgets neben dem Circle Dock & Multi-Tab-Split-View-Schnellleiste.
- Reverse-Proxy- & ACME-TLS-Studio (Caddy, Traefik, Nginx) inkl. Port-3000 WAN-Sperre.
- SMB-, NFSv4-ACL- & S3-Object-Storage-Studio (MinIO / Garage mit WORM Object-Lock).
- Multi-User-RBAC, ablaufende TTL-Zeit-Freigaben & SFTP-Chroot-Manager.
- Systemd-Boot-Analyzer & Live-Journald-Korrelator.
- Energie-, Stromkosten- & SMART-Burn-In-Labor.

---

## [3.14.0] — „Polusa Cepfo“ (Gryllteiste) — 2026-12-24
### Neu
- ZFS-Replikations- & Offsite-Sync-Planer (SSH / Syncoid) mit Bookmarks & `mbuffer`.
- Visuelles Docker-Compose-Studio mit Live-Logs, Port-Konflikt-Guard & 1-Klick-Rollback.
- Automatisierter Backup-Restore-Drill mit SHA-256-Prüfsummen-Test (ZFS-Clone / Borg / Restic).
- Thermik-, PWM-Lüfterkurven- & NUT-USV-Notabschaltungs-Steuerung.
- Deklarative Wenn-Dann-Regel-Engine für automatische NAS-Aktionen.
- Speicherbare Desktop-Workspace-Profile für Split-View & Circle Dock 2.0.

---

## [3.13.0] — „Norda Arenario“ (Steinwälzer) — 2026-12-23
### Neu
- Desktop Split-View für zwei Apps nebeneinander & Circle Dock 2.0 mit Unter-Ringen und Live-Telemetrie-HUD.
- WireGuard- & nftables-Komposer mit Peer-Matrix und QR-Code-Export.
- Interaktiver ZFS/Btrfs-Dataset-Baum mit Snapshot-Zeitstrahl.
- Arch-Pacman- & CVE-Sicherheits-Radar mit Pre-Update-Snapshot.

---

> Die vollständige lückenlose Iterations-Historie ab `v0.1.0` befindet sich in `src/data/releaseHistory.ts` und lässt sich direkt aus der ArctisOS-Weboberfläche exportieren.
