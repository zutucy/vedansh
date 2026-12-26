/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Download,
  Film,
  Mic,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  DELIVERY_PRESETS,
  formatBytes,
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

type LibraryTab = 'projects' | 'takes' | 'exports';

export default function HistoryPage() {
  const {
    projects,
    takes,
    exportsList,
    navigate,
    updateProjectFields,
    flushPendingSave,
    deleteProject,
    deleteTakeRecord,
    deleteExportItem,
    confirmAction,
  } = useStudio();

  const [tab, setTab] = useState<LibraryTab>('projects');
  const [query, setQuery] = useState('');
  const [playingTakeUrl, setPlayingTakeUrl] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);

  const presetLabelMap = useMemo(() => new Map(DELIVERY_PRESETS.map((p) => [p.id, p.label])), []);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          !normalizedQuery ||
          p.title.toLowerCase().includes(normalizedQuery) ||
          p.voice.toLowerCase().includes(normalizedQuery),
      ),
    [projects, normalizedQuery],
  );

  const filteredTakes = useMemo(
    () =>
      takes.filter((t) => {
        if (!normalizedQuery) return true;
        const proj = projectMap.get(t.projectId ?? '');
        return (
          t.voice.toLowerCase().includes(normalizedQuery) ||
          (proj?.title.toLowerCase().includes(normalizedQuery) ?? false)
        );
      }),
    [takes, projectMap, normalizedQuery],
  );

  const filteredExports = useMemo(
    () =>
      exportsList.filter(
        (e) =>
          !normalizedQuery ||
          e.filename.toLowerCase().includes(normalizedQuery) ||
          e.projectTitle.toLowerCase().includes(normalizedQuery),
      ),
    [exportsList, normalizedQuery],
  );

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renaming || !renaming.value.trim()) return;
    updateProjectFields(renaming.id, { title: renaming.value.trim() });
    setRenaming(null);
    await flushPendingSave();
  };

  const handleDeleteProject = async (project: StudioProject) => {
    const ok = await confirmAction({
      title: `Delete "${project.title}"?`,
      description: 'This permanently deletes the project, uploaded video, voiceover takes, and exports.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (ok) await deleteProject(project.id);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="History & Library"
        description="Browse saved projects, narration audio takes, subtitles, and finished exports."
        actions={
          <PrimaryButton onClick={() => navigate({ page: 'new-project' })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Project
          </PrimaryButton>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Library sections"
          className="inline-flex items-center rounded-xl border border-white/[0.08] bg-[#141417] p-1"
        >
          {(
            [
              { id: 'projects', label: `Projects (${projects.length})` },
              { id: 'takes', label: `Voiceovers (${takes.length})` },
              { id: 'exports', label: `Exports (${exportsList.length})` },
            ] as Array<{ id: LibraryTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-[#222228] text-[#f4f3ef]'
                  : 'text-[#a1a1aa] hover:text-[#f4f3ef]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#767681]" aria-hidden="true" />
          <label htmlFor="history-search" className="sr-only">
            Search history
          </label>
          <input
            id="history-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by title or voice…"
            className="h-9 w-full rounded-lg border border-white/10 bg-[#141417] pr-3 pl-9 text-xs text-[#f4f3ef] placeholder:text-[#5d5d66] focus:border-[#e06834] focus:outline-none"
          />
        </div>
      </div>

      {/* Tab 1: Projects */}
      {tab === 'projects' &&
        (filteredProjects.length === 0 ? (
          <EmptyState
            icon={<Clock className="h-5 w-5" aria-hidden="true" />}
            title={projects.length === 0 ? 'No projects yet' : 'No matching projects'}
            description={
              projects.length === 0
                ? 'Projects you create or upload appear here automatically.'
                : 'Try a different title or voice name filter.'
            }
          />
        ) : (
          <div className="surface-card overflow-x-auto rounded-2xl">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-white/[0.07] text-xs text-[#767681]">
                <tr>
                  <th className="px-5 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium">Voice</th>
                  <th className="px-4 py-3 font-medium">Updated</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredProjects.map((project) => (
                  <tr key={project.id} className="transition-colors hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-8 shrink-0 overflow-hidden rounded-md border border-white/10 bg-[#0c0c0d] flex items-center justify-center">
                          {project.thumbnailDataUrl ? (
                            <img
                              src={project.thumbnailDataUrl}
                              alt={project.title}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : project.mediaKind === 'audio-only' || !project.videoUrl ? (
                            <Mic className="h-3.5 w-3.5 text-[#e06834]" aria-hidden="true" />
                          ) : (
                            <Film className="h-3.5 w-3.5 text-[#52525b]" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="max-w-[240px] truncate font-medium text-[#f4f3ef]">
                            {project.title}
                          </p>
                          <p className="text-xs text-[#767681]">
                            {project.scenes.length} scenes ·{' '}
                            {project.mediaKind === 'audio-only' || !project.videoUrl
                              ? 'Audio Only'
                              : `${project.width}×${project.height}`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusText status={project.status} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[#a1a1aa]">
                      {formatCompactSec(project.durationSec)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#a1a1aa]">
                      {project.voice}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#767681]">
                      {formatRelativeDate(project.updatedAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate({ page: 'preview', projectId: project.id })}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-[#1c1c20] px-2.5 text-xs font-medium text-[#f4f3ef] hover:border-white/20"
                        >
                          Open
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenaming({ id: project.id, value: project.title })}
                          aria-label={`Rename ${project.title}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c20] text-[#a1a1aa] hover:text-[#f4f3ef]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {!project.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(project)}
                            aria-label={`Delete ${project.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c20] text-[#767681] hover:border-[#e25c5c]/40 hover:text-[#e25c5c]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* Tab 2: Voiceover Takes */}
      {tab === 'takes' &&
        (filteredTakes.length === 0 ? (
          <EmptyState
            icon={<Mic className="h-5 w-5" aria-hidden="true" />}
            title="No voiceover takes yet"
            description="Generated audio takes are saved persistently so you can replay or reuse them anytime."
          />
        ) : (
          <div className="surface-card divide-y divide-white/[0.06] rounded-2xl">
            {filteredTakes.map((take) => {
              const owner = take.projectId ? projectMap.get(take.projectId) : undefined;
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
                      {take.durationSec.toFixed(2)}s · {presetLabelMap.get(take.presetId) ?? take.presetId} · {take.language} · {formatRelativeDate(take.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setPlayingTakeUrl((prev) => (prev === take.audioUrl ? null : take.audioUrl))
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1c1c20] px-3 text-xs font-medium text-[#f4f3ef] hover:border-white/20"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      {playingTakeUrl === take.audioUrl ? 'Hide' : 'Play'}
                    </button>
                    {owner && (
                      <button
                        type="button"
                        onClick={() => {
                          updateProjectFields(owner.id, { activeTakeId: take.id });
                          navigate({ page: 'mix-export', projectId: owner.id });
                        }}
                        className="inline-flex h-8 items-center rounded-lg border border-white/10 bg-[#1c1c20] px-3 text-xs font-medium text-[#a1a1aa] hover:text-[#f4f3ef]"
                      >
                        Reuse
                      </button>
                    )}
                    <a
                      href={`${take.audioUrl}?download=1`}
                      download
                      aria-label={`Download ${take.voice} take WAV`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c20] text-[#a1a1aa] hover:text-[#f4f3ef]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Delete voiceover take?',
                          description: 'This audio file will be removed permanently.',
                          confirmLabel: 'Delete',
                          destructive: true,
                        });
                        if (ok) await deleteTakeRecord(take.id);
                      }}
                      aria-label="Delete voiceover take"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c20] text-[#767681] hover:border-[#e25c5c]/40 hover:text-[#e25c5c]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
            {playingTakeUrl && (
              <div className="bg-[#111113]/60 px-5 py-3">
                <audio controls autoPlay src={playingTakeUrl} className="h-9 w-full" />
              </div>
            )}
          </div>
        ))}

      {/* Tab 3: Exports */}
      {tab === 'exports' &&
        (filteredExports.length === 0 ? (
          <EmptyState
            icon={<Download className="h-5 w-5" aria-hidden="true" />}
            title="No completed exports yet"
            description="Exported Video + Audio MP4, Audio Only WAV, and Video Only MP4 files appear here."
          />
        ) : (
          <div className="surface-card divide-y divide-white/[0.06] rounded-2xl">
            {filteredExports.map((exp) => (
              <div
                key={exp.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#f4f3ef]">{exp.filename}</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-[#767681]">
                    {exp.projectTitle} ·{' '}
                    {exp.kind === 'merged'
                      ? 'Video + Audio'
                      : exp.kind === 'audio'
                      ? 'Audio Only'
                      : exp.kind === 'srt'
                      ? 'Subtitles (SRT)'
                      : exp.kind === 'vtt'
                      ? 'Subtitles (VTT)'
                      : 'Video Only'}{' '}
                    · {exp.durationSec.toFixed(1)}s · {formatBytes(exp.sizeBytes)} · {formatRelativeDate(exp.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={exp.downloadUrl}
                    download={exp.filename}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#1c1c20] px-3 text-xs font-medium text-[#f4f3ef] hover:border-white/20"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: `Delete "${exp.filename}"?`,
                        description: 'This exported file will be permanently removed.',
                        confirmLabel: 'Delete',
                        destructive: true,
                      });
                      if (ok) await deleteExportItem(exp.id);
                    }}
                    aria-label={`Delete ${exp.filename}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c20] text-[#767681] hover:border-[#e25c5c]/40 hover:text-[#e25c5c]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}

      {renaming && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={() => setRenaming(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-rename-title"
            onSubmit={handleRenameSubmit}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-md rounded-2xl p-6 shadow-2xl"
          >
            <h2 id="history-rename-title" className="font-display text-lg font-bold text-[#f4f3ef]">
              Rename Project
            </h2>
            <input
              type="text"
              autoFocus
              maxLength={80}
              value={renaming.value}
              onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
              className="mt-4 h-10 w-full rounded-lg border border-white/10 bg-[#0c0c0d] px-3 text-sm text-[#f4f3ef] focus:border-[#e06834] focus:outline-none"
            />
            <div className="mt-6 flex justify-end gap-2.5">
              <SecondaryButton onClick={() => setRenaming(null)}>Cancel</SecondaryButton>
              <PrimaryButton type="submit">Save</PrimaryButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
