#!/usr/bin/env node
/**
 * ArctisOS NAS — 3-Runden Pre-Shipment Release Audit Gate
 *
 * Runde 1: WebUI-Bundle-Frische, GZIP-Integrität, <32 MB Limit, Cache-Control & First-Boot-Deployer
 * Runde 2: Bidirektionale Backend<->Frontend API-Verdrahtung, Auth-Prüfung & Versions-Synchronität
 * Runde 3: Syntax/TypeScript-Check (node --check, tsc --noEmit) & Live-HTTP-Bundle-Download-Verifikation
 */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const EXEC_OPTS = { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' };

const errors = [];
const warnings = [];
const passed = [];

function ok(round, msg) {
  passed.push(`[R${round} OK] ${msg}`);
  console.log(`  ✓ [R${round}] ${msg}`);
}
function warn(round, msg) {
  warnings.push(`[R${round} WARN] ${msg}`);
  console.log(`  ! [R${round}] WARNUNG: ${msg}`);
}
function fail(round, msg) {
  errors.push(`[R${round} FAIL] ${msg}`);
  console.error(`  ✗ [R${round}] FEHLER: ${msg}`);
}

console.log('====================================================================');
console.log('  ArctisOS NAS — 3-Runden Pre-Shipment Audit');
console.log('====================================================================');

// ---------------------------------------------------------------------------
// RUNDE 1: WebUI-Bundle-Frische, Größe, Cache-Header & First-Boot-Deployer
// ---------------------------------------------------------------------------
console.log('\n[RUNDE 1] WebUI-Bundle, Regressions- & Cache-Audit');
const serverSrc = fs.readFileSync(path.join(ROOT, 'src/server/arctis-server.mjs'), 'utf8');
const serverVersion = serverSrc.match(/const\s+API_VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1] || '';
const serverCodename = serverSrc.match(/const\s+CODENAME\s*=\s*['"]([^'"]+)['"]/)?.[1] || '';

const bundlePaths = [
  'dist/arctisos-dist.tar.gz',
  'dist/arctisos-webui-bundle.bin',
  'public/arctisos-dist.tar.gz',
  'public/arctisos-webui-bundle.bin',
];

for (const rel of bundlePaths) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    fail(1, `${rel} fehlt — bitte vor Auslieferung "npm run build" ausführen.`);
    continue;
  }
  const buf = fs.readFileSync(full);
  const sizeMb = buf.length / (1024 * 1024);
  if (buf.length < 10000 || buf[0] !== 0x1f || buf[1] !== 0x8b) {
    fail(1, `${rel} hat keine gültigen GZIP-Magic-Bytes (0x1f 0x8b).`);
  } else if (sizeMb > 32) {
    fail(1, `${rel} überschreitet das 32-MB-Limit (${sizeMb.toFixed(2)} MB).`);
  } else {
    ok(1, `${rel} gültig (GZIP, ${sizeMb.toFixed(2)} MB < 32 MB).`);
  }
}

if (fs.existsSync(path.join(ROOT, 'public/arctisos-dist.tar.gz'))) {
  try {
    const insideVerJson = execSync(
      'tar -xOzf public/arctisos-dist.tar.gz dist/webui-version.json',
      EXEC_OPTS
    );
    const meta = JSON.parse(insideVerJson);
    if (meta.version !== serverVersion || meta.codename !== serverCodename) {
      fail(
        1,
        `Veraltetes WebUI-Bundle erkannt! Im Archiv: v${meta.version} (${meta.codename}), erwartet: v${serverVersion} (${serverCodename}).`
      );
    } else {
      ok(1, `dist/webui-version.json im Archiv exakt aktuell: v${meta.version} (${meta.codename}).`);
    }
  } catch (e) {
    fail(1, `dist/webui-version.json konnte nicht aus public/arctisos-dist.tar.gz gelesen werden: ${e.message}`);
  }

  try {
    const insideServer = execSync(
      'tar -xOzf public/arctisos-dist.tar.gz dist/arctis-server.mjs',
      EXEC_OPTS
    );
    const tarVer = insideServer.match(/const\s+API_VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1] || '';
    const tarCodename = insideServer.match(/const\s+CODENAME\s*=\s*['"]([^'"]+)['"]/)?.[1] || '';
    if (tarVer !== serverVersion || tarCodename !== serverCodename) {
      fail(
        1,
        `dist/arctis-server.mjs im Archiv ist veraltet: v${tarVer} (${tarCodename}) statt v${serverVersion} (${serverCodename}).`
      );
    } else {
      ok(1, `dist/arctis-server.mjs im Archiv exakt aktuell: v${tarVer} (${tarCodename}).`);
    }
  } catch (e) {
    fail(1, `dist/arctis-server.mjs im Archiv nicht lesbar: ${e.message}`);
  }

  try {
    const tarList = execSync('tar -tzf public/arctisos-dist.tar.gz', EXEC_OPTS).trim().split('\n');
    const jsAssets = tarList.filter((f) => /^dist\/assets\/.*\.js$/.test(f));
    let foundCodenameInJs = false;
    for (const jf of jsAssets) {
      const content = execSync(`tar -xOzf public/arctisos-dist.tar.gz "${jf}"`, EXEC_OPTS);
      if (content.includes(serverCodename) && content.includes(serverVersion)) {
        foundCodenameInJs = true;
        ok(1, `Kompiliertes Frontend-JS im Archiv (${jf}) enthält v${serverVersion} & "${serverCodename}".`);
        break;
      }
    }
    if (!foundCodenameInJs) {
      fail(1, `Kein kompiliertes JS-Bundle im Archiv enthält v${serverVersion} & "${serverCodename}"!`);
    }
    const dupImages = tarList.filter((f) => f.startsWith('dist/src/assets/images/'));
    if (dupImages.length > 0) {
      fail(1, `Regressions-Bloat: ${dupImages.length} duplizierte Bilder unter dist/src/assets/images/ im Archiv!`);
    } else {
      ok(1, 'Keine duplizierten Bild-Kopien unter dist/src/assets/images/ im Archiv.');
    }
  } catch (e) {
    fail(1, `Fehler beim Prüfen des Archiv-Inhalts: ${e.message}`);
  }
}

if (serverSrc.includes("no-store, no-cache, must-revalidate, max-age=0")) {
  ok(1, 'serveStatic() sendet strikte no-cache-Header für index.html, sw.js und manifest.webmanifest.');
} else {
  fail(1, 'serveStatic() fehlt no-cache-Header für SPA-Einstiegspunkte / Service Worker.');
}

const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
if (viteCfg.includes('skipWaiting: true') && viteCfg.includes('clientsClaim: true') && viteCfg.includes('cleanupOutdatedCaches: true')) {
  ok(1, 'VitePWA nutzt skipWaiting, clientsClaim & cleanupOutdatedCaches gegen hängende Alt-Caches.');
} else {
  fail(1, 'VitePWA fehlen Cache-Aktualisierungsflags (skipWaiting/clientsClaim/cleanupOutdatedCaches).');
}

const bootSrc = fs.readFileSync(path.join(ROOT, 'src/utils/archWebUiBootstrap.ts'), 'utf8');
if (bootSrc.includes('--if-changed') && !bootSrc.includes('ConditionPathExists=!/opt/archvault-webui/dist/index.html')) {
  ok(1, 'First-Boot-Deployer nutzt SHA-256 --if-changed statt blockierender index.html-Bedingung.');
} else {
  fail(1, 'First-Boot-Deployer überspringt möglicherweise Updates bei existierender index.html.');
}

// ---------------------------------------------------------------------------
// RUNDE 2: Backend<->Frontend API-Verdrahtung & Versions-Synchronität
// ---------------------------------------------------------------------------
console.log('\n[RUNDE 2] Backend-Routen-, Verdrahtungs- & Versions-Audit');

const rhSrc = fs.readFileSync(path.join(ROOT, 'src/data/releaseHistory.ts'), 'utf8');
const rhVersions = [...rhSrc.matchAll(/version:\s*['"](\d+\.\d+\.\d+)['"]/g)].map((m) => m[1]);
const rhLatestVersion = rhVersions[rhVersions.length - 1] || '';
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

if (serverVersion === rhLatestVersion && pkg.version === serverVersion) {
  ok(2, `Versions-Synchronität bestätigt: arctis-server.mjs = releaseHistory.ts = package.json = v${serverVersion}.`);
} else {
  fail(
    2,
    `Versions-Drift! arctis-server=${serverVersion}, releaseHistory=${rhLatestVersion}, package.json=${pkg.version}.`
  );
}

const backendRoutes = new Set();
const routeRe = /reqPath\s*===\s*['"](\/api\/[^'"]+)['"]|reqPath\.startsWith\(['"](\/api\/[^'"]+)['"]\)/g;
let rm;
while ((rm = routeRe.exec(serverSrc)) !== null) {
  backendRoutes.add(rm[1] || rm[2]);
}

function walkSrc(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['server', 'node_modules', 'dist'].includes(entry.name)) continue;
      walkSrc(full, acc);
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

const feFiles = walkSrc(path.join(ROOT, 'src'));
let feCombined = '';
const feRoutes = new Set();
const feRe = /['"`](\/api\/[a-zA-Z0-9_\/-]+)(?:['"`?$])/g;
for (const f of feFiles) {
  const txt = fs.readFileSync(f, 'utf8');
  feCombined += '\n' + txt;
  let fm;
  while ((fm = feRe.exec(txt)) !== null) {
    feRoutes.add(fm[1]);
  }
}

const unwiredBackend = [...backendRoutes]
  .sort()
  .filter((r) => !feCombined.includes(r.endsWith('/') ? r.slice(0, -1) : r));
const orphanFrontend = [...feRoutes]
  .sort()
  .filter(
    (r) =>
      ![...backendRoutes].some(
        (br) => br === r || (br.endsWith('/') && r.startsWith(br)) || r.startsWith(br + '/')
      )
  );

if (unwiredBackend.length === 0) {
  ok(2, `Alle ${backendRoutes.size} Backend-/api/*-Routen sind im Frontend verdrahtet (0 unverdrahtete Backends).`);
} else {
  fail(2, `${unwiredBackend.length} unverdrahtete Backend-Routen gefunden: ${unwiredBackend.join(', ')}`);
}

if (orphanFrontend.length === 0) {
  ok(2, `Alle ${feRoutes.size} Frontend-/api/*-Aufrufe treffen ein existierendes Backend (0 verwaiste Aufrufe).`);
} else {
  fail(2, `${orphanFrontend.length} verwaiste Frontend-Aufrufe gefunden: ${orphanFrontend.join(', ')}`);
}

// ---------------------------------------------------------------------------
// RUNDE 3: Syntax-, TypeScript- & Live-HTTP-Download-Verifikation
// ---------------------------------------------------------------------------
console.log('\n[RUNDE 3] Syntax-, TypeScript- & Live-HTTP-Bundle-Verifikation');

try {
  execSync('node --check src/server/arctis-server.mjs', EXEC_OPTS);
  ok(3, 'node --check src/server/arctis-server.mjs ohne Syntaxfehler bestanden.');
} catch (e) {
  fail(3, `node --check fehlgeschlagen: ${e.stderr || e.message}`);
}

try {
  execSync('npx tsc --noEmit', EXEC_OPTS);
  ok(3, 'npx tsc --noEmit ohne TypeScript-Fehler bestanden.');
} catch (e) {
  fail(3, `TypeScript-Prüfung fehlgeschlagen:\n${(e.stdout || e.stderr || e.message).slice(0, 1200)}`);
}

if (fs.existsSync(path.join(ROOT, 'tests/arctis-server.test.mjs'))) {
  try {
    execSync('npm test', { ...EXEC_OPTS, timeout: 45000 });
    ok(3, 'Automatisierte Backend-Testsuite (npm test / node --test) vollständig bestanden.');
  } catch (e) {
    fail(3, `Backend-Testsuite fehlgeschlagen:\n${(e.stdout || e.stderr || e.message).slice(0, 1200)}`);
  }
}

try {
  const head = execSync('curl -sS -I http://127.0.0.1:3000/arctisos-webui-bundle.bin', {
    ...EXEC_OPTS,
    timeout: 15000,
  });
  const hdrVer = head.match(/x-arctis-bundle-version:\s*([^\r\n]+)/i)?.[1]?.trim() || '';
  const contentLen = Number(head.match(/content-length:\s*(\d+)/i)?.[1] || 0);
  if (!head.includes('200 OK')) {
    warn(3, 'Dev-Server auf Port 3000 lieferte keinen HTTP 200 für /arctisos-webui-bundle.bin.');
  } else if (hdrVer && hdrVer !== serverVersion) {
    fail(
      3,
      `Live-Dev-Server liefert veraltetes Bundle v${hdrVer} statt v${serverVersion} (Dev-Server-Neustart erforderlich)!`
    );
  } else if (contentLen > 0) {
    ok(
      3,
      `Live-HTTP /arctisos-webui-bundle.bin verifiziert: HTTP 200, ${(contentLen / 1024 / 1024).toFixed(2)} MB${hdrVer ? `, X-Arctis-Bundle-Version: v${hdrVer}` : ''}.`
    );
  }
} catch {
  warn(3, 'Live-HTTP-Prüfung auf 127.0.0.1:3000 übersprungen (Dev-Server nicht erreichbar).');
}

console.log('\n====================================================================');
console.log(`  ERGEBNIS: ${passed.length} OK · ${warnings.length} Warnungen · ${errors.length} Fehler`);
console.log('====================================================================');
if (errors.length > 0) {
  process.exit(1);
}
