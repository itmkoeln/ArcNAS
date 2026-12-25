import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type GithubOtaChannel = 'mainline' | 'stable';

export interface GithubOtaPolicy {
  repo: string;
  channel: GithubOtaChannel;
  verifySha256: boolean;
  autoCreateRollback: boolean;
  includeOfflineIsoLink: boolean;
}

export interface GithubOtaReleaseSnapshot {
  repo: string;
  channel: GithubOtaChannel;
  activeVersion: string;
  activeCodename: string;
  releaseTag: string;
  isoReleaseTag: string;
  bundleDownloadUrl: string;
  sumsDownloadUrl: string;
  isoReleaseUrl: string;
  deployCommand: string;
  rollbackCommand: string;
}

export const DEFAULT_GITHUB_OTA_POLICY: GithubOtaPolicy = {
  repo: 'itmkoeln/ArcNAS',
  channel: 'mainline',
  verifySha256: true,
  autoCreateRollback: true,
  includeOfflineIsoLink: true,
};

export function validateGithubRepoSlug(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = String(raw || '').trim();
  if (!/^[A-Za-z0-9._-]{1,64}\/[A-Za-z0-9._-]{1,64}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'GitHub-Repository muss exakt im Format owner/repo vorliegen (z. B. itmkoeln/ArcNAS).',
    };
  }
  return { valid: true, normalized };
}

export function buildGithubOtaSnapshot(policy: GithubOtaPolicy): GithubOtaReleaseSnapshot {
  const check = validateGithubRepoSlug(policy.repo);
  const safeRepo = check.valid ? check.normalized : 'itmkoeln/ArcNAS';
  const releaseTag = policy.channel === 'stable' ? `v${ARCTIS_CURRENT_VERSION}` : 'mainline';
  const isoReleaseTag = policy.channel === 'stable' ? `v${ARCTIS_CURRENT_VERSION}-iso` : 'mainline-iso';
  const bundleDownloadUrl = `https://github.com/${safeRepo}/releases/download/${releaseTag}/arctisos-dist.tar.gz`;
  const sumsDownloadUrl = `https://github.com/${safeRepo}/releases/download/${releaseTag}/SHA256SUMS.txt`;
  const isoReleaseUrl = `https://github.com/${safeRepo}/releases/tag/${isoReleaseTag}`;
  const deployCommand =
    policy.channel === 'mainline'
      ? `sudo /usr/local/bin/arctis-deploy-webui.sh --github-mainline ${safeRepo} --if-changed`
      : `sudo /usr/local/bin/arctis-deploy-webui.sh "${bundleDownloadUrl}" --if-changed`;
  const rollbackCommand = `sudo /usr/local/bin/arctis-deploy-webui.sh /var/lib/arctisos/webui-rollbacks/rollback-v${ARCTIS_CURRENT_VERSION}.tar.gz`;

  return {
    repo: safeRepo,
    channel: policy.channel,
    activeVersion: ARCTIS_CURRENT_VERSION,
    activeCodename: ARCTIS_CURRENT_CODENAME,
    releaseTag,
    isoReleaseTag,
    bundleDownloadUrl,
    sumsDownloadUrl,
    isoReleaseUrl,
    deployCommand,
    rollbackCommand,
  };
}

export function buildGithubOtaEvidenceReport(
  hostname: string,
  policy: GithubOtaPolicy,
  bundleSha256?: string
): { text: string; sha256: string } {
  const snap = buildGithubOtaSnapshot(policy);
  const digest = bundleSha256 || sha256HexSync(`${snap.repo}:${snap.releaseTag}:${snap.activeVersion}`);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — GitHub-OTA-Updater Nachweis`,
    '========================================================================',
    `Host:            ${hostname}`,
    `Repository:      ${snap.repo}`,
    `Kanal / Tag:     ${snap.channel} (${snap.releaseTag})`,
    `WebGUI-Bundle:   ${snap.bundleDownloadUrl}`,
    `Offline-ISO:     ${snap.isoReleaseUrl}`,
    `SHA-256 Prüfung: ${policy.verifySha256 ? 'ERZWUNGEN' : 'optional'} (${digest.slice(0, 24)}…)`,
    `Auto-Rollback:   ${policy.autoCreateRollback ? 'AKTIV' : 'deaktiviert'}`,
    `Deploy-Befehl:   ${snap.deployCommand}`,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return { text: `${unsigned}\nSHA-256:         ${sha256}\n`, sha256 };
}
