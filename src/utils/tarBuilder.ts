export interface TarFileEntry {
  path: string;
  content: string | Uint8Array;
  mode?: number; // e.g. 0o755 for executables, 0o644 for normal files
}

function writeOctal(buffer: Uint8Array, offset: number, length: number, value: number) {
  const str = value.toString(8).padStart(length - 1, '0');
  for (let i = 0; i < length - 1; i++) {
    buffer[offset + i] = str.charCodeAt(i);
  }
  buffer[offset + length - 1] = 0;
}

function writeString(buffer: Uint8Array, offset: number, maxLen: number, text: string) {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(text);
  const len = Math.min(bytes.length, maxLen);
  for (let i = 0; i < len; i++) {
    buffer[offset + i] = bytes[i];
  }
}

/**
 * Creates a valid POSIX USTAR .tar archive Blob in pure TypeScript.
 * Extractable on Linux/macOS/Windows via `tar -xf <filename>.tar`.
 */
export function buildUstarTarBlob(entries: TarFileEntry[]): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const mtime = Math.floor(Date.now() / 1000);

  for (const entry of entries) {
    const fileBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const header = new Uint8Array(512);

    // Split path into prefix (155 bytes) and name (100 bytes) if > 100 chars
    let name = entry.path;
    let prefix = '';
    if (name.length > 100) {
      const idx = name.lastIndexOf('/', 155);
      if (idx > 0) {
        prefix = name.slice(0, idx);
        name = name.slice(idx + 1);
      }
    }

    writeString(header, 0, 100, name);
    writeOctal(header, 100, 8, entry.mode ?? 0o644);
    writeOctal(header, 108, 8, 0); // uid
    writeOctal(header, 116, 8, 0); // gid
    writeOctal(header, 124, 12, fileBytes.length);
    writeOctal(header, 136, 12, mtime);

    // Fill checksum field with spaces prior to calculating checksum
    for (let i = 148; i < 156; i++) {
      header[i] = 32;
    }

    header[156] = 48; // '0' regular file
    writeString(header, 257, 6, 'ustar');
    header[262] = 0;
    header[263] = 48; // '0'
    header[264] = 48; // '0'
    writeString(header, 265, 32, 'root');
    writeString(header, 297, 32, 'root');
    if (prefix) {
      writeString(header, 345, 155, prefix);
    }

    let checksum = 0;
    for (let i = 0; i < 512; i++) {
      checksum += header[i];
    }
    writeOctal(header, 148, 7, checksum);
    header[155] = 32;

    chunks.push(header);
    chunks.push(fileBytes);

    const remainder = fileBytes.length % 512;
    if (remainder !== 0) {
      chunks.push(new Uint8Array(512 - remainder));
    }
  }

  // Two 512-byte zero blocks signal EOF in POSIX tar
  chunks.push(new Uint8Array(1024));

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const combined = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    combined.set(chunk, cursor);
    cursor += chunk.length;
  }

  return new Blob([combined], { type: 'application/x-tar' });
}
