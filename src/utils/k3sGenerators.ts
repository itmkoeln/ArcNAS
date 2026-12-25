import { K3sWorkload, NasState } from '../types/nas';

export function generateK3sSysctlConf(): string {
  return `# /etc/sysctl.d/99-k3s.conf — Kernel-Parameter für K3s Lightweight Kubernetes (ArctisOS)
net.ipv4.ip_forward = 1
net.ipv6.conf.all.forwarding = 1
net.bridge.bridge-nf-call-iptables = 1
net.bridge.bridge-nf-call-ip6tables = 1
fs.inotify.max_user_instances = 1024
fs.inotify.max_user_watches = 524288
`;
}

export function generateK3sModulesConf(): string {
  return `# /etc/modules-load.d/k3s.conf — Erforderliche Kernel-Module für K3s / containerd / Flannel
overlay
br_netfilter
nf_conntrack
nf_tables
ip_tables
iptable_nat
wireguard
`;
}

function sanitizeK3sServerToken(rawToken: string): string {
  const trimmed = (rawToken || '').trim();
  // K3s server MUST NOT receive a synthetic "K10<short-hash>::server:<secret>" token (K10 requires exact 64-hex CA hash).
  // Extract the plain secret suffix or use a clean alphanumeric server token.
  if (trimmed.startsWith('K10') && trimmed.includes('::server:')) {
    const suffix = trimmed.split('::server:').pop()?.trim() || '';
    if (suffix.length >= 12) return suffix;
  }
  return trimmed.replace(/[^a-zA-Z0-9._-]/g, '') || 'arctis-nas-k3s-cluster-token-2026';
}

export function generateK3sConfigYaml(state: NasState): string {
  const k3s = state.k3s;
  const disabled: string[] = [];
  if (!k3s.traefikEnabled) disabled.push('traefik');
  if (!k3s.servicelbEnabled) disabled.push('servicelb');
  if (!k3s.localPathProvisioner) disabled.push('local-storage');

  const safeNodeName = (state.hostname.split('.')[0] || 'arctis-nas')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-');
  const safeToken = sanitizeK3sServerToken(k3s.joinToken);

  const lines: string[] = [
    `# /etc/rancher/k3s/config.yaml — ArctisOS NAS K3s Konfiguration (${state.hostname})`,
    `# Hinweis: arctis-install-k3s.sh gleicht node-ip, node-name, /etc/hosts & Btrfs-Snapshotter beim 1. Boot automatisch an.`,
    `write-kubeconfig-mode: "${k3s.writeKubeconfigMode}"`,
    `node-name: "${safeNodeName}"`,
    `node-ip: "${k3s.nodeIp}"`,
    `cluster-cidr: "${k3s.clusterCidr}"`,
    `service-cidr: "${k3s.serviceCidr}"`,
    `cluster-domain: "${k3s.clusterDomain}"`,
    `flannel-backend: "${k3s.flannelBackend}"`,
    `default-local-storage-path: "${k3s.localPathBaseDir}"`,
    `https-listen-port: ${k3s.apiPort}`,
    `token: "${safeToken}"`,
  ];

  if (k3s.role === 'ha-embedded-etcd') {
    lines.push('cluster-init: true');
  }

  if (k3s.tlsSan.length > 0) {
    lines.push('tls-san:');
    k3s.tlsSan.forEach((san) => {
      lines.push(`  - "${san}"`);
    });
  }

  if (disabled.length > 0) {
    lines.push('disable:');
    disabled.forEach((item) => {
      lines.push(`  - "${item}"`);
    });
  }

  lines.push('kubelet-arg:');
  lines.push('  - "max-pods=110"');

  return `${lines.join('\n')}\n`;
}

export function generateK3sInstallScript(state: NasState): string {
  const k3s = state.k3s;
  const execFlag = k3s.role === 'agent' ? 'agent' : 'server';

  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — K3s Lightweight Kubernetes Installer & Bootstrap
# Ziel-Kanal: stable (Arch Linux 6.x LTS/Zen kompatibel) · Rolle: ${k3s.role}
# ==============================================================================
set -euo pipefail

LOG_FILE="/var/log/arctis-k3s-firstboot.log"
mkdir -p /var/log /var/lib/arctisos /etc/rancher/k3s /var/lib/rancher/k3s/storage
exec > >(tee -a "\${LOG_FILE}") 2>&1

echo "=== [$(date -Iseconds)] Starte ArctisOS K3s Bootstrap ==="

if [[ "$(id -u)" -ne 0 ]]; then
  echo "FEHLER: Bitte als root (sudo) ausführen."
  exit 1
fi

echo "[1/6] Lade Kernel-Module, Sysctl & prüfe /etc/hosts..."
for mod in overlay br_netfilter nf_conntrack nf_tables ip_tables iptable_nat wireguard; do
  modprobe "\${mod}" 2>/dev/null || true
done
sysctl --system >/dev/null 2>&1 || true

RAW_HOSTNAME="$(hostname 2>/dev/null || cat /etc/hostname 2>/dev/null || echo "${state.hostname}")"
SHORT_HOSTNAME="$(printf '%s' "\${RAW_HOSTNAME}" | cut -d. -f1 | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9-')"
[[ -z "\${SHORT_HOSTNAME}" ]] && SHORT_HOSTNAME="arctis-nas"

if ! grep -qE '^127\\.0\\.0\\.1[[:space:]]+localhost' /etc/hosts 2>/dev/null; then
  printf '127.0.0.1 localhost\\n::1 localhost\\n' >> /etc/hosts
fi
if ! grep -qw "\${SHORT_HOSTNAME}" /etc/hosts 2>/dev/null; then
  printf '127.0.1.1 %s %s\\n' "\${RAW_HOSTNAME}" "\${SHORT_HOSTNAME}" >> /etc/hosts
fi

AIRGAP_DIR="/opt/arctis-k3s-airgap"
OFFLINE_K3S=0
if [[ -x "\${AIRGAP_DIR}/k3s" && -f "\${AIRGAP_DIR}/install.sh" ]]; then
  OFFLINE_K3S=1
  echo "[2/6] K3s Airgap-Bundle erkannt (\${AIRGAP_DIR}) — starte Offline-Installation ohne Internet..."
else
  echo "[2/6] Warte auf aktives Netzwerk (IPv4 & DNS für get.k3s.io)..."
fi

LIVE_IP=""
NET_READY=0
if [[ "\${OFFLINE_K3S}" -eq 1 ]]; then
  for attempt in $(seq 1 10); do
    LIVE_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") {print $(i+1); exit}}' || true)"
    if [[ -z "\${LIVE_IP}" ]]; then
      LIVE_IP="$(ip -br -4 addr show scope global 2>/dev/null | awk '{print $3}' | cut -d/ -f1 | head -n1 || true)"
    fi
    [[ -n "\${LIVE_IP}" ]] && break
    sleep 1
  done
  [[ -z "\${LIVE_IP}" ]] && LIVE_IP="127.0.0.1"
  NET_READY=1
else
  for attempt in $(seq 1 30); do
    LIVE_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") {print $(i+1); exit}}' || true)"
    if [[ -z "\${LIVE_IP}" ]]; then
      LIVE_IP="$(ip -br -4 addr show scope global 2>/dev/null | awk '{print $3}' | cut -d/ -f1 | head -n1 || true)"
    fi
    if [[ -n "\${LIVE_IP}" ]] && curl -fsSIL --connect-timeout 3 --max-time 5 https://get.k3s.io >/dev/null 2>&1; then
      NET_READY=1
      break
    fi
    echo "  Warte auf DHCP/Internet (\${attempt}/30)..."
    sleep 2
  done

  if [[ "\${NET_READY}" -ne 1 ]]; then
    echo "FEHLER: Kein Internet-/DNS-Zugriff auf https://get.k3s.io nach 60s."
    echo "Tipp: Sobald Netzwerk aktiv ist, manuell ausführen: sudo /usr/local/bin/arctis-install-k3s.sh"
    exit 1
  fi
fi

ROOT_FSTYPE="$(findmnt -n -o FSTYPE / 2>/dev/null || echo unknown)"
echo "  Erkanntes System: Host=\${SHORT_HOSTNAME} · Live-IP=\${LIVE_IP} · Root-FS=\${ROOT_FSTYPE} · Kernel=$(uname -r) · Airgap=\${OFFLINE_K3S}"

echo "[3/6] Bereinige & synchronisiere /etc/rancher/k3s/config.yaml mit echtem Host..."
if [[ ! -f /etc/rancher/k3s/config.yaml ]]; then
  cat > /etc/rancher/k3s/config.yaml <<'K3S_CFG_EOF'
${generateK3sConfigYaml(state).trimEnd()}
K3S_CFG_EOF
fi

# Kritischer Fix 1: Synthetische K10...::server:... Tokens im Server-Modus bereinigen (verhindert sofortigen CA-Hash Crash!)
if grep -qE '^token:[[:space:]]*"?K10.*::server:' /etc/rancher/k3s/config.yaml; then
  echo "  [Fix] Entferne ungültiges K10-CA-Prefix aus token in config.yaml..."
  sed -i -E 's|^(token:[[:space:]]*"?)K10[^:]*::server:([^"]*)"?|\\1\\2"|' /etc/rancher/k3s/config.yaml
fi

# Kritischer Fix 2: Falls konfigurierte node-ip (z. B. 10.10.20.10) NICHT lokal existiert -> auf Live-IP setzen
CFG_NODE_IP="$(awk -F'"' '/^node-ip:/ {print $2; exit}' /etc/rancher/k3s/config.yaml 2>/dev/null || true)"
if [[ -n "\${CFG_NODE_IP}" ]] && ! ip -4 -o addr show 2>/dev/null | grep -qw "\${CFG_NODE_IP}"; then
  echo "  [Fix] Konfigurierte node-ip (\${CFG_NODE_IP}) existiert nicht lokal -> aktualisiere auf Live-IP \${LIVE_IP}"
  sed -i "s|^node-ip:.*|node-ip: \\"\${LIVE_IP}\\"|" /etc/rancher/k3s/config.yaml
fi

# Kritischer Fix 3: RFC-1123 konformer Kleinbuchstaben-Hostname
sed -i "s|^node-name:.*|node-name: \\"\${SHORT_HOSTNAME}\\"|" /etc/rancher/k3s/config.yaml || true

# Kritischer Fix 4: Falls wireguard-native konfiguriert, aber Kernel-Modul nicht geladen -> sicherer Fallback auf vxlan
if grep -q 'flannel-backend:.*"wireguard-native"' /etc/rancher/k3s/config.yaml && ! lsmod | grep -q '^wireguard'; then
  echo "  [Fix] Kernel-Modul wireguard nicht verfügbar -> wechsle flannel-backend auf vxlan"
  sed -i 's|^flannel-backend:.*|flannel-backend: "vxlan"|' /etc/rancher/k3s/config.yaml
fi

# Kritischer Fix 5: Storage-Pfad sicherstellen
LOCAL_STORAGE_DIR="$(awk -F'"' '/^default-local-storage-path:/ {print $2; exit}' /etc/rancher/k3s/config.yaml 2>/dev/null || echo /var/lib/rancher/k3s/storage)"
if [[ -z "\${LOCAL_STORAGE_DIR}" ]]; then
  LOCAL_STORAGE_DIR="/var/lib/rancher/k3s/storage"
fi
mkdir -p "\${LOCAL_STORAGE_DIR}" || {
  LOCAL_STORAGE_DIR="/var/lib/rancher/k3s/storage"
  mkdir -p "\${LOCAL_STORAGE_DIR}"
  sed -i "s|^default-local-storage-path:.*|default-local-storage-path: \\"\${LOCAL_STORAGE_DIR}\\"|" /etc/rancher/k3s/config.yaml
}

# Kritischer Fix 6: Bei Btrfs-Root VOR dem ersten Start snapshotter: "native" setzen (verhindert containerd overlayfs-Crash!)
if [[ "\${ROOT_FSTYPE}" == "btrfs" ]] && ! grep -q '^snapshotter:' /etc/rancher/k3s/config.yaml; then
  echo 'snapshotter: "native"' >> /etc/rancher/k3s/config.yaml
  echo "  [Fix] Btrfs-Root erkannt -> containerd snapshotter: native vorkonfiguriert."
fi

# Live-IP als TLS-SAN ergänzen
if grep -q '^tls-san:' /etc/rancher/k3s/config.yaml && ! grep -qF "\${LIVE_IP}" /etc/rancher/k3s/config.yaml; then
  sed -i "/^tls-san:/a\\\\  - \\"\${LIVE_IP}\\"" /etc/rancher/k3s/config.yaml
fi

echo "[4/6] Installiere K3s Binary & systemd-Unit (Rolle: ${execFlag}, Airgap: \${OFFLINE_K3S})..."
export INSTALL_K3S_EXEC="${execFlag}"
export INSTALL_K3S_SKIP_START="true"
if [[ "\${OFFLINE_K3S}" -eq 1 ]]; then
  install -m 0755 "\${AIRGAP_DIR}/k3s" /usr/local/bin/k3s
  mkdir -p /var/lib/rancher/k3s/agent/images
  for img_tar in "\${AIRGAP_DIR}"/k3s-airgap-images-*.tar*; do
    [[ -f "\${img_tar}" ]] && cp -f "\${img_tar}" /var/lib/rancher/k3s/agent/images/
  done
  export INSTALL_K3S_SKIP_DOWNLOAD="true"
  bash "\${AIRGAP_DIR}/install.sh"
else
  export INSTALL_K3S_CHANNEL="stable"
  if [[ "\${ARCTIS_K3S_PIN_VERSION:-0}" == "1" ]]; then
    export INSTALL_K3S_VERSION="${k3s.k3sVersion}"
  fi
  curl -sfL https://get.k3s.io | sh -
fi

# systemd-Unit gegen endlose tty1-Crash-Loops absichern & sauber starten
systemctl daemon-reload
systemctl reset-failed k3s.service 2>/dev/null || true
if ! systemctl enable --now k3s.service; then
  echo "WARNUNG: Erster K3s-Start fehlgeschlagen. Letzte Journal-Einträge:"
  journalctl -u k3s --no-pager -n 35 || true
  echo "[Fallback] Erzwinge vxlan + native snapshotter & versuche Neustart..."
  sed -i 's|^flannel-backend:.*|flannel-backend: "vxlan"|' /etc/rancher/k3s/config.yaml || true
  if ! grep -q '^snapshotter:' /etc/rancher/k3s/config.yaml; then
    echo 'snapshotter: "native"' >> /etc/rancher/k3s/config.yaml
  fi
  systemctl reset-failed k3s.service 2>/dev/null || true
  if ! systemctl restart k3s.service; then
    echo "FEHLER: k3s.service konnte auch im Fallback nicht gestartet werden. Stoppe Service, um tty1-Loop zu verhindern."
    journalctl -u k3s --no-pager -n 40 || true
    systemctl stop k3s.service 2>/dev/null || true
    exit 1
  fi
fi

echo "[5/6] Verknüpfe kubeconfig für root & kubectl/helm..."
mkdir -p /root/.kube
if [[ -f /etc/rancher/k3s/k3s.yaml ]]; then
  ln -sf /etc/rancher/k3s/k3s.yaml /root/.kube/config
  chmod ${k3s.writeKubeconfigMode} /etc/rancher/k3s/k3s.yaml || true
fi

${
  k3s.zfsCsiEnabled
    ? `if [[ "\${ROOT_FSTYPE}" == "zfs" ]] && command -v helm >/dev/null 2>&1 && [[ -f /etc/rancher/k3s/k3s.yaml ]]; then
  echo "[6/6] Registriere OpenEBS ZFS LocalPV Helm-Repository..."
  export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
  helm repo add openebs-zfs https://openebs.github.io/zfs-localpv 2>/dev/null || true
  helm repo update 2>/dev/null || true
else
  echo "[6/6] Überspringe OpenEBS ZFS CSI (Root-FS: \${ROOT_FSTYPE} — nutze local-path Provisioner)."
fi`
    : 'echo "[6/6] Überspringe OpenEBS ZFS CSI (deaktiviert)."'
}

date -Iseconds > /var/lib/arctisos/.k3s-installed
echo "=================================================================="
echo "  K3s Cluster aktiv! ($(k3s --version 2>/dev/null | head -n1 || echo stable))"
echo "  • API-Endpunkt: https://\${LIVE_IP}:${k3s.apiPort}"
echo "  • kubeconfig:   /etc/rancher/k3s/k3s.yaml"
echo "  • Protokoll:    \${LOG_FILE}"
echo "  • Status:       kubectl get nodes -A && kubectl get pods -A"
echo "=================================================================="
`;
}

export function generateK3sFirstBootService(): string {
  return `[Unit]
Description=ArctisOS First-Boot K3s Kubernetes Auto-Install
After=network-online.target systemd-networkd-wait-online.service local-fs.target
Wants=network-online.target systemd-networkd-wait-online.service
ConditionPathExists=/etc/rancher/k3s/config.yaml
ConditionPathExists=!/var/lib/arctisos/.k3s-installed

[Service]
Type=oneshot
TimeoutStartSec=300
ExecStart=/usr/local/bin/arctis-install-k3s.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
`;
}

export function generateK3sAgentJoinCommand(state: NasState): string {
  const k3s = state.k3s;
  return `curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION="${k3s.k3sVersion}" K3S_URL="https://${k3s.nodeIp}:${k3s.apiPort}" K3S_TOKEN="${k3s.joinToken}" sh -`;
}

export function generateKubeconfigPreview(state: NasState): string {
  const k3s = state.k3s;
  return `apiVersion: v1
kind: Config
clusters:
- cluster:
    certificate-authority-data: <BASE64_CA_DATA_VOM_NAS>
    server: https://${k3s.nodeIp}:${k3s.apiPort}
  name: arctis-k3s
contexts:
- context:
    cluster: arctis-k3s
    user: arctis-admin
  name: arctis-k3s
current-context: arctis-k3s
preferences: {}
users:
- name: arctis-admin
  user:
    client-certificate-data: <BASE64_CLIENT_CERT>
    client-key-data: <BASE64_CLIENT_KEY>
`;
}

export function generateK3sWorkloadYaml(w: K3sWorkload): string {
  const primaryPort = parseInt(w.ports.split(',')[0].split('->')[0].trim(), 10) || 80;
  const blocks: string[] = [];

  if (w.pvcSizeGb && w.storageClass) {
    blocks.push(`apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ${w.name}-data
  namespace: ${w.namespace}
spec:
  accessModes:
    - ${w.storageClass.includes('nfs') ? 'ReadWriteMany' : 'ReadWriteOnce'}
  storageClassName: ${w.storageClass}
  resources:
    requests:
      storage: ${w.pvcSizeGb}Gi`);
  }

  blocks.push(`apiVersion: apps/v1
kind: ${w.kind}
metadata:
  name: ${w.name}
  namespace: ${w.namespace}
spec:
  ${w.kind === 'StatefulSet' ? `serviceName: ${w.name}\n  ` : ''}replicas: ${w.replicas}
  selector:
    matchLabels:
      app: ${w.name}
  template:
    metadata:
      labels:
        app: ${w.name}
    spec:
      containers:
        - name: ${w.name}
          image: ${w.image}
          ports:
            - containerPort: ${primaryPort}
          resources:
            requests:
              cpu: "${w.cpuMillicores}m"
              memory: "${w.memoryMb}Mi"${
                w.pvcSizeGb && w.storageClass
                  ? `
          volumeMounts:
            - name: data
              mountPath: /data
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: ${w.name}-data`
                  : ''
              }`);

  blocks.push(`apiVersion: v1
kind: Service
metadata:
  name: ${w.name}
  namespace: ${w.namespace}
spec:
  selector:
    app: ${w.name}
  ports:
    - port: ${primaryPort}
      targetPort: ${primaryPort}`);

  if (w.ingressHost) {
    blocks.push(`apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: ${w.name}-ingress
  namespace: ${w.namespace}
  annotations:
    traefik.ingress.kubernetes.io/router.entrypoints: websecure
spec:
  rules:
    - host: ${w.ingressHost}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: ${w.name}
                port:
                  number: ${primaryPort}`);
  }

  return blocks.join('\n---\n') + '\n';
}
