# Sicherheitsrichtlinie (Security Policy)

## Unterstützte Versionen

| Version | Sicherheits-Updates |
| --- | --- |
| `3.16.x` | Aktiv unterstützt |
| `< 3.16.0` | Bitte auf die aktuelle Version aktualisieren |

## Sicherheitslücke melden

Bitte melde Sicherheitslücken **nicht** über öffentliche GitHub-Issues.

Nutze stattdessen die **GitHub Private Vulnerability Reporting**-Funktion im Tab *Security → Advisories* dieses Repositories oder kontaktiere den Maintainer vertraulich mit folgenden Angaben:
- Betroffene Version & Modul / API-Endpunkt
- Schritte zur Reproduktion (möglichst minimal)
- Einschätzung der möglichen Auswirkung

Wir bestätigen den Eingang schnellstmöglich und koordinieren einen Fix vor einer öffentlichen Bekanntgabe.

## Sicherheitsarchitektur in ArctisOS NAS

- **Authentifizierung & Sitzungen**: Passcodes werden mit `crypto.scrypt` gehasht und über `HttpOnly`-Sitzungscookies sowie Rate-Limiting abgesichert.
- **Rollen- & Root-Kontext-Trennung**: Schreibende Systemoperationen erfordern einen aktiven Root-Kontext; nicht-privilegierte Rollen erhalten `403 ROOT_CONTEXT_REQUIRED`.
- **Command-Injection-Schutz**: Systemkommandos im Live-Host-Backend laufen argumentbasiert mit `shell: false` und strenger Eingabevalidierung (Pfad-Traversal-Schutz, Port-3000-Schutz, Host-Boot-Geräte-Sperre, Mounted-ZVOL-Sperre, Quorum-Split-Brain-Guard).
- **Nachvollziehbarkeit**: Kritische Aktionen und Konfigurations-Exporte werden mit SHA-256-Prüfsumme im Evidence Vault versiegelt.
