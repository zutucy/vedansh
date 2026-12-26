/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useState } from 'react';
import {
  ArrowRight,
  Clock,
  Download,
  Film,
  Mic,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  DELIVERY_PRESETS,
  formatCompactSec,
  formatRelativeDate,
} from '../lib/voiceover';
import type { StudioProject } from '../lib/voiceover';
import {
  EmptyState,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui/Primitives';

export default function DashboardPage() {
  const {
    projects,
    takes,
    exportsList,
    navigate,
    updateProjectFields,
    deleteProject,
    confirmAction,
    flushPendingSave,
  } = useStudio();

  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);

  const presetLabelMap = new Map(DELIVERY_PRESETS.map((p) => [p.id, p.label]));
  const unfinishedProjects = projects.filter((p) => p.status !== 'exported');
  const recentTakes = takes.slice(0, 5);

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renaming) return;
    const trimmed = renaming.value.trim();
    if (!trimmed) return;
    updateProjectFields(renaming.id, { title: trimmed });
    setRenaming(null);
    await flushPendingSave();
  };

  const handleDelete = async (project: StudioProject) => {
    setMenuOpenId(null);
    const ok = await confirmAction({
      title: `Delete "${project.title}"?`,
      description:
        'This permanently deletes the project, uploaded video file, generated voiceover takes, and exports from Vedansh.',
      confirmLabel: 'Delete Project',
      destructive: true,
    });
    if (ok) await deleteProject(project.id);
  };

  return (
    <div className="space-y-8" onClick={() => menuOpenId && setMenuOpenId(null)}>
      <PageHeader
        title="Welcome to Vedansh"
        description="Create. Narrate. Bring Stories to Life. Produce multilingual voiceovers, videos, podcasts, education lessons, fiction, and documentaries in one studio."
        actions={
          <>
            <SecondaryButton onClick={() => navigate({ page: 'new-project' })}>
              <Upload className="h-4 w-4 text-[#c8bba8]" aria-hidden="true" />
              Upload Video
            </SecondaryButton>
            <PrimaryButton onClick={() => navigate({ page: 'new-project' })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Project
            </PrimaryButton>
          </>
        }
      />

      {/* Real usage overview strip (actual persisted data only) */}
      <section aria-label="Studio overview" className="grid gap-4 sm:grid-cols-3">
        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#a1a1aa]">Projects</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-[#f4f3ef]">
            {projects.length}
          </p>
          <p className="mt-1 text-xs text-[#767681]">
            {unfinishedProjects.length} in progress
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#a1a1aa]">Generated Voiceovers</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-[#f4f3ef]">
            {takes.length}
          </p>
          <p className="mt-1 text-xs text-[#767681]">
            {takes.length === 0 ? 'Synthesize your first take' : 'Saved locally on server'}
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <p className="text-xs font-medium text-[#a1a1aa]">Completed Exports</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-[#f4f3ef]">
            {exportsList.length}
          </p>
          <p className="mt-1 text-xs text-[#767681]">
            {exportsList.length === 0 ? 'MP4 and WAV renders appear here' : 'Ready for re-download'}
          </p>
        </div>
      </section>

      {/* Recent Projects Grid */}
      <section aria-label="Recent projects" className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold tracking-[-0.015em] text-[#f4f3ef]">
            Recent Projects
          </h2>
          {projects.length > 0 && (
            <button
              type="button"
              onClick={() => navigate({ page: 'history' })}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#a1a1aa] transition-colors hover:text-[#f4f3ef]"
            >
              View History
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {projects.length === 0 ? (
          <EmptyState
            icon={<Film className="h-5 w-5" aria-hidden="true" />}
            title="No projects yet"
            description="Upload a video, paste a script for audio-only narration, or pair video with audio. Vedansh supports 12 languages and 30 studio voices."
            action={
              <PrimaryButton onClick={() => navigate({ page: 'new-project' })}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create First Project
              </PrimaryButton>
            }
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {projects.slice(0, 6).map((project) => {
              const isLandscape = project.width > project.height * 1.15;
              const isMenuOpen = menuOpenId === project.id;
              return (
                <article
                  key={project.id}
                  className="surface-card group relative flex flex-col overflow-hidden rounded-2xl transition-colors duration-150 hover:border-white/15"
                >
                  {/* Thumbnail */}
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'preview', projectId: project.id })}
                    className="relative aspect-[16/10] w-full overflow-hidden bg-[#0e0e10] text-left"
                    aria-label={`Open ${project.title}`}
                  >
                    {project.thumbnailDataUrl ? (
                      <img
                        src={project.thumbnailDataUrl}
                        alt={project.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : project.isDefault ? (
                      <video
                        src={`${project.videoUrl}#t=0.4`}
                        muted
                        playsInline
                        preload="metadata"
                        className="h-full w-full object-cover object-[center_22%]"
                      />
                    ) : project.mediaKind === 'audio-only' || !project.videoUrl ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#191614] to-[#111114]">
                        <Mic className="h-8 w-8 text-[#e06834]" aria-hidden="true" />
                        <span className="text-[11px] font-medium text-[#b4b4bc]">Audio Project</span>
                      </div>
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-[#121215]">
                        <Film className="h-7 w-7 text-[#52525b]" aria-hidden="true" />
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3.5 pt-8 pb-3">
                      <span className="inline-flex items-center rounded-md bg-black/70 px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#f4f3ef] backdrop-blur-xs">
                        {formatCompactSec(project.durationSec)} ·{' '}
                        {project.mediaKind === 'audio-only' || !project.videoUrl
                          ? 'Audio'
                          : isLandscape
                          ? '16:9'
                          : '9:16'}
                      </span>
                    </div>
                  </button>

                  {/* Body */}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-base font-semibold text-[#f4f3ef]">
                          {project.title}
                        </h3>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#767681]">
                          <StatusText status={project.status} />
                          <span aria-hidden="true">·</span>
                          <span>{project.scenes.length} scenes</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeDate(project.updatedAt)}</span>
                        </p>
                      </div>

                      {/* Context Menu */}
                      <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setMenuOpenId(isMenuOpen ? null : project.id)}
                          aria-label={`More actions for ${project.title}`}
                          aria-expanded={isMenuOpen}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#767681] transition-colors hover:bg-white/[0.06] hover:text-[#f4f3ef]"
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>
                        {isMenuOpen && (
                          <div
                            role="menu"
                            className="glass-panel absolute right-0 top-9 z-20 w-44 rounded-xl p-1.5 shadow-xl"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuOpenId(null);
                                setRenaming({ id: project.id, value: project.title });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#f4f3ef] hover:bg-white/[0.08]"
                            >
                              <Pencil className="h-3.5 w-3.5 text-[#a1a1aa]" aria-hidden="true" />
                              Rename
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuOpenId(null);
                                navigate({ page: 'script', projectId: project.id });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#f4f3ef] hover:bg-white/[0.08]"
                            >
                              <Clock className="h-3.5 w-3.5 text-[#a1a1aa]" aria-hidden="true" />
                              Edit Script
                            </button>
                            {!project.isDefault && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => handleDelete(project)}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#e25c5c] hover:bg-[#e25c5c]/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Delete
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                      <span className="text-xs text-[#a1a1aa]">{project.voice} · {project.language}</span>
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'preview', projectId: project.id })}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#e06834] transition-colors hover:text-[#eb7846]"
                      >
                        Open Project
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recently Generated Voiceovers */}
      <section aria-label="Recent voiceovers" className="space-y-4">
        <h2 className="font-display text-lg font-bold tracking-[-0.015em] text-[#f4f3ef]">
          Recent Voiceovers
        </h2>

        {recentTakes.length === 0 ? (
          <EmptyState
            icon={<Mic className="h-5 w-5" aria-hidden="true" />}
            title="No voiceovers generated yet"
            description="Create a project and open Voice Studio to pick from 30 official voices and synthesize narration."
            action={
              projects[0] ? (
                <SecondaryButton
                  onClick={() => navigate({ page: 'voice', projectId: projects[0].id })}
                >
                  Open Voice Studio
                </SecondaryButton>
              ) : (
                <SecondaryButton onClick={() => navigate({ page: 'new-project' })}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create Project
                </SecondaryButton>
              )
            }
          />
        ) : (
          <div className="surface-card divide-y divide-white/[0.06] rounded-2xl">
            {recentTakes.map((take) => {
              const owner = projects.find((p) => p.id === take.projectId);
              return (
                <div
                  key={take.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#f4f3ef]">
                      {owner?.title ?? 'Project'} — {take.voice}
                    </p>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-[#767681]">
                      {take.durationSec.toFixed(2)}s · {presetLabelMap.get(take.presetId) ?? take.presetId} · {formatRelativeDate(take.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewAudioUrl((prev) => (prev === take.audioUrl ? null : take.audioUrl))
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1c1c20] px-3 text-xs font-medium text-[#f4f3ef] hover:border-white/20"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      {previewAudioUrl === take.audioUrl ? 'Hide Player' : 'Listen'}
                    </button>
                    <a
                      href={`${take.audioUrl}?download=1`}
                      download
                      aria-label={`Download ${take.voice} voiceover WAV`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c20] text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f3ef]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              );
            })}
            {previewAudioUrl && (
              <div className="px-5 py-3 bg-[#111113]/60">
                <audio controls autoPlay src={previewAudioUrl} className="w-full h-9" />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Inline Rename Modal */}
      {renaming && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={() => setRenaming(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-dialog-title"
            onSubmit={handleRenameSubmit}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-md rounded-2xl p-6 shadow-2xl"
          >
            <h2 id="rename-dialog-title" className="font-display text-lg font-bold text-[#f4f3ef]">
              Rename Project
            </h2>
            <label htmlFor="rename-project-input" className="mt-4 block text-xs font-medium text-[#a1a1aa]">
              Project Title
            </label>
            <input
              id="rename-project-input"
              type="text"
              autoFocus
              maxLength={80}
              value={renaming.value}
              onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
              className="mt-1.5 h-10 w-full rounded-lg border border-white/10 bg-[#0c0c0d] px-3 text-sm text-[#f4f3ef] focus:border-[#e06834] focus:outline-none"
            />
            <div className="mt-6 flex justify-end gap-2.5">
              <SecondaryButton onClick={() => setRenaming(null)}>Cancel</SecondaryButton>
              <PrimaryButton type="submit">Save Name</PrimaryButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
