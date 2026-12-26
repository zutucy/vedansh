/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Mic,
  RotateCcw,
  Subtitles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  createDefaultMix,
  cuesFromScenes,
  formatBytes,
  formatRelativeDate,
} from '../lib/voiceover';
import type { ExportKind, SubtitleCue } from '../lib/voiceover';
import { StudioPlayer } from '../components/studio/StudioPlayer';
import {
  AudioSlider,
  ErrorState,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui/Primitives';
import { VedanshCheckbox } from '../components/ui/Controls';

export default function MixExportPage({ projectId }: { projectId: string }) {
  const {
    getProjectById,
    getProjectTakes,
    getProjectExports,
    settings,
    updateProjectMix,
    updateProjectFields,
    runExport,
    exportSubtitles,
    deleteExportItem,
    exportingState,
    capabilities,
    confirmAction,
    navigate,
  } = useStudio();

  const project = getProjectById(projectId);
  const projectTakes = getProjectTakes(projectId);
  const projectExports = getProjectExports(projectId);
  const activeTake =
    projectTakes.find((t) => t.id === project?.activeTakeId) ?? projectTakes[0] ?? null;

  const [showCaptions, setShowCaptions] = useState(settings.defaultShowCaptions);
  const [embedSubtitles, setEmbedSubtitles] = useState(false);

  const cues = useMemo<SubtitleCue[]>(() => {
    if (!project) return [];
    return project.subtitles && project.subtitles.length > 0
      ? project.subtitles
      : cuesFromScenes(project.scenes);
  }, [project]);

  if (!project) {
    return (
      <ErrorState
        title="Project not found"
        message="Unable to locate this project."
        onRetry={() => navigate({ page: 'dashboard' })}
      />
    );
  }

  const isAudioOnly = project.mediaKind === 'audio-only' || !project.videoUrl;
  const mix = project.mix;
  const trimDur = Math.max(0.5, mix.trimEndSec - mix.trimStartSec);
  const isExportBusy = exportingState !== null;
  const activeExportKind = exportingState?.projectId === project.id ? exportingState.kind : null;

  const updateCueText = (id: string, text: string) => {
    const next = cues.map((c) => (c.id === id ? { ...c, text } : c));
    updateProjectFields(project.id, { subtitles: next });
  };

  const resetCuesFromScript = () => {
    updateProjectFields(project.id, { subtitles: cuesFromScenes(project.scenes) });
  };

  const handleDeleteExport = async (exportId: string, filename: string) => {
    const ok = await confirmAction({
      title: `Remove "${filename}"?`,
      description: 'The exported file will be removed from server history.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (ok) await deleteExportItem(exportId);
  };

  const renderExportKindLabel = (kind: ExportKind) => {
    if (kind === 'merged') return 'Video + Audio (MP4)';
    if (kind === 'audio') return 'Audio Only (WAV)';
    if (kind === 'srt') return 'Subtitles (SRT)';
    if (kind === 'vtt') return 'Subtitles (VTT)';
    return 'Video Only (MP4)';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mix & Export"
        description={
          isAudioOnly
            ? `Balance and export your audio-only narration and subtitles for "${project.title}".`
            : `Fine-tune audio balance, trim timing, subtitles, and export MP4, WAV, SRT, or VTT masters for "${project.title}".`
        }
        actions={
          <SecondaryButton onClick={() => updateProjectMix(project.id, createDefaultMix(project.durationSec))}>
            <RotateCcw className="h-4 w-4 text-[#a1a1aa]" aria-hidden="true" />
            Reset Mix
          </SecondaryButton>
        }
      />

      {!activeTake && (
        <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 text-sm text-[#a1a1aa]">
          <span>
            No narration audio attached yet. Generate a voiceover in Voice Studio before exporting audio masters.
          </span>
          <SecondaryButton
            className="h-9 px-3 text-xs"
            onClick={() => navigate({ page: 'voice', projectId: project.id })}
          >
            <Mic className="h-3.5 w-3.5 text-[#e06834]" aria-hidden="true" />
            Go to Voice Studio
          </SecondaryButton>
        </div>
      )}

      <div className={`grid items-start gap-6 ${isAudioOnly ? 'max-w-4xl' : 'xl:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.15fr)]'}`}>
        {/* Live Preview Column (hidden for audio-only projects) */}
        {!isAudioOnly && (
          <section className="surface-card rounded-2xl p-5 xl:sticky xl:top-20" aria-label="Live mix preview">
            <h2 className="mb-4 font-display text-base font-semibold text-[#f4f3ef]">
              Live Mix Preview
            </h2>
            <StudioPlayer
              project={project}
              activeTake={activeTake}
              showCaptions={showCaptions}
              compact
              onToggleCaptions={() => setShowCaptions((p) => !p)}
              onToggleOriginalAudio={() =>
                updateProjectMix(project.id, { sfxVolume: mix.sfxVolume > 0.005 ? 0 : 0.3 })
              }
            />
          </section>
        )}

        {/* Controls Sections */}
        <div className="space-y-6">
          {/* Audio Mixer */}
          <section className="surface-card rounded-2xl p-6 space-y-5" aria-label="Audio mixer">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
              <div>
                <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
                  Audio Mixer
                </h2>
                <p className="text-xs text-[#767681]">
                  Adjust narration level and background track balance.
                </p>
              </div>
              {!isAudioOnly && (
                <button
                  type="button"
                  disabled={!project.hasAudio}
                  onClick={() =>
                    updateProjectMix(project.id, { sfxVolume: mix.sfxVolume > 0.005 ? 0 : 0.35 })
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1c1c20] px-3 text-xs font-medium text-[#a1a1aa] hover:text-[#f4f3ef] disabled:opacity-40"
                >
                  {mix.sfxVolume <= 0.005 ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                      Orig Muted
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5 text-[#c8bba8]" aria-hidden="true" />
                      Mute Orig
                    </>
                  )}
                </button>
              )}
            </div>

            <div className={`grid gap-6 ${isAudioOnly ? 'max-w-md' : 'sm:grid-cols-2'}`}>
              <AudioSlider
                id="mixer-vo-volume"
                label="Narration Volume"
                valueLabel={`${Math.round(mix.voVolume * 100)}%`}
                value={mix.voVolume}
                min={0}
                max={1.5}
                step={0.05}
                disabled={!activeTake}
                hint="Output gain (0%–150%)."
                onChange={(val) => updateProjectMix(project.id, { voVolume: val })}
              />

              {!isAudioOnly && (
                <AudioSlider
                  id="mixer-sfx-volume"
                  label="Original Video Audio"
                  valueLabel={project.hasAudio ? `${Math.round(mix.sfxVolume * 100)}%` : 'None'}
                  value={mix.sfxVolume}
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={!project.hasAudio}
                  hint={project.hasAudio ? 'Keep at 0% for clean narration only.' : 'No original audio track.'}
                  onChange={(val) => updateProjectMix(project.id, { sfxVolume: val })}
                />
              )}
            </div>

            {activeTake && (
              <div className="border-t border-white/[0.06] pt-4">
                <p className="mb-2 text-xs font-medium text-[#a1a1aa]">Active Audio Preview</p>
                <audio controls src={activeTake.audioUrl} className="h-9 w-full" />
              </div>
            )}
          </section>

          {/* Timing & Trim */}
          <section className="surface-card rounded-2xl p-6 space-y-5" aria-label="Timing and trim">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.06] pb-3.5">
              <div>
                <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
                  Timing & Trim
                </h2>
                <p className="text-xs text-[#767681]">
                  Applied directly to rendered export masters.
                </p>
              </div>
              <div className="font-mono text-xs tabular-nums text-[#a1a1aa]">
                Output <span className="text-[#f4f3ef]">{trimDur.toFixed(2)}s</span>
              </div>
            </div>

            <AudioSlider
              id="timing-vo-offset"
              label="Narration Start Offset"
              valueLabel={mix.voOffsetSec > 0 ? `+${mix.voOffsetSec.toFixed(1)}s` : `${mix.voOffsetSec.toFixed(1)}s`}
              value={mix.voOffsetSec}
              min={-1}
              max={3}
              step={0.1}
              disabled={!activeTake}
              onChange={(val) => updateProjectMix(project.id, { voOffsetSec: val })}
            />

            <div className="grid gap-6 sm:grid-cols-2">
              <AudioSlider
                id="timing-trim-in"
                label="Trim In"
                valueLabel={`${mix.trimStartSec.toFixed(1)}s`}
                value={mix.trimStartSec}
                min={0}
                max={Math.max(0, project.durationSec - 0.5)}
                step={0.1}
                onChange={(val) => updateProjectMix(project.id, { trimStartSec: val })}
              />
              <AudioSlider
                id="timing-trim-out"
                label="Trim Out"
                valueLabel={`${mix.trimEndSec.toFixed(1)}s`}
                value={mix.trimEndSec}
                min={Math.min(project.durationSec, mix.trimStartSec + 0.5)}
                max={project.durationSec}
                step={0.1}
                onChange={(val) => updateProjectMix(project.id, { trimEndSec: val })}
              />
            </div>
          </section>

          {/* Subtitles Editor & Export */}
          <section className="surface-card rounded-2xl p-6 space-y-4" aria-label="Subtitles editor">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
              <div className="flex items-center gap-2">
                <Subtitles className="h-4 w-4 text-[#e06834]" />
                <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
                  Subtitles (SRT / VTT)
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetCuesFromScript}
                  className="text-xs text-[#a1a1aa] hover:text-[#f4f3ef]"
                >
                  Sync from script
                </button>
              </div>
            </div>

            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {cues.map((cue, idx) => (
                <div key={cue.id} className="grid grid-cols-[88px_1fr] items-center gap-2.5">
                  <span className="font-mono text-[11px] tabular-nums text-[#767681]">
                    {cue.startSec.toFixed(1)}–{cue.endSec.toFixed(1)}s
                  </span>
                  <input
                    type="text"
                    value={cue.text}
                    aria-label={`Subtitle cue ${idx + 1}`}
                    onChange={(e) => updateCueText(cue.id, e.target.value)}
                    className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#111114] px-3 text-xs text-[#f4f3ef] focus:border-[#e06834] focus:outline-none font-devanagari"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <SecondaryButton
                className="h-9 text-xs"
                loading={activeExportKind === 'srt'}
                disabled={isExportBusy || cues.length === 0}
                onClick={() => exportSubtitles(project.id, 'srt', cues)}
              >
                <Download className="h-3.5 w-3.5 text-[#c8bba8]" />
                Export .srt
              </SecondaryButton>
              <SecondaryButton
                className="h-9 text-xs"
                loading={activeExportKind === 'vtt'}
                disabled={isExportBusy || cues.length === 0}
                onClick={() => exportSubtitles(project.id, 'vtt', cues)}
              >
                <Download className="h-3.5 w-3.5 text-[#c8bba8]" />
                Export .vtt
              </SecondaryButton>
            </div>
          </section>

          {/* Export Masters */}
          <section className="surface-card rounded-2xl p-6 space-y-5" aria-label="Export renders">
            <div className="border-b border-white/[0.06] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
                Export Masters
              </h2>
              <p className="mt-0.5 text-xs text-[#767681]">
                {isAudioOnly
                  ? 'Export an uncompressed 44.1 kHz WAV master.'
                  : `Original resolution (${project.width}×${project.height}) and aspect ratio are preserved automatically.`}
              </p>
            </div>

            {!isAudioOnly && (
              <VedanshCheckbox
                id="export-embed-subs"
                checked={embedSubtitles}
                onChange={setEmbedSubtitles}
                label="Embed soft subtitles inside Video + Audio (.mp4)"
                description="Adds a toggleable mov_text subtitle track using the lines above."
              />
            )}

            <div className={`grid gap-3 ${isAudioOnly ? 'max-w-xs' : 'sm:grid-cols-3'}`}>
              {!isAudioOnly && (
                <PrimaryButton
                  className="h-11 w-full text-xs"
                  loading={activeExportKind === 'merged'}
                  disabled={!activeTake || !capabilities.ffmpegAvailable || isExportBusy}
                  onClick={() =>
                    runExport(project.id, 'merged', activeTake?.id, {
                      includeSubtitles: embedSubtitles,
                      subtitleCues: cues,
                    })
                  }
                >
                  <Film className="h-4 w-4" aria-hidden="true" />
                  {activeExportKind === 'merged' ? 'Rendering…' : 'Video + Audio (.mp4)'}
                </PrimaryButton>
              )}

              <SecondaryButton
                className="h-11 w-full text-xs"
                loading={activeExportKind === 'audio'}
                disabled={!activeTake || !capabilities.ffmpegAvailable || isExportBusy}
                onClick={() => runExport(project.id, 'audio', activeTake?.id)}
              >
                <Download className="h-4 w-4 text-[#c8bba8]" aria-hidden="true" />
                {activeExportKind === 'audio' ? 'Rendering…' : 'Audio Only (.wav)'}
              </SecondaryButton>

              {!isAudioOnly && (
                <SecondaryButton
                  className="h-11 w-full text-xs"
                  loading={activeExportKind === 'video'}
                  disabled={!capabilities.ffmpegAvailable || isExportBusy}
                  onClick={() => runExport(project.id, 'video')}
                >
                  <VolumeX className="h-4 w-4 text-[#a1a1aa]" aria-hidden="true" />
                  {activeExportKind === 'video' ? 'Rendering…' : 'Video Only (.mp4)'}
                </SecondaryButton>
              )}
            </div>

            {projectExports.length > 0 && (
              <div className="border-t border-white/[0.06] pt-4">
                <h3 className="mb-2.5 text-xs font-medium text-[#a1a1aa]">
                  Completed Exports for This Project
                </h3>
                <ul className="divide-y divide-white/[0.06]">
                  {projectExports.map((exp) => (
                    <li
                      key={exp.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-xs font-semibold text-[#f4f3ef]">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#3fb68b]" />
                          <span className="truncate">{exp.filename}</span>
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#767681]">
                          {renderExportKindLabel(exp.kind)} · {formatBytes(exp.sizeBytes)} · {formatRelativeDate(exp.createdAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <a
                          href={exp.downloadUrl}
                          download={exp.filename}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1c1c20] px-3 text-xs font-medium text-[#f4f3ef] hover:border-white/20"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDeleteExport(exp.id, exp.filename)}
                          aria-label={`Delete export ${exp.filename}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c20] text-[#767681] hover:border-[#e25c5c]/40 hover:text-[#e25c5c]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
