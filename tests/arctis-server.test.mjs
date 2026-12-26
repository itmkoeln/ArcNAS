/**
 * ArctisOS NAS v2.99.0 „Polusa Garolo“ — Automated Backend Core-Engine Test Suite
 *
 * Zero-dependency test suite using Node.js native `node:test` + `node:assert/strict`.
 * Runs an isolated instance of `src/server/arctis-server.mjs` against a temporary
 * `ARCTIS_STATE_DIR` on an ephemeral loopback port (`127.0.0.1:0`) with zero mutations
 * to any host files.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const SERVER_PATH = path.join(ROOT, 'src/server/arctis-server.mjs');

let stateDir = '';
let snapshotRootDir = '';
let dockerStacksDir = '';
let tlsScanDir = '';
let serverProc = null;
let baseUrl = '';
let adminToken = '';
let nonRootToken = '';

async function startIsolatedServer() {
  stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arctis-test-state-'));
  snapshotRootDir = path.join(stateDir, 'snap-root');
  dockerStacksDir = path.join(stateDir, 'docker-stacks');
  tlsScanDir = path.join(stateDir, 'tls-certs');
  fs.mkdirSync(path.join(snapshotRootDir, 'tank', '.zfs', 'snapshot', 'auto-2026-12-21'), { recursive: true });
  fs.writeFileSync(
    path.join(snapshotRootDir, 'tank', '.zfs', 'snapshot', 'auto-2026-12-21', 'report.txt'),
    'ARCTIS_SNAPSHOT_RESTORE_PAYLOAD_V295\n',
    'utf8'
  );
  fs.mkdirSync(dockerStacksDir, { recursive: true });
  fs.mkdirSync(tlsScanDir, { recursive: true });

  return await new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [SERVER_PATH], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: '0',
        HOST: '127.0.0.1',
        ARCTIS_STATE_DIR: stateDir,
        ARCTIS_WEBUI_DIR: ROOT,
        ARCTIS_SNAPSHOT_ROOT: snapshotRootDir,
        ARCTIS_DOCKER_STACKS_DIR: dockerStacksDir,
        ARCTIS_TLS_SCAN_DIR: tlsScanDir,
        ARCTIS_TEST_MODE: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    serverProc = proc;

    let stdoutAcc = '';
    let stderrAcc = '';
    const timeout = setTimeout(() => {
      reject(new Error(`Server boot timed out.\nSTDOUT:\n${stdoutAcc}\nSTDERR:\n${stderrAcc}`));
    }, 15000);

    proc.stdout.on('data', (chunk) => {
      stdoutAcc += String(chunk);
      const match = stdoutAcc.match(/Aktiv auf http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timeout);
        baseUrl = `http://127.0.0.1:${match[1]}`;
        resolve();
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderrAcc += String(chunk);
    });

    proc.on('exit', (code) => {
      clearTimeout(timeout);
      if (!baseUrl) {
        reject(new Error(`Server exited prematurely with code ${code}.\nSTDERR:\n${stderrAcc}`));
      }
    });
  });
}

async function apiFetch(reqPath, { method = 'GET', token = null, body = undefined } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json response
  }
  return { status: res.status, headers: res.headers, text, json };
}

async function readSseEvents(urlPath, { expectedEvents = 2, timeoutMs = 6000, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const events = [];
  let contentType = '';
  let status = 0;

  try {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: 'GET',
      headers: { Accept: 'text/event-stream', ...headers },
      signal: controller.signal,
    });
    status = res.status;
    contentType = res.headers.get('content-type') || '';
    if (!res.ok || !res.body) {
      return { status, contentType, events };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let currentEvent = 'message';

    while (events.length < expectedEvents) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const raw of lines) {
        const line = raw.trimEnd();
        if (!line) {
          currentEvent = 'message';
          continue;
        }
        if (line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const payload = JSON.parse(line.slice(5).trim());
          events.push({ event: currentEvent, data: payload });
          if (events.length >= expectedEvents) {
            controller.abort();
            break;
          }
        }
      }
    }
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
  } finally {
    clearTimeout(timer);
  }
  return { status, contentType, events };
}

before(async () => {
  await startIsolatedServer();
});

after(async () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill('SIGTERM');
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 1500);
      serverProc.once('exit', () => {
        clearTimeout(t);
        resolve();
      });
    });
  }
  if (stateDir && fs.existsSync(stateDir)) {
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
});

test('1. Release version & codename sync across package.json, server & releaseHistory', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const serverSrc = fs.readFileSync(SERVER_PATH, 'utf8');
  const rhSrc = fs.readFileSync(path.join(ROOT, 'src/data/releaseHistory.ts'), 'utf8');

  const srvVer = serverSrc.match(/const\s+API_VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1];
  const srvCodename = serverSrc.match(/const\s+CODENAME\s*=\s*['"]([^'"]+)['"]/)?.[1];
  const rhVersions = [...rhSrc.matchAll(/version:\s*['"](\d+\.\d+\.\d+)['"]/g)].map((m) => m[1]);
  const latestRhVer = rhVersions[rhVersions.length - 1];

  assert.equal(pkg.version, '3.24.0');
  assert.equal(srvVer, pkg.version);
  assert.equal(latestRhVer, pkg.version);
  assert.equal(srvCodename, 'Glacia Kalcario');
});

test('2. Live inventory endpoint returns valid host schema & v3.20.0 apiVersion', async () => {
  const res = await apiFetch('/api/system/inventory');
  assert.equal(res.status, 200);
  assert.equal(res.json?.apiVersion, '3.24.0');
  assert.ok(typeof res.json?.hostname === 'string' && res.json.hostname.length > 0);
  assert.ok(Array.isArray(res.json?.disks));
  assert.ok(Array.isArray(res.json?.pools));
});

test('3. Unauthenticated access to protected APIs & SSE streams is strictly denied (401)', async () => {
  const endpoints = [
    { path: '/api/jobs/list', method: 'GET' },
    { path: '/api/ui/preferences', method: 'GET' },
    { path: '/api/stream/ticket', method: 'POST', body: { stream: 'system' } },
    { path: '/api/system/stream', method: 'GET' },
    { path: '/api/jobs/stream', method: 'GET' },
    { path: '/api/files/list?path=/', method: 'GET' },
    { path: '/api/alerts/rules', method: 'GET' },
    { path: '/api/alerts/test', method: 'POST', body: {} },
    { path: '/api/inbox/status', method: 'GET' },
  ];
  for (const ep of endpoints) {
    const res = await apiFetch(ep.path, { method: ep.method, body: ep.body });
    assert.equal(res.status, 401, `Expected 401 on ${ep.method} ${ep.path}, got ${res.status}`);
  }
});

test('4. Auth setup, root-context login & non-root RBAC enforcement', async () => {
  const setupRes = await apiFetch('/api/auth/setup', {
    method: 'POST',
    body: {
      passcode: 'TestPass#2026!',
      rootContext: true,
    },
  });
  assert.equal(setupRes.status, 200, `Expected 200 on /api/auth/setup, got ${setupRes.status}: ${setupRes.text}`);
  assert.equal(setupRes.json?.ok, true);
  assert.equal(setupRes.json?.rootContext, true);
  assert.ok(typeof setupRes.json?.token === 'string' && setupRes.json.token.length >= 24);
  adminToken = setupRes.json.token;

  // Login without rootContext and confirm privileged job action rejects with 403 ROOT_CONTEXT_REQUIRED
  const stdLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: {
      passcode: 'TestPass#2026!',
      rootContext: false,
    },
  });
  assert.equal(stdLogin.status, 200, `Expected 200 on /api/auth/login, got ${stdLogin.status}: ${stdLogin.text}`);
  assert.equal(stdLogin.json?.rootContext, false);
  nonRootToken = stdLogin.json.token;

  const blocked = await apiFetch('/api/jobs/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'clear_finished' },
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('5. Single-use SSE stream tickets enforce scope binding and reject replay', async () => {
  const ticketRes = await apiFetch('/api/stream/ticket', {
    method: 'POST',
    token: adminToken,
    body: { stream: 'system' },
  });
  assert.equal(ticketRes.status, 200);
  assert.equal(ticketRes.json?.ok, true);
  assert.equal(ticketRes.json?.ttlSec, 30);
  const ticket = ticketRes.json.ticket;
  assert.ok(typeof ticket === 'string' && ticket.length >= 24);

  // Scope mismatch: 'system' ticket must NOT work on '/api/jobs/stream' (and consumes/invalidates ticket!)
  const wrongScope = await apiFetch(`/api/jobs/stream?ticket=${encodeURIComponent(ticket)}`);
  assert.equal(wrongScope.status, 401);

  // Replay attempt of the same ticket on '/api/system/stream' must ALSO fail (401)
  const replay = await apiFetch(`/api/system/stream?ticket=${encodeURIComponent(ticket)}`);
  assert.equal(replay.status, 401);
});

test('6. /api/system/stream pushes real-time ready + telemetry SSE frames via single-use ticket', async () => {
  const ticketRes = await apiFetch('/api/stream/ticket', {
    method: 'POST',
    token: adminToken,
    body: { stream: 'system' },
  });
  assert.equal(ticketRes.status, 200);

  const sse = await readSseEvents(`/api/system/stream?ticket=${encodeURIComponent(ticketRes.json.ticket)}`, {
    expectedEvents: 2,
    timeoutMs: 5000,
  });
  assert.equal(sse.status, 200);
  assert.match(sse.contentType, /text\/event-stream/i);
  assert.equal(sse.events[0]?.event, 'ready');
  assert.equal(sse.events[0]?.data?.version, '3.24.0');
  assert.equal(sse.events[0]?.data?.intervalMs, 1000);
  assert.equal(sse.events[1]?.event, 'telemetry');
  assert.ok(typeof sse.events[1]?.data?.memoryUsedPct === 'number');
  assert.ok(typeof sse.events[1]?.data?.current?.cpuUsagePct === 'number');
});

test('7. /api/jobs/stream streams live job_log + job_update events and rejects unsafe pool names', async () => {
  // Input hardening check: shell-metacharacter ZFS pool name MUST fail
  const badPool = await apiFetch('/api/jobs/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'quick_job', kind: 'zfs_scrub', poolName: '../bad;rm -rf /' },
  });
  assert.ok(badPool.status >= 400 && badPool.status < 500, `Expected 4xx on unsafe poolName, got ${badPool.status}`);

  // Open live /api/jobs/stream via single-use ticket
  const ticketRes = await apiFetch('/api/stream/ticket', {
    method: 'POST',
    token: adminToken,
    body: { stream: 'jobs' },
  });
  assert.equal(ticketRes.status, 200);

  const streamPromise = readSseEvents(`/api/jobs/stream?ticket=${encodeURIComponent(ticketRes.json.ticket)}`, {
    expectedEvents: 4,
    timeoutMs: 6000,
  });

  // Trigger a live preflight_scan job shortly after connecting
  await new Promise((r) => setTimeout(r, 150));
  const launch = await apiFetch('/api/jobs/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'quick_job', kind: 'preflight_scan' },
  });
  assert.equal(launch.status, 200);
  assert.equal(launch.json?.ok, true);
  assert.ok(launch.json?.job?.id);

  const sse = await streamPromise;
  assert.equal(sse.status, 200);
  const eventNames = sse.events.map((e) => e.event);
  assert.ok(eventNames.includes('ready'), `Missing ready event in ${JSON.stringify(eventNames)}`);
  assert.ok(eventNames.includes('snapshot'), `Missing snapshot event in ${JSON.stringify(eventNames)}`);
  assert.ok(
    eventNames.includes('job_update') || eventNames.includes('job_log'),
    `Expected live job_update/job_log event in ${JSON.stringify(eventNames)}`
  );

  // Wait briefly for quick preflight job completion, then clear_finished
  await new Promise((r) => setTimeout(r, 400));
  const cleared = await apiFetch('/api/jobs/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'clear_finished' },
  });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json?.ok, true);
});

test('8. UI preferences persist experienceMode (daily/expert) and sanitize invalid sections', async () => {
  const initial = await apiFetch('/api/ui/preferences', { token: adminToken });
  assert.equal(initial.status, 200);
  assert.equal(initial.json?.experienceMode, 'daily');

  const saved = await apiFetch('/api/ui/preferences', {
    method: 'POST',
    token: adminToken,
    body: {
      experienceMode: 'expert',
      pinnedFavorites: ['dashboard', 'security', '../../evil'],
      compactMode: true,
      viewRole: 'admin',
      workspaceProfile: 'all',
      hiddenSections: ['dashboard', 'pxe', 'not-a-real-section'],
      recentSections: ['storage'],
    },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.json?.experienceMode, 'expert');
  assert.deepEqual(saved.json?.pinnedFavorites, ['dashboard', 'security']);
  assert.deepEqual(saved.json?.hiddenSections, ['pxe']);

  const reloaded = await apiFetch('/api/ui/preferences', { token: adminToken });
  assert.equal(reloaded.status, 200);
  assert.equal(reloaded.json?.experienceMode, 'expert');
});

test('9. File-manager path confinement blocks directory traversal attempts', async () => {
  const traversal = await apiFetch('/api/files/list?path=/etc/shadow', { token: adminToken });
  assert.ok(
    traversal.status === 400 || traversal.status === 403,
    `Expected 400/403 for restricted path /etc/shadow, got ${traversal.status}`
  );
  const dotDot = await apiFetch('/api/files/list?path=/mnt/../../etc/passwd', { token: adminToken });
  assert.ok(
    dotDot.status === 400 || dotDot.status === 403,
    `Expected 400/403 for traversal path, got ${dotDot.status}`
  );
});

test('10. Alerting rules GET defaults, root-context RBAC & threshold persistence', async () => {
  const initial = await apiFetch('/api/alerts/rules', { token: adminToken });
  assert.equal(initial.status, 200);
  assert.equal(initial.json?.ok, true);
  assert.equal(initial.json?.rules?.cpuWarnPct, 88);

  // Non-root must be denied (403 ROOT_CONTEXT_REQUIRED)
  const denied = await apiFetch('/api/alerts/rules', {
    method: 'POST',
    token: nonRootToken,
    body: { cpuWarnPct: 75 },
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // Root updates and clamps thresholds safely
  const updated = await apiFetch('/api/alerts/rules', {
    method: 'POST',
    token: adminToken,
    body: {
      enabled: true,
      cpuWarnPct: 82,
      ramWarnPct: 120, // should clamp to 100
      nvmeWarnC: 64,
      poolWarnPct: 80,
      cooldownMinutes: 10,
      alertOnJobFailed: true,
      channels: {
        webPush: true,
        webhookEnabled: false,
        webhookUrl: '',
        webhookFormat: 'discord',
      },
    },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json?.rules?.cpuWarnPct, 82);
  assert.equal(updated.json?.rules?.ramWarnPct, 100);
  assert.equal(updated.json?.rules?.nvmeWarnC, 64);
  assert.equal(updated.json?.rules?.channels?.webhookFormat, 'discord');

  const reloaded = await apiFetch('/api/alerts/rules', { token: adminToken });
  assert.equal(reloaded.status, 200);
  assert.equal(reloaded.json?.rules?.cpuWarnPct, 82);
  assert.equal(reloaded.json?.rules?.nvmeWarnC, 64);
});

test('11. Alert webhook validation blocks insecure schemes, loopback, private & metadata URLs', async () => {
  const blockedUrls = [
    'http://hooks.example.com/alert',
    'https://127.0.0.1/hook',
    'https://localhost/hook',
    'https://169.254.169.254/latest/meta-data',
    'https://192.168.1.10/webhook',
    'https://10.0.0.5/webhook',
    'https://user:secret@hooks.example.com/alert',
    'file:///etc/passwd',
    'not-a-url',
  ];
  for (const url of blockedUrls) {
    const res = await apiFetch('/api/alerts/rules', {
      method: 'POST',
      token: adminToken,
      body: {
        channels: {
          webhookEnabled: true,
          webhookUrl: url,
          webhookFormat: 'generic',
        },
      },
    });
    assert.equal(res.status, 400, `Expected 400 for blocked webhook URL "${url}", got ${res.status}`);
  }

  // Valid external HTTPS URL is accepted (keep webhookEnabled false so test 12 stays offline)
  const valid = await apiFetch('/api/alerts/rules', {
    method: 'POST',
    token: adminToken,
    body: {
      channels: {
        webhookEnabled: false,
        webhookUrl: 'https://hooks.example.com/arctis-test',
        webhookFormat: 'slack',
      },
    },
  });
  assert.equal(valid.status, 200);
  assert.equal(valid.json?.rules?.channels?.webhookUrl, 'https://hooks.example.com/arctis-test');
});

test('12. Live alert test endpoint records a real incident retrievable via /api/events/timeline', async () => {
  const nonRootDenied = await apiFetch('/api/alerts/test', {
    method: 'POST',
    token: nonRootToken,
    body: { title: 'Blocked' },
  });
  assert.equal(nonRootDenied.status, 403);

  const testTitle = 'Sandbox Alert Test v2.93.0';
  const dispatched = await apiFetch('/api/alerts/test', {
    method: 'POST',
    token: adminToken,
    body: { title: testTitle, detail: 'Automatisierter Testlauf der Alerting-Zentrale.' },
  });
  assert.equal(dispatched.status, 200);
  assert.equal(dispatched.json?.ok, true);
  assert.equal(dispatched.json?.webhook?.attempted, false);

  const timeline = await apiFetch('/api/events/timeline', { token: adminToken });
  assert.equal(timeline.status, 200);
  const events = Array.isArray(timeline.json?.events) ? timeline.json.events : [];
  assert.ok(
    events.some((ev) => ev.title === testTitle),
    'Expected recorded test alert incident in /api/events/timeline'
  );
});

test('13. Auth status, Hardware-2FA status & invalid TOTP rejection', async () => {
  const authStatus = await apiFetch('/api/auth/status');
  assert.equal(authStatus.status, 200);
  assert.equal(authStatus.json?.configured, true);

  const hw2fa = await apiFetch('/api/hardware-2fa/status', { token: adminToken });
  assert.equal(hw2fa.status, 200);
  assert.equal(hw2fa.json?.ok, true);

  const badTotp = await apiFetch('/api/auth/login/verify-totp', {
    method: 'POST',
    body: { challengeId: 'invalid-challenge', code: '000000' },
  });
  assert.ok(badTotp.status === 400 || badTotp.status === 401, `Expected 400/401 on invalid TOTP, got ${badTotp.status}`);
});

test('14. Notification inbox status & acknowledge_all action succeed cleanly', async () => {
  const inbox = await apiFetch('/api/inbox/status', { token: adminToken });
  assert.equal(inbox.status, 200);
  assert.equal(inbox.json?.ok, true);
  assert.ok(Array.isArray(inbox.json?.items));

  const ackAll = await apiFetch('/api/inbox/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'acknowledge_all' },
  });
  assert.equal(ackAll.status, 200);
  assert.equal(ackAll.json?.ok, true);
  assert.equal(ackAll.json?.status?.unreadCount, 0);
});

test('15. Firewall-live & Docker-Compose-live status endpoints & RBAC hardening', async () => {
  const fw = await apiFetch('/api/firewall-live/status', { token: adminToken });
  assert.equal(fw.status, 200);
  assert.equal(fw.json?.ok, true);

  const compose = await apiFetch('/api/docker-compose-live/status', { token: adminToken });
  assert.equal(compose.status, 200);
  assert.equal(compose.json?.ok, true);

  const blockedCompose = await apiFetch('/api/docker-compose-live/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'deploy', stackName: '../evil;id' },
  });
  assert.ok(
    blockedCompose.status === 400 || blockedCompose.status === 403,
    `Expected 400/403 on unauthorized compose action, got ${blockedCompose.status}`
  );
});

test('16. /api/events/stream SSE endpoint connects and emits initial incident snapshot', async () => {
  const sse = await readSseEvents('/api/events/stream', {
    expectedEvents: 1,
    timeoutMs: 4000,
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(sse.status, 200);
  assert.match(sse.contentType, /text\/event-stream/i);
  assert.ok(sse.events.length >= 1, 'Expected at least 1 initial SSE event from /api/events/stream');
});

test('17. Fleet node-action endpoint enforces RBAC, validates actions & executes local probe', async () => {
  const localProbe = await apiFetch('/api/fleet/node-action', {
    method: 'POST',
    token: adminToken,
    body: { nodeId: 'local-primary', action: 'probe_telemetry' },
  });
  assert.equal(localProbe.status, 200);
  assert.equal(localProbe.json?.ok, true);
  assert.equal(localProbe.json?.nodeId, 'local-primary');

  const invalidAction = await apiFetch('/api/fleet/node-action', {
    method: 'POST',
    token: adminToken,
    body: { nodeId: 'local-primary', action: 'rm_rf_root' },
  });
  assert.equal(invalidAction.status, 400);

  const nonRootBlocked = await apiFetch('/api/fleet/node-action', {
    method: 'POST',
    token: nonRootToken,
    body: { nodeId: 'local-primary', action: 'zfs_scrub' },
  });
  assert.equal(nonRootBlocked.status, 403);
  assert.equal(nonRootBlocked.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('18. Systemd-Timer scheduler exposes expanded v2.93.0 Scrub/Snapshot/Backup/TRIM presets', async () => {
  const res = await apiFetch('/api/systemd-timers-live/status', { token: adminToken });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  const keys = (res.json?.taskPresets || []).map((p) => p.key);
  for (const requiredKey of ['zfs_scrub', 'btrfs_scrub', 'snapshot_auto', 'backup_sync', 'nvme_fstrim', 'pacman_check']) {
    assert.ok(keys.includes(requiredKey), `Missing systemd-timer preset "${requiredKey}"`);
  }
});

test('19. Config Time-Machine lifecycle: snapshot, diff, 1-click rollback with safety backup, delete & RBAC', async () => {
  // Non-root cannot create snapshots or rollback
  const nonRootSnap = await apiFetch('/api/config/timemachine/snapshot', {
    method: 'POST',
    token: nonRootToken,
    body: { label: 'Blocked' },
  });
  assert.equal(nonRootSnap.status, 403);
  assert.equal(nonRootSnap.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // Create baseline snapshot A
  const snapA = await apiFetch('/api/config/timemachine/snapshot', {
    method: 'POST',
    token: adminToken,
    body: {
      label: 'Basis-Konfiguration A',
      note: 'Ausgangszustand fuer Zeitreise-Test',
      payload: {
        hostname: 'arctis-test-a',
        pools: [{ name: 'tank', raid: 'raidz1' }],
        smbShares: [{ name: 'media' }],
        users: [{ username: 'admin' }],
        isoBuilder: { kernelFlavor: 'linux-lts' },
      },
    },
  });
  assert.equal(snapA.status, 200);
  assert.equal(snapA.json?.ok, true);
  const idA = snapA.json?.snapshot?.id;
  assert.ok(idA && idA.startsWith('cfg-'), 'Expected generated cfg-* snapshot ID');
  assert.equal(snapA.json?.snapshot?.sha256?.length, 64);

  // Create modified snapshot B
  const snapB = await apiFetch('/api/config/timemachine/snapshot', {
    method: 'POST',
    token: adminToken,
    body: {
      label: 'Geaenderte Konfiguration B',
      payload: {
        hostname: 'arctis-test-b',
        pools: [{ name: 'tank', raid: 'raidz1' }, { name: 'fastnvme', raid: 'mirror' }],
        smbShares: [{ name: 'media' }, { name: 'backups' }],
        users: [{ username: 'admin' }],
        isoBuilder: { kernelFlavor: 'linux-zen' },
      },
    },
  });
  assert.equal(snapB.status, 200);
  const idB = snapB.json?.snapshot?.id;

  // List snapshots
  const listRes = await apiFetch('/api/config/timemachine', { token: adminToken });
  assert.equal(listRes.status, 200);
  assert.ok(listRes.json?.snapshots?.some((s) => s.id === idA));
  assert.ok(listRes.json?.snapshots?.some((s) => s.id === idB));

  // Diff A vs B must detect hostname, pools, smbShares & kernelFlavor changes
  const diffRes = await apiFetch('/api/config/timemachine/diff', {
    method: 'POST',
    token: adminToken,
    body: { fromId: idA, toId: idB },
  });
  assert.equal(diffRes.status, 200);
  assert.ok(diffRes.json?.diff?.totalChanges >= 3, `Expected >=3 diff entries, got ${diffRes.json?.diff?.totalChanges}`);
  assert.ok(
    diffRes.json?.diff?.entries?.some((e) => e.path === 'hostname' && e.before === 'arctis-test-a' && e.after === 'arctis-test-b'),
    'Expected hostname change in config diff'
  );

  // Rollback to A must create automatic safety snapshot and restore payload A
  const rbRes = await apiFetch('/api/config/timemachine/rollback', {
    method: 'POST',
    token: adminToken,
    body: { id: idA, currentPayload: { hostname: 'arctis-test-b', pools: [] } },
  });
  assert.equal(rbRes.status, 200);
  assert.equal(rbRes.json?.restoredId, idA);
  assert.equal(rbRes.json?.restoredPayload?.hostname, 'arctis-test-a');
  assert.ok(rbRes.json?.safetySnapshotId, 'Expected automatic auto-pre-rollback safety snapshot ID');
  assert.ok(
    rbRes.json?.state?.snapshots?.some((s) => s.id === rbRes.json.safetySnapshotId && s.tag === 'auto-pre-rollback'),
    'Safety snapshot must be tagged auto-pre-rollback'
  );

  // Delete snapshot B cleanly
  const delRes = await apiFetch('/api/config/timemachine/snapshot', {
    method: 'DELETE',
    token: adminToken,
    body: { id: idB },
  });
  assert.equal(delRes.status, 200);
  assert.equal(delRes.json?.deletedId, idB);
  assert.ok(!delRes.json?.state?.snapshots?.some((s) => s.id === idB));
});

test('20. Drive-Bay SMART quick-check validates device paths & enforces root RBAC', async () => {
  const nonRoot = await apiFetch('/api/storage/drive-bays/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'smart_quick_check', devicePath: '/dev/sda' },
  });
  assert.equal(nonRoot.status, 403);
  assert.equal(nonRoot.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // Shell injection / invalid path must be strictly rejected with 400
  const badPath = await apiFetch('/api/storage/drive-bays/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'smart_quick_check', devicePath: '/dev/sda; id' },
  });
  assert.equal(badPath.status, 400);

  // Valid block device path executes cleanly and returns structured smartCheck payload
  const okCheck = await apiFetch('/api/storage/drive-bays/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'smart_quick_check', devicePath: '/dev/nvme0n1' },
  });
  assert.equal(okCheck.status, 200);
  assert.equal(okCheck.json?.ok, true);
  assert.equal(okCheck.json?.smartCheck?.devicePath, '/dev/nvme0n1');
  assert.ok(typeof okCheck.json?.smartCheck?.summary === 'string' && okCheck.json.smartCheck.summary.length > 0);
});

test('21. Snapshot File Browser & Single-File Restore enforces path confinement, RBAC & safe_folder copy', async () => {
  // Unauthenticated blocked
  const unauth = await apiFetch('/api/snapshots/browse');
  assert.equal(unauth.status, 401);

  // Path traversal strictly rejected
  const traversal = await apiFetch(`/api/snapshots/browse?path=${encodeURIComponent(`${snapshotRootDir}/../etc`)}`, {
    token: adminToken,
  });
  assert.equal(traversal.status, 400);

  // Discover sandboxed ZFS snapshot & browse file entry
  const browse = await apiFetch('/api/snapshots/browse', { token: adminToken });
  assert.equal(browse.status, 200);
  assert.equal(browse.json?.ok, true);
  const snap = (browse.json?.snapshots || []).find((s) => s.snapshotName === 'auto-2026-12-21');
  assert.ok(snap, 'Expected sandboxed auto-2026-12-21 snapshot to be discovered');

  const dirList = await apiFetch(`/api/snapshots/browse?path=${encodeURIComponent(snap.path)}`, {
    token: adminToken,
  });
  assert.equal(dirList.status, 200);
  const fileEntry = (dirList.json?.entries || []).find((e) => e.name === 'report.txt');
  assert.ok(fileEntry, 'Expected report.txt inside snapshot directory');

  // Non-root cannot restore files
  const nonRootRestore = await apiFetch('/api/snapshots/restore-file', {
    method: 'POST',
    token: nonRootToken,
    body: { sourcePath: fileEntry.path, mode: 'safe_folder' },
  });
  assert.equal(nonRootRestore.status, 403);
  assert.equal(nonRootRestore.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // Root restores into _restored/ with exact payload
  const restoreRes = await apiFetch('/api/snapshots/restore-file', {
    method: 'POST',
    token: adminToken,
    body: { sourcePath: fileEntry.path, mode: 'safe_folder' },
  });
  assert.equal(restoreRes.status, 200);
  assert.equal(restoreRes.json?.ok, true);
  assert.ok(restoreRes.json?.restoredPath?.includes('_restored'));
  assert.equal(fs.readFileSync(restoreRes.json.restoredPath, 'utf8'), 'ARCTIS_SNAPSHOT_RESTORE_PAYLOAD_V295\n');
});

test('22. Security TLS Certificate Expiry Audit enforces auth and returns valid audit schema', async () => {
  const unauth = await apiFetch('/api/security/tls-audit');
  assert.equal(unauth.status, 401);

  const res = await apiFetch('/api/security/tls-audit', { token: adminToken });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  assert.ok(Array.isArray(res.json?.certificates));
  assert.ok(typeof res.json?.summary?.total === 'number');
  assert.ok(Array.isArray(res.json?.scanDirs) && res.json.scanDirs.includes(tlsScanDir));
});

test('23. Docker Stack-Studio .env save/read enforces root RBAC, key sanitization & 0600 permissions', async () => {
  // Non-root cannot write .env
  const nonRootSave = await apiFetch('/api/docker-compose-live/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'save_env', stackName: 'immich-test', entries: [{ key: 'TZ', value: 'Europe/Berlin' }] },
  });
  assert.equal(nonRootSave.status, 403);
  assert.equal(nonRootSave.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // Invalid .env key name rejected
  const badKey = await apiFetch('/api/docker-compose-live/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_env', stackName: 'immich-test', entries: [{ key: 'BAD;KEY', value: '123' }] },
  });
  assert.equal(badKey.status, 400);

  // Valid save writes 0600 .env file and read_env returns exact values
  const saveOk = await apiFetch('/api/docker-compose-live/action', {
    method: 'POST',
    token: adminToken,
    body: {
      action: 'save_env',
      stackName: 'immich-test',
      entries: [
        { key: 'TZ', value: 'Europe/Berlin' },
        { key: 'DB_PASSWORD', value: 'arctis-secret-295' },
      ],
    },
  });
  assert.equal(saveOk.status, 200);
  assert.equal(saveOk.json?.ok, true);
  const envFilePath = path.join(dockerStacksDir, 'immich-test', '.env');
  assert.ok(fs.existsSync(envFilePath), 'Expected .env file to be created inside stack directory');
  const mode = fs.statSync(envFilePath).mode & 0o777;
  assert.equal(mode, 0o600, `Expected 0600 mode on .env, got ${mode.toString(8)}`);

  const readBack = await apiFetch('/api/docker-compose-live/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'read_env', stackName: 'immich-test' },
  });
  assert.equal(readBack.status, 200);
  assert.equal(readBack.json?.entries?.length, 2);
  assert.equal(readBack.json?.entries?.find((e) => e.key === 'DB_PASSWORD')?.value, 'arctis-secret-295');
});

test('24. Unified Log, Audit & Incident Search enforces auth and filters real audit & incident records', async () => {
  const unauth = await apiFetch('/api/logs/unified-search?q=test');
  assert.equal(unauth.status, 401);

  const res = await apiFetch('/api/logs/unified-search?source=audit&limit=50', { token: adminToken });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  assert.ok(Array.isArray(res.json?.items) && res.json.items.length > 0, 'Expected real audit entries from prior tests');
  assert.ok(res.json.items.every((it) => it.source === 'audit'), 'Source filter must return only audit items');

  const queryRes = await apiFetch('/api/logs/unified-search?q=immich-test&source=all', { token: adminToken });
  assert.equal(queryRes.status, 200);
  assert.ok(
    queryRes.json?.items?.some((it) => String(it.target || '').includes('immich-test') || String(it.message || '').includes('immich-test')),
    'Expected query "immich-test" to match Docker Stack-Studio audit record'
  );
});

test('25. Nginx Reverse-Proxy Reachability Probe blocks SSRF metadata targets and measures valid HTTP latency', async () => {
  const unauth = await apiFetch('/api/nginx-proxy/action', {
    method: 'POST',
    body: { action: 'probe_vhost', targetUrl: `${baseUrl}/api/system/inventory` },
  });
  assert.equal(unauth.status, 401);

  // SSRF metadata endpoint must be strictly rejected with 400
  const ssrfBlocked = await apiFetch('/api/nginx-proxy/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'probe_vhost', targetUrl: 'http://169.254.169.254/latest/meta-data/' },
  });
  assert.equal(ssrfBlocked.status, 400);
  assert.match(String(ssrfBlocked.json?.error || ''), /blockiert|unzulässig|nicht zulässig/i);

  // Valid loopback HTTP probe returns reachable=true, statusCode=200 & measured latencyMs
  const okProbe = await apiFetch('/api/nginx-proxy/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'probe_vhost', targetUrl: `${baseUrl}/api/system/inventory` },
  });
  assert.equal(okProbe.status, 200);
  assert.equal(okProbe.json?.ok, true);
  assert.equal(okProbe.json?.probeResult?.reachable, true);
  assert.equal(okProbe.json?.probeResult?.statusCode, 200);
  assert.ok(okProbe.json?.probeResult?.latencyMs >= 1);
});

test('26. Energy UPS Shutdown Dry-Run verifies 5-step chain safely without poweroff & Restore-Drills status responds', async () => {
  const dryRun = await apiFetch('/api/energy-wol/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'ups_dry_run', batteryThresholdPct: 25, graceSeconds: 60 },
  });
  assert.equal(dryRun.status, 200);
  assert.equal(dryRun.json?.ok, true);
  assert.equal(dryRun.json?.dryRunReport?.dryRunOnly, true);
  assert.equal(dryRun.json?.dryRunReport?.actuallyPoweredOff, false);
  assert.equal(dryRun.json?.dryRunReport?.batteryThresholdPct, 25);
  assert.equal(dryRun.json?.dryRunReport?.steps?.length, 5);

  const drills = await apiFetch('/api/restore-drills/status', { token: adminToken });
  assert.equal(drills.status, 200);
  assert.equal(drills.json?.ok, true);
  assert.ok(Array.isArray(drills.json?.targets));
  assert.ok(Array.isArray(drills.json?.history));
});

test('27. Arch Maintenance Package Risk-Check enforces auth and returns structured risk classification', async () => {
  const unauth = await apiFetch('/api/maintenance-pilot/risk-check');
  assert.equal(unauth.status, 401);

  const res = await apiFetch('/api/maintenance-pilot/risk-check', { token: adminToken });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  assert.ok(['none', 'low', 'high', 'critical'].includes(res.json?.riskLevel));
  assert.equal(typeof res.json?.counts?.total, 'number');
  assert.equal(typeof res.json?.counts?.critical, 'number');
  assert.equal(typeof res.json?.counts?.high, 'number');
  assert.equal(typeof res.json?.counts?.low, 'number');
  assert.equal(typeof res.json?.rebootRequired, 'boolean');
  assert.ok(Array.isArray(res.json?.packages));
});

test('28. Live Client-Traffic Snapshot & Interactive IPS Blocklist enforce RBAC, anti-lockout & persistence', async () => {
  // Read-only traffic_snapshot allowed for authenticated non-root user
  const snap = await apiFetch('/api/firewall-live/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'traffic_snapshot' },
  });
  assert.equal(snap.status, 200);
  assert.equal(snap.json?.ok, true);
  assert.ok(Array.isArray(snap.json?.trafficSnapshot?.clients));
  assert.ok(Array.isArray(snap.json?.trafficSnapshot?.interfaces));

  // Mutating ban_ip strictly requires root RBAC
  const nonRootBan = await apiFetch('/api/firewall-live/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'ban_ip', ip: '198.51.100.77', reason: 'Test' },
  });
  assert.equal(nonRootBan.status, 403);
  assert.equal(nonRootBan.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // Anti-lockout strictly blocks loopback 127.0.0.1
  const selfBlock = await apiFetch('/api/firewall-live/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'ban_ip', ip: '127.0.0.1', reason: 'Self-lockout test' },
  });
  assert.equal(selfBlock.status, 400);
  assert.match(String(selfBlock.json?.error || ''), /Anti-Aussperr-Schutz/i);

  // Ban valid external documentation IP & verify persistence in firewall status
  const banOk = await apiFetch('/api/firewall-live/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'ban_ip', ip: '198.51.100.77', reason: 'Port-Scan Test', durationHours: 12 },
  });
  assert.equal(banOk.status, 200);
  assert.equal(banOk.json?.ok, true);
  assert.ok(
    (banOk.json?.status?.blockedIps || []).some((b) => b.ip === '198.51.100.77'),
    'Expected 198.51.100.77 in persisted IPS blocklist'
  );

  // Unban IP cleanly
  const unbanOk = await apiFetch('/api/firewall-live/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'unban_ip', ip: '198.51.100.77' },
  });
  assert.equal(unbanOk.status, 200);
  assert.equal(unbanOk.json?.ok, true);
  assert.ok(
    !(unbanOk.json?.status?.blockedIps || []).some((b) => b.ip === '198.51.100.77'),
    'Expected 198.51.100.77 to be removed from IPS blocklist'
  );
});

test('29. LAN & Pool Bottleneck Check enforces auth and returns 1G/2.5G/10G verdict report', async () => {
  const unauth = await apiFetch('/api/storage-bench/action', {
    method: 'POST',
    body: { action: 'lan_bottleneck_check' },
  });
  assert.equal(unauth.status, 401);

  const res = await apiFetch('/api/storage-bench/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'lan_bottleneck_check' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json?.ok, true);
  const report = res.json?.bottleneckReport;
  assert.ok(report, 'Expected bottleneckReport in lan_bottleneck_check response');
  assert.ok(['network', 'storage', 'balanced'].includes(report.bottleneck));
  assert.ok(typeof report.maxLinkMbps === 'number' && report.maxLinkMbps > 0);
  assert.ok(typeof report.theoreticalLanMbPerSec === 'number' && report.theoreticalLanMbPerSec > 0);
  assert.ok(Array.isArray(report.nicLinks));
  assert.ok(Array.isArray(report.targets) && report.targets.length === 3);
  assert.ok(Array.isArray(report.recommendations) && report.recommendations.length >= 1);
});

test('30. ZFS Offsite 3-2-1 Replication enforces root RBAC and persists bandwidth schedule & quiet window', async () => {
  const nonRootSave = await apiFetch('/api/zfs-offsite/action', {
    method: 'POST',
    token: nonRootToken,
    body: {
      action: 'save_job',
      label: 'Test Offsite',
      sourceDataset: 'tank/fotos',
      remoteUser: 'zfsrepl',
      remoteHost: '10.66.66.20',
      remotePort: 22,
      remoteDataset: 'backup/fotos',
      bandwidthLimitMbps: 120,
      schedulePreset: 'nightly',
      quietWindow: '22:00-06:00',
      compressionMode: 'zstd',
    },
  });
  assert.equal(nonRootSave.status, 403);
  assert.equal(nonRootSave.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const saveOk = await apiFetch('/api/zfs-offsite/action', {
    method: 'POST',
    token: adminToken,
    body: {
      action: 'save_job',
      label: 'Norda Korvo 3-2-1 Sync',
      sourceDataset: 'tank/fotos',
      remoteUser: 'zfsrepl',
      remoteHost: '10.66.66.20',
      remotePort: 22,
      remoteDataset: 'backup/fotos',
      bandwidthLimitMbps: 120,
      schedulePreset: 'nightly',
      quietWindow: '22:00-06:00',
      compressionMode: 'zstd',
    },
  });
  assert.equal(saveOk.status, 200);
  assert.equal(saveOk.json?.ok, true);
  const savedJob = saveOk.json?.job;
  assert.ok(savedJob && savedJob.id, 'Expected saved ZFS offsite job');
  assert.equal(savedJob.bandwidthLimitMbps, 120);
  assert.equal(savedJob.schedulePreset, 'nightly');
  assert.equal(savedJob.quietWindow, '22:00-06:00');
  assert.equal(savedJob.compressionMode, 'zstd');

  const delOk = await apiFetch('/api/zfs-offsite/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'delete_job', id: savedJob.id },
  });
  assert.equal(delOk.status, 200);
  assert.ok(!(delOk.json?.status?.jobs || []).some((j) => j.id === savedJob.id));
});

test('31. v2.99.0 USB Cold-Backup Vault RBAC, LUKS/Auto-Plug metadata & SHA-256 receipt_summary', async () => {
  const unauth = await apiFetch('/api/usb-cold-vault/status');
  assert.equal(unauth.status, 401);

  const statusRes = await apiFetch('/api/usb-cold-vault/status', { token: nonRootToken });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.json?.ok, true);

  const nonRootSave = await apiFetch('/api/usb-cold-vault/action', {
    method: 'POST',
    token: nonRootToken,
    body: {
      action: 'save_job',
      label: 'Polusa Garolo Tresor',
      sourcePath: '/srv/fotos',
      targetUuid: '8B4E-92F1-4A10-C8D2',
      luksEncrypted: true,
      autoTriggerOnPlug: true,
    },
  });
  assert.equal(nonRootSave.status, 403);
  assert.equal(nonRootSave.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const saveOk = await apiFetch('/api/usb-cold-vault/action', {
    method: 'POST',
    token: adminToken,
    body: {
      action: 'save_job',
      label: 'Polusa Garolo Tresor',
      sourcePath: '/srv/fotos',
      targetUuid: '8B4E-92F1-4A10-C8D2',
      verifyChecksum: true,
      autoUnmount: true,
      luksEncrypted: true,
      autoTriggerOnPlug: true,
      retentionLabel: 'Offsite Tresor A',
    },
  });
  assert.equal(saveOk.status, 200);
  assert.equal(saveOk.json?.ok, true);
  const created = (saveOk.json?.status?.jobs || []).find((j) => j.label === 'Polusa Garolo Tresor');
  assert.ok(created && created.id, 'Expected persisted USB Cold Vault job');
  assert.equal(created.luksEncrypted, true);
  assert.equal(created.autoTriggerOnPlug, true);
  assert.equal(created.retentionLabel, 'Offsite Tresor A');

  // Read-only receipt_summary works for non-root authenticated users and returns a 64-char SHA-256 digest
  const receiptRes = await apiFetch('/api/usb-cold-vault/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'receipt_summary' },
  });
  assert.equal(receiptRes.status, 200);
  assert.equal(receiptRes.json?.ok, true);
  assert.match(receiptRes.json?.receiptSummary?.receiptId || '', /^ARCTIS-USB-[A-F0-9]{10}$/);
  assert.match(receiptRes.json?.receiptSummary?.latestReceiptHash || '', /^[a-f0-9]{64}$/);

  const delRes = await apiFetch('/api/usb-cold-vault/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'delete_job', id: created.id },
  });
  assert.equal(delRes.status, 200);
  assert.ok(!(delRes.json?.status?.jobs || []).some((j) => j.id === created.id));
});

test('32. v3.0.0 Docker Backup Vault manifest_summary allows non-root read-only SHA-256 export & enforces root RBAC on create_backup', async () => {
  const unauth = await apiFetch('/api/docker-backup/status');
  assert.equal(unauth.status, 401);

  const manifestRes = await apiFetch('/api/docker-backup/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'manifest_summary' },
  });
  assert.equal(manifestRes.status, 200);
  assert.equal(manifestRes.json?.ok, true);
  assert.match(manifestRes.json?.manifestSummary?.manifestId || '', /^ARCTIS-DOCKBAK-\d{8}-[A-F0-9]{8}$/);
  assert.match(manifestRes.json?.manifestSummary?.sha256Digest || '', /^[a-f0-9]{64}$/);
  assert.equal(typeof manifestRes.json?.manifestSummary?.backupCount, 'number');

  const nonRootCreate = await apiFetch('/api/docker-backup/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'create_backup', containerName: 'immich_server' },
  });
  assert.equal(nonRootCreate.status, 403);
  assert.equal(nonRootCreate.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('33. v3.0.0 Local LAN-HTTPS-CA trust_guide returns OS client trust commands & enforces root RBAC on issue_leaf', async () => {
  const unauth = await apiFetch('/api/local-ca/status');
  assert.equal(unauth.status, 401);

  const trustRes = await apiFetch('/api/local-ca/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'trust_guide' },
  });
  assert.equal(trustRes.status, 200);
  assert.equal(trustRes.json?.ok, true);
  assert.match(trustRes.json?.trustGuide?.commands?.windowsPowerShell || '', /certutil -addstore/);
  assert.match(trustRes.json?.trustGuide?.commands?.macosTerminal || '', /security add-trusted-cert/);
  assert.match(trustRes.json?.trustGuide?.commands?.archLinux || '', /trust anchor --store/);

  const nonRootIssue = await apiFetch('/api/local-ca/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'issue_leaf', domains: ['*.nas.local', 'nas.local'] },
  });
  assert.equal(nonRootIssue.status, 403);
  assert.equal(nonRootIssue.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('34. v3.1.0 SMART & NVMe Wear Guard health_report allows non-root SHA-256 export & enforces root RBAC on save_schedule', async () => {
  const unauth = await apiFetch('/api/smart-wear/status');
  assert.equal(unauth.status, 401);

  const reportRes = await apiFetch('/api/smart-wear/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'health_report' },
  });
  assert.equal(reportRes.status, 200);
  assert.equal(reportRes.json?.ok, true);
  assert.match(reportRes.json?.healthReport?.reportId || '', /^SMART-RPT-[A-Z0-9]+$/);
  assert.match(reportRes.json?.healthReport?.sha256Digest || '', /^[a-f0-9]{64}$/);
  assert.equal(reportRes.json?.healthReport?.version, '3.24.0');
  assert.equal(reportRes.json?.healthReport?.codename, 'Glacia Kalcario');
  assert.ok(Array.isArray(reportRes.json?.healthReport?.disks));

  const nonRootSched = await apiFetch('/api/smart-wear/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'save_schedule', enabled: true, shortCadence: 'weekly', longCadence: 'monthly' },
  });
  assert.equal(nonRootSched.status, 403);
  assert.equal(nonRootSched.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('35. v3.1.0 SSH-Bastion audit_report allows non-root SHA-256 export & enforces root RBAC on harden_ssh_dropin', async () => {
  const unauth = await apiFetch('/api/ssh-bastion/status');
  assert.equal(unauth.status, 401);

  const reportRes = await apiFetch('/api/ssh-bastion/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'audit_report' },
  });
  assert.equal(reportRes.status, 200);
  assert.equal(reportRes.json?.ok, true);
  assert.match(reportRes.json?.auditReport?.reportId || '', /^SSH-AUDIT-[A-Z0-9]+$/);
  assert.match(reportRes.json?.auditReport?.sha256Digest || '', /^[a-f0-9]{64}$/);
  assert.equal(typeof reportRes.json?.auditReport?.auditScore, 'number');
  assert.equal(reportRes.json?.auditReport?.version, '3.24.0');
  assert.equal(reportRes.json?.auditReport?.codename, 'Glacia Kalcario');

  const nonRootHarden = await apiFetch('/api/ssh-bastion/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'harden_ssh_dropin', enable: true },
  });
  assert.equal(nonRootHarden.status, 403);
  assert.equal(nonRootHarden.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('36. v3.2.0 Live I/O Detective io_report allows non-root SHA-256 export & enforces root RBAC on close_smb_pid', async () => {
  const unauth = await apiFetch('/api/io-detective/status');
  assert.equal(unauth.status, 401);

  const reportRes = await apiFetch('/api/io-detective/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'io_report' },
  });
  assert.equal(reportRes.status, 200);
  assert.equal(reportRes.json?.ok, true);
  assert.match(reportRes.json?.ioReport?.reportId || '', /^io-[a-z0-9]+$/);
  assert.match(reportRes.json?.ioReport?.sha256Digest || '', /^[a-f0-9]{64}$/);
  assert.equal(reportRes.json?.ioReport?.version, '3.24.0');
  assert.equal(reportRes.json?.ioReport?.codename, 'Glacia Kalcario');
  assert.equal(typeof reportRes.json?.ioReport?.smbSessionCount, 'number');

  const nonRootKill = await apiFetch('/api/io-detective/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'close_smb_pid', pid: 999999 },
  });
  assert.equal(nonRootKill.status, 403);
  assert.equal(nonRootKill.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('37. v3.2.0 Live WebGUI Updater integrity_check allows non-root SHA-256 check & enforces root RBAC on rollback', async () => {
  const unauth = await apiFetch('/api/webui-updater/status');
  assert.equal(unauth.status, 401);

  const chkRes = await apiFetch('/api/webui-updater/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'integrity_check' },
  });
  assert.equal(chkRes.status, 200);
  assert.equal(chkRes.json?.ok, true);
  assert.match(chkRes.json?.integrityReport?.checkId || '', /^webui-chk-[a-z0-9]+$/);
  assert.match(chkRes.json?.integrityReport?.sha256Digest || '', /^[a-f0-9]{64}$/);
  assert.equal(chkRes.json?.integrityReport?.activeVersion, '3.24.0');
  assert.equal(chkRes.json?.integrityReport?.activeCodename, 'Glacia Kalcario');

  const nonRootRollback = await apiFetch('/api/webui-updater/action', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'rollback', id: 'rollback-v3.1.0-test.tar.gz' },
  });
  assert.equal(nonRootRollback.status, 403);
  assert.equal(nonRootRollback.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('38. v3.3.0 Hardware Audit hardware_report allows non-root SHA-256 export & Enclosure LED enforces root RBAC', async () => {
  const unauth = await apiFetch('/api/hardware-audit/status');
  assert.equal(unauth.status, 401);

  const rptRes = await apiFetch('/api/hardware-audit/bundle', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'hardware_report', redactIps: true },
  });
  assert.equal(rptRes.status, 200);
  assert.equal(rptRes.json?.ok, true);
  assert.match(rptRes.json?.hardwareReport?.reportId || '', /^HWAUDIT-\d{8}-[A-F0-9]{6}$/);
  assert.match(rptRes.json?.hardwareReport?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.equal(rptRes.json?.hardwareReport?.version, '3.24.0');
  assert.equal(rptRes.json?.hardwareReport?.codename, 'Glacia Kalcario');
  assert.match(rptRes.json?.hardwareReport?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const nonRootLed = await apiFetch('/api/enclosure-bmc/led', {
    method: 'POST',
    token: nonRootToken,
    body: { devicePath: '/dev/sda', ledState: 'locate' },
  });
  assert.equal(nonRootLed.status, 403);
  assert.equal(nonRootLed.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('39. v3.3.0 Bit-Rot Guard integrity_report allows non-root SHA-256 export & enforces root RBAC on seal/repair', async () => {
  const unauth = await apiFetch('/api/bitrot-guard/status');
  assert.equal(unauth.status, 401);

  const rptRes = await apiFetch('/api/bitrot-guard/scan', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'integrity_report' },
  });
  assert.equal(rptRes.status, 200);
  assert.equal(rptRes.json?.ok, true);
  assert.match(rptRes.json?.integrityReport?.reportId || '', /^BITROT-\d{8}-[A-F0-9]{6}$/);
  assert.match(rptRes.json?.integrityReport?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.equal(rptRes.json?.integrityReport?.version, '3.24.0');
  assert.equal(rptRes.json?.integrityReport?.codename, 'Glacia Kalcario');
  assert.match(rptRes.json?.integrityReport?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const nonRootSeal = await apiFetch('/api/bitrot-guard/scan', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'seal' },
  });
  assert.equal(nonRootSeal.status, 403);
  assert.equal(nonRootSeal.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const nonRootRepair = await apiFetch('/api/bitrot-guard/scan', {
    method: 'POST',
    token: nonRootToken,
    body: { action: 'repair' },
  });
  assert.equal(nonRootRepair.status, 403);
  assert.equal(nonRootRepair.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('40. v2.99.0 Zero-Trust active session inventory & revoke-others RBAC without token leakage', async () => {
  const unauth = await apiFetch('/api/hardware-2fa/sessions');
  assert.equal(unauth.status, 401);

  const listRes = await apiFetch('/api/hardware-2fa/sessions', { token: adminToken });
  assert.equal(listRes.status, 200);
  assert.equal(listRes.json?.ok, true);
  assert.ok(Array.isArray(listRes.json?.sessions) && listRes.json.sessions.length >= 2);
  assert.ok(listRes.json.sessions.some((s) => s.isCurrent === true));
  // Ensure raw bearer tokens are NEVER exposed in the API payload
  const rawPayload = JSON.stringify(listRes.json);
  assert.ok(!rawPayload.includes(adminToken), 'Admin bearer token must never be leaked');
  assert.ok(!rawPayload.includes(nonRootToken), 'Non-root bearer token must never be leaked');

  // Non-root cannot revoke other sessions
  const nonRootRevoke = await apiFetch('/api/hardware-2fa/sessions/revoke-others', {
    method: 'POST',
    token: nonRootToken,
    body: {},
  });
  assert.equal(nonRootRevoke.status, 403);
  assert.equal(nonRootRevoke.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // Root revokes all other sessions while keeping its own active
  const revokeOk = await apiFetch('/api/hardware-2fa/sessions/revoke-others', {
    method: 'POST',
    token: adminToken,
    body: {},
  });
  assert.equal(revokeOk.status, 200);
  assert.equal(revokeOk.json?.ok, true);
  assert.ok(revokeOk.json?.revokedCount >= 1);
  assert.equal(revokeOk.json?.remainingCount, 1);

  // Revoked non-root session must now get 401, while adminToken remains valid (200)
  const revokedCheck = await apiFetch('/api/hardware-2fa/sessions', { token: nonRootToken });
  assert.equal(revokedCheck.status, 401);
  const adminStillValid = await apiFetch('/api/hardware-2fa/sessions', { token: adminToken });
  assert.equal(adminStillValid.status, 200);
  assert.equal(adminStillValid.json?.sessions?.length, 1);
});

test('41. Default login performs root (sudo -i) elevation with the same password unless rootContext: false', async () => {
  // Login omitting rootContext & sudoPassword must default to rootContext: true using the same passcode
  const defaultRootLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: {
      passcode: 'TestPass#2026!',
    },
  });
  assert.equal(defaultRootLogin.status, 200, `Expected 200 on default login, got ${defaultRootLogin.status}: ${defaultRootLogin.text}`);
  assert.equal(defaultRootLogin.json?.ok, true);
  assert.equal(defaultRootLogin.json?.rootContext, true);
  assert.ok(typeof defaultRootLogin.json?.token === 'string' && defaultRootLogin.json.token.length >= 24);

  // Privileged action must succeed immediately with the default root token
  const privRes = await apiFetch('/api/jobs/action', {
    method: 'POST',
    token: defaultRootLogin.json.token,
    body: { action: 'clear_finished' },
  });
  assert.equal(privRes.status, 200);

  // Dropping rootContext via /api/auth/elevate and re-elevating using only passcode (same password)
  const dropRes = await apiFetch('/api/auth/elevate', {
    method: 'POST',
    token: defaultRootLogin.json.token,
    body: { rootContext: false },
  });
  assert.equal(dropRes.status, 200);
  assert.equal(dropRes.json?.rootContext, false);

  const reElevateRes = await apiFetch('/api/auth/elevate', {
    method: 'POST',
    token: defaultRootLogin.json.token,
    body: { rootContext: true, passcode: 'TestPass#2026!' },
  });
  assert.equal(reElevateRes.status, 200);
  assert.equal(reElevateRes.json?.rootContext, true);
});

test('42. v3.12.0 Glacia Mergulo: Desktop Circle Dock state sync & SHA-256 Evidence Vault persistence + root RBAC', async () => {
  const unauthDock = await apiFetch('/api/circle-dock/state');
  assert.equal(unauthDock.status, 401);
  const unauthVault = await apiFetch('/api/evidence-vault/list');
  assert.equal(unauthVault.status, 401);

  // Fresh non-root token for RBAC verification
  const stdLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { passcode: 'TestPass#2026!', rootContext: false },
  });
  assert.equal(stdLogin.status, 200);
  const stdToken = stdLogin.json.token;

  // Circle Dock GET & POST state persistence
  const dockGet = await apiFetch('/api/circle-dock/state', { token: stdToken });
  assert.equal(dockGet.status, 200);
  assert.equal(dockGet.json?.ok, true);
  assert.equal(dockGet.json?.version, '3.24.0');
  assert.equal(dockGet.json?.codename, 'Glacia Kalcario');

  const dockSave = await apiFetch('/api/circle-dock/state', {
    method: 'POST',
    token: stdToken,
    body: {
      mode: 'recent',
      xPct: 68,
      yPct: 48,
      rotationDeg: 72,
      visible: true,
      collapsed: false,
      favoriteIds: ['fav-sre-command-center', 'fav-storage'],
      recentItems: [
        {
          id: 'nav-storage',
          label: 'Speicher & Pools',
          section: 'storage',
          visitedAt: '2026-12-24T10:00:00.000Z',
          hits: 5,
        },
      ],
    },
  });
  assert.equal(dockSave.status, 200);
  assert.equal(dockSave.json?.state?.mode, 'recent');
  assert.equal(dockSave.json?.state?.rotationDeg, 72);
  assert.equal(dockSave.json?.state?.xPct, 68);

  const dockReload = await apiFetch('/api/circle-dock/state', { token: stdToken });
  assert.equal(dockReload.status, 200);
  assert.equal(dockReload.json?.state?.rotationDeg, 72);

  // Evidence Vault record, verify, export_bundle & root-only delete
  const recRes = await apiFetch('/api/evidence-vault/action', {
    method: 'POST',
    token: stdToken,
    body: {
      action: 'record',
      kind: 'sla-ledger',
      title: 'SLA-Prüfbericht 30T',
      filename: 'arctisos-sla-30d.txt',
      summary: '99.98% Verfügbarkeit',
      contentText: 'ArctisOS NAS v3.12.0 (Glacia Mergulo) SLA-Nachweis OK',
    },
  });
  assert.equal(recRes.status, 200);
  assert.equal(recRes.json?.ok, true);
  assert.match(recRes.json?.entry?.sha256 || '', /^[a-f0-9]{64}$/);
  const recId = recRes.json.entry.id;

  const verifyRes = await apiFetch('/api/evidence-vault/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'verify', id: recId },
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.json?.verified, true);

  const bundleRes = await apiFetch('/api/evidence-vault/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'export_bundle' },
  });
  assert.equal(bundleRes.status, 200);
  assert.match(bundleRes.json?.sha256 || '', /^[a-f0-9]{64}$/);

  const nonRootDel = await apiFetch('/api/evidence-vault/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'delete', id: recId },
  });
  assert.equal(nonRootDel.status, 403);
  assert.equal(nonRootDel.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const rootDel = await apiFetch('/api/evidence-vault/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'delete', id: recId },
  });
  assert.equal(rootDel.status, 200);
  assert.equal(rootDel.json?.ok, true);
});

test('43. v3.12.0 Real Arch-Host APIs for DR-Simulator, /etc/arctisos Diff & Fleet Compliance Drift + root RBAC', async () => {
  const stdLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { passcode: 'TestPass#2026!', rootContext: false },
  });
  assert.equal(stdLogin.status, 200);
  const stdToken = stdLogin.json.token;

  // 1. DR-Simulator status & SHA-256 report + root RBAC
  const drStatus = await apiFetch('/api/dr-simulator/status', { token: stdToken });
  assert.equal(drStatus.status, 200);
  assert.equal(drStatus.json?.version, '3.24.0');
  assert.equal(drStatus.json?.codename, 'Glacia Kalcario');

  const drReport = await apiFetch('/api/dr-simulator/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'dr_report', scenarioId: 'boot-nvme-loss' },
  });
  assert.equal(drReport.status, 200);
  assert.match(drReport.json?.sha256 || '', /^[a-f0-9]{64}$/);

  const drNonRootMut = await apiFetch('/api/dr-simulator/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'snapshot_dr_manifest' },
  });
  assert.equal(drNonRootMut.status, 403);
  assert.equal(drNonRootMut.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 2. /etc/arctisos Config Diff status, dry_run_validate + root RBAC on create_snapshot
  const etcStatus = await apiFetch('/api/etc-config-diff/status', { token: stdToken });
  assert.equal(etcStatus.status, 200);
  assert.match(etcStatus.json?.liveSha256 || '', /^[a-f0-9]{64}$/);

  const etcDry = await apiFetch('/api/etc-config-diff/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'dry_run_validate' },
  });
  assert.equal(etcDry.status, 200);
  assert.equal(etcDry.json?.ok, true);

  const etcNonRootSnap = await apiFetch('/api/etc-config-diff/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'create_snapshot', label: 'Non-Root Versuch' },
  });
  assert.equal(etcNonRootSnap.status, 403);
  assert.equal(etcNonRootSnap.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const etcRootSnap = await apiFetch('/api/etc-config-diff/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'create_snapshot', label: 'Root-Pre-Upgrade-v312' },
  });
  assert.equal(etcRootSnap.status, 200);
  assert.match(etcRootSnap.json?.snapshot?.sha256 || '', /^[a-f0-9]{64}$/);

  // 3. Fleet Compliance status, fleet_report + root RBAC on register_peer
  const fleetStatus = await apiFetch('/api/fleet-compliance/status?baseline=studio-production', {
    token: stdToken,
  });
  assert.equal(fleetStatus.status, 200);
  assert.ok(Array.isArray(fleetStatus.json?.nodes) && fleetStatus.json.nodes.length >= 1);

  const fleetRpt = await apiFetch('/api/fleet-compliance/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'fleet_report', baselineId: 'studio-production' },
  });
  assert.equal(fleetRpt.status, 200);
  assert.match(fleetRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);

  const fleetNonRootPeer = await apiFetch('/api/fleet-compliance/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'register_peer', hostname: 'arctis-branch-09', endpoint: '10.66.66.99:3000' },
  });
  assert.equal(fleetNonRootPeer.status, 403);
  assert.equal(fleetNonRootPeer.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('44. v3.13.0 Norda Arenario: Circle Dock 2.0 HUD/Stacks/Glass state persistence & v3.13 Evidence Vault kinds', async () => {
  const stdLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { passcode: 'TestPass#2026!', rootContext: false },
  });
  assert.equal(stdLogin.status, 200);
  const stdToken = stdLogin.json.token;

  const saveRes = await apiFetch('/api/circle-dock/state', {
    method: 'POST',
    token: stdToken,
    body: {
      mode: 'stacks',
      hudEnabled: true,
      glassPreset: 'obsidian',
      activeSubRingId: 'stack-security',
      xPct: 76,
      yPct: 52,
      rotationDeg: 108,
      visible: true,
      collapsed: false,
      favoriteIds: ['fav-dataset-tree', 'fav-pacman-cve', 'fav-net-composer'],
    },
  });
  assert.equal(saveRes.status, 200);
  assert.equal(saveRes.json?.ok, true);
  assert.equal(saveRes.json?.state?.mode, 'stacks');
  assert.equal(saveRes.json?.state?.hudEnabled, true);
  assert.equal(saveRes.json?.state?.glassPreset, 'obsidian');
  assert.equal(saveRes.json?.state?.activeSubRingId, 'stack-security');

  const getRes = await apiFetch('/api/circle-dock/state', { token: stdToken });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.json?.version, '3.24.0');
  assert.equal(getRes.json?.codename, 'Glacia Kalcario');
  assert.equal(getRes.json?.state?.glassPreset, 'obsidian');
  assert.equal(getRes.json?.state?.activeSubRingId, 'stack-security');

  // Record a v3.13.0 dataset-tree evidence entry
  const evRes = await apiFetch('/api/evidence-vault/action', {
    method: 'POST',
    token: stdToken,
    body: {
      action: 'record',
      kind: 'dataset-tree',
      title: 'ZFS/Btrfs Dataset-Baum v3.13.0',
      filename: 'arctisos-dataset-tree.txt',
      summary: 'Dataset-Baum & Snapshot-Zeitstrahl verifiziert',
      contentText: 'ArctisOS NAS v3.13.0 (Norda Arenario) Dataset-Baum OK',
    },
  });
  assert.equal(evRes.status, 200);
  assert.equal(evRes.json?.entry?.kind, 'dataset-tree');
  assert.match(evRes.json?.entry?.sha256 || '', /^[a-f0-9]{64}$/);
});

test('45. v3.13.0 Real Arch-Host APIs for Dataset Tree, Pacman CVE Radar & WireGuard/nftables Composer + root RBAC', async () => {
  // 1. Unauthenticated access must be rejected (401)
  assert.equal((await apiFetch('/api/dataset-tree/status')).status, 401);
  assert.equal((await apiFetch('/api/pacman-cve/status')).status, 401);
  assert.equal((await apiFetch('/api/net-composer/status')).status, 401);

  const stdLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { passcode: 'TestPass#2026!', rootContext: false },
  });
  assert.equal(stdLogin.status, 200);
  const stdToken = stdLogin.json.token;

  // 2. Dataset Tree status, SHA-256 report + root RBAC on snapshot_dataset
  const dsStatus = await apiFetch('/api/dataset-tree/status', { token: stdToken });
  assert.equal(dsStatus.status, 200);
  assert.equal(dsStatus.json?.version, '3.24.0');
  assert.equal(dsStatus.json?.codename, 'Glacia Kalcario');
  assert.ok(Array.isArray(dsStatus.json?.datasets));

  const dsReport = await apiFetch('/api/dataset-tree/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'dataset_report' },
  });
  assert.equal(dsReport.status, 200);
  assert.match(dsReport.json?.sha256 || '', /^[a-f0-9]{64}$/);

  const dsNonRootSnap = await apiFetch('/api/dataset-tree/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'snapshot_dataset', datasetName: 'tank/media', label: 'test-snap' },
  });
  assert.equal(dsNonRootSnap.status, 403);
  assert.equal(dsNonRootSnap.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 3. Pacman & CVE Radar status, SHA-256 report + root RBAC on pre_update_snapshot
  const cveStatus = await apiFetch('/api/pacman-cve/status', { token: stdToken });
  assert.equal(cveStatus.status, 200);
  assert.equal(cveStatus.json?.version, '3.24.0');
  assert.equal(cveStatus.json?.codename, 'Glacia Kalcario');
  assert.ok(Array.isArray(cveStatus.json?.packages));
  assert.ok(Array.isArray(cveStatus.json?.preUpdateSnapshots));

  const cveReport = await apiFetch('/api/pacman-cve/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'cve_report' },
  });
  assert.equal(cveReport.status, 200);
  assert.match(cveReport.json?.sha256 || '', /^[a-f0-9]{64}$/);

  const cveNonRootSnap = await apiFetch('/api/pacman-cve/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'pre_update_snapshot', label: 'pre-syu-test' },
  });
  assert.equal(cveNonRootSnap.status, 403);
  assert.equal(cveNonRootSnap.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 4. WireGuard & nftables Composer status, SHA-256 report + root RBAC on add_wg_peer & stage_nft_ruleset
  const netStatus = await apiFetch('/api/net-composer/status', { token: stdToken });
  assert.equal(netStatus.status, 200);
  assert.equal(netStatus.json?.version, '3.24.0');
  assert.equal(netStatus.json?.codename, 'Glacia Kalcario');
  assert.ok(Array.isArray(netStatus.json?.livePeers));
  assert.ok(Array.isArray(netStatus.json?.customPeers));

  const netReport = await apiFetch('/api/net-composer/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'composer_report' },
  });
  assert.equal(netReport.status, 200);
  assert.match(netReport.json?.sha256 || '', /^[a-f0-9]{64}$/);

  const netNonRootPeer = await apiFetch('/api/net-composer/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'add_wg_peer', peerName: 'iphone-admin', allowedIp: '10.66.66.42/32' },
  });
  assert.equal(netNonRootPeer.status, 403);
  assert.equal(netNonRootPeer.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const netNonRootStage = await apiFetch('/api/net-composer/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'stage_nft_ruleset', rulesetText: 'table inet arctis_filter { chain input { type filter hook input priority 0; policy drop; } }' },
  });
  assert.equal(netNonRootStage.status, 403);
  assert.equal(netNonRootStage.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('46. v3.14.0 Polusa Cepfo: Desktop Workspace Profiles state persistence & v3.14 Evidence Vault kinds', async () => {
  assert.equal((await apiFetch('/api/workspace-profiles/state')).status, 401);

  const login = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { passcode: 'TestPass#2026!', rootContext: false },
  });
  assert.equal(login.status, 200);
  const token = login.json.token;

  const postWs = await apiFetch('/api/workspace-profiles/state', {
    method: 'POST',
    token,
    body: {
      activeProfileId: 'ws-custom-test',
      profiles: [
        {
          id: 'ws-custom-test',
          name: 'Storage & Syncoid',
          description: 'Custom Split Layout',
          primarySection: 'storage',
          splitSection: 'snapshots',
          splitRatio: '60-40',
          dockMode: 'stacks',
          dockSubRingId: 'stack-storage',
          dockGlassPreset: 'obsidian',
          dockHudEnabled: true,
        },
      ],
    },
  });
  assert.equal(postWs.status, 200);
  assert.equal(postWs.json?.version, '3.24.0');
  assert.equal(postWs.json?.codename, 'Glacia Kalcario');
  assert.equal(postWs.json?.activeProfileId, 'ws-custom-test');

  const getWs = await apiFetch('/api/workspace-profiles/state', { token });
  assert.equal(getWs.status, 200);
  assert.equal(getWs.json?.activeProfileId, 'ws-custom-test');
  assert.equal(getWs.json?.profiles?.[0]?.name, 'Storage & Syncoid');

  // Record a v3.14.0 zfs-replication evidence entry
  const evRes = await apiFetch('/api/evidence-vault/action', {
    method: 'POST',
    token,
    body: {
      action: 'record',
      kind: 'zfs-replication',
      title: 'ZFS-Replikation v3.14.0',
      filename: 'arctisos-zfs-replication-test.txt',
      summary: '2 aktive Jobs · Syncoid',
      contentText: 'ArctisOS NAS v3.14.0 (Polusa Cepfo) ZFS-Replikation OK',
    },
  });
  assert.equal(evRes.status, 200);
  assert.equal(evRes.json?.record?.kind, 'zfs-replication');
});

test('47. v3.14.0 Real Arch-Host APIs for ZFS Replication, Compose Studio, Backup Drill, Thermal/UPS & Rule Engine + root RBAC', async () => {
  // 1. Unauthenticated access must be rejected (401)
  assert.equal((await apiFetch('/api/zfs-replication/status')).status, 401);
  assert.equal((await apiFetch('/api/compose-studio/status')).status, 401);
  assert.equal((await apiFetch('/api/backup-drill/status')).status, 401);
  assert.equal((await apiFetch('/api/thermal-ups/status')).status, 401);
  assert.equal((await apiFetch('/api/rule-engine/status')).status, 401);

  const stdLogin = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: { passcode: 'TestPass#2026!', rootContext: false },
  });
  assert.equal(stdLogin.status, 200);
  const stdToken = stdLogin.json.token;
  nonRootToken = stdToken;

  // 2. ZFS Replication
  const replStatus = await apiFetch('/api/zfs-replication/status', { token: stdToken });
  assert.equal(replStatus.status, 200);
  assert.equal(replStatus.json?.version, '3.24.0');
  assert.equal(replStatus.json?.codename, 'Glacia Kalcario');
  assert.ok(Array.isArray(replStatus.json?.jobs));
  const replRpt = await apiFetch('/api/zfs-replication/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'sync_report' },
  });
  assert.equal(replRpt.status, 200);
  assert.match(replRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const replDeny = await apiFetch('/api/zfs-replication/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'trigger_sync', sourceDataset: 'tank/finanzen', targetSpec: 'zfs-sync@offsite:backup/finanzen' },
  });
  assert.equal(replDeny.status, 403);
  assert.equal(replDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 3. Docker Compose Studio
  const compStatus = await apiFetch('/api/compose-studio/status', { token: stdToken });
  assert.equal(compStatus.status, 200);
  assert.ok(Array.isArray(compStatus.json?.revisions));
  const compRpt = await apiFetch('/api/compose-studio/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'compose_report' },
  });
  assert.equal(compRpt.status, 200);
  assert.match(compRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const compDeny = await apiFetch('/api/compose-studio/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'rollback_stack', stackName: 'media-hub', targetRevision: 'rev-1' },
  });
  assert.equal(compDeny.status, 403);
  assert.equal(compDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 4. Backup Restore Drill
  const drillStatus = await apiFetch('/api/backup-drill/status', { token: stdToken });
  assert.equal(drillStatus.status, 200);
  assert.ok(Array.isArray(drillStatus.json?.drills));
  const drillRpt = await apiFetch('/api/backup-drill/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'drill_report' },
  });
  assert.equal(drillRpt.status, 200);
  assert.match(drillRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const drillDeny = await apiFetch('/api/backup-drill/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'run_drill', engine: 'zfs-clone', sourceLabel: 'tank/finanzen@latest' },
  });
  assert.equal(drillDeny.status, 403);
  assert.equal(drillDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 5. Thermal & UPS Guard
  const thStatus = await apiFetch('/api/thermal-ups/status', { token: stdToken });
  assert.equal(thStatus.status, 200);
  assert.ok(Array.isArray(thStatus.json?.fanCurve?.points));
  const thRpt = await apiFetch('/api/thermal-ups/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'thermal_report' },
  });
  assert.equal(thRpt.status, 200);
  assert.match(thRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const thDeny = await apiFetch('/api/thermal-ups/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_ups_policy', shutdownBatteryPct: 25, shutdownRuntimeMin: 6 },
  });
  assert.equal(thDeny.status, 403);
  assert.equal(thDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 6. If-Then Rule Engine
  const ruleStatus = await apiFetch('/api/rule-engine/status', { token: stdToken });
  assert.equal(ruleStatus.status, 200);
  assert.ok(Array.isArray(ruleStatus.json?.rules));
  const ruleDry = await apiFetch('/api/rule-engine/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'dry_run', ruleName: 'Pool-Guard', matched: false },
  });
  assert.equal(ruleDry.status, 200);
  const ruleDeny = await apiFetch('/api/rule-engine/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'execute_rule', ruleId: 'rule-pool-guard', ruleName: 'Pool-Guard' },
  });
  assert.equal(ruleDeny.status, 403);
  assert.equal(ruleDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('48. v3.15.0 Arktika Harlekeno: Desktop Glass Widgets state persistence & v3.15 Evidence Vault kinds', async () => {
  // Unauthenticated access MUST be rejected
  const unauth = await apiFetch('/api/desktop-widgets/state');
  assert.equal(unauth.status, 401);

  const getInitial = await apiFetch('/api/desktop-widgets/state', { token: adminToken });
  assert.equal(getInitial.status, 200);
  assert.equal(getInitial.json?.version, '3.24.0');
  assert.equal(getInitial.json?.codename, 'Glacia Kalcario');

  const postWidgets = await apiFetch('/api/desktop-widgets/state', {
    method: 'POST',
    token: adminToken,
    body: {
      enabled: true,
      glassPreset: 'crystal',
      pinnedSplitTabs: ['dashboard', 'storage', 'docker', 'network'],
      widgets: [
        { id: 'storage-health', xPct: 5, yPct: 12, visible: true, compact: false },
        { id: 'power-thermals', xPct: 5, yPct: 38, visible: true, compact: true },
      ],
    },
  });
  assert.equal(postWidgets.status, 200);
  assert.equal(postWidgets.json?.glassPreset, 'crystal');
  assert.equal(postWidgets.json?.pinnedSplitTabs?.length, 4);
  assert.equal(postWidgets.json?.widgets?.length, 2);

  // Record a v3.15.0 proxy-acme evidence entry
  const evRes = await apiFetch('/api/evidence-vault/action', {
    method: 'POST',
    token: adminToken,
    body: {
      action: 'record',
      kind: 'proxy-acme',
      title: 'Reverse-Proxy & ACME Audit v3.15.0',
      filename: 'proxy-acme-v315.txt',
      summary: '4 Routen geprüft',
      contentText: 'ArctisOS NAS v3.15.0 (Arktika Harlekeno) Reverse-Proxy OK',
    },
  });
  assert.equal(evRes.status, 200);
  assert.equal(evRes.json?.record?.kind, 'proxy-acme');
});

test('49. v3.15.0 Real Arch-Host APIs for Reverse Proxy/ACME, SMB/NFSv4/S3, RBAC/SFTP, Boot/Journald & Power/Burn-In + root RBAC', async () => {
  // Reuse non-root standard session from Test 47 to verify 403 ROOT_CONTEXT_REQUIRED without hitting login rate limit
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. Reverse Proxy & ACME-TLS
  const prxStatus = await apiFetch('/api/proxy-acme/status', { token: stdToken });
  assert.equal(prxStatus.status, 200);
  assert.equal(prxStatus.json?.version, '3.24.0');
  assert.equal(prxStatus.json?.codename, 'Glacia Kalcario');
  const prxRpt = await apiFetch('/api/proxy-acme/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'proxy_report' },
  });
  assert.equal(prxRpt.status, 200);
  assert.match(prxRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const prxDeny = await apiFetch('/api/proxy-acme/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_route', domain: 'app.lan.local', upstream: '127.0.0.1:8080', scope: 'lan' },
  });
  assert.equal(prxDeny.status, 403);
  assert.equal(prxDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // Port-3000 WAN guard (must reject even as admin)
  const port3000Wan = await apiFetch('/api/proxy-acme/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_route', domain: 'bad.example.com', upstream: '127.0.0.1:3000', scope: 'wan-rate-limited' },
  });
  assert.equal(port3000Wan.status, 400);

  // 2. SMB, NFSv4-ACL & S3 Storage
  const s3Status = await apiFetch('/api/protocol-s3/status', { token: stdToken });
  assert.equal(s3Status.status, 200);
  const s3Rpt = await apiFetch('/api/protocol-s3/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'protocol_report' },
  });
  assert.equal(s3Rpt.status, 200);
  assert.match(s3Rpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const s3Deny = await apiFetch('/api/protocol-s3/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'create_bucket', bucketName: 'audit-worm', quotaGb: 500, objectLock: true },
  });
  assert.equal(s3Deny.status, 403);
  assert.equal(s3Deny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 3. Multi-User RBAC, Time-Bound Shares & SFTP Chroot
  const rbacStatus = await apiFetch('/api/rbac-sftp/status', { token: stdToken });
  assert.equal(rbacStatus.status, 200);
  const rbacRpt = await apiFetch('/api/rbac-sftp/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'rbac_report' },
  });
  assert.equal(rbacRpt.status, 200);
  assert.match(rbacRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const rbacDeny = await apiFetch('/api/rbac-sftp/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_role_member', username: 'ops1', role: 'operator', quotaGb: 500 },
  });
  assert.equal(rbacDeny.status, 403);
  assert.equal(rbacDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 4. Systemd Boot Analyzer & Live Journald Correlator
  const bootStatus = await apiFetch('/api/boot-journal/status', { token: stdToken });
  assert.equal(bootStatus.status, 200);
  const bootQuery = await apiFetch('/api/boot-journal/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'query_journal', priority: 'warning' },
  });
  assert.equal(bootQuery.status, 200);
  const bootDeny = await apiFetch('/api/boot-journal/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'restart_unit', unit: 'smbd.service' },
  });
  assert.equal(bootDeny.status, 403);
  assert.equal(bootDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  // 5. Energy, Power Cost & SMART Burn-In Lab
  const pwrStatus = await apiFetch('/api/power-burnin/status', { token: stdToken });
  assert.equal(pwrStatus.status, 200);
  const pwrRpt = await apiFetch('/api/power-burnin/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'power_report' },
  });
  assert.equal(pwrRpt.status, 200);
  assert.match(pwrRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const pwrDeny = await apiFetch('/api/power-burnin/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'start_burnin', device: '/dev/sda', mode: 'smart-extended' },
  });
  assert.equal(pwrDeny.status, 403);
  assert.equal(pwrDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
});

test('50. v3.16.0 Glacia Hematopo: Unauthenticated 401 checks & new Evidence Vault kinds', async () => {
  for (const route of [
    '/api/selfhosted-catalog/status',
    '/api/vfio-studio/status',
    '/api/block-target/status',
    '/api/ha-failover/status',
    '/api/canary-freeze/status',
  ]) {
    const res = await apiFetch(route);
    assert.equal(res.status, 401, `${route} must require authentication`);
  }

  for (const kind of ['selfhosted-catalog', 'vfio-studio', 'block-target', 'ha-failover', 'canary-freeze']) {
    const ev = await apiFetch('/api/evidence-vault/action', {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'record',
        kind,
        title: `v3.16.0 ${kind} Audit`,
        filename: `${kind}-v316.txt`,
        summary: `Verifiziert für v3.16.0 Glacia Hematopo`,
        contentText: `ArctisOS NAS v3.16.0 (Glacia Hematopo) ${kind} OK`,
      },
    });
    assert.equal(ev.status, 200);
    assert.equal(ev.json?.record?.kind, kind);
  }
});

test('51. v3.16.0 Real Arch-Host APIs for Self-Hosted App Catalog/GPU, VFIO, Block-Target, HA-Failover & Canary-Freeze + root RBAC + safety guards', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. Self-Hosted App Catalog & GPU
  const catStatus = await apiFetch('/api/selfhosted-catalog/status', { token: stdToken });
  assert.equal(catStatus.status, 200);
  assert.equal(catStatus.json?.version, '3.24.0');
  assert.equal(catStatus.json?.codename, 'Glacia Kalcario');
  const catRpt = await apiFetch('/api/selfhosted-catalog/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'catalog_report' },
  });
  assert.equal(catRpt.status, 200);
  assert.match(catRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const catDeny = await apiFetch('/api/selfhosted-catalog/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'deploy_blueprint', appId: 'jellyfin', domain: 'media.lan.local', gpuProfile: 'intel-quicksync' },
  });
  assert.equal(catDeny.status, 403);
  assert.equal(catDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const catDeploy = await apiFetch('/api/selfhosted-catalog/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'deploy_blueprint', appId: 'jellyfin', domain: 'media.lan.local', gpuProfile: 'intel-quicksync' },
  });
  assert.equal(catDeploy.status, 200);
  assert.equal(catDeploy.json?.deployment?.appId, 'jellyfin');

  // 2. IOMMU & VFIO Studio + Primary Boot Device Guard
  const vfioStatus = await apiFetch('/api/vfio-studio/status', { token: stdToken });
  assert.equal(vfioStatus.status, 200);
  const vfioRpt = await apiFetch('/api/vfio-studio/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'vfio_report' },
  });
  assert.equal(vfioRpt.status, 200);
  assert.match(vfioRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const vfioDeny = await apiFetch('/api/vfio-studio/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'stage_vfio_binding', pciAddress: '0000:01:00.0', pciId: '10de:2504', mode: 'vfio-exclusive' },
  });
  assert.equal(vfioDeny.status, 403);
  assert.equal(vfioDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const vfioBootGuard = await apiFetch('/api/vfio-studio/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'stage_vfio_binding', pciAddress: '0000:00:02.0', pciId: '8086:a780', mode: 'vfio-exclusive', isPrimaryHostBoot: true },
  });
  assert.equal(vfioBootGuard.status, 400);

  // 3. iSCSI & NVMe-oF Block-Storage Target Studio + Mounted ZVOL Guard
  const blkStatus = await apiFetch('/api/block-target/status', { token: stdToken });
  assert.equal(blkStatus.status, 200);
  const blkRpt = await apiFetch('/api/block-target/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'target_report' },
  });
  assert.equal(blkRpt.status, 200);
  assert.match(blkRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const blkDeny = await apiFetch('/api/block-target/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_target', protocol: 'iscsi', qualifier: 'iqn.2026-01.lan.arctis:vm1', backingZvol: '/dev/zvol/tank/vm1', sizeGb: 200 },
  });
  assert.equal(blkDeny.status, 403);
  assert.equal(blkDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const blkMountedGuard = await apiFetch('/api/block-target/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_target', protocol: 'iscsi', qualifier: 'iqn.2026-01.lan.arctis:bad', backingZvol: '/dev/zvol/tank/bad', currentlyMounted: true },
  });
  assert.equal(blkMountedGuard.status, 400);

  // 4. Keepalived-VIP & 2-Node HA Failover Cockpit + Split-Brain Quorum Guard
  const haStatus = await apiFetch('/api/ha-failover/status', { token: stdToken });
  assert.equal(haStatus.status, 200);
  const haRpt = await apiFetch('/api/ha-failover/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'ha_report' },
  });
  assert.equal(haRpt.status, 200);
  assert.match(haRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const haDeny = await apiFetch('/api/ha-failover/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'run_failover_drill', targetNode: 'arctis-nas-02.lan' },
  });
  assert.equal(haDeny.status, 403);
  assert.equal(haDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const haSplitBrainGuard = await apiFetch('/api/ha-failover/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'run_failover_drill', targetNode: 'arctis-nas-02.lan', quorumOnline: false },
  });
  assert.equal(haSplitBrainGuard.status, 400);

  // 5. Ransomware-Canary & Snapshot-Freeze Guard + Path Traversal Guard
  const cnrStatus = await apiFetch('/api/canary-freeze/status', { token: stdToken });
  assert.equal(cnrStatus.status, 200);
  const cnrRpt = await apiFetch('/api/canary-freeze/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'canary_report' },
  });
  assert.equal(cnrRpt.status, 200);
  assert.match(cnrRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const cnrDeny = await apiFetch('/api/canary-freeze/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'trigger_freeze_drill', dataset: 'tank/finanzen' },
  });
  assert.equal(cnrDeny.status, 403);
  assert.equal(cnrDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const cnrPathGuard = await apiFetch('/api/canary-freeze/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'deploy_canary', sharePath: '/tank/../etc/shadow' },
  });
  assert.equal(cnrPathGuard.status, 400);
});

test('52. v3.17.0 Polusa Riso: Unauthenticated 401 checks & new Evidence Vault kinds', async () => {
  for (const route of [
    '/api/github-ota/status',
    '/api/rclone-cloud/status',
    '/api/kvm-snapshots/status',
    '/api/observability-stack/status',
    '/api/zero-trust-siem/status',
  ]) {
    const res = await apiFetch(route);
    assert.equal(res.status, 401, `${route} must require authentication`);
  }

  for (const kind of ['github-ota', 'rclone-cloud', 'kvm-snapshots', 'observability-stack', 'zero-trust-siem']) {
    const ev = await apiFetch('/api/evidence-vault/action', {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'record',
        kind,
        title: `v3.17.0 ${kind} Audit`,
        filename: `${kind}-v317.txt`,
        summary: `Verifiziert für v3.17.0 Polusa Riso`,
        contentText: `ArctisOS NAS v3.17.0 (Polusa Riso) ${kind} OK`,
      },
    });
    assert.equal(ev.status, 200);
    assert.equal(ev.json?.record?.kind, kind);
  }
});

test('53. v3.17.0 Real Arch-Host APIs for GitHub-OTA, Rclone-Cloud, KVM-Snapshots, Observability & Zero-Trust/SIEM + root RBAC + safety guards', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. GitHub-OTA-Updater & Mainline Update-Check
  const otaStatus = await apiFetch('/api/github-ota/status', { token: stdToken });
  assert.equal(otaStatus.status, 200);
  assert.equal(otaStatus.json?.version, '3.24.0');
  assert.equal(otaStatus.json?.codename, 'Glacia Kalcario');
  const otaRpt = await apiFetch('/api/github-ota/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'ota_report' },
  });
  assert.equal(otaRpt.status, 200);
  assert.match(otaRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const otaCheck = await apiFetch('/api/github-ota/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'check_release', repo: 'itmkoeln/ArcNAS', channel: 'mainline' },
  });
  assert.equal(otaCheck.status, 200);
  assert.equal(otaCheck.json?.repo, 'itmkoeln/ArcNAS');
  assert.equal(otaCheck.json?.releaseTag, 'mainline');
  const otaBadRepo = await apiFetch('/api/github-ota/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'check_release', repo: 'https://evil.example/../../etc' },
  });
  assert.equal(otaBadRepo.status, 400);
  const otaDeny = await apiFetch('/api/github-ota/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'stage_ota_update', repo: 'itmkoeln/ArcNAS', releaseTag: 'mainline' },
  });
  assert.equal(otaDeny.status, 403);
  assert.equal(otaDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const otaStage = await apiFetch('/api/github-ota/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'stage_ota_update', repo: 'itmkoeln/ArcNAS', releaseTag: 'mainline' },
  });
  assert.equal(otaStage.status, 200);
  assert.match(otaStage.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const otaBadRollback = await apiFetch('/api/github-ota/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'rollback_ota', rollbackId: '../etc/passwd' },
  });
  assert.equal(otaBadRollback.status, 400);

  // 2. Rclone- & S3-Multi-Cloud-Sync-Studio
  const rclStatus = await apiFetch('/api/rclone-cloud/status', { token: stdToken });
  assert.equal(rclStatus.status, 200);
  const rclRpt = await apiFetch('/api/rclone-cloud/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'rclone_report' },
  });
  assert.equal(rclRpt.status, 200);
  assert.match(rclRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const rclDeny = await apiFetch('/api/rclone-cloud/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_sync_job', name: 'Offsite-B2', provider: 's3-backblaze', sourcePath: '/tank/vault', remoteTarget: 'b2-crypt:arctis' },
  });
  assert.equal(rclDeny.status, 403);
  assert.equal(rclDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const rclTraversal = await apiFetch('/api/rclone-cloud/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_sync_job', name: 'BadJob', sourcePath: '/tank/../etc/shadow', remoteTarget: 'b2-crypt:arctis' },
  });
  assert.equal(rclTraversal.status, 400);
  const rclSave = await apiFetch('/api/rclone-cloud/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_sync_job', name: 'Offsite-B2', provider: 's3-backblaze', sourcePath: '/tank/vault', remoteTarget: 'b2-crypt:arctis', cryptEnabled: true, bwLimitDayMbps: 25, bwLimitNightMbps: 250 },
  });
  assert.equal(rclSave.status, 200);
  assert.equal(rclSave.json?.job?.cryptEnabled, true);
  const rclDry = await apiFetch('/api/rclone-cloud/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'run_dry_sync', jobId: rclSave.json.job.id },
  });
  assert.equal(rclDry.status, 200);
  assert.equal(rclDry.json?.run?.cryptVerified, true);

  // 3. KVM-VM-Snapshot-Manager & Cloud-Init-Studio
  const kvmStatus = await apiFetch('/api/kvm-snapshots/status', { token: stdToken });
  assert.equal(kvmStatus.status, 200);
  const kvmRpt = await apiFetch('/api/kvm-snapshots/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'kvm_report' },
  });
  assert.equal(kvmRpt.status, 200);
  assert.match(kvmRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const kvmDeny = await apiFetch('/api/kvm-snapshots/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'create_vm_snapshot', vmName: 'arch-prod-01', snapName: 'pre-patch-v317' },
  });
  assert.equal(kvmDeny.status, 403);
  assert.equal(kvmDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const kvmSnap = await apiFetch('/api/kvm-snapshots/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'create_vm_snapshot', vmName: 'arch-prod-01', snapName: 'pre-patch-v317', quiesceFs: true },
  });
  assert.equal(kvmSnap.status, 200);
  const kvmCloneSame = await apiFetch('/api/kvm-snapshots/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'clone_vm', sourceVm: 'arch-prod-01', targetVm: 'arch-prod-01' },
  });
  assert.equal(kvmCloneSame.status, 400);
  const kvmBadKey = await apiFetch('/api/kvm-snapshots/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_cloudinit_template', templateName: 'arch-base', adminUser: 'arctis-ops', sshPublicKey: 'invalid-password-only' },
  });
  assert.equal(kvmBadKey.status, 400);
  const kvmGoodCi = await apiFetch('/api/kvm-snapshots/action', {
    method: 'POST',
    token: adminToken,
    body: {
      action: 'save_cloudinit_template',
      templateName: 'arch-base',
      adminUser: 'arctis-ops',
      sshPublicKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIArctisOsZeroTrustDemoKeyMaterial1234567890 admin@arctis',
    },
  });
  assert.equal(kvmGoodCi.status, 200);

  // 4. Prometheus, Alertmanager & OpenTelemetry Observability Studio
  const obsStatus = await apiFetch('/api/observability-stack/status', { token: stdToken });
  assert.equal(obsStatus.status, 200);
  const obsRpt = await apiFetch('/api/observability-stack/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'obs_report' },
  });
  assert.equal(obsRpt.status, 200);
  assert.match(obsRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const obsDeny = await apiFetch('/api/observability-stack/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_scrape_target', jobName: 'zfs_exporter', endpoint: '127.0.0.1:9134' },
  });
  assert.equal(obsDeny.status, 403);
  assert.equal(obsDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  const obsMetaBlock = await apiFetch('/api/observability-stack/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_scrape_target', jobName: 'meta_bad', endpoint: '169.254.169.254:80' },
  });
  assert.equal(obsMetaBlock.status, 400);
  const obsHttpHook = await apiFetch('/api/observability-stack/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'trigger_alert_drill', alertName: 'TestAlert', receiver: 'ops', webhookUrl: 'http://insecure.local/hook' },
  });
  assert.equal(obsHttpHook.status, 400);
  const obsGoodDrill = await apiFetch('/api/observability-stack/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'trigger_alert_drill', alertName: 'ArctisZfsDrill', receiver: 'gotify-ops', webhookUrl: 'https://alerts.corp.local/hook' },
  });
  assert.equal(obsGoodDrill.status, 200);

  // 5. FIDO2 Hardware Keys, OpenSSH CA & SIEM Syslog Studio
  const ztStatus = await apiFetch('/api/zero-trust-siem/status', { token: stdToken });
  assert.equal(ztStatus.status, 200);
  assert.ok(Array.isArray(ztStatus.json?.fidoKeys) && ztStatus.json.fidoKeys.length >= 1);
  const ztRpt = await apiFetch('/api/zero-trust-siem/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'zerotrust_report' },
  });
  assert.equal(ztRpt.status, 200);
  assert.match(ztRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  const ztDeny = await apiFetch('/api/zero-trust-siem/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'enroll_fido2_key', label: 'Nitrokey 3A Backup', user: 'admin' },
  });
  assert.equal(ztDeny.status, 403);
  assert.equal(ztDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');
  // Last active FIDO2 key lockout guard
  const lastKeyId = ztStatus.json.fidoKeys[0].id;
  const ztLockout = await apiFetch('/api/zero-trust-siem/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'revoke_fido2_key', keyId: lastKeyId },
  });
  assert.equal(ztLockout.status, 400);
  assert.equal(ztLockout.json?.code, 'LAST_FIDO2_KEY_PROTECTED');
  // Enroll backup FIDO2 key
  const ztEnroll = await apiFetch('/api/zero-trust-siem/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'enroll_fido2_key', label: 'Nitrokey 3A Backup', user: 'admin' },
  });
  assert.equal(ztEnroll.status, 200);
  // SSH-CA TTL bounds guard (1..720h)
  const ztBadTtl = await apiFetch('/api/zero-trust-siem/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'sign_ssh_cert', principal: 'admin', ttlHours: 9999 },
  });
  assert.equal(ztBadTtl.status, 400);
  const ztSign = await apiFetch('/api/zero-trust-siem/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'sign_ssh_cert', principal: 'admin', ttlHours: 12 },
  });
  assert.equal(ztSign.status, 200);
  assert.equal(ztSign.json?.cert?.ttlHours, 12);
  // SIEM Metadata IP guard + valid RFC 5424/CEF test event
  const ztBadSiem = await apiFetch('/api/zero-trust-siem/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'test_siem_syslog', host: '169.254.169.254', port: 6514 },
  });
  assert.equal(ztBadSiem.status, 400);
  const ztGoodSiem = await apiFetch('/api/zero-trust-siem/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'test_siem_syslog', host: 'siem.corp.local', port: 6514, protocol: 'tls-rfc5424' },
  });
  assert.equal(ztGoodSiem.status, 200);
  assert.match(ztGoodSiem.json?.testRecord?.sampleEvent || '', /CEF:0\|ArctisOS\|NAS\|3\.24\.0/);
});

test('54. v3.18.0 Norda Numenio: Unauthenticated 401 checks & new Evidence Vault kinds', async () => {
  for (const route of ['/api/live-topology/status', '/api/daily-focus/status']) {
    const res = await apiFetch(route);
    assert.equal(res.status, 401, `${route} must require authentication`);
  }

  for (const kind of ['live-topology', 'daily-focus']) {
    const ev = await apiFetch('/api/evidence-vault/action', {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'record',
        kind,
        title: `v3.18.0 ${kind} Audit`,
        filename: `${kind}-v318.txt`,
        summary: `Verifiziert für v3.18.0 Norda Numenio`,
        contentText: `ArctisOS NAS v3.18.0 (Norda Numenio) ${kind} OK`,
      },
    });
    assert.equal(ev.status, 200);
    assert.equal(ev.json?.record?.kind, kind);
  }
});

test('55. v3.18.0 Real Arch-Host APIs for Live Topology & Daily Focus + root RBAC + safety guards', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. Interactive Live Topology API
  const topoStatus = await apiFetch('/api/live-topology/status', { token: stdToken });
  assert.equal(topoStatus.status, 200);
  assert.equal(topoStatus.json?.version, '3.24.0');
  assert.equal(topoStatus.json?.codename, 'Glacia Kalcario');
  assert.ok(Array.isArray(topoStatus.json?.discoveredInterfaces));

  const topoRpt = await apiFetch('/api/live-topology/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'topology_report' },
  });
  assert.equal(topoRpt.status, 200);
  assert.match(topoRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(topoRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const topoBadNode = await apiFetch('/api/live-topology/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'trace_impact', nodeId: '../etc/passwd', layer: 'storage' },
  });
  assert.equal(topoBadNode.status, 400);

  const topoTrace = await apiFetch('/api/live-topology/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'trace_impact', nodeId: 'pool:tank', layer: 'storage', impactedCount: 5 },
  });
  assert.equal(topoTrace.status, 200);
  assert.equal(topoTrace.json?.trace?.nodeId, 'pool:tank');

  const topoPinDeny = await apiFetch('/api/live-topology/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_topology_pin', nodeId: 'pool:tank', layer: 'storage', note: 'Core Pool' },
  });
  assert.equal(topoPinDeny.status, 403);
  assert.equal(topoPinDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const topoPinOk = await apiFetch('/api/live-topology/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_topology_pin', nodeId: 'pool:tank', layer: 'storage', note: 'Produktiver Kernpfad' },
  });
  assert.equal(topoPinOk.status, 200);
  assert.equal(topoPinOk.json?.pin?.nodeId, 'pool:tank');

  // 2. Daily Focus Deck API
  const dailyStatus = await apiFetch('/api/daily-focus/status', { token: stdToken });
  assert.equal(dailyStatus.status, 200);
  assert.equal(dailyStatus.json?.version, '3.24.0');
  assert.equal(dailyStatus.json?.codename, 'Glacia Kalcario');
  assert.equal(dailyStatus.json?.totalTasks, 6);

  const dailyRpt = await apiFetch('/api/daily-focus/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'daily_report' },
  });
  assert.equal(dailyRpt.status, 200);
  assert.match(dailyRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(dailyRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const dailyToggleDeny = await apiFetch('/api/daily-focus/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'toggle_task', taskId: 'storage-health', completed: true },
  });
  assert.equal(dailyToggleDeny.status, 403);
  assert.equal(dailyToggleDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const dailyBadTask = await apiFetch('/api/daily-focus/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'toggle_task', taskId: 'arbitrary-unknown-task', completed: true },
  });
  assert.equal(dailyBadTask.status, 400);

  const dailyToggleOk = await apiFetch('/api/daily-focus/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'toggle_task', taskId: 'storage-health', completed: true },
  });
  assert.equal(dailyToggleOk.status, 200);
  assert.ok(dailyToggleOk.json?.completedTaskIds?.includes('storage-health'));

  const dailyResetOk = await apiFetch('/api/daily-focus/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'reset_daily_tasks' },
  });
  assert.equal(dailyResetOk.status, 200);
  assert.deepEqual(dailyResetOk.json?.completedTaskIds, []);
});

test('56. v3.19.0 Arktika Limozo: Unauthenticated 401 checks & new Evidence Vault kinds', async () => {
  for (const route of [
    '/api/snapshot-diff/status',
    '/api/maintenance-autopilot/status',
    '/api/energy-pv/status',
    '/api/fleet-mesh/status',
  ]) {
    const res = await apiFetch(route);
    assert.equal(res.status, 401, `${route} must require authentication`);
  }

  for (const kind of ['snapshot-diff', 'maintenance-autopilot', 'energy-pv', 'fleet-mesh']) {
    const ev = await apiFetch('/api/evidence-vault/action', {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'record',
        kind,
        title: `v3.19.0 ${kind} Audit`,
        filename: `${kind}-v319.txt`,
        summary: `Verifiziert für v3.19.0 Arktika Limozo`,
        contentText: `ArctisOS NAS v3.19.0 (Arktika Limozo) ${kind} OK`,
      },
    });
    assert.equal(ev.status, 200);
    assert.equal(ev.json?.record?.kind, kind);
  }
});

test('57. v3.19.0 Real Arch-Host APIs for Snapshot-Diff, Maintenance Autopilot, Energy/PV & WireGuard-Mesh Fleet + root RBAC + safety guards', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. Snapshot-Diff & Deleted-File Recovery API
  const diffStatus = await apiFetch('/api/snapshot-diff/status', { token: stdToken });
  assert.equal(diffStatus.status, 200);
  assert.equal(diffStatus.json?.version, '3.24.0');
  assert.equal(diffStatus.json?.codename, 'Glacia Kalcario');

  const diffRpt = await apiFetch('/api/snapshot-diff/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'diff_report' },
  });
  assert.equal(diffRpt.status, 200);
  assert.match(diffRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(diffRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const diffBadSnap = await apiFetch('/api/snapshot-diff/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'run_diff', dataset: '../etc', baseSnapshot: 'tank@a', targetSnapshot: 'tank@b' },
  });
  assert.equal(diffBadSnap.status, 400);

  const restoreDeny = await apiFetch('/api/snapshot-diff/action', {
    method: 'POST',
    token: stdToken,
    body: {
      action: 'restore_file',
      snapshot: 'tank/documents@auto-2026-12-24',
      filePath: '/tank/documents/Belege.pdf',
      restoreDir: '/tank/restored',
    },
  });
  assert.equal(restoreDeny.status, 403);
  assert.equal(restoreDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const restoreBadPath = await apiFetch('/api/snapshot-diff/action', {
    method: 'POST',
    token: adminToken,
    body: {
      action: 'restore_file',
      snapshot: 'tank/documents@auto-2026-12-24',
      filePath: '/etc/shadow',
      restoreDir: '/tank/restored',
    },
  });
  assert.equal(restoreBadPath.status, 400);
  assert.equal(restoreBadPath.json?.code, 'INVALID_RESTORE_PATH');

  const restoreOk = await apiFetch('/api/snapshot-diff/action', {
    method: 'POST',
    token: adminToken,
    body: {
      action: 'restore_file',
      snapshot: 'tank/documents@auto-2026-12-24',
      filePath: '/tank/documents/Belege.pdf',
      restoreDir: '/tank/restored',
    },
  });
  assert.equal(restoreOk.status, 200);
  assert.equal(restoreOk.json?.restore?.filePath, '/tank/documents/Belege.pdf');

  // 2. Maintenance & Self-Healing Autopilot with Quiet Hours API
  const maintStatus = await apiFetch('/api/maintenance-autopilot/status', { token: stdToken });
  assert.equal(maintStatus.status, 200);
  assert.equal(maintStatus.json?.version, '3.24.0');

  const maintRpt = await apiFetch('/api/maintenance-autopilot/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'autopilot_report' },
  });
  assert.equal(maintRpt.status, 200);
  assert.match(maintRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(maintRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const maintSim = await apiFetch('/api/maintenance-autopilot/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'simulate_self_heal' },
  });
  assert.equal(maintSim.status, 200);
  assert.equal(maintSim.json?.run?.status, 'clean');

  const maintDeny = await apiFetch('/api/maintenance-autopilot/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_autopilot_policy', quietStart: '23:00', quietEnd: '06:00' },
  });
  assert.equal(maintDeny.status, 403);
  assert.equal(maintDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const maintBadTime = await apiFetch('/api/maintenance-autopilot/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_autopilot_policy', quietStart: '25:99', quietEnd: '06:00' },
  });
  assert.equal(maintBadTime.status, 400);

  const maintOk = await apiFetch('/api/maintenance-autopilot/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_autopilot_policy', quietStart: '23:00', quietEnd: '06:00', blockDuringActiveIo: true },
  });
  assert.equal(maintOk.status, 200);
  assert.equal(maintOk.json?.policy?.quietStart, '23:00');

  // 3. Energy, HDD Spindown & Solar PV Load Control API
  const energyStatus = await apiFetch('/api/energy-pv/status', { token: stdToken });
  assert.equal(energyStatus.status, 200);
  assert.equal(energyStatus.json?.version, '3.24.0');

  const energyRpt = await apiFetch('/api/energy-pv/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'energy_report' },
  });
  assert.equal(energyRpt.status, 200);
  assert.match(energyRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(energyRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const energyDeny = await apiFetch('/api/energy-pv/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_energy_policy', cpuGovernor: 'powersave', spindownMinutes: 15 },
  });
  assert.equal(energyDeny.status, 403);
  assert.equal(energyDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const energyBadGov = await apiFetch('/api/energy-pv/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_energy_policy', cpuGovernor: 'turbo', spindownMinutes: 15 },
  });
  assert.equal(energyBadGov.status, 400);

  const energyOk = await apiFetch('/api/energy-pv/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_energy_policy', cpuGovernor: 'powersave', spindownMinutes: 15, pvSurplusThresholdW: 400 },
  });
  assert.equal(energyOk.status, 200);
  assert.equal(energyOk.json?.policy?.spindownMinutes, 15);
  assert.equal(energyOk.json?.policy?.pvSurplusThresholdW, 400);

  // 4. Multi-NAS WireGuard-Mesh & Fleet Update Rollout API
  const meshStatus = await apiFetch('/api/fleet-mesh/status', { token: stdToken });
  assert.equal(meshStatus.status, 200);
  assert.equal(meshStatus.json?.version, '3.24.0');
  assert.ok(Array.isArray(meshStatus.json?.peers) && meshStatus.json.peers.length >= 2);

  const meshRpt = await apiFetch('/api/fleet-mesh/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'fleet_report' },
  });
  assert.equal(meshRpt.status, 200);
  assert.match(meshRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(meshRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const meshPeerDeny = await apiFetch('/api/fleet-mesh/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_mesh_peer', name: 'arctis-edge-03', wgAddress: '10.66.0.3/24', endpointHost: 'edge03.lan' },
  });
  assert.equal(meshPeerDeny.status, 403);
  assert.equal(meshPeerDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const meshBlockedMetadata = await apiFetch('/api/fleet-mesh/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_mesh_peer', name: 'arctis-ssrf', wgAddress: '10.66.0.9/24', endpointHost: '169.254.169.254' },
  });
  assert.equal(meshBlockedMetadata.status, 400);
  assert.equal(meshBlockedMetadata.json?.code, 'BLOCKED_ENDPOINT_HOST');

  const meshPeerOk = await apiFetch('/api/fleet-mesh/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_mesh_peer', name: 'arctis-edge-03', wgAddress: '10.66.0.3/24', endpointHost: 'edge03.wireguard.lan', endpointPort: 51820 },
  });
  assert.equal(meshPeerOk.status, 200);
  assert.equal(meshPeerOk.json?.peer?.name, 'arctis-edge-03');

  const meshRolloutBadTag = await apiFetch('/api/fleet-mesh/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'stage_fleet_rollout', releaseTag: '../bad', strategy: 'canary' },
  });
  assert.equal(meshRolloutBadTag.status, 400);

  const meshRolloutOk = await apiFetch('/api/fleet-mesh/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'stage_fleet_rollout', releaseTag: 'mainline', strategy: 'canary', haltOnError: true },
  });
  assert.equal(meshRolloutOk.status, 200);
  assert.equal(meshRolloutOk.json?.rollout?.repo, 'itmkoeln/ArcNAS');
  assert.equal(meshRolloutOk.json?.rollout?.strategy, 'canary');
});

test('58. v3.20.0 Norda Podicepo: Unauthenticated 401 checks & five new Evidence Vault kinds', async () => {
  for (const route of [
    '/api/hw-nvme-zfs/status',
    '/api/local-search/status',
    '/api/family-quotas/status',
    '/api/activity-timeline/status',
    '/api/mobile-emergency-ops/status',
  ]) {
    const res = await apiFetch(route);
    assert.equal(res.status, 401, `${route} must require authentication`);
  }

  for (const kind of [
    'hw-nvme-zfs',
    'local-fulltext-search',
    'family-quota-shares',
    'global-audit-timeline',
    'mobile-quick-ops',
  ]) {
    const ev = await apiFetch('/api/evidence-vault/action', {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'record',
        kind,
        title: `v3.20.0 ${kind} Audit`,
        filename: `${kind}-v320.txt`,
        summary: `Verifiziert für v3.20.0 Norda Podicepo`,
        contentText: `ArctisOS NAS v3.20.0 (Norda Podicepo) ${kind} OK`,
      },
    });
    assert.equal(ev.status, 200);
    assert.equal(ev.json?.record?.kind, kind);
  }
});

test('59. v3.20.0 Real Arch-Host APIs for NVMe/PCIe/ZFS-ARC, Local Search, Family Quotas, Global Activity Timeline & Mobile Emergency Ops + RBAC + guards', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. NVMe SMART, PCIe Lane & ZFS-ARC Deep Diagnostics API
  const hwStatus = await apiFetch('/api/hw-nvme-zfs/status', { token: stdToken });
  assert.equal(hwStatus.status, 200);
  assert.equal(hwStatus.json?.version, '3.24.0');
  assert.equal(hwStatus.json?.codename, 'Glacia Kalcario');
  assert.ok(Array.isArray(hwStatus.json?.nvmeDevices) && hwStatus.json.nvmeDevices.length >= 2);

  const hwRpt = await apiFetch('/api/hw-nvme-zfs/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'hw_report' },
  });
  assert.equal(hwRpt.status, 200);
  assert.match(hwRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(hwRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const hwDeny = await apiFetch('/api/hw-nvme-zfs/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_zfs_arc_tuning', arcMinGb: 4, arcMaxGb: 24, primarycache: 'all', l2arcWriteMaxMb: 64 },
  });
  assert.equal(hwDeny.status, 403);
  assert.equal(hwDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const hwBad = await apiFetch('/api/hw-nvme-zfs/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_zfs_arc_tuning', arcMinGb: 32, arcMaxGb: 16, primarycache: 'all', l2arcWriteMaxMb: 64 },
  });
  assert.equal(hwBad.status, 400);
  assert.equal(hwBad.json?.code, 'INVALID_ARC_TUNING');

  const hwOk = await apiFetch('/api/hw-nvme-zfs/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_zfs_arc_tuning', arcMinGb: 4, arcMaxGb: 24, primarycache: 'metadata', l2arcWriteMaxMb: 96 },
  });
  assert.equal(hwOk.status, 200);
  assert.equal(hwOk.json?.tuning?.arcMaxGb, 24);
  assert.equal(hwOk.json?.tuning?.primarycache, 'metadata');

  // 2. Local Fulltext OCR/EXIF Search API
  const searchStatus = await apiFetch('/api/local-search/status', { token: stdToken });
  assert.equal(searchStatus.status, 200);
  assert.equal(searchStatus.json?.version, '3.24.0');

  const searchRpt = await apiFetch('/api/local-search/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'search_report' },
  });
  assert.equal(searchRpt.status, 200);
  assert.match(searchRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(searchRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const searchQuery = await apiFetch('/api/local-search/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'query_index', query: 'Steuer' },
  });
  assert.equal(searchQuery.status, 200);
  assert.ok(Array.isArray(searchQuery.json?.hits) && searchQuery.json.hits.length >= 1);

  const searchDeny = await apiFetch('/api/local-search/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'reindex_scope', scopePath: '/tank/documents' },
  });
  assert.equal(searchDeny.status, 403);
  assert.equal(searchDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const searchBadScope = await apiFetch('/api/local-search/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'reindex_scope', scopePath: '/etc/shadow' },
  });
  assert.equal(searchBadScope.status, 400);
  assert.equal(searchBadScope.json?.code, 'INVALID_SEARCH_SCOPE');

  const searchOk = await apiFetch('/api/local-search/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'reindex_scope', scopePath: '/tank/archive' },
  });
  assert.equal(searchOk.status, 200);
  assert.equal(searchOk.json?.scopePath, '/tank/archive');

  // 3. Family & Team Quotas API
  const quotaStatus = await apiFetch('/api/family-quotas/status', { token: stdToken });
  assert.equal(quotaStatus.status, 200);
  assert.equal(quotaStatus.json?.version, '3.24.0');

  const quotaRpt = await apiFetch('/api/family-quotas/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'quota_report' },
  });
  assert.equal(quotaRpt.status, 200);
  assert.match(quotaRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(quotaRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const quotaDeny = await apiFetch('/api/family-quotas/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_member_quota', username: 'lena', role: 'family', dataset: 'tank/home/lena', quotaGb: 1500, softLimitPct: 85 },
  });
  assert.equal(quotaDeny.status, 403);
  assert.equal(quotaDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const quotaLastAdmin = await apiFetch('/api/family-quotas/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_member_quota', username: 'thomas', role: 'family', dataset: 'tank/home/thomas', quotaGb: 4000, softLimitPct: 85 },
  });
  assert.equal(quotaLastAdmin.status, 400);
  assert.equal(quotaLastAdmin.json?.code, 'LAST_ADMIN_PROTECTED');

  const quotaOk = await apiFetch('/api/family-quotas/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_member_quota', username: 'lena', role: 'family', dataset: 'tank/home/lena', quotaGb: 1500, softLimitPct: 85 },
  });
  assert.equal(quotaOk.status, 200);
  assert.equal(quotaOk.json?.member?.username, 'lena');
  assert.equal(quotaOk.json?.member?.quotaGb, 1500);

  // 4. Global Activity & Audit Timeline API
  const tlStatus = await apiFetch('/api/activity-timeline/status', { token: stdToken });
  assert.equal(tlStatus.status, 200);
  assert.equal(tlStatus.json?.version, '3.24.0');

  const tlRpt = await apiFetch('/api/activity-timeline/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'timeline_report' },
  });
  assert.equal(tlRpt.status, 200);
  assert.match(tlRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(tlRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const tlDeny = await apiFetch('/api/activity-timeline/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'append_audit_note', category: 'security', severity: 'info', note: 'Quartalsprüfung abgeschlossen' },
  });
  assert.equal(tlDeny.status, 403);
  assert.equal(tlDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const tlNoteOk = await apiFetch('/api/activity-timeline/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'append_audit_note', category: 'security', severity: 'info', note: 'Quartalsprüfung abgeschlossen' },
  });
  assert.equal(tlNoteOk.status, 200);
  assert.equal(tlNoteOk.json?.event?.category, 'security');

  const tlRetOk = await apiFetch('/api/activity-timeline/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_retention_days', retentionDays: 180 },
  });
  assert.equal(tlRetOk.status, 200);
  assert.equal(tlRetOk.json?.retentionDays, 180);

  // 5. Mobile Emergency Quick-Ops API
  const mobStatus = await apiFetch('/api/mobile-emergency-ops/status', { token: stdToken });
  assert.equal(mobStatus.status, 200);
  assert.equal(mobStatus.json?.version, '3.24.0');

  const mobRpt = await apiFetch('/api/mobile-emergency-ops/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'mobile_report' },
  });
  assert.equal(mobRpt.status, 200);
  assert.match(mobRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(mobRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const mobDeny = await apiFetch('/api/mobile-emergency-ops/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'trigger_quick_action', op: 'quick_snapshot' },
  });
  assert.equal(mobDeny.status, 403);
  assert.equal(mobDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const mobBadMac = await apiFetch('/api/mobile-emergency-ops/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'trigger_quick_action', op: 'wol_wake', macAddress: 'not-a-mac' },
  });
  assert.equal(mobBadMac.status, 400);
  assert.equal(mobBadMac.json?.code, 'INVALID_MAC_ADDRESS');

  const mobOk = await apiFetch('/api/mobile-emergency-ops/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'trigger_quick_action', op: 'smb_panic_isolate' },
  });
  assert.equal(mobOk.status, 200);
  assert.equal(mobOk.json?.state?.smbIsolated, true);
});

test('60. v3.21.0 Glacia Sterkorario: Unauthenticated 401 checks & five new Evidence Vault kinds', async () => {
  for (const route of [
    '/api/capacity-raid-planner/status',
    '/api/gpu-passthrough-studio/status',
    '/api/compose-proxy-tls/status',
    '/api/dual-nas-failover/status',
    '/api/webhook-notify-router/status',
  ]) {
    const res = await apiFetch(route);
    assert.equal(res.status, 401, `${route} must require authentication`);
  }

  for (const kind of [
    'capacity-raid-planner',
    'gpu-passthrough-studio',
    'compose-proxy-tls',
    'dual-nas-failover',
    'webhook-notify-router',
  ]) {
    const ev = await apiFetch('/api/evidence-vault/action', {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'record',
        kind,
        title: `v3.21.0 ${kind} Audit`,
        filename: `${kind}-v321.txt`,
        summary: `Verifiziert für v3.21.0 Glacia Sterkorario`,
        contentText: `ArctisOS NAS v3.21.0 (Glacia Sterkorario) ${kind} OK`,
      },
    });
    assert.equal(ev.status, 200);
    assert.equal(ev.json?.record?.kind, kind);
  }
});

test('61. v3.21.0 Real Arch-Host APIs for Capacity/RAID Planner, GPU Passthrough, Compose/Auto-TLS Proxy, Dual-NAS Failover & Webhook Router + RBAC + guards', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. Capacity, Cost & RAID Expansion Planner API
  const capStatus = await apiFetch('/api/capacity-raid-planner/status', { token: stdToken });
  assert.equal(capStatus.status, 200);
  assert.equal(capStatus.json?.version, '3.24.0');
  assert.equal(capStatus.json?.codename, 'Glacia Kalcario');
  assert.ok(capStatus.json?.plan?.driveCount >= 1);

  const capRpt = await apiFetch('/api/capacity-raid-planner/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'capacity_report' },
  });
  assert.equal(capRpt.status, 200);
  assert.match(capRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(capRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const capDeny = await apiFetch('/api/capacity-raid-planner/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_capacity_plan', driveCount: 8, driveTb: 16, raidLevel: 'raidz2' },
  });
  assert.equal(capDeny.status, 403);
  assert.equal(capDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const capBad = await apiFetch('/api/capacity-raid-planner/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_capacity_plan', driveCount: 99, driveTb: 16, raidLevel: 'raidz2' },
  });
  assert.equal(capBad.status, 400);
  assert.equal(capBad.json?.code, 'INVALID_CAPACITY_PLAN');

  const capOk = await apiFetch('/api/capacity-raid-planner/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_capacity_plan', driveCount: 8, driveTb: 16, raidLevel: 'raidz2', hotSpares: 1 },
  });
  assert.equal(capOk.status, 200);
  assert.equal(capOk.json?.plan?.driveCount, 8);
  assert.equal(capOk.json?.plan?.driveTb, 16);

  // 2. GPU Transcoding & Hardware Passthrough Studio API
  const gpuStatus = await apiFetch('/api/gpu-passthrough-studio/status', { token: stdToken });
  assert.equal(gpuStatus.status, 200);
  assert.equal(gpuStatus.json?.version, '3.24.0');
  assert.ok(Array.isArray(gpuStatus.json?.devices) && gpuStatus.json.devices.length >= 2);

  const gpuRpt = await apiFetch('/api/gpu-passthrough-studio/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'gpu_report' },
  });
  assert.equal(gpuRpt.status, 200);
  assert.match(gpuRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(gpuRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const gpuDeny = await apiFetch('/api/gpu-passthrough-studio/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'update_gpu_assignment', pciAddress: '0000:01:00.0', mode: 'vfio-kvm', assignedTarget: 'win11-workstation', maxTranscodeStreams: 4 },
  });
  assert.equal(gpuDeny.status, 403);
  assert.equal(gpuDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const gpuBad = await apiFetch('/api/gpu-passthrough-studio/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'update_gpu_assignment', pciAddress: 'invalid-pci', mode: 'vfio-kvm', assignedTarget: 'vm-1', maxTranscodeStreams: 4 },
  });
  assert.equal(gpuBad.status, 400);
  assert.equal(gpuBad.json?.code, 'INVALID_GPU_PROFILE');

  const gpuConflict = await apiFetch('/api/gpu-passthrough-studio/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'update_gpu_assignment', pciAddress: '0000:01:00.0', mode: 'vfio-kvm', assignedTarget: 'jellyfin', maxTranscodeStreams: 4 },
  });
  assert.equal(gpuConflict.status, 400);
  assert.equal(gpuConflict.json?.code, 'GPU_PASSTHROUGH_CONFLICT');

  const gpuOk = await apiFetch('/api/gpu-passthrough-studio/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'update_gpu_assignment', pciAddress: '0000:01:00.0', mode: 'vfio-kvm', assignedTarget: 'win11-workstation', maxTranscodeStreams: 8 },
  });
  assert.equal(gpuOk.status, 200);
  assert.ok(gpuOk.json?.devices?.some((d) => d.pciAddress === '0000:01:00.0' && d.mode === 'vfio-kvm'));

  // 3. Docker-Compose & Reverse-Proxy Auto-TLS Studio API
  const prxStatus = await apiFetch('/api/compose-proxy-tls/status', { token: stdToken });
  assert.equal(prxStatus.status, 200);
  assert.equal(prxStatus.json?.version, '3.24.0');

  const prxRpt = await apiFetch('/api/compose-proxy-tls/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'proxy_report' },
  });
  assert.equal(prxRpt.status, 200);
  assert.match(prxRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(prxRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const prxDeny = await apiFetch('/api/compose-proxy-tls/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'upsert_proxy_route', stackName: 'vaultwarden', domain: 'vault.nas.home.arpa', upstreamHost: '127.0.0.1', upstreamPort: 8222, tlsMode: 'acme-letsencrypt' },
  });
  assert.equal(prxDeny.status, 403);
  assert.equal(prxDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const prxBadUpstream = await apiFetch('/api/compose-proxy-tls/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_proxy_route', stackName: 'evil', domain: 'evil.nas.home.arpa', upstreamHost: '169.254.169.254', upstreamPort: 80, tlsMode: 'acme-letsencrypt' },
  });
  assert.equal(prxBadUpstream.status, 400);
  assert.equal(prxBadUpstream.json?.code, 'INVALID_PROXY_ROUTE');

  const prxOk = await apiFetch('/api/compose-proxy-tls/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_proxy_route', stackName: 'vaultwarden', domain: 'vault.nas.home.arpa', upstreamHost: '127.0.0.1', upstreamPort: 8222, tlsMode: 'acme-letsencrypt' },
  });
  assert.equal(prxOk.status, 200);
  assert.ok(prxOk.json?.routes?.some((r) => r.domain === 'vault.nas.home.arpa'));

  // 4. Dual-NAS Failover, Cluster Quorum & DR Drill Studio API
  const haStatus = await apiFetch('/api/dual-nas-failover/status', { token: stdToken });
  assert.equal(haStatus.status, 200);
  assert.equal(haStatus.json?.version, '3.24.0');

  const haRpt = await apiFetch('/api/dual-nas-failover/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'failover_report' },
  });
  assert.equal(haRpt.status, 200);
  assert.match(haRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(haRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const haDeny = await apiFetch('/api/dual-nas-failover/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'run_failover_drill', confirmFailover: true },
  });
  assert.equal(haDeny.status, 403);
  assert.equal(haDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const haBadCfg = await apiFetch('/api/dual-nas-failover/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_ha_config', vipCidr: 'not-a-cidr', peerHost: '169.254.169.254', quorumWitness: 'qdevice-lan', rpoMinutes: 10 },
  });
  assert.equal(haBadCfg.status, 400);
  assert.equal(haBadCfg.json?.code, 'INVALID_HA_CONFIG');

  const haNeedsConfirm = await apiFetch('/api/dual-nas-failover/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'run_failover_drill', confirmFailover: false },
  });
  assert.equal(haNeedsConfirm.status, 400);
  assert.equal(haNeedsConfirm.json?.code, 'FAILOVER_CONFIRMATION_REQUIRED');

  const haDrillOk = await apiFetch('/api/dual-nas-failover/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'run_failover_drill', confirmFailover: true, dryRun: true },
  });
  assert.equal(haDrillOk.status, 200);
  assert.equal(haDrillOk.json?.drill?.status, 'PASS');

  // 5. Notification & Webhook Router API
  const whStatus = await apiFetch('/api/webhook-notify-router/status', { token: stdToken });
  assert.equal(whStatus.status, 200);
  assert.equal(whStatus.json?.version, '3.24.0');

  const whRpt = await apiFetch('/api/webhook-notify-router/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'webhook_report' },
  });
  assert.equal(whRpt.status, 200);
  assert.match(whRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(whRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const whDeny = await apiFetch('/api/webhook-notify-router/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_channel', name: 'Ops Push', provider: 'ntfy', target: 'https://ntfy.sh/arctis-ops', minSeverity: 'warn' },
  });
  assert.equal(whDeny.status, 403);
  assert.equal(whDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const whBlockedSsrf = await apiFetch('/api/webhook-notify-router/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_channel', name: 'Meta Probe', provider: 'webhook', target: 'http://169.254.169.254/latest/meta-data', minSeverity: 'warn' },
  });
  assert.equal(whBlockedSsrf.status, 400);
  assert.equal(whBlockedSsrf.json?.code, 'SSRF_URL_BLOCKED');

  const whBadEmail = await apiFetch('/api/webhook-notify-router/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_channel', name: 'Bad Mail', provider: 'email', target: 'not-an-email', minSeverity: 'warn' },
  });
  assert.equal(whBadEmail.status, 400);
  assert.equal(whBadEmail.json?.code, 'INVALID_EMAIL_TARGET');

  const whOk = await apiFetch('/api/webhook-notify-router/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_channel', name: 'Telegram Alarm', provider: 'telegram', target: 'https://api.telegram.org/bot123456:ABCDEF_secret/sendMessage', minSeverity: 'critical', categories: ['security', 'failover'] },
  });
  assert.equal(whOk.status, 200);
  assert.ok(whOk.json?.channel?.target?.includes('***REDACTED***'));
});

test('62. v3.22.0 Polusa Enanto: 5 Live Host APIs enforce 401 auth + Evidence Vault accepts 5 new kinds', async () => {
  const endpoints = [
    '/api/security-hardening-guard',
    '/api/airgap-backup-vault',
    '/api/disk-migration-wizard',
    '/api/live-perf-bottleneck',
    '/api/local-media-ocr',
  ];
  for (const ep of endpoints) {
    const getUnauth = await apiFetch(`${ep}/status`);
    assert.equal(getUnauth.status, 401, `Expected 401 on GET ${ep}/status`);
    const postUnauth = await apiFetch(`${ep}/action`, { method: 'POST', body: { action: 'noop' } });
    assert.equal(postUnauth.status, 401, `Expected 401 on POST ${ep}/action`);
  }

  for (const kind of [
    'security-hardening-guard',
    'airgap-backup-vault',
    'disk-migration-wizard',
    'live-perf-bottleneck',
    'local-media-ocr',
  ]) {
    const rec = await apiFetch('/api/evidence-vault/action', {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'record',
        kind,
        title: `v3.22.0 Nachweis (${kind})`,
        summary: `Verifiziertes v3.22.0 Polusa Enanto Artefakt für ${kind}`,
        contentText: `ArctisOS NAS v3.22.0 (Polusa Enanto) — ${kind}`,
      },
    });
    assert.equal(rec.status, 200, `Evidence Vault rejected kind ${kind}`);
    assert.equal(rec.json?.record?.kind, kind);
    assert.match(rec.json?.record?.sha256 || '', /^[a-f0-9]{64}$/);
  }
});

test('63. v3.22.0 Polusa Enanto: Hardening, 3-2-1 Air-Gap Vault, Disk Migration, Perf Bottleneck & Local Media/OCR APIs (RBAC + Validation + Mutations)', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. Security Hardening & Intrusion Guard API
  const secStatus = await apiFetch('/api/security-hardening-guard/status', { token: stdToken });
  assert.equal(secStatus.status, 200);
  assert.equal(secStatus.json?.version, '3.24.0');
  assert.equal(secStatus.json?.codename, 'Glacia Kalcario');

  const secRpt = await apiFetch('/api/security-hardening-guard/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'hardening_report' },
  });
  assert.equal(secRpt.status, 200);
  assert.match(secRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(secRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const secDeny = await apiFetch('/api/security-hardening-guard/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'ban_ip', ip: '198.51.100.77', jail: 'sshd' },
  });
  assert.equal(secDeny.status, 403);
  assert.equal(secDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const secBadCtrl = await apiFetch('/api/security-hardening-guard/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'toggle_control', controlId: 'non-existent-control', enabled: true },
  });
  assert.equal(secBadCtrl.status, 400);
  assert.equal(secBadCtrl.json?.code, 'INVALID_HARDENING_CONTROL');

  const secBadIp = await apiFetch('/api/security-hardening-guard/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'ban_ip', ip: '999.1.2.3', jail: 'sshd' },
  });
  assert.equal(secBadIp.status, 400);
  assert.equal(secBadIp.json?.code, 'INVALID_BAN_IP');

  const secLoopback = await apiFetch('/api/security-hardening-guard/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'ban_ip', ip: '127.0.0.1', jail: 'sshd' },
  });
  assert.equal(secLoopback.status, 400);
  assert.equal(secLoopback.json?.code, 'LOOPBACK_BAN_BLOCKED');

  const secBanOk = await apiFetch('/api/security-hardening-guard/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'ban_ip', ip: '198.51.100.77', jail: 'sshd', reason: 'SSH Scan Test' },
  });
  assert.equal(secBanOk.status, 200);
  assert.ok(secBanOk.json?.bans?.some((b) => b.ip === '198.51.100.77'));

  // 2. Offsite 3-2-1 Backup & Air-Gap USB Vault API
  const agStatus = await apiFetch('/api/airgap-backup-vault/status', { token: stdToken });
  assert.equal(agStatus.status, 200);
  assert.equal(agStatus.json?.version, '3.24.0');

  const agRpt = await apiFetch('/api/airgap-backup-vault/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'vault_report' },
  });
  assert.equal(agRpt.status, 200);
  assert.match(agRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(agRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const agDeny = await apiFetch('/api/airgap-backup-vault/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'register_usb_vault', label: 'Tresor-C', mountPath: '/mnt/usb-vault/c', retentionDays: 90 },
  });
  assert.equal(agDeny.status, 403);
  assert.equal(agDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const agBadMount = await apiFetch('/api/airgap-backup-vault/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'register_usb_vault', label: 'Bad', mountPath: '/etc/shadow', retentionDays: 90 },
  });
  assert.equal(agBadMount.status, 400);
  assert.equal(agBadMount.json?.code, 'INVALID_VAULT_MOUNT');

  const agOk = await apiFetch('/api/airgap-backup-vault/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'register_usb_vault', label: 'Tresor-USB-C', mountPath: '/mnt/usb-vault/tresor-c', offsiteLocation: 'Safe', retentionDays: 180 },
  });
  assert.equal(agOk.status, 200);
  assert.ok(agOk.json?.vaults?.some((v) => v.mountPath === '/mnt/usb-vault/tresor-c'));

  // 3. Guided Disk Replacement & NAS Migration Wizard API
  const migStatus = await apiFetch('/api/disk-migration-wizard/status', { token: stdToken });
  assert.equal(migStatus.status, 200);
  assert.equal(migStatus.json?.version, '3.24.0');

  const migRpt = await apiFetch('/api/disk-migration-wizard/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'migration_report' },
  });
  assert.equal(migRpt.status, 200);
  assert.match(migRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(migRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const migDeny = await apiFetch('/api/disk-migration-wizard/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'plan_disk_replace', poolName: 'tank', oldDevice: '/dev/sdb', newDevice: '/dev/sdc' },
  });
  assert.equal(migDeny.status, 403);
  assert.equal(migDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const migBadDev = await apiFetch('/api/disk-migration-wizard/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'plan_disk_replace', poolName: 'tank', oldDevice: '/etc/passwd', newDevice: '/dev/sdc' },
  });
  assert.equal(migBadDev.status, 400);
  assert.equal(migBadDev.json?.code, 'INVALID_BLOCK_DEVICE');

  const migBootProtect = await apiFetch('/api/disk-migration-wizard/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'plan_disk_replace', poolName: 'tank', oldDevice: '/dev/nvme0n1p1', newDevice: '/dev/sdc' },
  });
  assert.equal(migBootProtect.status, 400);
  assert.equal(migBootProtect.json?.code, 'BOOT_DISK_PROTECTED');

  const migBadTarget = await apiFetch('/api/disk-migration-wizard/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'start_nas_migration', sourceVendor: 'synology', sourceHost: '192.168.1.50', targetPath: '/etc/evil', protocol: 'rsync-ssh' },
  });
  assert.equal(migBadTarget.status, 400);
  assert.equal(migBadTarget.json?.code, 'INVALID_MIGRATION_TARGET');

  const migOk = await apiFetch('/api/disk-migration-wizard/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'start_nas_migration', sourceVendor: 'truenas', sourceHost: '192.168.178.55', targetPath: '/tank/import-truenas', protocol: 'zfs-send', estimatedGb: 2400 },
  });
  assert.equal(migOk.status, 200);
  assert.ok(migOk.json?.migrations?.some((m) => m.targetPath === '/tank/import-truenas'));

  // 4. Live Performance & Network Bottleneck Detector API
  const perfStatus = await apiFetch('/api/live-perf-bottleneck/status', { token: stdToken });
  assert.equal(perfStatus.status, 200);
  assert.equal(perfStatus.json?.version, '3.24.0');

  const perfRpt = await apiFetch('/api/live-perf-bottleneck/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'perf_report' },
  });
  assert.equal(perfRpt.status, 200);
  assert.match(perfRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(perfRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const perfDeny = await apiFetch('/api/live-perf-bottleneck/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'apply_perf_profile', mtu: 9000, containerMemGuardPct: 80 },
  });
  assert.equal(perfDeny.status, 403);
  assert.equal(perfDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const perfBad = await apiFetch('/api/live-perf-bottleneck/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'apply_perf_profile', mtu: 12000, containerMemGuardPct: 20 },
  });
  assert.equal(perfBad.status, 400);
  assert.equal(perfBad.json?.code, 'INVALID_PERF_PROFILE');

  const perfOk = await apiFetch('/api/live-perf-bottleneck/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'apply_perf_profile', mtu: 9000, smbMultichannel: true, zfsPrefetch: true, containerMemGuardPct: 82 },
  });
  assert.equal(perfOk.status, 200);
  assert.equal(perfOk.json?.profile?.mtu, 9000);
  assert.equal(perfOk.json?.profile?.containerMemGuardPct, 82);

  // 5. Local Photo, Media & OCR Ingest Pipeline API
  const ocrStatus = await apiFetch('/api/local-media-ocr/status', { token: stdToken });
  assert.equal(ocrStatus.status, 200);
  assert.equal(ocrStatus.json?.version, '3.24.0');

  const ocrRpt = await apiFetch('/api/local-media-ocr/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'pipeline_report' },
  });
  assert.equal(ocrRpt.status, 200);
  assert.match(ocrRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(ocrRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const ocrDeny = await apiFetch('/api/local-media-ocr/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_pipeline_rule', name: 'OCR Test', mode: 'paperless-ocr', watchPath: '/tank/documents/test' },
  });
  assert.equal(ocrDeny.status, 403);
  assert.equal(ocrDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const ocrBadPath = await apiFetch('/api/local-media-ocr/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_pipeline_rule', name: 'Traversal', mode: 'paperless-ocr', watchPath: '/tank/../etc/shadow' },
  });
  assert.equal(ocrBadPath.status, 400);
  assert.equal(ocrBadPath.json?.code, 'INVALID_PIPELINE_PATH');

  const ocrOk = await apiFetch('/api/local-media-ocr/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_pipeline_rule', name: 'Steuer-OCR', mode: 'paperless-ocr', watchPath: '/tank/documents/steuer', schedule: 'Alle 30 Min', enabled: true },
  });
  assert.equal(ocrOk.status, 200);
  assert.ok(ocrOk.json?.rules?.some((r) => r.watchPath === '/tank/documents/steuer'));
});

test('64. v3.23.0 Arktika Pluvio: 5 Live Host APIs enforce 401 auth + Evidence Vault accepts 5 new kinds', async () => {
  const endpoints = [
    '/api/zfs-tpm-keyescrow',
    '/api/client-backup-hub',
    '/api/lan-dns-adblock',
    '/api/local-registry-mirror',
    '/api/kvm-cloudinit-sandbox',
  ];
  for (const ep of endpoints) {
    const getUnauth = await apiFetch(`${ep}/status`);
    assert.equal(getUnauth.status, 401, `Expected 401 on GET ${ep}/status`);
    const postUnauth = await apiFetch(`${ep}/action`, { method: 'POST', body: { action: 'noop' } });
    assert.equal(postUnauth.status, 401, `Expected 401 on POST ${ep}/action`);
  }

  for (const kind of [
    'zfs-tpm-keyescrow',
    'client-backup-hub',
    'lan-dns-adblock',
    'local-registry-mirror',
    'kvm-cloudinit-sandbox',
  ]) {
    const rec = await apiFetch('/api/evidence-vault/action', {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'record',
        kind,
        title: `v3.23.0 Nachweis (${kind})`,
        summary: `Verifiziertes v3.23.0 Arktika Pluvio Artefakt für ${kind}`,
        contentText: `ArctisOS NAS v3.23.0 (Arktika Pluvio) — ${kind}`,
      },
    });
    assert.equal(rec.status, 200, `Evidence Vault rejected kind ${kind}`);
    assert.equal(rec.json?.record?.kind, kind);
    assert.match(rec.json?.record?.sha256 || '', /^[a-f0-9]{64}$/);
  }
});

test('65. v3.23.0 Arktika Pluvio: ZFS-TPM2 Key-Escrow, Client Backup Hub, LAN DNS/Adblock, Local Registry/Cache & KVM Cloud-Init Sandbox APIs (RBAC + Guards + Mutations)', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 1. ZFS Encryption, TPM2 Autounlock & Key-Escrow Studio API
  const zfsStatus = await apiFetch('/api/zfs-tpm-keyescrow/status', { token: stdToken });
  assert.equal(zfsStatus.status, 200);
  assert.equal(zfsStatus.json?.version, '3.24.0');
  assert.equal(zfsStatus.json?.codename, 'Glacia Kalcario');
  assert.ok(Array.isArray(zfsStatus.json?.datasets) && zfsStatus.json.datasets.length >= 3);

  const zfsRpt = await apiFetch('/api/zfs-tpm-keyescrow/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'escrow_report' },
  });
  assert.equal(zfsRpt.status, 200);
  assert.match(zfsRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(zfsRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const zfsDeny = await apiFetch('/api/zfs-tpm-keyescrow/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_keyslot', dataset: 'tank/finance-encrypted', unlockMode: 'tpm2+passphrase', pcrBank: [0, 7] },
  });
  assert.equal(zfsDeny.status, 403);
  assert.equal(zfsDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const zfsBadDs = await apiFetch('/api/zfs-tpm-keyescrow/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_keyslot', dataset: '../etc/shadow', unlockMode: 'tpm2+passphrase', pcrBank: [0, 7] },
  });
  assert.equal(zfsBadDs.status, 400);
  assert.equal(zfsBadDs.json?.code, 'INVALID_ZFS_DATASET');

  const zfsBadMode = await apiFetch('/api/zfs-tpm-keyescrow/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_keyslot', dataset: 'tank/vault-encrypted', unlockMode: 'plaintext', pcrBank: [0, 7] },
  });
  assert.equal(zfsBadMode.status, 400);
  assert.equal(zfsBadMode.json?.code, 'INVALID_UNLOCK_MODE');

  const zfsBadPcr = await apiFetch('/api/zfs-tpm-keyescrow/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_keyslot', dataset: 'tank/vault-encrypted', unlockMode: 'tpm2+passphrase', pcrBank: [0, 99] },
  });
  assert.equal(zfsBadPcr.status, 400);
  assert.equal(zfsBadPcr.json?.code, 'INVALID_PCR_BANK');

  const zfsWeakPhrase = await apiFetch('/api/zfs-tpm-keyescrow/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'rotate_escrow_key', dataset: 'tank/vault-encrypted', recoveryPhrase: 'short123' },
  });
  assert.equal(zfsWeakPhrase.status, 400);
  assert.equal(zfsWeakPhrase.json?.code, 'WEAK_PASSPHRASE_ESCROW');

  const zfsSaveOk = await apiFetch('/api/zfs-tpm-keyescrow/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_keyslot', dataset: 'tank/finance-encrypted', unlockMode: 'tpm2+passphrase', pcrBank: [0, 2, 7] },
  });
  assert.equal(zfsSaveOk.status, 200);
  assert.ok(zfsSaveOk.json?.datasets?.some((d) => d.dataset === 'tank/finance-encrypted'));

  const zfsRotateOk = await apiFetch('/api/zfs-tpm-keyescrow/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'rotate_escrow_key', dataset: 'tank/finance-encrypted', recoveryPhrase: 'Pluvialis-Apricaria-2026-Escrow!#' },
  });
  assert.equal(zfsRotateOk.status, 200);
  assert.match(zfsRotateOk.json?.fingerprint || '', /^[a-f0-9]{64}$/);

  // 2. Time-Machine, Borg & Restic Client Backup Hub API
  const bkpStatus = await apiFetch('/api/client-backup-hub/status', { token: stdToken });
  assert.equal(bkpStatus.status, 200);
  assert.equal(bkpStatus.json?.version, '3.24.0');

  const bkpRpt = await apiFetch('/api/client-backup-hub/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'client_backup_report' },
  });
  assert.equal(bkpRpt.status, 200);
  assert.match(bkpRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(bkpRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const bkpDeny = await apiFetch('/api/client-backup-hub/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'register_client', name: 'Studio-iMac', protocol: 'timemachine', repoPath: '/tank/backups/timemachine/imac', quotaGb: 1000 },
  });
  assert.equal(bkpDeny.status, 403);
  assert.equal(bkpDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const bkpBadProto = await apiFetch('/api/client-backup-hub/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'register_client', name: 'Bad', protocol: 'ftp', repoPath: '/tank/backups/ftp/bad', quotaGb: 500 },
  });
  assert.equal(bkpBadProto.status, 400);
  assert.equal(bkpBadProto.json?.code, 'INVALID_CLIENT_PROTOCOL');

  const bkpBadQuota = await apiFetch('/api/client-backup-hub/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'register_client', name: 'Tiny', protocol: 'borg', repoPath: '/tank/backups/borg/tiny', quotaGb: 5 },
  });
  assert.equal(bkpBadQuota.status, 400);
  assert.equal(bkpBadQuota.json?.code, 'INVALID_BACKUP_QUOTA');

  const bkpBadPath = await apiFetch('/api/client-backup-hub/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'register_client', name: 'Evil', protocol: 'restic', repoPath: '/etc/shadow', quotaGb: 500 },
  });
  assert.equal(bkpBadPath.status, 400);
  assert.equal(bkpBadPath.json?.code, 'INVALID_CLIENT_PATH');

  const bkpMissing = await apiFetch('/api/client-backup-hub/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'verify_repo', clientId: 'cli-does-not-exist' },
  });
  assert.equal(bkpMissing.status, 400);
  assert.equal(bkpMissing.json?.code, 'CLIENT_NOT_FOUND');

  const bkpOk = await apiFetch('/api/client-backup-hub/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'register_client', name: 'Mac Mini M4', protocol: 'timemachine', repoPath: '/tank/backups/timemachine/mac-mini', quotaGb: 1200 },
  });
  assert.equal(bkpOk.status, 200);
  assert.ok(bkpOk.json?.clients?.some((c) => c.repoPath === '/tank/backups/timemachine/mac-mini'));

  const bkpVerifyOk = await apiFetch('/api/client-backup-hub/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'verify_repo', clientId: bkpOk.json.client.id },
  });
  assert.equal(bkpVerifyOk.status, 200);

  // 3. LAN DNS, Ad-Blocker & Split-Horizon DHCP Studio API
  const dnsStatus = await apiFetch('/api/lan-dns-adblock/status', { token: stdToken });
  assert.equal(dnsStatus.status, 200);
  assert.equal(dnsStatus.json?.version, '3.24.0');

  const dnsRpt = await apiFetch('/api/lan-dns-adblock/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'dns_report' },
  });
  assert.equal(dnsRpt.status, 200);
  assert.match(dnsRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(dnsRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const dnsDeny = await apiFetch('/api/lan-dns-adblock/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'upsert_dns_record', hostname: 'photos.lan', ipv4: '192.168.10.25' },
  });
  assert.equal(dnsDeny.status, 403);
  assert.equal(dnsDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const dnsBadHost = await apiFetch('/api/lan-dns-adblock/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_dns_record', hostname: 'google.com', ipv4: '192.168.10.25' },
  });
  assert.equal(dnsBadHost.status, 400);
  assert.equal(dnsBadHost.json?.code, 'INVALID_DNS_HOSTNAME');

  const dnsBadIp = await apiFetch('/api/lan-dns-adblock/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_dns_record', hostname: 'photos.lan', ipv4: '8.8.8.8' },
  });
  assert.equal(dnsBadIp.status, 400);
  assert.equal(dnsBadIp.json?.code, 'INVALID_LAN_IPV4');

  const dnsBadMac = await apiFetch('/api/lan-dns-adblock/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_dhcp_lease', hostname: 'printer-01', ipv4: '192.168.10.60', mac: 'not-a-mac' },
  });
  assert.equal(dnsBadMac.status, 400);
  assert.equal(dnsBadMac.json?.code, 'INVALID_MAC_ADDRESS');

  const dnsRecOk = await apiFetch('/api/lan-dns-adblock/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_dns_record', hostname: 'photos.lan', ipv4: '192.168.10.25', splitHorizon: true },
  });
  assert.equal(dnsRecOk.status, 200);
  assert.ok(dnsRecOk.json?.records?.some((r) => r.hostname === 'photos.lan'));

  const dnsLeaseOk = await apiFetch('/api/lan-dns-adblock/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_dhcp_lease', hostname: 'switch-core', ipv4: '192.168.10.2', mac: 'aa:bb:cc:dd:ee:02' },
  });
  assert.equal(dnsLeaseOk.status, 200);
  assert.ok(dnsLeaseOk.json?.leases?.some((l) => l.mac === 'aa:bb:cc:dd:ee:02'));

  // 4. Local Container Registry, Pacman LAN-Cache & Git Mirror API
  const mirStatus = await apiFetch('/api/local-registry-mirror/status', { token: stdToken });
  assert.equal(mirStatus.status, 200);
  assert.equal(mirStatus.json?.version, '3.24.0');

  const mirRpt = await apiFetch('/api/local-registry-mirror/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'mirror_report' },
  });
  assert.equal(mirRpt.status, 200);
  assert.match(mirRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(mirRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const mirDeny = await apiFetch('/api/local-registry-mirror/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'upsert_mirror', name: 'GHCR Proxy', kind: 'oci-registry', upstreamUrl: 'https://ghcr.io', cacheQuotaGb: 200 },
  });
  assert.equal(mirDeny.status, 403);
  assert.equal(mirDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const mirBadKind = await apiFetch('/api/local-registry-mirror/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_mirror', name: 'Bad', kind: 'npm-proxy', upstreamUrl: 'https://registry.npmjs.org', cacheQuotaGb: 50 },
  });
  assert.equal(mirBadKind.status, 400);
  assert.equal(mirBadKind.json?.code, 'INVALID_MIRROR_KIND');

  const mirSsrf = await apiFetch('/api/local-registry-mirror/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_mirror', name: 'SSRF', kind: 'oci-registry', upstreamUrl: 'http://169.254.169.254/latest/meta-data', cacheQuotaGb: 100 },
  });
  assert.equal(mirSsrf.status, 400);
  assert.equal(mirSsrf.json?.code, 'SSRF_UPSTREAM_BLOCKED');

  const mirBadQuota = await apiFetch('/api/local-registry-mirror/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_mirror', name: 'Huge', kind: 'pacman-cache', upstreamUrl: 'https://geo.mirror.pkgbuild.com', cacheQuotaGb: 99999 },
  });
  assert.equal(mirBadQuota.status, 400);
  assert.equal(mirBadQuota.json?.code, 'INVALID_CACHE_QUOTA');

  const mirOk = await apiFetch('/api/local-registry-mirror/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_mirror', name: 'GHCR Pull-Through', kind: 'oci-registry', upstreamUrl: 'https://ghcr.io', cacheQuotaGb: 180 },
  });
  assert.equal(mirOk.status, 200);
  assert.ok(mirOk.json?.mirrors?.some((m) => m.name === 'GHCR Pull-Through'));

  // 5. KVM Cloud-Init Templates, Test Clones & Lab Sandboxes API
  const sbxStatus = await apiFetch('/api/kvm-cloudinit-sandbox/status', { token: stdToken });
  assert.equal(sbxStatus.status, 200);
  assert.equal(sbxStatus.json?.version, '3.24.0');

  const sbxRpt = await apiFetch('/api/kvm-cloudinit-sandbox/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'sandbox_report' },
  });
  assert.equal(sbxRpt.status, 200);
  assert.match(sbxRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(sbxRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const sbxDeny = await apiFetch('/api/kvm-cloudinit-sandbox/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'create_sandbox', name: 'arch-test-03', template: 'arch-minimal', vcpus: 2, ramMb: 2048, vlanId: 95 },
  });
  assert.equal(sbxDeny.status, 403);
  assert.equal(sbxDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const sbxBadTpl = await apiFetch('/api/kvm-cloudinit-sandbox/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'create_sandbox', name: 'bad-tpl', template: 'windows-xp', vcpus: 2, ramMb: 2048, vlanId: 95 },
  });
  assert.equal(sbxBadTpl.status, 400);
  assert.equal(sbxBadTpl.json?.code, 'INVALID_SANDBOX_TEMPLATE');

  const sbxBadRes = await apiFetch('/api/kvm-cloudinit-sandbox/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'create_sandbox', name: 'too-big', template: 'debian-12', vcpus: 64, ramMb: 131072, vlanId: 95 },
  });
  assert.equal(sbxBadRes.status, 400);
  assert.equal(sbxBadRes.json?.code, 'INVALID_SANDBOX_RESOURCES');

  const sbxProdProtect = await apiFetch('/api/kvm-cloudinit-sandbox/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'destroy_sandbox', sandboxId: 'vm-prod-erp-01' },
  });
  assert.equal(sbxProdProtect.status, 400);
  assert.equal(sbxProdProtect.json?.code, 'PRODUCTION_VM_PROTECTED');

  const sbxOk = await apiFetch('/api/kvm-cloudinit-sandbox/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'create_sandbox', name: 'arch-test-03', template: 'arch-minimal', vcpus: 2, ramMb: 2048, vlanId: 95 },
  });
  assert.equal(sbxOk.status, 200);
  assert.ok(sbxOk.json?.sandbox?.id?.startsWith('sbx-'));

  const sbxRollback = await apiFetch('/api/kvm-cloudinit-sandbox/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'rollback_sandbox', sandboxId: sbxOk.json.sandbox.id },
  });
  assert.equal(sbxRollback.status, 200);
});

test('66. v3.24.0 Glacia Kalcario: Bare-Metal-PXE/Burn-In, NVR/Frigate, Smart-Home Gateway & Edge AI Console APIs (401 Auth + Root RBAC + Safety Guards + Mutations)', async () => {
  const stdToken = nonRootToken;
  assert.ok(stdToken);

  // 0. Unauthenticated requests must fail with 401
  for (const ep of [
    '/api/pxe-baremetal/status',
    '/api/nvr-frigate/status',
    '/api/smarthome-gateway/status',
    '/api/edge-ai-console/status',
  ]) {
    const unauth = await apiFetch(ep);
    assert.equal(unauth.status, 401, `Expected 401 on ${ep}`);
  }

  // 1. Bare-Metal-PXE-Netboot, UEFI-Secure-Boot & Hardware-Burn-In API
  const pxeStatus = await apiFetch('/api/pxe-baremetal/status', { token: stdToken });
  assert.equal(pxeStatus.status, 200);
  assert.equal(pxeStatus.json?.version, '3.24.0');
  assert.equal(pxeStatus.json?.codename, 'Glacia Kalcario');

  const pxeRpt = await apiFetch('/api/pxe-baremetal/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'baremetal_report' },
  });
  assert.equal(pxeRpt.status, 200);
  assert.match(pxeRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(pxeRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const pxeDeny = await apiFetch('/api/pxe-baremetal/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'upsert_pxe_client', hostname: 'node-pxe-03', mac: '52:54:00:aa:bb:33', ip: '192.168.10.93' },
  });
  assert.equal(pxeDeny.status, 403);
  assert.equal(pxeDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const pxeBadClient = await apiFetch('/api/pxe-baremetal/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_pxe_client', hostname: 'bad-node', mac: 'not-a-mac', ip: '8.8.8.8' },
  });
  assert.equal(pxeBadClient.status, 400);
  assert.equal(pxeBadClient.json?.code, 'INVALID_PXE_CLIENT');

  const pxeBootProtect = await apiFetch('/api/pxe-baremetal/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'schedule_burnin', devicePath: '/dev/nvme0n1', profile: 'badblocks-destructive-new-disk' },
  });
  assert.equal(pxeBootProtect.status, 400);
  assert.equal(pxeBootProtect.json?.code, 'BOOT_DISK_PROTECTED');

  const pxeClientOk = await apiFetch('/api/pxe-baremetal/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_pxe_client', hostname: 'node-pxe-03', mac: '52:54:00:aa:bb:33', ip: '192.168.10.93', imageId: 'arch-linux-netboot' },
  });
  assert.equal(pxeClientOk.status, 200);
  assert.ok(pxeClientOk.json?.clients?.some((c) => c.mac === '52:54:00:aa:bb:33'));

  const pxeBurnOk = await apiFetch('/api/pxe-baremetal/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'schedule_burnin', devicePath: '/dev/disk/by-id/ata-ST16000NM001G-STAGING99', model: 'Seagate Exos 16TB', profile: 'smart-long-non-destructive' },
  });
  assert.equal(pxeBurnOk.status, 200);
  assert.ok(pxeBurnOk.json?.burnInJobs?.some((j) => j.devicePath.includes('STAGING99')));

  // 2. Lokales NVR-Kamera- & Frigate-Aufnahme-Studio API
  const nvrStatus = await apiFetch('/api/nvr-frigate/status', { token: stdToken });
  assert.equal(nvrStatus.status, 200);
  assert.equal(nvrStatus.json?.version, '3.24.0');

  const nvrRpt = await apiFetch('/api/nvr-frigate/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'nvr_report' },
  });
  assert.equal(nvrRpt.status, 200);
  assert.match(nvrRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(nvrRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const nvrDeny = await apiFetch('/api/nvr-frigate/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'upsert_camera', name: 'Terrasse', rtspUrl: 'rtsp://192.168.10.85:554/stream1' },
  });
  assert.equal(nvrDeny.status, 403);
  assert.equal(nvrDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const nvrBadRtsp = await apiFetch('/api/nvr-frigate/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_camera', name: 'ExternalCam', rtspUrl: 'rtsp://8.8.8.8:554/stream1' },
  });
  assert.equal(nvrBadRtsp.status, 400);
  assert.equal(nvrBadRtsp.json?.code, 'INVALID_LAN_RTSP');

  const nvrCamOk = await apiFetch('/api/nvr-frigate/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'upsert_camera', name: 'Terrasse West', rtspUrl: 'rtsp://192.168.10.85:554/stream1', zfsDataset: 'tank/nvr-recordings/terrasse', retentionDays: 21 },
  });
  assert.equal(nvrCamOk.status, 200);
  assert.ok(nvrCamOk.json?.cameras?.some((c) => c.name === 'Terrasse West'));

  const nvrDetOk = await apiFetch('/api/nvr-frigate/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'set_detector', detector: 'coral-usb' },
  });
  assert.equal(nvrDetOk.status, 200);
  assert.equal(nvrDetOk.json?.detector, 'coral-usb');

  // 3. Smart-Home-, MQTT-, Zigbee- & Matter-Gateway-Zentrale API
  const shStatus = await apiFetch('/api/smarthome-gateway/status', { token: stdToken });
  assert.equal(shStatus.status, 200);
  assert.equal(shStatus.json?.version, '3.24.0');

  const shRpt = await apiFetch('/api/smarthome-gateway/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'smarthome_report' },
  });
  assert.equal(shRpt.status, 200);
  assert.match(shRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(shRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const shDeny = await apiFetch('/api/smarthome-gateway/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'save_broker', zigbeeChannel: 20 },
  });
  assert.equal(shDeny.status, 403);
  assert.equal(shDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const shBadSerial = await apiFetch('/api/smarthome-gateway/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'save_broker', zigbeeCoordinatorPath: '/etc/passwd' },
  });
  assert.equal(shBadSerial.status, 400);
  assert.equal(shBadSerial.json?.code, 'INVALID_SERIAL_PATH');

  const shSaveOk = await apiFetch('/api/smarthome-gateway/action', {
    method: 'POST',
    token: adminToken,
    body: {
      action: 'save_broker',
      zigbeeCoordinatorPath: '/dev/serial/by-id/usb-SMLIGHT_SLZB-06_Zigbee-if00-port0',
      zigbeeChannel: 20,
      matterOtbrEnabled: true,
    },
  });
  assert.equal(shSaveOk.status, 200);
  assert.equal(shSaveOk.json?.broker?.zigbeeChannel, 20);

  // 4. Lokale Edge-KI-Konsole (Ollama, Whisper & OCR-Suche) API
  const aiStatus = await apiFetch('/api/edge-ai-console/status', { token: stdToken });
  assert.equal(aiStatus.status, 200);
  assert.equal(aiStatus.json?.version, '3.24.0');

  const aiRpt = await apiFetch('/api/edge-ai-console/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'edge_ai_report' },
  });
  assert.equal(aiRpt.status, 200);
  assert.match(aiRpt.json?.sha256 || '', /^[a-f0-9]{64}$/);
  assert.match(aiRpt.json?.reportText || '', /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const aiDeny = await apiFetch('/api/edge-ai-console/action', {
    method: 'POST',
    token: stdToken,
    body: { action: 'queue_ocr_whisper', kind: 'ocr-index', sourcePath: '/mnt/storage/scans/2026' },
  });
  assert.equal(aiDeny.status, 403);
  assert.equal(aiDeny.json?.error, 'ROOT_CONTEXT_REQUIRED');

  const aiBadPath = await apiFetch('/api/edge-ai-console/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'queue_ocr_whisper', kind: 'ocr-index', sourcePath: '/etc/shadow' },
  });
  assert.equal(aiBadPath.status, 400);
  assert.equal(aiBadPath.json?.code, 'INVALID_STORAGE_PATH');

  const aiJobOk = await apiFetch('/api/edge-ai-console/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'queue_ocr_whisper', kind: 'whisper-audio', sourcePath: '/mnt/storage/meetings/2026-q4', language: 'de' },
  });
  assert.equal(aiJobOk.status, 200);
  assert.ok(aiJobOk.json?.jobs?.some((j) => j.sourcePath === '/mnt/storage/meetings/2026-q4'));

  const aiToggleOk = await apiFetch('/api/edge-ai-console/action', {
    method: 'POST',
    token: adminToken,
    body: { action: 'toggle_model', tag: 'llama3.2:8b-instruct-q4_K_M' },
  });
  assert.equal(aiToggleOk.status, 200);
});












