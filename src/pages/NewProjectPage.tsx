/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileAudio,
  Film,
  Layers,
  Loader2,
  Mic,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  ALLOWED_AUDIO_EXTENSIONS,
  ALLOWED_VIDEO_EXTENSIONS,
  MAX_AUDIO_UPLOAD_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_DURATION_SEC,
  formatBytes,
  validateAudioUploadMeta,
  validateVideoUploadMeta,
} from '../lib/voiceover';
import type { ScriptLanguage, StudioProject, VoiceId } from '../lib/voiceover';
import { PageHeader, PrimaryButton, SecondaryButton } from '../components/ui/Primitives';
import { VedanshCheckbox, VedanshSelect } from '../components/ui/Controls';
import type { VedanshSelectOption } from '../components/ui/Controls';

type CreateTab = 'video' | 'audio-only' | 'combined';
type WorkflowStep = 'idle' | 'uploading' | 'uploading-audio' | 'analyzing' | 'synthesizing' | 'done';

export default function NewProjectPage() {
  const {
    capabilities,
    settings,
    availableLanguages,
    availableVoices,
    registerCreatedProject,
    analyzeProject,
    generateVoiceover,
    navigate,
    pushToast,
  } = useStudio();

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const [tab, setTab] = useState<CreateTab>('video');
  const [selectedVideo, setSelectedVideo] = useState<File | null>(null);
  const [selectedAudio, setSelectedAudio] = useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<{ duration: number; width: number; height: number } | null>(null);

  const [topicHint, setTopicHint] = useState('');
  const [autoAnalyze, setAutoAnalyze] = useState(false);
  const [autoVoice, setAutoVoice] = useState(false);

  // Audio-only paste script fields
  const [audioSourceMode, setAudioSourceMode] = useState<'script' | 'upload'>('script');
  const [scriptTitle, setScriptTitle] = useState('');
  const [pastedScript, setPastedScript] = useState('');
  const [scriptLanguage, setScriptLanguage] = useState<ScriptLanguage>(settings.defaultLanguage);
  const [scriptVoice, setScriptVoice] = useState<VoiceId>(settings.defaultVoice);

  const [isDragging, setIsDragging] = useState(false);
  const [step, setStep] = useState<WorkflowStep>('idle');
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      xhrRef.current?.abort();
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    };
  }, [previewObjectUrl]);

  const languageOptions = useMemo<Array<VedanshSelectOption<ScriptLanguage>>>(
    () =>
      availableLanguages.map((l) => ({
        value: l.code,
        label: l.label,
        meta: l.apiLanguageCode,
        description:
          l.nativeName !== l.label ? `${l.nativeName} · ${l.scriptName}` : `${l.regionLabel} · ${l.scriptName}`,
        keywords: `${l.nativeName} ${l.regionLabel} ${l.scriptName} ${l.code}`,
      })),
    [availableLanguages],
  );

  const voiceOptions = useMemo<Array<VedanshSelectOption<VoiceId>>>(
    () =>
      availableVoices.map((v) => ({
        value: v.id,
        label: v.name,
        meta: v.trait,
        description: v.shortLabel,
      })),
    [availableVoices],
  );

  const handleChooseVideo = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const check = validateVideoUploadMeta(file.name, file.size);
    if (!check.ok) {
      setError(check.error || 'Unsupported video file.');
      setSelectedVideo(null);
      return;
    }
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    setPreviewObjectUrl(URL.createObjectURL(file));
    setSelectedVideo(file);
    setVideoMeta(null);
  };

  const handleChooseAudio = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const check = validateAudioUploadMeta(file.name, file.size);
    if (!check.ok) {
      setError(check.error || 'Unsupported audio file.');
      setSelectedAudio(null);
      return;
    }
    setSelectedAudio(file);
  };

  const uploadBinary = (url: string, file: File, extraHeaders: Record<string, string>) =>
    new Promise<{ project: StudioProject }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open('POST', url, true);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
      for (const [k, v] of Object.entries(extraHeaders)) {
        xhr.setRequestHeader(k, v);
      }
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) setUploadPct(Math.round((ev.loaded / ev.total) * 100));
      };
      xhr.onload = () => {
        try {
          const payload = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && payload.project) {
            resolve(payload);
          } else {
            reject(new Error(payload?.error || 'Upload failed.'));
          }
        } catch {
          reject(new Error('Invalid server response during upload.'));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload.'));
      xhr.onabort = () => reject(new Error('Upload was cancelled.'));
      xhr.send(file);
    });

  const handleSubmit = async () => {
    if (step !== 'idle') return;
    setError(null);

    try {
      // AUDIO-ONLY WORKFLOW
      if (tab === 'audio-only') {
        if (audioSourceMode === 'script') {
          if (!pastedScript.trim()) {
            setError('Paste your narration script to create an audio-only project.');
            return;
          }
          setStep('uploading');
          const res = await fetch('/api/projects/audio-only', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: scriptTitle.trim() || 'New Project',
              script: pastedScript.trim(),
              language: scriptLanguage,
              voice: scriptVoice,
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.project) {
            throw new Error(data?.error || 'Failed to create audio-only project.');
          }
          registerCreatedProject(data.project as StudioProject);
          setStep('done');
          await navigate({ page: 'voice', projectId: data.project.id });
          return;
        }

        if (!selectedAudio) {
          setError('Choose an audio file to upload.');
          return;
        }
        setStep('uploading-audio');
        setUploadPct(0);
        const { project } = await uploadBinary('/api/audio/upload', selectedAudio, {});
        xhrRef.current = null;
        registerCreatedProject(project);
        setStep('done');
        await navigate({ page: 'mix-export', projectId: project.id });
        return;
      }

      // VIDEO OR COMBINED WORKFLOW
      if (!selectedVideo) {
        setError('Choose a video file to upload.');
        return;
      }
      setStep('uploading');
      setUploadPct(0);
      const { project: videoProject } = await uploadBinary('/api/video/upload', selectedVideo, {
        ...(topicHint.trim() ? { 'X-Topic-Hint': encodeURIComponent(topicHint.trim()) } : {}),
      });
      xhrRef.current = null;
      registerCreatedProject(videoProject);

      if (tab === 'combined' && selectedAudio) {
        setStep('uploading-audio');
        setUploadPct(0);
        const { project: combinedProject } = await uploadBinary('/api/audio/upload', selectedAudio, {
          'X-Project-Id': videoProject.id,
        });
        xhrRef.current = null;
        registerCreatedProject(combinedProject);
        setStep('done');
        await navigate({ page: 'mix-export', projectId: combinedProject.id });
        return;
      }

      if (autoAnalyze && capabilities.apiKeyConfigured) {
        setStep('analyzing');
        const analyzed = await analyzeProject(videoProject.id, topicHint.trim());
        if (analyzed && autoVoice) {
          setStep('synthesizing');
          await generateVoiceover(analyzed.id, analyzed.scenes);
        }
      } else if (autoAnalyze && !capabilities.apiKeyConfigured) {
        pushToast('info', 'Video uploaded. Configure Gemini API key in Secrets for optional AI analysis.');
      }

      setStep('done');
      await navigate({ page: 'preview', projectId: videoProject.id });
    } catch (err) {
      xhrRef.current = null;
      setStep('idle');
      setError(err instanceof Error ? err.message : 'Project creation failed.');
    }
  };

  const isBusy = step !== 'idle' && step !== 'done';

  const tabs: Array<{ id: CreateTab; label: string; icon: React.ComponentType<{ className?: string }>; desc: string }> = [
    { id: 'video', label: 'Video Project', icon: Film, desc: 'Upload video, optionally analyze scenes' },
    { id: 'audio-only', label: 'Audio Only', icon: Mic, desc: 'Paste script or upload narration audio' },
    { id: 'combined', label: 'Video + Audio', icon: Layers, desc: 'Pair your video with a separate audio file' },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Create New Project"
        description="Start from a video, an audio-only script or recording, or combine both into a single timeline."
      />

      {/* Workflow Selector Tabs */}
      <div className="grid gap-3 sm:grid-cols-3" role="tablist" aria-label="Project workflow">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={isBusy}
              onClick={() => {
                setTab(item.id);
                setError(null);
              }}
              className={`rounded-xl border p-4 text-left transition-colors ${
                active
                  ? 'border-[#e06834]/70 bg-[#e06834]/[0.08]'
                  : 'border-white/[0.08] bg-[#141417] hover:border-white/[0.18]'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#e06834]' : 'text-[#8e8e98]'}`} />
              <p className="mt-2 font-display text-sm font-semibold text-[#f4f3ef]">{item.label}</p>
              <p className="mt-0.5 text-xs text-[#8e8e98]">{item.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-m4v,.mp4,.mov,.webm,.mkv,.m4v"
        className="sr-only"
        aria-label="Browse video files"
        onChange={(e) => {
          handleChooseVideo(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/mpeg,audio/wav,audio/mp4,audio/ogg,audio/webm,audio/flac,.mp3,.wav,.m4a,.ogg,.webm,.flac"
        className="sr-only"
        aria-label="Browse audio files"
        onChange={(e) => {
          handleChooseAudio(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Audio-Only Workflow */}
      {tab === 'audio-only' ? (
        <div className="surface-card rounded-2xl p-6 space-y-5">
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#111114] p-1">
            <button
              type="button"
              onClick={() => setAudioSourceMode('script')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                audioSourceMode === 'script'
                  ? 'bg-[#e06834] text-[#fffaf7]'
                  : 'text-[#a1a1aa] hover:text-[#f4f3ef]'
              }`}
            >
              Paste Script
            </button>
            <button
              type="button"
              onClick={() => setAudioSourceMode('upload')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                audioSourceMode === 'upload'
                  ? 'bg-[#e06834] text-[#fffaf7]'
                  : 'text-[#a1a1aa] hover:text-[#f4f3ef]'
              }`}
            >
              Upload Audio File
            </button>
          </div>

          {audioSourceMode === 'script' ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="audio-title" className="block text-xs font-medium text-[#b4b4bc]">
                  Project Title
                </label>
                <input
                  id="audio-title"
                  type="text"
                  maxLength={80}
                  value={scriptTitle}
                  onChange={(e) => setScriptTitle(e.target.value)}
                  placeholder="New Project"
                  className="h-10 w-full rounded-[10px] border border-white/[0.1] bg-[#111114] px-3.5 text-sm text-[#f4f3ef] placeholder-[#686872] focus:border-[#e06834] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <VedanshSelect
                  id="audio-lang"
                  label="Script Language"
                  value={scriptLanguage}
                  options={languageOptions}
                  searchable
                  onChange={(val) => setScriptLanguage(val)}
                />
                <VedanshSelect
                  id="audio-voice"
                  label="Narrator Voice"
                  value={scriptVoice}
                  options={voiceOptions}
                  searchable
                  onChange={(val) => setScriptVoice(val)}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="audio-script" className="block text-xs font-medium text-[#b4b4bc]">
                  Narration Script
                </label>
                <textarea
                  id="audio-script"
                  rows={7}
                  value={pastedScript}
                  onChange={(e) => setPastedScript(e.target.value)}
                  placeholder="Paste your story, lesson, podcast intro, or voiceover script here. Separate sections with blank lines."
                  className="w-full rounded-[10px] border border-white/[0.1] bg-[#111114] px-3.5 py-3 text-sm leading-relaxed text-[#f4f3ef] placeholder-[#686872] focus:border-[#e06834] focus:outline-none font-devanagari"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl border-2 border-dashed border-white/12 bg-[#111114] p-8 text-center">
              <FileAudio className="mx-auto h-8 w-8 text-[#e06834]" />
              <p className="mt-3 text-sm font-medium text-[#f4f3ef]">
                {selectedAudio ? selectedAudio.name : 'Upload an audio recording or voiceover'}
              </p>
              <p className="mt-1 text-xs text-[#8e8e98]">
                Supported: {ALLOWED_AUDIO_EXTENSIONS.join(', ').toUpperCase()} · Max {formatBytes(MAX_AUDIO_UPLOAD_BYTES)}
              </p>
              <SecondaryButton className="mt-5" onClick={() => audioInputRef.current?.click()}>
                {selectedAudio ? 'Change Audio File' : 'Browse Audio Files'}
              </SecondaryButton>
            </div>
          )}
        </div>
      ) : (
        /* VIDEO / COMBINED DROPZONE */
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isBusy) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (!isBusy) handleChooseVideo(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
              isDragging
                ? 'border-[#e06834] bg-[#e06834]/[0.07]'
                : 'border-white/12 bg-[#141417]/80 hover:border-white/20'
            }`}
          >
            {!selectedVideo ? (
              <div className="flex flex-col items-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#1c1c20] text-[#e06834]">
                  <Upload className="h-6 w-6" aria-hidden="true" />
                </div>
                <h2 className="font-display text-lg font-semibold text-[#f4f3ef]">
                  Drop your video here
                </h2>
                <p className="mt-1.5 max-w-md text-xs text-[#a1a1aa]">
                  {ALLOWED_VIDEO_EXTENSIONS.join(', ').toUpperCase()} · Max {formatBytes(MAX_UPLOAD_BYTES)} · Under {MAX_VIDEO_DURATION_SEC / 60} min
                </p>
                <SecondaryButton className="mt-5" onClick={() => videoInputRef.current?.click()}>
                  Browse Video Files
                </SecondaryButton>
              </div>
            ) : (
              <div className="mx-auto grid max-w-2xl items-center gap-6 text-left sm:grid-cols-[180px_1fr]">
                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#08080a] aspect-video sm:aspect-[9/12]">
                  {previewObjectUrl && (
                    <video
                      src={previewObjectUrl}
                      muted
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        setVideoMeta({
                          duration: Math.round(v.duration * 10) / 10,
                          width: v.videoWidth,
                          height: v.videoHeight,
                        });
                      }}
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>
                <div className="min-w-0 space-y-2">
                  <div className="flex items-center gap-2 text-xs text-[#3fb68b]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Video ready</span>
                  </div>
                  <p className="truncate font-display text-base font-semibold text-[#f4f3ef]">
                    {selectedVideo.name}
                  </p>
                  <p className="font-mono text-xs text-[#a1a1aa]">
                    {formatBytes(selectedVideo.size)}
                    {videoMeta && ` · ${videoMeta.duration.toFixed(1)}s · ${videoMeta.width}×${videoMeta.height}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    className="text-xs font-medium text-[#c8bba8] underline underline-offset-4 hover:text-[#f4f3ef]"
                  >
                    Choose a different video
                  </button>
                </div>
              </div>
            )}
          </div>

          {tab === 'combined' && (
            <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1c1c20] text-[#e06834]">
                  <FileAudio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#f4f3ef]">
                    {selectedAudio ? selectedAudio.name : 'Attach separate narration audio'}
                  </p>
                  <p className="text-xs text-[#8e8e98]">
                    {ALLOWED_AUDIO_EXTENSIONS.join(', ').toUpperCase()} · Max {formatBytes(MAX_AUDIO_UPLOAD_BYTES)}
                  </p>
                </div>
              </div>
              <SecondaryButton className="h-9 text-xs" onClick={() => audioInputRef.current?.click()}>
                {selectedAudio ? 'Change Audio' : 'Choose Audio'}
              </SecondaryButton>
            </div>
          )}

          {tab === 'video' && (
            <div className="surface-card space-y-5 rounded-2xl p-6">
              <div className="space-y-1.5">
                <label htmlFor="new-project-topic" className="block text-xs font-medium text-[#b4b4bc]">
                  Context Hint <span className="font-normal text-[#767681]">(optional)</span>
                </label>
                <input
                  id="new-project-topic"
                  type="text"
                  maxLength={240}
                  disabled={isBusy}
                  value={topicHint}
                  onChange={(e) => setTopicHint(e.target.value)}
                  placeholder="Optional note about your story, lesson, or style"
                  className="h-10 w-full rounded-[10px] border border-white/10 bg-[#111114] px-3.5 text-sm text-[#f4f3ef] placeholder:text-[#686872] focus:border-[#e06834] focus:outline-none disabled:opacity-50"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <VedanshCheckbox
                  id="np-auto-analyze"
                  checked={autoAnalyze}
                  disabled={isBusy}
                  onChange={(checked) => {
                    setAutoAnalyze(checked);
                    if (!checked) setAutoVoice(false);
                  }}
                  label="Run optional AI scene analysis"
                  description="Inspects keyframes and drafts a starter script after upload."
                />
                <VedanshCheckbox
                  id="np-auto-voice"
                  checked={autoVoice && autoAnalyze}
                  disabled={isBusy || !autoAnalyze}
                  onChange={(checked) => setAutoVoice(checked)}
                  label="Auto-generate first voiceover take"
                  description="Synthesizes narration immediately once the script is drafted."
                />
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#e25c5c]/40 bg-[#e25c5c]/10 px-4 py-3 text-sm text-[#f0b4b4]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#e25c5c]" />
          <span>{error}</span>
        </div>
      )}

      {isBusy && (
        <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#141417] p-4" role="status">
          <div className="flex items-center justify-between text-xs font-medium text-[#f4f3ef]">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#e06834]" />
              {step === 'uploading' && 'Uploading video & detecting cuts…'}
              {step === 'uploading-audio' && 'Uploading & normalizing audio…'}
              {step === 'analyzing' && 'Analyzing keyframes & writing script…'}
              {step === 'synthesizing' && 'Generating voiceover…'}
            </span>
            {(step === 'uploading' || step === 'uploading-audio') && (
              <span className="font-mono text-[#a1a1aa]">{uploadPct}%</span>
            )}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#e06834] transition-all duration-300"
              style={{
                width:
                  step === 'uploading' || step === 'uploading-audio'
                    ? `${Math.max(8, uploadPct)}%`
                    : step === 'analyzing'
                    ? '72%'
                    : '92%',
              }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => navigate({ page: 'dashboard' })}
          className="text-sm text-[#a1a1aa] hover:text-[#f4f3ef] disabled:opacity-50"
        >
          Back to Dashboard
        </button>

        <PrimaryButton
          disabled={isBusy || (tab !== 'audio-only' && !capabilities.ffmpegAvailable)}
          loading={isBusy}
          onClick={handleSubmit}
        >
          {autoAnalyze ? <Sparkles className="h-4 w-4" /> : <Film className="h-4 w-4" />}
          Create Project
        </PrimaryButton>
      </div>
    </div>
  );
}
