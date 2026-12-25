import { ARCTIS_CURRENT_VERSION, ARCTIS_LATEST_RELEASE } from '../data/releaseHistory';

/**
 * Quiet kernel & systemd boot parameters for /etc/default/grub (GRUB_CMDLINE_LINUX_DEFAULT).
 * Suppresses scrolling kernel/udev/systemd lines on tty1 while keeping full logs in journalctl & dmesg.
 */
export const ARCTIS_QUIET_BOOT_TOKENS = [
  'quiet',
  'loglevel=3',
  'rd.systemd.show_status=auto',
  'rd.udev.log_level=3',
  'vt.global_cursor_default=0',
  'systemd.show_status=auto',
] as const;

export const ARCTIS_QUIET_BOOT_PARAMS = ARCTIS_QUIET_BOOT_TOKENS.join(' ');

/**
 * Generates `/usr/local/bin/arctis-boot-splash.mjs` — a zero-dependency native Linux
 * Framebuffer (`/dev/fb0`) graphical boot screen showing "ArctisOS NAS startet..."
 * while kernel/systemd boot messages stay hidden on tty1.
 */
export function generateBootSplashScript(
  version: string = ARCTIS_CURRENT_VERSION,
  codename: string = ARCTIS_LATEST_RELEASE.codename
): string {
  const safeCodename = codename.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return `#!/usr/bin/env node
// ==============================================================================
// ArctisOS NAS — Native Linux Framebuffer (/dev/fb0) Boot-Screen
// Zeigt einen ruhigen grafischen "ArctisOS NAS startet..." Bildschirm auf tty1
// bis die NAS-Dienste & WebUI bereit sind und arctis-console.service uebernimmt.
// ==============================================================================
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const ARCTIS_VERSION = ${JSON.stringify(version)};
const ARCTIS_CODENAME = ${JSON.stringify(safeCodename)};
const FB_DEV = '/dev/fb0';
const FB_SYS = '/sys/class/graphics/fb0';
const HAS_PYTHON3 = fs.existsSync('/usr/bin/python3');

let running = true;
let webUiReady = false;
let webUiReadyAt = 0;
let timer = null;
let kdGraphicsActive = false;
const startedAt = Date.now();

const TTY_MODE_PY = [
  'import fcntl,os,sys',
  'mode=int(sys.argv[1])',
  'fd=os.open("/dev/tty1",os.O_RDWR)',
  'try: fcntl.ioctl(fd,0x4B3A,mode)',
  'finally: os.close(fd)',
].join('\\n');

function setTtyGraphicsMode(enable) {
  try {
    if (fs.existsSync('/sys/class/graphics/fbcon/cursor_blink')) {
      fs.writeFileSync('/sys/class/graphics/fbcon/cursor_blink', enable ? '0' : '1');
    }
  } catch {}
  if (!HAS_PYTHON3) return;
  try {
    execFileSync('/usr/bin/python3', ['-c', TTY_MODE_PY, enable ? '1' : '0'], { stdio: 'ignore', timeout: 1000 });
    kdGraphicsActive = enable;
  } catch {}
}

function shutdown() {
  running = false;
  if (timer) clearInterval(timer);
  if (kdGraphicsActive && !fs.existsSync('/run/arctis-console-active')) {
    setTtyGraphicsMode(false);
  }
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
for (const sig of ['SIGQUIT', 'SIGTSTP', 'SIGHUP']) {
  try { process.on(sig, () => {}); } catch {}
}

const FONT_5X7 = {
  ' ': [0x00,0x00,0x00,0x00,0x00], '!': [0x00,0x00,0x5f,0x00,0x00], '"': [0x00,0x07,0x00,0x07,0x00],
  '#': [0x14,0x7f,0x14,0x7f,0x14], '$': [0x24,0x2a,0x7f,0x2a,0x12], '%': [0x23,0x13,0x08,0x64,0x62],
  '&': [0x36,0x49,0x55,0x22,0x50], "'": [0x00,0x05,0x03,0x00,0x00], '(': [0x00,0x1c,0x22,0x41,0x00],
  ')': [0x00,0x41,0x22,0x1c,0x00], '*': [0x14,0x08,0x3e,0x08,0x14], '+': [0x08,0x08,0x3e,0x08,0x08],
  ',': [0x00,0x50,0x30,0x00,0x00], '-': [0x08,0x08,0x08,0x08,0x08], '.': [0x00,0x60,0x60,0x00,0x00],
  '/': [0x20,0x10,0x08,0x04,0x02], '0': [0x3e,0x51,0x49,0x45,0x3e], '1': [0x00,0x42,0x7f,0x40,0x00],
  '2': [0x42,0x61,0x51,0x49,0x46], '3': [0x21,0x41,0x45,0x4b,0x31], '4': [0x18,0x14,0x12,0x7f,0x10],
  '5': [0x27,0x45,0x45,0x45,0x39], '6': [0x3c,0x4a,0x49,0x49,0x30], '7': [0x01,0x71,0x09,0x05,0x03],
  '8': [0x36,0x49,0x49,0x49,0x36], '9': [0x06,0x49,0x49,0x29,0x1e], ':': [0x00,0x36,0x36,0x00,0x00],
  ';': [0x00,0x56,0x36,0x00,0x00], '<': [0x08,0x14,0x22,0x41,0x00], '=': [0x14,0x14,0x14,0x14,0x14],
  '>': [0x00,0x41,0x22,0x14,0x08], '?': [0x02,0x01,0x51,0x09,0x06], '@': [0x32,0x49,0x79,0x41,0x3e],
  'A': [0x7e,0x11,0x11,0x11,0x7e], 'B': [0x7f,0x49,0x49,0x49,0x36], 'C': [0x3e,0x41,0x41,0x41,0x22],
  'D': [0x7f,0x41,0x41,0x22,0x1c], 'E': [0x7f,0x49,0x49,0x49,0x41], 'F': [0x7f,0x09,0x09,0x09,0x01],
  'G': [0x3e,0x41,0x49,0x49,0x7a], 'H': [0x7f,0x08,0x08,0x08,0x7f], 'I': [0x00,0x41,0x7f,0x41,0x00],
  'J': [0x20,0x40,0x41,0x3f,0x01], 'K': [0x7f,0x08,0x14,0x22,0x41], 'L': [0x7f,0x40,0x40,0x40,0x40],
  'M': [0x7f,0x02,0x0c,0x02,0x7f], 'N': [0x7f,0x04,0x08,0x10,0x7f], 'O': [0x3e,0x41,0x41,0x41,0x3e],
  'P': [0x7f,0x09,0x09,0x09,0x06], 'Q': [0x3e,0x41,0x51,0x21,0x5e], 'R': [0x7f,0x09,0x19,0x29,0x46],
  'S': [0x46,0x49,0x49,0x49,0x31], 'T': [0x01,0x01,0x7f,0x01,0x01], 'U': [0x3f,0x40,0x40,0x40,0x3f],
  'V': [0x1f,0x20,0x40,0x20,0x1f], 'W': [0x3f,0x40,0x38,0x40,0x3f], 'X': [0x63,0x14,0x08,0x14,0x63],
  'Y': [0x07,0x08,0x70,0x08,0x07], 'Z': [0x61,0x51,0x49,0x45,0x43], '[': [0x00,0x7f,0x41,0x41,0x00],
  '\\\\': [0x02,0x04,0x08,0x10,0x20], ']': [0x00,0x41,0x41,0x7f,0x00], '^': [0x04,0x02,0x01,0x02,0x04],
  '_': [0x40,0x40,0x40,0x40,0x40], '\`': [0x00,0x01,0x02,0x04,0x00], 'a': [0x20,0x54,0x54,0x54,0x78],
  'b': [0x7f,0x48,0x44,0x44,0x38], 'c': [0x38,0x44,0x44,0x44,0x20], 'd': [0x38,0x44,0x44,0x48,0x7f],
  'e': [0x38,0x54,0x54,0x54,0x18], 'f': [0x08,0x7e,0x09,0x01,0x02], 'g': [0x0c,0x52,0x52,0x52,0x3e],
  'h': [0x7f,0x08,0x04,0x04,0x78], 'i': [0x00,0x44,0x7d,0x40,0x00], 'j': [0x20,0x40,0x44,0x3d,0x00],
  'k': [0x7f,0x10,0x28,0x44,0x00], 'l': [0x00,0x41,0x7f,0x40,0x00], 'm': [0x7c,0x04,0x18,0x04,0x78],
  'n': [0x7c,0x08,0x04,0x04,0x78], 'o': [0x38,0x44,0x44,0x44,0x38], 'p': [0x7c,0x14,0x14,0x14,0x08],
  'q': [0x08,0x14,0x14,0x18,0x7c], 'r': [0x7c,0x08,0x04,0x04,0x08], 's': [0x48,0x54,0x54,0x54,0x20],
  't': [0x04,0x3f,0x44,0x40,0x20], 'u': [0x3c,0x40,0x40,0x20,0x7c], 'v': [0x1c,0x20,0x40,0x20,0x1c],
  'w': [0x3c,0x40,0x30,0x40,0x3c], 'x': [0x44,0x28,0x10,0x28,0x44], 'y': [0x0c,0x50,0x50,0x50,0x3c],
  'z': [0x44,0x64,0x54,0x4c,0x44], '{': [0x00,0x08,0x36,0x41,0x00], '|': [0x00,0x00,0x7f,0x00,0x00],
  '}': [0x00,0x41,0x36,0x08,0x00], '~': [0x08,0x04,0x08,0x10,0x08],
};

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function decodePng(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    if (buf.length < 33) return null;
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) return null;
    let pos = 8, width = 0, height = 0, bitDepth = 8, colorType = 2;
    const idatChunks = [];
    while (pos + 8 <= buf.length) {
      const len = buf.readUInt32BE(pos);
      const type = buf.toString('ascii', pos + 4, pos + 8);
      const dataStart = pos + 8;
      if (dataStart + len > buf.length) break;
      if (type === 'IHDR' && len >= 13) {
        width = buf.readUInt32BE(dataStart);
        height = buf.readUInt32BE(dataStart + 4);
        bitDepth = buf[dataStart + 8];
        colorType = buf[dataStart + 9];
        if (bitDepth !== 8 || buf[dataStart + 12] !== 0) return null;
      } else if (type === 'IDAT') idatChunks.push(buf.subarray(dataStart, dataStart + len));
      else if (type === 'IEND') break;
      pos = dataStart + len + 4;
    }
    if (!width || !height || idatChunks.length === 0) return null;
    const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
    if (!channels) return null;
    const raw = zlib.inflateSync(Buffer.concat(idatChunks));
    const stride = width * channels;
    const recon = new Uint8Array(height * stride);
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (stride + 1)];
      const srcRow = y * (stride + 1) + 1;
      const dstRow = y * stride;
      for (let x = 0; x < stride; x++) {
        const val = raw[srcRow + x];
        const left = x >= channels ? recon[dstRow + x - channels] : 0;
        const up = y > 0 ? recon[dstRow - stride + x] : 0;
        const upLeft = y > 0 && x >= channels ? recon[dstRow - stride + x - channels] : 0;
        let out = val;
        if (filter === 1) out = (val + left) & 0xff;
        else if (filter === 2) out = (val + up) & 0xff;
        else if (filter === 3) out = (val + ((left + up) >> 1)) & 0xff;
        else if (filter === 4) out = (val + paeth(left, up, upLeft)) & 0xff;
        recon[dstRow + x] = out;
      }
    }
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0, j = 0; i < width * height; i++, j += 4) {
      const s = i * channels;
      if (channels === 4) { rgba[j]=recon[s]; rgba[j+1]=recon[s+1]; rgba[j+2]=recon[s+2]; rgba[j+3]=recon[s+3]; }
      else if (channels === 3) { rgba[j]=recon[s]; rgba[j+1]=recon[s+1]; rgba[j+2]=recon[s+2]; rgba[j+3]=255; }
      else if (channels === 2) { rgba[j]=recon[s]; rgba[j+1]=recon[s]; rgba[j+2]=recon[s]; rgba[j+3]=recon[s+1]; }
      else { rgba[j]=recon[s]; rgba[j+1]=recon[s]; rgba[j+2]=recon[s]; rgba[j+3]=255; }
    }
    return { width, height, rgba };
  } catch { return null; }
}

const QUERY_FB_PY = [
  'import fcntl,json,struct',
  'fd=open("/dev/fb0","r+b",buffering=0)',
  'vb=bytearray(160); fcntl.ioctl(fd,0x4600,vb)',
  'fb=bytearray(80); fcntl.ioctl(fd,0x4602,fb)',
  'fd.close()',
  'xres,yres=struct.unpack_from("<II",vb,0)',
  'bpp=struct.unpack_from("<I",vb,24)[0]',
  'r_off=struct.unpack_from("<I",vb,32)[0]',
  'g_off=struct.unpack_from("<I",vb,44)[0]',
  'b_off=struct.unpack_from("<I",vb,56)[0]',
  'smem=struct.unpack_from("<I",fb,24)[0]',
  'stride=struct.unpack_from("<I",fb,48)[0]',
  'print(json.dumps({"w":xres,"h":yres,"bpp":bpp,"stride":stride,"smem":smem,"r":r_off,"g":g_off,"b":b_off}))',
].join('\\n');

const BLIT_FB_PY = [
  'import fcntl,os,struct,sys',
  'data=sys.stdin.buffer.read()',
  'fd=os.open("/dev/fb0",os.O_RDWR)',
  'try:',
  ' fb=bytearray(80); fcntl.ioctl(fd,0x4602,fb)',
  ' smem=struct.unpack_from("<I",fb,24)[0]',
  ' n=min(len(data),smem) if smem>0 else len(data)',
  ' pos=0',
  ' while pos<n:',
  '  w=os.pwrite(fd,data[pos:min(n,pos+262144)],pos)',
  '  if w<=0: break',
  '  pos+=w',
  ' vb=bytearray(160); fcntl.ioctl(fd,0x4600,vb)',
  ' try: fcntl.ioctl(fd,0x4606,vb)',
  ' except OSError: pass',
  'finally:',
  ' os.close(fd)',
].join('\\n');

function readFbGeometry() {
  let name = '';
  try { name = fs.readFileSync(FB_SYS + '/name', 'utf8').trim().toLowerCase(); } catch {}
  if (HAS_PYTHON3) {
    try {
      const out = execFileSync('/usr/bin/python3', ['-c', QUERY_FB_PY], { encoding: 'utf8', timeout: 1200 }).trim();
      const q = JSON.parse(out);
      if (q.w >= 320 && q.h >= 240 && q.bpp >= 16) {
        const stride = q.stride >= q.w * (q.bpp >> 3) ? q.stride : q.w * (q.bpp >> 3);
        const smem = q.smem > 0 ? q.smem : stride * q.h;
        return {
          name, width: q.w, height: q.h, bpp: q.bpp, stride, smem,
          rOff: q.r ?? 16, gOff: q.g ?? 8, bOff: q.b ?? 0,
          key: \`\${name}:\${q.w}x\${q.h}:\${q.bpp}:\${stride}:\${q.r}:\${q.g}:\${q.b}\`,
        };
      }
    } catch {}
  }
  const vs = fs.readFileSync(FB_SYS + '/virtual_size', 'utf8').trim().split(',').map(Number);
  const bpp = Number(fs.readFileSync(FB_SYS + '/bits_per_pixel', 'utf8').trim()) || 32;
  let width = vs[0] || 1024, height = vs[1] || 768;
  try {
    const m = fs.readFileSync(FB_SYS + '/mode', 'utf8').trim().match(/(\\d+)x(\\d+)/);
    if (m) {
      const mw = Number(m[1]), mh = Number(m[2]);
      if (mw >= 320 && mh >= 240 && mw <= width && mh <= height) { width = mw; height = mh; }
    }
  } catch {}
  let stride = width * (bpp >> 3);
  try {
    const s = Number(fs.readFileSync(FB_SYS + '/stride', 'utf8').trim());
    if (s >= width * (bpp >> 3)) stride = s;
  } catch {}
  return {
    name, width, height, bpp, stride, smem: stride * height,
    rOff: 16, gOff: 8, bOff: 0,
    key: \`\${name}:\${width}x\${height}:\${bpp}:\${stride}:16:8:0\`,
  };
}

function blitFrame(buf, currentGeo) {
  if (HAS_PYTHON3) {
    execFileSync('/usr/bin/python3', ['-c', BLIT_FB_PY], {
      input: buf,
      stdio: ['pipe', 'ignore', 'ignore'],
      timeout: 3000,
    });
    return;
  }
  const fd = fs.openSync(FB_DEV, 'r+');
  try {
    const total = currentGeo.smem > 0 ? Math.min(buf.length, currentGeo.smem) : buf.length;
    let pos = 0;
    while (pos < total) {
      const n = fs.writeSync(fd, buf, pos, Math.min(65536, total - pos), pos);
      if (n <= 0) break;
      pos += n;
    }
  } finally {
    fs.closeSync(fd);
  }
}

class FbCanvas {
  constructor(geo) {
    this.w = geo.width; this.h = geo.height; this.bpp = geo.bpp; this.stride = geo.stride;
    this.rIdx = ((geo.rOff ?? 16) >> 3) & 3;
    this.gIdx = ((geo.gOff ?? 8) >> 3) & 3;
    this.bIdx = ((geo.bOff ?? 0) >> 3) & 3;
    this.aIdx = Math.max(0, Math.min(3, 6 - this.rIdx - this.gIdx - this.bIdx));
    this.buf = Buffer.alloc(geo.stride * geo.height);
  }
  setPixel(x, y, r, g, b) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    if (this.bpp === 32) {
      const off = y * this.stride + x * 4;
      this.buf[off + this.bIdx] = b; this.buf[off + this.gIdx] = g;
      this.buf[off + this.rIdx] = r; this.buf[off + this.aIdx] = 255;
    }
    else if (this.bpp === 24) { const off = y * this.stride + x * 3; this.buf[off] = b; this.buf[off+1] = g; this.buf[off+2] = r; }
    else if (this.bpp === 16) { const off = y * this.stride + x * 2; const v = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3); this.buf[off] = v & 0xff; this.buf[off+1] = (v >> 8) & 0xff; }
  }
  fillRect(x, y, w, h, r, g, b) {
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + w)), y1 = Math.min(this.h, Math.floor(y + h));
    for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) this.setPixel(px, py, r, g, b);
  }
  strokeRect(x, y, w, h, r, g, b) {
    this.fillRect(x, y, w, 1, r, g, b); this.fillRect(x, y + h - 1, w, 1, r, g, b);
    this.fillRect(x, y, 1, h, r, g, b); this.fillRect(x + w - 1, y, 1, h, r, g, b);
  }
  drawImageFit(img, boxX, boxY, boxW, boxH) {
    if (!img) return;
    const scale = Math.min(boxW / img.width, boxH / img.height);
    const dw = Math.max(1, Math.floor(img.width * scale)), dh = Math.max(1, Math.floor(img.height * scale));
    const ox = Math.floor(boxX + (boxW - dw) / 2), oy = Math.floor(boxY + (boxH - dh) / 2);
    const sxRatio = img.width / dw, syRatio = img.height / dh;
    for (let dy = 0; dy < dh; dy++) {
      const sy = Math.min(img.height - 1, Math.floor(dy * syRatio));
      for (let dx = 0; dx < dw; dx++) {
        const sx = Math.min(img.width - 1, Math.floor(dx * sxRatio));
        const off = (sy * img.width + sx) * 4;
        if (img.rgba[off + 3] < 16) continue;
        this.setPixel(ox + dx, oy + dy, img.rgba[off], img.rgba[off + 1], img.rgba[off + 2]);
      }
    }
  }
  drawTextCentered(text, y, scale, r, g, b) {
    const clean = String(text || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
    const totalW = Math.max(0, clean.length * 6 * scale - scale);
    let cx = Math.floor((this.w - totalW) / 2);
    const step = 6 * scale;
    for (let i = 0; i < clean.length; i++) {
      const glyph = FONT_5X7[clean[i]] || FONT_5X7[' '];
      for (let col = 0; col < 5; col++) {
        const bits = glyph[col];
        for (let row = 0; row < 7; row++) {
          if ((bits >> row) & 1) {
            if (scale === 1) this.setPixel(cx + col, y + row, r, g, b);
            else this.fillRect(cx + col * scale, y + row * scale, scale, scale, r, g, b);
          }
        }
      }
      cx += step;
    }
  }
}

function hasGlobalIp() {
  const ifaces = os.networkInterfaces();
  const skipRe = /^(lo|docker\\d*|br-|veth|cni|flannel|cali|kube|virbr)/;
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list || skipRe.test(name)) continue;
    for (const addr of list) {
      if (!addr.internal && (addr.family === 'IPv4' || !addr.address.toLowerCase().startsWith('fe80:'))) {
        return true;
      }
    }
  }
  return false;
}

function probeWebUi() {
  if (webUiReady) return;
  const sock = net.createConnection({ host: '127.0.0.1', port: 3000 });
  sock.setTimeout(220);
  sock.once('connect', () => { webUiReady = true; webUiReadyAt = Date.now(); sock.destroy(); });
  sock.once('error', () => { sock.destroy(); });
  sock.once('timeout', () => { sock.destroy(); });
}

if (!fs.existsSync(FB_DEV) || !fs.existsSync(FB_SYS + '/virtual_size')) process.exit(2);

let geo = null;
let canvas = null;
let ttyCleared = false;
let consecutiveErrors = 0;

function ensureFbReady() {
  if (!fs.existsSync(FB_DEV) || !fs.existsSync(FB_SYS + '/virtual_size')) {
    throw new Error('fb0_missing');
  }
  const nextGeo = readFbGeometry();
  // On VMware vmwgfx/svgadrmfb without python3 ioctl/pwrite blit, fall back cleanly to ANSI text splash
  if ((nextGeo.name.includes('svga') || nextGeo.name.includes('vmwgfx')) && !HAS_PYTHON3) {
    process.exit(3);
  }
  if (!geo || geo.key !== nextGeo.key) {
    geo = nextGeo;
    canvas = new FbCanvas(geo);
    ttyCleared = false;
  }
}

let logoImg = null;
for (const p of ['/etc/arctisos/console-custom.png', '/etc/arctisos/arctis-nas.png', '/opt/archvault-webui/dist/assets/console/arctis-nas.png']) {
  logoImg = decodePng(p);
  if (logoImg) break;
}

let tick = 0;
function drawBootSplash() {
  if (!running) return;
  if (fs.existsSync('/run/arctis-console-active')) { shutdown(); return; }
  tick += 1;
  const elapsedSec = (Date.now() - startedAt) / 1000;
  if (elapsedSec > 90) { shutdown(); return; }
  if (webUiReady && webUiReadyAt > 0 && Date.now() - webUiReadyAt >= 1200) { shutdown(); return; }
  ensureFbReady();
  if (tick % 2 === 0) probeWebUi();

  const netReady = hasGlobalIp();
  let statusText = 'Dateisystem & Speicherpools werden initialisiert...';
  let targetPct = Math.min(38, 12 + elapsedSec * 6);
  if (elapsedSec > 2.5 || netReady) {
    statusText = netReady
      ? 'Netzwerk aktiv — starte Speicherdienste & WebUI...'
      : 'Netzwerk (IPv4 / IPv6) wird initialisiert...';
    targetPct = netReady ? Math.min(82, 48 + elapsedSec * 5) : Math.min(62, 32 + elapsedSec * 4);
  }
  if (webUiReady) {
    statusText = 'ArctisOS NAS bereit — oeffne Status-Konsole...';
    targetPct = 100;
  }

  const W = geo.width, H = geo.height;
  const titleScale = W >= 960 ? 3 : 2;
  const subScale = W >= 960 ? 2 : 1;

  // Deep OLED dark backdrop
  canvas.fillRect(0, 0, W, H, 5, 8, 13);
  // Subtle top brand accent stripe
  canvas.fillRect(0, 0, W, 3, 0, 120, 212);

  // Centered NAS appliance graphic
  const imgBoxH = Math.min(220, Math.floor(H * 0.32));
  const imgBoxW = Math.min(340, Math.floor(W * 0.42));
  const contentBlockH = imgBoxH + 145;
  const topY = Math.max(32, Math.floor((H - contentBlockH) / 2));

  if (logoImg) {
    canvas.drawImageFit(logoImg, Math.floor((W - imgBoxW) / 2), topY, imgBoxW, imgBoxH);
  } else {
    const bx = Math.floor((W - 180) / 2);
    canvas.fillRect(bx, topY + 24, 180, 110, 11, 20, 34);
    canvas.strokeRect(bx, topY + 24, 180, 110, 0, 120, 212);
    canvas.drawTextCentered('ARCTIS-OS', topY + 70, 2, 76, 194, 255);
  }

  // Headline: ARCTIS-OS NAS STARTET...
  const dots = '.'.repeat((tick % 4));
  const titleY = topY + imgBoxH + 22;
  canvas.drawTextCentered(\`ARCTIS-OS NAS STARTET\${dots.padEnd(3, ' ')}\`, titleY, titleScale, 240, 248, 255);

  // Release & Host subtitle
  const subY = titleY + titleScale * 7 + 14;
  canvas.drawTextCentered(\`v\${ARCTIS_VERSION} (\${ARCTIS_CODENAME})  |  \${os.hostname()}\`, subY, subScale === 2 ? 1 : 1, 120, 195, 255);

  // Animated progress track + sliding cyan highlight
  const barW = Math.min(440, Math.floor(W * 0.56));
  const barH = 10;
  const barX = Math.floor((W - barW) / 2);
  const barY = subY + 26;
  canvas.fillRect(barX, barY, barW, barH, 16, 26, 40);
  canvas.strokeRect(barX, barY, barW, barH, 34, 58, 86);
  const fillW = Math.max(12, Math.floor((barW - 2) * (Math.min(100, targetPct) / 100)));
  canvas.fillRect(barX + 1, barY + 1, fillW, barH - 2, 0, 120, 212);
  const pulseW = Math.min(64, fillW);
  const pulseX = barX + 1 + ((tick * 12) % Math.max(1, fillW - pulseW + 1));
  canvas.fillRect(pulseX, barY + 1, pulseW, barH - 2, 76, 194, 255);

  // Phase status text
  canvas.drawTextCentered(statusText, barY + 24, 1, 168, 192, 218);

  // Quiet bottom hint
  canvas.drawTextCentered(
    'Boot-Meldungen ausgeblendet  |  Systemprotokoll (journalctl) in der WebUI verfuegbar',
    H - 28,
    1,
    82,
    108,
    136
  );

  if (!ttyCleared) {
    try { fs.writeFileSync('/dev/tty1', '\\x1b[?25l\\x1b[2J\\x1b[H'); } catch {}
    setTtyGraphicsMode(true);
    ttyCleared = true;
  }
  blitFrame(canvas.buf, geo);
  consecutiveErrors = 0;
}

function safeTick() {
  try {
    drawBootSplash();
  } catch {
    consecutiveErrors += 1;
    if (consecutiveErrors >= 5) shutdown();
  }
}

safeTick();
timer = setInterval(safeTick, 1000);
`;
}

/**
 * Generates `/usr/local/bin/arctis-boot-splash.sh` which launches the native /dev/fb0
 * graphical boot screen and falls back to a clean centered text splash on serial consoles.
 */
export function generateBootSplashWrapperScript(
  version: string = ARCTIS_CURRENT_VERSION,
  codename: string = ARCTIS_LATEST_RELEASE.codename
): string {
  const safeCodename = codename.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Boot-Screen Starter (versteckt Boot-Meldungen auf tty1)
# Bevorzugt /dev/fb0 Echtbild-Bootscreen; faellt auf Text-Splash zurueck.
# ==============================================================================
trap 'exit 0' TERM INT
trap '' QUIT TSTP HUP

if [[ -e /dev/fb0 && -r /sys/class/graphics/fb0/virtual_size && -x /usr/local/bin/arctis-boot-splash.mjs && -x /usr/bin/node ]]; then
  /usr/bin/node /usr/local/bin/arctis-boot-splash.mjs
  rc=\$?
  if [[ "\${rc}" -eq 0 || "\${rc}" -eq 143 ]]; then
    exit 0
  fi
fi

# Text-Fallback fuer serielle Konsolen oder hypervisor-spezifische Framebuffer ohne /dev/fb0-Flush
printf '\\033[?25l\\033[2J\\033[H'
frames=('|' '/' '-' '\\\\')
i=0
while [[ ! -e /run/arctis-console-active ]]; do
  f="\${frames[\$((i % 4))]}"
  printf '\\033[8;1H'
  printf '  ========================================================================\\n'
  printf '                      ARCTIS-OS NAS STARTET...  [%s]\\n' "\${f}"
  printf '                    Version v${version} (${safeCodename})\\n'
  printf '  ========================================================================\\n'
  printf '      Speicherpools, Netzwerk & WebUI werden initialisiert...\\n'
  printf '      (Boot-Meldungen ausgeblendet — Logs ueber journalctl/WebUI)\\n'
  i=\$((i + 1))
  sleep 1
done
`;
}

/**
 * Generates `/etc/systemd/system/arctis-boot-splash.service` (starts immediately after local-fs.target).
 */
export function generateBootSplashService(): string {
  return `[Unit]
Description=ArctisOS NAS Boot-Screen (versteckt Boot-Meldungen hinter Startbildschirm)
DefaultDependencies=no
After=local-fs.target systemd-udevd.service
Wants=local-fs.target
Before=multi-user.target arctis-console.service getty@tty1.service autovt@tty1.service
Conflicts=getty@tty1.service autovt@tty1.service

[Service]
Type=simple
ExecStart=/usr/local/bin/arctis-boot-splash.sh
StandardInput=null
StandardOutput=tty
StandardError=tty
TTYPath=/dev/tty1
TTYReset=no
TTYVHangup=no
KillSignal=SIGTERM
TimeoutStopSec=3
Restart=no
SuccessExitStatus=0 143

[Install]
WantedBy=sysinit.target
`;
}

/**
 * Generates `/etc/sysctl.d/20-arctis-quiet-printk.conf` to silence late kernel console messages on tty1.
 */
export function generateQuietPrintkSysctl(): string {
  return `# ArctisOS Boot-Screen: unterdrueckt Kernel-Konsolenmeldungen auf tty1 (bleiben in dmesg/journalctl)
kernel.printk = 3 3 3 3
`;
}
