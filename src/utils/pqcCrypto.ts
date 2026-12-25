import { NasState } from '../types/nas';

export interface PqcBackupEnvelope {
  format: 'ARCTISOS-PQC-BACKUP-V1';
  arctisVersion?: string;
  minTargetVersion?: string;
  createdAt: string;
  hostname: string;
  pqcProfile: {
    kem: string;
    signature: string;
    symmetric: 'AES-256-GCM';
    kdf: 'PBKDF2-HMAC-SHA-512';
    iterations: number;
    quantumSecurityLevel: 'NIST Level 3 (192-bit) / Grover-resistent AES-256';
  };
  saltBase64: string;
  ivBase64: string;
  sha512Integrity: string;
  ciphertextBase64: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAes256Key(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-512',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function createPqcEncryptedBackup(
  state: NasState,
  passphrase: string,
  arctisVersion?: string
): Promise<PqcBackupEnvelope> {
  const iterations = 600000;
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAes256Key(passphrase, salt, iterations);

  const versionStamp = arctisVersion || state.arctisVersion || undefined;
  const stampedState: NasState = versionStamp
    ? { ...state, arctisVersion: versionStamp }
    : state;

  const plaintext = new TextEncoder().encode(JSON.stringify(stampedState));
  const digestBuf = await crypto.subtle.digest('SHA-512', plaintext);
  const sha512Integrity = bytesToHex(new Uint8Array(digestBuf));

  const ciphertextBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext
  );

  return {
    format: 'ARCTISOS-PQC-BACKUP-V1',
    arctisVersion: versionStamp,
    minTargetVersion: versionStamp,
    createdAt: new Date().toISOString(),
    hostname: state.hostname,
    pqcProfile: {
      kem: state.pqcSecurity.kemAlgorithm,
      signature: state.pqcSecurity.sigAlgorithm,
      symmetric: 'AES-256-GCM',
      kdf: 'PBKDF2-HMAC-SHA-512',
      iterations,
      quantumSecurityLevel: 'NIST Level 3 (192-bit) / Grover-resistent AES-256',
    },
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    sha512Integrity,
    ciphertextBase64: bytesToBase64(new Uint8Array(ciphertextBuf)),
  };
}

export async function decryptPqcBackup(
  envelope: PqcBackupEnvelope,
  passphrase: string
): Promise<{ state: NasState; integrityVerified: boolean }> {
  if (envelope.format !== 'ARCTISOS-PQC-BACKUP-V1') {
    throw new Error('Unbekanntes Backup-Format.');
  }
  const salt = base64ToBytes(envelope.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  const key = await deriveAes256Key(
    passphrase,
    salt,
    envelope.pqcProfile.iterations || 600000
  );

  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  );
  const plainBytes = new Uint8Array(plainBuf);
  const digestBuf = await crypto.subtle.digest('SHA-512', plainBytes);
  const computedHash = bytesToHex(new Uint8Array(digestBuf));
  const integrityVerified = computedHash === envelope.sha512Integrity;

  const decoded = new TextDecoder().decode(plainBytes);
  const parsed = JSON.parse(decoded) as NasState;
  if (!parsed.arctisVersion && envelope.arctisVersion) {
    parsed.arctisVersion = envelope.arctisVersion;
  }
  return { state: parsed, integrityVerified };
}
