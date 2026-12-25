#!/usr/bin/env node
/**
 * ArctisOS NAS — Mainline Offline Archiso Profile Generator (CLI / GitHub Actions)
 *
 * Uses the exact same `generateArchIsoProjectFiles()` generator as the WebGUI ISO Builder,
 * pre-configured for the official ArctisOS Mainline Offline ISO:
 *   - ArctisOS Version: synced from ARCTIS_CURRENT_VERSION
 *   - Kernel: Arch Linux Mainline (`linux`)
 *   - Root-FS: Btrfs
 *   - SquashFS Compression: XZ (`xz`)
 *   - Language & Keymap: DE-DE Deutsch (`de_DE.UTF-8` / `de-latin1`)
 *   - Timezone: `Europe/Berlin`
 *   - All Offline ISO settings enabled (Local Pacman Offline Repo, K3s Airgap, RustFS S3,
 *     Embedded Live WebGUI `arctisos-dist.tar.gz`, SecureBoot Shim, Hypervisor Agents,
 *     NIC/Chipset/GPU drivers, PXE hooks, mkinitcpio Auto-Heal, In-Place Upgrade & Rescue Failback)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = process.cwd();

function parseArgs(argv) {
  const args = {
    out: path.resolve(ROOT, 'archiso-build'),
    kernel: 'linux',
    rootfs: 'Btrfs',
    compression: 'xz',
    locale: 'de_DE.UTF-8',
    keymap: 'de-latin1',
    timezone: 'Europe/Berlin',
    offline: true,
    isoName: 'arctis-os-nas-mainline',
    isoLabel: 'ARCTISOS_MAINLINE',
    bundle: '',
  };

  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    const next = argv[i + 1];
    if (token === '--out' && next) {
      args.out = path.resolve(ROOT, next);
      i += 1;
    } else if (token === '--kernel' && next) {
      args.kernel = next;
      i += 1;
    } else if (token === '--rootfs' && next) {
      args.rootfs = next;
      i += 1;
    } else if (token === '--compression' && next) {
      args.compression = next;
      i += 1;
    } else if (token === '--locale' && next) {
      args.locale = next;
      i += 1;
    } else if (token === '--keymap' && next) {
      args.keymap = next;
      i += 1;
    } else if (token === '--timezone' && next) {
      args.timezone = next;
      i += 1;
    } else if (token === '--offline' && next) {
      args.offline = next !== 'false' && next !== '0';
      i += 1;
    } else if (token === '--iso-name' && next) {
      args.isoName = next;
      i += 1;
    } else if (token === '--iso-label' && next) {
      args.isoLabel = next;
      i += 1;
    } else if (token === '--bundle' && next) {
      args.bundle = path.resolve(ROOT, next);
      i += 1;
    }
  }
  return args;
}

async function loadGeneratorBundle() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arctis-iso-gen-'));
  const entryFile = path.join(tmpDir, 'entry.ts');
  const outFile = path.join(tmpDir, 'bundle.mjs');

  fs.writeFileSync(
    entryFile,
    [
      `export { INITIAL_NAS_STATE } from ${JSON.stringify(path.join(ROOT, 'src/data/initialNasState.ts'))};`,
      `export { ARCTIS_CURRENT_VERSION, ARCTIS_CURRENT_CODENAME } from ${JSON.stringify(path.join(ROOT, 'src/data/releaseHistory.ts'))};`,
      `export { generateArchIsoProjectFiles } from ${JSON.stringify(path.join(ROOT, 'src/utils/archIsoGenerators.ts'))};`,
    ].join('\n')
  );

  await esbuild.build({
    entryPoints: [entryFile],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    packages: 'external',
    define: {
      'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production', BASE_URL: '/' }),
    },
    plugins: [
      {
        name: 'vite-raw-loader',
        setup(build) {
          build.onResolve({ filter: /\?raw$/ }, (args) => ({
            path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, '')),
            namespace: 'vite-raw',
          }));
          build.onLoad({ filter: /.*/, namespace: 'vite-raw' }, (args) => ({
            contents: `export default ${JSON.stringify(fs.readFileSync(args.path, 'utf8'))};`,
            loader: 'js',
          }));
        },
      },
      {
        name: 'stub-static-assets',
        setup(build) {
          build.onLoad({ filter: /\.(jpg|jpeg|png|webp|gif|svg|css)$/ }, (args) => ({
            contents: `export default ${JSON.stringify(`/assets/${path.basename(args.path)}`)};`,
            loader: 'js',
          }));
        },
      },
      {
        name: 'stub-import-meta-glob',
        setup(build) {
          build.onLoad({ filter: /releaseHistory\.ts$/ }, (args) => {
            const raw = fs.readFileSync(args.path, 'utf8');
            const patched = raw.replace(
              /import\.meta\.glob<string>\([\s\S]*?\);/,
              '({} as Record<string, string>);'
            );
            return { contents: patched, loader: 'ts' };
          });
        },
      },
    ],
  });

  const mod = await import(pathToFileURL(outFile).href);
  return { mod, tmpDir };
}

async function main() {
  const opts = parseArgs(process.argv);
  const { mod, tmpDir } = await loadGeneratorBundle();

  try {
    const { INITIAL_NAS_STATE, ARCTIS_CURRENT_VERSION, ARCTIS_CURRENT_CODENAME, generateArchIsoProjectFiles } = mod;

    const validKernels = new Set(['linux', 'linux-lts', 'linux-zen']);
    const validRootFs = new Set(['Btrfs', 'ZFS', 'XFS']);
    const validComp = new Set(['xz', 'zstd', 'lz4']);

    const kernelFlavor = validKernels.has(opts.kernel) ? opts.kernel : 'linux';
    const rootFsType = validRootFs.has(opts.rootfs) ? opts.rootfs : 'Btrfs';
    const squashfsCompression = validComp.has(opts.compression) ? opts.compression : 'xz';

    const state = {
      ...INITIAL_NAS_STATE,
      k3s: {
        ...INITIAL_NAS_STATE.k3s,
        enabled: true,
      },
      isoConfig: {
        ...INITIAL_NAS_STATE.isoConfig,
        isoName: opts.isoName,
        isoLabel: opts.isoLabel,
        isoVersion: ARCTIS_CURRENT_VERSION,
        kernelFlavor,
        rootFsType,
        targetInstallDisk: 'auto',
        unattendedInstall: false,
        squashfsCompression,
        locale: opts.locale,
        keymap: opts.keymap,
        timezone: opts.timezone,
        // All Offline ISO & Hardware/Rescue Settings Enabled
        offlineRepoEnabled: opts.offline,
        includeK3sAirgap: opts.offline,
        includeLiveWebGui: true,
        includeSecureBootShim: true,
        includeAllHypervisorAgents: true,
        includeAllNicDkms: true,
        includeZfsRepo: true,
        includePxeInitcpioHooks: true,
        mkinitcpioAutoHeal: true,
        generateSha256: true,
        gpgSignEnabled: false,
        autoLaunchFirstRun: true,
        enableInPlaceUpgrade: true,
        rescueFailbackAutodetect: true,
        autoBootFailbackOnInplaceError: true,
        rescueFailbackCountdownSec: 10,
        rescueFailbackBootMethod: 'auto',
        includeIntelChipsetDrivers: true,
        includeAmdChipsetDrivers: true,
        includeNforceChipsetDrivers: true,
        includeAmdGpuDrivers: true,
        includeIntelHdGpuDrivers: true,
        includeIntelArcGpuDrivers: true,
        nvidiaDriverMode: 'nvidia-open-dkms',
      },
    };

    const files = generateArchIsoProjectFiles(state);
    const rootPrefix = `${state.isoConfig.isoName}-archiso/`;

    fs.rmSync(opts.out, { recursive: true, force: true });
    fs.mkdirSync(opts.out, { recursive: true });

    let writtenCount = 0;
    for (const file of files) {
      const rel = file.path.startsWith(rootPrefix) ? file.path.slice(rootPrefix.length) : file.path;
      const dest = path.join(opts.out, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, file.content, 'utf8');
      if (
        file.executable ||
        rel.endsWith('.sh') ||
        rel.endsWith('server.mjs') ||
        rel.includes('usr/local/bin/')
      ) {
        fs.chmodSync(dest, 0o755);
      }
      writtenCount += 1;
    }

    // Embed prebuilt WebGUI + Live-Host bundle directly into airootfs/root/arctisos-dist.tar.gz
    const bundleCandidates = [
      opts.bundle,
      path.join(ROOT, 'dist/arctisos-dist.tar.gz'),
      path.join(ROOT, 'public/arctisos-dist.tar.gz'),
    ].filter(Boolean);

    let embeddedBundleBytes = 0;
    for (const cand of bundleCandidates) {
      if (fs.existsSync(cand)) {
        const targetBundle = path.join(opts.out, 'airootfs/root/arctisos-dist.tar.gz');
        fs.mkdirSync(path.dirname(targetBundle), { recursive: true });
        fs.copyFileSync(cand, targetBundle);
        embeddedBundleBytes = fs.statSync(targetBundle).size;
        break;
      }
    }

    const manifest = {
      product: 'ArctisOS NAS',
      version: ARCTIS_CURRENT_VERSION,
      codename: ARCTIS_CURRENT_CODENAME,
      channel: 'mainline',
      isoName: state.isoConfig.isoName,
      isoLabel: state.isoConfig.isoLabel,
      kernelFlavor,
      rootFsType,
      squashfsCompression,
      locale: state.isoConfig.locale,
      keymap: state.isoConfig.keymap,
      timezone: state.isoConfig.timezone,
      offlineIsoSettings: {
        offlineRepoEnabled: state.isoConfig.offlineRepoEnabled,
        includeK3sAirgap: state.isoConfig.includeK3sAirgap,
        includeLiveWebGui: state.isoConfig.includeLiveWebGui,
        includeSecureBootShim: state.isoConfig.includeSecureBootShim,
        includeAllHypervisorAgents: state.isoConfig.includeAllHypervisorAgents,
        includeAllNicDkms: state.isoConfig.includeAllNicDkms,
        includeZfsRepo: state.isoConfig.includeZfsRepo,
        includePxeInitcpioHooks: state.isoConfig.includePxeInitcpioHooks,
        mkinitcpioAutoHeal: state.isoConfig.mkinitcpioAutoHeal,
        enableInPlaceUpgrade: state.isoConfig.enableInPlaceUpgrade,
        rescueFailbackAutodetect: state.isoConfig.rescueFailbackAutodetect,
        nvidiaDriverMode: state.isoConfig.nvidiaDriverMode,
      },
      generatedFiles: writtenCount,
      embeddedWebUiBundleBytes: embeddedBundleBytes,
      generatedAt: new Date().toISOString(),
    };

    fs.writeFileSync(
      path.join(opts.out, 'iso-profile-manifest.json'),
      JSON.stringify(manifest, null, 2) + '\n',
      'utf8'
    );

    console.log(
      `[ArctisOS ISO Generator] Profil erstellt: ${opts.out}\n` +
        `  • Produkt:      ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME})\n` +
        `  • Kernel:       ${kernelFlavor} (Mainline)\n` +
        `  • Root-FS:      ${rootFsType}\n` +
        `  • Kompression:  ${squashfsCompression.toUpperCase()}\n` +
        `  • Sprache/Zone: ${state.isoConfig.locale} / ${state.isoConfig.keymap} / ${state.isoConfig.timezone}\n` +
        `  • Offline-ISO:  ${state.isoConfig.offlineRepoEnabled ? 'AKTIV (Pacman-Repo + K3s-Airgap + RustFS + WebGUI)' : 'deaktiviert'}\n` +
        `  • Dateien:      ${writtenCount} Profil-Dateien · WebGUI-Bundle: ${(embeddedBundleBytes / (1024 * 1024)).toFixed(2)} MB`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[ArctisOS ISO Generator] FEHLER:', err);
  process.exit(1);
});
