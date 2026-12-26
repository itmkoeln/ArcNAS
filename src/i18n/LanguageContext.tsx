import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  ArchUiLanguageMeta,
  getArchUiLanguages,
  isVerifiedUiLanguage,
} from '../data/worldLocaleCatalog';
import { translateArchLexiconExact } from './archTranslations';

export type AppLanguage = string;

export interface UiLanguageMetaEntry {
  code: string;
  nativeName: string;
  nameDe: string;
  nameEn: string;
  locale: string;
  defaultLocale: string;
  defaultKeymap: string;
  defaultTimezone: string;
  verified: boolean;
  rtl: boolean;
}

const ARCH_LANG_LIST: ArchUiLanguageMeta[] = getArchUiLanguages();
const VALID_ARCH_LANG_SET = new Set<string>(ARCH_LANG_LIST.map((l) => l.code));

export const LANGUAGE_META: Record<string, UiLanguageMetaEntry> = Object.fromEntries(
  ARCH_LANG_LIST.map((item) => [
    item.code,
    {
      code: item.shortCode,
      nativeName: item.nativeName,
      nameDe: item.nameDe,
      nameEn: item.nameEn,
      locale: item.defaultLocale.replace('.UTF-8', '').replace('_', '-'),
      defaultLocale: item.defaultLocale,
      defaultKeymap: item.defaultKeymap,
      defaultTimezone: item.defaultTimezone,
      verified: item.verified,
      rtl: item.rtl,
    },
  ])
);

const FALLBACK_LANGUAGE_META: UiLanguageMetaEntry = {
  code: 'DE',
  nativeName: 'Deutsch',
  nameDe: 'Deutsch',
  nameEn: 'German',
  locale: 'de-DE',
  defaultLocale: 'de_DE.UTF-8',
  defaultKeymap: 'de-latin1',
  defaultTimezone: 'Europe/Berlin',
  verified: true,
  rtl: false,
};

export function getLanguageMeta(lang: string): UiLanguageMetaEntry {
  if (typeof lang === 'string' && Object.prototype.hasOwnProperty.call(LANGUAGE_META, lang)) {
    return LANGUAGE_META[lang];
  }
  return LANGUAGE_META.de || FALLBACK_LANGUAGE_META;
}

export { isVerifiedUiLanguage };

const LANG_STORAGE_KEY = 'arctisos_ui_language';

// Exact phrase dictionary (German source -> EN / FR / IT) for full-app translation
const PHRASE_DICT: Record<string, { en: string; fr: string; it: string }> = {
  // DSM App Names & Groups
  'System & Analyse': { en: 'System & Analytics', fr: 'Système & Analyse', it: 'Sistema e Analisi' },
  'Speicher & Schutz': { en: 'Storage & Protection', fr: 'Stockage & Protection', it: 'Archiviazione e Protezione' },
  'Freigaben & Backup': { en: 'Shares & Backup', fr: 'Partages & Sauvegarde', it: 'Condivisioni e Backup' },
  'Netzwerk & Dienste': { en: 'Network & Services', fr: 'Réseau & Services', it: 'Rete e Servizi' },
  'Systemverwaltung': { en: 'System Administration', fr: 'Administration Système', it: 'Amministrazione Sistema' },

  'Ressourcen-Monitor': { en: 'Resource Monitor', fr: 'Moniteur de ressources', it: 'Monitor Risorse' },
  'Ressourcen': { en: 'Resources', fr: 'Ressources', it: 'Risorse' },
  'Hardware-Sensoren': { en: 'Hardware Sensors', fr: 'Capteurs matériels', it: 'Sensori Hardware' },
  'Sensoren': { en: 'Sensors', fr: 'Capteurs', it: 'Sensori' },
  'Grafana Explorer': { en: 'Grafana Explorer', fr: 'Explorateur Grafana', it: 'Esplora Grafana' },
  'Speicher-Manager': { en: 'Storage Manager', fr: 'Gestionnaire de stockage', it: 'Gestore Archiviazione' },
  'SmartCtl & Laufwerke': { en: 'SmartCtl & Drives', fr: 'SmartCtl & Disques', it: 'SmartCtl e Dischi' },
  'SmartCtl': { en: 'SmartCtl', fr: 'SmartCtl', it: 'SmartCtl' },
  'Snapshot Replication': { en: 'Snapshot Replication', fr: 'Réplication de snapshots', it: 'Replica Snapshot' },
  'Snapshots': { en: 'Snapshots', fr: 'Instantanés', it: 'Snapshot' },
  'Dateidienste & Freigaben': { en: 'File Services & Shares', fr: 'Services de fichiers & Partages', it: 'Servizi File e Condivisioni' },
  'Dateidienste': { en: 'File Services', fr: 'Services fichiers', it: 'Servizi File' },
  'PXE & Netboot Server': { en: 'PXE & Netboot Server', fr: 'Serveur PXE & Netboot', it: 'Server PXE e Netboot' },
  'PXE Server': { en: 'PXE Server', fr: 'Serveur PXE', it: 'Server PXE' },
  'Hyper Backup & Cloud': { en: 'Hyper Backup & Cloud', fr: 'Hyper Backup & Cloud', it: 'Hyper Backup e Cloud' },
  'Cloud Backup': { en: 'Cloud Backup', fr: 'Sauvegarde Cloud', it: 'Backup Cloud' },
  'Netzwerk & VPN': { en: 'Network & VPN', fr: 'Réseau & VPN', it: 'Rete e VPN' },
  'Netzwerk': { en: 'Network', fr: 'Réseau', it: 'Rete' },
  'Container Manager': { en: 'Container Manager', fr: 'Gestionnaire de conteneurs', it: 'Gestore Container' },
  'Virtual Machine Manager': { en: 'Virtual Machine Manager', fr: 'Gestionnaire de VM', it: 'Gestore Macchine Virtuali' },
  'Virtualisierung': { en: 'Virtualization', fr: 'Virtualisation', it: 'Virtualizzazione' },
  'Hardware & USV / IPMI': { en: 'Hardware & UPS / IPMI', fr: 'Matériel & Onduleur / IPMI', it: 'Hardware e UPS / IPMI' },
  'Hardware & USV': { en: 'Hardware & UPS', fr: 'Matériel & Onduleur', it: 'Hardware e UPS' },
  'Benutzer & Sicherheit': { en: 'Users & Security', fr: 'Utilisateurs & Sécurité', it: 'Utenti e Sicurezza' },
  'Benutzer': { en: 'Users', fr: 'Utilisateurs', it: 'Utenti' },
  'Pacman System-Updates': { en: 'Pacman System Updates', fr: 'Mises à jour Pacman', it: 'Aggiornamenti Pacman' },
  'Updates': { en: 'Updates', fr: 'Mises à jour', it: 'Aggiornamenti' },
  'Arch ISO Studio': { en: 'Arch ISO Studio', fr: 'Studio ISO Arch', it: 'Studio ISO Arch' },
  'ISO Builder': { en: 'ISO Builder', fr: 'Créateur ISO', it: 'Creatore ISO' },
  'System-Export & PQC': { en: 'System Export & PQC', fr: 'Export Système & PQC', it: 'Esportazione Sistema e PQC' },
  'Export & PQC': { en: 'Export & PQC', fr: 'Export & PQC', it: 'Esporta e PQC' },

  // DSM Top Bar, Popovers & Menus
  'Desktop': { en: 'Desktop', fr: 'Bureau', it: 'Desktop' },
  'Hell': { en: 'Light', fr: 'Clair', it: 'Chiaro' },
  'OLED': { en: 'OLED', fr: 'OLED', it: 'OLED' },
  'Administrator': { en: 'Administrator', fr: 'Administrateur', it: 'Amministratore' },
  'Benachrichtigungen': { en: 'Notifications', fr: 'Notifications', it: 'Notifiche' },
  'Alle Apps': { en: 'All Apps', fr: 'Toutes les applis', it: 'Tutte le app' },
  'Persönlich & 2FA (TOTP/FIDO2)': { en: 'Personal & 2FA (TOTP/FIDO2)', fr: 'Personnel & 2FA (TOTP/FIDO2)', it: 'Personale e 2FA (TOTP/FIDO2)' },
  'PQC Backup & Wiederherstellung': { en: 'PQC Backup & Restore', fr: 'Sauvegarde PQC & Restauration', it: 'Backup PQC e Ripristino' },
  'Pacman System-Updates (pacman -Syu)': { en: 'Pacman System Updates (pacman -Syu)', fr: 'Mises à jour Pacman (pacman -Syu)', it: 'Aggiornamenti Pacman (pacman -Syu)' },
  'Arch Install ISO erstellen': { en: 'Build Arch Install ISO', fr: 'Créer ISO d’installation Arch', it: 'Crea ISO di installazione Arch' },
  'Server-Setup Assistent': { en: 'Server Setup Wizard', fr: 'Assistant de configuration', it: 'Procedura guidata Server' },
  'Über ArctisOS': { en: 'About ArctisOS', fr: 'À propos d’ArctisOS', it: 'Informazioni su ArctisOS' },
  'Third-Party License Notes': { en: 'Third-Party License Notes', fr: 'Licences tierces', it: 'Note sulle licenze di terze parti' },
  'Design: Zu DSM Hell wechseln': { en: 'Theme: Switch to DSM Light', fr: 'Thème : Passer en DSM Clair', it: 'Tema: Passa a DSM Chiaro' },
  'Design: Zu True OLED wechseln': { en: 'Theme: Switch to True OLED', fr: 'Thème : Passer en True OLED', it: 'Tema: Passa a True OLED' },
  'Sprache': { en: 'Language', fr: 'Langue', it: 'Lingua' },

  // About / Release History Modal
  'Über ArctisOS NAS': { en: 'About ArctisOS NAS', fr: 'À propos d’ArctisOS NAS', it: 'Informazioni su ArctisOS NAS' },
  'Versions-Historie': { en: 'Release History', fr: 'Historique des versions', it: 'Cronologia versioni' },
  'Aktuelles Release': { en: 'Current Release', fr: 'Version actuelle', it: 'Versione attuale' },
  'Features kumulativ': { en: 'Cumulative Features', fr: 'Fonctionnalités cumulées', it: 'Funzionalità cumulative' },
  'Version-Iterationen': { en: 'Version Iterations', fr: 'Itérations de version', it: 'Iterazioni di versione' },
  'Kumulatives Feature-Wachstum je Version': { en: 'Cumulative Feature Growth by Version', fr: 'Croissance cumulée par version', it: 'Crescita cumulativa per versione' },
  'Neueste zuerst': { en: 'Newest first', fr: 'Plus récentes d’abord', it: 'Più recenti prima' },
  'Alle': { en: 'All', fr: 'Tous', it: 'Tutti' },
  'Aktuell': { en: 'Current', fr: 'Actuelle', it: 'Attuale' },
  'Projektseite': { en: 'Project Homepage', fr: 'Site du projet', it: 'Sito del progetto' },
  'Schließen': { en: 'Close', fr: 'Fermer', it: 'Chiudi' },

  // SmartCtl & Predictive Failure & Thermal Rules
  'Prädiktive Ausfall-Alarme & Thermische Schwellenwerte': {
    en: 'Predictive Drive Failure Alerts & Thermal Thresholds',
    fr: 'Alertes prédictives de panne & Seuils thermiques',
    it: 'Avvisi predittivi di guasto e Soglie termiche',
  },
  'Physische Laufwerke & S.M.A.R.T. Übersicht (smartmontools 7.4)': {
    en: 'Physical Drives & S.M.A.R.T. Overview (smartmontools 7.4)',
    fr: 'Disques physiques & Aperçu S.M.A.R.T. (smartmontools 7.4)',
    it: 'Dischi fisici e Panoramica S.M.A.R.T. (smartmontools 7.4)',
  },
  'Bericht exportieren (PDF / JSON)': {
    en: 'Export Report (PDF / JSON)',
    fr: 'Exporter le rapport (PDF / JSON)',
    it: 'Esporta report (PDF / JSON)',
  },
  'NVMe Ø Restlebensdauer': { en: 'NVMe Avg Remaining Life', fr: 'Durée de vie moy. NVMe', it: 'Vita residua media NVMe' },
  'Gesamt geschriebene Daten (TBW)': { en: 'Total Data Written (TBW)', fr: 'Données totales écrites (TBW)', it: 'Dati totali scritti (TBW)' },
  'Medien- & Integritätsfehler': { en: 'Media & Integrity Errors', fr: 'Erreurs média & intégrité', it: 'Errori media e integrità' },
  'Höchster NVMe-Verschleiß': { en: 'Highest NVMe Wear-Level', fr: 'Usure NVMe maximale', it: 'Usura NVMe massima' },
  'Strukturiert': { en: 'Structured', fr: 'Structuré', it: 'Strutturato' },
  'Kurzer Test': { en: 'Short Test', fr: 'Test court', it: 'Test breve' },
  'Erweiterter Test': { en: 'Extended Test', fr: 'Test étendu', it: 'Test esteso' },
  'Kopieren': { en: 'Copy', fr: 'Copier', it: 'Copia' },
  'Kopiert': { en: 'Copied', fr: 'Copié', it: 'Copiato' },
  'Inspizieren': { en: 'Inspect', fr: 'Inspecter', it: 'Ispeziona' },
  'SMART-Test': { en: 'SMART Test', fr: 'Test SMART', it: 'Test SMART' },
  'Quittieren': { en: 'Acknowledge', fr: 'Acquitter', it: 'Conferma' },
  'Neue Regel': { en: 'New Rule', fr: 'Nouvelle règle', it: 'Nuova regola' },
  'Regel speichern': { en: 'Save Rule', fr: 'Enregistrer la règle', it: 'Salva regola' },
  'Abbrechen': { en: 'Cancel', fr: 'Annuler', it: 'Annulla' },
  'Weiter': { en: 'Continue', fr: 'Continuer', it: 'Avanti' },
  'Zurück': { en: 'Back', fr: 'Retour', it: 'Indietro' },
  'Konfiguration übernehmen': { en: 'Apply Configuration', fr: 'Appliquer la configuration', it: 'Applica configurazione' },
  'Optimal': { en: 'Optimal', fr: 'Optimal', it: 'Ottimale' },
  'Beobachten': { en: 'Monitor', fr: 'Surveiller', it: 'Monitora' },
  'Handlungsbedarf': { en: 'Action Needed', fr: 'Action requise', it: 'Azione richiesta' },
  'Kritisch': { en: 'Critical', fr: 'Critique', it: 'Critico' },
  'Warnung': { en: 'Warning', fr: 'Avertissement', it: 'Avviso' },
  'Normal': { en: 'Normal', fr: 'Normal', it: 'Normale' },
  'Aktiv': { en: 'Active', fr: 'Actif', it: 'Attivo' },
  'Aktionen': { en: 'Actions', fr: 'Actions', it: 'Azioni' },
  'Status': { en: 'Status', fr: 'Statut', it: 'Stato' },
  'Gerät': { en: 'Device', fr: 'Périphérique', it: 'Dispositivo' },
  'Kapazität': { en: 'Capacity', fr: 'Capacité', it: 'Capacità' },
  'Betriebsstunden': { en: 'Power-On Hours', fr: 'Heures de fonctionnement', it: 'Ore di attività' },
  'Schwellenwert': { en: 'Threshold', fr: 'Seuil', it: 'Soglia' },
  'Live-Wert': { en: 'Live Value', fr: 'Valeur temps réel', it: 'Valore live' },
  'Kanäle': { en: 'Channels', fr: 'Canaux', it: 'Canali' },
  'Thermik-Test:': { en: 'Thermal Test:', fr: 'Test thermique :', it: 'Test termico:' },
  'Auffällig': { en: 'Flagged', fr: 'Signalés', it: 'Segnalati' },
  'Laufwerk & Pool': { en: 'Drive & Pool', fr: 'Disque & Pool', it: 'Disco e Pool' },
  '90-Tage Ausfallrisiko': { en: '90-Day Failure Risk', fr: 'Risque de panne (90 j)', it: 'Rischio guasto (90 gg)' },
  'Thermik / Limit': { en: 'Thermal / Limit', fr: 'Thermique / Limite', it: 'Termica / Limite' },
  'Auslösende Faktoren': { en: 'Triggering Factors', fr: 'Facteurs déclencheurs', it: 'Fattori scatenanti' },
  'Restlaufzeit': { en: 'Est. Remaining', fr: 'Durée restante', it: 'Vita stimata' },
  'Benachrichtigungsregel & Bereich': { en: 'Notification Rule & Scope', fr: 'Règle & Portée', it: 'Regola e Ambito' },
  'Warnschwelle (°C)': { en: 'Warning Threshold (°C)', fr: 'Seuil d’alerte (°C)', it: 'Soglia avviso (°C)' },
  'Kritisch (°C)': { en: 'Critical (°C)', fr: 'Critique (°C)', it: 'Critica (°C)' },
  'HDD / SATA Thermische Grenzwerte (smartd -W)': {
    en: 'HDD / SATA Thermal Thresholds (smartd -W)',
    fr: 'Seuils thermiques HDD / SATA (smartd -W)',
    it: 'Soglie termiche HDD / SATA (smartd -W)',
  },
  'NVMe SSD Thermische Grenzwerte (Composite)': {
    en: 'NVMe SSD Thermal Thresholds (Composite)',
    fr: 'Seuils thermiques NVMe SSD (Composite)',
    it: 'Soglie termiche SSD NVMe (Composite)',
  },
  'smartd.conf anzeigen': { en: 'Show smartd.conf', fr: 'Afficher smartd.conf', it: 'Mostra smartd.conf' },
  'smartd.conf ausblenden': { en: 'Hide smartd.conf', fr: 'Masquer smartd.conf', it: 'Nascondi smartd.conf' },
  'SMTP & Webhooks': { en: 'SMTP & Webhooks', fr: 'SMTP & Webhooks', it: 'SMTP e Webhook' },

  // Common Storage / Pools / Updates / ISO Studio phrases
  'Speicher-Pools': { en: 'Storage Pools', fr: 'Pools de stockage', it: 'Pool di archiviazione' },
  'Pool erstellen': { en: 'Create Pool', fr: 'Créer un pool', it: 'Crea pool' },
  'Scrub starten': { en: 'Start Scrub', fr: 'Lancer un scrub', it: 'Avvia scrub' },
  'Speicher-Topologie': { en: 'Storage Topology', fr: 'Topologie de stockage', it: 'Topologia archiviazione' },
  'System-Updates': { en: 'System Updates', fr: 'Mises à jour système', it: 'Aggiornamenti sistema' },
  'Nach Updates suchen': { en: 'Check for Updates', fr: 'Vérifier les mises à jour', it: 'Controlla aggiornamenti' },
  'Updates installieren': { en: 'Install Updates', fr: 'Installer les mises à jour', it: 'Installa aggiornamenti' },
  'Archiso-Projekt herunterladen (.tar)': {
    en: 'Download Archiso Project (.tar)',
    fr: 'Télécharger le projet Archiso (.tar)',
    it: 'Scarica progetto Archiso (.tar)',
  },
  'Pre-Flight prüfen': { en: 'Run Pre-Flight Check', fr: 'Vérifier Pre-Flight', it: 'Verifica Pre-Flight' },
  'Auf linux-lts umstellen': {
    en: 'Switch to linux-lts',
    fr: 'Passer à linux-lts',
    it: 'Passa a linux-lts',
  },
  'Setup-Assistent (Subiquity-Stil)': {
    en: 'Setup Wizard (Subiquity Style)',
    fr: 'Assistant de configuration',
    it: 'Procedura guidata Setup',
  },
  'Herunterladen': { en: 'Download', fr: 'Télécharger', it: 'Scarica' },
  'Speichern': { en: 'Save', fr: 'Enregistrer', it: 'Salva' },
  'Löschen': { en: 'Delete', fr: 'Supprimer', it: 'Elimina' },
  'Bearbeiten': { en: 'Edit', fr: 'Modifier', it: 'Modifica' },
  'Hinzufügen': { en: 'Add', fr: 'Ajouter', it: 'Aggiungi' },
  'Aktualisieren': { en: 'Refresh', fr: 'Actualiser', it: 'Aggiorna' },
  'Neustart': { en: 'Restart', fr: 'Redémarrer', it: 'Riavvia' },
  'Starten': { en: 'Start', fr: 'Démarrer', it: 'Avvia' },
  'Stoppen': { en: 'Stop', fr: 'Arrêter', it: 'Arresta' },
  'Suchen': { en: 'Search', fr: 'Rechercher', it: 'Cerca' },
  'Übersicht': { en: 'Overview', fr: 'Aperçu', it: 'Panoramica' },
  'Einstellungen': { en: 'Settings', fr: 'Paramètres', it: 'Impostazioni' },
  'Konfiguration': { en: 'Configuration', fr: 'Configuration', it: 'Configurazione' },
  'Protokoll': { en: 'Log', fr: 'Journal', it: 'Registro' },
  'Fehler': { en: 'Errors', fr: 'Erreurs', it: 'Errori' },
  'Gesamt': { en: 'Total', fr: 'Total', it: 'Totale' },
  'Belegt': { en: 'Used', fr: 'Utilisé', it: 'Utilizzato' },
  'Frei': { en: 'Free', fr: 'Libre', it: 'Libero' },
  'Temperatur': { en: 'Temperature', fr: 'Température', it: 'Temperatura' },
  'Durchsatz': { en: 'Throughput', fr: 'Débit', it: 'Throughput' },
  'Speicherdruck': { en: 'Memory Pressure', fr: 'Pression mémoire', it: 'Pressione memoria' },
  'Trefferrate': { en: 'Hit Ratio', fr: 'Taux de succès', it: 'Tasso di hit' },

  // v3.4.0 Dual-View Studios, Mobile Emergency Console & Cross-Module Playbooks
  'Geführter Assistent': { en: 'Guided Assistant', fr: 'Assistant guidé', it: 'Assistente guidato' },
  'Experten-Checkliste': { en: 'Expert Checklist', fr: 'Liste d’expert', it: 'Checklist esperto' },
  '1-Klick Vorlagen': { en: '1-Click Templates', fr: 'Modèles 1-clic', it: 'Modelli 1-clic' },
  'Prüfbericht exportieren (.txt)': { en: 'Export Audit Report (.txt)', fr: 'Exporter le rapport (.txt)', it: 'Esporta report (.txt)' },
  'Befehl kopieren': { en: 'Copy Command', fr: 'Copier la commande', it: 'Copia comando' },
  'Trockenlauf': { en: 'Dry Run', fr: 'Simulation', it: 'Test a secco' },
  'Live-Prüfung': { en: 'Live Check', fr: 'Vérification live', it: 'Controllo live' },
  'Zurück zum Desktop': { en: 'Back to Desktop', fr: 'Retour au bureau', it: 'Torna al desktop' },
  'Notfallkonsole': { en: 'Emergency Console', fr: 'Console d’urgence', it: 'Console emergenza' },
  'Übersicht & Alerts': { en: 'Overview & Alerts', fr: 'Aperçu & Alertes', it: 'Panoramica e Avvisi' },
  'Kritische Dienste': { en: 'Critical Services', fr: 'Services critiques', it: 'Servizi critici' },
  'Notfall-Power & Reboot': { en: 'Emergency Power & Reboot', fr: 'Alimentation & Redémarrage', it: 'Alimentazione e Riavvio' },
  'Notfall-Playbooks': { en: 'Emergency Playbooks', fr: 'Playbooks d’urgence', it: 'Playbook emergenza' },
  'Aktuelle System-Meldungen': { en: 'Current System Alerts', fr: 'Alertes système actuelles', it: 'Avvisi di sistema attuali' },
  'Abgesicherte Notfall-Steuerung': { en: 'Protected Emergency Control', fr: 'Contrôle d’urgence protégé', it: 'Controllo emergenza protetto' },
  'Host neu starten': { en: 'Reboot Host', fr: 'Redémarrer l’hôte', it: 'Riavvia host' },
  'Host herunterfahren': { en: 'Shutdown Host', fr: 'Éteindre l’hôte', it: 'Spegni host' },
  'Neustarten': { en: 'Restart', fr: 'Redémarrer', it: 'Riavvia' },
  'Offene Incidents': { en: 'Open Incidents', fr: 'Incidents ouverts', it: 'Incidenti aperti' },
  'NAS-Flotte': { en: 'NAS Fleet', fr: 'Flotte NAS', it: 'Flotta NAS' },
  'SMB-Not-Aus': { en: 'SMB Emergency Freeze', fr: 'Arrêt d’urgence SMB', it: 'Blocco emergenza SMB' },
  'Modul-Playbooks öffnen': { en: 'Open Module Playbooks', fr: 'Ouvrir les playbooks', it: 'Apri playbook moduli' },
  'ArctisOS Geführte Aufgaben-Assistenten': { en: 'ArctisOS Guided Task Playbooks', fr: 'Playbooks guidés ArctisOS', it: 'Playbook guidati ArctisOS' },
  'Private Cloud & Paperless Alltag': { en: 'Private Cloud & Paperless Daily Flow', fr: 'Cloud privé & Zéro papier', it: 'Cloud privato e Documenti' },
  'Arch-Update-Schutzschild & Initramfs-Heilung': { en: 'Arch Update Shield & Initramfs Autofix', fr: 'Bouclier Arch & Autofix Initramfs', it: 'Scudo Arch e Autofix Initramfs' },
  'Persönliche Souveränität: Mail, Kalender & Git': { en: 'Personal Sovereignty: Mail, Calendar & Git', fr: 'Souveraineté : Mail, Agenda & Git', it: 'Sovranità: Mail, Calendario e Git' },
  'Mobiler Notfall-Drill & Sofort-Diagnose': { en: 'Mobile Emergency Drill & Rapid Diagnostics', fr: 'Exercice d’urgence mobile & Diagnostic', it: 'Test emergenza mobile e Diagnosi' },
  'Reverse-Proxy, SSO-Portal & Privates Git-Hub': { en: 'Reverse Proxy, SSO Portal & Private Git Hub', fr: 'Reverse Proxy, Portail SSO & Git privé', it: 'Reverse Proxy, Portale SSO e Git privato' },
  'Arch-Update-Schutzschild & Initramfs-Autofix': { en: 'Arch Update Shield & Initramfs Autofix', fr: 'Bouclier de mise à jour Arch & Initramfs', it: 'Scudo aggiornamenti Arch e Initramfs' },
  'Smartphone-Foto-Tresor & Medien-Sync-Studio': { en: 'Smartphone Photo Vault & Media Sync Studio', fr: 'Coffre photo mobile & Studio sync média', it: 'Cassaforte foto mobile e Sync media' },
  'E-Mail-Archiv (IMAP) & CalDAV/CardDAV-Studio': { en: 'Email Archive (IMAP) & CalDAV/CardDAV Studio', fr: 'Archive mail (IMAP) & Studio CalDAV/CardDAV', it: 'Archivio email (IMAP) e Studio CalDAV/CardDAV' },
  'OCR-Dokumentenarchiv & PDF-Posteingang': { en: 'OCR Document Archive & PDF Inbox', fr: 'Archive OCR & Boîte de réception PDF', it: 'Archivio OCR e Posta PDF' },
  'Studio öffnen': { en: 'Open Studio', fr: 'Ouvrir le studio', it: 'Apri studio' },
  'Alle Schritte ausführen': { en: 'Run All Steps', fr: 'Tout exécuter', it: 'Esegui tutti i passaggi' },

  // v3.5.0 Arktika Paruo: Dashboard Profiles & 6 Dual-View Studio Suites
  'Dashboard-Profil': { en: 'Dashboard Profile', fr: 'Profil du tableau de bord', it: 'Profilo Dashboard' },
  'Heim': { en: 'Home', fr: 'Maison', it: 'Casa' },
  'Homelab': { en: 'Homelab', fr: 'Homelab', it: 'Homelab' },
  'Studio': { en: 'Studio', fr: 'Studio', it: 'Studio' },
  'Profil: Heim': { en: 'Profile: Home', fr: 'Profil : Maison', it: 'Profilo: Casa' },
  'Profil: Homelab': { en: 'Profile: Homelab', fr: 'Profil : Homelab', it: 'Profilo: Homelab' },
  'Profil: Studio': { en: 'Profile: Studio', fr: 'Profil : Studio', it: 'Profilo: Studio' },
  'Favoriten': { en: 'Favorites', fr: 'Favoris', it: 'Preferiti' },
  'Private Tresore (gocryptfs & VeraCrypt)': { en: 'Private Vaults (gocryptfs & VeraCrypt)', fr: 'Coffres privés (gocryptfs & VeraCrypt)', it: 'Casseforti private (gocryptfs e VeraCrypt)' },
  'VeraCrypt & Bitwarden-Tresor Studio': { en: 'VeraCrypt & Bitwarden Vault Studio', fr: 'Studio Coffre VeraCrypt & Bitwarden', it: 'Studio Cassaforte VeraCrypt e Bitwarden' },
  'Sicherheits-Berater & Härtungs-Studio': { en: 'Security Advisor & Hardening Studio', fr: 'Studio Conseiller sécurité & Durcissement', it: 'Studio Consulente sicurezza e Hardening' },
  'Audit-Log & Forensik-Studio': { en: 'Audit Log & Forensics Studio', fr: 'Studio Journal d’audit & Forensique', it: 'Studio Log audit e Forensics' },
  'Syslog-Zentrale & Netzwerk-Log-Archiv': { en: 'Syslog Center & Network Log Archive', fr: 'Centre Syslog & Archive journaux réseau', it: 'Centro Syslog e Archivio log di rete' },
  'ZeroTier Mesh-VPN & SD-WAN Studio': { en: 'ZeroTier Mesh-VPN & SD-WAN Studio', fr: 'Studio VPN maillé ZeroTier & SD-WAN', it: 'Studio VPN Mesh ZeroTier e SD-WAN' },
  'Netzwerk-Diagnose-Studio (iperf3, mtr, DNS & LAN)': { en: 'Network Diagnostics Studio (iperf3, mtr, DNS & LAN)', fr: 'Studio Diagnostic réseau (iperf3, mtr, DNS & LAN)', it: 'Studio Diagnostica rete (iperf3, mtr, DNS e LAN)' },
  'LAN-Jump-Konsole & 2FA-Bastion Studio': { en: 'LAN Jump Console & 2FA Bastion Studio', fr: 'Studio Console de rebond LAN & Bastion 2FA', it: 'Studio Console Jump LAN e Bastion 2FA' },
  'K3s Kubernetes-Cluster Studio': { en: 'K3s Kubernetes Cluster Studio', fr: 'Studio Cluster Kubernetes K3s', it: 'Studio Cluster Kubernetes K3s' },
  'V2V-VM-Migration & Disk-Konverter Studio': { en: 'V2V VM Migration & Disk Converter Studio', fr: 'Studio Migration VM V2V & Convertisseur disque', it: 'Studio Migrazione VM V2V e Convertitore dischi' },
  'USB/IP Netzwerk-Durchreichung Studio': { en: 'USB/IP Network Passthrough Studio', fr: 'Studio Partage réseau USB/IP', it: 'Studio Passthrough di rete USB/IP' },
  'PWM-Lüfterkurven & Notfall-Kühlung Studio': { en: 'PWM Fan Curves & Emergency Cooling Studio', fr: 'Studio Courbes PWM & Refroidissement', it: 'Studio Curve ventole PWM e Raffreddamento' },
  'NVMe-Thermik-Heatmap & Backplane Studio': { en: 'NVMe Thermal Heatmap & Backplane Studio', fr: 'Studio Carte thermique NVMe & Backplane', it: 'Studio Heatmap termica NVMe e Backplane' },
  'SSD-Cache & Auto-Tiering Studio': { en: 'SSD Cache & Auto-Tiering Studio', fr: 'Studio Cache SSD & Auto-Tiering', it: 'Studio Cache SSD e Auto-Tiering' },
  'Foto- & Medien-Galerie Studio': { en: 'Photo & Media Gallery Studio', fr: 'Studio Galerie photo & média', it: 'Studio Galleria foto e media' },
  'Download-Station & Nacht-Scheduler Studio': { en: 'Download Station & Night Scheduler Studio', fr: 'Studio Station de téléchargement & Nuit', it: 'Studio Download Station e Scheduler notturno' },
  'Druck- & Scan-Hub Studio (AirPrint / SANE / OCR)': { en: 'Print & Scan Hub Studio (AirPrint / SANE / OCR)', fr: 'Studio Hub Impression & Scan (AirPrint / SANE / OCR)', it: 'Studio Hub Stampa e Scansione (AirPrint / SANE / OCR)' },

  // v3.6.0 Norda Kardelo: Unified Notification & Alert Center + 6 Dual-View Studio Suites
  'Benachrichtigungs- & Alarm-Center': { en: 'Notification & Alert Center', fr: 'Centre de notifications & alertes', it: 'Centro notifiche e allarmi' },
  'Alarm-Feed': { en: 'Alert Feed', fr: 'Flux d’alertes', it: 'Feed allarmi' },
  'Stummschaltung & Ruhezeiten': { en: 'Snooze & Quiet Hours', fr: 'Sourdine & Heures calmes', it: 'Silenziamento e Ore silenziose' },
  'Schwellwerte & Webhooks': { en: 'Thresholds & Webhooks', fr: 'Seuils & Webhooks', it: 'Soglie e Webhook' },
  'Globale Stummschaltung (Wartungsmodus)': { en: 'Global Snooze (Maintenance Mode)', fr: 'Sourdine globale (Mode maintenance)', it: 'Silenziamento globale (Manutenzione)' },
  'Quellenbezogene Stummschaltung': { en: 'Per-Source Snooze', fr: 'Sourdine par source', it: 'Silenziamento per sorgente' },
  'Tägliche Ruhezeiten (Quiet Hours)': { en: 'Daily Quiet Hours', fr: 'Heures calmes quotidiennes', it: 'Ore silenziose giornaliere' },
  'Stumm': { en: 'Muted', fr: 'En sourdine', it: 'Silenziato' },
  'Ruhezeit': { en: 'Quiet Hours', fr: 'Heures calmes', it: 'Ore silenziose' },
  'ZFS-Topologie & VDEV-Karte Studio': { en: 'ZFS Topology & VDEV Map Studio', fr: 'Studio Topologie ZFS & Carte VDEV', it: 'Studio Topologia ZFS e Mappa VDEV' },
  'ZFS ARC & L2ARC Cache-Studio': { en: 'ZFS ARC & L2ARC Cache Studio', fr: 'Studio Cache ZFS ARC & L2ARC', it: 'Studio Cache ZFS ARC e L2ARC' },
  'Fremd-Datenträger & Pool-Import Studio': { en: 'Foreign Disk & Pool Import Studio', fr: 'Studio Import de disques & pools externes', it: 'Studio Importazione dischi e pool esterni' },
  'SMART-Ausfallprognose Studio': { en: 'SMART Failure Forecast Studio', fr: 'Studio Prévision de panne SMART', it: 'Studio Previsione guasti SMART' },
  'NVMe-Regeln & Thermik-Alarme Studio': { en: 'NVMe Rules & Thermal Alerts Studio', fr: 'Studio Règles NVMe & Alertes thermiques', it: 'Studio Regole NVMe e Allarmi termici' },
  'SMART E-Mail-Alarm Studio': { en: 'SMART Email Alert Studio', fr: 'Studio Alertes e-mail SMART', it: 'Studio Allarmi email SMART' },
  'Live-Dateisitzungen & Sperren Studio': { en: 'Live File Sessions & Locks Studio', fr: 'Studio Sessions fichiers & Verrous en direct', it: 'Studio Sessioni file e Blocchi live' },
  'Rechtematrix & ACL Studio': { en: 'Permission Matrix & ACL Studio', fr: 'Studio Matrice de droits & ACL', it: 'Studio Matrice permessi e ACL' },
  'Extra-Protokolle Studio (S3 / WebDAV / Apple / DLNA)': { en: 'Extra Protocols Studio (S3 / WebDAV / Apple / DLNA)', fr: 'Studio Protocoles étendus (S3 / WebDAV / Apple / DLNA)', it: 'Studio Protocolli extra (S3 / WebDAV / Apple / DLNA)' },
  'ISO-Mount & Loopback-Freigaben Studio': { en: 'ISO Mount & Loopback Shares Studio', fr: 'Studio Montage ISO & Partages Loopback', it: 'Studio Montaggio ISO e Condivisioni Loopback' },
  'ISO-Integrität & GPG-Signierung Studio': { en: 'ISO Integrity & GPG Signing Studio', fr: 'Studio Intégrité ISO & Signature GPG', it: 'Studio Integrità ISO e Firma GPG' },
  'Boot-Lifecycle & Kernel-Fallback Studio': { en: 'Boot Lifecycle & Kernel Fallback Studio', fr: 'Studio Cycle de démarrage & Repli noyau', it: 'Studio Ciclo di avvio e Fallback kernel' },
  'LXC-Systemcontainer Studio': { en: 'LXC System Containers Studio', fr: 'Studio Conteneurs système LXC', it: 'Studio Container di sistema LXC' },
  'KVM & Libvirt Live-Ops Studio': { en: 'KVM & Libvirt Live-Ops Studio', fr: 'Studio Opérations live KVM & Libvirt', it: 'Studio Operazioni live KVM e Libvirt' },
  'Docker-Compose Live-Stack Studio': { en: 'Docker Compose Live Stack Studio', fr: 'Studio Pile Docker Compose en direct', it: 'Studio Stack Docker Compose live' },
  'USV / NUT-Zentrale & Notabschaltung Studio': { en: 'UPS / NUT Center & Safe Shutdown Studio', fr: 'Studio Onduleur NUT & Arrêt sécurisé', it: 'Studio Centro UPS NUT e Spegnimento sicuro' },
  'Pacman Live-Upgrade & Kernel-Guard Studio': { en: 'Pacman Live Upgrade & Kernel Guard Studio', fr: 'Studio Mise à jour Pacman & Bouclier noyau', it: 'Studio Aggiornamento Pacman e Guardia kernel' },
  'Storage Live-Ops Studio (ZFS / MDADM / LVM)': { en: 'Storage Live-Ops Studio (ZFS / MDADM / LVM)', fr: 'Studio Opérations stockage live (ZFS / MDADM / LVM)', it: 'Studio Operazioni storage live (ZFS / MDADM / LVM)' },

  // v3.7.0 Polusa Alaudo: Exportable System Handover & Health Passport (HTML) + 6 Dual-View Studio Suites
  'System-Übergabe- & Gesundheits-Pass (HTML)': { en: 'System Handover & Health Passport (HTML)', fr: 'Passeport de transfert & santé système (HTML)', it: 'Passaporto consegna e salute sistema (HTML)' },
  'Übergabe-Pass (HTML)': { en: 'Handover Passport (HTML)', fr: 'Passeport transfert (HTML)', it: 'Passaporto consegna (HTML)' },
  'Familien-Notfallpass': { en: 'Family Emergency Passport', fr: 'Passeport d’urgence familial', it: 'Passaporto emergenza famiglia' },
  'Admin-Übergabe Vollständig': { en: 'Full Admin Handover', fr: 'Transfert Admin complet', it: 'Consegna Admin completa' },
  'Datenschutz-Audit (Redacted)': { en: 'Privacy Audit (Redacted)', fr: 'Audit confidentialité (Anonymisé)', it: 'Audit privacy (Oscurato)' },
  'HTML-Pass herunterladen': { en: 'Download HTML Passport', fr: 'Télécharger le passeport HTML', it: 'Scarica passaporto HTML' },
  'A4 drucken / PDF': { en: 'Print A4 / PDF', fr: 'Imprimer A4 / PDF', it: 'Stampa A4 / PDF' },
  'Vorschau (Live-HTML)': { en: 'Live HTML Preview', fr: 'Aperçu HTML en direct', it: 'Anteprima HTML live' },
  'Sensible Daten schwärzen (IPs, Seriennummern, MACs, Hosts)': { en: 'Redact Sensitive Data (IPs, Serials, MACs, Hosts)', fr: 'Masquer les données sensibles (IP, numéros de série, MAC, hôtes)', it: 'Oscura dati sensibili (IP, seriali, MAC, host)' },
  'Automations-Studio & Ereignis-Autopilot': { en: 'Automation Studio & Event Autopilot', fr: 'Studio d’automatisation & Pilote automatique', it: 'Studio Automazione e Autopilota eventi' },
  'Wartungs-Kalender & Scrub/SMART-Autopilot': { en: 'Maintenance Calendar & Scrub/SMART Autopilot', fr: 'Calendrier de maintenance & Pilote Scrub/SMART', it: 'Calendario manutenzione e Autopilota Scrub/SMART' },
  'Systemd-Dienste & Boot-Analyse Studio': { en: 'Systemd Services & Boot Analysis Studio', fr: 'Studio Services Systemd & Analyse démarrage', it: 'Studio Servizi Systemd e Analisi avvio' },
  'Energie-, Akustik- & Thermik-Studio': { en: 'Energy, Acoustics & Thermal Studio', fr: 'Studio Énergie, Acoustique & Thermique', it: 'Studio Energia, Acustica e Termica' },
  'Energie-Zeitpläne & RTC-Weck-Autopilot': { en: 'Power Schedules & RTC Wake Autopilot', fr: 'Plannings d’énergie & Réveil RTC automatique', it: 'Piani energetici e Autopilota sveglia RTC' },
  'Wake-on-LAN Schaltzentrale & Zeitplan-Wecker': { en: 'Wake-on-LAN Control Center & Scheduled Wake', fr: 'Centrale Wake-on-LAN & Réveil planifié', it: 'Centrale Wake-on-LAN e Sveglia programmata' },
  'Enterprise-Backups: Veeam Hardened & Proxmox PBS': { en: 'Enterprise Backups: Veeam Hardened & Proxmox PBS', fr: 'Sauvegardes Entreprise : Veeam Hardened & Proxmox PBS', it: 'Backup Enterprise: Veeam Hardened e Proxmox PBS' },
  'Offline-USB-Tresor & 3-2-1 Air-Gap Autopilot': { en: 'Offline USB Vault & 3-2-1 Air-Gap Autopilot', fr: 'Coffre USB hors ligne & Pilote Air-Gap 3-2-1', it: 'Vault USB offline e Autopilota Air-Gap 3-2-1' },
  'LTO-Bandarchiv & LTFS-Langzeit-Studio': { en: 'LTO Tape Archive & LTFS Long-Term Studio', fr: 'Archive sur bande LTO & Studio LTFS long terme', it: 'Archivio nastri LTO e Studio LTFS a lungo termine' },
  'Zeitreise-Hub: ZFS-Snapshots, Volltext & Papierkorb': { en: 'Time Machine Hub: ZFS Snapshots, Full-Text & Recycle Bin', fr: 'Hub Machine à remonter le temps : ZFS, Texte intégral & Corbeille', it: 'Hub Macchina del tempo: Snapshot ZFS, Ricerca e Cestino' },
  'Sichere Datei-Freigabelinks Studio': { en: 'Secure File Share Links Studio', fr: 'Studio Liens de partage sécurisés', it: 'Studio Link di condivisione sicuri' },
  'Papierkorb & Snapshot-Rettungs-Studio': { en: 'Recycle Bin & Snapshot Recovery Studio', fr: 'Studio Corbeille & Récupération Snapshot', it: 'Studio Cestino e Ripristino Snapshot' },
  'Echtzeit-I/O- & Latenz-Profiler Studio': { en: 'Real-Time I/O & Latency Profiler Studio', fr: 'Studio Profileur I/O & Latence temps réel', it: 'Studio Profiler I/O e Latenza in tempo reale' },
  'Speicher-Treemap & SHA-256 Duplikat-Studio': { en: 'Storage Treemap & SHA-256 Duplicate Studio', fr: 'Studio Treemap stockage & Doublons SHA-256', it: 'Studio Treemap archiviazione e Duplicati SHA-256' },
  'ZFS-, Kernel-Sysctl- & SMB3-Tuning-Studio': { en: 'ZFS, Kernel Sysctl & SMB3 Tuning Studio', fr: 'Studio Optimisation ZFS, Sysctl noyau & SMB3', it: 'Studio Tuning ZFS, Sysctl kernel e SMB3' },
  'Netzwerk- & Geräte-Wächter Studio': { en: 'Network & Device Guard Studio', fr: 'Studio Gardien réseau & appareils', it: 'Studio Guardia rete e dispositivi' },
  'NAS- & Heimnetz-Speedtest Studio (1G / 2,5G / 10G)': { en: 'NAS & Home Network Speedtest Studio (1G / 2.5G / 10G)', fr: 'Studio Speedtest NAS & Réseau local (1G / 2,5G / 10G)', it: 'Studio Speedtest NAS e Rete locale (1G / 2.5G / 10G)' },
  'Live-Netzwerk-Manager & 60s-Rollback-Studio': { en: 'Live Network Manager & 60s Rollback Studio', fr: 'Studio Gestionnaire réseau live & Rollback 60s', it: 'Studio Gestore rete live e Rollback 60s' },

  // v3.8.0 Arktika Lanio: Interactive Incident & Troubleshooting Runbook Assistant + 6 Dual-View Studio Suites (18 Panels)
  'Notfall- & Störungs-Runbook-Assistent': { en: 'Incident & Troubleshooting Runbook Assistant', fr: 'Assistant Runbooks d’urgence & dépannage', it: 'Assistente Runbook emergenze e guasti' },
  'Notfall- & Störungs-Runbooks': { en: 'Incident & Troubleshooting Runbooks', fr: 'Runbooks d’urgence & dépannage', it: 'Runbook emergenze e guasti' },
  'Notfall-Runbooks': { en: 'Incident Runbooks', fr: 'Runbooks d’urgence', it: 'Runbook emergenze' },
  'Hardware-, Chipsatz- & GPU-Treiber-Diagnose': { en: 'Hardware, Chipset & GPU Driver Diagnostics', fr: 'Diagnostic matériel, chipset & pilotes GPU', it: 'Diagnostica hardware, chipset e driver GPU' },
  'Thermik-, Lüfter- & Live-Sensoren-Notfall': { en: 'Thermal, Fan & Live Sensor Emergency', fr: 'Urgence thermique, ventilateurs & capteurs', it: 'Emergenza termica, ventole e sensori live' },
  'Degradierter Speicher-Pool & S.M.A.R.T.-Ausfall': { en: 'Degraded Storage Pool & S.M.A.R.T. Failure', fr: 'Pool de stockage dégradé & panne S.M.A.R.T.', it: 'Pool storage degradato e guasto S.M.A.R.T.' },
  'Netzwerk-, Firewall- oder VPN-Aussperrung': { en: 'Network, Firewall or VPN Lockout Recovery', fr: 'Récupération blocage réseau, pare-feu ou VPN', it: 'Ripristino blocco rete, firewall o VPN' },
  'Kernel-Update, Initramfs & GRUB Boot-Failback': { en: 'Kernel Update, Initramfs & GRUB Boot Failback', fr: 'Mise à jour noyau, Initramfs & GRUB Failback', it: 'Aggiornamento kernel, Initramfs e GRUB Failback' },
  'USV-Stromausfall & Geordnete Notabschaltung': { en: 'UPS Power Outage & Graceful Emergency Shutdown', fr: 'Coupure onduleur & arrêt d’urgence ordonné', it: 'Blackout UPS e spegnimento d’emergenza sicuro' },
  'SHA-256 Protokoll (.txt)': { en: 'SHA-256 Protocol (.txt)', fr: 'Protocole SHA-256 (.txt)', it: 'Protocollo SHA-256 (.txt)' },
  'Laufwerks-Slots, Backplane & LED-Ortung Studio': { en: 'Drive Bays, Backplane & LED Locator Studio', fr: 'Studio Baies de disques, fond de panier & LED', it: 'Studio Slot dischi, backplane e LED' },
  'Chipsatz- & GPU-Treiber-Zentrale Studio': { en: 'Chipset & GPU Driver Center Studio', fr: 'Studio Centre pilotes chipset & GPU', it: 'Studio Centro driver chipset e GPU' },
  'IOMMU & VFIO Hardware-Passthrough Studio': { en: 'IOMMU & VFIO Hardware Passthrough Studio', fr: 'Studio Passthrough matériel IOMMU & VFIO', it: 'Studio Passthrough hardware IOMMU e VFIO' },
  'Firewall & Intrusion Prevention (IPS) Studio': { en: 'Firewall & Intrusion Prevention (IPS) Studio', fr: 'Studio Pare-feu & Prévention d’intrusion (IPS)', it: 'Studio Firewall e Intrusion Prevention (IPS)' },
  'Live nftables-Firewall & WireGuard VPN Studio': { en: 'Live nftables Firewall & WireGuard VPN Studio', fr: 'Studio Pare-feu nftables & VPN WireGuard live', it: 'Studio Firewall nftables e VPN WireGuard live' },
  'HTTPS Reverse-Proxy & Subdomain-Router Studio': { en: 'HTTPS Reverse Proxy & Subdomain Router Studio', fr: 'Studio Reverse Proxy HTTPS & Routeur sous-domaines', it: 'Studio Reverse Proxy HTTPS e Router sottodomini' },
  'Cold-Data-Lifecycle-Mover (ILM) Studio': { en: 'Cold Data Lifecycle Mover (ILM) Studio', fr: 'Studio Migration données froides (ILM)', it: 'Studio Gestione dati freddi (ILM)' },
  'Speicher-Quotas & Platzfresser-Analyse Studio': { en: 'Storage Quotas & Space Analyzer Studio', fr: 'Studio Quotas de stockage & Analyse d’espace', it: 'Studio Quote archiviazione e Analisi spazio' },
  'WORM- & GoBD-Compliance-Tresor Studio': { en: 'WORM & Compliance Vault Studio', fr: 'Studio Coffre WORM & Conformité', it: 'Studio Vault WORM e Conformità' },
  '1-Klick App-Store & Paket-Zentrum Studio': { en: '1-Click App Store & Package Center Studio', fr: 'Studio App Store 1-Clic & Centre de paquets', it: 'Studio App Store 1-Click e Centro pacchetti' },
  'App-Proxy-Portal & Auto-SSL Studio': { en: 'App Proxy Portal & Auto-SSL Studio', fr: 'Studio Portail proxy d’apps & Auto-SSL', it: 'Studio Portale proxy app e Auto-SSL' },
  'Privat-Cloud-Portal (Familie & Team) Studio': { en: 'Private Cloud Portal (Family & Team) Studio', fr: 'Studio Portail Cloud privé (Famille & Équipe)', it: 'Studio Portale Cloud privato (Famiglia e Team)' },
  'Multi-NAS-Zentrale (CMS) & Flotten-Richtlinien Studio': { en: 'Multi-NAS Hub (CMS) & Fleet Policy Studio', fr: 'Studio Centrale Multi-NAS (CMS) & Stratégies', it: 'Studio Centrale Multi-NAS (CMS) e Policy flotta' },
  'NAS-Migration & Cutover Studio': { en: 'NAS Migration & Cutover Studio', fr: 'Studio Migration NAS & Bascule', it: 'Studio Migrazione NAS e Cutover' },
  'Peer-to-Peer DR-Replikation (ZFS & Btrfs) Studio': { en: 'Peer-to-Peer DR Replication (ZFS & Btrfs) Studio', fr: 'Studio Réplication DR pair-à-pair (ZFS & Btrfs)', it: 'Studio Replica DR Peer-to-Peer (ZFS e Btrfs)' },
  'Ordner-Autopilot & Regel-Engine Studio': { en: 'Folder Autopilot & Rule Engine Studio', fr: 'Studio Pilote de dossiers & Moteur de règles', it: 'Studio Autopilota cartelle e Motore regole' },
  'Snapshot-Dateibrowser & Einzel-Restore Studio': { en: 'Snapshot File Browser & Granular Restore Studio', fr: 'Studio Explorateur de snapshots & Restauration', it: 'Studio Browser snapshot e Ripristino singolo' },
  'Universal Search & Volltext-Index Studio': { en: 'Universal Search & Full-Text Index Studio', fr: 'Studio Recherche universelle & Index texte intégral', it: 'Studio Ricerca universale e Indice full-text' },

  // v3.9.0 Glacia Pandiono: Maintenance Window & Risk Pre-Flight Gate (SHA-256) + 6 Dual-View Studio Suites (18 Panels)
  'Wartungsfenster- & Risiko-Pre-Flight-Gate': { en: 'Maintenance Window & Risk Pre-Flight Gate', fr: 'Portail Pre-Flight fenêtre de maintenance & risques', it: 'Gate Pre-Flight finestra di manutenzione e rischi' },
  'Wartungs-Pre-Flight-Gate': { en: 'Maintenance Pre-Flight Gate', fr: 'Portail Pre-Flight maintenance', it: 'Gate Pre-Flight manutenzione' },
  'Pre-Flight-Gate': { en: 'Pre-Flight Gate', fr: 'Portail Pre-Flight', it: 'Gate Pre-Flight' },
  'SHA-256 Freigabebericht (.txt)': { en: 'SHA-256 Release Report (.txt)', fr: 'Rapport d’approbation SHA-256 (.txt)', it: 'Report rilascio SHA-256 (.txt)' },
  'Laufwerks-Doktor & Tausch-Assistent Studio': { en: 'Disk Doctor & Replacement Wizard Studio', fr: 'Studio Docteur de disques & Assistant remplacement', it: 'Studio Dottore dischi e Procedura sostituzione' },
  'ZFS ARC & L2ARC Zeitlinien-Studio': { en: 'ZFS ARC & L2ARC Timeline Studio', fr: 'Studio Chronologie ZFS ARC & L2ARC', it: 'Studio Cronologia ZFS ARC e L2ARC' },
  'Kapazitäts- & SSD-Lebensdauer-Prognose Studio': { en: 'Capacity & SSD Endurance Forecast Studio', fr: 'Studio Prévision capacité & endurance SSD', it: 'Studio Previsione capacità e durata SSD' },
  'Live-Prozess- & I/O-Cockpit Studio': { en: 'Live Process & I/O Cockpit Studio', fr: 'Studio Cockpit processus & I/O en direct', it: 'Studio Cockpit processi e I/O live' },
  'Live Thermal-Matrix & smartctl Inspektor Studio': { en: 'Live Thermal Matrix & smartctl Inspector Studio', fr: 'Studio Matrice thermique & Inspecteur smartctl', it: 'Studio Matrice termica e Ispettore smartctl' },
  'Live-Traffic-Topologie & Client-Sperr-Studio': { en: 'Live Traffic Topology & Client Block Studio', fr: 'Studio Topologie trafic & Blocage clients', it: 'Studio Topologia traffico e Blocco client' },
  'Verzeichnisdienste & Kerberos/LDAP-Studio': { en: 'Directory Services & Kerberos/LDAP Studio', fr: 'Studio Annuaires & Kerberos/LDAP', it: 'Studio Servizi directory e Kerberos/LDAP' },
  'Zero-Trust PAM-2FA & SSH-Studio': { en: 'Zero-Trust PAM-2FA & SSH Studio', fr: 'Studio Zero-Trust PAM-2FA & SSH', it: 'Studio Zero-Trust PAM-2FA e SSH' },
  'Linux-Benutzer, Samba & SSH-Key-Studio': { en: 'Linux Users, Samba & SSH Key Studio', fr: 'Studio Utilisateurs Linux, Samba & Clés SSH', it: 'Studio Utenti Linux, Samba e Chiavi SSH' },
  'Ransomware-Dateischutz & Papierkorb-Studio': { en: 'Ransomware File Shield & Recycle Bin Studio', fr: 'Studio Bouclier anti-ransomware & Corbeille', it: 'Studio Scudo ransomware e Cestino file' },
  'Restic & Borg Backup-Tresor-Studio': { en: 'Restic & Borg Backup Vault Studio', fr: 'Studio Coffre de sauvegarde Restic & Borg', it: 'Studio Vault backup Restic e Borg' },
  'Restore-Drills & SHA-256-Verifikations-Studio': { en: 'Restore Drills & SHA-256 Verification Studio', fr: 'Studio Exercices de restauration & SHA-256', it: 'Studio Test ripristino e Verifica SHA-256' },
  'Hybrid-Cloud-Mount & SSD-Cache-Studio': { en: 'Hybrid Cloud Mount & SSD Cache Studio', fr: 'Studio Montage Cloud hybride & Cache SSD', it: 'Studio Mount Cloud ibrido e Cache SSD' },
  'USB- & SD-Karten-Sofortkopie-Studio': { en: 'USB & SD Card Instant Copy Studio', fr: 'Studio Copie instantanée USB & carte SD', it: 'Studio Copia istantanea USB e scheda SD' },
  'Familien-Speicher-Budget & Kontingent-Studio': { en: 'Family Storage Budget & Quota Studio', fr: 'Studio Budget stockage famille & Quotas', it: 'Studio Budget archiviazione famiglia e Quote' },
  'Benutzer-Speicher-Quotas & ZFS-Governance-Studio': { en: 'User Storage Quotas & ZFS Governance Studio', fr: 'Studio Quotas utilisateurs & Gouvernance ZFS', it: 'Studio Quote utenti e Governance ZFS' },
  'Arch-Paket-, Kernel- & Initramfs-Studio': { en: 'Arch Package, Kernel & Initramfs Studio', fr: 'Studio Paquets Arch, Noyau & Initramfs', it: 'Studio Pacchetti Arch, Kernel e Initramfs' },
  'Systemd-Dienste & Journald-Forensik-Studio': { en: 'Systemd Services & Journald Forensics Studio', fr: 'Studio Services Systemd & Journald', it: 'Studio Servizi Systemd e Forensics Journald' },
  'Live-Vorfall-Zeitlinie & SSE-Audit-Studio': { en: 'Live Incident Timeline & SSE Audit Studio', fr: 'Studio Chronologie incidents & Audit SSE', it: 'Studio Cronologia incidenti e Audit SSE' },
  // v3.10.0 Norda Tetrao — Baseline Compliance Drift Auditor & 6 Dual-View Studio Suites
  'Baseline-Compliance- & Konfigurations-Drift-Auditor': { en: 'Baseline Compliance & Configuration Drift Auditor', fr: 'Auditeur de conformité & dérive de configuration', it: 'Auditor conformità baseline e drift configurazione' },
  'Compliance- & Drift-Auditor': { en: 'Compliance & Drift Auditor', fr: 'Auditeur Conformité & Dérive', it: 'Auditor Conformità e Drift' },
  'Compliance & Drift': { en: 'Compliance & Drift', fr: 'Conformité & Dérive', it: 'Conformità e Drift' },
  'SHA-256 Compliance-Bericht (.txt)': { en: 'SHA-256 Compliance Report (.txt)', fr: 'Rapport conformité SHA-256 (.txt)', it: 'Report conformità SHA-256 (.txt)' },
  'Batch-Remediation-Skript kopieren': { en: 'Copy Batch Remediation Script', fr: 'Copier le script de remédiation', it: 'Copia script di rimedio batch' },
  'Live ZFS- & Btrfs-Pool- & Snapshot-Studio': { en: 'Live ZFS & Btrfs Pool & Snapshot Studio', fr: 'Studio Pools & Instantanés ZFS/Btrfs Live', it: 'Studio Pool e Snapshot ZFS/Btrfs Live' },
  'Live S.M.A.R.T.- & NVMe-Gesundheits-Studio': { en: 'Live S.M.A.R.T. & NVMe Health Studio', fr: 'Studio Santé S.M.A.R.T. & NVMe Live', it: 'Studio Salute S.M.A.R.T. e NVMe Live' },
  'Live-Ordneranalyse & SHA-256 Dedupe-Studio': { en: 'Live Folder Analysis & SHA-256 Dedupe Studio', fr: 'Studio Analyse dossiers & Déduplication SHA-256', it: 'Studio Analisi cartelle e Deduplica SHA-256' },
  'Docker-Update-Wächter, Live-Limits & Compose-Studio': { en: 'Docker Update Guard, Live Limits & Compose Studio', fr: 'Studio Garde Docker, Limites & Compose', it: 'Studio Guardia Docker, Limiti e Compose' },
  'App-Store 1-Klick-Stacks & Container-Backup Studio': { en: 'App Store 1-Click Stacks & Container Backup Studio', fr: 'Studio Stacks 1-Clic & Sauvegarde Conteneurs', it: 'Studio Stack 1-Click e Backup Container' },
  'Live SNMPv3 AuthPriv Daemon Studio': { en: 'Live SNMPv3 AuthPriv Daemon Studio', fr: 'Studio Démon SNMPv3 AuthPriv Live', it: 'Studio Demone SNMPv3 AuthPriv Live' },
  'Live PXE/TFTP Netboot Daemon Studio': { en: 'Live PXE/TFTP Netboot Daemon Studio', fr: 'Studio Démon Netboot PXE/TFTP Live', it: 'Studio Demone Netboot PXE/TFTP Live' },
  'Live CPU-Power-Governor Daemon Studio': { en: 'Live CPU Power Governor Daemon Studio', fr: 'Studio Démon Gouverneur CPU Live', it: 'Studio Demone Governor CPU Live' },
  'Live SMB- & NFS-Client- & Lock-Studio': { en: 'Live SMB & NFS Client & Lock Studio', fr: 'Studio Clients & Verrous SMB/NFS Live', it: 'Studio Client e Lock SMB/NFS Live' },
  'Live SMB-/NFS-Sitzungsmonitor & smbcontrol Studio': { en: 'Live SMB/NFS Session Monitor & smbcontrol Studio', fr: 'Studio Moniteur Sessions SMB/NFS & smbcontrol', it: 'Studio Monitor Sessioni SMB/NFS e smbcontrol' },
  'Live S3 Object Storage & WebDAV Studio': { en: 'Live S3 Object Storage & WebDAV Studio', fr: 'Studio Stockage Objet S3 & WebDAV Live', it: 'Studio Object Storage S3 e WebDAV Live' },
  'Live Time Machine, AFP & MiniDLNA Studio': { en: 'Live Time Machine, AFP & MiniDLNA Studio', fr: 'Studio Time Machine, AFP & MiniDLNA Live', it: 'Studio Time Machine, AFP e MiniDLNA Live' },
  'ZFS Native Encryption & Bitwarden/Vaultwarden Keystore Studio': { en: 'ZFS Native Encryption & Bitwarden/Vaultwarden Keystore Studio', fr: 'Studio Chiffrement ZFS & Coffre Bitwarden/Vaultwarden', it: 'Studio Crittografia ZFS e Keystore Bitwarden/Vaultwarden' },
  'Arch Pre-Flight-Guard & Self-Heal Studio': { en: 'Arch Pre-Flight Guard & Self-Heal Studio', fr: 'Studio Garde Pre-Flight Arch & Auto-Réparation', it: 'Studio Pre-Flight Guard Arch e Auto-Riparazione' },
  'NAS-Gesundheitsbericht & Compliance-Versand Studio': { en: 'NAS Health Report & Compliance Dispatch Studio', fr: 'Studio Rapport Santé NAS & Envoi Conformité', it: 'Studio Report Salute NAS e Invio Conformità' },
  'Live ISO-Lifecycle, Rescue-Manifest & USB-Flash Studio': { en: 'Live ISO Lifecycle, Rescue Manifest & USB Flash Studio', fr: 'Studio Cycle ISO, Manifeste Secours & Flash USB', it: 'Studio Ciclo ISO, Manifest Rescue e Flash USB' },
  'Virtuelle Laufwerke (VHDX / VMDK) & qemu-nbd Studio': { en: 'Virtual Disks (VHDX / VMDK) & qemu-nbd Studio', fr: 'Studio Disques Virtuels (VHDX/VMDK) & qemu-nbd', it: 'Studio Dischi Virtuali (VHDX/VMDK) e qemu-nbd' },
  'Multi-NAS Flottenverwaltung & Version-Drift Studio': { en: 'Multi-NAS Fleet Management & Version Drift Studio', fr: 'Studio Gestion Flotte Multi-NAS & Dérive', it: 'Studio Gestione Flotta Multi-NAS e Drift' },
  'Energie-Steuerung, HDD-Spindown & Wake-on-LAN Studio': { en: 'Power Management, HDD Spindown & Wake-on-LAN Studio', fr: 'Studio Énergie, Veille HDD & Wake-on-LAN', it: 'Studio Energia, Spindown HDD e Wake-on-LAN' },
  'Wenn-Dann-Automatisierung & Systemd-Timer Studio': { en: 'If-Then Automation & Systemd Timer Studio', fr: 'Studio Automatisation & Minuteurs Systemd', it: 'Studio Automazione e Timer Systemd' },
  'Leitungs-Protokoll, Ausfall-Wächter & iperf3 Speedtest Studio': { en: 'Line Monitor, Outage Guard & iperf3 Speedtest Studio', fr: 'Studio Moniteur Ligne, Coupures & Speedtest iperf3', it: 'Studio Monitor Linea, Interruzioni e Speedtest iperf3' },
  // v3.11.0 Arktika Somaterio — 100% Dual-View Completion, DR Simulator, Config Diff & Fleet Drift
  'Disaster-Recovery- & Bare-Metal-Restore-Simulator': { en: 'Disaster Recovery & Bare-Metal Restore Simulator', fr: 'Simulateur de reprise après sinistre & Bare-Metal', it: 'Simulatore Disaster Recovery e Ripristino Bare-Metal' },
  'Live-Konfigurations-Diff- & Rollback-Zentrale (/etc/arctisos)': { en: 'Live Configuration Diff & Rollback Center (/etc/arctisos)', fr: 'Centre Diff & Rollback de configuration (/etc/arctisos)', it: 'Centro Diff e Rollback configurazione (/etc/arctisos)' },
  'Flottenweiter Compliance- & Patch-Drift-Vergleich': { en: 'Fleet-Wide Compliance & Patch Drift Comparison', fr: 'Comparaison Conformité & Dérive de Flotte', it: 'Confronto Conformità e Drift Patch della Flotta' },
  'Schnellaktionen & Favoriten': { en: 'Quick Actions & Favorites', fr: 'Actions rapides & Favoris', it: 'Azioni rapide e Preferiti' },
  'SHA-256 DR-Notfallplan (.txt)': { en: 'SHA-256 DR Emergency Plan (.txt)', fr: 'Plan d’urgence DR SHA-256 (.txt)', it: 'Piano di emergenza DR SHA-256 (.txt)' },
  'SHA-256 Rollback-Protokoll (.txt)': { en: 'SHA-256 Rollback Protocol (.txt)', fr: 'Protocole de rollback SHA-256 (.txt)', it: 'Protocollo rollback SHA-256 (.txt)' },
  'SHA-256 Flotten-Audit (.txt)': { en: 'SHA-256 Fleet Audit (.txt)', fr: 'Audit de flotte SHA-256 (.txt)', it: 'Audit flotta SHA-256 (.txt)' },
  'DR-Simulator': { en: 'DR Simulator', fr: 'Simulateur DR', it: 'Simulatore DR' },
  'Flotten-Drift': { en: 'Fleet Drift', fr: 'Dérive Flotte', it: 'Drift Flotta' },
  'Live-Host-Plattform, Guest-Agents & Initramfs Studio': { en: 'Live Host Platform, Guest Agents & Initramfs Studio', fr: 'Studio Plateforme Hôte, Agents Invités & Initramfs', it: 'Studio Piattaforma Host, Guest Agent e Initramfs' },
  'Live-Spezial-Speicher (mdadm, MergerFS, SnapRAID & VDEVs) Studio': { en: 'Live Specialty Storage (mdadm, MergerFS, SnapRAID & VDEVs) Studio', fr: 'Studio Stockage Spécialisé (mdadm, MergerFS, SnapRAID & VDEVs)', it: 'Studio Archiviazione Speciale (mdadm, MergerFS, SnapRAID e VDEV)' },
  'Live-Web-Dateimanager & Server-Explorer Studio': { en: 'Live Web File Manager & Server Explorer Studio', fr: 'Studio Gestionnaire de fichiers Web & Explorateur', it: 'Studio File Manager Web ed Explorer Server' },
  'Storage-I/O & ZFS ARC Live-Profiler Studio': { en: 'Storage I/O & ZFS ARC Live Profiler Studio', fr: 'Studio Profileur I/O Stockage & ARC ZFS Live', it: 'Studio Profiler Live I/O Storage e ZFS ARC' },
  'Browser Web-Push (VAPID) Live-Studio': { en: 'Browser Web Push (VAPID) Live Studio', fr: 'Studio Web Push Navigateur (VAPID) Live', it: 'Studio Web Push Browser (VAPID) Live' },
  'Grayscale-zu-7-Bit-ASCII TTY-Banner Studio': { en: 'Grayscale-to-7-Bit ASCII TTY Banner Studio', fr: 'Studio Bannière TTY ASCII 7-Bit Niveaux de gris', it: 'Studio Banner TTY ASCII 7-Bit Scala di Grigi' },
  // v3.12.0 Glacia Mergulo — Desktop Circle Dock, Unified SRE Mission Control, SHA-256 Evidence Vault, SLA Ledger & RAID Planner
  'SRE-Kommandozentrale': { en: 'SRE Command Center', fr: 'Centre de commande SRE', it: 'Centro di comando SRE' },
  'SHA-256 Nachweis-Tresor': { en: 'SHA-256 Evidence Vault', fr: 'Coffre de preuves SHA-256', it: 'Vault prove SHA-256' },
  'Nachweis-Tresor': { en: 'Evidence Vault', fr: 'Coffre de preuves', it: 'Vault prove' },
  'Uptime- & SLA-Ledger': { en: 'Uptime & SLA Ledger', fr: 'Registre Uptime & SLA', it: 'Registro Uptime e SLA' },
  'Uptime & SLA': { en: 'Uptime & SLA', fr: 'Uptime & SLA', it: 'Uptime e SLA' },
  'RAID- & IOPS-Planer': { en: 'RAID & IOPS Planner', fr: 'Planificateur RAID & IOPS', it: 'Pianificatore RAID e IOPS' },
  'Circle Dock': { en: 'Circle Dock', fr: 'Circle Dock', it: 'Circle Dock' },
  'Erst-Start': { en: 'First Run', fr: 'Premier démarrage', it: 'Primo avvio' },
  'Verlauf': { en: 'Recent', fr: 'Historique', it: 'Cronologia' },
  'SHA-256 Gesamt-Bundle (.txt)': { en: 'SHA-256 Full Bundle (.txt)', fr: 'Lot complet SHA-256 (.txt)', it: 'Pacchetto completo SHA-256 (.txt)' },
  'SHA-256 SLA-Bericht (.txt)': { en: 'SHA-256 SLA Report (.txt)', fr: 'Rapport SLA SHA-256 (.txt)', it: 'Rapporto SLA SHA-256 (.txt)' },
  'SHA-256 RAID-Plan (.txt)': { en: 'SHA-256 RAID Plan (.txt)', fr: 'Plan RAID SHA-256 (.txt)', it: 'Piano RAID SHA-256 (.txt)' },
  'Automatische Anomalie-Korrelation': { en: 'Automatic Anomaly Correlation', fr: 'Corrélation automatique des anomalies', it: 'Correlazione automatica anomalie' },
  // v3.13.0 Norda Arenario — Desktop Split-View, Circle Dock 2.0 Live-HUD & Sub-Rings, Dataset Tree, Pacman CVE Radar & WireGuard/nftables Composer
  'Desktop Split-View': { en: 'Desktop Split-View', fr: 'Vue partagée du bureau', it: 'Vista divisa desktop' },
  'Dataset-Baum & Zeitstrahl': { en: 'Dataset Tree & Timeline', fr: 'Arborescence des datasets & chronologie', it: 'Albero dataset e cronologia' },
  'ZFS/Btrfs Dataset-Baum & Snapshot-Zeitstrahl': { en: 'ZFS/Btrfs Dataset Tree & Snapshot Timeline', fr: 'Arborescence ZFS/Btrfs & chronologie des snapshots', it: 'Albero dataset ZFS/Btrfs e cronologia snapshot' },
  'Pacman & CVE-Radar': { en: 'Pacman & CVE Radar', fr: 'Radar Pacman & CVE', it: 'Radar Pacman e CVE' },
  'Arch Pacman- & CVE-Sicherheits-Radar': { en: 'Arch Pacman & CVE Security Radar', fr: 'Radar de sécurité Arch Pacman & CVE', it: 'Radar sicurezza Arch Pacman e CVE' },
  'WireGuard & nftables': { en: 'WireGuard & nftables', fr: 'WireGuard & nftables', it: 'WireGuard e nftables' },
  'WireGuard- & nftables-Komposer': { en: 'WireGuard & nftables Composer', fr: 'Compositeur WireGuard & nftables', it: 'Compositore WireGuard e nftables' },
  'Pre-Update-Snapshot erstellen': { en: 'Create Pre-Update Snapshot', fr: 'Créer un snapshot pré-mise à jour', it: 'Crea snapshot pre-aggiornamento' },
  'Unter-Ringe': { en: 'Sub-Rings', fr: 'Sous-anneaux', it: 'Sotto-anelli' },
  'Live-HUD': { en: 'Live HUD', fr: 'HUD en direct', it: 'HUD live' },
  'Milchglas': { en: 'Frosted Glass', fr: 'Verre dépoli', it: 'Vetro satinato' },
  'Kristall': { en: 'Crystal', fr: 'Cristal', it: 'Cristallo' },
  'Obsidian': { en: 'Obsidian', fr: 'Obsidienne', it: 'Ossidiana' },
  'Tauschen': { en: 'Swap', fr: 'Permuter', it: 'Scambia' },
  // v3.14.0 Polusa Cepfo — ZFS Replication, Docker Compose Studio, Backup Restore Drill, Thermal/UPS Guard, Rule Engine & Workspace Profiles
  'ZFS-Replikation': { en: 'ZFS Replication', fr: 'Réplication ZFS', it: 'Replica ZFS' },
  'ZFS-Replikations- & Offsite-Sync-Planer (SSH / Syncoid)': {
    en: 'ZFS Replication & Offsite Sync Planner (SSH / Syncoid)',
    fr: 'Planificateur de réplication ZFS et synchro hors site (SSH / Syncoid)',
    it: 'Pianificatore replica ZFS e sync offsite (SSH / Syncoid)',
  },
  'Visuelles Docker-Compose-Studio · Live-Logs & Rollback': {
    en: 'Visual Docker Compose Studio · Live Logs & Rollback',
    fr: 'Studio Docker Compose visuel · Journaux live et rollback',
    it: 'Studio Docker Compose visivo · Log live e rollback',
  },
  'Automatisierter Backup-Restore-Drill & Prüfsummen-Test': {
    en: 'Automated Backup Restore Drill & Checksum Test',
    fr: 'Exercice de restauration de sauvegarde et contrôle de somme',
    it: 'Test automatico di ripristino backup e verifica checksum',
  },
  'Thermik-, PWM-Lüfter- & USV-Notabschaltungs-Steuerung': {
    en: 'Thermal, PWM Fan & UPS Emergency Shutdown Control',
    fr: 'Contrôle thermique, ventilateurs PWM et arrêt d’urgence onduleur',
    it: 'Controllo termico, ventole PWM e spegnimento emergenza UPS',
  },
  'Wenn-Dann-Regel-Engine für automatische NAS-Aktionen': {
    en: 'If-Then Rule Engine for Automated NAS Actions',
    fr: 'Moteur de règles Si-Alors pour actions NAS automatiques',
    it: 'Motore di regole Se-Allora per azioni NAS automatiche',
  },
  'Profil sichern': { en: 'Save Profile', fr: 'Enregistrer le profil', it: 'Salva profilo' },
  // v3.15.0 Arktika Harlekeno — Desktop Glass Widgets, Multi-Tab Split-View & 5 Live Host Studios
  'Reverse-Proxy- & ACME-TLS-Studio': {
    en: 'Reverse Proxy & ACME TLS Studio',
    fr: 'Studio Reverse Proxy et ACME TLS',
    it: 'Studio Reverse Proxy e ACME TLS',
  },
  'SMB-, NFSv4-ACL- & S3-Object-Storage-Studio': {
    en: 'SMB, NFSv4 ACL & S3 Object Storage Studio',
    fr: 'Studio SMB, ACL NFSv4 et stockage objet S3',
    it: 'Studio SMB, ACL NFSv4 e Object Storage S3',
  },
  'Multi-User-RBAC, Zeit-Freigaben & SFTP-Chroot': {
    en: 'Multi-User RBAC, Expiring Shares & SFTP Chroot',
    fr: 'RBAC multi-utilisateurs, partages temporaires et Chroot SFTP',
    it: 'RBAC multi-utente, condivisioni temporanee e Chroot SFTP',
  },
  'Systemd-Boot-Analyzer & Live-Journald-Korrelator': {
    en: 'Systemd Boot Analyzer & Live Journald Correlator',
    fr: 'Analyseur de démarrage Systemd et corrélateur Journald live',
    it: 'Analizzatore avvio Systemd e correlatore Journald live',
  },
  'Energie-, Stromkosten- & SMART-Burn-In-Labor': {
    en: 'Energy, Power Cost & SMART Burn-In Lab',
    fr: 'Laboratoire énergie, coûts électriques et rodage SMART',
    it: 'Laboratorio energia, costi elettrici e burn-in SMART',
  },
  'Desktop-Widgets': { en: 'Desktop Widgets', fr: 'Widgets du bureau', it: 'Widget desktop' },
  // v3.16.0 Glacia Hematopo — Self-Hosted App Ecosystem, GPU Acceleration & 4 Infrastructure Studios
  'Self-Hosted App-Katalog & GPU-Media-Acceleration': {
    en: 'Self-Hosted App Catalog & GPU Media Acceleration',
    fr: 'Catalogue apps auto-hébergées et accélération GPU',
    it: 'Catalogo app self-hosted e accelerazione GPU',
  },
  'IOMMU- & VFIO-GPU/HBA-Passthrough-Studio für KVM': {
    en: 'IOMMU & VFIO GPU/HBA Passthrough Studio for KVM',
    fr: 'Studio Passthrough GPU/HBA IOMMU et VFIO pour KVM',
    it: 'Studio Passthrough GPU/HBA IOMMU e VFIO per KVM',
  },
  'iSCSI- & NVMe-oF-Block-Storage-Target-Studio': {
    en: 'iSCSI & NVMe-oF Block Storage Target Studio',
    fr: 'Studio cibles stockage bloc iSCSI et NVMe-oF',
    it: 'Studio target block storage iSCSI e NVMe-oF',
  },
  'Keepalived-VIP & 2-Knoten-HA-Failover-Cockpit': {
    en: 'Keepalived VIP & 2-Node HA Failover Cockpit',
    fr: 'Cockpit VIP Keepalived et basculement HA 2 nœuds',
    it: 'Cockpit VIP Keepalived e failover HA a 2 nodi',
  },
  'Ransomware-Canary & automatischer Snapshot-Freeze-Wächter': {
    en: 'Ransomware Canary & Auto Snapshot-Freeze Guard',
    fr: 'Canari ransomware et gel automatique des snapshots',
    it: 'Canary ransomware e blocco automatico snapshot',
  },
  // v3.17.0 Polusa Riso — Zero-Trust Security, Hardware Keys, SIEM & 4 Infrastructure Studios
  'GitHub-OTA-Updater & Mainline-Release-Zentrale': {
    en: 'GitHub OTA Updater & Mainline Release Center',
    fr: 'Mise à jour OTA GitHub et centre Mainline',
    it: 'Updater OTA GitHub e centro release Mainline',
  },
  'Rclone- & S3-Multi-Cloud-Sync-Studio': {
    en: 'Rclone & S3 Multi-Cloud Sync Studio',
    fr: 'Studio de synchronisation multi-cloud Rclone et S3',
    it: 'Studio di sincronizzazione multi-cloud Rclone e S3',
  },
  'KVM-VM-Snapshot-Manager & Cloud-Init-Studio': {
    en: 'KVM VM Snapshot Manager & Cloud-Init Studio',
    fr: 'Gestionnaire de snapshots VM KVM et studio Cloud-Init',
    it: 'Gestore snapshot VM KVM e studio Cloud-Init',
  },
  'Prometheus-, Alertmanager- & OpenTelemetry-Observability-Studio': {
    en: 'Prometheus, Alertmanager & OpenTelemetry Observability Studio',
    fr: 'Studio d’observabilité Prometheus, Alertmanager et OpenTelemetry',
    it: 'Studio osservabilità Prometheus, Alertmanager e OpenTelemetry',
  },
  'FIDO2-Hardware-Keys, OpenSSH-CA & SIEM-Syslog-Studio': {
    en: 'FIDO2 Hardware Keys, OpenSSH CA & SIEM Syslog Studio',
    fr: 'Clés matérielles FIDO2, CA OpenSSH et studio SIEM Syslog',
    it: 'Chiavi hardware FIDO2, CA OpenSSH e studio SIEM Syslog',
  },
  'Direkter GitHub Mainline Update-Check': {
    en: 'Direct GitHub Mainline Update Check',
    fr: 'Vérification directe de mise à jour GitHub Mainline',
    it: 'Controllo diretto aggiornamenti GitHub Mainline',
  },
  // v3.18.0 Norda Numenio — UX Consolidation, Daily Focus Deck & Interactive Live Topology
  'Interaktive Live-Topologie — Speicher, Netzwerk & Workloads': {
    en: 'Interactive Live Topology — Storage, Network & Workloads',
    fr: 'Topologie live interactive — Stockage, réseau et charges',
    it: 'Topologia live interattiva — Storage, rete e carichi',
  },
  'Alltags-Fokus — Geführte Aufgabenkarten': {
    en: 'Daily Focus — Guided Action Cards',
    fr: 'Focus quotidien — Cartes d’action guidées',
    it: 'Focus quotidiano — Schede operative guidate',
  },
  'Interaktive Live-Topologie': {
    en: 'Interactive Live Topology',
    fr: 'Topologie live interactive',
    it: 'Topologia live interattiva',
  },
  'Alltags-Fokus Bereitschaft': {
    en: 'Daily Focus Readiness',
    fr: 'Préparation Focus quotidien',
    it: 'Prontezza Focus quotidiano',
  },
  // v3.19.0 Arktika Limozo — Storage Intelligence, Snapshot-Diff, Maintenance, Energy/PV & WireGuard-Mesh Fleet
  'Speicher-Intelligenz & Snapshot-Diff-Dateisuche': {
    en: 'Storage Intelligence & Snapshot-Diff File Search',
    fr: 'Intelligence de stockage et recherche Snapshot-Diff',
    it: 'Intelligenza storage e ricerca file Snapshot-Diff',
  },
  'Wartungs- & Selbstheilungs-Autopilot mit Ruhezeiten': {
    en: 'Maintenance & Self-Healing Autopilot with Quiet Hours',
    fr: 'Autopilote de maintenance et d’auto-guérison avec heures calmes',
    it: 'Autopilota manutenzione e auto-riparazione con ore silenziose',
  },
  'Energie-, HDD-Spindown- & PV-Laststeuerung': {
    en: 'Energy, HDD Spindown & Solar PV Load Control',
    fr: 'Énergie, mise en veille HDD et pilotage charge PV solaire',
    it: 'Energia, spindown HDD e controllo carichi FV solare',
  },
  'Multi-NAS WireGuard-Mesh & Zentrales Flotten-Update': {
    en: 'Multi-NAS WireGuard Mesh & Central Fleet Update',
    fr: 'Maillage WireGuard Multi-NAS et mise à jour de flotte centrale',
    it: 'Mesh WireGuard Multi-NAS e aggiornamento centrale flotta',
  },
  // v3.20.0 Norda Podicepo — NVMe/PCIe/ZFS-ARC, Local Fulltext Search, Family Quotas & Global Activity Timeline
  'NVMe-SMART-, PCIe-Lane- & ZFS-ARC-Tiefendiagnose': {
    en: 'NVMe SMART, PCIe Lane & ZFS ARC Deep Diagnostics',
    fr: 'Diagnostic approfondi NVMe SMART, lignes PCIe et ZFS ARC',
    it: 'Diagnostica avanzata NVMe SMART, linee PCIe e ZFS ARC',
  },
  'Lokale Volltextsuche für Fotos, PDFs & Freigaben': {
    en: 'Local Full-Text Search for Photos, PDFs & Shares',
    fr: 'Recherche plein texte locale pour photos, PDF et partages',
    it: 'Ricerca full-text locale per foto, PDF e condivisioni',
  },
  'Familien- & Team-Freigaben mit Speicher-Kontingenten': {
    en: 'Family & Team Shares with Storage Quotas',
    fr: 'Partages famille et équipe avec quotas de stockage',
    it: 'Condivisioni famiglia e team con quote di archiviazione',
  },
  'Globaler Live-Aktivitäts- & Audit-Zeitstrahl': {
    en: 'Global Live Activity & Audit Timeline',
    fr: 'Chronologie globale d’activité et d’audit en direct',
    it: 'Cronologia globale attività live e audit',
  },
  // v3.21.0 Glacia Sterkorario — Capacity/RAID Planner, GPU Passthrough, Compose/Auto-TLS, Dual-NAS Failover & Webhook Router
  'Speicher-Kapazitäts-, Kosten- & RAID-Ausbau-Planer': {
    en: 'Storage Capacity, Cost & RAID Expansion Planner',
    fr: 'Planificateur de capacité, coûts et extension RAID',
    it: 'Pianificatore capacità, costi ed espansione RAID',
  },
  'GPU-Transcoding- & Hardware-Passthrough-Studio': {
    en: 'GPU Transcoding & Hardware Passthrough Studio',
    fr: 'Studio transcodage GPU et passthrough matériel',
    it: 'Studio transcodifica GPU e passthrough hardware',
  },
  'Docker-Compose- & Reverse-Proxy-Studio mit Auto-TLS': {
    en: 'Docker Compose & Reverse Proxy Studio with Auto-TLS',
    fr: 'Studio Docker Compose et reverse proxy avec Auto-TLS',
    it: 'Studio Docker Compose e reverse proxy con Auto-TLS',
  },
  'Dual-NAS-Failover, Cluster-Quorum & DR-Übungs-Studio': {
    en: 'Dual-NAS Failover, Cluster Quorum & DR Drill Studio',
    fr: 'Basculement Dual-NAS, quorum de cluster et studio DR',
    it: 'Failover Dual-NAS, quorum cluster e studio DR',
  },
  'Benachrichtigungs- & Webhook-Router': {
    en: 'Notification & Webhook Router',
    fr: 'Routeur de notifications et webhooks',
    it: 'Router notifiche e webhook',
  },
  // v3.22.0 Polusa Enanto — Security Hardening, 3-2-1 Air-Gap Vault, Disk/Migration, Live Perf & Local Media/OCR Pipeline
  'Proaktiver Sicherheits-Härtungs- & Intrusion-Wächter': {
    en: 'Proactive Security Hardening & Intrusion Guard',
    fr: 'Garde proactive de durcissement et anti-intrusion',
    it: 'Guardia proattiva di hardening e anti-intrusione',
  },
  'Offsite 3-2-1-Backup- & Air-Gap-USB-Tresor-Planer': {
    en: 'Offsite 3-2-1 Backup & Air-Gap USB Vault Planner',
    fr: 'Planificateur sauvegarde 3-2-1 et coffre USB Air-Gap',
    it: 'Pianificatore backup 3-2-1 e cassaforte USB Air-Gap',
  },
  'Geführter Festplattentausch- & NAS-Migrations-Assistent': {
    en: 'Guided Disk Replacement & NAS Migration Wizard',
    fr: 'Assistant guidé de remplacement disque et migration NAS',
    it: 'Procedura guidata sostituzione dischi e migrazione NAS',
  },
  'Live-Performance- & Netzwerk-Engpass-Detektor': {
    en: 'Live Performance & Network Bottleneck Detector',
    fr: 'Détecteur de performances live et goulots réseau',
    it: 'Rilevatore prestazioni live e colli di bottiglia rete',
  },
  'Lokale Foto-, Medien- & OCR-Eingangs-Pipeline': {
    en: 'Local Photo, Media & OCR Ingest Pipeline',
    fr: 'Pipeline locale photo, médias et OCR',
    it: 'Pipeline locale foto, media e OCR',
  },
  // v3.23.0 Arktika Pluvio — ZFS/TPM2 Key-Escrow, Client Backup Hub, LAN DNS/Adblock, Local Registry/Cache & KVM Cloud-Init Lab
  'ZFS-Verschlüsselung, TPM2-Autounlock & Key-Escrow-Studio': {
    en: 'ZFS Encryption, TPM2 Autounlock & Key-Escrow Studio',
    fr: 'Studio chiffrement ZFS, déverrouillage TPM2 et séquestre de clés',
    it: 'Studio crittografia ZFS, sblocco TPM2 e custodia chiavi',
  },
  'Time-Machine-, Borg- & Restic-Client-Backup-Zentrale': {
    en: 'Time Machine, Borg & Restic Client Backup Hub',
    fr: 'Centrale de sauvegarde client Time Machine, Borg et Restic',
    it: 'Centro backup client Time Machine, Borg e Restic',
  },
  'Heimnetz-DNS, Ad-Blocker & Split-Horizon-DHCP-Studio': {
    en: 'LAN DNS, Ad-Blocker & Split-Horizon DHCP Studio',
    fr: 'Studio DNS local, bloqueur de pub et DHCP Split-Horizon',
    it: 'Studio DNS locale, Ad-Blocker e DHCP Split-Horizon',
  },
  'Lokale Container-Registry, Pacman-LAN-Cache & Git-Spiegel': {
    en: 'Local Container Registry, Pacman LAN Cache & Git Mirror',
    fr: 'Registre local de conteneurs, cache Pacman LAN et miroir Git',
    it: 'Registro container locale, cache Pacman LAN e mirror Git',
  },
  'KVM-Cloud-Init-Vorlagen, Test-Klone & Labor-Sandboxes': {
    en: 'KVM Cloud-Init Templates, Test Clones & Lab Sandboxes',
    fr: 'Modèles KVM Cloud-Init, clones de test et bacs à sable',
    it: 'Modelli KVM Cloud-Init, cloni di test e sandbox di laboratorio',
  },
  // v3.24.0 Glacia Kalcario — Bare-Metal PXE/Secure-Boot/Burn-In, NVR/Frigate, Smart-Home MQTT/Zigbee/Matter, Edge AI Console & Desktop Tiling/HUD
  'Bare-Metal-PXE-Netboot, UEFI-Secure-Boot & Hardware-Burn-In': {
    en: 'Bare-Metal PXE Netboot, UEFI Secure Boot & Hardware Burn-In',
    fr: 'Démarrage réseau PXE Bare-Metal, UEFI Secure Boot et rodage matériel',
    it: 'Avvio di rete PXE Bare-Metal, UEFI Secure Boot e Burn-In hardware',
  },
  'Lokales NVR-Kamera- & Frigate-Aufnahme-Studio': {
    en: 'Local NVR Camera & Frigate Recording Studio',
    fr: 'Studio NVR local et enregistrement Frigate',
    it: 'Studio NVR locale e registrazione Frigate',
  },
  'Smart-Home-, MQTT-, Zigbee- & Matter-Gateway-Zentrale': {
    en: 'Smart-Home, MQTT, Zigbee & Matter Gateway Hub',
    fr: 'Centrale domotique MQTT, Zigbee et passerelle Matter',
    it: 'Centrale Smart-Home MQTT, Zigbee e gateway Matter',
  },
  'Lokale Edge-KI-Konsole für Ollama, Whisper & OCR-Suche': {
    en: 'Local Edge AI Console for Ollama, Whisper & OCR Search',
    fr: 'Console IA Edge locale pour Ollama, Whisper et recherche OCR',
    it: 'Console AI Edge locale per Ollama, Whisper e ricerca OCR',
  },
  'Desktop-Fenster-Tiling, Arbeitsbereiche & Shortcut-HUD': {
    en: 'Desktop Window Tiling, Virtual Workspaces & Shortcut HUD',
    fr: 'Mosaïque de fenêtres, espaces de travail virtuels et HUD raccourcis',
    it: 'Tiling finestre desktop, spazi di lavoro virtuali e HUD scorciatoie',
  },
};

// Substring phrase replacements for dynamic German headings / descriptions when lang !== 'de'
const SUBSTRING_REPLACEMENTS: Array<{ de: string; en: string; fr: string; it: string }> = [
  { de: 'Prädiktive Ausfall-Alarme', en: 'Predictive Failure Alerts', fr: 'Alertes prédictives de panne', it: 'Avvisi predittivi di guasto' },
  { de: 'Thermische Schwellenwerte', en: 'Thermal Thresholds', fr: 'Seuils thermiques', it: 'Soglie termiche' },
  { de: 'Ausfallprognose', en: 'Failure Forecast', fr: 'Prévision de panne', it: 'Previsione guasti' },
  { de: 'Schwellenwerte & Regeln', en: 'Thresholds & Rules', fr: 'Seuils & Règles', it: 'Soglie e Regole' },
  { de: 'aktive Risikowarnungen', en: 'active risk alerts', fr: 'alertes de risque actives', it: 'avvisi di rischio attivi' },
  { de: 'ausgelöste Regeln', en: 'triggered rules', fr: 'règles déclenchées', it: 'regole attivate' },
  { de: 'Geführter Assistent', en: 'Guided Assistant', fr: 'Assistant guidé', it: 'Assistente guidato' },
  { de: 'Experten-Checkliste', en: 'Expert Checklist', fr: 'Liste d’expert', it: 'Checklist esperto' },
  { de: 'Notfallkonsole', en: 'Emergency Console', fr: 'Console d’urgence', it: 'Console emergenza' },
  { de: 'Live-Host verbunden', en: 'Live Host Connected', fr: 'Hôte live connecté', it: 'Host live connesso' },
  { de: 'Vorschau-Modus', en: 'Preview Mode', fr: 'Mode aperçu', it: 'Modalità anteprima' },
  { de: 'Alle ONLINE', en: 'All ONLINE', fr: 'Tous EN LIGNE', it: 'Tutti ONLINE' },
  { de: 'Keine kritischen Fehler', en: 'No critical errors', fr: 'Aucune erreur critique', it: 'Nessun errore critico' },
  { de: 'Knoten erreichbar', en: 'Nodes reachable', fr: 'Nœuds joignables', it: 'Nodi raggiungibili' },
  { de: 'Laufwerke', en: 'Drives', fr: 'Disques', it: 'Dischi' },
  { de: 'Laufwerk', en: 'Drive', fr: 'Disque', it: 'Disco' },
  { de: 'Speicher-Manager', en: 'Storage Manager', fr: 'Gestionnaire de stockage', it: 'Gestore Archiviazione' },
  { de: 'Ressourcen-Monitor', en: 'Resource Monitor', fr: 'Moniteur de ressources', it: 'Monitor Risorse' },
  { de: 'Hardware-Sensoren', en: 'Hardware Sensors', fr: 'Capteurs matériels', it: 'Sensori Hardware' },
  { de: 'System-Updates', en: 'System Updates', fr: 'Mises à jour système', it: 'Aggiornamenti sistema' },
  { de: 'Dateifreigaben', en: 'File Shares', fr: 'Partages de fichiers', it: 'Condivisioni file' },
  { de: 'Benachrichtigungen', en: 'Notifications', fr: 'Notifications', it: 'Notifiche' },
  { de: 'Verschlüsselung', en: 'Encryption', fr: 'Chiffrement', it: 'Crittografia' },
  { de: 'Wiederherstellung', en: 'Restore', fr: 'Restauration', it: 'Ripristino' },
  { de: 'Zusammenfassung', en: 'Summary', fr: 'Résumé', it: 'Riepilogo' },
  { de: 'Empfehlung:', en: 'Recommendation:', fr: 'Recommandation :', it: 'Raccomandazione:' },
  { de: 'Keine Ausfall- oder Thermik-Indikatoren', en: 'No failure or thermal indicators', fr: 'Aucun indicateur de panne ou thermique', it: 'Nessun indicatore di guasto o termico' },
  { de: 'erkannte Blockgeräte', en: 'detected block devices', fr: 'périphériques bloc détectés', it: 'dispositivi a blocchi rilevati' },
  { de: 'Unzugewiesen', en: 'Unassigned', fr: 'Non assigné', it: 'Non assegnato' },
  { de: 'Restlebensdauer', en: 'Remaining Life', fr: 'Durée de vie restante', it: 'Vita residua' },
  { de: 'Verschleiß', en: 'Wear-Level', fr: 'Usure', it: 'Usura' },
  { de: 'Echtzeit', en: 'Real-Time', fr: 'Temps réel', it: 'Tempo reale' },
  { de: 'Alle Rechte vorbehalten.', en: 'All rights reserved.', fr: 'Tous droits réservés.', it: 'Tutti i diritti riservati.' },
  { de: 'Neueste zuerst', en: 'Newest first', fr: 'Plus récentes d’abord', it: 'Più recenti prima' },
  { de: 'Features', en: 'Features', fr: 'Fonctionnalités', it: 'Funzionalità' },
  { de: 'Iterationen', en: 'Iterations', fr: 'Itérations', it: 'Iterazioni' },
  { de: 'gesamt', en: 'total', fr: 'au total', it: 'in totale' },
  { de: 'neu', en: 'new', fr: 'nouvelles', it: 'nuove' },
  { de: 'Mon.', en: 'mo.', fr: 'mois', it: 'mesi' },
  { de: 'erledigt', en: 'completed', fr: 'terminés', it: 'completati' },
  { de: 'Schritt', en: 'Step', fr: 'Étape', it: 'Passo' },
];

export function translateUiString(text: string, lang: AppLanguage): string {
  if (lang === 'de') return text;
  const trimmed = text.trim();
  if (!trimmed) return text;

  // 1. Direct match in extended Arch Linux automatic translation lexicon
  if (lang !== 'en' && lang !== 'fr' && lang !== 'it') {
    const archHit = translateArchLexiconExact(trimmed, lang);
    if (archHit) {
      return text.replace(trimmed, archHit);
    }
  }

  // 2. Exact dictionary match (curated DE -> EN/FR/IT, with clean EN base fallback for other Arch languages)
  const exact = PHRASE_DICT[trimmed];
  if (exact) {
    const target =
      lang === 'en' || lang === 'fr' || lang === 'it'
        ? exact[lang]
        : translateArchLexiconExact(trimmed, lang) || exact.en;
    return text.replace(trimmed, target);
  }

  // 3. Substring replacement pass (localized via Arch lexicon or EN fallback)
  let out = text;
  let changed = false;
  for (const item of SUBSTRING_REPLACEMENTS) {
    if (out.includes(item.de)) {
      const replacement =
        lang === 'en' || lang === 'fr' || lang === 'it'
          ? item[lang]
          : translateArchLexiconExact(item.de, lang) || item.en;
      out = out.split(item.de).join(replacement);
      changed = true;
    }
  }
  return changed ? out : text;
}

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (deText: string) => string;
  isVerified: boolean;
  meta: UiLanguageMetaEntry;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'de',
  setLang: () => undefined,
  t: (deText) => deText,
  isVerified: true,
  meta: getLanguageMeta('de'),
});

const originalTextMap = new WeakMap<Text, string>();

function shouldSkipElement(el: Element | null): boolean {
  if (!el) return true;
  const tag = el.tagName;
  if (
    tag === 'SCRIPT' ||
    tag === 'STYLE' ||
    tag === 'PRE' ||
    tag === 'CODE' ||
    tag === 'TEXTAREA' ||
    tag === 'INPUT' ||
    tag === 'NOSCRIPT'
  ) {
    return true;
  }
  if (el.closest('pre, code, .notranslate')) return true;
  return false;
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved && VALID_ARCH_LANG_SET.has(saved)) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'de';
  });

  const setLang = (next: AppLanguage) => {
    const resolved = VALID_ARCH_LANG_SET.has(next) ? next : 'de';
    setLangState(resolved);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, resolved);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const meta = getLanguageMeta(lang);
    document.documentElement.lang = lang === 'C' ? 'en' : lang;
    document.documentElement.dir = meta.rtl ? 'rtl' : 'ltr';
  }, [lang]);

  // Non-destructive live translator for German UI strings across all subviews
  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;

    const applyToSubtree = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const textNode = node as Text;
        if (shouldSkipElement(textNode.parentElement)) return;
        const currentVal = textNode.nodeValue ?? '';
        if (!currentVal.trim()) return;

        let source = originalTextMap.get(textNode);
        if (source === undefined) {
          source = currentVal;
          originalTextMap.set(textNode, source);
        }

        const targetVal = lang === 'de' ? source : translateUiString(source, lang);
        if (textNode.nodeValue !== targetVal) {
          textNode.nodeValue = targetVal;
        }
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        if (shouldSkipElement(el)) return;
        el.childNodes.forEach(applyToSubtree);
      }
    };

    applyToSubtree(root);

    if (lang === 'de') return;

    let rafId = 0;
    const observer = new MutationObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        observer.disconnect();
        applyToSubtree(root);
        observer.observe(root, { childList: true, subtree: true });
      });
    });

    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [lang]);

  const value = useMemo<LanguageContextValue>(() => {
    const meta = getLanguageMeta(lang);
    return {
      lang,
      setLang,
      t: (deText: string) => translateUiString(deText, lang),
      isVerified: meta.verified,
      meta,
    };
  }, [lang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useI18n(): LanguageContextValue {
  return useContext(LanguageContext);
}
