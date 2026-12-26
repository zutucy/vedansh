/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useState } from 'react';
import {
  FileText,
  Mic,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { formatTimecode } from '../lib/voiceover';
import { StudioPlayer } from '../components/studio/StudioPlayer';
import {
  ErrorState,
  PageHeader,
  SecondaryButton,
  StatusText,
} from '../components/ui/Primitives';

export default function PreviewStudioPage({ projectId }: { projectId: string }) {
  const {
    getProjectById,
    getProjectTakes,
    settings,
    updateProjectMix,
    analyzeProject,
    analyzingProjectId,
    navigate,
  } = useStudio();

  const project = getProjectById(projectId);
  const projectTakes = getProjectTakes(projectId);
  const activeTake =
    projectTakes.find((t) => t.id === project?.activeTakeId) ?? projectTakes[0] ?? null;

  const [showCaptions, setShowCaptions] = useState(settings.defaultShowCaptions);
  const [topicInput, setTopicInput] = useState(project?.topicHint ?? '');

  if (!project) {
    return (
      <ErrorState
        title="Project not found"
        message="This project may have been removed. Return to the dashboard to open another project."
        onRetry={() => navigate({ page: 'dashboard' })}
      />
    );
  }

  const isAnalyzing = analyzingProjectId === project.id;

  return (
    <div className="space-y-6">
      <PageHeader
        title={project.title}
        description={project.summary}
        actions={
          <>
            <SecondaryButton onClick={() => navigate({ page: 'script', projectId: project.id })}>
              <FileText className="h-4 w-4 text-[#a1a1aa]" aria-hidden="true" />
              Edit Script
            </SecondaryButton>
            <SecondaryButton onClick={() => navigate({ page: 'voice', projectId: project.id })}>
              <Mic className="h-4 w-4 text-[#a1a1aa]" aria-hidden="true" />
              Voice Studio
            </SecondaryButton>
            <SecondaryButton onClick={() => navigate({ page: 'mix-export', projectId: project.id })}>
              <SlidersHorizontal className="h-4 w-4 text-[#e06834]" aria-hidden="true" />
              Mix & Export
            </SecondaryButton>
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)]">
        {/* Focused Central Monitor */}
        <section className="surface-card rounded-2xl p-5 sm:p-6" aria-label="Media preview">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#a1a1aa]">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
              {project.mediaKind === 'audio-only' || !project.videoUrl ? (
                <>
                  <span>Audio Only</span>
                  <span aria-hidden="true">·</span>
                  <span>{project.durationSec.toFixed(2)}s</span>
                  <span aria-hidden="true">·</span>
                  <span>{project.scenes.length} sections</span>
                </>
              ) : (
                <>
                  <span>{project.width}×{project.height}</span>
                  <span aria-hidden="true">·</span>
                  <span>{project.fps} fps</span>
                  <span aria-hidden="true">·</span>
                  <span>{project.durationSec.toFixed(2)}s</span>
                  <span aria-hidden="true">·</span>
                  <span>{project.scenes.length} cuts</span>
                </>
              )}
            </div>
            <StatusText status={project.status} />
          </div>

          {project.mediaKind === 'audio-only' || !project.videoUrl ? (
            <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-white/[0.08] bg-[#111114] px-6 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e06834]/15 text-[#e06834]">
                <Mic className="h-7 w-7" aria-hidden="true" />
              </div>
              <div>
                <p className="font-display text-base font-semibold text-[#f4f3ef]">
                  Audio-Only Project
                </p>
                <p className="mt-1 text-xs text-[#8e8e98]">
                  {activeTake
                    ? `Active narration ready (${activeTake.durationSec.toFixed(2)}s).`
                    : 'Generate narration in Voice Studio or upload an audio file.'}
                </p>
              </div>
              {activeTake && (
                <audio controls src={activeTake.audioUrl} className="mt-2 h-10 w-full max-w-md" />
              )}
            </div>
          ) : (
            <StudioPlayer
              project={project}
              activeTake={activeTake}
              showCaptions={showCaptions}
              onToggleCaptions={() => setShowCaptions((p) => !p)}
              onToggleOriginalAudio={() =>
                updateProjectMix(project.id, { sfxVolume: project.mix.sfxVolume > 0.005 ? 0 : 0.3 })
              }
            />
          )}
        </section>

        {/* Side Scene Overview + AI Re-analyze */}
        <aside className="space-y-6">
          {project.mediaKind !== 'audio-only' && Boolean(project.videoUrl) && (
            <section className="surface-card rounded-2xl p-5" aria-label="AI re-analysis">
              <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
                AI Scene Analysis
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#a1a1aa]">
                Re-inspect the video frames with Gemini to refresh scene titles and starter narration lines.
              </p>
              <div className="mt-3.5 space-y-2.5">
                <label htmlFor="preview-topic-hint" className="sr-only">
                  Optional topic hint
                </label>
                <input
                  id="preview-topic-hint"
                  type="text"
                  value={topicInput}
                  disabled={isAnalyzing}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder="Optional context hint for AI analysis"
                  className="h-9 w-full rounded-lg border border-white/10 bg-[#0e0e10] px-3 text-xs text-[#f4f3ef] placeholder:text-[#5d5d66] focus:border-[#e06834] focus:outline-none"
                />
                <SecondaryButton
                  className="w-full h-9 text-xs"
                  loading={isAnalyzing}
                  onClick={() => analyzeProject(project.id, topicInput)}
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#e06834]" aria-hidden="true" />
                  {isAnalyzing ? 'Analyzing Video…' : 'AI Re-analyze'}
                </SecondaryButton>
              </div>
            </section>
          )}

          <section className="surface-card rounded-2xl p-5" aria-label="Scene overview">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
                Scene Overview
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#767681]">
                {project.scenes.length} scenes
              </span>
            </div>

            <ol className="mt-2 divide-y divide-white/[0.06]">
              {project.scenes.map((scene) => (
                <li key={scene.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-[#f4f3ef]">
                      <span className="mr-2 font-mono text-xs tabular-nums text-[#e06834]">
                        {String(scene.index).padStart(2, '0')}
                      </span>
                      {scene.label}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#767681] shrink-0">
                      {formatTimecode(scene.startSec)}–{formatTimecode(scene.endSec)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#a1a1aa]">
                    {scene.displayText}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
