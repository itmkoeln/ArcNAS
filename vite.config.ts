import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

interface ArctisVersionMeta {
  version: string;
  codename: string;
  builtAt?: string;
}

function readLiveArctisVersion(): ArctisVersionMeta {
  try {
    const serverSrc = fs.readFileSync(path.resolve(__dirname, 'src/server/arctis-server.mjs'), 'utf8');
    const vm = serverSrc.match(/const\s+API_VERSION\s*=\s*['"]([^'"]+)['"]/);
    const cm = serverSrc.match(/const\s+CODENAME\s*=\s*['"]([^'"]+)['"]/);
    return {
      version: vm?.[1] || '0.0.0',
      codename: cm?.[1] || 'ArctisOS',
    };
  } catch {
    return { version: '0.0.0', codename: 'ArctisOS' };
  }
}

function readBundleVersionMeta(): ArctisVersionMeta | null {
  const metaCandidates = [
    path.resolve(__dirname, 'dist/webui-version.json'),
    path.resolve(__dirname, 'public/arctisos-webui-version.json'),
  ].filter((p) => fs.existsSync(p));
  metaCandidates.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  for (const p of metaCandidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && typeof parsed.version === 'string') {
        return parsed as ArctisVersionMeta;
      }
    } catch {
      // Try next metadata candidate
    }
  }
  return null;
}

function buildPosixTarBuffer(
  rootDir: string,
  skipBasenames: Set<string>,
  skipRelPaths: Set<string> = new Set()
): Buffer {
  const chunks: Buffer[] = [];
  const mtime = Math.floor(Date.now() / 1000);

  const writeOctal = (buf: Buffer, offset: number, length: number, value: number) => {
    const str = value.toString(8).padStart(length - 1, '0');
    buf.write(str, offset, length - 1, 'ascii');
    buf[offset + length - 1] = 0;
  };

  const walk = (dir: string, relBase: string) => {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skipBasenames.has(dirent.name)) continue;
      const fullPath = path.join(dir, dirent.name);
      const relPath = relBase ? `${relBase}/${dirent.name}` : dirent.name;
      if (skipRelPaths.has(relPath)) continue;
      if (dirent.isDirectory()) {
        walk(fullPath, relPath);
      } else if (dirent.isFile()) {
        const data = fs.readFileSync(fullPath);
        const tarPath = `dist/${relPath}`;
        const header = Buffer.alloc(512, 0);
        let name = tarPath;
        let prefix = '';
        if (Buffer.byteLength(name, 'utf8') > 100) {
          const idx = name.lastIndexOf('/', 155);
          if (idx > 0) {
            prefix = name.slice(0, idx);
            name = name.slice(idx + 1);
          }
        }
        header.write(name, 0, Math.min(Buffer.byteLength(name, 'utf8'), 100), 'utf8');
        writeOctal(header, 100, 8, 0o644);
        writeOctal(header, 108, 8, 0);
        writeOctal(header, 116, 8, 0);
        writeOctal(header, 124, 12, data.length);
        writeOctal(header, 136, 12, mtime);
        header.fill(0x20, 148, 156);
        header[156] = 0x30; // '0'
        header.write('ustar', 257, 5, 'ascii');
        header[262] = 0;
        header[263] = 0x30;
        header[264] = 0x30;
        header.write('root', 265, 4, 'ascii');
        header.write('root', 297, 4, 'ascii');
        if (prefix) {
          header.write(prefix, 345, Math.min(Buffer.byteLength(prefix, 'utf8'), 155), 'utf8');
        }
        let checksum = 0;
        for (let i = 0; i < 512; i++) checksum += header[i];
        writeOctal(header, 148, 7, checksum);
        header[155] = 0x20;

        chunks.push(header, data);
        const rem = data.length % 512;
        if (rem !== 0) chunks.push(Buffer.alloc(512 - rem, 0));
      }
    }
  };

  walk(rootDir, '');
  chunks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(chunks);
}

let inFlightBundleRebuild: Promise<void> | null = null;

function ensureFreshWebUiBundleOnDisk(): Promise<void> {
  const liveMeta = readLiveArctisVersion();
  const bundleMeta = readBundleVersionMeta();
  const bundleExists =
    fs.existsSync(path.resolve(__dirname, 'dist/arctisos-webui-bundle.bin')) ||
    fs.existsSync(path.resolve(__dirname, 'public/arctisos-webui-bundle.bin'));

  if (bundleExists && bundleMeta && bundleMeta.version === liveMeta.version) {
    return Promise.resolve();
  }

  if (!inFlightBundleRebuild) {
    inFlightBundleRebuild = new Promise<void>((resolve) => {
      const viteBin = path.resolve(__dirname, 'node_modules/.bin/vite');
      const cmd = fs.existsSync(viteBin) ? viteBin : 'npx';
      const args = fs.existsSync(viteBin) ? ['build'] : ['vite', 'build'];
      execFile(
        cmd,
        args,
        { cwd: __dirname, timeout: 180_000, maxBuffer: 16 * 1024 * 1024 },
        () => {
          inFlightBundleRebuild = null;
          resolve();
        }
      );
    });
  }
  return inFlightBundleRebuild;
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'sw-push.js',
        ],
        manifest: {
          id: '/',
          name: 'ArctisOS NAS Konsole',
          short_name: 'ArctisOS',
          description:
            'Arch-Linux-NAS-Steuerzentrale im OLED-Design mit Mobile-Notfallkonsole, ZFS/Btrfs, Flottenverwaltung und Live-Alerts.',
          theme_color: '#000000',
          background_color: '#000000',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/sw-push.js'],
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/arctisos-dist.tar.gz',
            '**/arctisos-webui-bundle.bin',
            '**/arctisos-webui-version.json',
          ],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//, /^\/arctisos-/],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ and builds version-stamped arctisos-dist.tar.gz + arctisos-webui-bundle.bin
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
            const srcConsole = path.join(srcAssets, 'console');
            if (fs.existsSync(srcConsole)) {
              fs.cpSync(srcConsole, path.join(distDir, 'assets/console'), {
                recursive: true,
                force: true,
              });
            }
          }
          const serverSrc = path.resolve(__dirname, 'src/server/arctis-server.mjs');
          if (fs.existsSync(distDir) && fs.existsSync(serverSrc)) {
            fs.copyFileSync(serverSrc, path.join(distDir, 'arctis-server.mjs'));
          }

          if (fs.existsSync(path.join(distDir, 'index.html'))) {
            const liveMeta = readLiveArctisVersion();
            const versionPayload: ArctisVersionMeta = {
              version: liveMeta.version,
              codename: liveMeta.codename,
              builtAt: new Date().toISOString(),
            };
            const versionJson = JSON.stringify(versionPayload, null, 2);
            fs.writeFileSync(path.join(distDir, 'webui-version.json'), versionJson);

            const tarBuf = buildPosixTarBuffer(
              distDir,
              new Set([
                'arctisos-dist.tar.gz',
                'arctisos-webui-bundle.bin',
                'arctisos-webui-version.json',
                'aistudio',
              ]),
              new Set(['src/assets/images'])
            );
            const gzBuf = zlib.gzipSync(tarBuf, { level: 9 });
            const publicDir = path.resolve(__dirname, 'public');
            fs.mkdirSync(publicDir, { recursive: true });
            fs.writeFileSync(path.join(distDir, 'arctisos-dist.tar.gz'), gzBuf);
            fs.writeFileSync(path.join(distDir, 'arctisos-webui-bundle.bin'), gzBuf);
            fs.writeFileSync(path.join(publicDir, 'arctisos-dist.tar.gz'), gzBuf);
            fs.writeFileSync(path.join(publicDir, 'arctisos-webui-bundle.bin'), gzBuf);
            fs.writeFileSync(path.join(publicDir, 'arctisos-webui-version.json'), versionJson);
          }
        },
      },
      {
        name: 'serve-arctis-webui-bundle-raw',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath === '/dev-sw.js' || urlPath === '/sw.js') {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
              res.end(
                `self.addEventListener('install', () => self.skipWaiting());\n` +
                  `self.addEventListener('activate', (event) => {\n` +
                  `  event.waitUntil((\n` +
                  `    async () => {\n` +
                  `      try { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); } catch {}\n` +
                  `      await self.registration.unregister();\n` +
                  `      const clients = await self.clients.matchAll({ type: 'window' });\n` +
                  `      for (const client of clients) { try { client.navigate(client.url); } catch {} }\n` +
                  `    }\n` +
                  `  )());\n` +
                  `});\n`
              );
              return;
            }
            if (urlPath === '/arctisos-webui-version.json') {
              const meta = readBundleVersionMeta() || readLiveArctisVersion();
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
              res.end(JSON.stringify(meta));
              return;
            }
            if (
              urlPath === '/arctisos-webui-bundle.bin' ||
              urlPath === '/arctisos-dist.tar.gz'
            ) {
              ensureFreshWebUiBundleOnDisk()
                .then(() => {
                  const candidates = [
                    path.resolve(__dirname, 'dist/arctisos-webui-bundle.bin'),
                    path.resolve(__dirname, 'dist/arctisos-dist.tar.gz'),
                    path.resolve(__dirname, 'public/arctisos-webui-bundle.bin'),
                    path.resolve(__dirname, 'public/arctisos-dist.tar.gz'),
                  ].filter((p) => fs.existsSync(p));
                  candidates.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
                  const filePath = candidates[0];
                  if (filePath && fs.existsSync(filePath)) {
                    const stat = fs.statSync(filePath);
                    const meta = readBundleVersionMeta();
                    const live = readLiveArctisVersion();
                    res.statusCode = 200;
                    res.setHeader('Content-Type', 'application/octet-stream');
                    res.setHeader('Content-Length', String(stat.size));
                    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
                    res.setHeader('X-Arctis-Bundle-Version', meta?.version || 'unknown');
                    res.setHeader('X-Arctis-Bundle-Codename', meta?.codename || 'unknown');
                    res.setHeader('X-Arctis-Live-Version', live.version);
                    if (meta?.builtAt) {
                      res.setHeader('X-Arctis-Bundle-Built-At', meta.builtAt);
                    }
                    res.setHeader(
                      'Content-Disposition',
                      'attachment; filename="arctisos-dist.tar.gz"'
                    );
                    if (req.method === 'HEAD') {
                      res.end();
                      return;
                    }
                    fs.createReadStream(filePath).pipe(res);
                    return;
                  }
                  next();
                })
                .catch(() => next());
              return;
            }
            next();
          });
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 8000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-')) {
              return 'vendor-charts';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('node_modules/jspdf') || id.includes('node_modules/qrcode')) {
              return 'vendor-export';
            }
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('/src/utils/archIsoGenerators') || id.includes('/src/server/arctis-server.mjs')) {
              return 'arctis-iso-generators';
            }
            if (id.includes('/src/data/')) {
              return 'arctis-catalogs';
            }
            if (
              id.includes('SnapshotDiffSearchModal') ||
              id.includes('MaintenanceAutopilotModal') ||
              id.includes('EnergyPvAutopilotModal') ||
              id.includes('FleetMeshRolloutModal') ||
              id.includes('HwNvmeZfsDiagnosticsModal') ||
              id.includes('LocalFulltextSearchModal') ||
              id.includes('FamilyQuotaSharesModal') ||
              id.includes('GlobalActivityTimelineModal') ||
              id.includes('CapacityRaidPlannerModal') ||
              id.includes('GpuPassthroughStudioModal') ||
              id.includes('ComposeProxyTlsModal') ||
              id.includes('DualNasFailoverModal') ||
              id.includes('WebhookNotifyRouterModal') ||
              id.includes('SecurityHardeningGuardModal') ||
              id.includes('AirGapBackupVaultModal') ||
              id.includes('DiskMigrationWizardModal') ||
              id.includes('LivePerfBottleneckModal') ||
              id.includes('LocalMediaOcrPipelineModal') ||
              id.includes('ZfsTpmKeyEscrowModal') ||
              id.includes('ClientBackupHubModal') ||
              id.includes('LanDnsAdblockModal') ||
              id.includes('LocalRegistryMirrorModal') ||
              id.includes('KvmCloudInitSandboxModal') ||
              id.includes('LiveTopologyStudioModal') ||
              id.includes('GithubOtaUpdaterModal') ||
              id.includes('RcloneCloudSyncModal') ||
              id.includes('KvmSnapshotStudioModal') ||
              id.includes('ObservabilityStackModal') ||
              id.includes('ZeroTrustSiemModal')
            ) {
              return 'arctis-studios-lazy';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
