## Zusammenfassung
Kurze Beschreibung der Änderungen und des zugehörigen Issues.

## Art der Änderung
- [ ] Bugfix
- [ ] Neues Feature / Studio-Modul
- [ ] Refactoring / Performance
- [ ] Dokumentation / CI

## Checkliste vor dem Merge
- [ ] `npm run lint` läuft ohne Fehler durch
- [ ] `npm test` besteht vollständig
- [ ] `npm run build` baut erfolgreich
- [ ] Keine Secrets, Zugangsdaten oder privaten E-Mail-Adressen im Diff
- [ ] Neue Backend-Routen nutzen `execFileSync` (`shell: false`) und Root-Context-RBAC
