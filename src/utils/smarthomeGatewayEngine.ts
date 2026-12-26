import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type SmartProtocol = 'zigbee' | 'matter-thread' | 'mqtt-native';

export interface SmarthomeBrokerConfig {
  mqttPort: number;
  tlsEnabled: boolean;
  aclEnforced: boolean;
  zigbeeCoordinatorPath: string;
  zigbeeChannel: number;
  matterOtbrEnabled: boolean;
  permitJoinSeconds: number;
}

export interface SmarthomeDeviceSlot {
  id: string;
  name: string;
  room: string;
  protocol: SmartProtocol;
  topicPrefix: string;
  online: boolean;
  batteryPct: number | null;
  lqi: number;
}

export const DEFAULT_SMARTHOME_BROKER: SmarthomeBrokerConfig = {
  mqttPort: 1883,
  tlsEnabled: true,
  aclEnforced: true,
  zigbeeCoordinatorPath: '/dev/serial/by-id/usb-ITead_Sonoff_Zigbee_3.0_USB_Dongle_Plus-if00-port0',
  zigbeeChannel: 25,
  matterOtbrEnabled: true,
  permitJoinSeconds: 0,
};

export const DEFAULT_SMARTHOME_DEVICES: SmarthomeDeviceSlot[] = [
  {
    id: 'sh-dev-01',
    name: 'Serverraum Klima- & Taupunkt-Sensor',
    room: 'Technikraum',
    protocol: 'zigbee',
    topicPrefix: 'zigbee2mqtt/technikraum/klima',
    online: true,
    batteryPct: 92,
    lqi: 214,
  },
  {
    id: 'sh-dev-02',
    name: 'USV-Steckdose Leistungs-Messung',
    room: 'Technikraum',
    protocol: 'mqtt-native',
    topicPrefix: 'arctisos/power/ups-rack',
    online: true,
    batteryPct: null,
    lqi: 255,
  },
  {
    id: 'sh-dev-03',
    name: 'Türkontakt Eingang Nord (Matter)',
    room: 'Flur',
    protocol: 'matter-thread',
    topicPrefix: 'matter/flur/tuer-nord',
    online: true,
    batteryPct: 84,
    lqi: 196,
  },
];

export function isAllowedSerialByIdPath(devicePath: string): boolean {
  const clean = String(devicePath || '').trim();
  if (!clean || clean.includes('..') || clean.includes('\0') || clean.length > 160) return false;
  return /^\/dev\/serial\/by-id\/[a-zA-Z0-9._:-]+$/.test(clean);
}

export function isSafeMqttTopicPrefix(topic: string): boolean {
  const clean = String(topic || '').trim();
  if (!clean || clean.length > 96 || clean.startsWith('/') || clean.includes('#') || clean.includes('+')) {
    return false;
  }
  return /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(clean);
}

export function evaluateSmarthomeHealth(
  broker: SmarthomeBrokerConfig,
  devices: SmarthomeDeviceSlot[]
): {
  onlineDevices: number;
  totalDevices: number;
  avgLqi: number;
  localOnlyHardened: boolean;
} {
  const onlineDevices = devices.filter((d) => d.online).length;
  const avgLqi =
    devices.length > 0
      ? Math.round(devices.reduce((sum, d) => sum + d.lqi, 0) / devices.length)
      : 0;
  const localOnlyHardened =
    broker.aclEnforced && broker.tlsEnabled && isAllowedSerialByIdPath(broker.zigbeeCoordinatorPath);
  return {
    onlineDevices,
    totalDevices: devices.length,
    avgLqi,
    localOnlyHardened,
  };
}

export function generateMosquittoAndZ2mConfig(broker: SmarthomeBrokerConfig): string {
  const safePort = Number.isInteger(broker.mqttPort) && broker.mqttPort >= 1024 && broker.mqttPort <= 65535 ? broker.mqttPort : 1883;
  const safeChan = Number.isInteger(broker.zigbeeChannel) && broker.zigbeeChannel >= 11 && broker.zigbeeChannel <= 26 ? broker.zigbeeChannel : 25;
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Lokaler Mosquitto & Zigbee2MQTT Stack`,
    '# --- /etc/mosquitto/conf.d/arctisos.conf ---',
    `listener ${safePort} 127.0.0.1`,
    ...(broker.tlsEnabled ? ['listener 8883 0.0.0.0', 'cafile /etc/arctisos/ca/local-ca.crt'] : []),
    `allow_anonymous ${broker.aclEnforced ? 'false' : 'true'}`,
    ...(broker.aclEnforced ? ['password_file /etc/mosquitto/passwd', 'acl_file /etc/mosquitto/acl'] : []),
    '',
    '# --- /srv/zigbee2mqtt/data/configuration.yaml ---',
    'homeassistant: true',
    `permit_join: ${broker.permitJoinSeconds > 0 ? 'true' : 'false'}`,
    'serial:',
    `  port: ${broker.zigbeeCoordinatorPath}`,
    'advanced:',
    `  channel: ${safeChan}`,
    `# Matter/Thread OTBR Bridge: ${broker.matterOtbrEnabled ? 'AKTIV (fd00:arctis::/64)' : 'DEAKTIVIERT'}`,
  ].join('\n');
}

export function buildSmarthomeGatewayEvidenceReport(
  hostname: string,
  broker: SmarthomeBrokerConfig,
  devices: SmarthomeDeviceSlot[]
): { filename: string; text: string; sha256: string } {
  const health = evaluateSmarthomeHealth(broker, devices);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Smart-Home-, MQTT-, Zigbee- & Matter-Gateway Audit`,
    `Host: ${hostname} · Geräte online: ${health.onlineDevices}/${health.totalDevices} · Ø LQI: ${health.avgLqi} · Gehärtet: ${health.localOnlyHardened ? 'JA' : 'PRÜFEN'}`,
    `Broker: Port ${broker.mqttPort} · TLS: ${broker.tlsEnabled ? 'AN' : 'AUS'} · ACL: ${broker.aclEnforced ? 'AN' : 'AUS'} · Zigbee-Kanal: ${broker.zigbeeChannel} · Matter-OTBR: ${broker.matterOtbrEnabled ? 'AN' : 'AUS'}`,
    '',
    ...devices.map(
      (d) => `- ${d.name} (${d.room}) · ${d.protocol} · Topic: ${d.topicPrefix} · LQI: ${d.lqi} · ${d.online ? 'ONLINE' : 'OFFLINE'}`
    ),
  ].join('\n');
  return {
    filename: `arctisos-smarthome-gateway-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
