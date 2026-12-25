import { ARCTIS_CURRENT_VERSION, ARCTIS_LATEST_RELEASE } from '../data/releaseHistory';
import { NetworkInterface } from '../types/nas';
import {
  combineSideBySideAscii,
  GRAYSCALE_CURRENT_ANIMAL_LINES,
  GRAYSCALE_NAS_4BAY_LINES,
  sanitizeAsciiArt,
} from './grayscaleAsciiEngine';

/**
 * Pure 7-bit ASCII art for Esperanto codename animals (safe on Linux VGA tty1 consoles).
 * Always uses the current release's monochrome grayscale animal artwork as primary default.
 */
const ANIMAL_ASCII_BY_KEY: Record<string, string[]> = {
  lagopo: GRAYSCALE_CURRENT_ANIMAL_LINES,
  alcedo: GRAYSCALE_CURRENT_ANIMAL_LINES,
  ermeno: GRAYSCALE_CURRENT_ANIMAL_LINES,
  belugo: GRAYSCALE_CURRENT_ANIMAL_LINES,
  pufino: GRAYSCALE_CURRENT_ANIMAL_LINES,
  leporo: GRAYSCALE_CURRENT_ANIMAL_LINES,
  linko: GRAYSCALE_CURRENT_ANIMAL_LINES,
  leopardo: GRAYSCALE_CURRENT_ANIMAL_LINES,
  pavo: GRAYSCALE_CURRENT_ANIMAL_LINES,
  fenikso: [
    '        __   /\\   __          ',
    '     __/  \\_/o \\_/  \\__       ',
    '    /   __  \\  /  __   \\      ',
    '   /___/  \\__\\/  /  \\___\\     ',
    '      \\___/ /  \\ \\___/        ',
    '           / /\\ \\             ',
    '          / /  \\ \\            ',
    '         /_/    \\_\\           ',
  ],
  elefanto: [
    '        _______               ',
    '     __/       \\__   __       ',
    '    /  /\\     /\\  \\_/  \\      ',
    '   |  |  |   |  |  o    |     ',
    '   |   \\_/   \\_/   ___  |     ',
    '   |__|   ___   |__|  \\ |     ',
    '   |  |  |   |  |  |   \\|     ',
    "   `--'  `---'  `--'    `     ",
  ],
  rinocero: [
    '         _______              ',
    '     ___/       \\___   /\\     ',
    '    /               \\_/  \\    ',
    '   |    .---.     o  ___ /    ',
    '   |   /     \\______/   `     ',
    '   |__|   __   |__|           ',
    '   |  |  |  |  |  |           ',
    "   `--'  `--'  `--'           ",
  ],
  fazano: [
    '              ,---.           ',
    '            _/  o  \\__        ',
    '    .======/   ___   _>       ',
    "   /  ~~~ /   /   `-'         ",
    '  /  ====/   /                ',
    '  `-----\\___/                 ',
    '          ||  ||              ',
    '         _||__||_             ',
  ],
  pelikano: [
    '           .---.              ',
    '          /  o  \\______       ',
    '         |   ___       \\      ',
    '        /   /   `------\'      ',
    '   .---/   /                  ',
    '  (_______/                   ',
    '      ||  ||                  ',
    '     _||__||_                 ',
  ],
  bizono: [
    '     /\\_______/\\              ',
    '    /  _     _  \\____         ',
    '   |  (o)   (o)      \\        ',
    '   |     ===          |       ',
    '    \\   _____   _____/        ',
    '     | |     | |              ',
    '     | |     | |              ',
    '     |_|     |_|              ',
  ],
  urso: [
    '      ()___()                 ',
    '     /       \\                ',
    '    |  o   o  |               ',
    '    |   (T)   |               ',
    '     \\  ===  /                ',
    '     /       \\                ',
    '    |_|     |_|               ',
    '                              ',
  ],
  lupo: [
    '      /\\   /\\                 ',
    '     /  \\_/  \\                ',
    '    |  o   o  |               ',
    '     \\   ^   /                ',
    '      \\ === /                 ',
    '      /     \\                 ',
    '     /|     |\\                ',
    '    (_|     |_)               ',
  ],
  vulpo: [
    '     /\\     /\\                ',
    '    /  \\___/  \\               ',
    '   |  o     o  |              ',
    '    \\    v    /               ',
    '     `--===--\'                ',
    '       /   \\                  ',
    '      /     \\                 ',
    '     (__   __)                ',
  ],
  pingveno: [
    '        ___                   ',
    '       /o o\\                  ',
    '       | V |                  ',
    '      /     \\                 ',
    '     /|     |\\                ',
    '    (_|     |_)               ',
    '       |   |                  ',
    '      ==   ==                 ',
  ],
  aglo: [
    '       ___                    ',
    '     _/o  \\__                 ',
    '    /   ____ >                ',
    '   /___/    \\                 ',
    '  //  /      \\\\               ',
    '      \\______/                ',
    '        |  |                  ',
    '       /^  ^\\                 ',
  ],
  akcipitro: GRAYSCALE_CURRENT_ANIMAL_LINES,
  gavio: GRAYSCALE_CURRENT_ANIMAL_LINES,
  petrelo: GRAYSCALE_CURRENT_ANIMAL_LINES,
  haliaeto: GRAYSCALE_CURRENT_ANIMAL_LINES,
  default: GRAYSCALE_CURRENT_ANIMAL_LINES,
};

function resolveAnimalLines(codename: string): string[] {
  const words = codename
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  const animalKey = words[words.length - 1] || 'default';
  return ANIMAL_ASCII_BY_KEY[animalKey] ?? ANIMAL_ASCII_BY_KEY.default;
}

/**
 * Generates combined 4-Bay NAS Server + current release Codename Animal shaded ASCII art
 * derived from grayscale studio illustrations (pure 7-bit ASCII, <= 76 chars per line).
 */
export function generateNasCodenameAsciiArt(
  version: string = ARCTIS_CURRENT_VERSION,
  codename: string = ARCTIS_LATEST_RELEASE.codename
): string {
  const safeCodename = codename.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const animal = resolveAnimalLines(codename);

  // High-detail Grayscale => ASCII mode (15-row shaded 4-Bay NAS + 15-row shaded Animal)
  if (animal.length >= 12) {
    const dualArt = combineSideBySideAscii(GRAYSCALE_NAS_4BAY_LINES, animal, '  ', '  ');
    const caption = `  [ ARCTIS-OS 4-BAY NAS ]             [ Codename: ${safeCodename} · v${version} ]`;
    return `${dualArt}\n${caption}`;
  }

  // Legacy compact fallback for older 8-row line-art codenames
  const nasLines = [
    '+---------------------------+',
    '| ARCTIS-OS  4-BAY NAS      |',
    '|===========================|',
    '| [*] BAY 1  [||||||||||]   |',
    '| [*] BAY 2  [||||||||||]   |',
    '| [*] BAY 3  [||||||||||]   |',
    '| [*] BAY 4  [||||||||||]   |',
    '|---------------------------|',
    '| (PWR)  [LAN1] [LAN2] [10G]|',
    '+---------------------------+',
  ];

  const rightLines = [
    ...animal,
    `  Codename : ${safeCodename}`,
    `  Release  : ArctisOS v${version}`,
  ];

  return nasLines.map((left, idx) => `  ${left}   ${rightLines[idx] ?? ''}`.trimEnd()).join('\n');
}

/**
 * Generates `/usr/local/bin/arctis-console-banner.sh` for the locked default console (tty1).
 * Runs non-interactively with trapped signals so Ctrl+C / Ctrl+Z / Ctrl+\ cannot open a shell.
 */
export function generateArctisConsoleBannerScript(
  version: string = ARCTIS_CURRENT_VERSION,
  codename: string = ARCTIS_LATEST_RELEASE.codename,
  customAsciiArt?: string | null,
  consoleMode: 'framebuffer' | 'text' = 'framebuffer'
): string {
  const asciiArt =
    customAsciiArt && customAsciiArt.trim()
      ? sanitizeAsciiArt(customAsciiArt, 32, 78)
      : generateNasCodenameAsciiArt(version, codename);
  const safeCodename = codename.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const fbLauncherBlock =
    consoleMode === 'framebuffer'
      ? `
# Bevorzuge native Echtbild-Grafikausgabe direkt auf dem Linux-Framebuffer (/dev/fb0)
if [[ "\${ARCTIS_CONSOLE_MODE:-framebuffer}" != "text" && -e /dev/fb0 && -r /sys/class/graphics/fb0/virtual_size && -x /usr/local/bin/arctis-fb-console.mjs && -x /usr/bin/node ]]; then
  /usr/bin/node /usr/local/bin/arctis-fb-console.mjs
  rc=\$?
  if [[ "\${rc}" -eq 0 || "\${rc}" -eq 143 ]]; then
    exit 0
  fi
fi
`
      : `
# Text-Fallback-Modus explizit konfiguriert (ohne /dev/fb0 Grafik-Renderer)
`;
  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Gesperrte Status-Konsole (tty1)
# Zeigt echte Pixel-Grafiken auf /dev/fb0 (Framebuffer) oder Text-Fallback
# sowie Live IPv4- & IPv6-Adressen an. Keine interaktive Shell auf tty1.
# ==============================================================================
trap '' INT QUIT TSTP HUP
${fbLauncherBlock}
render_screen() {
  local host kernel uptime_txt
  host="$(hostname 2>/dev/null || echo 'arctis-nas')"
  kernel="$(uname -r 2>/dev/null || echo 'linux')"
  uptime_txt="$(uptime -p 2>/dev/null || echo 'aktiv')"

  printf '\\033[H\\033[2J\\033[?25l'
  cat <<'ASCII_EOF'

${asciiArt}

ASCII_EOF

  printf '  ========================================================================\\n'
  printf '  Host: %-22s  Kernel: %-24s\\n' "\${host}" "\${kernel}"
  printf '  OS  : ArctisOS NAS v${version} (${safeCodename})  |  %s\\n' "\${uptime_txt}"
  printf '  ========================================================================\\n'
  printf '\\n'

  printf '  [ IPv4-Adresse(n) ]\\n'
  local ipv4_lines primary_v4=""
  ipv4_lines="$(ip -o -4 addr show scope global 2>/dev/null | awk '$2 !~ /^(lo|docker|br-|veth|cni|flannel|cali|kube|virbr)/ {printf "    %-14s : %s\\n", $2, $4}')"
  if [[ -n "\${ipv4_lines}" ]]; then
    printf '%s\\n' "\${ipv4_lines}"
    primary_v4="$(ip -o -4 addr show scope global 2>/dev/null | awk '$2 !~ /^(lo|docker|br-|veth|cni|flannel|cali|kube|virbr)/ {sub(/\\/.*/, "", $4); print $4; exit}')"
  else
    printf '    (Keine globale IPv4-Adresse zugewiesen — warte auf Netzwerk/DHCP)\\n'
  fi

  printf '\\n  [ IPv6-Adresse(n) ]\\n'
  local ipv6_global ipv6_link primary_v6=""
  ipv6_global="$(ip -o -6 addr show scope global 2>/dev/null | awk '$2 !~ /^(lo|docker|br-|veth|cni|flannel|cali|kube|virbr)/ {printf "    %-14s : %s  (global)\\n", $2, $4}')"
  ipv6_link="$(ip -o -6 addr show scope link 2>/dev/null | awk '$2 !~ /^(lo|docker|br-|veth|cni|flannel|cali|kube|virbr)/ {printf "    %-14s : %s  (link-local)\\n", $2, $4}')"
  if [[ -n "\${ipv6_global}" ]]; then
    printf '%s\\n' "\${ipv6_global}"
    primary_v6="$(ip -o -6 addr show scope global 2>/dev/null | awk '$2 !~ /^(lo|docker|br-|veth|cni|flannel|cali|kube|virbr)/ {sub(/\\/.*/, "", $4); print $4; exit}')"
  fi
  if [[ -n "\${ipv6_link}" ]]; then
    printf '%s\\n' "\${ipv6_link}"
  fi
  if [[ -z "\${ipv6_global}" && -z "\${ipv6_link}" ]]; then
    printf '    (Keine IPv6-Adresse aktiv)\\n'
  fi

  printf '\\n  [ WebUI Verwaltung ]\\n'
  if [[ -n "\${primary_v4}" ]]; then
    printf '    IPv4 WebUI     : http://%s   (oder :3000)\\n' "\${primary_v4}"
  fi
  if [[ -n "\${primary_v6}" ]]; then
    printf '    IPv6 WebUI     : http://[%s] (oder :3000)\\n' "\${primary_v6}"
  fi
  if [[ -z "\${primary_v4}" && -z "\${primary_v6}" ]]; then
    printf '    WebUI          : Warte auf aktive IP-Adresse (Port 80 / 3000)\\n'
  fi

  printf '\\n  ------------------------------------------------------------------------\\n'
  printf '  [TERMINAL GESPERRT] Lokale Standard-Konsole (tty1) im Status-Modus.\\n'
  printf '  Zugriff ausschliesslich ueber WebUI oder authentifiziertes SSH.\\n'
  printf '  ------------------------------------------------------------------------\\n'
}

while true; do
  render_screen
  sleep 5
done
`;
}

/**
 * Generates `/etc/systemd/system/arctis-console.service` which locks tty1 in read-only status mode.
 */
export function generateArctisConsoleService(): string {
  return `[Unit]
Description=ArctisOS Gesperrte Grafik-Statuskonsole (tty1 /dev/fb0 — Echtbild & IPv4/IPv6)
After=systemd-user-sessions.service systemd-networkd.service archvault-webui.service
Wants=systemd-networkd.service
Conflicts=getty@tty1.service autovt@tty1.service arctis-boot-splash.service

[Service]
Type=simple
ExecStartPre=-/usr/bin/systemctl stop arctis-boot-splash.service
ExecStartPre=-/usr/bin/chvt 1
ExecStart=/usr/local/bin/arctis-console-banner.sh
StandardInput=null
StandardOutput=tty
StandardError=tty
TTYPath=/dev/tty1
TTYReset=no
TTYVHangup=no
TTYVTDisallocate=no
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
`;
}

/**
 * Generates `/etc/systemd/logind.conf.d/99-arctis-console-lock.conf` so extra auto-VTs are not spawned.
 */
export function generateArctisLogindLockConf(): string {
  return `# ArctisOS Konsolen-Sperre: verhindert ungesicherte Standard-VTs auf lokaler Konsole
[Login]
NAutoVTs=0
ReserveVT=0
`;
}

/**
 * Renders a live browser preview of the exact tty1 console screen for WebTerminalView.
 */
export function renderConsoleScreenPreview(params: {
  hostname: string;
  archKernel: string;
  uptimeText: string;
  interfaces: NetworkInterface[];
  version?: string;
  codename?: string;
  customAsciiArt?: string | null;
}): string {
  const version = params.version ?? ARCTIS_CURRENT_VERSION;
  const codename = params.codename ?? ARCTIS_LATEST_RELEASE.codename;
  const safeCodename = codename.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ascii =
    params.customAsciiArt && params.customAsciiArt.trim()
      ? sanitizeAsciiArt(params.customAsciiArt, 32, 78)
      : generateNasCodenameAsciiArt(version, codename);

  const physNics = params.interfaces.filter(
    (n) => n.name && n.name !== 'lo' && !/^(docker\d*|br-|veth|cni|flannel|cali|kube|virbr)/.test(n.name)
  );
  const v4Entries = physNics.filter((n) => n.ipv4 && n.ipv4 !== 'Kein IPv4');
  const v6Entries = physNics.filter((n) => Boolean(n.ipv6));
  const primaryV4 = v4Entries[0]?.ipv4.split('/')[0] || '';
  const globalV6 = v6Entries.find((n) => n.ipv6 && !n.ipv6.toLowerCase().startsWith('fe80:'))?.ipv6?.split('/')[0] || '';

  const lines: string[] = [
    '',
    ascii,
    '',
    '  ========================================================================',
    `  Host: ${params.hostname.padEnd(22)}  Kernel: ${params.archKernel}`,
    `  OS  : ArctisOS NAS v${version} (${safeCodename})  |  ${params.uptimeText}`,
    '  ========================================================================',
    '',
    '  [ IPv4-Adresse(n) ]',
    ...(v4Entries.length > 0
      ? v4Entries.map((n) => `    ${n.name.padEnd(14)} : ${n.ipv4}`)
      : ['    (Keine globale IPv4-Adresse zugewiesen — warte auf Netzwerk/DHCP)']),
    '',
    '  [ IPv6-Adresse(n) ]',
    ...(v6Entries.length > 0
      ? v6Entries.map((n) => {
          const scope = n.ipv6?.toLowerCase().startsWith('fe80:') ? 'link-local' : 'global';
          return `    ${n.name.padEnd(14)} : ${n.ipv6}  (${scope})`;
        })
      : ['    (Keine IPv6-Adresse aktiv)']),
    '',
    '  [ WebUI Verwaltung ]',
    ...(primaryV4 ? [`    IPv4 WebUI     : http://${primaryV4}   (oder :3000)`] : []),
    ...(globalV6 ? [`    IPv6 WebUI     : http://[${globalV6}] (oder :3000)`] : []),
    ...(!primaryV4 && !globalV6 ? ['    WebUI          : Warte auf aktive IP-Adresse (Port 80 / 3000)'] : []),
    '',
    '  ------------------------------------------------------------------------',
    '  [TERMINAL GESPERRT] Lokale Standard-Konsole (tty1) im Status-Modus.',
    '  Zugriff ausschliesslich ueber WebUI oder authentifiziertes SSH.',
    '  ------------------------------------------------------------------------',
  ];

  return lines.join('\n');
}
