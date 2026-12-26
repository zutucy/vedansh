/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import {
  DEFAULT_DELIVERY_CONTROLS,
  GEMINI_VOICE_LIBRARY,
  NARRATION_LANGUAGES,
  NARRATION_STYLE_PRESETS,
  SPEAKER_ROLES,
  TTS_MODELS,
  clampDeliveryControls,
} from './narration.ts';
import type {
  DeliveryControls,
  GeminiVoiceId,
  NarrationLanguageCode,
  NarrationStylePreset,
  PronunciationEntry,
  SpeakerRoleId,
  TtsModelId,
} from './narration.ts';
import type { SubtitleCue } from './subtitles.ts';

export * from './narration.ts';
export * from './subtitles.ts';

export const DEFAULT_VIDEO_ID = 'default-emu-war';
export const VIDEO_URL = '/assets/aistudio/emu-war-reel_ae403900.mp4';
export const VIDEO_DURATION_SEC = 27.0;
export const DEFAULT_WORDS_PER_SECOND = 2.45;
export const MAX_UPLOAD_BYTES = 80 * 1024 * 1024; // 80 MB
export const MAX_AUDIO_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_VIDEO_DURATION_SEC = 180; // 3 min
export const MAX_AUDIO_DURATION_SEC = 600; // 10 min
export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm', '.mkv', '.m4v'];
export const ALLOWED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.flac'];

export type MediaKind = 'video' | 'audio-only' | 'combined';
export type NarrationMode = 'single-take' | 'scene-synced';
export type ScriptLanguage = NarrationLanguageCode;
export type VoiceId = GeminiVoiceId;
export type ProjectStatus = 'draft' | 'analyzing' | 'script-ready' | 'voiced' | 'exported' | 'error';
export type ExportKind = 'merged' | 'audio' | 'video' | 'srt' | 'vtt';
export type JobKind = 'analyze' | 'voiceover' | 'regenerate-scene' | 'export' | 'translate';
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'interrupted';

export interface VoiceOption {
  id: VoiceId;
  label: string;
  gender?: string;
  character: string;
  pitchNote: string;
}

export type DeliveryPreset = NarrationStylePreset;

export interface ScriptScene {
  id: string;
  index: number;
  label: string;
  startSec: number;
  endSec: number;
  onScreenText: string;
  displayText: string;
  ttsText: string;
  direction: string;
  accentHex: string;
  speakerRole?: SpeakerRoleId;
}

export interface ScriptLanguageVersion {
  language: ScriptLanguage;
  label: string;
  scenes: ScriptScene[];
  updatedAt: string;
}

export interface VideoProject {
  id: string;
  title: string;
  summary: string;
  videoUrl: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  isDefault: boolean;
  cutPoints: number[];
  thumbnailDataUrl?: string;
  createdAt: string;
}

export interface MixSettings {
  voVolume: number; // 0..1.5 (1.0 = 100%)
  sfxVolume: number; // 0..1.0 (0 = clean narration only)
  voOffsetSec: number; // -1.0..+3.0
  trimStartSec: number; // 0..durationSec
  trimEndSec: number; // trimStartSec+0.5..durationSec
}

export interface SceneAudioResult {
  sceneId: string;
  audioUrl: string;
  durationSec: number;
  rawDurationSec: number;
  timeStretched: boolean;
  speakerRole?: SpeakerRoleId;
  voiceUsed?: VoiceId;
}

export interface VoiceoverResult {
  id: string;
  projectId?: string;
  mode: NarrationMode;
  voice: VoiceId;
  language: ScriptLanguage;
  presetId: string;
  ttsModel?: TtsModelId;
  audioUrl: string;
  durationSec: number;
  rawDurationSec: number;
  targetDurationSec: number;
  timeStretched: boolean;
  peaks: number[];
  sceneAudios?: SceneAudioResult[];
  isUploaded?: boolean;
  createdAt: string;
}

export interface ExportRecord {
  id: string;
  projectId: string;
  projectTitle: string;
  kind: ExportKind;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  downloadUrl: string;
  mix: MixSettings;
  audioId?: string;
  language?: ScriptLanguage;
  createdAt: string;
}

export interface JobRecord {
  id: string;
  projectId: string;
  kind: JobKind;
  status: JobStatus;
  progress: number;
  message: string;
  error?: string;
  resultId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudioProject extends VideoProject {
  mediaKind?: MediaKind;
  uploadedAudioUrl?: string;
  topicHint: string;
  scenes: ScriptScene[];
  languageVersions?: Record<string, ScriptLanguageVersion>;
  sourceLanguage?: ScriptLanguage;
  mix: MixSettings;
  voice: VoiceId;
  ttsModel?: TtsModelId;
  presetId: string;
  language: ScriptLanguage;
  mode: NarrationMode;
  delivery?: DeliveryControls;
  glossary?: PronunciationEntry[];
  speakerVoices?: Partial<Record<SpeakerRoleId, VoiceId>>;
  subtitles?: SubtitleCue[];
  useDevanagariForTts: boolean;
  autoFitToTarget: boolean;
  customNotes: string;
  activeTakeId: string | null;
  status: ProjectStatus;
  version: number;
  updatedAt: string;
}

export interface AppSettings {
  defaultLanguage: ScriptLanguage;
  defaultVoice: VoiceId;
  defaultTtsModel: TtsModelId;
  defaultPresetId: string;
  defaultMode: NarrationMode;
  defaultDelivery: DeliveryControls;
  favoriteVoices: VoiceId[];
  defaultUseDevanagari: boolean;
  defaultAutoFit: boolean;
  defaultShowCaptions: boolean;
  defaultExportFormat: 'merged' | 'audio' | 'video';
  reducedMotion: boolean;
  updatedAt: string;
}

export interface HistoryEntry {
  projectId: string;
  title: string;
  summary: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  isDefault: boolean;
  videoUrl: string;
  thumbnailDataUrl?: string;
  scenes: ScriptScene[];
  mix: MixSettings;
  voice: VoiceId;
  presetId: string;
  language: ScriptLanguage;
  mode: NarrationMode;
  lastAudioTake?: VoiceoverResult | null;
  updatedAt: string;
}

export const DEFAULT_SPEAKER_VOICES: Record<SpeakerRoleId, VoiceId> = {
  'main-narrator': 'Charon',
  'second-narrator': 'Kore',
  'historical-character': 'Algenib',
  interviewer: 'Puck',
  'guest-speaker': 'Sulafat',
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  defaultLanguage: 'hinglish',
  defaultVoice: 'Charon',
  defaultTtsModel: 'gemini-3.8-flash-lite-tts',
  defaultPresetId: 'creator-doc',
  defaultMode: 'single-take',
  defaultDelivery: { ...DEFAULT_DELIVERY_CONTROLS },
  favoriteVoices: ['Charon', 'Kore', 'Puck'],
  defaultUseDevanagari: true,
  defaultAutoFit: true,
  defaultShowCaptions: true,
  defaultExportFormat: 'merged',
  reducedMotion: false,
  updatedAt: '2026-12-25T00:00:00.000Z',
};

export const SCENE_ACCENT_PALETTE = [
  '#e06834',
  '#8c9ea8',
  '#c8bba8',
  '#7fa3b0',
  '#9e8b76',
  '#c8bba8',
  '#e06834',
];

// Kept for backwards compatibility with any modules referencing VOICE_OPTIONS
export const VOICE_OPTIONS: VoiceOption[] = GEMINI_VOICE_LIBRARY.map((v) => ({
  id: v.id,
  label: v.name,
  character: v.shortLabel,
  pitchNote: v.trait,
}));

export const DELIVERY_PRESETS: DeliveryPreset[] = NARRATION_STYLE_PRESETS;

// Re-export helpers so callers can import from either file
export { NARRATION_LANGUAGES, SPEAKER_ROLES, TTS_MODELS, clampDeliveryControls };

export const DEFAULT_SCENES: ScriptScene[] = [
  {
    id: 'scene-1',
    index: 1,
    label: 'Opening Hook',
    startSec: 0.0,
    endSec: 3.55,
    onScreenText: '1932 · EK DESH KI FAUJ · PAKSHIYON SE HAAR GAYI',
    displayText: '1932 mein, ek fauj pakshiyon se haar gayi.',
    ttsText: 'उन्नीस सौ बत्तीस में, एक फ़ौज पक्षियों से हार गई।',
    direction: 'Slight curiosity, warm conversational hook.',
    accentHex: '#e06834',
  },
  {
    id: 'scene-2',
    index: 2,
    label: 'The Crisis',
    startSec: 3.55,
    endSec: 7.55,
    onScreenText: 'AUSTRALIA · 20,000 EMU · gehu ke khet kha gaye',
    displayText: 'Australia mein 20,000 emu, khet kha gaye.',
    ttsText: 'Australia में बीस हज़ार emu, खेत खा गए।',
    direction: 'Clear factual buildup with natural Indian English on Australia and emu.',
    accentHex: '#8c9ea8',
  },
  {
    id: 'scene-3',
    index: 3,
    label: 'Military Response',
    startSec: 7.55,
    endSec: 11.55,
    onScreenText: 'SARKAR KA JAWAB · 3 SAINIK · 2 MACHINE GUN · 10,000 GOLIYAN',
    displayText: 'Bheje 3 sainik, 2 machine gun, das hazaar goliyan.',
    ttsText: 'भेजे तीन सैनिक, दो machine gun, और दस हज़ार गोलियां।',
    direction: 'Steady list rhythm, light emphasis on numbers.',
    accentHex: '#c8bba8',
  },
  {
    id: 'scene-4',
    index: 4,
    label: 'Unexpected Turn',
    startSec: 11.55,
    endSec: 15.55,
    onScreenText: 'PAR EMU PLAN KE HISAAB SE NAHI BHAGE · chhote jhund · bandook JAM',
    displayText: 'Par emu bikhar gaye, aur bandook jam.',
    ttsText: 'पर emu बिखर गए, और बंदूक jam हो गई।',
    direction: 'Subtle suspense, understated landing on jam ho gayi.',
    accentHex: '#7fa3b0',
  },
  {
    id: 'scene-5',
    index: 5,
    label: 'Retreat & Round 2',
    startSec: 15.55,
    endSec: 19.55,
    onScreenText: 'EK HAFTE ME FAUJ WAPAS · Kisaano ne phir bulaya · ROUND 2',
    displayText: 'Ek hafte mein fauj lauti. Phir… Round 2.',
    ttsText: 'एक हफ़्ते में फ़ौज लौटी। फिर आया Round 2।',
    direction: 'Clean sentence break, slight intrigue before Round 2.',
    accentHex: '#9e8b76',
  },
  {
    id: 'scene-6',
    index: 6,
    label: 'Final Tally',
    startSec: 19.55,
    endSec: 23.55,
    onScreenText: 'FAUJ KA AAKHRI HISAAB · 9,860 goliyan · 986 emu · 1 emu = 10 goli',
    displayText: '9,860 goliyan, 986 emu. Ek emu, das goli.',
    ttsText: '9,860 गोलियां, और 986 emu। यानी एक emu, दस गोली।',
    direction: 'Crisp pronunciation of numbers, brief beat before das goli.',
    accentHex: '#c8bba8',
  },
  {
    id: 'scene-7',
    index: 7,
    label: 'The Ending',
    startSec: 23.55,
    endSec: 27.0,
    onScreenText: 'JEET KISKI? · Emu aaj bhi wahin hain.',
    displayText: 'Jeet kiski? Emu aaj bhi wahin hain.',
    ttsText: 'जीत किसकी? Emu आज भी वहीं हैं।',
    direction: 'Reflective, quiet irony, unhurried closing beat.',
    accentHex: '#e06834',
  },
];

export const DEFAULT_VIDEO_PROJECT: VideoProject = {
  id: DEFAULT_VIDEO_ID,
  title: '1932 Emu War',
  summary: 'Seven-cut vertical documentary reel explaining how 3 soldiers fought 20,000 emus in 1932.',
  videoUrl: VIDEO_URL,
  durationSec: VIDEO_DURATION_SEC,
  width: 1080,
  height: 1920,
  fps: 30,
  hasAudio: true,
  isDefault: true,
  cutPoints: [3.55, 7.55, 11.55, 15.55, 19.55, 23.55],
  createdAt: '2026-12-25T00:00:00.000Z',
};

export function createDefaultStudioProject(settings: Partial<AppSettings> = {}): StudioProject {
  const now = new Date().toISOString();
  const baseLang = settings.defaultLanguage ?? 'hinglish';
  const scenes = DEFAULT_SCENES.map((s) => ({ ...s, speakerRole: 'main-narrator' as const }));
  return {
    ...DEFAULT_VIDEO_PROJECT,
    mediaKind: 'video',
    topicHint: '1932 Australia Great Emu War historical reel',
    scenes,
    sourceLanguage: 'hinglish',
    languageVersions: {
      hinglish: {
        language: 'hinglish',
        label: 'Hinglish (Original)',
        scenes,
        updatedAt: now,
      },
    },
    mix: createDefaultMix(DEFAULT_VIDEO_PROJECT.durationSec),
    voice: settings.defaultVoice ?? 'Charon',
    ttsModel: settings.defaultTtsModel ?? 'gemini-3.8-flash-lite-tts',
    presetId: settings.defaultPresetId ?? 'creator-doc',
    language: baseLang,
    mode: settings.defaultMode ?? 'single-take',
    delivery: clampDeliveryControls(settings.defaultDelivery),
    glossary: [],
    speakerVoices: { ...DEFAULT_SPEAKER_VOICES, 'main-narrator': settings.defaultVoice ?? 'Charon' },
    useDevanagariForTts: settings.defaultUseDevanagari ?? true,
    autoFitToTarget: settings.defaultAutoFit ?? true,
    customNotes: '',
    activeTakeId: null,
    status: 'script-ready',
    version: 1,
    updatedAt: now,
  };
}

export function createDefaultMix(durationSec: number): MixSettings {
  const safeDur = Math.max(1, Number.isFinite(durationSec) ? durationSec : VIDEO_DURATION_SEC);
  return {
    voVolume: 1.0,
    sfxVolume: 0,
    voOffsetSec: 0,
    trimStartSec: 0,
    trimEndSec: Math.round(safeDur * 100) / 100,
  };
}

export function clampMixSettings(
  input: Partial<MixSettings>,
  videoDurationSec: number,
): MixSettings {
  const safeDur = Math.max(1, Number.isFinite(videoDurationSec) ? videoDurationSec : VIDEO_DURATION_SEC);
  const voVolume = Number.isFinite(Number(input.voVolume))
    ? Math.max(0, Math.min(1.5, Math.round(Number(input.voVolume) * 100) / 100))
    : 1.0;
  const sfxVolume = Number.isFinite(Number(input.sfxVolume))
    ? Math.max(0, Math.min(1.0, Math.round(Number(input.sfxVolume) * 100) / 100))
    : 0;
  const voOffsetSec = Number.isFinite(Number(input.voOffsetSec))
    ? Math.max(-1.0, Math.min(3.0, Math.round(Number(input.voOffsetSec) * 100) / 100))
    : 0;
  const rawStart = Number.isFinite(Number(input.trimStartSec)) ? Number(input.trimStartSec) : 0;
  const trimStartSec = Math.max(0, Math.min(safeDur - 0.5, Math.round(rawStart * 100) / 100));
  const rawEnd = Number.isFinite(Number(input.trimEndSec)) ? Number(input.trimEndSec) : safeDur;
  const trimEndSec = Math.max(
    trimStartSec + 0.5,
    Math.min(safeDur, Math.round(rawEnd * 100) / 100),
  );
  return { voVolume, sfxVolume, voOffsetSec, trimStartSec, trimEndSec };
}

export function validateVideoUploadMeta(
  filename: string,
  sizeBytes: number,
): { ok: boolean; error?: string; ext?: string } {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: 'Selected video file appears empty.' };
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) {
    return { ok: false, error: 'Video exceeds the 80 MB limit. Please compress or trim it first.' };
  }
  const lower = filename.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';
  if (!ALLOWED_VIDEO_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      error: 'Unsupported format. Please choose an MP4, MOV, WebM, M4V, or MKV video.',
    };
  }
  return { ok: true, ext };
}

export function validateAudioUploadMeta(
  filename: string,
  sizeBytes: number,
): { ok: boolean; error?: string; ext?: string } {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: 'Selected audio file appears empty.' };
  }
  if (sizeBytes > MAX_AUDIO_UPLOAD_BYTES) {
    return { ok: false, error: 'Audio file exceeds the 50 MB limit.' };
  }
  const lower = filename.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : '';
  if (!ALLOWED_AUDIO_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      error: 'Unsupported audio format. Please choose MP3, WAV, M4A, OGG, WebM, or FLAC.',
    };
  }
  return { ok: true, ext };
}

/**
 * Turns detected cut timestamps into clean contiguous scene windows bounded to max 8 scenes.
 */
export function buildScenesFromCutPoints(
  rawCuts: number[],
  durationSec: number,
  maxScenes = 8,
): Array<{ startSec: number; endSec: number }> {
  const safeDur = Math.max(1, Number.isFinite(durationSec) ? durationSec : 10);
  const minGap = Math.max(1.5, safeDur / (maxScenes + 1));

  const sorted = rawCuts
    .filter((t) => Number.isFinite(t) && t > 1.2 && t < safeDur - 1.2)
    .sort((a, b) => a - b);

  const merged: number[] = [];
  for (const t of sorted) {
    if (merged.length === 0 || t - merged[merged.length - 1] >= minGap) {
      merged.push(Math.round(t * 100) / 100);
    }
  }

  let selectedCuts = merged;
  if (selectedCuts.length > maxScenes - 1) {
    const step = selectedCuts.length / (maxScenes - 1);
    const sampled: number[] = [];
    for (let i = 0; i < maxScenes - 1; i++) {
      sampled.push(selectedCuts[Math.floor(i * step)]);
    }
    selectedCuts = sampled;
  }

  if (selectedCuts.length === 0) {
    const desiredCount = Math.max(2, Math.min(maxScenes, Math.round(safeDur / 4.2)));
    const segmentDur = safeDur / desiredCount;
    for (let i = 1; i < desiredCount; i++) {
      selectedCuts.push(Math.round(i * segmentDur * 100) / 100);
    }
  }

  const boundaries = [0, ...selectedCuts, Math.round(safeDur * 100) / 100];
  const windows: Array<{ startSec: number; endSec: number }> = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    if (boundaries[i + 1] > boundaries[i] + 0.3) {
      windows.push({ startSec: boundaries[i], endSec: boundaries[i + 1] });
    }
  }
  return windows;
}

export function normalizeAiScenes(
  rawScenes: unknown,
  cutWindows: Array<{ startSec: number; endSec: number }>,
): ScriptScene[] {
  const list = Array.isArray(rawScenes) ? rawScenes : [];
  return cutWindows.map((win, idx) => {
    const item = (list[idx] ?? {}) as Record<string, unknown>;
    const label =
      typeof item.label === 'string' && item.label.trim()
        ? item.label.trim().slice(0, 48)
        : `Scene ${idx + 1}`;
    const onScreenText =
      typeof item.onScreenText === 'string' && item.onScreenText.trim()
        ? item.onScreenText.trim().slice(0, 120)
        : 'Visual segment';
    const displayText =
      typeof item.displayText === 'string' && item.displayText.trim()
        ? item.displayText.trim().slice(0, 320)
        : '';
    const ttsText =
      typeof item.ttsText === 'string' && item.ttsText.trim()
        ? item.ttsText.trim().slice(0, 320)
        : displayText;
    const direction =
      typeof item.direction === 'string' && item.direction.trim()
        ? item.direction.trim().slice(0, 180)
        : 'Warm conversational storytelling with a natural pause.';
    return {
      id: `scene-${idx + 1}`,
      index: idx + 1,
      label,
      startSec: win.startSec,
      endSec: win.endSec,
      onScreenText,
      displayText: displayText || ttsText || `Scene ${idx + 1} narration.`,
      ttsText: ttsText || displayText || `Scene ${idx + 1} narration.`,
      direction,
      accentHex: SCENE_ACCENT_PALETTE[idx % SCENE_ACCENT_PALETTE.length],
    };
  });
}

/**
 * Splits a scene in half to add a new editable scene while preserving contiguous timing.
 */
export function addSceneAfter(
  scenes: ScriptScene[],
  afterIndex: number,
  durationSec: number,
): ScriptScene[] {
  if (scenes.length >= 12) return scenes;
  if (scenes.length === 0) {
    return [
      {
        id: 'scene-1',
        index: 1,
        label: 'Opening Scene',
        startSec: 0,
        endSec: Math.max(1, Math.round(durationSec * 100) / 100),
        onScreenText: '',
        displayText: 'New narration line.',
        ttsText: 'नई लाइन।',
        direction: 'Warm conversational tone.',
        accentHex: SCENE_ACCENT_PALETTE[0],
      },
    ];
  }
  const safeIdx = Math.max(0, Math.min(scenes.length - 1, afterIndex));
  const target = scenes[safeIdx];
  const span = target.endSec - target.startSec;
  if (span < 1.2) return scenes;

  const midpoint = Math.round((target.startSec + span / 2) * 100) / 100;
  const uniqueNum = scenes.reduce((max, s) => {
    const m = /^scene-(\d+)$/.exec(s.id);
    return m ? Math.max(max, Number(m[1])) : max;
  }, scenes.length) + 1;

  const newScene: ScriptScene = {
    id: `scene-${uniqueNum}`,
    index: safeIdx + 2,
    label: `Scene ${safeIdx + 2}`,
    startSec: midpoint,
    endSec: target.endSec,
    onScreenText: '',
    displayText: 'Continue the narration here.',
    ttsText: 'यहां अपनी बात आगे बढ़ाएं।',
    direction: 'Smooth conversational transition.',
    accentHex: SCENE_ACCENT_PALETTE[(safeIdx + 1) % SCENE_ACCENT_PALETTE.length],
  };

  const next = [
    ...scenes.slice(0, safeIdx),
    { ...target, endSec: midpoint },
    newScene,
    ...scenes.slice(safeIdx + 1),
  ];

  return next.map((s, idx) => ({ ...s, index: idx + 1 }));
}

/**
 * Removes a scene and merges its time span smoothly into its neighbor.
 */
export function removeSceneById(scenes: ScriptScene[], sceneId: string): ScriptScene[] {
  if (scenes.length <= 1) return scenes;
  const idx = scenes.findIndex((s) => s.id === sceneId);
  if (idx === -1) return scenes;

  const target = scenes[idx];
  const next = scenes.filter((s) => s.id !== sceneId);
  if (idx > 0) {
    next[idx - 1] = { ...next[idx - 1], endSec: target.endSec };
  } else {
    next[0] = { ...next[0], startSec: target.startSec };
  }
  return next.map((s, i) => ({ ...s, index: i + 1 }));
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned
    .replace(/[….,?!:;—–()"'“”‘’।]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
}

export function countPauses(text: string): number {
  const ellipses = (text.match(/…|\.{3}/g) || []).length;
  const sentences = (text.match(/[.?!।]/g) || []).length;
  const commas = (text.match(/[,:;]/g) || []).length;
  return ellipses * 0.28 + sentences * 0.16 + commas * 0.08;
}

export function estimateSceneDuration(
  text: string,
  wordsPerSecond = DEFAULT_WORDS_PER_SECOND,
): number {
  const words = countWords(text);
  if (words === 0) return 0;
  const safeWps = Math.max(1.5, Math.min(4.5, wordsPerSecond));
  const raw = words / safeWps + countPauses(text);
  return Math.round(raw * 100) / 100;
}

export function computeTotalEstimatedDuration(
  scenes: ScriptScene[],
  wordsPerSecond = DEFAULT_WORDS_PER_SECOND,
): number {
  const total = scenes.reduce((sum, scene) => {
    const text = scene.displayText.trim() || scene.ttsText.trim();
    return sum + estimateSceneDuration(text, wordsPerSecond);
  }, 0);
  return Math.round(total * 100) / 100;
}

export function getSceneWindowSec(scene: ScriptScene): number {
  return Math.round((scene.endSec - scene.startSec) * 100) / 100;
}

export function getActiveSceneIndex(timeSec: number, scenes: ScriptScene[]): number {
  if (scenes.length === 0) return -1;
  const clamped = Math.max(0, timeSec);
  for (let i = 0; i < scenes.length; i++) {
    const isLast = i === scenes.length - 1;
    if (clamped >= scenes[i].startSec && (isLast || clamped < scenes[i].endSec)) {
      return i;
    }
  }
  return scenes.length - 1;
}

export function getPacingStatus(
  durationSec: number,
  targetSec = VIDEO_DURATION_SEC,
): 'tight' | 'ideal' | 'over' {
  if (durationSec > targetSec + 0.35) return 'over';
  if (durationSec >= targetSec - 4.0) return 'ideal';
  return 'tight';
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatCompactSec(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  return `${safe.toFixed(2)}s`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Recent';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function getProjectStatusLabel(status: ProjectStatus): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'analyzing':
      return 'Analyzing';
    case 'script-ready':
      return 'Script Ready';
    case 'voiced':
      return 'Voiced';
    case 'exported':
      return 'Exported';
    case 'error':
      return 'Needs Attention';
    default:
      return 'Draft';
  }
}

export function slugifyFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 44) || 'vedansh-project'
  );
}

export function buildSingleTakeStylePrompt(
  presetInstruction: string,
  customNotes = '',
  targetDurationSec = VIDEO_DURATION_SEC,
): string {
  const extra = customNotes.trim();
  const minDur = Math.max(2, targetDurationSec - 2.0).toFixed(1);
  const maxDur = Math.max(3, targetDurationSec - 0.5).toFixed(1);
  const timingRule = `Target total narration length: roughly ${minDur} to ${maxDur} seconds so it fits a ${targetDurationSec.toFixed(1)}-second video cleanly with gentle breathing room. Do not read stage directions, timestamps, or labels aloud.`;
  return extra
    ? `${presetInstruction} ${extra} ${timingRule}`
    : `${presetInstruction} ${timingRule}`;
}

export function buildFullScriptText(
  scenes: ScriptScene[],
  useDevanagari: boolean,
): string {
  return scenes
    .map((scene) => (useDevanagari ? scene.ttsText.trim() : scene.displayText.trim()))
    .filter(Boolean)
    .join(' ');
}

export function parseWavDurationSec(bytes: Uint8Array): number {
  if (bytes.byteLength < 44) return 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') return 0;

  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3],
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ' && offset + 20 <= bytes.byteLength) {
      byteRate = view.getUint32(offset + 16, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (byteRate <= 0 || dataSize <= 0) return 0;
  return Math.round((dataSize / byteRate) * 1000) / 1000;
}

export function extractWaveformPeaks(bytes: Uint8Array, bucketCount = 96): number[] {
  const safeBuckets = Math.max(8, Math.min(256, Math.floor(bucketCount)));
  if (bytes.byteLength < 44) return new Array(safeBuckets).fill(0.08);

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let dataStart = 44;
  let dataLength = Math.max(0, bytes.byteLength - 44);

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3],
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'data') {
      dataStart = offset + 8;
      dataLength = Math.min(chunkSize, bytes.byteLength - dataStart);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const totalSamples = Math.floor(dataLength / 2);
  if (totalSamples <= 0) return new Array(safeBuckets).fill(0.08);

  const samplesPerBucket = Math.max(1, Math.floor(totalSamples / safeBuckets));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;

  for (let b = 0; b < safeBuckets; b++) {
    const startSample = b * samplesPerBucket;
    const endSample = Math.min(totalSamples, startSample + samplesPerBucket);
    let peak = 0;
    const stride = Math.max(1, Math.floor((endSample - startSample) / 200));
    for (let s = startSample; s < endSample; s += stride) {
      const bytePos = dataStart + s * 2;
      if (bytePos + 2 > bytes.byteLength) break;
      const sample = Math.abs(view.getInt16(bytePos, true)) / 32768;
      if (sample > peak) peak = sample;
    }
    rawPeaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return rawPeaks.map((p) => {
    const normalized = p / maxPeak;
    return Math.round(Math.max(0.06, Math.min(1, normalized)) * 1000) / 1000;
  });
}
