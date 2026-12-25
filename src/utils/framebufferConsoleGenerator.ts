import { ARCTIS_CURRENT_VERSION, ARCTIS_LATEST_RELEASE } from '../data/releaseHistory';

/**
 * Generates `/usr/local/bin/arctis-fb-console.mjs` — a zero-dependency Node.js
 * native Linux Framebuffer (`/dev/fb0`) graphical appliance console renderer.
 *
 * - Decodes real PNG images (pure Node.js zlib.inflateSync + full PNG filter support)
 * - Composites a flicker-free double-buffered OLED dark dashboard directly to `/dev/fb0`
 * - Supports 32bpp (BGRA/XRGB), 24bpp (BGR), and 16bpp (RGB565) framebuffers
 * - Works on VMware Workstation (vmwgfx/efifb), KVM/Proxmox (virtio-gpu/bochs),
 *   Hyper-V (hyperv_fb), and UEFI Bare-Metal without X11 or Wayland!
 */
export function generateFramebufferConsoleScript(
  version: string = ARCTIS_CURRENT_VERSION,
  codename: string = ARCTIS_LATEST_RELEASE.codename
): string {
  const safeCodename = codename.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return `#!/usr/bin/env node
// ==============================================================================
// ArctisOS NAS — Native Linux Framebuffer (/dev/fb0) Graphical Console
// Rendert echte PNG-Grafiken (4-Bay NAS + Codename-Tier / Custom-Grafik) sowie
// Live IPv4-/IPv6-Adressen direkt auf /dev/fb0 ohne X11/Wayland.
// ==============================================================================
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const ARCTIS_VERSION = ${JSON.stringify(version)};
const ARCTIS_CODENAME = ${JSON.stringify(safeCodename)};
const FB_DEV = '/dev/fb0';
const FB_SYS = '/sys/class/graphics/fb0';
const HAS_PYTHON3 = fs.existsSync('/usr/bin/python3');

// Trap interactive terminal signals so Ctrl+C / Ctrl+Z cannot break out on tty1
for (const sig of ['SIGINT', 'SIGQUIT', 'SIGTSTP', 'SIGHUP']) {
  try { process.on(sig, () => {}); } catch {}
}

// Crisp 5x7 ASCII bitmap font (0x20..0x7E) — 5 column bytes per glyph (LSB = top row)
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
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

// Pure Node.js PNG decoder (supports 8-bit Gray, RGB, Gray+A, RGBA, non-interlaced)
function decodePng(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    if (buf.length < 33) return null;
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) return null;

    let pos = 8;
    let width = 0, height = 0, bitDepth = 8, colorType = 2;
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
        const interlace = buf[dataStart + 12];
        if (bitDepth !== 8 || interlace !== 0) return null;
      } else if (type === 'IDAT') {
        idatChunks.push(buf.subarray(dataStart, dataStart + len));
      } else if (type === 'IEND') {
        break;
      }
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
      if (channels === 4) {
        rgba[j] = recon[s]; rgba[j + 1] = recon[s + 1]; rgba[j + 2] = recon[s + 2]; rgba[j + 3] = recon[s + 3];
      } else if (channels === 3) {
        rgba[j] = recon[s]; rgba[j + 1] = recon[s + 1]; rgba[j + 2] = recon[s + 2]; rgba[j + 3] = 255;
      } else if (channels === 2) {
        rgba[j] = recon[s]; rgba[j + 1] = recon[s]; rgba[j + 2] = recon[s]; rgba[j + 3] = recon[s + 1];
      } else {
        rgba[j] = recon[s]; rgba[j + 1] = recon[s]; rgba[j + 2] = recon[s]; rgba[j + 3] = 255;
      }
    }
    return { width, height, rgba };
  } catch {
    return null;
  }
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

const TTY_MODE_PY = [
  'import fcntl,os,sys',
  'mode=int(sys.argv[1])',
  'fd=os.open("/dev/tty1",os.O_RDWR)',
  'try: fcntl.ioctl(fd,0x4B3A,mode)',
  'finally: os.close(fd)',
].join('\\n');

let kdGraphicsActive = false;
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

function cleanupConsole(exitCode = 0) {
  try { if (fs.existsSync('/run/arctis-console-active')) fs.unlinkSync('/run/arctis-console-active'); } catch {}
  if (kdGraphicsActive) setTtyGraphicsMode(false);
  process.exit(exitCode);
}
process.on('SIGTERM', () => cleanupConsole(0));
process.on('SIGINT', () => cleanupConsole(0));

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
          bytesPerPixel: q.bpp >> 3,
          key: \`\${name}:\${q.w}x\${q.h}:\${q.bpp}:\${stride}:\${q.r}:\${q.g}:\${q.b}\`,
        };
      }
    } catch {}
  }
  const vs = fs.readFileSync(FB_SYS + '/virtual_size', 'utf8').trim().split(',').map(Number);
  const bpp = Number(fs.readFileSync(FB_SYS + '/bits_per_pixel', 'utf8').trim()) || 32;
  let width = vs[0] || 1024;
  let height = vs[1] || 768;
  try {
    const modes = fs.readFileSync(FB_SYS + '/mode', 'utf8').trim();
    const m = modes.match(/(\\d+)x(\\d+)/);
    if (m) {
      const mw = Number(m[1]), mh = Number(m[2]);
      if (mw >= 320 && mh >= 240 && mw <= width && mh <= height) {
        width = mw; height = mh;
      }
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
    bytesPerPixel: bpp >> 3,
    key: \`\${name}:\${width}x\${height}:\${bpp}:\${stride}:16:8:0\`,
  };
}

function writeAllFb(fd, buf, maxLen) {
  const total = maxLen > 0 ? Math.min(buf.length, maxLen) : buf.length;
  let pos = 0;
  while (pos < total) {
    const n = fs.writeSync(fd, buf, pos, Math.min(65536, total - pos), pos);
    if (n <= 0) break;
    pos += n;
  }
}

function blitFrame(buf, currentGeo) {
  if (HAS_PYTHON3) {
    execFileSync('/usr/bin/python3', ['-c', BLIT_FB_PY], {
      input: buf,
      stdio: ['pipe', 'ignore', 'ignore'],
      timeout: 3000,
    });
    return 'mmap+ioctl';
  }
  const fd = fs.openSync(FB_DEV, 'r+');
  try {
    writeAllFb(fd, buf, currentGeo.smem);
  } finally {
    fs.closeSync(fd);
  }
  return 'pwrite';
}

class FbCanvas {
  constructor(geo) {
    this.w = geo.width;
    this.h = geo.height;
    this.bpp = geo.bpp;
    this.stride = geo.stride;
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
      this.buf[off + this.bIdx] = b;
      this.buf[off + this.gIdx] = g;
      this.buf[off + this.rIdx] = r;
      this.buf[off + this.aIdx] = 255;
    } else if (this.bpp === 24) {
      const off = y * this.stride + x * 3;
      this.buf[off] = b; this.buf[off + 1] = g; this.buf[off + 2] = r;
    } else if (this.bpp === 16) {
      const off = y * this.stride + x * 2;
      const v = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
      this.buf[off] = v & 0xff; this.buf[off + 1] = (v >> 8) & 0xff;
    }
  }
  fillRect(x, y, w, h, r, g, b) {
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + w)), y1 = Math.min(this.h, Math.floor(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) this.setPixel(px, py, r, g, b);
    }
  }
  strokeRect(x, y, w, h, r, g, b) {
    this.fillRect(x, y, w, 1, r, g, b);
    this.fillRect(x, y + h - 1, w, 1, r, g, b);
    this.fillRect(x, y, 1, h, r, g, b);
    this.fillRect(x + w - 1, y, 1, h, r, g, b);
  }
  drawImageFit(img, boxX, boxY, boxW, boxH) {
    if (!img) return;
    const scale = Math.min(boxW / img.width, boxH / img.height);
    const dw = Math.max(1, Math.floor(img.width * scale));
    const dh = Math.max(1, Math.floor(img.height * scale));
    const ox = Math.floor(boxX + (boxW - dw) / 2);
    const oy = Math.floor(boxY + (boxH - dh) / 2);
    const sxRatio = img.width / dw;
    const syRatio = img.height / dh;
    for (let dy = 0; dy < dh; dy++) {
      const sy = Math.min(img.height - 1, Math.floor(dy * syRatio));
      for (let dx = 0; dx < dw; dx++) {
        const sx = Math.min(img.width - 1, Math.floor(dx * sxRatio));
        const off = (sy * img.width + sx) * 4;
        const a = img.rgba[off + 3];
        if (a < 16) continue;
        this.setPixel(ox + dx, oy + dy, img.rgba[off], img.rgba[off + 1], img.rgba[off + 2]);
      }
    }
  }
  drawText(text, x, y, scale, r, g, b, maxWidth = 0) {
    const clean = String(text || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
    const step = 6 * scale;
    let cx = Math.floor(x);
    for (let i = 0; i < clean.length; i++) {
      if (maxWidth > 0 && cx + 5 * scale > x + maxWidth) break;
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

function collectNetworkInfo() {
  const ifaces = os.networkInterfaces();
  const ipv4 = [];
  const ipv6Global = [];
  const ipv6Link = [];
  const skipRe = /^(lo|docker\\d*|br-|veth|cni|flannel|cali|kube|virbr)/;
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list || skipRe.test(name)) continue;
    for (const addr of list) {
      if (addr.internal) continue;
      if (addr.family === 'IPv4') {
        ipv4.push({ name, cidr: addr.cidr || addr.address, ip: addr.address });
      } else if (addr.family === 'IPv6') {
        const entry = { name, cidr: addr.cidr || addr.address, ip: addr.address };
        if (addr.address.toLowerCase().startsWith('fe80:')) ipv6Link.push(entry);
        else ipv6Global.push(entry);
      }
    }
  }
  return { ipv4, ipv6Global, ipv6Link };
}

function formatUptime(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? \`\${d}d \${h}h \${m}m\` : \`\${h}h \${m}m\`;
}

function loadConsoleImages() {
  const customPaths = ['/etc/arctisos/console-custom.png'];
  for (const p of customPaths) {
    const img = decodePng(p);
    if (img) return { custom: img, nas: null, animal: null };
  }
  const nasCandidates = [
    '/opt/archvault-webui/dist/assets/console/arctis-nas.png',
    '/opt/archvault-webui/dist/src/assets/console/arctis-nas.png',
    '/etc/arctisos/arctis-nas.png',
  ];
  const animalCandidates = [
    '/opt/archvault-webui/dist/assets/console/arctis-animal.png',
    '/opt/archvault-webui/dist/src/assets/console/arctis-animal.png',
    '/etc/arctisos/arctis-animal.png',
  ];
  let nas = null, animal = null;
  for (const p of nasCandidates) { nas = decodePng(p); if (nas) break; }
  for (const p of animalCandidates) { animal = decodePng(p); if (animal) break; }
  return { custom: null, nas, animal };
}

if (!fs.existsSync(FB_DEV) || !fs.existsSync(FB_SYS + '/virtual_size')) {
  process.exit(2);
}

let geo = null;
let canvas = null;
let ttyCleared = false;
let consecutiveErrors = 0;

function ensureFbReady() {
  if (!fs.existsSync(FB_DEV) || !fs.existsSync(FB_SYS + '/virtual_size')) {
    throw new Error('fb0_missing');
  }
  const nextGeo = readFbGeometry();
  if ((nextGeo.name.includes('svga') || nextGeo.name.includes('vmwgfx')) && !HAS_PYTHON3) {
    process.exit(3);
  }
  if (!geo || geo.key !== nextGeo.key) {
    geo = nextGeo;
    canvas = new FbCanvas(geo);
    ttyCleared = false;
  }
}

function renderFrame() {
  ensureFbReady();
  const images = loadConsoleImages();
  const net = collectNetworkInfo();
  const host = os.hostname();
  const kernel = os.release();
  const uptimeTxt = formatUptime(os.uptime());
  const W = geo.width;
  const H = geo.height;
  const pad = Math.max(16, Math.floor(W * 0.03));
  const titleScale = W >= 1024 ? 2 : 1;
  const bodyScale = W >= 1100 ? 2 : 1;
  const lineH = bodyScale === 2 ? 22 : 13;

  // 1. Deep OLED canvas
  canvas.fillRect(0, 0, W, H, 5, 8, 13);

  // 2. Top Brand Header Bar
  const headerH = titleScale === 2 ? 56 : 36;
  canvas.fillRect(0, 0, W, headerH, 10, 17, 28);
  canvas.fillRect(0, headerH - 2, W, 2, 0, 120, 212);
  canvas.drawText(\`ARCTIS-OS NAS  v\${ARCTIS_VERSION}  (\${ARCTIS_CODENAME})\`, pad, Math.floor((headerH - 7 * titleScale) / 2), titleScale, 240, 248, 255, W - pad * 2);
  const rightMeta = \`HOST: \${host}  |  UPTIME: \${uptimeTxt}\`;
  const metaW = rightMeta.length * 6;
  if (W >= 800) {
    canvas.drawText(rightMeta, W - pad - metaW, Math.floor((headerH - 7) / 2), 1, 148, 185, 220);
  }

  // 3. Graphic Showcase Area (42% of height — real pixel PNG artwork!)
  const artTop = headerH + 14;
  const artH = Math.max(140, Math.min(320, Math.floor(H * 0.43)));
  const artW = W - pad * 2;
  if (images.custom) {
    canvas.fillRect(pad, artTop, artW, artH, 8, 13, 21);
    canvas.strokeRect(pad, artTop, artW, artH, 30, 52, 78);
    canvas.drawImageFit(images.custom, pad + 8, artTop + 8, artW - 16, artH - 16);
  } else {
    const gap = 14;
    const cardW = Math.floor((artW - gap) / 2);
    // Left Card: 4-Bay NAS Appliance
    canvas.fillRect(pad, artTop, cardW, artH, 8, 13, 21);
    canvas.strokeRect(pad, artTop, cardW, artH, 30, 52, 78);
    canvas.drawImageFit(images.nas, pad + 8, artTop + 8, cardW - 16, artH - 30);
    canvas.drawText('ARCTIS-OS 4-BAY APPLIANCE', pad + 12, artTop + artH - 16, 1, 120, 195, 255, cardW - 24);
    // Right Card: Codename Animal
    const rx = pad + cardW + gap;
    canvas.fillRect(rx, artTop, cardW, artH, 8, 13, 21);
    canvas.strokeRect(rx, artTop, cardW, artH, 30, 52, 78);
    canvas.drawImageFit(images.animal, rx + 8, artTop + 8, cardW - 16, artH - 30);
    canvas.drawText(\`CODENAME: \${ARCTIS_CODENAME.toUpperCase()}\`, rx + 12, artTop + artH - 16, 1, 120, 195, 255, cardW - 24);
  }

  // 4. Live Network & WebUI Dashboard Cards
  const lockBarH = 34;
  const infoTop = artTop + artH + 14;
  const infoH = Math.max(120, H - infoTop - lockBarH - 14);
  const gap = 14;
  const colW = Math.floor((artW - gap) / 2);

  // Left Info Card: IPv4 & IPv6 Addresses
  canvas.fillRect(pad, infoTop, colW, infoH, 9, 14, 22);
  canvas.strokeRect(pad, infoTop, colW, infoH, 28, 46, 68);
  let cy = infoTop + 12;
  canvas.drawText('[ IPv4-ADRESSE(N) ]', pad + 12, cy, 1, 76, 194, 255, colW - 24);
  cy += 14;
  if (net.ipv4.length === 0) {
    canvas.drawText('Warte auf IPv4 / DHCP...', pad + 12, cy, bodyScale, 160, 175, 195, colW - 24);
    cy += lineH;
  } else {
    for (const item of net.ipv4.slice(0, 3)) {
      canvas.drawText(\`\${item.name}: \${item.cidr}\`, pad + 12, cy, bodyScale, 110, 238, 170, colW - 24);
      cy += lineH;
    }
  }
  cy += 8;
  canvas.drawText('[ IPv6-ADRESSE(N) ]', pad + 12, cy, 1, 76, 194, 255, colW - 24);
  cy += 14;
  const v6All = [...net.ipv6Global.slice(0, 2), ...net.ipv6Link.slice(0, 1)];
  if (v6All.length === 0) {
    canvas.drawText('Keine IPv6-Adresse aktiv', pad + 12, cy, 1, 150, 165, 185, colW - 24);
  } else {
    for (const item of v6All) {
      if (cy + 12 < infoTop + infoH - 6) {
        canvas.drawText(\`\${item.name}: \${item.cidr}\`, pad + 12, cy, 1, 185, 220, 255, colW - 24);
        cy += 13;
      }
    }
  }

  // Right Info Card: WebUI Access & Host Details
  const rx = pad + colW + gap;
  canvas.fillRect(rx, infoTop, colW, infoH, 9, 14, 22);
  canvas.strokeRect(rx, infoTop, colW, infoH, 28, 46, 68);
  let ry = infoTop + 12;
  canvas.drawText('[ WEBUI VERWALTUNG ]', rx + 12, ry, 1, 76, 194, 255, colW - 24);
  ry += 16;
  const v4Primary = net.ipv4[0]?.ip || '';
  const v6Primary = net.ipv6Global[0]?.ip || '';
  if (v4Primary) {
    canvas.drawText(\`http://\${v4Primary}\`, rx + 12, ry, bodyScale, 255, 255, 255, colW - 24);
    ry += lineH;
    canvas.drawText(\`http://\${v4Primary}:3000\`, rx + 12, ry, 1, 148, 190, 230, colW - 24);
    ry += 16;
  } else {
    canvas.drawText('Warte auf Netzwerk-IP...', rx + 12, ry, bodyScale, 250, 195, 90, colW - 24);
    ry += lineH;
  }
  if (v6Primary && ry + 14 < infoTop + infoH - 28) {
    canvas.drawText(\`http://[\${v6Primary}]\`, rx + 12, ry, 1, 185, 220, 255, colW - 24);
    ry += 16;
  }
  if (ry + 24 < infoTop + infoH - 4) {
    canvas.drawText(\`KERNEL : \${kernel}\`, rx + 12, infoTop + infoH - 28, 1, 140, 160, 185, colW - 24);
    canvas.drawText(\`FRAME  : \${W}x\${H} (\${geo.bpp}bpp /dev/fb0)\`, rx + 12, infoTop + infoH - 14, 1, 100, 130, 160, colW - 24);
  }

  // 5. Bottom Console Lock Security Bar
  const lockY = H - lockBarH;
  canvas.fillRect(0, lockY, W, lockBarH, 14, 28, 22);
  canvas.fillRect(0, lockY, W, 1, 34, 197, 94);
  canvas.drawText(
    '[TERMINAL GESPERRT] Lokale Konsole (tty1) im Grafik-Statusmodus  |  Zugriff ausschliesslich ueber WebUI oder SSH',
    pad,
    lockY + Math.floor((lockBarH - 7) / 2),
    1,
    134,
    239,
    172,
    W - pad * 2
  );

  if (!ttyCleared) {
    try { fs.writeFileSync('/run/arctis-console-active', String(process.pid) + '\\n'); } catch {}
    try { fs.writeFileSync('/dev/tty1', '\\x1b[?25l\\x1b[2J\\x1b[H'); } catch {}
    setTtyGraphicsMode(true);
    ttyCleared = true;
  }

  // Flicker-free framebuffer blit via pwrite + FBIOPAN_DISPLAY (avoids vmwgfx fbcon_modechanged)
  const method = blitFrame(canvas.buf, geo);
  try {
    fs.writeFileSync('/run/arctis-console-status.json', JSON.stringify({
      mode: 'framebuffer',
      driver: geo.name || 'fb0',
      width: geo.width,
      height: geo.height,
      bpp: geo.bpp,
      stride: geo.stride,
      smem: geo.smem,
      method,
      updatedAt: new Date().toISOString(),
    }) + '\\n');
  } catch {}
  consecutiveErrors = 0;
}

function safeRender() {
  try {
    renderFrame();
  } catch (err) {
    consecutiveErrors += 1;
    try {
      fs.writeFileSync('/run/arctis-console-status.json', JSON.stringify({
        mode: 'error',
        error: String(err && err.message ? err.message : err),
        consecutiveErrors,
        updatedAt: new Date().toISOString(),
      }) + '\\n');
    } catch {}
    if (consecutiveErrors >= 3) cleanupConsole(2);
  }
}

safeRender();
setInterval(safeRender, 5000);
`;
}
