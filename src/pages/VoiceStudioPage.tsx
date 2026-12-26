/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Globe2,
  Languages,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  DEFAULT_DELIVERY_CONTROLS,
  DEFAULT_SPEAKER_VOICES,
  DELIVERY_PRESETS,
  SPEAKER_ROLES,
  VOICE_FILTER_TAGS,
  clampDeliveryControls,
  filterVoices,
  formatCompactSec,
  formatRelativeDate,
  getLanguageOption,
  getVoiceOption,
} from '../lib/voiceover';
import type {
  DeliveryControls,
  GeminiVoiceOption,
  NarrationMode,
  PronunciationEntry,
  ScriptLanguage,
  ScriptScene,
  SpeakerRoleId,
  TtsModelId,
  VoiceFilterTag,
  VoiceId,
} from '../lib/voiceover';
import {
  AudioSlider,
  ErrorState,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui/Primitives';
import { VedanshCheckbox, VedanshSelect } from '../components/ui/Controls';
import type { VedanshSelectOption } from '../components/ui/Controls';

const VOICES_PER_PAGE = 9;

export default function VoiceStudioPage({ projectId }: { projectId: string }) {
  const {
    getProjectById,
    getProjectTakes,
    availableLanguages,
    availableVoices,
    availableTtsModels,
    favoriteVoices,
    toggleFavoriteVoice,
    settings,
    updateProjectFields,
    detectScriptLanguage,
    translateProjectScript,
    applyLanguageVersion,
    switchLanguageVersion,
    generateVoiceover,
    regenerateSceneAudio,
    deleteTakeRecord,
    translatingProjectId,
    synthesizingProjectId,
    regeneratingSceneId,
    navigate,
    confirmAction,
    pushToast,
  } = useStudio();

  const project = getProjectById(projectId);
  const projectTakes = getProjectTakes(projectId);
  const activeTake =
    projectTakes.find((t) => t.id === project?.activeTakeId) ?? projectTakes[0] ?? null;

  // Voice library UI state
  const [voiceSearch, setVoiceSearch] = useState('');
  const [activeTag, setActiveTag] = useState<VoiceFilterTag>('all');
  const [voicePage, setVoicePage] = useState(1);

  // Voice preview playback state
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<VoiceId | null>(null);
  const [previewPlayingId, setPreviewPlayingId] = useState<VoiceId | null>(null);
  const [previewError, setPreviewError] = useState<{ voiceId: VoiceId; message: string } | null>(null);

  // Translation workflow state
  const [targetLang, setTargetLang] = useState<ScriptLanguage>('en-IN');
  const [isDetecting, setIsDetecting] = useState(false);
  const [draftTranslation, setDraftTranslation] = useState<{
    sourceLanguage: ScriptLanguage;
    targetLanguage: ScriptLanguage;
    scenes: ScriptScene[];
  } | null>(null);

  // Collapsible right-rail panels
  const [showGlossary, setShowGlossary] = useState(false);
  const [showSpeakers, setShowSpeakers] = useState(false);
  const [newTerm, setNewTerm] = useState('');
  const [newPronunciation, setNewPronunciation] = useState('');

  // Active take playback
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlayingTake, setIsPlayingTake] = useState(false);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
      previewAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    setVoicePage(1);
  }, [voiceSearch, activeTag]);

  if (!project) {
    return (
      <ErrorState
        title="Project not found"
        message="Unable to locate this project."
        onRetry={() => navigate({ page: 'dashboard' })}
      />
    );
  }

  const isSynthesizing = synthesizingProjectId === project.id;
  const isTranslating = translatingProjectId === project.id;
  const currentLangMeta = getLanguageOption(project.language);
  const sourceLang = project.sourceLanguage ?? project.language;
  const currentModel = project.ttsModel ?? settings.defaultTtsModel ?? 'gemini-3.8-flash-lite-tts';
  const delivery: DeliveryControls = clampDeliveryControls(project.delivery ?? DEFAULT_DELIVERY_CONTROLS);
  const glossary: PronunciationEntry[] = project.glossary ?? [];
  const speakerVoices: Partial<Record<SpeakerRoleId, VoiceId>> = {
    ...DEFAULT_SPEAKER_VOICES,
    ...project.speakerVoices,
    'main-narrator': project.voice,
  };
  const selectedVoice = getVoiceOption(project.voice) ?? availableVoices[0];
  const savedLanguageVersions = Object.values(project.languageVersions ?? {});

  const languageOptions = useMemo<Array<VedanshSelectOption<ScriptLanguage>>>(
    () =>
      availableLanguages.map((l) => ({
        value: l.code,
        label: l.label,
        meta: l.apiLanguageCode,
        description:
          l.nativeName !== l.label
            ? `${l.nativeName} · ${l.scriptName}`
            : `${l.regionLabel} · ${l.scriptName}`,
        keywords: `${l.nativeName} ${l.regionLabel} ${l.scriptName} ${l.code}`,
      })),
    [availableLanguages],
  );

  const modelOptions = useMemo<Array<VedanshSelectOption<TtsModelId>>>(
    () =>
      availableTtsModels.map((m) => ({
        value: m.id,
        label: m.label,
        meta: m.shortLabel,
        description: m.summary,
      })),
    [availableTtsModels],
  );

  const presetOptions = useMemo<Array<VedanshSelectOption<string>>>(
    () =>
      DELIVERY_PRESETS.map((p) => ({
        value: p.id,
        label: p.label,
        description: p.summary,
      })),
    [],
  );

  const modeOptions: Array<VedanshSelectOption<NarrationMode>> = [
    {
      value: 'single-take',
      label: 'Single Take',
      description: 'Continuous natural storytelling flow',
    },
    {
      value: 'scene-synced',
      label: 'Scene-Synced',
      description: 'Individual clips locked to scene windows',
    },
  ];

  const voiceSelectOptions = useMemo<Array<VedanshSelectOption<VoiceId>>>(
    () =>
      availableVoices.map((v) => ({
        value: v.id,
        label: v.name,
        meta: v.trait,
        description: v.shortLabel,
        keywords: `${v.trait} ${v.filterTags.join(' ')}`,
      })),
    [availableVoices],
  );

  const filteredVoices = useMemo(
    () => filterVoices(availableVoices, voiceSearch, activeTag, favoriteVoices),
    [availableVoices, voiceSearch, activeTag, favoriteVoices],
  );

  const totalPages = Math.max(1, Math.ceil(filteredVoices.length / VOICES_PER_PAGE));
  const safePage = Math.min(voicePage, totalPages);
  const pageVoices = filteredVoices.slice(
    (safePage - 1) * VOICES_PER_PAGE,
    safePage * VOICES_PER_PAGE,
  );

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setPreviewPlayingId(null);
  };

  const handlePreviewVoice = async (voice: GeminiVoiceOption) => {
    setPreviewError(null);
    if (previewPlayingId === voice.id) {
      stopPreview();
      return;
    }
    stopPreview();
    setPreviewLoadingId(voice.id);
    try {
      const res = await fetch('/api/voiceover/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voice: voice.id,
          language: project.language,
          ttsModel: currentModel,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.previewUrl) {
        throw new Error(data?.error || 'Voice preview could not be generated.');
      }
      const audio = new Audio(data.previewUrl);
      previewAudioRef.current = audio;
      audio.onended = () => setPreviewPlayingId(null);
      audio.onerror = () => {
        setPreviewPlayingId(null);
        setPreviewError({ voiceId: voice.id, message: 'Audio playback failed.' });
      };
      setPreviewPlayingId(voice.id);
      await audio.play();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Voice preview unavailable.';
      setPreviewError({ voiceId: voice.id, message: msg });
      setPreviewPlayingId(null);
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleDetectLanguage = async () => {
    const sample = project.scenes.map((s) => s.displayText).join(' ').trim();
    if (!sample) return;
    setIsDetecting(true);
    const detected = await detectScriptLanguage(sample);
    setIsDetecting(false);
    if (detected) {
      updateProjectFields(project.id, { sourceLanguage: detected.language });
      pushToast(
        'info',
        `Detected ${getLanguageOption(detected.language).label} (${detected.confidence} confidence).`,
      );
    }
  };

  const handleTranslate = async () => {
    if (targetLang === project.language && project.languageVersions?.[targetLang]) {
      pushToast('info', 'Choose a different output language to translate.');
      return;
    }
    const translated = await translateProjectScript(project.id, sourceLang, targetLang);
    if (translated && translated.length > 0) {
      setDraftTranslation({
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
        scenes: translated,
      });
    }
  };

  const updateDelivery = (patch: Partial<DeliveryControls>) => {
    updateProjectFields(project.id, {
      delivery: clampDeliveryControls({ ...delivery, ...patch }),
    });
  };

  const addGlossaryEntry = () => {
    const term = newTerm.trim();
    const pronunciation = newPronunciation.trim();
    if (!term || !pronunciation) return;
    const next: PronunciationEntry[] = [
      ...glossary,
      { id: `gloss-${Date.now().toString(36)}`, term, pronunciation },
    ].slice(0, 40);
    updateProjectFields(project.id, { glossary: next });
    setNewTerm('');
    setNewPronunciation('');
  };

  const removeGlossaryEntry = (id: string) => {
    updateProjectFields(project.id, {
      glossary: glossary.filter((g) => g.id !== id),
    });
  };

  const handleDeleteTake = async (takeId: string) => {
    const ok = await confirmAction({
      title: 'Delete this audio take?',
      description: 'This synthesized audio file will be removed from the project history.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (ok) await deleteTakeRecord(takeId);
  };

  const distinctRoles = Array.from(
    new Set(project.scenes.map((s) => s.speakerRole ?? 'main-narrator')),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Voice Studio"
        description={`Choose from 30 studio voices, translate "${project.title}" across languages, fine-tune delivery, and generate narration.`}
        actions={
          <PrimaryButton
            loading={isSynthesizing}
            disabled={isSynthesizing}
            onClick={() => generateVoiceover(project.id)}
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            {isSynthesizing ? 'Synthesizing…' : 'Generate Audio'}
          </PrimaryButton>
        }
      />

      {/* 3-Column Desktop Workspace */}
      <div className="grid items-start gap-5 xl:grid-cols-[256px_minmax(0,1fr)_304px]">
        {/* LEFT COLUMN — Language & Translation */}
        <section className="surface-card min-w-0 rounded-2xl p-5 space-y-5" aria-label="Language and translation">
          <div className="flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-[#e06834]" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-[#f4f3ef]">
              Language & Translation
            </h2>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#b4b4bc]">Source Language</span>
                <button
                  type="button"
                  disabled={isDetecting}
                  onClick={handleDetectLanguage}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#e06834] hover:text-[#eb7846] disabled:opacity-50"
                >
                  {isDetecting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  Detect
                </button>
              </div>
              <VedanshSelect
                id="vs-source-lang"
                value={sourceLang}
                options={languageOptions}
                searchable
                compact
                ariaLabel="Source language"
                onChange={(val) => updateProjectFields(project.id, { sourceLanguage: val })}
              />
            </div>

            <VedanshSelect
              id="vs-output-lang"
              label="Active Narration Language"
              value={project.language}
              options={languageOptions}
              searchable
              compact
              onChange={(val) => {
                const nextMeta = getLanguageOption(val);
                updateProjectFields(project.id, {
                  language: val,
                  useDevanagariForTts: nextMeta.supportsDevanagariToggle
                    ? project.useDevanagariForTts
                    : false,
                });
              }}
            />

            {currentLangMeta.supportsDevanagariToggle && (
              <VedanshCheckbox
                id="vs-devanagari"
                checked={project.useDevanagariForTts}
                onChange={(checked) =>
                  updateProjectFields(project.id, { useDevanagariForTts: checked })
                }
                label="Use Devanagari for TTS"
                description="Improves Hindi/Hinglish word stress and natural flow."
              />
            )}
          </div>

          {/* Translate workflow */}
          <div className="space-y-3 border-t border-white/[0.07] pt-4">
            <div className="flex items-center gap-1.5">
              <Languages className="h-3.5 w-3.5 text-[#a1a1aa]" aria-hidden="true" />
              <p className="text-[12px] font-medium text-[#d4d4d8]">Translate Script</p>
            </div>
            <VedanshSelect
              id="vs-target-lang"
              value={targetLang}
              options={languageOptions}
              searchable
              compact
              ariaLabel="Target translation language"
              onChange={(val) => setTargetLang(val)}
            />
            <SecondaryButton
              className="h-9 w-full text-xs"
              loading={isTranslating}
              disabled={isTranslating}
              onClick={handleTranslate}
            >
              <Languages className="h-3.5 w-3.5 text-[#e06834]" aria-hidden="true" />
              {isTranslating ? 'Translating…' : 'Translate & Review Diff'}
            </SecondaryButton>
            <p className="text-[11px] leading-relaxed text-[#767681]">
              Preserves facts, dates, names, and numbers. Your original script is always saved separately.
            </p>
          </div>

          {/* Saved Language Versions */}
          {savedLanguageVersions.length > 0 && (
            <div className="space-y-2 border-t border-white/[0.07] pt-4">
              <p className="text-[11.5px] font-medium text-[#a1a1aa]">Saved Versions</p>
              <div className="space-y-1.5">
                {savedLanguageVersions.map((ver) => {
                  const active = ver.language === project.language;
                  return (
                    <button
                      key={ver.language}
                      type="button"
                      onClick={() => switchLanguageVersion(project.id, ver.language)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'border-[#e06834]/50 bg-[#e06834]/10 text-[#f4f3ef]'
                          : 'border-white/[0.07] bg-[#111113] text-[#a1a1aa] hover:border-white/15 hover:text-[#f4f3ef]'
                      }`}
                    >
                      <span className="truncate font-medium">{ver.label}</span>
                      <span className="font-mono text-[10px] uppercase text-[#767681]">
                        {ver.scenes.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* CENTER COLUMN — 30-Voice Library */}
        <section className="surface-card min-w-0 rounded-2xl p-5 space-y-4" aria-label="Voice library">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#f4f3ef]">
                Voice Library
              </h2>
              <p className="text-[11.5px] text-[#767681]">
                {filteredVoices.length} of {availableVoices.length} official voices · Preview uses real Gemini TTS
              </p>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#767681]" />
              <input
                type="text"
                value={voiceSearch}
                onChange={(e) => setVoiceSearch(e.target.value)}
                placeholder="Search voices or traits…"
                aria-label="Search voice library"
                className="h-9 w-full rounded-[10px] border border-white/[0.1] bg-[#111114] pl-8 pr-3 text-xs text-[#f4f3ef] placeholder-[#767681] focus:border-[#e06834] focus:outline-none"
              />
            </div>
          </div>

          {/* Filter Strip */}
          <div className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-1">
            {VOICE_FILTER_TAGS.map((tag) => {
              const selected = activeTag === tag.id;
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => setActiveTag(tag.id)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                    selected
                      ? 'border-[#e06834]/60 bg-[#e06834]/15 text-[#f4f3ef]'
                      : 'border-white/[0.08] bg-[#111114] text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f3ef]'
                  }`}
                >
                  {tag.id === 'favorites' ? `Favorites (${favoriteVoices.length})` : tag.label}
                </button>
              );
            })}
          </div>

          {/* Voice Grid */}
          {pageVoices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 py-12 text-center text-xs text-[#767681]">
              No voices match your current search or filter.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {pageVoices.map((voice) => {
                const isSelected = project.voice === voice.id;
                const isFav = favoriteVoices.includes(voice.id);
                const isLoadingPreview = previewLoadingId === voice.id;
                const isPlayingPreview = previewPlayingId === voice.id;
                const hasError = previewError?.voiceId === voice.id;

                return (
                  <div
                    key={voice.id}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-[#e06834]/70 bg-[#e06834]/[0.07]'
                        : 'border-white/[0.08] bg-[#121215] hover:border-white/[0.18]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => updateProjectFields(project.id, { voice: voice.id })}
                      className="text-left focus-visible:outline-none"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-semibold text-[#f4f3ef]">
                            {voice.name}
                          </p>
                          <p className="mt-0.5 text-[11px] font-medium text-[#e06834]">
                            {voice.trait}
                          </p>
                        </div>
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label={isFav ? `Remove ${voice.name} from favorites` : `Save ${voice.name} to favorites`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleFavoriteVoice(voice.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              void toggleFavoriteVoice(voice.id);
                            }
                          }}
                          className={`rounded p-1 transition-colors ${
                            isFav ? 'text-[#e06834]' : 'text-[#5d5d66] hover:text-[#a1a1aa]'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-[#8e8e98]">
                        {voice.shortLabel}
                      </p>
                    </button>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                      <button
                        type="button"
                        disabled={isLoadingPreview}
                        onClick={() => handlePreviewVoice(voice)}
                        className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#1a1a1f] px-2.5 text-[11px] font-medium text-[#f4f3ef] transition-colors hover:border-white/25 disabled:opacity-50"
                      >
                        {isLoadingPreview ? (
                          <Loader2 className="h-3 w-3 animate-spin text-[#e06834]" />
                        ) : isPlayingPreview ? (
                          <Square className="h-3 w-3 text-[#e06834]" />
                        ) : (
                          <Play className="h-3 w-3 text-[#e06834]" />
                        )}
                        {isLoadingPreview ? 'Loading' : isPlayingPreview ? 'Stop' : 'Preview'}
                      </button>

                      <button
                        type="button"
                        onClick={() => updateProjectFields(project.id, { voice: voice.id })}
                        className={`shrink-0 text-[11px] font-medium transition-colors ${
                          isSelected ? 'text-[#e06834]' : 'text-[#a1a1aa] hover:text-[#f4f3ef]'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Use'}
                      </button>
                    </div>

                    {hasError && (
                      <p className="mt-2 text-[10.5px] leading-snug text-[#f0a5a5]">
                        {previewError.message}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-white/[0.07] pt-3">
              <p className="text-[11.5px] text-[#767681]">
                Page {safePage} of {totalPages}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setVoicePage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#141417] text-[#a1a1aa] hover:text-[#f4f3ef] disabled:opacity-35"
                  aria-label="Previous voices page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setVoicePage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#141417] text-[#a1a1aa] hover:text-[#f4f3ef] disabled:opacity-35"
                  aria-label="Next voices page"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN — Engine, Style, Delivery, Glossary, Speakers & Takes */}
        <section className="min-w-0 space-y-4" aria-label="Narration settings and takes">
          {/* Selected Voice & Model */}
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-white/[0.07] pb-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#767681]">
                  Selected Voice
                </p>
                <h3 className="mt-0.5 truncate font-display text-base font-semibold text-[#f4f3ef]">
                  {selectedVoice?.name ?? project.voice}
                </h3>
                <p className="text-[11.5px] text-[#e06834]">{selectedVoice?.trait ?? 'Narrator'}</p>
              </div>
              <span className="rounded-md bg-white/[0.06] px-2 py-1 font-mono text-[10.5px] text-[#b4b4bc]">
                {currentLangMeta.apiLanguageCode}
              </span>
            </div>

            <VedanshSelect
              id="vs-tts-model"
              label="TTS Model"
              value={currentModel}
              options={modelOptions}
              searchable={false}
              compact
              onChange={(val) => updateProjectFields(project.id, { ttsModel: val })}
            />

            <VedanshSelect
              id="vs-style-preset"
              label="Narration Style"
              value={project.presetId}
              options={presetOptions}
              searchable={false}
              compact
              onChange={(val) => updateProjectFields(project.id, { presetId: val })}
            />

            <VedanshSelect
              id="vs-mode"
              label="Synthesis Mode"
              value={project.mode}
              options={modeOptions}
              searchable={false}
              compact
              onChange={(val) => updateProjectFields(project.id, { mode: val })}
            />

            {/* Delivery Sliders */}
            <div className="space-y-3 border-t border-white/[0.07] pt-3.5">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#d4d4d8]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#a1a1aa]" />
                Delivery Controls
              </div>

              <AudioSlider
                id="vs-pace"
                label="Speaking Pace"
                valueLabel={`${delivery.pace.toFixed(2)}×`}
                value={delivery.pace}
                min={0.8}
                max={1.25}
                step={0.05}
                onChange={(val) => updateDelivery({ pace: val })}
              />

              <div className="grid grid-cols-2 gap-2.5">
                <VedanshSelect
                  id="vs-pause"
                  label="Pause Timing"
                  compact
                  searchable={false}
                  value={delivery.pauseDuration}
                  options={[
                    { value: 'tight', label: 'Tight' },
                    { value: 'natural', label: 'Natural' },
                    { value: 'measured', label: 'Measured' },
                  ]}
                  onChange={(val) => updateDelivery({ pauseDuration: val })}
                />
                <VedanshSelect
                  id="vs-expression"
                  label="Expression"
                  compact
                  searchable={false}
                  value={delivery.expression}
                  options={[
                    { value: 'restrained', label: 'Restrained' },
                    { value: 'balanced', label: 'Balanced' },
                    { value: 'expressive', label: 'Expressive' },
                  ]}
                  onChange={(val) => updateDelivery({ expression: val })}
                />
                <VedanshSelect
                  id="vs-tone"
                  label="Tone"
                  compact
                  searchable={false}
                  value={delivery.tone}
                  options={[
                    { value: 'warm', label: 'Warm' },
                    { value: 'neutral', label: 'Neutral' },
                    { value: 'authoritative', label: 'Authoritative' },
                    { value: 'curious', label: 'Curious' },
                    { value: 'gentle', label: 'Gentle' },
                  ]}
                  onChange={(val) => updateDelivery({ tone: val })}
                />
                <VedanshSelect
                  id="vs-intensity"
                  label="Intensity"
                  compact
                  searchable={false}
                  value={delivery.emotionalIntensity}
                  options={[
                    { value: 'low', label: 'Low' },
                    { value: 'medium', label: 'Medium' },
                    { value: 'high', label: 'High' },
                  ]}
                  onChange={(val) => updateDelivery({ emotionalIntensity: val })}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="vs-emphasis" className="block text-[12px] font-medium text-[#b4b4bc]">
                  Emphasis Words
                </label>
                <input
                  id="vs-emphasis"
                  type="text"
                  value={delivery.emphasisWords}
                  onChange={(e) => updateDelivery({ emphasisWords: e.target.value })}
                  placeholder="e.g., 1932, twenty thousand, climax"
                  className="h-9 w-full rounded-[10px] border border-white/[0.1] bg-[#141417] px-3 text-xs text-[#f4f3ef] placeholder-[#686872] focus:border-[#e06834] focus:outline-none"
                />
              </div>

              {project.mediaKind !== 'audio-only' && (
                <VedanshCheckbox
                  id="vs-autofit"
                  checked={project.autoFitToTarget}
                  onChange={(checked) =>
                    updateProjectFields(project.id, { autoFitToTarget: checked })
                  }
                  label="Auto-fit to video duration"
                  description={`Matches narration cleanly to ${project.durationSec.toFixed(1)}s.`}
                />
              )}
            </div>

            {/* Pronunciation Glossary (collapsible) */}
            <div className="border-t border-white/[0.07] pt-3">
              <button
                type="button"
                onClick={() => setShowGlossary((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-medium text-[#d4d4d8]"
              >
                <span>Pronunciation Glossary ({glossary.length})</span>
                {showGlossary ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showGlossary && (
                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newTerm}
                      onChange={(e) => setNewTerm(e.target.value)}
                      placeholder="Term (e.g. ISRO)"
                      className="h-8 rounded-lg border border-white/10 bg-[#111114] px-2.5 text-xs text-[#f4f3ef] placeholder-[#686872] focus:border-[#e06834] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newPronunciation}
                      onChange={(e) => setNewPronunciation(e.target.value)}
                      placeholder="Say as (iss-roh)"
                      className="h-8 rounded-lg border border-white/10 bg-[#111114] px-2.5 text-xs text-[#f4f3ef] placeholder-[#686872] focus:border-[#e06834] focus:outline-none"
                    />
                  </div>
                  <SecondaryButton className="h-8 w-full text-xs" onClick={addGlossaryEntry}>
                    <Plus className="h-3.5 w-3.5" />
                    Add Term
                  </SecondaryButton>
                  {glossary.length > 0 && (
                    <ul className="space-y-1.5">
                      {glossary.map((g) => (
                        <li
                          key={g.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#111114] px-2.5 py-1.5 text-[11.5px]"
                        >
                          <span className="truncate text-[#f4f3ef]">
                            {g.term} <span className="text-[#767681]">→</span>{' '}
                            <span className="text-[#c8bba8]">{g.pronunciation}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => removeGlossaryEntry(g.id)}
                            aria-label={`Remove ${g.term}`}
                            className="text-[#767681] hover:text-[#e25c5c]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Multi-Speaker Role Mapping (collapsible) */}
            <div className="border-t border-white/[0.07] pt-3">
              <button
                type="button"
                onClick={() => setShowSpeakers((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-medium text-[#d4d4d8]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-[#a1a1aa]" />
                  Multi-Speaker Voices ({distinctRoles.length})
                </span>
                {showSpeakers ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showSpeakers && (
                <div className="mt-3 space-y-2.5">
                  <p className="text-[11px] leading-relaxed text-[#767681]">
                    Assign speaker roles per scene in Script Editor. Dual-speaker scripts use native Gemini 3.8 Flash TTS dialogue when selected.
                  </p>
                  {SPEAKER_ROLES.map((role) => (
                    <VedanshSelect
                      key={role.id}
                      id={`vs-role-${role.id}`}
                      label={role.label}
                      compact
                      searchable
                      value={speakerVoices[role.id] ?? project.voice}
                      options={voiceSelectOptions}
                      onChange={(val) => {
                        if (role.id === 'main-narrator') {
                          updateProjectFields(project.id, {
                            voice: val,
                            speakerVoices: { ...speakerVoices, 'main-narrator': val },
                          });
                        } else {
                          updateProjectFields(project.id, {
                            speakerVoices: { ...speakerVoices, [role.id]: val },
                          });
                        }
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Active Take Preview & Takes List */}
          <div className="surface-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#f4f3ef]">
                Active Take & History
              </h3>
              <span className="font-mono text-[11px] text-[#767681]">
                {projectTakes.length} saved
              </span>
            </div>

            {activeTake ? (
              <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#111114] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#f4f3ef]">
                      {getVoiceOption(activeTake.voice)?.name ?? activeTake.voice} · {getLanguageOption(activeTake.language).label}
                    </p>
                    <p className="font-mono text-[10.5px] text-[#767681]">
                      {formatCompactSec(activeTake.durationSec)} · {formatRelativeDate(activeTake.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const a = activeAudioRef.current;
                        if (!a) return;
                        if (isPlayingTake) {
                          a.pause();
                          setIsPlayingTake(false);
                        } else {
                          void a.play();
                          setIsPlayingTake(true);
                        }
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#e06834] text-[#fffaf7] hover:bg-[#eb7846]"
                      aria-label={isPlayingTake ? 'Pause active take' : 'Play active take'}
                    >
                      {isPlayingTake ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </button>
                    <a
                      href={`${activeTake.audioUrl}?download=1`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1a1a1f] text-[#a1a1aa] hover:text-[#f4f3ef]"
                      aria-label="Download active take WAV"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
                <audio
                  ref={activeAudioRef}
                  src={activeTake.audioUrl}
                  onEnded={() => setIsPlayingTake(false)}
                  className="hidden"
                />
                <div className="flex h-10 items-end gap-[2px] overflow-hidden rounded-lg bg-[#0a0a0c] px-1.5 py-1">
                  {activeTake.peaks.slice(0, 64).map((p, idx) => (
                    <div
                      key={idx}
                      className="flex-1 rounded-full bg-[#e06834]/75"
                      style={{ height: `${Math.max(12, Math.round(p * 100))}%` }}
                    />
                  ))}
                </div>
                {activeTake.mode === 'scene-synced' && activeTake.sceneAudios && activeTake.sceneAudios.length > 0 && (
                  <div className="space-y-1.5 border-t border-white/[0.06] pt-2">
                    <p className="text-[10.5px] font-medium text-[#767681]">
                      Scene Redo (locked narrator voice)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeTake.sceneAudios.map((sa, idx) => (
                        <button
                          key={sa.sceneId}
                          type="button"
                          disabled={regeneratingSceneId !== null}
                          onClick={() => regenerateSceneAudio(project.id, activeTake.id, sa.sceneId)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#18181c] px-2 py-1 text-[10.5px] text-[#d4d4d8] hover:border-white/25 disabled:opacity-45"
                        >
                          <RefreshCw
                            className={`h-2.5 w-2.5 ${regeneratingSceneId === sa.sceneId ? 'animate-spin text-[#e06834]' : ''}`}
                          />
                          S{idx + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-[#767681]">
                No audio takes yet. Choose a voice and click Generate Audio.
              </p>
            )}

            {projectTakes.length > 1 && (
              <ul className="max-h-48 space-y-1.5 overflow-y-auto pt-1">
                {projectTakes.slice(0, 8).map((take) => {
                  const isActive = take.id === activeTake?.id;
                  return (
                    <li
                      key={take.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11.5px] ${
                        isActive
                          ? 'border-[#e06834]/40 bg-[#e06834]/10 text-[#f4f3ef]'
                          : 'border-white/[0.06] bg-[#111114] text-[#a1a1aa]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updateProjectFields(project.id, { activeTakeId: take.id })}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate font-medium text-[#f4f3ef]">
                          {getVoiceOption(take.voice)?.name ?? take.voice} · {getLanguageOption(take.language).label}
                        </p>
                        <p className="font-mono text-[10px] text-[#767681]">
                          {formatCompactSec(take.durationSec)} · {formatRelativeDate(take.createdAt)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTake(take.id)}
                        aria-label="Delete take"
                        className="p-1 text-[#767681] hover:text-[#e25c5c]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Translation Diff & Review Modal */}
      {draftTranslation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Review translated script"
        >
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#16161a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
                  Review Translation: {getLanguageOption(draftTranslation.sourceLanguage).label} →{' '}
                  {getLanguageOption(draftTranslation.targetLanguage).label}
                </h2>
                <p className="text-xs text-[#8e8e98]">
                  Edit any line before saving. Your original script remains safely preserved as a separate version.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftTranslation(null)}
                className="rounded-lg p-1.5 text-[#a1a1aa] hover:bg-white/[0.06] hover:text-[#f4f3ef]"
                aria-label="Close translation review"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {draftTranslation.scenes.map((scene, idx) => {
                const orig = project.scenes[idx];
                return (
                  <div
                    key={scene.id}
                    className="grid gap-3 rounded-xl border border-white/[0.08] bg-[#111114] p-4 sm:grid-cols-2"
                  >
                    <div>
                      <p className="text-[11px] font-medium text-[#767681]">
                        Original · Scene {idx + 1}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#b4b4bc]">
                        {orig?.displayText}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-medium text-[#e06834]">
                        {getLanguageOption(draftTranslation.targetLanguage).label} (editable)
                      </label>
                      <textarea
                        rows={2}
                        value={scene.displayText}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftTranslation((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  scenes: prev.scenes.map((s) =>
                                    s.id === scene.id
                                      ? {
                                          ...s,
                                          displayText: val,
                                          ttsText:
                                            draftTranslation.targetLanguage === 'hinglish'
                                              ? s.ttsText
                                              : val,
                                        }
                                      : s,
                                  ),
                                }
                              : null,
                          );
                        }}
                        className="w-full rounded-lg border border-white/10 bg-[#18181c] px-2.5 py-2 text-xs text-[#f4f3ef] focus:border-[#e06834] focus:outline-none font-devanagari"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] px-6 py-4">
              <SecondaryButton onClick={() => setDraftTranslation(null)}>
                Cancel
              </SecondaryButton>
              <PrimaryButton
                onClick={() => {
                  applyLanguageVersion(
                    project.id,
                    draftTranslation.targetLanguage,
                    draftTranslation.scenes,
                  );
                  setDraftTranslation(null);
                }}
              >
                Save as {getLanguageOption(draftTranslation.targetLanguage).label} Version
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
