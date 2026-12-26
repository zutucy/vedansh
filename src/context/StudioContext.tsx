/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_APP_SETTINGS,
  GEMINI_VOICE_LIBRARY,
  NARRATION_LANGUAGES,
  TTS_MODELS,
  clampMixSettings,
  getLanguageOption,
} from '../lib/voiceover';
import type {
  AppSettings,
  ExportKind,
  ExportRecord,
  GeminiVoiceOption,
  JobRecord,
  MixSettings,
  NarrationLanguageOption,
  ScriptLanguage,
  ScriptScene,
  StudioProject,
  SubtitleCue,
  TtsModelOption,
  VoiceId,
  VoiceoverResult,
} from '../lib/voiceover';
import { parseRoute, routeToPath } from '../lib/router';
import type { AppRoute } from '../lib/router';
import { ConfirmationDialog, ToastNotifications } from '../components/ui/Primitives';
import type { SaveIndicatorState, ToastItem } from '../components/ui/Primitives';

interface Capabilities {
  ffmpegAvailable: boolean;
  apiKeyConfigured: boolean;
  maxUploadBytes: number;
  maxAudioUploadBytes?: number;
  maxDurationSec: number;
}

interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
}

interface ExportOptions {
  includeSubtitles?: boolean;
  subtitleCues?: SubtitleCue[];
}

interface DetectedLanguageResult {
  language: ScriptLanguage;
  confidence: string;
}

interface StudioContextValue {
  route: AppRoute;
  navigate: (nextRoute: AppRoute) => Promise<void>;
  isHydrating: boolean;
  hydrateError: string | null;
  reloadBootstrap: () => Promise<void>;

  projects: StudioProject[];
  takes: VoiceoverResult[];
  exportsList: ExportRecord[];
  jobs: JobRecord[];
  settings: AppSettings;
  capabilities: Capabilities;

  availableLanguages: NarrationLanguageOption[];
  availableVoices: GeminiVoiceOption[];
  availableTtsModels: TtsModelOption[];
  favoriteVoices: VoiceId[];
  toggleFavoriteVoice: (voiceId: VoiceId) => Promise<void>;

  activeProjectId: string;
  setActiveProjectId: (id: string) => void;
  getProjectById: (id: string) => StudioProject | null;
  getProjectTakes: (projectId: string) => VoiceoverResult[];
  getProjectExports: (projectId: string) => ExportRecord[];
  getProjectJobs: (projectId: string) => JobRecord[];

  saveState: SaveIndicatorState;
  flushPendingSave: () => Promise<boolean>;
  retryFailedSave: () => Promise<boolean>;

  updateProjectFields: (projectId: string, patch: Partial<StudioProject>) => void;
  updateProjectMix: (projectId: string, patch: Partial<MixSettings>) => void;
  updateProjectScene: (
    projectId: string,
    sceneId: string,
    patch: Partial<Pick<ScriptScene, 'label' | 'displayText' | 'ttsText' | 'direction' | 'speakerRole'>>,
  ) => void;
  replaceProjectScenes: (projectId: string, scenes: ScriptScene[]) => void;

  registerCreatedProject: (project: StudioProject) => void;
  analyzeProject: (projectId: string, topicHint: string) => Promise<StudioProject | null>;
  detectScriptLanguage: (text: string) => Promise<DetectedLanguageResult | null>;
  translateProjectScript: (
    projectId: string,
    sourceLanguage: ScriptLanguage,
    targetLanguage: ScriptLanguage,
  ) => Promise<ScriptScene[] | null>;
  applyLanguageVersion: (
    projectId: string,
    targetLanguage: ScriptLanguage,
    scenes: ScriptScene[],
  ) => void;
  switchLanguageVersion: (projectId: string, language: ScriptLanguage) => void;

  generateVoiceover: (
    projectId: string,
    overrideScenes?: ScriptScene[],
  ) => Promise<VoiceoverResult | null>;
  regenerateSceneAudio: (
    projectId: string,
    takeId: string,
    sceneId: string,
  ) => Promise<VoiceoverResult | null>;
  runExport: (
    projectId: string,
    kind: ExportKind,
    audioId?: string,
    options?: ExportOptions,
  ) => Promise<ExportRecord | null>;
  exportSubtitles: (
    projectId: string,
    format: 'srt' | 'vtt',
    cues: SubtitleCue[],
  ) => Promise<ExportRecord | null>;

  deleteProject: (projectId: string) => Promise<boolean>;
  deleteTakeRecord: (takeId: string) => Promise<boolean>;
  deleteExportItem: (exportId: string) => Promise<boolean>;
  saveAppSettings: (patch: Partial<AppSettings>) => Promise<boolean>;

  analyzingProjectId: string | null;
  translatingProjectId: string | null;
  synthesizingProjectId: string | null;
  regeneratingSceneId: string | null;
  exportingState: { projectId: string; kind: ExportKind } | null;

  pushToast: (tone: ToastItem['tone'], message: string) => void;
  confirmAction: (options: ConfirmOptions) => Promise<boolean>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

const LAST_PROJECT_KEY = 'vedansh-active-project-id';

function readStoredActiveProjectId(): string {
  try {
    const val = localStorage.getItem(LAST_PROJECT_KEY);
    return val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)
      ? val
      : '';
  } catch {
    return '';
  }
}

export function triggerFileDownload(url: string, filename?: string): void {
  const link = document.createElement('a');
  link.href = url;
  if (filename) link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const [isHydrating, setIsHydrating] = useState(true);
  const [hydrateError, setHydrateError] = useState<string | null>(null);

  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [takes, setTakes] = useState<VoiceoverResult[]>([]);
  const [exportsList, setExportsList] = useState<ExportRecord[]>([]);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [availableLanguages, setAvailableLanguages] = useState<NarrationLanguageOption[]>([
    ...NARRATION_LANGUAGES,
  ]);
  const [availableVoices, setAvailableVoices] = useState<GeminiVoiceOption[]>([
    ...GEMINI_VOICE_LIBRARY,
  ]);
  const [availableTtsModels, setAvailableTtsModels] = useState<TtsModelOption[]>([...TTS_MODELS]);
  const [capabilities, setCapabilities] = useState<Capabilities>({
    ffmpegAvailable: true,
    apiKeyConfigured: true,
    maxUploadBytes: 80 * 1024 * 1024,
    maxAudioUploadBytes: 50 * 1024 * 1024,
    maxDurationSec: 180,
  });

  const [activeProjectId, setActiveProjectIdState] = useState<string>(() =>
    readStoredActiveProjectId(),
  );
  const [saveState, setSaveState] = useState<SaveIndicatorState>('saved');

  const [analyzingProjectId, setAnalyzingProjectId] = useState<string | null>(null);
  const [translatingProjectId, setTranslatingProjectId] = useState<string | null>(null);
  const [synthesizingProjectId, setSynthesizingProjectId] = useState<string | null>(null);
  const [regeneratingSceneId, setRegeneratingSceneId] = useState<string | null>(null);
  const [exportingState, setExportingState] = useState<{
    projectId: string;
    kind: ExportKind;
  } | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  // Refs for debounced auto-save without stale closures
  const projectsRef = useRef<StudioProject[]>([]);
  const pendingProjectIdsRef = useRef<Set<string>>(new Set());
  const saveTimerRef = useRef<number | null>(null);
  const inFlightSaveRef = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  // Apply reduced motion class to root html
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', Boolean(settings.reducedMotion));
  }, [settings.reducedMotion]);

  const pushToast = useCallback((tone: ToastItem['tone'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, tone === 'error' ? 5500 : 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const confirmAction = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmDialog({ options, resolve });
    });
  }, []);

  const handleConfirmResolve = useCallback((ok: boolean) => {
    setConfirmDialog((prev) => {
      if (prev) prev.resolve(ok);
      return null;
    });
  }, []);

  const setActiveProjectId = useCallback((id: string) => {
    setActiveProjectIdState(id);
    try {
      localStorage.setItem(LAST_PROJECT_KEY, id);
    } catch {
      // Ignore storage error
    }
  }, []);

  // Load initial studio state once from persistent backend
  const reloadBootstrap = useCallback(async () => {
    setIsHydrating(true);
    setHydrateError(null);
    try {
      const res = await fetch('/api/bootstrap');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not load Vedansh studio data.');
      }
      const loadedProjects = (data.projects ?? []) as StudioProject[];
      setProjects(loadedProjects);
      projectsRef.current = loadedProjects;
      setTakes((data.takes ?? []) as VoiceoverResult[]);
      setExportsList((data.exports ?? []) as ExportRecord[]);
      setJobs((data.jobs ?? []) as JobRecord[]);
      if (data.settings) setSettings(data.settings as AppSettings);
      if (Array.isArray(data.availableLanguages) && data.availableLanguages.length > 0) {
        setAvailableLanguages(data.availableLanguages as NarrationLanguageOption[]);
      }
      if (Array.isArray(data.availableVoices) && data.availableVoices.length > 0) {
        setAvailableVoices(data.availableVoices as GeminiVoiceOption[]);
      }
      if (Array.isArray(data.availableTtsModels) && data.availableTtsModels.length > 0) {
        setAvailableTtsModels(data.availableTtsModels as TtsModelOption[]);
      }
      if (data.capabilities) setCapabilities(data.capabilities as Capabilities);

      setActiveProjectIdState((prev) => {
        if (prev && loadedProjects.some((p) => p.id === prev)) return prev;
        const fallback = loadedProjects[0]?.id ?? '';
        try {
          if (fallback) localStorage.setItem(LAST_PROJECT_KEY, fallback);
          else localStorage.removeItem(LAST_PROJECT_KEY);
        } catch {
          // Ignore
        }
        return fallback;
      });
    } catch (err) {
      setHydrateError(err instanceof Error ? err.message : 'Unable to connect to the server.');
    } finally {
      setIsHydrating(false);
    }
  }, []);

  useEffect(() => {
    void reloadBootstrap();
  }, [reloadBootstrap]);

  // Listen to browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRoute(window.location.pathname);
      setRoute(parsed);
      if ('projectId' in parsed) {
        setActiveProjectId(parsed.projectId);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [setActiveProjectId]);

  // Sync activeProjectId whenever route points to a project
  useEffect(() => {
    if ('projectId' in route && route.projectId) {
      setActiveProjectId(route.projectId);
    }
  }, [route, setActiveProjectId]);

  // Persist queued dirty projects atomically
  const flushPendingSave = useCallback(async (): Promise<boolean> => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (inFlightSaveRef.current) {
      return inFlightSaveRef.current;
    }

    const ids = Array.from(pendingProjectIdsRef.current);
    if (ids.length === 0) return true;

    const promise = (async () => {
      setSaveState('saving');
      let allOk = true;
      for (const projectId of ids) {
        const snapshot = projectsRef.current.find((p) => p.id === projectId);
        if (!snapshot) {
          pendingProjectIdsRef.current.delete(projectId);
          continue;
        }
        try {
          const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              expectedVersion: snapshot.version,
              title: snapshot.title,
              summary: snapshot.summary,
              topicHint: snapshot.topicHint,
              scenes: snapshot.scenes,
              mix: snapshot.mix,
              voice: snapshot.voice,
              ttsModel: snapshot.ttsModel,
              presetId: snapshot.presetId,
              language: snapshot.language,
              sourceLanguage: snapshot.sourceLanguage,
              mode: snapshot.mode,
              delivery: snapshot.delivery,
              glossary: snapshot.glossary,
              speakerVoices: snapshot.speakerVoices,
              languageVersions: snapshot.languageVersions,
              subtitles: snapshot.subtitles,
              useDevanagariForTts: snapshot.useDevanagariForTts,
              autoFitToTarget: snapshot.autoFitToTarget,
              customNotes: snapshot.customNotes,
              activeTakeId: snapshot.activeTakeId,
            }),
          });
          const data = await res.json();
          if (res.status === 409 && data?.project) {
            const serverProj = data.project as StudioProject;
            pendingProjectIdsRef.current.delete(projectId);
            const next = projectsRef.current.map((p) => (p.id === projectId ? serverProj : p));
            projectsRef.current = next;
            setProjects(next);
            pushToast('info', 'Refreshed project with the latest saved version.');
            continue;
          }
          if (!res.ok) {
            throw new Error(data?.error || 'Auto-save failed.');
          }
          const saved = data.project as StudioProject;
          pendingProjectIdsRef.current.delete(projectId);
          const next = projectsRef.current.map((p) => (p.id === projectId ? { ...saved } : p));
          projectsRef.current = next;
          setProjects(next);
        } catch {
          allOk = false;
        }
      }
      setSaveState(allOk ? 'saved' : 'error');
      return allOk;
    })();

    inFlightSaveRef.current = promise;
    const result = await promise;
    inFlightSaveRef.current = null;
    return result;
  }, [pushToast]);

  const retryFailedSave = useCallback(() => flushPendingSave(), [flushPendingSave]);

  const scheduleAutoSave = useCallback(
    (projectId: string) => {
      pendingProjectIdsRef.current.add(projectId);
      setSaveState('dirty');
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushPendingSave();
      }, 650);
    },
    [flushPendingSave],
  );

  // Warn / flush on browser unload when unsaved changes exist
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingProjectIdsRef.current.size > 0) {
        void flushPendingSave();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [flushPendingSave]);

  // Flush pending changes before navigating between studio pages
  const navigate = useCallback(
    async (nextRoute: AppRoute) => {
      if (pendingProjectIdsRef.current.size > 0) {
        await flushPendingSave();
      }
      const nextPath = routeToPath(nextRoute);
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      setRoute(nextRoute);
      if ('projectId' in nextRoute) {
        setActiveProjectId(nextRoute.projectId);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [flushPendingSave, setActiveProjectId],
  );

  // Synchronous projectsRef updates guarantee immediate flushPendingSave persists latest edits
  const updateProjectFields = useCallback(
    (projectId: string, patch: Partial<StudioProject>) => {
      const next = projectsRef.current.map((p) =>
        p.id !== projectId ? p : { ...p, ...patch, updatedAt: new Date().toISOString() },
      );
      projectsRef.current = next;
      setProjects(next);
      scheduleAutoSave(projectId);
    },
    [scheduleAutoSave],
  );

  const updateProjectMix = useCallback(
    (projectId: string, patch: Partial<MixSettings>) => {
      const next = projectsRef.current.map((p) => {
        if (p.id !== projectId) return p;
        const nextMix = clampMixSettings({ ...p.mix, ...patch }, p.durationSec);
        return { ...p, mix: nextMix, updatedAt: new Date().toISOString() };
      });
      projectsRef.current = next;
      setProjects(next);
      scheduleAutoSave(projectId);
    },
    [scheduleAutoSave],
  );

  const updateProjectScene = useCallback(
    (
      projectId: string,
      sceneId: string,
      patch: Partial<
        Pick<ScriptScene, 'label' | 'displayText' | 'ttsText' | 'direction' | 'speakerRole'>
      >,
    ) => {
      const now = new Date().toISOString();
      const next = projectsRef.current.map((p) => {
        if (p.id !== projectId) return p;
        const scenes = p.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s));
        const languageVersions = { ...(p.languageVersions ?? {}) };
        if (p.language && languageVersions[p.language]) {
          languageVersions[p.language] = {
            ...languageVersions[p.language],
            scenes,
            updatedAt: now,
          };
        }
        return { ...p, scenes, languageVersions, updatedAt: now };
      });
      projectsRef.current = next;
      setProjects(next);
      scheduleAutoSave(projectId);
    },
    [scheduleAutoSave],
  );

  const replaceProjectScenes = useCallback(
    (projectId: string, scenes: ScriptScene[]) => {
      const now = new Date().toISOString();
      const next = projectsRef.current.map((p) => {
        if (p.id !== projectId) return p;
        const languageVersions = { ...(p.languageVersions ?? {}) };
        if (p.language) {
          languageVersions[p.language] = {
            language: p.language,
            label:
              languageVersions[p.language]?.label ??
              getLanguageOption(p.language).label,
            scenes,
            updatedAt: now,
          };
        }
        return {
          ...p,
          scenes,
          languageVersions,
          cutPoints: scenes.slice(0, -1).map((s) => s.endSec),
          updatedAt: now,
        };
      });
      projectsRef.current = next;
      setProjects(next);
      scheduleAutoSave(projectId);
    },
    [scheduleAutoSave],
  );

  const registerCreatedProject = useCallback(
    (project: StudioProject) => {
      const next = [project, ...projectsRef.current.filter((p) => p.id !== project.id)];
      projectsRef.current = next;
      setProjects(next);
      setActiveProjectId(project.id);
    },
    [setActiveProjectId],
  );

  const upsertProjectFromServer = useCallback((project: StudioProject) => {
    pendingProjectIdsRef.current.delete(project.id);
    const exists = projectsRef.current.some((p) => p.id === project.id);
    const next = exists
      ? projectsRef.current.map((p) => (p.id === project.id ? project : p))
      : [project, ...projectsRef.current];
    projectsRef.current = next;
    setProjects(next);
    setSaveState('saved');
  }, []);

  const analyzeProject = useCallback(
    async (projectId: string, topicHint: string): Promise<StudioProject | null> => {
      if (analyzingProjectId === projectId) return null;
      await flushPendingSave();
      setAnalyzingProjectId(projectId);
      try {
        const res = await fetch('/api/video/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoId: projectId, topicHint }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'AI video analysis failed.');
        }
        const updated = data.project as StudioProject;
        if (updated) upsertProjectFromServer(updated);
        if (data.job) {
          setJobs((prev) => [data.job as JobRecord, ...prev.filter((j) => j.id !== data.job.id)]);
        }
        pushToast('success', `Analyzed ${updated?.scenes?.length ?? 0} scenes and updated script.`);
        return updated;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Video analysis failed.');
        return null;
      } finally {
        setAnalyzingProjectId(null);
      }
    },
    [analyzingProjectId, flushPendingSave, pushToast, upsertProjectFromServer],
  );

  const detectScriptLanguage = useCallback(
    async (text: string): Promise<DetectedLanguageResult | null> => {
      try {
        const res = await fetch('/api/script/detect-language', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not detect script language.');
        }
        return {
          language: data.language as ScriptLanguage,
          confidence: typeof data.confidence === 'string' ? data.confidence : 'medium',
        };
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Language detection failed.');
        return null;
      }
    },
    [pushToast],
  );

  const translateProjectScript = useCallback(
    async (
      projectId: string,
      sourceLanguage: ScriptLanguage,
      targetLanguage: ScriptLanguage,
    ): Promise<ScriptScene[] | null> => {
      if (translatingProjectId === projectId) return null;
      await flushPendingSave();
      const proj = projectsRef.current.find((p) => p.id === projectId);
      if (!proj) return null;

      setTranslatingProjectId(projectId);
      try {
        const res = await fetch('/api/script/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            sourceLanguage,
            targetLanguage,
            scenes: proj.scenes,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Script translation failed.');
        }
        return (data.scenes ?? []) as ScriptScene[];
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Translation failed.');
        return null;
      } finally {
        setTranslatingProjectId(null);
      }
    },
    [flushPendingSave, pushToast, translatingProjectId],
  );

  const applyLanguageVersion = useCallback(
    (projectId: string, targetLanguage: ScriptLanguage, scenes: ScriptScene[]) => {
      const now = new Date().toISOString();
      const next = projectsRef.current.map((p) => {
        if (p.id !== projectId) return p;
        const versions = { ...(p.languageVersions ?? {}) };
        if (p.language && !versions[p.language]) {
          versions[p.language] = {
            language: p.language,
            label: `${getLanguageOption(p.language).label} (Original)`,
            scenes: p.scenes,
            updatedAt: now,
          };
        }
        versions[targetLanguage] = {
          language: targetLanguage,
          label: getLanguageOption(targetLanguage).label,
          scenes,
          updatedAt: now,
        };
        return {
          ...p,
          language: targetLanguage,
          scenes,
          languageVersions: versions,
          useDevanagariForTts:
            targetLanguage === 'hinglish' ? p.useDevanagariForTts : false,
          updatedAt: now,
        };
      });
      projectsRef.current = next;
      setProjects(next);
      scheduleAutoSave(projectId);
      pushToast('success', `Switched script to ${getLanguageOption(targetLanguage).label}.`);
    },
    [pushToast, scheduleAutoSave],
  );

  const switchLanguageVersion = useCallback(
    (projectId: string, language: ScriptLanguage) => {
      const now = new Date().toISOString();
      const next = projectsRef.current.map((p) => {
        if (p.id !== projectId) return p;
        const target = p.languageVersions?.[language];
        if (!target) return p;
        const versions = { ...(p.languageVersions ?? {}) };
        if (p.language && versions[p.language]) {
          versions[p.language] = {
            ...versions[p.language],
            scenes: p.scenes,
            updatedAt: now,
          };
        }
        return {
          ...p,
          language,
          scenes: target.scenes,
          languageVersions: versions,
          useDevanagariForTts: language === 'hinglish' ? p.useDevanagariForTts : false,
          updatedAt: now,
        };
      });
      projectsRef.current = next;
      setProjects(next);
      scheduleAutoSave(projectId);
    },
    [scheduleAutoSave],
  );

  const generateVoiceover = useCallback(
    async (
      projectId: string,
      overrideScenes?: ScriptScene[],
    ): Promise<VoiceoverResult | null> => {
      if (synthesizingProjectId === projectId) return null;
      await flushPendingSave();
      const proj = projectsRef.current.find((p) => p.id === projectId);
      if (!proj) return null;

      setSynthesizingProjectId(projectId);
      try {
        const res = await fetch('/api/voiceover/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            scenes: overrideScenes ?? proj.scenes,
            targetDurationSec: proj.durationSec,
            voice: proj.voice,
            ttsModel: proj.ttsModel,
            language: proj.language,
            presetId: proj.presetId,
            mode: proj.mode,
            delivery: proj.delivery,
            glossary: proj.glossary,
            speakerVoices: proj.speakerVoices,
            useDevanagari: proj.useDevanagariForTts,
            autoFitTo27s: proj.autoFitToTarget,
            customNotes: proj.customNotes,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Voiceover generation failed.');
        }
        const take = data.take as VoiceoverResult;
        setTakes((prev) => [take, ...prev.filter((t) => t.id !== take.id)]);
        if (data.project) upsertProjectFromServer(data.project as StudioProject);
        if (data.job) {
          setJobs((prev) => [data.job as JobRecord, ...prev.filter((j) => j.id !== data.job.id)]);
        }
        pushToast('success', `Voiceover ready (${take.durationSec.toFixed(2)}s).`);
        return take;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Voiceover generation failed.');
        return null;
      } finally {
        setSynthesizingProjectId(null);
      }
    },
    [flushPendingSave, pushToast, synthesizingProjectId, upsertProjectFromServer],
  );

  const regenerateSceneAudio = useCallback(
    async (
      projectId: string,
      takeId: string,
      sceneId: string,
    ): Promise<VoiceoverResult | null> => {
      if (regeneratingSceneId) return null;
      await flushPendingSave();
      const proj = projectsRef.current.find((p) => p.id === projectId);
      if (!proj) return null;

      setRegeneratingSceneId(sceneId);
      try {
        const res = await fetch('/api/voiceover/regenerate-scene', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ takeId, sceneId, scenes: proj.scenes }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not regenerate scene clip.');
        }
        const take = data.take as VoiceoverResult;
        setTakes((prev) => [take, ...prev.filter((t) => t.id !== take.id)]);
        if (data.project) upsertProjectFromServer(data.project as StudioProject);
        pushToast('success', 'Scene narration updated and re-synced.');
        return take;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Scene redo failed.');
        return null;
      } finally {
        setRegeneratingSceneId(null);
      }
    },
    [flushPendingSave, pushToast, regeneratingSceneId, upsertProjectFromServer],
  );

  const runExport = useCallback(
    async (
      projectId: string,
      kind: ExportKind,
      audioId?: string,
      options?: ExportOptions,
    ): Promise<ExportRecord | null> => {
      if (exportingState) return null;
      await flushPendingSave();
      const proj = projectsRef.current.find((p) => p.id === projectId);
      if (!proj) return null;

      const resolvedAudioId = audioId ?? proj.activeTakeId ?? undefined;
      if ((kind === 'merged' || kind === 'audio') && !resolvedAudioId) {
        pushToast('error', 'Generate a voiceover take before exporting audio.');
        return null;
      }

      setExportingState({ projectId, kind });
      try {
        const endpoint =
          kind === 'merged'
            ? '/api/voiceover/export-mp4'
            : kind === 'audio'
            ? '/api/voiceover/export-wav'
            : '/api/video/export-silent';

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoId: projectId,
            audioId: resolvedAudioId,
            mix: proj.mix,
            includeSubtitles: options?.includeSubtitles ?? false,
            subtitleCues: options?.subtitleCues,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Export failed.');
        }
        const record = data.exportRecord as ExportRecord;
        setExportsList((prev) => [record, ...prev.filter((e) => e.id !== record.id)]);
        if (data.project) upsertProjectFromServer(data.project as StudioProject);

        triggerFileDownload(record.downloadUrl, record.filename);
        const label =
          kind === 'merged'
            ? 'Video + Audio MP4'
            : kind === 'audio'
            ? 'Audio Only WAV'
            : 'Video Only MP4';
        pushToast('success', `${label} exported and saved to history.`);
        return record;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Export failed.');
        return null;
      } finally {
        setExportingState(null);
      }
    },
    [exportingState, flushPendingSave, pushToast, upsertProjectFromServer],
  );

  const exportSubtitles = useCallback(
    async (
      projectId: string,
      format: 'srt' | 'vtt',
      cues: SubtitleCue[],
    ): Promise<ExportRecord | null> => {
      if (exportingState) return null;
      await flushPendingSave();
      setExportingState({ projectId, kind: format });
      try {
        const res = await fetch('/api/subtitles/export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, format, cues }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Subtitle export failed.');
        }
        const record = data.exportRecord as ExportRecord;
        setExportsList((prev) => [record, ...prev.filter((e) => e.id !== record.id)]);
        if (data.project) upsertProjectFromServer(data.project as StudioProject);
        triggerFileDownload(record.downloadUrl, record.filename);
        pushToast('success', `${format.toUpperCase()} subtitles exported.`);
        return record;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Subtitle export failed.');
        return null;
      } finally {
        setExportingState(null);
      }
    },
    [exportingState, flushPendingSave, pushToast, upsertProjectFromServer],
  );

  const deleteProject = useCallback(
    async (projectId: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Failed to delete project.');

        pendingProjectIdsRef.current.delete(projectId);
        const next = projectsRef.current.filter((p) => p.id !== projectId);
        projectsRef.current = next;
        setProjects(next);
        setTakes((prev) => prev.filter((t) => t.projectId !== projectId));
        setExportsList((prev) => prev.filter((e) => e.projectId !== projectId));
        setJobs((prev) => prev.filter((j) => j.projectId !== projectId));

        if (activeProjectId === projectId) {
          const fallback = next[0]?.id ?? '';
          setActiveProjectId(fallback);
          if ('projectId' in route && route.projectId === projectId) {
            await navigate({ page: 'dashboard' });
          }
        }
        pushToast('success', 'Project and associated media deleted.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Could not delete project.');
        return false;
      }
    },
    [activeProjectId, navigate, pushToast, route, setActiveProjectId],
  );

  const deleteTakeRecord = useCallback(
    async (takeId: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/takes/${encodeURIComponent(takeId)}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Failed to delete take.');
        setTakes((prev) => prev.filter((t) => t.id !== takeId));
        await reloadBootstrap();
        pushToast('success', 'Voiceover take deleted.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Could not delete take.');
        return false;
      }
    },
    [pushToast, reloadBootstrap],
  );

  const deleteExportItem = useCallback(
    async (exportId: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/exports/${encodeURIComponent(exportId)}`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Failed to delete export.');
        setExportsList((prev) => prev.filter((e) => e.id !== exportId));
        pushToast('success', 'Export record removed.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Could not remove export.');
        return false;
      }
    },
    [pushToast],
  );

  const saveAppSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<boolean> => {
      try {
        const res = await fetch('/api/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not save settings.');
        setSettings(data.settings as AppSettings);
        pushToast('success', 'Settings saved.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Settings could not be saved.');
        return false;
      }
    },
    [pushToast],
  );

  const favoriteVoices = settings.favoriteVoices ?? [];

  const toggleFavoriteVoice = useCallback(
    async (voiceId: VoiceId) => {
      const current = settings.favoriteVoices ?? [];
      const next = current.includes(voiceId)
        ? current.filter((v) => v !== voiceId)
        : [...current, voiceId];
      await saveAppSettings({ favoriteVoices: next });
    },
    [saveAppSettings, settings.favoriteVoices],
  );

  const getProjectById = useCallback(
    (id: string) => projects.find((p) => p.id === id) ?? null,
    [projects],
  );

  const getProjectTakes = useCallback(
    (projectId: string) => takes.filter((t) => t.projectId === projectId),
    [takes],
  );

  const getProjectExports = useCallback(
    (projectId: string) => exportsList.filter((e) => e.projectId === projectId),
    [exportsList],
  );

  const getProjectJobs = useCallback(
    (projectId: string) => jobs.filter((j) => j.projectId === projectId),
    [jobs],
  );

  const value = useMemo<StudioContextValue>(
    () => ({
      route,
      navigate,
      isHydrating,
      hydrateError,
      reloadBootstrap,
      projects,
      takes,
      exportsList,
      jobs,
      settings,
      capabilities,
      availableLanguages,
      availableVoices,
      availableTtsModels,
      favoriteVoices,
      toggleFavoriteVoice,
      activeProjectId,
      setActiveProjectId,
      getProjectById,
      getProjectTakes,
      getProjectExports,
      getProjectJobs,
      saveState,
      flushPendingSave,
      retryFailedSave,
      updateProjectFields,
      updateProjectMix,
      updateProjectScene,
      replaceProjectScenes,
      registerCreatedProject,
      analyzeProject,
      detectScriptLanguage,
      translateProjectScript,
      applyLanguageVersion,
      switchLanguageVersion,
      generateVoiceover,
      regenerateSceneAudio,
      runExport,
      exportSubtitles,
      deleteProject,
      deleteTakeRecord,
      deleteExportItem,
      saveAppSettings,
      analyzingProjectId,
      translatingProjectId,
      synthesizingProjectId,
      regeneratingSceneId,
      exportingState,
      pushToast,
      confirmAction,
    }),
    [
      route,
      navigate,
      isHydrating,
      hydrateError,
      reloadBootstrap,
      projects,
      takes,
      exportsList,
      jobs,
      settings,
      capabilities,
      availableLanguages,
      availableVoices,
      availableTtsModels,
      favoriteVoices,
      toggleFavoriteVoice,
      activeProjectId,
      setActiveProjectId,
      getProjectById,
      getProjectTakes,
      getProjectExports,
      getProjectJobs,
      saveState,
      flushPendingSave,
      retryFailedSave,
      updateProjectFields,
      updateProjectMix,
      updateProjectScene,
      replaceProjectScenes,
      registerCreatedProject,
      analyzeProject,
      detectScriptLanguage,
      translateProjectScript,
      applyLanguageVersion,
      switchLanguageVersion,
      generateVoiceover,
      regenerateSceneAudio,
      runExport,
      exportSubtitles,
      deleteProject,
      deleteTakeRecord,
      deleteExportItem,
      saveAppSettings,
      analyzingProjectId,
      translatingProjectId,
      synthesizingProjectId,
      regeneratingSceneId,
      exportingState,
      pushToast,
      confirmAction,
    ],
  );

  return (
    <StudioContext.Provider value={value}>
      {children}
      <ToastNotifications toasts={toasts} onDismiss={dismissToast} />
      <ConfirmationDialog
        open={Boolean(confirmDialog)}
        title={confirmDialog?.options.title ?? ''}
        description={confirmDialog?.options.description ?? ''}
        confirmLabel={confirmDialog?.options.confirmLabel}
        destructive={confirmDialog?.options.destructive}
        onConfirm={() => handleConfirmResolve(true)}
        onCancel={() => handleConfirmResolve(false)}
      />
    </StudioContext.Provider>
  );
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}