import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type NotifyProvider = 'ntfy' | 'matrix' | 'telegram' | 'webhook' | 'email';
export type NotifySeverity = 'info' | 'warn' | 'critical';

export interface NotificationRouteChannel {
  id: string;
  name: string;
  provider: NotifyProvider;
  target: string;
  minSeverity: NotifySeverity;
  categories: string[];
  quietHoursRespect: boolean;
  enabled: boolean;
}

export const DEFAULT_NOTIFY_CHANNELS: NotificationRouteChannel[] = [
  {
    id: 'ch-matrix',
    name: 'Matrix Ops-Raum',
    provider: 'matrix',
    target: 'https://matrix.example.org/_matrix/client/v3/rooms/ops',
    minSeverity: 'warn',
    categories: ['storage', 'security', 'failover'],
    quietHoursRespect: true,
    enabled: true,
  },
  {
    id: 'ch-telegram',
    name: 'Telegram Notfall-Bot',
    provider: 'telegram',
    target: 'https://api.telegram.org/bot***REDACTED***/sendMessage',
    minSeverity: 'critical',
    categories: ['security', 'failover', 'hardware'],
    quietHoursRespect: false,
    enabled: true,
  },
  {
    id: 'ch-ntfy',
    name: 'ntfy Smartphone-Push',
    provider: 'ntfy',
    target: 'https://ntfy.sh/arctis-nas-alerts',
    minSeverity: 'info',
    categories: ['backup', 'storage', 'quota'],
    quietHoursRespect: true,
    enabled: true,
  },
];

export function validateExternalWebhookUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr.trim());
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (!h || h === 'localhost' || h === '::1' || h === '[::1]') return false;
    if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
    if (h.endsWith('.local') || h.endsWith('.internal')) return false;
    return h.includes('.');
  } catch {
    return false;
  }
}

export function matchChannelsForEvent(
  channels: NotificationRouteChannel[],
  category: string,
  severity: NotifySeverity,
  inQuietHours = false
): NotificationRouteChannel[] {
  const rank: Record<NotifySeverity, number> = { info: 1, warn: 2, critical: 3 };
  return channels.filter((c) => {
    if (!c.enabled) return false;
    if (rank[severity] < rank[c.minSeverity]) return false;
    if (inQuietHours && c.quietHoursRespect && severity !== 'critical') return false;
    return c.categories.includes(category) || c.categories.includes('all');
  });
}

export function buildWebhookRouterEvidenceReport(
  hostname: string,
  channels: NotificationRouteChannel[]
): { filename: string; text: string; sha256: string } {
  const active = channels.filter((c) => c.enabled);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Benachrichtigungs- & Webhook-Router`,
    '========================================================================',
    `Host: ${hostname} | Aktive Kanäle: ${active.length}/${channels.length}`,
    '',
    ...channels.map(
      (c) =>
        `  - [${c.provider.toUpperCase()}] ${c.name} (>=${c.minSeverity}) · Kategorien: ${c.categories.join(', ')} · Ruhezeit: ${c.quietHoursRespect ? 'Respektiert' : 'Notfall-Durchbruch'}`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-webhook-router-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
