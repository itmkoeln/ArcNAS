import { NasState } from '../types/nas';
import arctisLiveServerMjs from '../server/arctis-server.mjs?raw';

export function generateArctisWebUiServerMjs(_state: NasState): string {
  return arctisLiveServerMjs;
}

export function generateArctisNginxConf(state: NasState): string {
  return `# /etc/nginx/nginx.conf — ArctisOS NAS Reverse-Proxy (Port 80 -> 127.0.0.1:3000)
# Host: ${state.hostname}
worker_processes auto;

events {
    worker_connections 1024;
}

http {
    include       mime.types;
    default_type  application/octet-stream;
    sendfile      on;
    keepalive_timeout 65;
    client_max_body_size 512m;

    map $http_upgrade $connection_upgrade {
        default upgrade;
        ''      close;
    }

    server {
        listen 80 default_server;
        listen [::]:80 default_server;
        server_name ${state.hostname} _;

        error_page 502 503 504 /arctis-fallback.html;

        location = /arctis-fallback.html {
            root /srv/http/arctisos;
            internal;
        }

        location / {
            proxy_pass http://127.0.0.1:3000;
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection $connection_upgrade;
            proxy_connect_timeout 5s;
            proxy_read_timeout 300s;
        }
    }
}
`;
}

export function generateArctisFallbackHtml(state: NasState): string {
  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta http-equiv="refresh" content="5" />
  <title>ArctisOS NAS — Startet...</title>
  <style>
    body { margin:0; min-height:100vh; display:grid; place-items:center; background:#000; color:#e2e8f0; font-family: ui-sans-serif, system-ui, sans-serif; }
    .box { max-width:520px; padding:28px; background:#0a0a0a; border:1px solid rgba(255,255,255,.12); border-radius:12px; }
    h1 { margin:0 0 8px; font-size:18px; color:#fff; }
    p { margin:0; font-size:13px; color:#94a3b8; line-height:1.6; }
    code { color:#4CC2FF; font-family: ui-monospace, monospace; }
  </style>
</head>
<body>
  <div class="box">
    <h1>ArctisOS WebUI startet (${state.hostname})</h1>
    <p>Der Dienst <code>archvault-webui.service</code> (Port 3000) wird gestartet. Diese Seite lädt automatisch in 5 Sekunden neu.</p>
    <p style="margin-top:10px;">Status prüfen per SSH: <code>systemctl status archvault-webui nginx</code></p>
  </div>
</body>
</html>
`;
}

export function generateArctisWebUiFirstBootService(): string {
  return `[Unit]
Description=ArctisOS First-Boot WebUI Auto-Deploy (Variante A: /root/arctisos-dist.tar.gz)
After=local-fs.target
Before=archvault-webui.service nginx.service
ConditionPathExists=/root/arctisos-dist.tar.gz

[Service]
Type=oneshot
ExecStart=/usr/local/bin/arctis-deploy-webui.sh /root/arctisos-dist.tar.gz --if-changed --no-restart
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
`;
}

export function generateArctisDeployWebUiScript(): string {
  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — 1-Command & First-Boot WebGUI Deployer (/opt/archvault-webui/dist)
# Standard (Variante A): /root/arctisos-dist.tar.gz
# Verwendung:
#   sudo /usr/local/bin/arctis-deploy-webui.sh [/root/arctisos-dist.tar.gz] [--if-changed] [--no-restart]
#   sudo /usr/local/bin/arctis-deploy-webui.sh --github-mainline <owner/repo> [--if-changed] [--no-restart]
#   sudo /usr/local/bin/arctis-deploy-webui.sh https://github.com/<owner>/<repo>/releases/download/mainline/arctisos-dist.tar.gz
#   sudo /usr/local/bin/arctis-deploy-webui.sh https://github.com/<user>/<repo>.git
# ==============================================================================
set -euo pipefail

LOG_FILE="/var/log/arctis-webui-deploy.log"
mkdir -p /var/log
exec > >(tee -a "\${LOG_FILE}") 2>&1

SOURCE=""
GITHUB_MAINLINE_REPO=""
NO_RESTART=0
IF_CHANGED=0
EXPECT_GH_REPO=0

for arg in "$@"; do
  if [[ "\${EXPECT_GH_REPO}" -eq 1 ]]; then
    GITHUB_MAINLINE_REPO="\${arg}"
    EXPECT_GH_REPO=0
  elif [[ "\${arg}" == "--no-restart" ]]; then
    NO_RESTART=1
  elif [[ "\${arg}" == "--if-changed" ]]; then
    IF_CHANGED=1
  elif [[ "\${arg}" == "--github-mainline" ]]; then
    EXPECT_GH_REPO=1
  elif [[ "\${arg}" == --github-mainline=* ]]; then
    GITHUB_MAINLINE_REPO="\${arg#--github-mainline=}"
  else
    SOURCE="\${arg}"
  fi
done

if [[ -n "\${GITHUB_MAINLINE_REPO}" ]]; then
  if [[ ! "\${GITHUB_MAINLINE_REPO}" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]]; then
    echo "FEHLER: Ungültiges GitHub-Repository '\${GITHUB_MAINLINE_REPO}' (erwartet: owner/repo)."
    exit 1
  fi
  SOURCE="https://github.com/\${GITHUB_MAINLINE_REPO}/releases/download/mainline/arctisos-dist.tar.gz"
fi

# Automatische Archiv-Suche, falls kein expliziter Pfad übergeben wurde
if [[ -z "\${SOURCE}" ]]; then
  for cand in /root/arctisos-dist.tar.gz /root/dist.tar.gz /opt/archvault-webui/arctisos-dist.tar.gz; do
    if [[ -f "\${cand}" ]]; then
      SOURCE="\${cand}"
      break
    fi
  done
  [[ -z "\${SOURCE}" ]] && SOURCE="/root/arctisos-dist.tar.gz"
fi

TARGET_DIR="/opt/archvault-webui"
DIST_DIR="\${TARGET_DIR}/dist"
STATE_DIR="/var/lib/arctisos"
MARKER_FILE="\${STATE_DIR}/.webui-deployed"
HASH_FILE="\${STATE_DIR}/.webui-bundle.sha256"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "FEHLER: Bitte als root (sudo) ausführen."
  exit 1
fi

mkdir -p "\${TARGET_DIR}" "\${STATE_DIR}"

TMP_DL_DIR=""
cleanup_tmp_dl() {
  if [[ -n "\${TMP_DL_DIR}" && -d "\${TMP_DL_DIR}" ]]; then
    rm -rf "\${TMP_DL_DIR}"
  fi
}
trap cleanup_tmp_dl EXIT

# Direkt-Download für GitHub Mainline / Release-Tarballs (*.tar.gz / *.bin) inkl. SHA256SUMS.txt-Prüfung
if [[ "\${SOURCE}" == https://*.tar.gz || "\${SOURCE}" == https://*.bin || "\${SOURCE}" == http://*.tar.gz || "\${SOURCE}" == http://*.bin ]]; then
  TMP_DL_DIR="$(mktemp -d /tmp/arctis-webui-dl.XXXXXX)"
  DL_ARCHIVE="\${TMP_DL_DIR}/arctisos-dist.tar.gz"
  echo "[1/3] Lade Mainline-Bundle von \${SOURCE}..."
  curl -fsSL --retry 3 --connect-timeout 15 "\${SOURCE}" -o "\${DL_ARCHIVE}"
  SUMS_URL="\${SOURCE%/*}/SHA256SUMS.txt"
  if curl -fsSL --retry 2 --connect-timeout 10 "\${SUMS_URL}" -o "\${TMP_DL_DIR}/SHA256SUMS.txt" 2>/dev/null; then
    EXPECTED_SHA="$(awk '/arctisos-dist\.tar\.gz$/ {print $1}' "\${TMP_DL_DIR}/SHA256SUMS.txt" | head -n1 || true)"
    ACTUAL_SHA="$(sha256sum "\${DL_ARCHIVE}" | awk '{print $1}')"
    if [[ -n "\${EXPECTED_SHA}" && "\${EXPECTED_SHA}" != "\${ACTUAL_SHA}" ]]; then
      echo "FEHLER: SHA-256 Prüfsumme stimmt nicht überein (erwartet \${EXPECTED_SHA}, erhalten \${ACTUAL_SHA})."
      exit 1
    fi
    echo "[✓] SHA-256 Integrität via SHA256SUMS.txt bestätigt (\${ACTUAL_SHA:0:16}...)."
  fi
  SOURCE="\${DL_ARCHIVE}"
fi

ARCHIVE_SHA256=""
if [[ -f "\${SOURCE}" ]]; then
  ARCHIVE_SHA256="$(sha256sum "\${SOURCE}" | awk '{print $1}')"
  if [[ "\${IF_CHANGED}" -eq 1 && -f "\${DIST_DIR}/index.html" && -f "\${HASH_FILE}" ]]; then
    DEPLOYED_SHA256="$(cat "\${HASH_FILE}" 2>/dev/null || true)"
    if [[ -n "\${ARCHIVE_SHA256}" && "\${ARCHIVE_SHA256}" == "\${DEPLOYED_SHA256}" ]]; then
      echo "[=] WebUI-Bundle (\${ARCHIVE_SHA256:0:12}) ist bereits aktuell in \${DIST_DIR} ausgerollt."
      exit 0
    fi
  fi
fi

if [[ "\${SOURCE}" == http://* || "\${SOURCE}" == https://* || "\${SOURCE}" == git@* ]]; then
  TMP_SRC="/tmp/arctis-webui-src"
  rm -rf "\${TMP_SRC}"
  echo "[1/3] Klone Repository \${SOURCE}..."
  git clone --depth 1 "\${SOURCE}" "\${TMP_SRC}"
  echo "[2/3] Installiere Abhängigkeiten & baue Produktions-Bundle (npm run build)..."
  cd "\${TMP_SRC}"
  npm ci --no-audit --no-fund || npm install --no-audit --no-fund
  npm run build
  rm -rf "\${DIST_DIR}"
  cp -a "\${TMP_SRC}/dist" "\${DIST_DIR}"
  rm -rf "\${TMP_SRC}"
elif [[ -f "\${SOURCE}" ]]; then
  echo "[1/2] Entpacke WebUI-Archiv \${SOURCE} nach \${DIST_DIR}..."
  TMP_EXT="$(mktemp -d /tmp/arctis-webui-ext.XXXXXX)"
  rm -rf "\${DIST_DIR}"
  mkdir -p "\${DIST_DIR}"
  if ! tar -xzf "\${SOURCE}" -C "\${TMP_EXT}" 2>/dev/null; then
    tar -xf "\${SOURCE}" -C "\${TMP_EXT}"
  fi
  if [[ -f "\${TMP_EXT}/dist/index.html" ]]; then
    cp -a "\${TMP_EXT}/dist/." "\${DIST_DIR}/"
  elif [[ -f "\${TMP_EXT}/index.html" ]]; then
    cp -a "\${TMP_EXT}/." "\${DIST_DIR}/"
  else
    INDEX_FOUND="$(find "\${TMP_EXT}" -maxdepth 3 -type f -name 'index.html' | head -n1 || true)"
    if [[ -n "\${INDEX_FOUND}" ]]; then
      cp -a "$(dirname "\${INDEX_FOUND}")/." "\${DIST_DIR}/"
    else
      echo "FEHLER: Keine index.html im Archiv '\${SOURCE}' gefunden."
      rm -rf "\${TMP_EXT}"
      exit 1
    fi
  fi
  rm -rf "\${TMP_EXT}"
  chmod -R a+rX "\${DIST_DIR}"
else
  echo "FEHLER: WebUI-Archiv '\${SOURCE}' nicht gefunden."
  echo "Tipp: Legen Sie arctisos-dist.tar.gz nach /root/arctisos-dist.tar.gz ab, nutzen Sie --github-mainline <owner/repo> oder übergeben Sie eine Git-URL."
  exit 1
fi

if [[ ! -f "\${DIST_DIR}/index.html" ]]; then
  echo "FEHLER: \${DIST_DIR}/index.html fehlt nach dem Entpacken."
  exit 1
fi

if [[ -f "\${DIST_DIR}/arctis-server.mjs" ]]; then
  cp -a "\${DIST_DIR}/arctis-server.mjs" "\${TARGET_DIR}/server.mjs"
  chmod 755 "\${TARGET_DIR}/server.mjs"
  echo "[✓] Live-Hardware & Management Backend (\${TARGET_DIR}/server.mjs) aktualisiert."
fi

date -Iseconds > "\${MARKER_FILE}"
if [[ -n "\${ARCHIVE_SHA256}" ]]; then
  printf '%s\\n' "\${ARCHIVE_SHA256}" > "\${HASH_FILE}"
fi

if [[ "\${NO_RESTART}" -eq 1 ]]; then
  echo "[✓] WebUI-Bundle erfolgreich nach \${DIST_DIR} ausgerollt (First-Boot Modus, Dienste starten direkt im Anschluss)."
else
  echo "[✓] Starte archvault-webui.service (Port 3000) & nginx.service (Port 80) neu..."
  systemctl enable --now archvault-webui.service nginx.service
  systemctl restart archvault-webui.service nginx.service
  HOST_IP="$(ip -br -4 addr show scope global 2>/dev/null | awk '{print $3}' | cut -d/ -f1 | head -n1 || true)"
  [[ -z "\${HOST_IP}" ]] && HOST_IP="<NAS-IP>"
  echo "=================================================================="
  echo "  ArctisOS WebGUI aktiv!"
  echo "  • HTTP (Nginx Proxy): http://\${HOST_IP}"
  echo "  • Direkt (Port 3000): http://\${HOST_IP}:3000"
  echo "  • Protokoll:          \${LOG_FILE}"
  echo "=================================================================="
fi
`;
}
