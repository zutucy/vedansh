import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_APP_SETTINGS,
} from '../src/lib/voiceover.ts';
import type {
  AppSettings,
  DeliveryControls,
  ExportRecord,
  JobKind,
  JobRecord,
  JobStatus,
  NarrationMode,
  PronunciationEntry,
  ScriptLanguage,
  ScriptScene,
  SpeakerRoleId,
  StudioProject,
  TtsModelId,
  VoiceId,
  VoiceoverResult,
} from '../src/lib/voiceover.ts';
import { isValidUuid } from './security.ts';

const ROOT_DIR = process.cwd();
export const DATA_DIR = path.resolve(ROOT_DIR, 'data');
export const DB_FILE_PATH = path.resolve(DATA_DIR, 'studio.json');
export const VIDEOS_DIR = path.resolve(DATA_DIR, 'videos');
export const AUDIO_DIR = path.resolve(DATA_DIR, 'audio');
export const EXPORTS_DIR = path.resolve(DATA_DIR, 'exports');
export const PREVIEWS_DIR = path.resolve(DATA_DIR, 'previews');

const MAX_STORED_VIDEOS = 25;
const MAX_STORED_TAKES = 80;
const MAX_STORED_EXPORTS = 60;
const MAX_STORED_JOBS = 120;

export interface StoredTakeMeta {
  id: string;
  projectId: string;
  mode: NarrationMode;
  voice: VoiceId;
  language: ScriptLanguage;
  presetId: string;
  ttsModel?: TtsModelId;
  delivery?: DeliveryControls;
  glossary?: PronunciationEntry[];
  speakerVoices?: Partial<Record<SpeakerRoleId, VoiceId>>;
  customNotes: string;
  useDevanagari: boolean;
  autoFitToTarget: boolean;
  targetDurationSec: number;
  scenes: ScriptScene[];
  sceneAudioIds: Record<
    string,
    {
      rawId: string;
      fittedId: string;
      durationSec: number;
      rawDurationSec: number;
      timeStretched: boolean;
      speakerRole?: SpeakerRoleId;
      voiceUsed?: VoiceId;
    }
  >;
  result: VoiceoverResult;
  createdAt: string;
}

export interface StoredVideoFile {
  projectId: string;
  filename: string;
  mimeType: string;
  ext: string;
  sizeBytes: number;
}

export interface StoredExportFile extends ExportRecord {
  storedFilename: string;
}

interface StudioDatabase {
  version: number;
  projects: Record<string, StudioProject>;
  videoFiles: Record<string, StoredVideoFile>;
  takes: Record<string, StoredTakeMeta>;
  exports: Record<string, StoredExportFile>;
  jobs: Record<string, JobRecord>;
  settings: AppSettings;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
};

let db: StudioDatabase = {
  version: 1,
  projects: {},
  videoFiles: {},
  takes: {},
  exports: {},
  jobs: {},
  settings: { ...DEFAULT_APP_SETTINGS },
};

let persistChain: Promise<void> = Promise.resolve();

function createEmptyDb(): StudioDatabase {
  return {
    version: 1,
    projects: {},
    videoFiles: {},
    takes: {},
    exports: {},
    jobs: {},
    settings: { ...DEFAULT_APP_SETTINGS },
  };
}

export function getSafeAudioPath(id: string): string | null {
  if (!isValidUuid(id)) return null;
  const resolved = path.resolve(AUDIO_DIR, `${id}.wav`);
  if (!resolved.startsWith(AUDIO_DIR + path.sep)) return null;
  return resolved;
}

export function getSafeVideoPath(id: string, ext: string): string | null {
  if (!isValidUuid(id)) return null;
  const safeExt = ext in MIME_BY_EXT ? ext : '.mp4';
  const resolved = path.resolve(VIDEOS_DIR, `${id}${safeExt}`);
  if (!resolved.startsWith(VIDEOS_DIR + path.sep)) return null;
  return resolved;
}

export function getSafeExportPath(storedFilename: string): string | null {
  if (!/^[0-9a-f-]{36}\.(mp4|wav|srt|vtt)$/i.test(storedFilename)) return null;
  const resolved = path.resolve(EXPORTS_DIR, storedFilename);
  if (!resolved.startsWith(EXPORTS_DIR + path.sep)) return null;
  return resolved;
}

export function getSafePreviewPath(hashKey: string): string | null {
  if (!/^[0-9a-f]{24,64}$/i.test(hashKey)) return null;
  const resolved = path.resolve(PREVIEWS_DIR, `${hashKey}.wav`);
  if (!resolved.startsWith(PREVIEWS_DIR + path.sep)) return null;
  return resolved;
}

async function ensureDirs(): Promise<void> {
  await Promise.all([
    fs.mkdir(DATA_DIR, { recursive: true }),
    fs.mkdir(VIDEOS_DIR, { recursive: true }),
    fs.mkdir(AUDIO_DIR, { recursive: true }),
    fs.mkdir(EXPORTS_DIR, { recursive: true }),
    fs.mkdir(PREVIEWS_DIR, { recursive: true }),
  ]);
}

/**
 * Atomically writes studio.json using write-to-temp + rename, serialized through persistChain.
 */
export function schedulePersist(): Promise<void> {
  const snapshot = JSON.stringify(db, null, 2);
  persistChain = persistChain
    .then(async () => {
      await ensureDirs();
      const tmpPath = path.resolve(DATA_DIR, `studio.${crypto.randomUUID()}.tmp`);
      await fs.writeFile(tmpPath, snapshot, 'utf8');
      await fs.rename(tmpPath, DB_FILE_PATH);
    })
    .catch((err) => {
      console.error('Failed to persist studio database:', err instanceof Error ? err.message : 'unknown');
    });
  return persistChain;
}

export async function initStorage(): Promise<void> {
  await ensureDirs();
  try {
    const raw = await fs.readFile(DB_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StudioDatabase>;
    db = {
      version: 1,
      projects: parsed.projects && typeof parsed.projects === 'object' ? parsed.projects : {},
      videoFiles: parsed.videoFiles && typeof parsed.videoFiles === 'object' ? parsed.videoFiles : {},
      takes: parsed.takes && typeof parsed.takes === 'object' ? parsed.takes : {},
      exports: parsed.exports && typeof parsed.exports === 'object' ? parsed.exports : {},
      jobs: parsed.jobs && typeof parsed.jobs === 'object' ? parsed.jobs : {},
      settings: {
        ...DEFAULT_APP_SETTINGS,
        ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
        defaultDelivery: {
          ...DEFAULT_APP_SETTINGS.defaultDelivery,
          ...(parsed.settings?.defaultDelivery && typeof parsed.settings.defaultDelivery === 'object'
            ? parsed.settings.defaultDelivery
            : {}),
        },
        favoriteVoices: Array.isArray(parsed.settings?.favoriteVoices)
          ? parsed.settings.favoriteVoices
          : [...DEFAULT_APP_SETTINGS.favoriteVoices],
      },
    };
  } catch {
    db = createEmptyDb();
  }

  // Start with a clean empty workspace for first-time users (no demo project seeding)

  // Recover any stale running/queued jobs after a server restart
  let recoveredAny = false;
  const now = new Date().toISOString();
  for (const job of Object.values(db.jobs)) {
    if (job.status === 'running' || job.status === 'queued') {
      job.status = 'interrupted';
      job.message = 'Operation was interrupted by a server restart.';
      job.error = 'Server restarted before this task finished. Safe to retry.';
      job.updatedAt = now;
      recoveredAny = true;
    }
  }

  // Clean up orphaned *.tmp files inside data/
  try {
    const entries = await fs.readdir(DATA_DIR);
    for (const entry of entries) {
      if (entry.endsWith('.tmp')) {
        await fs.unlink(path.resolve(DATA_DIR, entry)).catch(() => {});
      }
    }
  } catch {
    // Ignore cleanup failures
  }

  if (recoveredAny || !(await fileExists(DB_FILE_PATH))) {
    await schedulePersist();
  }
}

async function fileExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

export function listProjects(): StudioProject[] {
  return Object.values(db.projects).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export function getProject(projectId: string): StudioProject | null {
  return db.projects[projectId] ?? null;
}

export async function saveProject(project: StudioProject): Promise<StudioProject> {
  db.projects[project.id] = project;
  await schedulePersist();
  return project;
}

export function getVideoFile(projectId: string): { meta: StoredVideoFile; filePath: string } | null {
  const meta = db.videoFiles[projectId];
  if (!meta) return null;
  const filePath = path.resolve(VIDEOS_DIR, meta.filename);
  if (!filePath.startsWith(VIDEOS_DIR + path.sep)) return null;
  return { meta, filePath };
}

export async function registerVideoFile(meta: StoredVideoFile): Promise<void> {
  db.videoFiles[meta.projectId] = meta;

  // Cap uploaded video count while never deleting default project or most recent items
  const allUploadedIds = Object.keys(db.videoFiles);
  if (allUploadedIds.length > MAX_STORED_VIDEOS) {
    const sorted = allUploadedIds
      .map((id) => ({ id, updated: Date.parse(db.projects[id]?.updatedAt ?? '0') }))
      .sort((a, b) => a.updated - b.updated);
    while (sorted.length > MAX_STORED_VIDEOS) {
      const oldest = sorted.shift();
      if (!oldest) break;
      const fileEntry = getVideoFile(oldest.id);
      if (fileEntry) await fs.unlink(fileEntry.filePath).catch(() => {});
      delete db.videoFiles[oldest.id];
    }
  }
  await schedulePersist();
}

export async function deleteProjectCascade(projectId: string): Promise<boolean> {
  if (!db.projects[projectId]) return false;

  // Delete uploaded video file
  const videoEntry = getVideoFile(projectId);
  if (videoEntry) {
    await fs.unlink(videoEntry.filePath).catch(() => {});
    delete db.videoFiles[projectId];
  }

  // Delete associated audio takes & scene clips
  for (const [takeId, take] of Object.entries(db.takes)) {
    if (take.projectId !== projectId) continue;
    const p = getSafeAudioPath(takeId);
    if (p) await fs.unlink(p).catch(() => {});
    for (const clip of Object.values(take.sceneAudioIds)) {
      const rawP = getSafeAudioPath(clip.rawId);
      const fitP = getSafeAudioPath(clip.fittedId);
      if (rawP) await fs.unlink(rawP).catch(() => {});
      if (fitP) await fs.unlink(fitP).catch(() => {});
    }
    delete db.takes[takeId];
  }

  // Delete associated export files & records
  for (const [expId, exp] of Object.entries(db.exports)) {
    if (exp.projectId !== projectId) continue;
    const expPath = getSafeExportPath(exp.storedFilename);
    if (expPath) await fs.unlink(expPath).catch(() => {});
    delete db.exports[expId];
  }

  // Delete associated job history
  for (const [jobId, job] of Object.entries(db.jobs)) {
    if (job.projectId === projectId) delete db.jobs[jobId];
  }

  delete db.projects[projectId];
  await schedulePersist();
  return true;
}

export async function saveAudioFile(buffer: Buffer): Promise<string> {
  await ensureDirs();
  const id = crypto.randomUUID();
  const target = getSafeAudioPath(id);
  if (!target) throw new Error('Unable to create safe audio destination.');
  await fs.writeFile(target, buffer);
  return id;
}

export async function registerTake(meta: StoredTakeMeta): Promise<void> {
  db.takes[meta.id] = meta;

  const takeList = Object.values(db.takes).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  if (takeList.length > MAX_STORED_TAKES) {
    const excess = takeList.slice(MAX_STORED_TAKES);
    for (const old of excess) {
      const oldPath = getSafeAudioPath(old.id);
      if (oldPath) await fs.unlink(oldPath).catch(() => {});
      for (const clip of Object.values(old.sceneAudioIds)) {
        const rawP = getSafeAudioPath(clip.rawId);
        const fitP = getSafeAudioPath(clip.fittedId);
        if (rawP) await fs.unlink(rawP).catch(() => {});
        if (fitP) await fs.unlink(fitP).catch(() => {});
      }
      delete db.takes[old.id];
    }
  }
  await schedulePersist();
}

export function getTake(takeId: string): StoredTakeMeta | null {
  return db.takes[takeId] ?? null;
}

export function listTakes(projectId?: string): VoiceoverResult[] {
  return Object.values(db.takes)
    .filter((t) => (!projectId ? true : t.projectId === projectId))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((t) => t.result);
}

export async function deleteTake(takeId: string): Promise<boolean> {
  const existing = db.takes[takeId];
  if (!existing) return false;
  const p = getSafeAudioPath(takeId);
  if (p) await fs.unlink(p).catch(() => {});
  for (const clip of Object.values(existing.sceneAudioIds)) {
    const rawP = getSafeAudioPath(clip.rawId);
    const fitP = getSafeAudioPath(clip.fittedId);
    if (rawP) await fs.unlink(rawP).catch(() => {});
    if (fitP) await fs.unlink(fitP).catch(() => {});
  }
  delete db.takes[takeId];

  const proj = db.projects[existing.projectId];
  if (proj && proj.activeTakeId === takeId) {
    const nextTake = listTakes(proj.id)[0] ?? null;
    proj.activeTakeId = nextTake?.id ?? null;
    proj.status = nextTake ? 'voiced' : proj.scenes.length > 0 ? 'script-ready' : 'draft';
    proj.version += 1;
    proj.updatedAt = new Date().toISOString();
  }
  await schedulePersist();
  return true;
}

export async function saveExportRecord(
  record: Omit<ExportRecord, 'id' | 'downloadUrl' | 'createdAt'>,
  buffer: Buffer,
  ext: 'mp4' | 'wav' | 'srt' | 'vtt',
): Promise<ExportRecord> {
  await ensureDirs();
  const id = crypto.randomUUID();
  const storedFilename = `${id}.${ext}`;
  const target = getSafeExportPath(storedFilename);
  if (!target) throw new Error('Unable to create safe export destination.');
  await fs.writeFile(target, buffer);

  const createdAt = new Date().toISOString();
  const full: StoredExportFile = {
    ...record,
    id,
    downloadUrl: `/api/exports/${id}/download`,
    storedFilename,
    createdAt,
  };
  db.exports[id] = full;

  const list = Object.values(db.exports).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  if (list.length > MAX_STORED_EXPORTS) {
    for (const old of list.slice(MAX_STORED_EXPORTS)) {
      const oldPath = getSafeExportPath(old.storedFilename);
      if (oldPath) await fs.unlink(oldPath).catch(() => {});
      delete db.exports[old.id];
    }
  }

  // Update project status only for primary video/audio renders
  const proj = db.projects[record.projectId];
  if (proj && (ext === 'mp4' || ext === 'wav')) {
    proj.status = 'exported';
    proj.version += 1;
    proj.updatedAt = createdAt;
  }

  await schedulePersist();
  const { storedFilename: _hidden, ...publicRecord } = full;
  return publicRecord;
}

export function getExportRecord(id: string): StoredExportFile | null {
  return db.exports[id] ?? null;
}

export function listExports(projectId?: string): ExportRecord[] {
  return Object.values(db.exports)
    .filter((e) => (!projectId ? true : e.projectId === projectId))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map(({ storedFilename: _hidden, ...pub }) => pub);
}

export async function deleteExportRecord(id: string): Promise<boolean> {
  const existing = db.exports[id];
  if (!existing) return false;
  const p = getSafeExportPath(existing.storedFilename);
  if (p) await fs.unlink(p).catch(() => {});
  delete db.exports[id];

  const proj = db.projects[existing.projectId];
  if (proj && proj.status === 'exported') {
    const remainingExports = listExports(proj.id);
    if (remainingExports.length === 0) {
      const remainingTakes = listTakes(proj.id);
      proj.status = remainingTakes.length > 0 ? 'voiced' : proj.scenes.length > 0 ? 'script-ready' : 'draft';
      proj.version += 1;
      proj.updatedAt = new Date().toISOString();
    }
  }

  await schedulePersist();
  return true;
}

export async function createJob(projectId: string, kind: JobKind, message: string): Promise<JobRecord> {
  const now = new Date().toISOString();
  const job: JobRecord = {
    id: crypto.randomUUID(),
    projectId,
    kind,
    status: 'running',
    progress: 10,
    message,
    createdAt: now,
    updatedAt: now,
  };
  db.jobs[job.id] = job;

  const list = Object.values(db.jobs).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  if (list.length > MAX_STORED_JOBS) {
    for (const old of list.slice(MAX_STORED_JOBS)) {
      delete db.jobs[old.id];
    }
  }
  await schedulePersist();
  return job;
}

export async function updateJob(
  jobId: string,
  patch: Partial<Pick<JobRecord, 'status' | 'progress' | 'message' | 'error' | 'resultId'>>,
): Promise<JobRecord | null> {
  const job = db.jobs[jobId];
  if (!job) return null;
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  await schedulePersist();
  return job;
}

export function listJobs(projectId?: string): JobRecord[] {
  return Object.values(db.jobs)
    .filter((j) => (!projectId ? true : j.projectId === projectId))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export function findRunningJob(projectId: string, kind: JobKind): JobRecord | null {
  return (
    Object.values(db.jobs).find(
      (j) => j.projectId === projectId && j.kind === kind && (j.status === 'running' || j.status === 'queued'),
    ) ?? null
  );
}

export function getSettings(): AppSettings {
  return db.settings;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  db.settings = {
    ...db.settings,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  await schedulePersist();
  return db.settings;
}

export async function getStorageStats(): Promise<{
  projectCount: number;
  takeCount: number;
  exportCount: number;
}> {
  return {
    projectCount: Object.keys(db.projects).length,
    takeCount: Object.keys(db.takes).length,
    exportCount: Object.keys(db.exports).length,
  };
}

export function setJobStatusLabel(status: JobStatus): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'running':
      return 'Running';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'interrupted':
      return 'Interrupted';
  }
}
