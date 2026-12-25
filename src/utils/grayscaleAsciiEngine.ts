/**
 * ArctisOS NAS — Grayscale Image => 7-Bit ASCII Art Engine (v2.39.0)
 *
 * Converts grayscale / color images via ITU-R BT.709 luminance, percentile
 * auto-leveling, contrast/brightness/gamma curve, and 3x3 Sobel edge boosting
 * into crisp, pure 7-bit ASCII art safe for 80-column Linux VGA tty1 consoles.
 */

import nasGrayscaleImg from '../assets/images/nas_appliance_grayscale_1797152778870.jpg';
import currentAnimalConsoleImg from '../assets/console/arctis-animal.png';
import { ARCTIS_CURRENT_ANIMAL_DE, ARCTIS_CURRENT_CODENAME } from '../data/releaseHistory';

export type AsciiPaletteId = 'standard' | 'detailed' | 'bold' | 'organic';

export interface AsciiPaletteDef {
  id: AsciiPaletteId;
  label: string;
  chars: string;
  description: string;
}

export const ASCII_PALETTES: AsciiPaletteDef[] = [
  {
    id: 'standard',
    label: 'Standard (10 Stufen)',
    chars: ' .:-=+*#%@',
    description: 'Ausgewogene 10-Stufen-Grauskala — ideal für Linux tty1 & SSH.',
  },
  {
    id: 'detailed',
    label: 'Fotorealistisch (69 Stufen)',
    chars: " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    description: 'Maximale Graustufen-Tiefe für feine Verläufe und Gravuren.',
  },
  {
    id: 'bold',
    label: 'Kontraststark (7 Stufen)',
    chars: ' .:+*#@',
    description: 'Klare Silhouetten und hoher Kontrast auf kleinen Konsolen.',
  },
  {
    id: 'organic',
    label: 'Organisch (8 Stufen)',
    chars: ' .,oO0#@',
    description: 'Weiche Punkt- und Ring-Schattierung für Tiere & Embleme.',
  },
];

export interface GrayscaleAsciiOptions {
  columns: number;
  rows?: number;
  charAspect?: number;
  paletteId: AsciiPaletteId;
  contrast: number; // 0.5 .. 2.5
  brightness: number; // -0.4 .. +0.4
  gamma: number; // 0.4 .. 2.2
  edgeBoost: number; // 0 .. 0.6
  invert: boolean;
  autoLevel: boolean;
  blackFloor?: number; // 0 .. 0.25
  cropFrac?: [number, number, number, number]; // [x, y, w, h] in 0..1
}

export interface GrayscaleAsciiResult {
  ascii: string;
  lines: string[];
  columns: number;
  rows: number;
  grayscaleDataUrl: string;
}

export const DEFAULT_GRAYSCALE_ASCII_OPTIONS: GrayscaleAsciiOptions = {
  columns: 64,
  charAspect: 0.5,
  paletteId: 'standard',
  contrast: 1.35,
  brightness: 0,
  gamma: 0.9,
  edgeBoost: 0.22,
  invert: false,
  autoLevel: true,
  blackFloor: 0.05,
};

export interface BuiltinGrayscalePreset {
  id: 'combined' | 'nas' | 'pavo';
  label: string;
  subtitle: string;
  imageUrl: string;
  defaultOptions: Partial<GrayscaleAsciiOptions>;
}

export const BUILTIN_GRAYSCALE_PRESETS: BuiltinGrayscalePreset[] = [
  {
    id: 'combined',
    label: `NAS + ${ARCTIS_CURRENT_CODENAME} (Dual-Banner)`,
    subtitle: `4-Bay NAS Server & aktuelles Release-Tier nebeneinander (74 Spalten tty1)`,
    imageUrl: currentAnimalConsoleImg,
    defaultOptions: {
      columns: 74,
      paletteId: 'standard',
      contrast: 1.35,
      gamma: 0.88,
      edgeBoost: 0.2,
      invert: false,
    },
  },
  {
    id: 'pavo',
    label: `Release-Tier: ${ARCTIS_CURRENT_CODENAME}${ARCTIS_CURRENT_ANIMAL_DE ? ` (${ARCTIS_CURRENT_ANIMAL_DE})` : ''}`,
    subtitle: 'Aktuelles monochromes Greyscale-Release-Tier für tty1 & /dev/fb0',
    imageUrl: currentAnimalConsoleImg,
    defaultOptions: {
      columns: 64,
      paletteId: 'standard',
      contrast: 1.4,
      gamma: 0.85,
      edgeBoost: 0.18,
      invert: false,
      cropFrac: [0.02, 0.02, 0.96, 0.96],
    },
  },
  {
    id: 'nas',
    label: 'ArctisOS 4-Bay NAS Appliance',
    subtitle: 'Isometrische 4-Bay-Front mit Hot-Swap-Schächten & LEDs',
    imageUrl: nasGrayscaleImg,
    defaultOptions: {
      columns: 60,
      paletteId: 'standard',
      contrast: 1.45,
      gamma: 0.92,
      edgeBoost: 0.22,
      invert: true,
      cropFrac: [0.18, 0.13, 0.64, 0.74],
    },
  },
];

/**
 * High-detail pure 7-bit ASCII art generated directly from
 * `/src/assets/images/nas_appliance_grayscale_1797152778870.jpg`
 * using ITU-R BT.709 grayscale luminance + 3x3 Sobel edge boost (34 cols x 15 rows).
 */
export const GRAYSCALE_NAS_4BAY_LINES: string[] = [
  '          ....::-==+++***+..      ',
  '     .:.:-=++*########*#*%+=-::.  ',
  '  .:----===++++**#**%#***#=+#%%+::',
  '..-%%==%%=-#%=:+%*:-#%*#*#=+*#%@@#',
  '-+=@*+=++++==+*=-=#*-++%*#+**#%#%#',
  '-*=#+#=:-#-:-*-::==.--=%*#+*##%%%*',
  '=*=#= -=: -+:.:+-::+=-=%***###%#%#',
  '=*=#=%%=-%@+-#@#-+@@==+%***##%%#%#',
  '=#+#=%%+=%%*=%##=*%%+++%*#*##%%#%#',
  '=#*#+**++*#+=*#*=+#*=*+#*##%%%##%#',
  '+#*#*==++===+===++==+**#*##%%%##%#',
  '+%*#*%*+*%***%#**#%**#*#*##%####%#',
  '+%*#*#:+##:=##=.#*#.=%#####%###%%#',
  '*@%#*#%%##%%#*###*###*#####%%@@@@*',
  '-++**########%%%%%%%%########**+=-',
];

/**
 * High-detail pure 7-bit ASCII art generated for Feature Release v3.16.0
 * "Glacia Hematopo" (Austernfischer / Eurasian Oystercatcher, Haematopus ostralegus, 38 cols x 15 rows, pure 7-bit ASCII).
 */
export const GRAYSCALE_CURRENT_ANIMAL_LINES: string[] = [
  '                 ..::--::..           ',
  '               .-=*#%@@%#*=-.         ',
  '            .-=#@@#:.()..%@@#=-.      ',
  '   <========+%@@@%:......:%@@@%#=.    ',
  '               .:=*#%@@@@%#*#%@@%+:   ',
  '                  .-+#%@@@@@@%#+=--:. ',
  '                .:=*#%@@@@@@@@@@@%#*-.',
  '               :=#%@@@#::::+#@@@@@@@%#',
  '              .+%@@@@#::::::+%@@@@@@@%',
  '               :*%@@@#::::::*#@@@@@@%:',
  '                 :=+%#:::::+%@@@@%#=: ',
  '                    ..||..||..        ',
  '                 ..:::||::||:::..     ',
  '   .:-=~~~~--==+*#####^^##^^####*+=-~~',
  ' .-=~~---::::----==============---::~~',
];

/** Backward-compatible alias pointing to the active release animal ASCII art */
export const GRAYSCALE_PAVO_LINES: string[] = GRAYSCALE_CURRENT_ANIMAL_LINES;

export function getPaletteChars(paletteId: AsciiPaletteId): string {
  return ASCII_PALETTES.find((p) => p.id === paletteId)?.chars ?? ASCII_PALETTES[0].chars;
}

/**
 * Strictly sanitizes ASCII art for Linux VGA tty1 / Bash heredoc safety:
 * - Pure printable 7-bit ASCII (0x20..0x7E) only
 * - Bounded to maxLines & maxCols
 * - Strips any ASCII_EOF sentinel line to prevent heredoc breakout
 */
export function sanitizeAsciiArt(raw: string, maxLines = 32, maxCols = 78): string {
  return raw
    .replace(/\r/g, '')
    .split('\n')
    .slice(0, maxLines)
    .map((line) =>
      line
        .replace(/[^\x20-\x7E]/g, ' ')
        .slice(0, maxCols)
        .replace(/\s+$/, '')
    )
    .filter((line) => line.trim() !== 'ASCII_EOF')
    .join('\n');
}

export function combineSideBySideAscii(leftLines: string[], rightLines: string[], gap = '  ', indent = '  '): string {
  const height = Math.max(leftLines.length, rightLines.length);
  const leftWidth = leftLines.reduce((m, l) => Math.max(m, l.length), 0);
  const combined: string[] = [];
  for (let i = 0; i < height; i++) {
    const l = (leftLines[i] ?? '').padEnd(leftWidth, ' ');
    const r = rightLines[i] ?? '';
    combined.push(`${indent}${l}${gap}${r}`.trimEnd());
  }
  return combined.join('\n');
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild konnte nicht für die Graustufen-Konvertierung geladen werden.'));
    img.src = src;
  });
}

/**
 * Converts any loaded HTMLImageElement into shaded 7-bit ASCII art + processed grayscale preview.
 */
export function convertImageElementToAscii(
  img: HTMLImageElement,
  options: GrayscaleAsciiOptions
): GrayscaleAsciiResult {
  const ramp = getPaletteChars(options.paletteId);
  const cols = Math.max(20, Math.min(76, Math.round(options.columns)));
  const charAspect = options.charAspect ?? 0.5;

  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const [fx, fy, fw, fh] = options.cropFrac ?? [0, 0, 1, 1];
  const sx = Math.max(0, Math.floor(srcW * fx));
  const sy = Math.max(0, Math.floor(srcH * fy));
  const sw = Math.max(1, Math.floor(srcW * fw));
  const sh = Math.max(1, Math.floor(srcH * fh));

  const computedRows = options.rows
    ? Math.max(8, Math.min(32, Math.round(options.rows)))
    : Math.max(10, Math.min(28, Math.round((cols * (sh / sw)) * charAspect)));

  // 1. Sample into exact (cols x rows) offscreen canvas
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = cols;
  sampleCanvas.height = computedRows;
  const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) {
    throw new Error('Canvas 2D Kontext im Browser nicht verfügbar.');
  }
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = 'high';
  sCtx.fillStyle = options.invert ? '#FFFFFF' : '#000000';
  sCtx.fillRect(0, 0, cols, computedRows);
  sCtx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, computedRows);

  const imgData = sCtx.getImageData(0, 0, cols, computedRows).data;
  const gray = new Float32Array(cols * computedRows);

  // ITU-R BT.709 Grayscale Luminance
  for (let i = 0; i < cols * computedRows; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];
    let lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (options.invert) lum = 1 - lum;
    gray[i] = lum;
  }

  // Optional auto-level percentile normalization (4%..98.5%)
  let lo = 0;
  let hi = 1;
  if (options.autoLevel) {
    const sorted = Array.from(gray).sort((a, b) => a - b);
    lo = sorted[Math.floor(sorted.length * 0.06)] ?? 0;
    hi = Math.max(lo + 0.05, sorted[Math.floor(sorted.length * 0.985)] ?? 1);
  }

  const normalized = new Float32Array(cols * computedRows);
  for (let i = 0; i < gray.length; i++) {
    let v = (gray[i] - lo) / (hi - lo);
    v = (v - 0.5) * options.contrast + 0.5 + options.brightness;
    v = Math.max(0, Math.min(1, v));
    normalized[i] = v;
  }

  const at = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(cols - 1, x));
    const cy = Math.max(0, Math.min(computedRows - 1, y));
    return normalized[cy * cols + cx];
  };

  const lines: string[] = [];
  const edgeBoost = Math.max(0, Math.min(0.6, options.edgeBoost));
  const gamma = Math.max(0.35, Math.min(2.5, options.gamma));
  const floor = options.blackFloor ?? 0.04;

  for (let y = 0; y < computedRows; y++) {
    let row = '';
    for (let x = 0; x < cols; x++) {
      const v = at(x, y);
      let val = Math.pow(v, gamma);
      if (edgeBoost > 0) {
        const gx =
          -at(x - 1, y - 1) +
          at(x + 1, y - 1) -
          2 * at(x - 1, y) +
          2 * at(x + 1, y) -
          at(x - 1, y + 1) +
          at(x + 1, y + 1);
        const gy =
          -at(x - 1, y - 1) -
          2 * at(x, y - 1) -
          at(x + 1, y - 1) +
          at(x - 1, y + 1) +
          2 * at(x, y + 1) +
          at(x + 1, y + 1);
        const edge = Math.min(1, Math.hypot(gx, gy) * 0.45);
        val = val * (1 - edgeBoost) + edge * edgeBoost;
      }
      if (val < floor) val = 0;
      val = Math.max(0, Math.min(1, val));
      const idx = Math.min(ramp.length - 1, Math.floor(val * ramp.length));
      row += ramp[idx];
    }
    lines.push(row);
  }

  // 2. Also build a crisp 240px wide processed Grayscale preview canvas for UI inspection
  const prevW = 240;
  const prevH = Math.max(90, Math.min(200, Math.round(prevW * (sh / sw))));
  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = prevW;
  previewCanvas.height = prevH;
  const pCtx = previewCanvas.getContext('2d', { willReadFrequently: true });
  let grayscaleDataUrl = '';
  if (pCtx) {
    pCtx.fillStyle = options.invert ? '#FFFFFF' : '#000000';
    pCtx.fillRect(0, 0, prevW, prevH);
    pCtx.drawImage(img, sx, sy, sw, sh, 0, 0, prevW, prevH);
    const pData = pCtx.getImageData(0, 0, prevW, prevH);
    const d = pData.data;
    for (let i = 0; i < d.length; i += 4) {
      let lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      if (options.invert) lum = 1 - lum;
      let v = (lum - lo) / (hi - lo);
      v = (v - 0.5) * options.contrast + 0.5 + options.brightness;
      v = Math.max(0, Math.min(1, v));
      v = Math.pow(v, gamma);
      const byte = Math.round(v * 255);
      d[i] = byte;
      d[i + 1] = byte;
      d[i + 2] = byte;
      d[i + 3] = 255;
    }
    pCtx.putImageData(pData, 0, 0);
    grayscaleDataUrl = previewCanvas.toDataURL('image/png');
  }

  const sanitized = sanitizeAsciiArt(lines.join('\n'), 32, 78);
  return {
    ascii: sanitized,
    lines: sanitized.split('\n'),
    columns: cols,
    rows: computedRows,
    grayscaleDataUrl,
  };
}

export async function convertImageUrlToAscii(
  imageUrl: string,
  options: GrayscaleAsciiOptions
): Promise<GrayscaleAsciiResult> {
  const img = await loadImageElement(imageUrl);
  return convertImageElementToAscii(img, options);
}

/**
 * Generates the dual side-by-side Grayscale => ASCII banner (4-Bay NAS + Bela Pavo)
 * live from the two studio grayscale images with user-tuned parameters.
 */
export async function generateLiveDualNasPavoAscii(
  options: GrayscaleAsciiOptions
): Promise<GrayscaleAsciiResult> {
  const [nasImg, animalImg] = await Promise.all([
    loadImageElement(nasGrayscaleImg),
    loadImageElement(currentAnimalConsoleImg),
  ]);
  const totalCols = Math.max(48, Math.min(74, Math.round(options.columns)));
  const leftCols = Math.floor((totalCols - 2) * 0.47);
  const rightCols = totalCols - 2 - leftCols;
  const targetRows = Math.max(12, Math.min(20, Math.round(totalCols * 0.21)));

  const left = convertImageElementToAscii(nasImg, {
    ...options,
    columns: leftCols,
    rows: targetRows,
    invert: !options.invert, // NAS render has light backdrop -> invert so chassis shines on black tty1
    cropFrac: [0.18, 0.13, 0.64, 0.74],
  });
  const right = convertImageElementToAscii(animalImg, {
    ...options,
    columns: rightCols,
    rows: targetRows,
    cropFrac: [0.02, 0.02, 0.96, 0.96],
  });

  const combined = combineSideBySideAscii(left.lines, right.lines, '  ', '  ');
  return {
    ascii: combined,
    lines: combined.split('\n'),
    columns: totalCols,
    rows: targetRows,
    grayscaleDataUrl: right.grayscaleDataUrl,
  };
}
