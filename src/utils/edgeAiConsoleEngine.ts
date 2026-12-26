import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type EdgeAiAccelBackend = 'cpu-avx2' | 'nvidia-cuda' | 'amd-rocm' | 'intel-vulkan';

export interface LocalOllamaModelSlot {
  id: string;
  tag: string;
  family: string;
  quantization: string;
  vramGb: number;
  loaded: boolean;
  purpose: 'chat-local' | 'embeddings-ocr' | 'code-ops';
}

export interface WhisperOcrJobSlot {
  id: string;
  kind: 'whisper-audio' | 'ocr-index';
  sourcePath: string;
  language: 'de' | 'en' | 'auto';
  status: 'completed' | 'queued' | 'running';
  processedItems: number;
}

export const DEFAULT_EDGE_AI_MODELS: LocalOllamaModelSlot[] = [
  {
    id: 'mdl-llama3-8b',
    tag: 'llama3.2:8b-instruct-q4_K_M',
    family: 'Llama 3.2',
    quantization: 'Q4_K_M',
    vramGb: 5.4,
    loaded: true,
    purpose: 'chat-local',
  },
  {
    id: 'mdl-nomic-embed',
    tag: 'nomic-embed-text:latest',
    family: 'Nomic Embed',
    quantization: 'F16',
    vramGb: 0.6,
    loaded: true,
    purpose: 'embeddings-ocr',
  },
  {
    id: 'mdl-qwen-coder',
    tag: 'qwen2.5-coder:7b-q4_K_M',
    family: 'Qwen 2.5 Coder',
    quantization: 'Q4_K_M',
    vramGb: 4.9,
    loaded: false,
    purpose: 'code-ops',
  },
];

export const DEFAULT_WHISPER_OCR_JOBS: WhisperOcrJobSlot[] = [
  {
    id: 'job-ocr-01',
    kind: 'ocr-index',
    sourcePath: '/mnt/storage/documents/inbox',
    language: 'de',
    status: 'completed',
    processedItems: 342,
  },
  {
    id: 'job-whisp-01',
    kind: 'whisper-audio',
    sourcePath: '/mnt/storage/media/voice-notes',
    language: 'de',
    status: 'queued',
    processedItems: 18,
  },
];

export function isSafeOllamaModelTag(tag: string): boolean {
  const clean = String(tag || '').trim();
  if (!clean || clean.length > 72) return false;
  return /^[a-z0-9][a-z0-9._/-]{1,48}(?::[a-zA-Z0-9._-]{1,24})?$/.test(clean);
}

export function isAllowedEdgeOcrPath(targetPath: string): boolean {
  const clean = String(targetPath || '').trim();
  if (!clean || clean.includes('..') || clean.includes('\0') || clean.length > 140) return false;
  return /^\/mnt\/storage\/[a-zA-Z0-9._/-]+$/.test(clean);
}

export function evaluateEdgeAiBudget(
  models: LocalOllamaModelSlot[],
  totalBudgetGb: number
): {
  loadedCount: number;
  usedVramGb: number;
  headroomGb: number;
  utilizationPct: number;
  overBudget: boolean;
} {
  const loaded = models.filter((m) => m.loaded);
  const usedVramGb = Number(loaded.reduce((sum, m) => sum + m.vramGb, 0).toFixed(1));
  const safeBudget = Math.max(2, totalBudgetGb);
  const headroomGb = Number((safeBudget - usedVramGb).toFixed(1));
  const utilizationPct = Math.min(100, Math.round((usedVramGb / safeBudget) * 100));
  return {
    loadedCount: loaded.length,
    usedVramGb,
    headroomGb,
    utilizationPct,
    overBudget: usedVramGb > safeBudget,
  };
}

export function generateEdgeAiComposeAndSystemd(
  backend: EdgeAiAccelBackend,
  models: LocalOllamaModelSlot[],
  ocrWatchPath: string
): string {
  const safePath = isAllowedEdgeOcrPath(ocrWatchPath) ? ocrWatchPath.trim() : '/mnt/storage/documents/inbox';
  const accelEnv =
    backend === 'nvidia-cuda'
      ? 'OLLAMA_LLM_LIBRARY=cuda_v12'
      : backend === 'amd-rocm'
        ? 'HSA_OVERRIDE_GFX_VERSION=11.0.0'
        : backend === 'intel-vulkan'
          ? 'OLLAMA_VULKAN=1'
          : 'OLLAMA_NUM_PARALLEL=2';

  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Lokale Edge-KI-Konsole (Ollama + Whisper + OCR)`,
    '# Strikt an Loopback/LAN gebunden, ohne externe Cloud-Telemetrie',
    `# Beschleuniger: ${backend}`,
    'Environment="OLLAMA_HOST=127.0.0.1:11434"',
    `Environment="${accelEnv}"`,
    '',
    '# Aktive lokale Modelle bereitstellen:',
    ...models.filter((m) => m.loaded).map((m) => `ollama pull "${m.tag}"`),
    '',
    '# Lokaler Whisper- & OCR-Batch-Worker (nur freigegebener NAS-Pfad):',
    `whisper-cli --model ggml-medium.bin --language de --output-txt "${safePath}"`,
    `ocrmypdf --language deu+eng --skip-text "${safePath}/scan.pdf" "${safePath}/scan.ocr.pdf"`,
  ].join('\n');
}

export function buildEdgeAiEvidenceReport(
  hostname: string,
  backend: EdgeAiAccelBackend,
  budgetGb: number,
  models: LocalOllamaModelSlot[],
  jobs: WhisperOcrJobSlot[]
): { filename: string; text: string; sha256: string } {
  const budget = evaluateEdgeAiBudget(models, budgetGb);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Lokale Edge-KI-Konsole Audit`,
    `Host: ${hostname} · Backend: ${backend} · Geladene Modelle: ${budget.loadedCount}/${models.length} · VRAM/RAM: ${budget.usedVramGb} / ${budgetGb} GB (${budget.utilizationPct}%)`,
    '',
    'Lokale Ollama-Modelle:',
    ...models.map((m) => `- ${m.tag} (${m.quantization}, ${m.vramGb} GB) · Zweck: ${m.purpose} · ${m.loaded ? 'GELADEN' : 'BEREIT'}`),
    '',
    'Whisper- & OCR-Warteschlange:',
    ...jobs.map((j) => `- [${j.kind}] ${j.sourcePath} (${j.language}) · Status: ${j.status} · Elemente: ${j.processedItems}`),
  ].join('\n');
  return {
    filename: `arctisos-edge-ai-console-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
