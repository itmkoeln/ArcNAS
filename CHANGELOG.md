# Changelog

Alle wesentlichen Änderungen an **ArctisOS NAS** werden hier dokumentiert.  
Das Projekt nutzt semantische Versionierung (`MAJOR.MINOR.PATCH`) mit arktischen Esperanto-Codenamen für Feature-Releases.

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
