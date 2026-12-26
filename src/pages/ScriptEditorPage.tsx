/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Mic,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  DEFAULT_SCENES,
  DELIVERY_PRESETS,
  SPEAKER_ROLES,
  addSceneAfter,
  buildFullScriptText,
  computeTotalEstimatedDuration,
  countWords,
  estimateSceneDuration,
  formatTimecode,
  getLanguageOption,
  getPacingStatus,
  getSceneWindowSec,
  removeSceneById,
} from '../lib/voiceover';
import type { SpeakerRoleId } from '../lib/voiceover';
import {
  ErrorState,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui/Primitives';
import { VedanshSelect } from '../components/ui/Controls';
import type { VedanshSelectOption } from '../components/ui/Controls';

export default function ScriptEditorPage({ projectId }: { projectId: string }) {
  const {
    getProjectById,
    getProjectTakes,
    updateProjectScene,
    replaceProjectScenes,
    switchLanguageVersion,
    regenerateSceneAudio,
    regeneratingSceneId,
    flushPendingSave,
    confirmAction,
    pushToast,
    navigate,
  } = useStudio();

  const project = getProjectById(projectId);
  const projectTakes = getProjectTakes(projectId);
  const activeTake =
    projectTakes.find((t) => t.id === project?.activeTakeId) ?? projectTakes[0] ?? null;

  const [editMode, setEditMode] = useState<'roman' | 'devanagari'>('roman');
  const [copiedFull, setCopiedFull] = useState(false);
  const [copiedSceneId, setCopiedSceneId] = useState<string | null>(null);
  const clipAudioRef = useRef<HTMLAudioElement | null>(null);

  const preset = useMemo(
    () => DELIVERY_PRESETS.find((p) => p.id === project?.presetId) ?? DELIVERY_PRESETS[0],
    [project?.presetId],
  );

  if (!project) {
    return (
      <ErrorState
        title="Project not found"
        message="Unable to locate this script project."
        onRetry={() => navigate({ page: 'dashboard' })}
      />
    );
  }

  const langMeta = getLanguageOption(project.language);
  const supportsDevanagari = langMeta.supportsDevanagariToggle;
  const effectiveEditMode = supportsDevanagari ? editMode : 'roman';
  const savedVersions = Object.values(project.languageVersions ?? {});

  const speakerRoleOptions: Array<VedanshSelectOption<SpeakerRoleId>> = SPEAKER_ROLES.map((r) => ({
    value: r.id,
    label: r.label,
    description: r.description,
  }));

  const totalWords = project.scenes.reduce(
    (sum, s) => sum + countWords(effectiveEditMode === 'devanagari' ? s.ttsText : s.displayText),
    0,
  );
  const estTotalSec = computeTotalEstimatedDuration(project.scenes, preset.wordsPerSecond);
  const pacing = getPacingStatus(estTotalSec, project.durationSec);
  const pacingText =
    pacing === 'over'
      ? 'Slightly long'
      : pacing === 'ideal'
      ? `Matches ${project.durationSec.toFixed(0)}s`
      : 'Comfortable breathing room';
  const pacingClass =
    pacing === 'over' ? 'text-[#e25c5c]' : pacing === 'ideal' ? 'text-[#3fb68b]' : 'text-[#c8bba8]';

  const sceneAudioMap = new Map((activeTake?.sceneAudios ?? []).map((a) => [a.sceneId, a]));

  const handleCopyFull = async () => {
    try {
      await navigator.clipboard.writeText(buildFullScriptText(project.scenes, editMode === 'devanagari'));
      setCopiedFull(true);
      setTimeout(() => setCopiedFull(false), 1800);
      pushToast('success', 'Copied full script to clipboard.');
    } catch {
      pushToast('error', 'Could not access clipboard.');
    }
  };

  const handleCopyScene = async (sceneId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSceneId(sceneId);
      setTimeout(() => setCopiedSceneId(null), 1500);
    } catch {
      pushToast('error', 'Could not copy scene text.');
    }
  };

  const handleReset = async () => {
    if (!project.isDefault) return;
    const ok = await confirmAction({
      title: 'Reset script to default?',
      description: 'Your edited narration lines for this demo documentary will be replaced with the original Emu War script.',
      confirmLabel: 'Reset Script',
      destructive: true,
    });
    if (ok) {
      replaceProjectScenes(project.id, DEFAULT_SCENES.map((s) => ({ ...s })));
      await flushPendingSave();
      pushToast('info', 'Script reset to original default lines.');
    }
  };

  const handleRemoveScene = async (sceneId: string, label: string) => {
    if (project.scenes.length <= 1) return;
    const ok = await confirmAction({
      title: `Remove "${label}"?`,
      description: 'Its time window will merge cleanly into the adjacent scene.',
      confirmLabel: 'Remove Scene',
      destructive: true,
    });
    if (ok) {
      replaceProjectScenes(project.id, removeSceneById(project.scenes, sceneId));
    }
  };

  const playClip = (audioUrl: string) => {
    clipAudioRef.current?.pause();
    const audio = new Audio(audioUrl);
    clipAudioRef.current = audio;
    audio.play().catch(() => {});
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Script Editor"
        description={`Craft scene-by-scene narration for "${project.title}". Changes auto-save continuously to server storage.`}
        actions={
          <>
            <SecondaryButton onClick={flushPendingSave}>
              <Save className="h-4 w-4 text-[#a1a1aa]" aria-hidden="true" />
              Save
            </SecondaryButton>
            <PrimaryButton onClick={() => navigate({ page: 'voice', projectId: project.id })}>
              <Mic className="h-4 w-4" aria-hidden="true" />
              Voice Studio
            </PrimaryButton>
          </>
        }
      />

      {/* Editor Toolbar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#a1a1aa]">
          <span className="font-mono tabular-nums text-[#f4f3ef]">{totalWords} words</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            Est. {estTotalSec.toFixed(1)}s / {project.durationSec.toFixed(1)}s
          </span>
          <span aria-hidden="true">·</span>
          <span className={`font-medium ${pacingClass}`}>{pacingText}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {savedVersions.length > 1 && (
            <VedanshSelect
              id="se-version-switcher"
              compact
              searchable={false}
              value={project.language}
              options={savedVersions.map((v) => ({
                value: v.language,
                label: v.label,
              }))}
              ariaLabel="Switch saved script language version"
              onChange={(lang) => switchLanguageVersion(project.id, lang)}
              className="w-44"
            />
          )}

          {supportsDevanagari && (
            <div
              role="group"
              aria-label="Script mode"
              className="flex items-center rounded-lg border border-white/[0.08] bg-[#0e0e10] p-0.5"
            >
              <button
                type="button"
                aria-pressed={effectiveEditMode === 'roman'}
                onClick={() => setEditMode('roman')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  effectiveEditMode === 'roman'
                    ? 'bg-[#222227] text-[#f4f3ef]'
                    : 'text-[#a1a1aa] hover:text-[#f4f3ef]'
                }`}
              >
                {project.language === 'hinglish' ? 'Roman Hinglish' : 'Display Script'}
              </button>
              <button
                type="button"
                aria-pressed={effectiveEditMode === 'devanagari'}
                onClick={() => setEditMode('devanagari')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  effectiveEditMode === 'devanagari'
                    ? 'bg-[#222227] text-[#f4f3ef]'
                    : 'text-[#a1a1aa] hover:text-[#f4f3ef]'
                }`}
              >
                Devanagari TTS
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyFull}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1c1c20] px-3 text-xs font-medium text-[#f4f3ef] hover:border-white/20"
          >
            {copiedFull ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#3fb68b]" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#a1a1aa]" aria-hidden="true" />
                Copy Full Script
              </>
            )}
          </button>

          {project.isDefault && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1c1c20] px-3 text-xs font-medium text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f3ef]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Spacious Scene-by-Scene List */}
      <div className="space-y-4">
        {project.scenes.map((scene, idx) => {
          const field = effectiveEditMode === 'devanagari' ? 'ttsText' : 'displayText';
          const value = effectiveEditMode === 'devanagari' ? scene.ttsText : scene.displayText;
          const windowSec = getSceneWindowSec(scene);
          const estSec = estimateSceneDuration(scene.displayText || scene.ttsText, preset.wordsPerSecond);
          const clipMeta = sceneAudioMap.get(scene.id);
          const displayDur = clipMeta?.durationSec ?? estSec;
          const isOver = displayDur > windowSec + 0.25;
          const isRedoing = regeneratingSceneId === scene.id;

          return (
            <section
              key={scene.id}
              aria-label={`Scene ${scene.index}`}
              className="surface-card rounded-2xl p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#e06834] shrink-0">
                    {String(scene.index).padStart(2, '0')}
                  </span>
                  <label htmlFor={`scene-title-${scene.id}`} className="sr-only">
                    Scene {scene.index} title
                  </label>
                  <input
                    id={`scene-title-${scene.id}`}
                    type="text"
                    maxLength={60}
                    value={scene.label}
                    onChange={(e) =>
                      updateProjectScene(project.id, scene.id, { label: e.target.value })
                    }
                    className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 font-display text-base font-semibold text-[#f4f3ef] hover:border-white/10 focus:border-[#e06834] focus:bg-[#0e0e10] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="font-mono text-xs tabular-nums text-[#767681]">
                    {formatTimecode(scene.startSec)}–{formatTimecode(scene.endSec)}
                  </span>
                  <span aria-hidden="true" className="text-[#52525b]">·</span>
                  <span className={`font-mono text-xs tabular-nums ${isOver ? 'text-[#e25c5c]' : 'text-[#a1a1aa]'}`}>
                    {clipMeta ? `${clipMeta.durationSec.toFixed(2)}s` : `~${estSec.toFixed(1)}s`} / {windowSec.toFixed(2)}s
                  </span>

                  <button
                    type="button"
                    onClick={() => handleCopyScene(scene.id, value)}
                    aria-label={`Copy scene ${scene.index} text`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1c1c20] text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f3ef]"
                  >
                    {copiedSceneId === scene.id ? (
                      <Check className="h-3.5 w-3.5 text-[#3fb68b]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>

                  {clipMeta && (
                    <button
                      type="button"
                      onClick={() => playClip(clipMeta.audioUrl)}
                      aria-label={`Play scene ${scene.index} clip`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1c1c20] px-2.5 text-xs text-[#f4f3ef] hover:border-white/20"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      Clip
                    </button>
                  )}

                  {activeTake?.mode === 'scene-synced' && (
                    <button
                      type="button"
                      disabled={isRedoing || regeneratingSceneId !== null}
                      onClick={() => regenerateSceneAudio(project.id, activeTake.id, scene.id)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1c1c20] px-2.5 text-xs text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f3ef] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${isRedoing ? 'animate-spin' : ''}`} aria-hidden="true" />
                      {isRedoing ? 'Updating…' : 'Redo'}
                    </button>
                  )}

                  {project.scenes.length < 12 && windowSec >= 1.2 && (
                    <button
                      type="button"
                      onClick={() =>
                        replaceProjectScenes(
                          project.id,
                          addSceneAfter(project.scenes, idx, project.durationSec),
                        )
                      }
                      aria-label={`Split and add scene after ${scene.label}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1c1c20] text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f3ef]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}

                  {project.scenes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveScene(scene.id, scene.label)}
                      aria-label={`Remove scene ${scene.index}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1c1c20] text-[#767681] hover:border-[#e25c5c]/40 hover:text-[#e25c5c]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {scene.onScreenText && (
                <p className="mt-3 text-xs text-[#767681]">
                  On-screen text: <span className="text-[#a1a1aa]">{scene.onScreenText}</span>
                </p>
              )}

              <div className="mt-3 space-y-1.5">
                <label
                  htmlFor={`scene-narration-${scene.id}`}
                  className="text-xs font-medium text-[#a1a1aa]"
                >
                  Narration ({effectiveEditMode === 'devanagari' ? 'Devanagari TTS' : langMeta.label})
                </label>
                <textarea
                  id={`scene-narration-${scene.id}`}
                  rows={2}
                  maxLength={420}
                  value={value}
                  onChange={(e) =>
                    updateProjectScene(project.id, scene.id, {
                      [field]: e.target.value,
                      ...(!supportsDevanagari ? { ttsText: e.target.value } : {}),
                    })
                  }
                  className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#0e0e10] px-4 py-3 text-[15px] leading-relaxed text-[#f4f3ef] placeholder:text-[#52525b] focus:border-[#e06834] focus:outline-none font-devanagari"
                />
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_200px] sm:items-end">
                <div className="space-y-1.5">
                  <label
                    htmlFor={`scene-direction-${scene.id}`}
                    className="text-xs font-medium text-[#767681]"
                  >
                    Delivery / Pronunciation Cue (never read aloud)
                  </label>
                  <input
                    id={`scene-direction-${scene.id}`}
                    type="text"
                    maxLength={220}
                    value={scene.direction}
                    onChange={(e) =>
                      updateProjectScene(project.id, scene.id, { direction: e.target.value })
                    }
                    className="h-9 w-full rounded-lg border border-white/[0.07] bg-[#111113] px-3 text-xs text-[#c8bba8] placeholder:text-[#52525b] focus:border-[#e06834] focus:outline-none"
                  />
                </div>
                <VedanshSelect
                  id={`scene-speaker-${scene.id}`}
                  label="Speaker Role"
                  compact
                  searchable={false}
                  value={scene.speakerRole ?? 'main-narrator'}
                  options={speakerRoleOptions}
                  onChange={(val) =>
                    updateProjectScene(project.id, scene.id, { speakerRole: val })
                  }
                />
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
