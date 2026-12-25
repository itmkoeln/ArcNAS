# Mitwirken an ArctisOS NAS (Contributing Guide)

Vielen Dank für dein Interesse an **ArctisOS NAS**! Beiträge aller Art – Bugfixes, neue Admin-Module, Übersetzungen, Tests oder Dokumentationsverbesserungen – sind herzlich willkommen.

## Entwicklungs-Workflow

1. **Repository forken & klonen**
   ```bash
   git clone https://github.com/<dein-user>/arctisos-nas.git
   cd arctisos-nas
   npm install
   ```
2. **Feature- oder Fix-Branch erstellen**
   ```bash
   git checkout -b feat/mein-modul
   ```
3. **Änderungen umsetzen & lokal prüfen**
   ```bash
   npm run lint
   npm test
   npm run build
   ```
4. **Pull Request einreichen** mit klarer Beschreibung des Ziels, der betroffenen Module und der Testergebnisse.

## Architektur- & Sicherheitsregeln

Bitte beachte bei Änderungen am Backend (`src/server/arctis-server.mjs`) und Frontend zwingend folgende Grundsätze:

- **Keine Secrets im Repository**: Niemals echte API-Keys, Passwörter, Tokens oder private Zugangsdaten committen. Neue Umgebungsvariablen gehören als Platzhalter in `.env.example`.
- **Sichere Host-Kommandos**: Externe Linux-Befehle im Backend ausschließlich über `execFileSync` / `runCommandSafe` mit `shell: false` und getrennten Argument-Arrays ausführen – niemals unvalidierte Nutzereingaben in Shell-Strings interpolieren.
- **Root-Context RBAC**: Privilegierte System-Mutationen im Backend müssen Session-Authentifizierung sowie Root-Kontext prüfen (`403 ROOT_CONTEXT_REQUIRED` für Nicht-Root-Rollen).
- **Routen-Synchronität**: Jede neue `/api/*`-Route in `src/server/arctis-server.mjs` muss im Frontend (`src/utils/liveHostClient.ts`) typisiert angebunden und durch einen Test in `tests/` abgedeckt sein.
- **Code-Qualität**: Striktes TypeScript (`npm run lint` mit 0 Fehlern) und grüne Testsuite (`npm test`).

## Release-Audit (für Maintainer)

Vor jedem Release-Tag wird das 3-Runden Pre-Shipment Audit ausgeführt:

```bash
npm run build
npm run audit:release
```

Erwartetes Ergebnis: `ERGEBNIS: 18 OK · 0 Warnungen · 0 Fehler`.
