/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_DELIVERY_CONTROLS,
  DEFAULT_SPEAKER_VOICES,
  DELIVERY_PRESETS,
  GEMINI_VOICE_LIBRARY,
  MAX_AUDIO_UPLOAD_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_SEC,
  NARRATION_LANGUAGES,
  TTS_MODELS,
  VIDEO_DURATION_SEC,
  buildDeliveryInstruction,
  buildScenesFromCutPoints,
  chunkTextForLongNarration,
  clampDeliveryControls,
  clampMixSettings,
  createDefaultMix,
  cuesFromScenes,
  extractWaveformPeaks,
  getLanguageOption,
  isValidLanguageCode,
  isValidTtsModelId,
  isValidVoiceId,
  normalizeAiScenes,
  parseWavDurationSec,
  sanitizeSubtitleCues,
  serializeSrt,
  serializeVtt,
  slugifyFilename,
  validateAudioUploadMeta,
  validateVideoUploadMeta,
} from './src/lib/voiceover.ts';
import type {
  AppSettings,
  DeliveryControls,
  NarrationLanguageCode,
  NarrationMode,
  PronunciationEntry,
  SceneAudioResult,
  ScriptLanguage,
  ScriptScene,
  SpeakerRoleId,
  StudioProject,
  TtsModelId,
  VoiceId,
  VoiceoverResult,
} from './src/lib/voiceover.ts';
import {
  concatWavSegments,
  detectLanguageWithGemini,
  extractGeminiError as extractGeminiApiError,
  synthesizeWithRetry as synthesizeAudioWithRetry,
  translateScenesWithGemini,
} from './server/ai-helpers.ts';
import {
  createRateLimiter,
  isValidProjectId,
  isValidUuid,
  sameOriginApiGuard,
  sanitizeHeaderFilename,
  scrubSensitiveText,
  securityHeaders,
  validateAudioMagicBytes,
  validateVideoMagicBytes,
} from './server/security.ts';
import {
  createJob,
  deleteExportRecord,
  deleteProjectCascade,
  deleteTake,
  findRunningJob,
  getExportRecord,
  getProject,
  getSafeAudioPath,
  getSafeExportPath,
  getSafePreviewPath,
  getSafeVideoPath,
  getSettings,
  getTake,
  getVideoFile,
  initStorage,
  listExports,
  listJobs,
  listProjects,
  listTakes,
  registerTake,
  registerVideoFile,
  saveAudioFile,
  saveExportRecord,
  saveProject,
  updateJob,
  updateSettings,
} from './server/storage.ts';
import type { StoredTakeMeta } from './server/storage.ts';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
void ROOT_DIR;

const MAX_TEXT_LEN = 420;
const MAX_NOTES_LEN = 500;
const MAX_TITLE_LEN = 80;
const MAX_SUMMARY_LEN = 260;

const ALLOWED_MODES = new Set<NarrationMode>(['single-take', 'scene-synced']);
const ALLOWED_EXPORT_FORMATS = new Set(['merged', 'audio', 'video'] as const);
const ALLOWED_SPEAKER_ROLES = new Set<SpeakerRoleId>([
  'main-narrator',
  'second-narrator',
  'historical-character',
  'interviewer',
  'guest-speaker',
]);
const PRESET_MAP = new Map(DELIVERY_PRESETS.map((p) => [p.id, p]));

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
};

function sanitizeGlossary(raw: unknown): PronunciationEntry[] {
  if (!Array.isArray(raw)) return [];
  const items: PronunciationEntry[] = [];
  for (let i = 0; i < raw.length && items.length < 40; i++) {
    const entry = raw[i] as Record<string, unknown>;
    if (!entry || typeof entry !== 'object') continue;
    const term = typeof entry.term === 'string' ? entry.term.trim().slice(0, 60) : '';
    const pronunciation =
      typeof entry.pronunciation === 'string' ? entry.pronunciation.trim().slice(0, 80) : '';
    if (!term || !pronunciation) continue;
    items.push({
      id: typeof entry.id === 'string' && /^[a-zA-Z0-9_-]{1,36}$/.test(entry.id)
        ? entry.id
        : `gloss-${i + 1}`,
      term,
      pronunciation,
    });
  }
  return items;
}

function sanitizeSpeakerVoices(raw: unknown): Partial<Record<SpeakerRoleId, VoiceId>> {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SPEAKER_VOICES };
  const result: Partial<Record<SpeakerRoleId, VoiceId>> = {};
  for (const [role, voice] of Object.entries(raw as Record<string, unknown>)) {
    if (ALLOWED_SPEAKER_ROLES.has(role as SpeakerRoleId) && typeof voice === 'string' && isValidVoiceId(voice)) {
      result[role as SpeakerRoleId] = voice;
    }
  }
  return result;
}

// Shared server-side Gemini client for multimodal analysis (API key never leaves server)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function resolveProjectVideo(projectId: string): { path: string; project: StudioProject; mimeType: string } | null {
  if (!isValidProjectId(projectId)) return null;
  const project = getProject(projectId);
  if (!project) return null;

  const fileEntry = getVideoFile(projectId);
  if (!fileEntry) return null;
  return {
    path: fileEntry.filePath,
    project,
    mimeType: fileEntry.meta.mimeType,
  };
}

async function checkFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

interface ProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
}

async function probeVideo(filePath: string): Promise<ProbeInfo> {
  const { stdout } = await execFileAsync(
    'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { timeout: 15000 },
  );
  const parsed = JSON.parse(stdout) as {
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
    }>;
    format?: { duration?: string };
  };

  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const hasAudio = streams.some((s) => s.codec_type === 'audio');
  if (!videoStream) {
    throw new Error('No video track found in this file.');
  }

  const rawDur = Number(parsed.format?.duration ?? 0);
  const durationSec =
    Number.isFinite(rawDur) && rawDur > 0.4 ? Math.round(rawDur * 100) / 100 : 0;
  if (durationSec <= 0) {
    throw new Error('Could not determine video duration.');
  }

  const rateStr = videoStream.avg_frame_rate || videoStream.r_frame_rate || '30/1';
  const [num, den] = rateStr.split('/').map(Number);
  const fps = num > 0 && den > 0 ? Math.round((num / den) * 10) / 10 : 30;

  return {
    durationSec,
    width: Math.max(16, Number(videoStream.width ?? 1080)),
    height: Math.max(16, Number(videoStream.height ?? 1920)),
    fps,
    hasAudio,
  };
}

async function detectCutPoints(filePath: string, durationSec: number): Promise<number[]> {
  try {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      ['-i', filePath, '-vf', "select='gt(scene,0.14)',showinfo", '-f', 'null', '-'],
      { timeout: 30000, maxBuffer: 4 * 1024 * 1024 },
    );
    const cuts: number[] = [];
    const regex = /pts_time:([0-9]+(?:\.[0-9]+)?)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(stderr)) !== null) {
      const val = Number(match[1]);
      if (Number.isFinite(val) && val > 0.8 && val < durationSec - 0.8) {
        cuts.push(Math.round(val * 100) / 100);
      }
    }
    return cuts;
  } catch {
    return [];
  }
}

async function extractFrameJpeg(filePath: string, timeSec: number, maxWidth = 360): Promise<Buffer> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vedansh-frame-'));
  const outPath = path.join(tmpDir, 'frame.jpg');
  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-ss',
        Math.max(0, timeSec).toFixed(2),
        '-i',
        filePath,
        '-frames:v',
        '1',
        '-vf',
        `scale='min(${Math.max(120, Math.min(800, maxWidth))},iw)':-2`,
        '-q:v',
        '6',
        outPath,
      ],
      { timeout: 12000 },
    );
    return await fs.readFile(outPath);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

function sanitizeScenes(raw: unknown, maxEndSec: number): ScriptScene[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 16) return null;
  const sanitized: ScriptScene[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    const startSec = Number(obj.startSec);
    const endSec = Number(obj.endSec);
    if (
      !Number.isFinite(startSec) ||
      !Number.isFinite(endSec) ||
      startSec < 0 ||
      endSec <= startSec ||
      endSec > maxEndSec + 1.5
    ) {
      return null;
    }
    const displayText =
      typeof obj.displayText === 'string' ? obj.displayText.trim().slice(0, MAX_TEXT_LEN) : '';
    const ttsText =
      typeof obj.ttsText === 'string' ? obj.ttsText.trim().slice(0, MAX_TEXT_LEN) : '';
    if (!displayText && !ttsText) return null;

    const palette = ['#e06834', '#8c9ea8', '#c8bba8', '#7fa3b0', '#9e8b76'];
    sanitized.push({
      id:
        typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(obj.id)
          ? obj.id
          : `scene-${i + 1}`,
      index: i + 1,
      label:
        typeof obj.label === 'string' && obj.label.trim()
          ? obj.label.trim().slice(0, 60)
          : `Scene ${i + 1}`,
      startSec: Math.round(startSec * 100) / 100,
      endSec: Math.round(endSec * 100) / 100,
      onScreenText:
        typeof obj.onScreenText === 'string' ? obj.onScreenText.trim().slice(0, 140) : '',
      displayText: displayText || ttsText,
      ttsText: ttsText || displayText,
      direction:
        typeof obj.direction === 'string'
          ? obj.direction.trim().slice(0, 220)
          : 'Natural, engaging narration.',
      accentHex:
        typeof obj.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.accentHex)
          ? obj.accentHex
          : palette[i % palette.length],
      speakerRole:
        typeof obj.speakerRole === 'string' && ALLOWED_SPEAKER_ROLES.has(obj.speakerRole as SpeakerRoleId)
          ? (obj.speakerRole as SpeakerRoleId)
          : 'main-narrator',
    });
  }
  return sanitized;
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  return extractGeminiApiError(err);
}

async function synthesizeWithRetry(
  params: Parameters<typeof audioAi.interactions.create>[0],
  maxAttempts = 2,
): Promise<Buffer> {
  return synthesizeAudioWithRetry(audioAi, params, maxAttempts);
}

async function fitWavToTargetDuration(
  inputWav: Buffer,
  targetDurationSec: number,
  options?: { maxTempo?: number; minTempo?: number },
): Promise<{ buffer: Buffer; durationSec: number; rawDurationSec: number; timeStretched: boolean }> {
  const rawDurationSec = parseWavDurationSec(new Uint8Array(inputWav));
  if (rawDurationSec <= 0 || targetDurationSec <= 0) {
    return { buffer: inputWav, durationSec: rawDurationSec, rawDurationSec, timeStretched: false };
  }

  const maxTempo = options?.maxTempo ?? 1.25;
  const minTempo = options?.minTempo ?? 0.92;
  const needsCompress = rawDurationSec > targetDurationSec + 0.14;
  if (!needsCompress) {
    return { buffer: inputWav, durationSec: rawDurationSec, rawDurationSec, timeStretched: false };
  }

  const tempo = Math.min(
    maxTempo,
    Math.max(minTempo, rawDurationSec / Math.max(0.5, targetDurationSec - 0.08)),
  );
  if (tempo <= 1.02) {
    return { buffer: inputWav, durationSec: rawDurationSec, rawDurationSec, timeStretched: false };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vedansh-fit-'));
  const inPath = path.join(tmpDir, 'in.wav');
  const outPath = path.join(tmpDir, 'out.wav');

  try {
    await fs.writeFile(inPath, inputWav);
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        inPath,
        '-af',
        `atempo=${tempo.toFixed(4)}`,
        '-ar',
        '24000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        outPath,
      ],
      { timeout: 25000 },
    );
    const outBuffer = await fs.readFile(outPath);
    const outDur = parseWavDurationSec(new Uint8Array(outBuffer));
    return {
      buffer: outBuffer,
      durationSec: outDur || rawDurationSec,
      rawDurationSec,
      timeStretched: true,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function assembleSyncedMaster(
  scenes: ScriptScene[],
  sceneBuffers: Map<string, Buffer>,
  totalDurationSec: number,
): Promise<Buffer> {
  const safeDur = Math.max(1, totalDurationSec);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vedansh-mix-'));
  try {
    const inputArgs: string[] = ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono'];
    const filterParts: string[] = [`[0:a]atrim=duration=${safeDur.toFixed(3)}[base]`];
    const mixLabels: string[] = ['[base]'];

    let inputIdx = 1;
    for (const scene of scenes) {
      const buf = sceneBuffers.get(scene.id);
      if (!buf) continue;
      const scenePath = path.join(tmpDir, `${inputIdx}.wav`);
      await fs.writeFile(scenePath, buf);
      inputArgs.push('-i', scenePath);
      const delayMs = Math.max(0, Math.round(scene.startSec * 1000));
      const label = `s${inputIdx}`;
      filterParts.push(
        `[${inputIdx}:a]aresample=24000,adelay=${delayMs}|${delayMs},volume=1.0[${label}]`,
      );
      mixLabels.push(`[${label}]`);
      inputIdx++;
    }

    const outPath = path.join(tmpDir, 'master.wav');
    filterParts.push(
      `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=first:normalize=0,alimiter=limit=0.95[out]`,
    );

    await execFileAsync(
      'ffmpeg',
      [
        ...inputArgs,
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[out]',
        '-t',
        safeDur.toFixed(3),
        '-ar',
        '24000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        outPath,
      ],
      { timeout: 30000 },
    );

    return await fs.readFile(outPath);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function synthesizeSceneClip(
  scene: ScriptScene,
  voice: VoiceId,
  language: ScriptLanguage,
  presetInstruction: string,
  customNotes: string,
  useDevanagari: boolean,
  autoFit: boolean,
  ttsModel: TtsModelId = 'gemini-3.8-flash-lite-tts',
  delivery: DeliveryControls = DEFAULT_DELIVERY_CONTROLS,
  glossary: PronunciationEntry[] = [],
): Promise<{
  rawBuffer: Buffer;
  fittedBuffer: Buffer;
  durationSec: number;
  rawDurationSec: number;
  timeStretched: boolean;
}> {
  const langMeta = getLanguageOption(language);
  const preferDevanagari = langMeta.supportsDevanagariToggle && useDevanagari;
  const spokenText = (preferDevanagari ? scene.ttsText : scene.displayText).trim() || scene.displayText.trim() || scene.ttsText.trim();
  const windowSec = Math.max(1.5, scene.endSec - scene.startSec);
  const styleText = buildDeliveryInstruction(
    `${presetInstruction} Scene delivery cue: ${scene.direction}. Fit naturally inside ${windowSec.toFixed(1)} seconds.`,
    language,
    delivery,
    glossary,
    customNotes,
  );

  const rawBuffer = await synthesizeWithRetry({
    model: ttsModel,
    input: [
      {
        type: 'text',
        text: spokenText,
        annotations: [{ type: 'speech_metadata', style: styleText }],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [{ language: langMeta.apiLanguageCode, voice }],
    },
    store: false,
  });

  if (!autoFit) {
    const rawDurationSec = parseWavDurationSec(new Uint8Array(rawBuffer));
    return {
      rawBuffer,
      fittedBuffer: rawBuffer,
      durationSec: rawDurationSec,
      rawDurationSec,
      timeStretched: false,
    };
  }

  const fitted = await fitWavToTargetDuration(rawBuffer, Math.max(1.2, windowSec - 0.12), {
    maxTempo: 1.25,
  });
  return {
    rawBuffer,
    fittedBuffer: fitted.buffer,
    durationSec: fitted.durationSec,
    rawDurationSec: fitted.rawDurationSec,
    timeStretched: fitted.timeStretched,
  };
}

function buildVoOffsetFilter(offsetSec: number, voVolume: number, trimDur: number): string {
  const safeVol = Math.max(0, Math.min(1.5, voVolume));
  const filters: string[] = [];
  if (offsetSec > 0.01) {
    const delayMs = Math.round(offsetSec * 1000);
    filters.push(`adelay=${delayMs}|${delayMs}`);
  } else if (offsetSec < -0.01) {
    filters.push(`atrim=start=${Math.abs(offsetSec).toFixed(3)},asetpts=PTS-STARTPTS`);
  }
  filters.push(`volume=${safeVol.toFixed(3)}`);
  filters.push(`apad=whole_dur=${trimDur.toFixed(3)}`);
  filters.push(`atrim=0:${trimDur.toFixed(3)}`);
  return filters.join(',');
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  await initStorage();
  const ffmpegAvailable = await checkFfmpeg();

  // Security headers & same-origin guard
  app.use(securityHeaders);
  app.use('/api', sameOriginApiGuard);

  // Rate limiters
  const readLimiter = createRateLimiter({ name: 'read', maxRequests: 240, windowMs: 60_000 });
  const uploadLimiter = createRateLimiter({ name: 'upload', maxRequests: 15, windowMs: 60_000 });
  const aiLimiter = createRateLimiter({ name: 'ai', maxRequests: 25, windowMs: 60_000 });
  const exportLimiter = createRateLimiter({ name: 'export', maxRequests: 25, windowMs: 60_000 });

  // Streaming binary video upload route BEFORE express.json so large videos stream straight to disk
  app.post('/api/video/upload', uploadLimiter, async (req: Request, res: Response) => {
    if (!ffmpegAvailable) {
      res.status(503).json({ error: 'FFmpeg is unavailable on the server to process videos.' });
      return;
    }

    let rawName = 'upload.mp4';
    try {
      rawName = decodeURIComponent(String(req.headers['x-file-name'] ?? 'upload.mp4'));
    } catch {
      rawName = 'upload.mp4';
    }
    rawName = path.basename(rawName).slice(0, 120);

    const topicHintRaw = String(req.headers['x-topic-hint'] ?? '');
    let topicHint = '';
    try {
      topicHint = decodeURIComponent(topicHintRaw).trim().slice(0, 260);
    } catch {
      topicHint = '';
    }

    const declaredSize = Number(req.headers['content-length'] ?? 0);
    const metaCheck = validateVideoUploadMeta(rawName, declaredSize > 0 ? declaredSize : 1);
    if (!metaCheck.ok || !metaCheck.ext) {
      res.status(400).json({ error: metaCheck.error || 'Invalid video file.' });
      return;
    }

    const projectId = crypto.randomUUID();
    const targetPath = getSafeVideoPath(projectId, metaCheck.ext);
    if (!targetPath) {
      res.status(500).json({ error: 'Failed to prepare upload destination.' });
      return;
    }

    let bytesWritten = 0;
    let aborted = false;
    const headerChunks: Buffer[] = [];
    let headerLen = 0;

    try {
      await new Promise<void>((resolve, reject) => {
        const writeStream = fsSync.createWriteStream(targetPath);

        req.on('data', (chunk: Buffer) => {
          if (headerLen < 32) {
            const needed = 32 - headerLen;
            headerChunks.push(chunk.subarray(0, needed));
            headerLen += Math.min(chunk.length, needed);
          }

          bytesWritten += chunk.length;
          if (bytesWritten > MAX_UPLOAD_BYTES) {
            aborted = true;
            writeStream.destroy();
            req.destroy();
            reject(new Error('Video exceeds the 80 MB upload limit.'));
            return;
          }
          if (!writeStream.write(chunk)) {
            req.pause();
            writeStream.once('drain', () => req.resume());
          }
        });

        req.on('end', () => {
          if (!aborted) writeStream.end();
        });
        req.on('error', (err) => {
          writeStream.destroy();
          reject(err);
        });
        writeStream.on('finish', resolve);
        writeStream.on('error', reject);
      });

      if (bytesWritten === 0) {
        await fs.unlink(targetPath).catch(() => {});
        res.status(400).json({ error: 'Uploaded video file was empty.' });
        return;
      }

      // Magic-byte container validation (never trust extension alone)
      const magicHeader = Buffer.concat(headerChunks);
      const magicCheck = validateVideoMagicBytes(magicHeader, metaCheck.ext);
      if (!magicCheck.ok) {
        await fs.unlink(targetPath).catch(() => {});
        res.status(400).json({ error: magicCheck.error || 'Invalid video file contents.' });
        return;
      }

      const info = await probeVideo(targetPath);
      if (info.durationSec > MAX_VIDEO_DURATION_SEC) {
        await fs.unlink(targetPath).catch(() => {});
        res.status(400).json({
          error: `Please keep videos under ${MAX_VIDEO_DURATION_SEC} seconds (3 minutes).`,
        });
        return;
      }

      const rawCuts = await detectCutPoints(targetPath, info.durationSec);
      const cutWindows = buildScenesFromCutPoints(rawCuts, info.durationSec, 8);
      const cutPoints = cutWindows.slice(0, -1).map((w) => w.endSec);

      let thumbnailDataUrl: string | undefined;
      try {
        const thumbBuf = await extractFrameJpeg(
          targetPath,
          Math.min(0.6, info.durationSec * 0.1),
          360,
        );
        thumbnailDataUrl = `data:image/jpeg;base64,${thumbBuf.toString('base64')}`;
      } catch {
        thumbnailDataUrl = undefined;
      }

      const cleanTitle =
        rawName
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, MAX_TITLE_LEN) || 'New Project';

      const settings = getSettings();
      const now = new Date().toISOString();
      const placeholderScenes = normalizeAiScenes([], cutWindows);

      const project: StudioProject = {
        id: projectId,
        title: cleanTitle,
        summary: `Uploaded ${info.durationSec.toFixed(1)}s video with ${cutWindows.length} detected scenes.`,
        videoUrl: `/api/video/${projectId}`,
        durationSec: info.durationSec,
        width: info.width,
        height: info.height,
        fps: info.fps,
        hasAudio: info.hasAudio,
        isDefault: false,
        cutPoints,
        thumbnailDataUrl,
        topicHint,
        scenes: placeholderScenes,
        mix: createDefaultMix(info.durationSec),
        voice: settings.defaultVoice,
        presetId: settings.defaultPresetId,
        language: settings.defaultLanguage,
        mode: settings.defaultMode,
        useDevanagariForTts: settings.defaultUseDevanagari,
        autoFitToTarget: settings.defaultAutoFit,
        customNotes: '',
        activeTakeId: null,
        status: 'draft',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };

      const mimeType = MIME_BY_EXT[metaCheck.ext] ?? 'video/mp4';
      await registerVideoFile({
        projectId,
        filename: path.basename(targetPath),
        mimeType,
        ext: metaCheck.ext,
        sizeBytes: bytesWritten,
      });
      await saveProject(project);

      res.status(201).json({ project, cutWindows });
    } catch (err) {
      await fs.unlink(targetPath).catch(() => {});
      const message = scrubSensitiveText(
        err instanceof Error ? err.message : 'Video upload failed.',
      );
      res.status(aborted ? 413 : 400).json({ error: message });
    }
  });

  // Streaming audio upload route for Audio-Only & Combined (Video + Audio) workflows
  app.post('/api/audio/upload', uploadLimiter, async (req: Request, res: Response) => {
    if (!ffmpegAvailable) {
      res.status(503).json({ error: 'FFmpeg is unavailable on the server to process audio files.' });
      return;
    }

    let rawName = 'narration.wav';
    try {
      rawName = decodeURIComponent(String(req.headers['x-file-name'] ?? 'narration.wav'));
    } catch {
      rawName = 'narration.wav';
    }
    rawName = path.basename(rawName).slice(0, 120);

    const existingProjectIdRaw = String(req.headers['x-project-id'] ?? '').trim();
    const existingProjectId =
      existingProjectIdRaw && isValidProjectId(existingProjectIdRaw) ? existingProjectIdRaw : null;

    const declaredSize = Number(req.headers['content-length'] ?? 0);
    const metaCheck = validateAudioUploadMeta(rawName, declaredSize > 0 ? declaredSize : 1);
    if (!metaCheck.ok || !metaCheck.ext) {
      res.status(400).json({ error: metaCheck.error || 'Invalid audio file.' });
      return;
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vedansh-aud-'));
    const rawTmpPath = path.join(tmpDir, `upload${metaCheck.ext}`);
    const wavTmpPath = path.join(tmpDir, 'normalized.wav');
    let bytesWritten = 0;
    let aborted = false;
    const headerChunks: Buffer[] = [];
    let headerLen = 0;

    try {
      await new Promise<void>((resolve, reject) => {
        const writeStream = fsSync.createWriteStream(rawTmpPath);

        req.on('data', (chunk: Buffer) => {
          if (headerLen < 32) {
            const needed = 32 - headerLen;
            headerChunks.push(chunk.subarray(0, needed));
            headerLen += Math.min(chunk.length, needed);
          }

          bytesWritten += chunk.length;
          if (bytesWritten > MAX_AUDIO_UPLOAD_BYTES) {
            aborted = true;
            writeStream.destroy();
            req.destroy();
            reject(new Error('Audio file exceeds the 50 MB upload limit.'));
            return;
          }
          if (!writeStream.write(chunk)) {
            req.pause();
            writeStream.once('drain', () => req.resume());
          }
        });

        req.on('end', () => {
          if (!aborted) writeStream.end();
        });
        req.on('error', (err) => {
          writeStream.destroy();
          reject(err);
        });
        writeStream.on('finish', resolve);
        writeStream.on('error', reject);
      });

      if (bytesWritten === 0) {
        res.status(400).json({ error: 'Uploaded audio file was empty.' });
        return;
      }

      const magicHeader = Buffer.concat(headerChunks);
      const magicCheck = validateAudioMagicBytes(magicHeader, metaCheck.ext);
      if (!magicCheck.ok) {
        res.status(400).json({ error: magicCheck.error || 'Invalid audio file contents.' });
        return;
      }

      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', rawTmpPath, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', wavTmpPath],
        { timeout: 45000 },
      );

      const wavBuf = await fs.readFile(wavTmpPath);
      const durationSec = Math.max(0.5, parseWavDurationSec(new Uint8Array(wavBuf)));
      if (durationSec > 600) {
        res.status(400).json({ error: 'Please keep uploaded audio files under 10 minutes.' });
        return;
      }

      const audioId = await saveAudioFile(wavBuf);
      const peaks = extractWaveformPeaks(new Uint8Array(wavBuf), 112);
      const now = new Date().toISOString();
      const settings = getSettings();

      if (existingProjectId) {
        const proj = getProject(existingProjectId);
        if (!proj) {
          res.status(404).json({ error: 'Target project not found.' });
          return;
        }
        const take: VoiceoverResult = {
          id: audioId,
          projectId: proj.id,
          mode: 'single-take',
          voice: proj.voice,
          language: proj.language,
          presetId: proj.presetId,
          ttsModel: proj.ttsModel ?? settings.defaultTtsModel,
          audioUrl: `/api/audio/${audioId}.wav`,
          durationSec,
          rawDurationSec: durationSec,
          targetDurationSec: proj.durationSec,
          timeStretched: false,
          peaks,
          isUploaded: true,
          createdAt: now,
        };
        await registerTake({
          id: audioId,
          projectId: proj.id,
          mode: 'single-take',
          voice: proj.voice,
          language: proj.language,
          presetId: proj.presetId,
          ttsModel: proj.ttsModel ?? settings.defaultTtsModel,
          delivery: proj.delivery ?? settings.defaultDelivery,
          glossary: proj.glossary ?? [],
          speakerVoices: proj.speakerVoices ?? DEFAULT_SPEAKER_VOICES,
          customNotes: 'Uploaded narration audio file',
          useDevanagari: proj.useDevanagariForTts,
          autoFitToTarget: false,
          targetDurationSec: proj.durationSec,
          scenes: proj.scenes,
          sceneAudioIds: {},
          result: take,
          createdAt: now,
        });
        const updatedProject: StudioProject = {
          ...proj,
          mediaKind: proj.videoUrl ? 'combined' : 'audio-only',
          uploadedAudioUrl: `/api/audio/${audioId}.wav`,
          activeTakeId: audioId,
          status: proj.status === 'exported' ? 'exported' : 'voiced',
          version: proj.version + 1,
          updatedAt: now,
        };
        await saveProject(updatedProject);
        res.status(201).json({ project: updatedProject, take });
        return;
      }

      const projectId = crypto.randomUUID();
      const cleanTitle =
        rawName
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, MAX_TITLE_LEN) || 'New Project';

      const starterScenes: ScriptScene[] = [
        {
          id: 'scene-1',
          index: 1,
          label: 'Uploaded Audio',
          startSec: 0,
          endSec: Math.round(durationSec * 100) / 100,
          onScreenText: 'Audio-only track',
          displayText: `Uploaded narration (${durationSec.toFixed(1)}s). Edit or add script lines for subtitles.`,
          ttsText: `Uploaded narration (${durationSec.toFixed(1)}s).`,
          direction: 'Original uploaded audio track.',
          accentHex: '#e06834',
          speakerRole: 'main-narrator',
        },
      ];

      const project: StudioProject = {
        id: projectId,
        title: cleanTitle,
        summary: `Audio-only project (${durationSec.toFixed(1)}s uploaded narration).`,
        videoUrl: '',
        mediaKind: 'audio-only',
        uploadedAudioUrl: `/api/audio/${audioId}.wav`,
        durationSec: Math.round(durationSec * 100) / 100,
        width: 0,
        height: 0,
        fps: 0,
        hasAudio: true,
        isDefault: false,
        cutPoints: [],
        topicHint: '',
        scenes: starterScenes,
        sourceLanguage: settings.defaultLanguage,
        languageVersions: {
          [settings.defaultLanguage]: {
            language: settings.defaultLanguage,
            label: `${getLanguageOption(settings.defaultLanguage).label} (Original)`,
            scenes: starterScenes,
            updatedAt: now,
          },
        },
        mix: createDefaultMix(durationSec),
        voice: settings.defaultVoice,
        ttsModel: settings.defaultTtsModel,
        presetId: settings.defaultPresetId,
        language: settings.defaultLanguage,
        mode: 'single-take',
        delivery: clampDeliveryControls(settings.defaultDelivery),
        glossary: [],
        speakerVoices: { ...DEFAULT_SPEAKER_VOICES, 'main-narrator': settings.defaultVoice },
        useDevanagariForTts: settings.defaultUseDevanagari,
        autoFitToTarget: false,
        customNotes: '',
        activeTakeId: audioId,
        status: 'voiced',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };

      const take: VoiceoverResult = {
        id: audioId,
        projectId,
        mode: 'single-take',
        voice: settings.defaultVoice,
        language: settings.defaultLanguage,
        presetId: settings.defaultPresetId,
        ttsModel: settings.defaultTtsModel,
        audioUrl: `/api/audio/${audioId}.wav`,
        durationSec,
        rawDurationSec: durationSec,
        targetDurationSec: durationSec,
        timeStretched: false,
        peaks,
        isUploaded: true,
        createdAt: now,
      };

      await saveProject(project);
      await registerTake({
        id: audioId,
        projectId,
        mode: 'single-take',
        voice: settings.defaultVoice,
        language: settings.defaultLanguage,
        presetId: settings.defaultPresetId,
        ttsModel: settings.defaultTtsModel,
        delivery: clampDeliveryControls(settings.defaultDelivery),
        glossary: [],
        speakerVoices: { ...DEFAULT_SPEAKER_VOICES, 'main-narrator': settings.defaultVoice },
        customNotes: 'Uploaded audio narration',
        useDevanagari: settings.defaultUseDevanagari,
        autoFitToTarget: false,
        targetDurationSec: durationSec,
        scenes: starterScenes,
        sceneAudioIds: {},
        result: take,
        createdAt: now,
      });

      res.status(201).json({ project, take });
    } catch (err) {
      const message = scrubSensitiveText(
        err instanceof Error ? err.message : 'Audio upload failed.',
      );
      res.status(aborted ? 413 : 400).json({ error: message });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', readLimiter, (_req: Request, res: Response) => {
    res.json({
      ok: true,
      ffmpegAvailable,
      apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Single fast bootstrap endpoint for initial studio hydration
  app.get('/api/bootstrap', readLimiter, (_req: Request, res: Response) => {
    res.json({
      projects: listProjects(),
      takes: listTakes(),
      exports: listExports(),
      jobs: listJobs(),
      settings: getSettings(),
      availableLanguages: NARRATION_LANGUAGES,
      availableVoices: GEMINI_VOICE_LIBRARY,
      availableTtsModels: TTS_MODELS,
      capabilities: {
        ffmpegAvailable,
        apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
        maxUploadBytes: MAX_UPLOAD_BYTES,
        maxAudioUploadBytes: MAX_AUDIO_UPLOAD_BYTES,
        maxDurationSec: MAX_VIDEO_DURATION_SEC,
      },
    });
  });

  // Create an audio-only project from pasted script without requiring a video file
  app.post('/api/projects/audio-only', readLimiter, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const settings = getSettings();
    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, MAX_TITLE_LEN)
        : 'New Project';
    const rawScript = typeof body.script === 'string' ? body.script.trim() : '';
    const language =
      typeof body.language === 'string' && isValidLanguageCode(body.language)
        ? (body.language as ScriptLanguage)
        : settings.defaultLanguage;
    const voice =
      typeof body.voice === 'string' && isValidVoiceId(body.voice)
        ? (body.voice as VoiceId)
        : settings.defaultVoice;
    const ttsModel =
      typeof body.ttsModel === 'string' && isValidTtsModelId(body.ttsModel)
        ? (body.ttsModel as TtsModelId)
        : settings.defaultTtsModel;

    if (!rawScript) {
      res.status(400).json({ error: 'Please paste a script to create an audio-only project.' });
      return;
    }

    // Split pasted script into logical scenes by blank lines or sentence chunks
    const blocks = rawScript
      .split(/\n{2,}/)
      .map((b) => b.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 12);
    const segments =
      blocks.length > 0
        ? blocks
        : [rawScript.slice(0, MAX_TEXT_LEN)];

    let cursor = 0;
    const scenes: ScriptScene[] = segments.map((seg, idx) => {
      const clipped = seg.slice(0, MAX_TEXT_LEN);
      const words = clipped.split(/\s+/).filter(Boolean).length;
      const dur = Math.max(2.5, Math.min(45, Math.round((words / 2.3 + 0.5) * 10) / 10));
      const startSec = Math.round(cursor * 100) / 100;
      const endSec = Math.round((cursor + dur) * 100) / 100;
      cursor = endSec;
      return {
        id: `scene-${idx + 1}`,
        index: idx + 1,
        label: `Section ${idx + 1}`,
        startSec,
        endSec,
        onScreenText: '',
        displayText: clipped,
        ttsText: clipped,
        direction: 'Natural, engaging narration.',
        accentHex: ['#e06834', '#8c9ea8', '#c8bba8', '#7fa3b0', '#9e8b76'][idx % 5],
        speakerRole: 'main-narrator',
      };
    });

    const totalDur = Math.max(3, Math.round(cursor * 100) / 100);
    const now = new Date().toISOString();
    const projectId = crypto.randomUUID();
    const project: StudioProject = {
      id: projectId,
      title,
      summary: `Audio-only script (${scenes.length} sections, ~${totalDur.toFixed(0)}s).`,
      videoUrl: '',
      mediaKind: 'audio-only',
      durationSec: totalDur,
      width: 0,
      height: 0,
      fps: 0,
      hasAudio: false,
      isDefault: false,
      cutPoints: scenes.slice(0, -1).map((s) => s.endSec),
      topicHint: '',
      scenes,
      sourceLanguage: language,
      languageVersions: {
        [language]: {
          language,
          label: `${getLanguageOption(language).label} (Original)`,
          scenes,
          updatedAt: now,
        },
      },
      mix: createDefaultMix(totalDur),
      voice,
      ttsModel,
      presetId: settings.defaultPresetId,
      language,
      mode: settings.defaultMode,
      delivery: clampDeliveryControls(settings.defaultDelivery),
      glossary: [],
      speakerVoices: { ...DEFAULT_SPEAKER_VOICES, 'main-narrator': voice },
      useDevanagariForTts: language === 'hinglish' ? settings.defaultUseDevanagari : false,
      autoFitToTarget: false,
      customNotes: '',
      activeTakeId: null,
      status: 'script-ready',
      version: 1,
      createdAt: now,
      updatedAt: now,
    };

    await saveProject(project);
    res.status(201).json({ project });
  });

  // Safe cached voice preview streaming
  app.get('/api/previews/:hash.wav', readLimiter, async (req: Request, res: Response) => {
    const hash = String(req.params.hash ?? '');
    const safePath = getSafePreviewPath(hash);
    if (!safePath) {
      res.status(400).json({ error: 'Invalid preview key.' });
      return;
    }
    try {
      await fs.access(safePath);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.sendFile(safePath);
    } catch {
      res.status(404).json({ error: 'Voice preview not found.' });
    }
  });

  // Real Gemini TTS voice preview with SHA-256 disk caching
  app.post('/api/voiceover/preview', aiLimiter, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const voice =
      typeof body.voice === 'string' && isValidVoiceId(body.voice)
        ? (body.voice as VoiceId)
        : 'Charon';
    const language =
      typeof body.language === 'string' && isValidLanguageCode(body.language)
        ? (body.language as ScriptLanguage)
        : 'hinglish';
    const ttsModel =
      typeof body.ttsModel === 'string' && isValidTtsModelId(body.ttsModel)
        ? (body.ttsModel as TtsModelId)
        : 'gemini-3.8-flash-lite-tts';

    const langMeta = getLanguageOption(language);
    const defaultSample =
      language === 'hinglish'
        ? 'Namaste! Welcome to Vedansh. Create, narrate, and bring every story to life.'
        : language === 'hi-IN'
        ? 'नमस्ते! वेदांश में आपका स्वागत है। आइए हर कहानी को आवाज़ दें।'
        : language === 'mr-IN'
        ? 'नमस्कार! वेदांशमध्ये तुमचे स्वागत आहे. प्रत्येक कथेला जिवंत करूया.'
        : language === 'bn-IN'
        ? 'নমস্কার! বেদাংশে আপনাকে স্বাগতম। প্রতিটি গল্পকে জীবন্ত করে তুলুন।'
        : language === 'ta-IN'
        ? 'வணக்கம்! வேதாந்திற்கு வரவேற்கிறோம். ஒவ்வொரு கதைக்கும் உயிர் கொடுங்கள்.'
        : language === 'te-IN'
        ? 'నమస్కారం! వేదాంశ్‌కు స్వాగతం. ప్రతి కథకు ప్రాణం పోయండి.'
        : 'Welcome to Vedansh. Create, narrate, and bring every story to life.';
    const sampleText =
      typeof body.text === 'string' && body.text.trim()
        ? body.text.trim().slice(0, 180)
        : defaultSample;

    const hashKey = crypto
      .createHash('sha256')
      .update(`${ttsModel}:${language}:${voice}:${sampleText}`)
      .digest('hex')
      .slice(0, 32);
    const cachePath = getSafePreviewPath(hashKey);
    if (!cachePath) {
      res.status(500).json({ error: 'Unable to prepare voice preview cache.' });
      return;
    }

    try {
      await fs.access(cachePath);
      res.json({
        previewUrl: `/api/previews/${hashKey}.wav`,
        voice,
        language,
        ttsModel,
        cached: true,
      });
      return;
    } catch {
      // Cache miss — generate real sample below
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server, so live voice preview is unavailable.',
      });
      return;
    }

    try {
      const styleText = buildDeliveryInstruction(
        'Deliver a short, crisp, natural studio voice preview sample.',
        language,
        DEFAULT_DELIVERY_CONTROLS,
        [],
        '',
      );
      const wavBuf = await synthesizeWithRetry({
        model: ttsModel,
        input: [
          {
            type: 'text',
            text: sampleText,
            annotations: [{ type: 'speech_metadata', style: styleText }],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language: langMeta.apiLanguageCode, voice }],
        },
        store: false,
      });
      await fs.mkdir(path.dirname(cachePath), { recursive: true });
      await fs.writeFile(cachePath, wavBuf);
      res.json({
        previewUrl: `/api/previews/${hashKey}.wav`,
        voice,
        language,
        ttsModel,
        cached: false,
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Language detection for narration scripts
  app.post('/api/script/detect-language', aiLimiter, async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Provide script text to detect its language.' });
      return;
    }
    try {
      const detected = await detectLanguageWithGemini(ai, text);
      res.json(detected);
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Multilingual script translation (preserves original script, returns preview for diff/edit)
  app.post('/api/script/translate', aiLimiter, async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const projectId =
      typeof body.projectId === 'string' && isValidProjectId(body.projectId)
        ? body.projectId
        : '';
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }
    const project = getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const sourceLanguage =
      typeof body.sourceLanguage === 'string' && isValidLanguageCode(body.sourceLanguage)
        ? (body.sourceLanguage as NarrationLanguageCode)
        : project.sourceLanguage ?? project.language;
    const targetLanguage =
      typeof body.targetLanguage === 'string' && isValidLanguageCode(body.targetLanguage)
        ? (body.targetLanguage as NarrationLanguageCode)
        : null;
    if (!targetLanguage) {
      res.status(400).json({ error: 'Please select a valid target language.' });
      return;
    }

    const scenes = sanitizeScenes(body.scenes, Math.max(project.durationSec, 600)) ?? project.scenes;
    const job = await createJob(
      project.id,
      'translate',
      `Translating script to ${getLanguageOption(targetLanguage).label}…`,
    );
    try {
      const translatedRows = await translateScenesWithGemini(ai, scenes, sourceLanguage, targetLanguage);
      const translatedScenes: ScriptScene[] = scenes.map((s) => {
        const match = translatedRows.find((r) => r.id === s.id);
        return match
          ? {
              ...s,
              displayText: match.displayText,
              ttsText: match.ttsText,
              direction: match.direction,
            }
          : s;
      });
      await updateJob(job.id, {
        status: 'completed',
        progress: 100,
        message: `Translated ${translatedScenes.length} scenes to ${getLanguageOption(targetLanguage).label}.`,
      });
      res.json({
        sourceLanguage,
        targetLanguage,
        scenes: translatedScenes,
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      await updateJob(job.id, {
        status: 'failed',
        progress: 100,
        message: 'Translation failed.',
        error: message,
      });
      res.status(status).json({ error: message });
    }
  });

  // Export SRT or VTT subtitles and persist export history
  app.post('/api/subtitles/export', exportLimiter, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const projectId =
      typeof body.projectId === 'string' && isValidProjectId(body.projectId)
        ? body.projectId
        : '';
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }
    const project = getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const format = body.format === 'vtt' ? 'vtt' : 'srt';
    const rawCues = Array.isArray(body.cues)
      ? sanitizeSubtitleCues(body.cues)
      : project.subtitles && project.subtitles.length > 0
      ? project.subtitles
      : cuesFromScenes(project.scenes);
    if (rawCues.length === 0) {
      res.status(400).json({ error: 'No subtitle lines available to export.' });
      return;
    }

    const content = format === 'vtt' ? serializeVtt(rawCues) : serializeSrt(rawCues);
    const buf = Buffer.from(content, 'utf8');
    const filename = `${slugifyFilename(project.title)}-${project.language}.${format}`;
    const mimeType = format === 'vtt' ? 'text/vtt; charset=utf-8' : 'application/x-subrip; charset=utf-8';
    const exportRecord = await saveExportRecord(
      {
        projectId: project.id,
        projectTitle: project.title,
        kind: format,
        filename,
        mimeType,
        sizeBytes: buf.byteLength,
        durationSec: project.durationSec,
        mix: project.mix,
        language: project.language,
      },
      buf,
      format,
    );
    res.json({ exportRecord, content, project: getProject(project.id) });
  });

  app.get('/api/projects', readLimiter, (_req: Request, res: Response) => {
    res.json({ projects: listProjects() });
  });

  app.get('/api/projects/:id', readLimiter, (req: Request, res: Response) => {
    const projectId = String(req.params.id ?? '');
    if (!isValidProjectId(projectId)) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }
    const project = getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({
      project,
      takes: listTakes(projectId),
      exports: listExports(projectId),
      jobs: listJobs(projectId),
    });
  });

  // Auto-save endpoint with optimistic version concurrency check
  app.put('/api/projects/:id', readLimiter, async (req: Request, res: Response) => {
    const projectId = String(req.params.id ?? '');
    if (!isValidProjectId(projectId)) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }
    const existing = getProject(projectId);
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const expectedVersion =
      typeof body.expectedVersion === 'number' && Number.isFinite(body.expectedVersion)
        ? body.expectedVersion
        : null;

    if (expectedVersion !== null && expectedVersion < existing.version && body.force !== true) {
      res.status(409).json({
        error: 'Newer changes exist for this project. Reloaded the latest saved version.',
        project: existing,
      });
      return;
    }

    const next: StudioProject = {
      ...existing,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    };

    if (typeof body.title === 'string' && body.title.trim()) {
      next.title = body.title.trim().slice(0, MAX_TITLE_LEN);
    }
    if (typeof body.summary === 'string') {
      next.summary = body.summary.trim().slice(0, MAX_SUMMARY_LEN);
    }
    if (typeof body.topicHint === 'string') {
      next.topicHint = body.topicHint.trim().slice(0, 260);
    }
    if (body.scenes !== undefined) {
      const sanitized = sanitizeScenes(body.scenes, existing.durationSec);
      if (!sanitized) {
        res.status(400).json({ error: 'Invalid scenes data provided.' });
        return;
      }
      next.scenes = sanitized;
      next.cutPoints = sanitized.slice(0, -1).map((s) => s.endSec);
    }
    if (body.mix && typeof body.mix === 'object') {
      next.mix = clampMixSettings(body.mix as Record<string, unknown>, existing.durationSec);
    }
    if (typeof body.voice === 'string' && isValidVoiceId(body.voice)) {
      next.voice = body.voice as VoiceId;
    }
    if (typeof body.ttsModel === 'string' && isValidTtsModelId(body.ttsModel)) {
      next.ttsModel = body.ttsModel as TtsModelId;
    }
    if (typeof body.presetId === 'string' && PRESET_MAP.has(body.presetId)) {
      next.presetId = body.presetId;
    }
    if (typeof body.language === 'string' && isValidLanguageCode(body.language)) {
      next.language = body.language as ScriptLanguage;
    }
    if (typeof body.sourceLanguage === 'string' && isValidLanguageCode(body.sourceLanguage)) {
      next.sourceLanguage = body.sourceLanguage as ScriptLanguage;
    }
    if (typeof body.mode === 'string' && ALLOWED_MODES.has(body.mode as NarrationMode)) {
      next.mode = body.mode as NarrationMode;
    }
    if (body.delivery && typeof body.delivery === 'object') {
      next.delivery = clampDeliveryControls(body.delivery as Partial<DeliveryControls>);
    }
    if (Array.isArray(body.glossary)) {
      next.glossary = sanitizeGlossary(body.glossary);
    }
    if (body.speakerVoices && typeof body.speakerVoices === 'object') {
      next.speakerVoices = sanitizeSpeakerVoices(body.speakerVoices);
    }
    if (body.languageVersions && typeof body.languageVersions === 'object') {
      const cleanVersions: NonNullable<StudioProject['languageVersions']> = {};
      for (const [code, val] of Object.entries(body.languageVersions as Record<string, unknown>)) {
        if (!isValidLanguageCode(code) || !val || typeof val !== 'object') continue;
        const vObj = val as Record<string, unknown>;
        const vScenes = sanitizeScenes(vObj.scenes, Math.max(existing.durationSec, 600));
        if (!vScenes) continue;
        cleanVersions[code] = {
          language: code as ScriptLanguage,
          label:
            typeof vObj.label === 'string' && vObj.label.trim()
              ? vObj.label.trim().slice(0, 60)
              : getLanguageOption(code).label,
          scenes: vScenes,
          updatedAt:
            typeof vObj.updatedAt === 'string' ? vObj.updatedAt : new Date().toISOString(),
        };
      }
      if (Object.keys(cleanVersions).length > 0) {
        next.languageVersions = cleanVersions;
      }
    }
    if (Array.isArray(body.subtitles)) {
      next.subtitles = sanitizeSubtitleCues(body.subtitles);
    }
    if (typeof body.useDevanagariForTts === 'boolean') {
      next.useDevanagariForTts = body.useDevanagariForTts;
    }
    if (typeof body.autoFitToTarget === 'boolean') {
      next.autoFitToTarget = body.autoFitToTarget;
    }
    if (typeof body.customNotes === 'string') {
      next.customNotes = body.customNotes.slice(0, MAX_NOTES_LEN);
    }
    if (body.activeTakeId === null) {
      next.activeTakeId = null;
    } else if (isValidUuid(body.activeTakeId) && getTake(body.activeTakeId)) {
      next.activeTakeId = body.activeTakeId;
    }

    await saveProject(next);
    res.json({ project: next });
  });

  app.delete('/api/projects/:id', readLimiter, async (req: Request, res: Response) => {
    const projectId = String(req.params.id ?? '');
    if (!isValidProjectId(projectId)) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }
    const deleted = await deleteProjectCascade(projectId);
    if (!deleted) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Range-capable video streaming for uploaded & demo videos
  app.get('/api/video/:id', readLimiter, async (req: Request, res: Response) => {
    const videoId = String(req.params.id ?? '');
    const entry = resolveProjectVideo(videoId);
    if (!entry) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    try {
      const stat = await fs.stat(entry.path);
      const fileSize = stat.size;
      const rangeHeader = req.headers.range;

      res.setHeader('Content-Type', entry.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'private, max-age=3600');

      if (rangeHeader) {
        const parts = rangeHeader.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start < 0 ||
          start >= fileSize ||
          end >= fileSize ||
          start > end
        ) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fsSync.createReadStream(entry.path, { start, end }).pipe(res);
        return;
      }

      res.setHeader('Content-Length', String(fileSize));
      fsSync.createReadStream(entry.path).pipe(res);
    } catch {
      res.status(404).json({ error: 'Video file could not be read.' });
    }
  });

  // AI multimodal video inspection + automatic Hinglish script writer (job-tracked)
  app.post('/api/video/analyze', aiLimiter, async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
      });
      return;
    }
    if (!ffmpegAvailable) {
      res.status(503).json({ error: 'FFmpeg is unavailable for frame extraction.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const videoId = typeof body.videoId === 'string' && isValidProjectId(body.videoId) ? body.videoId : '';
    const topicHint = typeof body.topicHint === 'string' ? body.topicHint.trim().slice(0, 260) : '';
    const resolved = videoId ? resolveProjectVideo(videoId) : null;
    if (!resolved) {
      res.status(404).json({ error: 'Project video not found.' });
      return;
    }

    const existingJob = findRunningJob(videoId, 'analyze');
    if (existingJob) {
      res.status(409).json({
        error: 'Video analysis is already running for this project.',
        job: existingJob,
      });
      return;
    }

    const { path: videoPath, project } = resolved;
    const cutWindows = buildScenesFromCutPoints(project.cutPoints, project.durationSec, 8);
    const job = await createJob(project.id, 'analyze', 'Extracting video keyframes…');

    try {
      const prevStatus = project.status;
      project.status = 'analyzing';
      project.updatedAt = new Date().toISOString();
      await saveProject(project);

      const extractedFrames = await Promise.all(
        cutWindows.map(async (win, i) => {
          const sampleTime = win.startSec + (win.endSec - win.startSec) * 0.45;
          const frameBuf = await extractFrameJpeg(videoPath, sampleTime, 360);
          return { i, win, frameBuf };
        }),
      );

      await updateJob(job.id, { progress: 48, message: 'Analyzing scenes & writing Hinglish script…' });

      const contentBlocks: Array<
        { type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }
      > = [];

      for (const { i, win, frameBuf } of extractedFrames) {
        contentBlocks.push({
          type: 'text',
          text: `Scene ${i + 1}: ${win.startSec.toFixed(2)}s to ${win.endSec.toFixed(2)}s (${(win.endSec - win.startSec).toFixed(2)}s window)`,
        });
        contentBlocks.push({
          type: 'image',
          mime_type: 'image/jpeg',
          data: frameBuf.toString('base64'),
        });
      }

      const targetTotalWords = Math.max(10, Math.round(project.durationSec * 2.15));
      const promptLines = [
        `Analyze these ${cutWindows.length} chronological keyframes from a ${project.durationSec.toFixed(2)}-second video.`,
        topicHint ? `Creator topic hint: "${topicHint}".` : '',
        'Write a natural, human-sounding Indian Hinglish documentary voiceover script matched to each scene window.',
        `CRITICAL TIMING: Total narration across all scenes should be around ${targetTotalWords} spoken words (roughly 2.1 words/sec) so a calm, warm Indian narrator fits naturally inside ${project.durationSec.toFixed(1)} seconds WITHOUT rushing.`,
        'Style rules:',
        '- Conversational storytelling like a real Indian history/fact creator, NOT news reading, NOT dramatic trailer ads.',
        '- Read any text, numbers, visuals, or story visible on screen accurately.',
        '- Provide BOTH displayText (clean Romanized Hinglish) AND ttsText (Devanagari Hindi + natural English words for authentic hi-IN pronunciation).',
        '- Keep direction short (5–10 words) and never put timestamps or directions inside displayText/ttsText.',
        `Return exactly ${cutWindows.length} scenes in the same order.`,
      ].filter(Boolean);

      contentBlocks.push({ type: 'text', text: promptLines.join('\n') });

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: contentBlocks,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              summary: { type: 'string' },
              scenes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    onScreenText: { type: 'string' },
                    displayText: { type: 'string' },
                    ttsText: { type: 'string' },
                    direction: { type: 'string' },
                  },
                  required: ['label', 'onScreenText', 'displayText', 'ttsText', 'direction'],
                },
              },
            },
            required: ['title', 'summary', 'scenes'],
          },
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawJson) as {
        title?: string;
        summary?: string;
        scenes?: unknown;
      };

      const title =
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim().slice(0, MAX_TITLE_LEN)
          : project.title;
      const summary =
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim().slice(0, MAX_SUMMARY_LEN)
          : project.summary;
      const scenes = normalizeAiScenes(parsed.scenes, cutWindows);

      const updatedProject: StudioProject = {
        ...project,
        title,
        summary,
        topicHint,
        scenes,
        cutPoints: scenes.slice(0, -1).map((s) => s.endSec),
        status: prevStatus === 'exported' ? 'exported' : project.activeTakeId ? 'voiced' : 'script-ready',
        version: project.version + 1,
        updatedAt: new Date().toISOString(),
      };
      await saveProject(updatedProject);

      const doneJob = await updateJob(job.id, {
        status: 'completed',
        progress: 100,
        message: `Analyzed ${scenes.length} scenes.`,
        resultId: updatedProject.id,
      });

      res.json({ title, summary, scenes, project: updatedProject, job: doneJob });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      project.status = project.scenes.length > 0 ? 'script-ready' : 'error';
      project.updatedAt = new Date().toISOString();
      await saveProject(project);
      await updateJob(job.id, { status: 'failed', progress: 100, message: 'Analysis failed.', error: message });
      res.status(status).json({ error: message });
    }
  });

  // Safe persisted audio take streaming & download
  app.get('/api/audio/:id.wav', readLimiter, async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    const safePath = getSafeAudioPath(id);
    if (!safePath) {
      res.status(400).json({ error: 'Invalid audio identifier.' });
      return;
    }
    try {
      await fs.access(safePath);
      const wantsDownload = req.query.download === '1';
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      if (wantsDownload) {
        const takeMeta = getTake(id);
        const safeName = sanitizeHeaderFilename(
          takeMeta ? `vedansh-${takeMeta.voice.toLowerCase()}-take.wav` : 'vedansh-voiceover.wav',
        );
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      }
      res.sendFile(safePath);
    } catch {
      res.status(404).json({ error: 'Audio take not found.' });
    }
  });

  app.delete('/api/takes/:id', readLimiter, async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!isValidUuid(id)) {
      res.status(400).json({ error: 'Invalid take identifier.' });
      return;
    }
    const ok = await deleteTake(id);
    if (!ok) {
      res.status(404).json({ error: 'Audio take not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Voiceover synthesis (persisted WAV + job-tracked + duplicate guard)
  app.post('/api/voiceover/generate', aiLimiter, async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const projectId =
      typeof body.projectId === 'string' && isValidProjectId(body.projectId)
        ? body.projectId
        : '';
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }
    const project = getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const existingJob = findRunningJob(projectId, 'voiceover');
    if (existingJob) {
      res.status(409).json({
        error: 'A voiceover is already being generated for this project.',
        job: existingJob,
      });
      return;
    }

    const rawTarget = Number(body.targetDurationSec ?? project.durationSec ?? VIDEO_DURATION_SEC);
    const targetDurationSec = Number.isFinite(rawTarget)
      ? Math.max(2, Math.min(MAX_VIDEO_DURATION_SEC, Math.round(rawTarget * 100) / 100))
      : project.durationSec;

    const voice =
      typeof body.voice === 'string' && isValidVoiceId(body.voice)
        ? (body.voice as VoiceId)
        : project.voice;
    const language =
      typeof body.language === 'string' && isValidLanguageCode(body.language)
        ? (body.language as ScriptLanguage)
        : project.language;
    const langMeta = getLanguageOption(language);
    const ttsModel =
      typeof body.ttsModel === 'string' && isValidTtsModelId(body.ttsModel)
        ? (body.ttsModel as TtsModelId)
        : project.ttsModel ?? 'gemini-3.8-flash-lite-tts';
    const mode =
      typeof body.mode === 'string' && ALLOWED_MODES.has(body.mode as NarrationMode)
        ? (body.mode as NarrationMode)
        : project.mode;
    const presetId =
      typeof body.presetId === 'string' && PRESET_MAP.has(body.presetId)
        ? body.presetId
        : project.presetId;
    const preset = PRESET_MAP.get(presetId) ?? DELIVERY_PRESETS[0];
    const delivery =
      body.delivery && typeof body.delivery === 'object'
        ? clampDeliveryControls(body.delivery as Partial<DeliveryControls>)
        : clampDeliveryControls(project.delivery);
    const glossary = Array.isArray(body.glossary)
      ? sanitizeGlossary(body.glossary)
      : project.glossary ?? [];
    const speakerVoices =
      body.speakerVoices && typeof body.speakerVoices === 'object'
        ? sanitizeSpeakerVoices(body.speakerVoices)
        : project.speakerVoices ?? { ...DEFAULT_SPEAKER_VOICES, 'main-narrator': voice };
    const customNotes =
      typeof body.customNotes === 'string'
        ? body.customNotes.trim().slice(0, MAX_NOTES_LEN)
        : project.customNotes;
    const preferDevanagari =
      Boolean(langMeta.supportsDevanagariToggle) &&
      (typeof body.useDevanagari === 'boolean' ? body.useDevanagari : project.useDevanagariForTts);
    const pauseGapSec =
      delivery.pauseDuration === 'tight' ? 0.22 : delivery.pauseDuration === 'measured' ? 0.58 : 0.36;
    const autoFitToTarget =
      typeof body.autoFitTo27s === 'boolean'
        ? body.autoFitTo27s
        : typeof body.autoFitToTarget === 'boolean'
        ? body.autoFitToTarget
        : project.autoFitToTarget;
    const scenes = sanitizeScenes(body.scenes, Math.max(targetDurationSec, 600)) ?? project.scenes;

    const distinctRoles = Array.from(
      new Set(scenes.map((s) => s.speakerRole ?? 'main-narrator')),
    ) as SpeakerRoleId[];
    const resolveRoleVoice = (role: SpeakerRoleId): VoiceId =>
      role === 'main-narrator' ? voice : speakerVoices[role] ?? voice;

    const job = await createJob(
      project.id,
      'voiceover',
      mode === 'scene-synced'
        ? `Synthesizing ${scenes.length} scene clips…`
        : distinctRoles.length > 1
        ? `Synthesizing ${distinctRoles.length}-speaker narration…`
        : 'Synthesizing continuous narration…',
    );

    try {
      if (mode === 'single-take') {
        const sceneArc = scenes.map((s) => `${s.index}) ${s.direction}`).join(' ');
        const stylePrompt = buildDeliveryInstruction(
          `${preset.styleInstruction} Emotional arc across the story: ${sceneArc} Target total length roughly ${Math.max(2, targetDurationSec - 1.8).toFixed(1)} to ${Math.max(3, targetDurationSec - 0.3).toFixed(1)} seconds when fitting video.`,
          language,
          delivery,
          glossary,
          customNotes,
        );

        let rawWav: Buffer;
        if (distinctRoles.length === 2 && ttsModel === 'gemini-3.8-flash-tts') {
          // Native dual-speaker screenplay synthesis on flagship Gemini 3.8 Flash TTS
          const speakersConfig = distinctRoles.map((role) => ({
            speaker: role,
            voice: resolveRoleVoice(role),
          }));
          const inputBlocks = scenes
            .map((scene) => {
              const role = scene.speakerRole ?? 'main-narrator';
              const text = (preferDevanagari ? scene.ttsText : scene.displayText).trim() || scene.displayText.trim();
              if (!text) return null;
              return {
                type: 'text' as const,
                text,
                annotations: [
                  {
                    type: 'speech_metadata' as const,
                    speaker: role,
                    style: `${stylePrompt} Scene cue: ${scene.direction}`,
                  },
                ],
              };
            })
            .filter((b): b is NonNullable<typeof b> => b !== null);

          rawWav = await synthesizeWithRetry({
            model: ttsModel,
            input: inputBlocks,
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: {
                speakers: speakersConfig,
              },
            },
            store: false,
          });
        } else if (distinctRoles.length > 1) {
          // Multi-speaker (>2 or lite model): synthesize per segment with locked role voice & concat cleanly
          const segBuffers: Buffer[] = [];
          for (let i = 0; i < scenes.length; i++) {
            const s = scenes[i];
            const role = s.speakerRole ?? 'main-narrator';
            const roleVoice = resolveRoleVoice(role);
            await updateJob(job.id, {
              progress: Math.round(15 + (i / scenes.length) * 65),
              message: `Synthesizing part ${i + 1} of ${scenes.length}…`,
            });
            const clip = await synthesizeSceneClip(
              s,
              roleVoice,
              language,
              preset.styleInstruction,
              customNotes,
              preferDevanagari,
              false,
              ttsModel,
              delivery,
              glossary,
            );
            segBuffers.push(clip.rawBuffer);
          }
          rawWav = ffmpegAvailable
            ? await concatWavSegments(segBuffers, pauseGapSec)
            : segBuffers[0];
        } else {
          // Single-speaker continuous narration with safe long-form chunking
          const continuousScript = scenes
            .map((scene) => (preferDevanagari ? scene.ttsText : scene.displayText).trim() || scene.displayText.trim())
            .filter(Boolean)
            .join(' ');
          const chunks = chunkTextForLongNarration(continuousScript, 1500);
          if (chunks.length <= 1) {
            rawWav = await synthesizeWithRetry({
              model: ttsModel,
              input: [
                {
                  type: 'text',
                  text: continuousScript,
                  annotations: [{ type: 'speech_metadata', style: stylePrompt }],
                },
              ],
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: [{ language: langMeta.apiLanguageCode, voice }],
              },
              store: false,
            });
          } else {
            const chunkWavs: Buffer[] = [];
            for (let i = 0; i < chunks.length; i++) {
              await updateJob(job.id, {
                progress: Math.round(12 + (i / chunks.length) * 68),
                message: `Synthesizing section ${i + 1} of ${chunks.length}…`,
              });
              const partWav = await synthesizeWithRetry({
                model: ttsModel,
                input: [
                  {
                    type: 'text',
                    text: chunks[i],
                    annotations: [
                      {
                        type: 'speech_metadata',
                        style: `${stylePrompt} Maintain exact consistent vocal timbre across part ${i + 1} of ${chunks.length}.`,
                      },
                    ],
                  },
                ],
                response_format: { type: 'audio' },
                generation_config: {
                  speech_config: [{ language: langMeta.apiLanguageCode, voice }],
                },
                store: false,
              });
              chunkWavs.push(partWav);
            }
            rawWav = ffmpegAvailable
              ? await concatWavSegments(chunkWavs, pauseGapSec)
              : chunkWavs[0];
          }
        }

        await updateJob(job.id, { progress: 82, message: 'Analyzing audio waveform…' });

        let finalWav = rawWav;
        let durationSec = parseWavDurationSec(new Uint8Array(rawWav));
        const rawDurationSec = durationSec;
        let timeStretched = false;

        if (
          autoFitToTarget &&
          project.mediaKind !== 'audio-only' &&
          ffmpegAvailable &&
          rawDurationSec > targetDurationSec + 0.15
        ) {
          const fitted = await fitWavToTargetDuration(rawWav, targetDurationSec - 0.1, {
            maxTempo: 1.24,
          });
          finalWav = fitted.buffer;
          durationSec = fitted.durationSec;
          timeStretched = fitted.timeStretched;
        }

        const audioId = await saveAudioFile(finalWav);
        const peaks = extractWaveformPeaks(new Uint8Array(finalWav), 112);
        const createdAt = new Date().toISOString();

        const result: VoiceoverResult = {
          id: audioId,
          projectId: project.id,
          mode,
          voice,
          language,
          presetId,
          ttsModel,
          audioUrl: `/api/audio/${audioId}.wav`,
          durationSec,
          rawDurationSec,
          targetDurationSec,
          timeStretched,
          peaks,
          createdAt,
        };

        const meta: StoredTakeMeta = {
          id: audioId,
          projectId: project.id,
          mode,
          voice,
          language,
          presetId,
          ttsModel,
          delivery,
          glossary,
          speakerVoices,
          customNotes,
          useDevanagari: preferDevanagari,
          autoFitToTarget,
          targetDurationSec,
          scenes,
          sceneAudioIds: {},
          result,
          createdAt,
        };
        await registerTake(meta);

        const updatedProject: StudioProject = {
          ...project,
          scenes,
          voice,
          ttsModel,
          language,
          mode,
          presetId,
          delivery,
          glossary,
          speakerVoices,
          customNotes,
          useDevanagariForTts: preferDevanagari,
          autoFitToTarget,
          activeTakeId: audioId,
          status: 'voiced',
          version: project.version + 1,
          updatedAt: createdAt,
        };
        await saveProject(updatedProject);

        const doneJob = await updateJob(job.id, {
          status: 'completed',
          progress: 100,
          message: `Generated ${durationSec.toFixed(2)}s voiceover.`,
          resultId: audioId,
        });

        res.json({ take: result, project: updatedProject, job: doneJob });
        return;
      }

      if (!ffmpegAvailable) {
        await updateJob(job.id, {
          status: 'failed',
          progress: 100,
          message: 'FFmpeg unavailable.',
          error: 'FFmpeg is unavailable for scene-synced assembly. Use Single Take mode instead.',
        });
        res.status(503).json({
          error: 'FFmpeg is unavailable on the server for scene-synced assembly. Use Single Take mode instead.',
        });
        return;
      }

      const sceneBuffers = new Map<string, Buffer>();
      const sceneAudios: SceneAudioResult[] = [];
      const sceneAudioIds: StoredTakeMeta['sceneAudioIds'] = {};

      for (let i = 0; i < scenes.length; i++) {
        const scene = scenes[i];
        const role = scene.speakerRole ?? 'main-narrator';
        const roleVoice = resolveRoleVoice(role);
        await updateJob(job.id, {
          progress: Math.round(15 + (i / scenes.length) * 65),
          message: `Synthesizing scene ${i + 1} of ${scenes.length}…`,
        });

        const clip = await synthesizeSceneClip(
          scene,
          roleVoice,
          language,
          preset.styleInstruction,
          customNotes,
          preferDevanagari,
          autoFitToTarget && project.mediaKind !== 'audio-only',
          ttsModel,
          delivery,
          glossary,
        );
        const rawId = await saveAudioFile(clip.rawBuffer);
        const fittedId = await saveAudioFile(clip.fittedBuffer);
        sceneBuffers.set(scene.id, clip.fittedBuffer);
        sceneAudioIds[scene.id] = {
          rawId,
          fittedId,
          durationSec: clip.durationSec,
          rawDurationSec: clip.rawDurationSec,
          timeStretched: clip.timeStretched,
          speakerRole: role,
          voiceUsed: roleVoice,
        };
        sceneAudios.push({
          sceneId: scene.id,
          audioUrl: `/api/audio/${fittedId}.wav`,
          durationSec: clip.durationSec,
          rawDurationSec: clip.rawDurationSec,
          timeStretched: clip.timeStretched,
          speakerRole: role,
          voiceUsed: roleVoice,
        });
      }

      await updateJob(job.id, { progress: 88, message: 'Assembling scene-synced master…' });

      const masterWav = await assembleSyncedMaster(scenes, sceneBuffers, targetDurationSec);
      const masterId = await saveAudioFile(masterWav);
      const masterDur = parseWavDurationSec(new Uint8Array(masterWav));
      const rawTotal = sceneAudios.reduce((sum, s) => sum + s.rawDurationSec, 0);
      const anyStretched = sceneAudios.some((s) => s.timeStretched);
      const peaks = extractWaveformPeaks(new Uint8Array(masterWav), 112);
      const createdAt = new Date().toISOString();

      const result: VoiceoverResult = {
        id: masterId,
        projectId: project.id,
        mode: 'scene-synced',
        voice,
        language,
        presetId,
        ttsModel,
        audioUrl: `/api/audio/${masterId}.wav`,
        durationSec: masterDur || targetDurationSec,
        rawDurationSec: Math.round(rawTotal * 100) / 100,
        targetDurationSec,
        timeStretched: anyStretched,
        peaks,
        sceneAudios,
        createdAt,
      };

      const meta: StoredTakeMeta = {
        id: masterId,
        projectId: project.id,
        mode: 'scene-synced',
        voice,
        language,
        presetId,
        ttsModel,
        delivery,
        glossary,
        speakerVoices,
        customNotes,
        useDevanagari: preferDevanagari,
        autoFitToTarget,
        targetDurationSec,
        scenes,
        sceneAudioIds,
        result,
        createdAt,
      };
      await registerTake(meta);

      const updatedProject: StudioProject = {
        ...project,
        scenes,
        voice,
        ttsModel,
        language,
        mode: 'scene-synced',
        presetId,
        delivery,
        glossary,
        speakerVoices,
        customNotes,
        useDevanagariForTts: preferDevanagari,
        autoFitToTarget,
        activeTakeId: masterId,
        status: 'voiced',
        version: project.version + 1,
        updatedAt: createdAt,
      };
      await saveProject(updatedProject);

      const doneJob = await updateJob(job.id, {
        status: 'completed',
        progress: 100,
        message: `Assembled ${scenes.length} scene-synced clips.`,
        resultId: masterId,
      });

      res.json({ take: result, project: updatedProject, job: doneJob });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      await updateJob(job.id, {
        status: 'failed',
        progress: 100,
        message: 'Voiceover generation failed.',
        error: message,
      });
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/voiceover/regenerate-scene', aiLimiter, async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }
    if (!ffmpegAvailable) {
      res.status(503).json({ error: 'FFmpeg is unavailable on the server.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const takeId = typeof body.takeId === 'string' ? body.takeId : '';
    const sceneId = typeof body.sceneId === 'string' ? body.sceneId : '';
    const meta = getTake(takeId);
    if (!meta || meta.mode !== 'scene-synced') {
      res.status(404).json({
        error: 'Scene-synced take not found. Generate a Scene-Synced take first.',
      });
      return;
    }

    const sceneIndex = meta.scenes.findIndex((s) => s.id === sceneId);
    if (sceneIndex === -1) {
      res.status(400).json({ error: 'Scene not found in take.' });
      return;
    }

    const updatedScenes = sanitizeScenes(body.scenes, meta.targetDurationSec) ?? meta.scenes;
    const targetScene = updatedScenes[sceneIndex];
    const preset = PRESET_MAP.get(meta.presetId) ?? DELIVERY_PRESETS[0];
    const job = await createJob(
      meta.projectId,
      'regenerate-scene',
      `Regenerating scene ${sceneIndex + 1}…`,
    );

    try {
      const prevSceneMeta = meta.sceneAudioIds[targetScene.id];
      const role = targetScene.speakerRole ?? prevSceneMeta?.speakerRole ?? 'main-narrator';
      // Never silently swap narrator voice when regenerating a single scene
      const lockedVoice: VoiceId =
        prevSceneMeta?.voiceUsed ??
        (role === 'main-narrator' ? meta.voice : meta.speakerVoices?.[role] ?? meta.voice);
      const lockedModel: TtsModelId = meta.ttsModel ?? 'gemini-3.8-flash-lite-tts';
      const lockedDelivery = clampDeliveryControls(meta.delivery);
      const lockedGlossary = meta.glossary ?? [];

      const clip = await synthesizeSceneClip(
        targetScene,
        lockedVoice,
        meta.language,
        preset.styleInstruction,
        meta.customNotes,
        meta.useDevanagari,
        meta.autoFitToTarget,
        lockedModel,
        lockedDelivery,
        lockedGlossary,
      );
      const rawId = await saveAudioFile(clip.rawBuffer);
      const fittedId = await saveAudioFile(clip.fittedBuffer);

      const nextSceneAudioIds = {
        ...meta.sceneAudioIds,
        [targetScene.id]: {
          rawId,
          fittedId,
          durationSec: clip.durationSec,
          rawDurationSec: clip.rawDurationSec,
          timeStretched: clip.timeStretched,
          speakerRole: role,
          voiceUsed: lockedVoice,
        },
      };

      const sceneBuffers = new Map<string, Buffer>();
      const sceneAudios: SceneAudioResult[] = [];
      for (const s of updatedScenes) {
        const entry = nextSceneAudioIds[s.id];
        if (!entry) continue;
        const p = getSafeAudioPath(entry.fittedId);
        if (!p) continue;
        try {
          sceneBuffers.set(s.id, await fs.readFile(p));
          sceneAudios.push({
            sceneId: s.id,
            audioUrl: `/api/audio/${entry.fittedId}.wav`,
            durationSec: entry.durationSec,
            rawDurationSec: entry.rawDurationSec,
            timeStretched: entry.timeStretched,
            speakerRole: entry.speakerRole,
            voiceUsed: entry.voiceUsed,
          });
        } catch {
          // Skip missing clip
        }
      }

      const masterWav = await assembleSyncedMaster(
        updatedScenes,
        sceneBuffers,
        meta.targetDurationSec,
      );
      const masterId = await saveAudioFile(masterWav);
      const masterDur = parseWavDurationSec(new Uint8Array(masterWav));
      const rawTotal = sceneAudios.reduce((sum, s) => sum + s.rawDurationSec, 0);
      const anyStretched = sceneAudios.some((s) => s.timeStretched);
      const peaks = extractWaveformPeaks(new Uint8Array(masterWav), 112);
      const createdAt = new Date().toISOString();

      const result: VoiceoverResult = {
        id: masterId,
        projectId: meta.projectId,
        mode: 'scene-synced',
        voice: meta.voice,
        language: meta.language,
        presetId: meta.presetId,
        ttsModel: lockedModel,
        audioUrl: `/api/audio/${masterId}.wav`,
        durationSec: masterDur || meta.targetDurationSec,
        rawDurationSec: Math.round(rawTotal * 100) / 100,
        targetDurationSec: meta.targetDurationSec,
        timeStretched: anyStretched,
        peaks,
        sceneAudios,
        createdAt,
      };

      await registerTake({
        ...meta,
        id: masterId,
        scenes: updatedScenes,
        sceneAudioIds: nextSceneAudioIds,
        result,
        createdAt,
      });

      const proj = getProject(meta.projectId);
      let updatedProject: StudioProject | null = null;
      if (proj) {
        updatedProject = {
          ...proj,
          scenes: updatedScenes,
          activeTakeId: masterId,
          status: 'voiced',
          version: proj.version + 1,
          updatedAt: createdAt,
        };
        await saveProject(updatedProject);
      }

      await updateJob(job.id, {
        status: 'completed',
        progress: 100,
        message: `Updated scene ${sceneIndex + 1}.`,
        resultId: masterId,
      });

      res.json({ take: result, project: updatedProject });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      await updateJob(job.id, {
        status: 'failed',
        progress: 100,
        message: 'Scene redo failed.',
        error: message,
      });
      res.status(status).json({ error: message });
    }
  });

  // Download persisted export output
  app.get('/api/exports/:id/download', readLimiter, async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!isValidUuid(id)) {
      res.status(400).json({ error: 'Invalid export identifier.' });
      return;
    }
    const record = getExportRecord(id);
    if (!record) {
      res.status(404).json({ error: 'Export record not found.' });
      return;
    }
    const filePath = getSafeExportPath(record.storedFilename);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid export path.' });
      return;
    }
    try {
      await fs.access(filePath);
      const safeName = sanitizeHeaderFilename(record.filename);
      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.sendFile(filePath);
    } catch {
      res.status(404).json({ error: 'Export file is no longer available on disk.' });
    }
  });

  app.delete('/api/exports/:id', readLimiter, async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!isValidUuid(id)) {
      res.status(400).json({ error: 'Invalid export identifier.' });
      return;
    }
    const ok = await deleteExportRecord(id);
    if (!ok) {
      res.status(404).json({ error: 'Export record not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Export 1: Audio Only (.wav) — persisted record + binary download URL
  app.post('/api/voiceover/export-wav', exportLimiter, async (req: Request, res: Response) => {
    if (!ffmpegAvailable) {
      res.status(503).json({ error: 'FFmpeg is unavailable on the server.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const audioId = typeof body.audioId === 'string' ? body.audioId : '';
    const videoId = typeof body.videoId === 'string' && isValidProjectId(body.videoId) ? body.videoId : '';
    const safeAudioPath = getSafeAudioPath(audioId);
    const resolvedVideo = videoId ? resolveProjectVideo(videoId) : null;
    const project = resolvedVideo?.project ?? (videoId ? getProject(videoId) : null);
    if (!safeAudioPath) {
      res.status(400).json({ error: 'Invalid audio take ID.' });
      return;
    }
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const mix = clampMixSettings(
      (body.mix ?? {}) as Record<string, unknown>,
      project.durationSec,
    );
    const trimDur = Math.max(0.5, mix.trimEndSec - mix.trimStartSec);

    try {
      await fs.access(safeAudioPath);
    } catch {
      res.status(404).json({ error: 'Voiceover audio file not found.' });
      return;
    }

    const job = await createJob(project.id, 'export', 'Rendering Audio Only WAV…');
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vedansh-wav-'));
    const outPath = path.join(tmpDir, 'export.wav');
    try {
      const voFilter = buildVoOffsetFilter(mix.voOffsetSec, mix.voVolume, trimDur);
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', safeAudioPath, '-af', voFilter, '-ar', '44100', '-ac', '1', '-c:a', 'pcm_s16le', outPath],
        { timeout: 30000 },
      );
      const wavBuf = await fs.readFile(outPath);
      const filename = `${slugifyFilename(project.title)}-audio-only.wav`;
      const exportRecord = await saveExportRecord(
        {
          projectId: project.id,
          projectTitle: project.title,
          kind: 'audio',
          filename,
          mimeType: 'audio/wav',
          sizeBytes: wavBuf.byteLength,
          durationSec: Math.round(trimDur * 100) / 100,
          mix,
          audioId,
          language: project.language,
        },
        wavBuf,
        'wav',
      );
      await updateJob(job.id, {
        status: 'completed',
        progress: 100,
        message: 'WAV audio export ready.',
        resultId: exportRecord.id,
      });
      res.json({ exportRecord, project: getProject(project.id) });
    } catch (err) {
      const message = scrubSensitiveText(err instanceof Error ? err.message : 'WAV export failed.');
      await updateJob(job.id, { status: 'failed', progress: 100, message: 'WAV export failed.', error: message });
      res.status(500).json({ error: message });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // Export 2: Video Only (.mp4) — muted, trimmed, preserves resolution & aspect ratio
  app.post('/api/video/export-silent', exportLimiter, async (req: Request, res: Response) => {
    if (!ffmpegAvailable) {
      res.status(503).json({ error: 'FFmpeg is unavailable on the server.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const videoId = typeof body.videoId === 'string' && isValidProjectId(body.videoId) ? body.videoId : '';
    const resolvedVideo = videoId ? resolveProjectVideo(videoId) : null;
    if (!resolvedVideo) {
      res.status(404).json({ error: 'Source video not found.' });
      return;
    }

    const mix = clampMixSettings(
      (body.mix ?? {}) as Record<string, unknown>,
      resolvedVideo.project.durationSec,
    );
    const trimDur = Math.max(0.5, mix.trimEndSec - mix.trimStartSec);
    const isTrimmed =
      mix.trimStartSec > 0.05 || mix.trimEndSec < resolvedVideo.project.durationSec - 0.05;

    const job = await createJob(resolvedVideo.project.id, 'export', 'Rendering silent Video Only MP4…');
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vedansh-silent-'));
    const outPath = path.join(tmpDir, 'export.mp4');

    try {
      const args = isTrimmed || resolvedVideo.mimeType === 'video/webm'
        ? [
            '-y',
            ...(isTrimmed ? ['-ss', mix.trimStartSec.toFixed(3)] : []),
            '-i',
            resolvedVideo.path,
            '-t',
            trimDur.toFixed(3),
            '-an',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            outPath,
          ]
        : ['-y', '-i', resolvedVideo.path, '-an', '-c:v', 'copy', '-movflags', '+faststart', outPath];

      await execFileAsync('ffmpeg', args, { timeout: 60000 });
      const mp4Buf = await fs.readFile(outPath);
      const filename = `${slugifyFilename(resolvedVideo.project.title)}-video-only.mp4`;
      const exportRecord = await saveExportRecord(
        {
          projectId: resolvedVideo.project.id,
          projectTitle: resolvedVideo.project.title,
          kind: 'video',
          filename,
          mimeType: 'video/mp4',
          sizeBytes: mp4Buf.byteLength,
          durationSec: Math.round(trimDur * 100) / 100,
          mix,
        },
        mp4Buf,
        'mp4',
      );
      await updateJob(job.id, {
        status: 'completed',
        progress: 100,
        message: 'Video-only MP4 ready.',
        resultId: exportRecord.id,
      });
      res.json({ exportRecord, project: getProject(resolvedVideo.project.id) });
    } catch (err) {
      const message = scrubSensitiveText(err instanceof Error ? err.message : 'Video export failed.');
      await updateJob(job.id, { status: 'failed', progress: 100, message: 'Video export failed.', error: message });
      res.status(500).json({ error: message });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // Export 3: Merged Video + Edited Audio (.mp4)
  app.post('/api/voiceover/export-mp4', exportLimiter, async (req: Request, res: Response) => {
    if (!ffmpegAvailable) {
      res.status(503).json({ error: 'FFmpeg is unavailable on the server for MP4 export.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const audioId = typeof body.audioId === 'string' ? body.audioId : '';
    const videoId = typeof body.videoId === 'string' && isValidProjectId(body.videoId) ? body.videoId : '';
    const safeAudioPath = getSafeAudioPath(audioId);
    const resolvedVideo = videoId ? resolveProjectVideo(videoId) : null;

    if (!safeAudioPath) {
      res.status(400).json({ error: 'Invalid audio take ID.' });
      return;
    }
    if (!resolvedVideo) {
      res.status(404).json({ error: 'Source video not found.' });
      return;
    }

    try {
      await fs.access(safeAudioPath);
      await fs.access(resolvedVideo.path);
    } catch {
      res.status(404).json({ error: 'Source video or voiceover audio could not be found.' });
      return;
    }

    const mix = clampMixSettings(
      (body.mix ?? {}) as Record<string, unknown>,
      resolvedVideo.project.durationSec,
    );
    const trimDur = Math.max(0.5, mix.trimEndSec - mix.trimStartSec);
    const isTrimmed =
      mix.trimStartSec > 0.05 || mix.trimEndSec < resolvedVideo.project.durationSec - 0.05;
    const shouldMixOriginal = resolvedVideo.project.hasAudio && mix.sfxVolume > 0.005;

    const job = await createJob(resolvedVideo.project.id, 'export', 'Rendering Video + Audio MP4…');
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vedansh-mp4-'));
    const outPath = path.join(tmpDir, 'export.mp4');

    const includeSubtitles = body.includeSubtitles === true;
    const cues = includeSubtitles
      ? Array.isArray(body.subtitleCues)
        ? sanitizeSubtitleCues(body.subtitleCues)
        : resolvedVideo.project.subtitles && resolvedVideo.project.subtitles.length > 0
        ? resolvedVideo.project.subtitles
        : cuesFromScenes(resolvedVideo.project.scenes)
      : [];

    try {
      const voFilter = buildVoOffsetFilter(mix.voOffsetSec, mix.voVolume, trimDur);
      const videoCodecArgs =
        isTrimmed || resolvedVideo.mimeType === 'video/webm'
          ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p']
          : ['-c:v', 'copy'];

      const args: string[] = [
        '-y',
        ...(isTrimmed ? ['-ss', mix.trimStartSec.toFixed(3)] : []),
        '-i',
        resolvedVideo.path,
        '-i',
        safeAudioPath,
      ];

      let srtPath: string | null = null;
      if (includeSubtitles && cues.length > 0) {
        srtPath = path.join(tmpDir, 'subs.srt');
        await fs.writeFile(srtPath, serializeSrt(cues), 'utf8');
        args.push('-i', srtPath);
      }

      if (!shouldMixOriginal) {
        args.push(
          '-filter_complex',
          `[1:a]${voFilter},alimiter=limit=0.95[aout]`,
          '-map',
          '0:v:0',
          '-map',
          '[aout]',
        );
      } else {
        args.push(
          '-filter_complex',
          `[0:a]volume=${mix.sfxVolume.toFixed(3)}[sfx];[1:a]${voFilter}[vo];[sfx][vo]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`,
          '-map',
          '0:v:0',
          '-map',
          '[aout]',
        );
      }

      if (srtPath) {
        args.push('-map', '2:0', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=eng');
      }

      args.push(
        ...videoCodecArgs,
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '44100',
        '-t',
        trimDur.toFixed(3),
        '-movflags',
        '+faststart',
        outPath,
      );

      await execFileAsync('ffmpeg', args, { timeout: 60000 });
      const mp4Buf = await fs.readFile(outPath);
      const filename = `${slugifyFilename(resolvedVideo.project.title)}-with-voiceover.mp4`;
      const exportRecord = await saveExportRecord(
        {
          projectId: resolvedVideo.project.id,
          projectTitle: resolvedVideo.project.title,
          kind: 'merged',
          filename,
          mimeType: 'video/mp4',
          sizeBytes: mp4Buf.byteLength,
          durationSec: Math.round(trimDur * 100) / 100,
          mix,
          audioId,
        },
        mp4Buf,
        'mp4',
      );
      await updateJob(job.id, {
        status: 'completed',
        progress: 100,
        message: 'Merged MP4 export ready.',
        resultId: exportRecord.id,
      });
      res.json({ exportRecord, project: getProject(resolvedVideo.project.id) });
    } catch (err) {
      const message = scrubSensitiveText(err instanceof Error ? err.message : 'MP4 export failed.');
      await updateJob(job.id, { status: 'failed', progress: 100, message: 'MP4 export failed.', error: message });
      res.status(500).json({ error: message });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  app.get('/api/jobs', readLimiter, (req: Request, res: Response) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    res.json({ jobs: listJobs(projectId) });
  });

  app.get('/api/settings', readLimiter, (_req: Request, res: Response) => {
    res.json({ settings: getSettings() });
  });

  app.put('/api/settings', readLimiter, async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Partial<AppSettings> = {};
    if (typeof body.defaultLanguage === 'string' && isValidLanguageCode(body.defaultLanguage)) {
      patch.defaultLanguage = body.defaultLanguage as ScriptLanguage;
    }
    if (typeof body.defaultVoice === 'string' && isValidVoiceId(body.defaultVoice)) {
      patch.defaultVoice = body.defaultVoice as VoiceId;
    }
    if (typeof body.defaultTtsModel === 'string' && isValidTtsModelId(body.defaultTtsModel)) {
      patch.defaultTtsModel = body.defaultTtsModel as TtsModelId;
    }
    if (typeof body.defaultPresetId === 'string' && PRESET_MAP.has(body.defaultPresetId)) {
      patch.defaultPresetId = body.defaultPresetId;
    }
    if (typeof body.defaultMode === 'string' && ALLOWED_MODES.has(body.defaultMode as NarrationMode)) {
      patch.defaultMode = body.defaultMode as NarrationMode;
    }
    if (body.defaultDelivery && typeof body.defaultDelivery === 'object') {
      patch.defaultDelivery = clampDeliveryControls(body.defaultDelivery as Partial<DeliveryControls>);
    }
    if (Array.isArray(body.favoriteVoices)) {
      patch.favoriteVoices = body.favoriteVoices
        .filter((v): v is VoiceId => typeof v === 'string' && isValidVoiceId(v))
        .slice(0, 30);
    }
    if (typeof body.defaultUseDevanagari === 'boolean') {
      patch.defaultUseDevanagari = body.defaultUseDevanagari;
    }
    if (typeof body.defaultAutoFit === 'boolean') {
      patch.defaultAutoFit = body.defaultAutoFit;
    }
    if (typeof body.defaultShowCaptions === 'boolean') {
      patch.defaultShowCaptions = body.defaultShowCaptions;
    }
    if (
      typeof body.defaultExportFormat === 'string' &&
      ALLOWED_EXPORT_FORMATS.has(body.defaultExportFormat as 'merged' | 'audio' | 'video')
    ) {
      patch.defaultExportFormat = body.defaultExportFormat as 'merged' | 'audio' | 'video';
    }
    if (typeof body.reducedMotion === 'boolean') {
      patch.reducedMotion = body.reducedMotion;
    }
    const settings = await updateSettings(patch);
    res.json({ settings });
  });

  // Fallback 404 for unknown API routes
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vedansh AI Studio running on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', scrubSensitiveText(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
