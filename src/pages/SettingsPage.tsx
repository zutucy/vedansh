/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileText, ShieldCheck } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  DELIVERY_PRESETS,
  getLanguageOption,
} from '../lib/voiceover';
import type {
  AppSettings,
  NarrationMode,
  ScriptLanguage,
  TtsModelId,
  VoiceId,
} from '../lib/voiceover';
import { PageHeader, PrimaryButton } from '../components/ui/Primitives';
import { VedanshCheckbox, VedanshSelect } from '../components/ui/Controls';
import type { VedanshSelectOption } from '../components/ui/Controls';

export default function SettingsPage() {
  const {
    settings,
    capabilities,
    availableLanguages,
    availableVoices,
    availableTtsModels,
    saveAppSettings,
  } = useStudio();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const selectedLanguageMeta = useMemo(
    () => getLanguageOption(draft.defaultLanguage),
    [draft.defaultLanguage],
  );

  const languageOptions = useMemo<Array<VedanshSelectOption<ScriptLanguage>>>(
    () =>
      availableLanguages.map((lang) => ({
        value: lang.code,
        label: lang.label,
        meta: lang.apiLanguageCode,
        description:
          lang.nativeName !== lang.label
            ? `${lang.nativeName} · ${lang.scriptName}`
            : `${lang.regionLabel} · ${lang.scriptName}`,
        keywords: `${lang.nativeName} ${lang.regionLabel} ${lang.scriptName} ${lang.code}`,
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
        keywords: `${v.trait} ${v.filterTags.join(' ')} ${v.shortLabel}`,
      })),
    [availableVoices],
  );

  const styleOptions = useMemo<Array<VedanshSelectOption<string>>>(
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
      label: 'Single Continuous Take',
      description: 'Natural uninterrupted storytelling flow across the entire script',
    },
    {
      value: 'scene-synced',
      label: 'Scene-Synced Assembly',
      description: 'Synthesize and lock individual scene clips for granular timing & redo',
    },
  ];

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

  const exportFormatOptions: Array<VedanshSelectOption<'merged' | 'audio' | 'video'>> = [
    { value: 'merged', label: 'Video + Audio (MP4)', description: 'Merged video with edited narration' },
    { value: 'audio', label: 'Audio Only (WAV)', description: 'Uncompressed 44.1 kHz WAV master' },
    { value: 'video', label: 'Video Only (MP4)', description: 'Muted, trimmed video stream' },
  ];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    await saveAppSettings({
      defaultLanguage: draft.defaultLanguage,
      defaultVoice: draft.defaultVoice,
      defaultTtsModel: draft.defaultTtsModel,
      defaultPresetId: draft.defaultPresetId,
      defaultMode: draft.defaultMode,
      defaultUseDevanagari: selectedLanguageMeta.supportsDevanagariToggle
        ? draft.defaultUseDevanagari
        : false,
      defaultAutoFit: draft.defaultAutoFit,
      defaultShowCaptions: draft.defaultShowCaptions,
      defaultExportFormat: draft.defaultExportFormat,
      reducedMotion: draft.reducedMotion,
    });
    setIsSaving(false);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Settings"
        description="Configure defaults for new Vedansh projects, choose your narration engine preferences, and review licensing and privacy details."
      />

      <form onSubmit={handleSave} className="space-y-6">
        {/* Default Narration Profile */}
        <section className="surface-card rounded-2xl p-6 space-y-6" aria-label="Narration defaults">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
              Default Narration Profile
            </h2>
            <p className="text-xs text-[#8e8e98]">
              Applied automatically whenever you create a new video, audio-only, or combined project.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {/* Row 1: Default Language | Default Voice */}
            <VedanshSelect
              id="settings-language"
              label="Default Language"
              value={draft.defaultLanguage}
              options={languageOptions}
              searchable
              searchPlaceholder="Search languages…"
              onChange={(val) => {
                const nextMeta = getLanguageOption(val);
                setDraft({
                  ...draft,
                  defaultLanguage: val,
                  defaultUseDevanagari: nextMeta.supportsDevanagariToggle
                    ? draft.defaultUseDevanagari
                    : false,
                });
              }}
            />

            <VedanshSelect
              id="settings-voice"
              label="Default Voice"
              value={draft.defaultVoice}
              options={voiceOptions}
              searchable
              searchPlaceholder="Search 30 voices by name or trait…"
              onChange={(val) => setDraft({ ...draft, defaultVoice: val })}
            />

            {/* Row 2: Default Narration Style | Default Synthesis Mode */}
            <VedanshSelect
              id="settings-preset"
              label="Default Narration Style"
              value={draft.defaultPresetId}
              options={styleOptions}
              searchable={false}
              onChange={(val) => setDraft({ ...draft, defaultPresetId: val })}
            />

            <VedanshSelect
              id="settings-mode"
              label="Default Synthesis Mode"
              value={draft.defaultMode}
              options={modeOptions}
              searchable={false}
              onChange={(val) => setDraft({ ...draft, defaultMode: val })}
            />
          </div>

          {/* Row 3: Compact checkboxes */}
          <div className="grid gap-4 border-t border-white/[0.06] pt-5 sm:grid-cols-2">
            <VedanshCheckbox
              id="settings-devanagari"
              checked={Boolean(selectedLanguageMeta.supportsDevanagariToggle) && draft.defaultUseDevanagari}
              disabled={!selectedLanguageMeta.supportsDevanagariToggle}
              onChange={(checked) => setDraft({ ...draft, defaultUseDevanagari: checked })}
              label="Default to Devanagari script for speech synthesis"
              description={
                selectedLanguageMeta.supportsDevanagariToggle
                  ? 'Uses Devanagari text during TTS for clearer Hindi/Hinglish pronunciation.'
                  : `Available for Hinglish and Hindi only. ${selectedLanguageMeta.label} uses ${selectedLanguageMeta.scriptName}.`
              }
            />

            <VedanshCheckbox
              id="settings-autofit"
              checked={draft.defaultAutoFit}
              onChange={(checked) => setDraft({ ...draft, defaultAutoFit: checked })}
              label="Auto-fit narration length to video duration"
              description="Gently adjusts speech pace when audio slightly exceeds a video timeline."
            />
          </div>

          <div className="max-w-md border-t border-white/[0.06] pt-5">
            <VedanshSelect
              id="settings-tts-model"
              label="Default TTS Model"
              value={draft.defaultTtsModel ?? 'gemini-3.8-flash-lite-tts'}
              options={modelOptions}
              searchable={false}
              onChange={(val) => setDraft({ ...draft, defaultTtsModel: val })}
            />
          </div>
        </section>

        {/* Playback, Export & Appearance */}
        <section className="surface-card rounded-2xl p-6 space-y-5" aria-label="Export and interface preferences">
          <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
            Export & Interface Preferences
          </h2>

          <div className="max-w-sm">
            <VedanshSelect
              id="settings-export-fmt"
              label="Preferred Export Format"
              value={draft.defaultExportFormat}
              options={exportFormatOptions}
              searchable={false}
              onChange={(val) => setDraft({ ...draft, defaultExportFormat: val })}
            />
          </div>

          <div className="grid gap-4 border-t border-white/[0.06] pt-5 sm:grid-cols-2">
            <VedanshCheckbox
              id="settings-captions"
              checked={draft.defaultShowCaptions}
              onChange={(checked) => setDraft({ ...draft, defaultShowCaptions: checked })}
              label="Show narration captions by default"
              description="Displays synchronized caption overlays in Preview Studio."
            />

            <VedanshCheckbox
              id="settings-reduced-motion"
              checked={draft.reducedMotion}
              onChange={(checked) => setDraft({ ...draft, reducedMotion: checked })}
              label="Reduce interface animations"
              description="Minimizes motion and transitions across studio panels."
            />
          </div>

          <div className="flex justify-end pt-2">
            <PrimaryButton type="submit" loading={isSaving}>
              Save Preferences
            </PrimaryButton>
          </div>
        </section>
      </form>

      {/* Server Security & Privacy Summary */}
      <section className="surface-card rounded-2xl p-6 space-y-4" aria-label="Security and privacy">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#3fb68b]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
            Server Configuration & Privacy
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-white/[0.07] bg-[#111113] p-4">
            <p className="text-xs font-medium text-[#a1a1aa]">Gemini AI Provider</p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#f4f3ef]">
              <CheckCircle2
                className={`h-4 w-4 ${capabilities.apiKeyConfigured ? 'text-[#3fb68b]' : 'text-[#d99b3c]'}`}
                aria-hidden="true"
              />
              {capabilities.apiKeyConfigured ? 'Configured server-side' : 'Not configured'}
            </p>
            <p className="mt-1 text-xs text-[#767681]">
              API credentials stay strictly on the server and are never sent to the browser.
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#111113] p-4">
            <p className="text-xs font-medium text-[#a1a1aa]">Media Processing Engine</p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#f4f3ef]">
              <CheckCircle2
                className={`h-4 w-4 ${capabilities.ffmpegAvailable ? 'text-[#3fb68b]' : 'text-[#e25c5c]'}`}
                aria-hidden="true"
              />
              {capabilities.ffmpegAvailable ? 'FFmpeg ready' : 'Unavailable'}
            </p>
            <p className="mt-1 text-xs text-[#767681]">
              Uploaded audio and video files are validated by file signature and processed locally on the server.
            </p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[#767681]">
          Privacy notice: When you run optional AI scene analysis, extracted video keyframes and topic hints are sent server-side to Gemini. When you translate scripts or synthesize narration/previews, only the text and style settings are sent to Gemini APIs. Deleting a project removes its stored media, takes, and exports from the server.
        </p>
      </section>

      {/* About & Licensing */}
      <section className="surface-card rounded-2xl p-6 space-y-4" aria-label="About and license">
        <div className="flex items-center gap-2.5">
          <FileText className="h-5 w-5 text-[#e06834]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-[#f4f3ef]">
            About & License
          </h2>
        </div>

        <div className="space-y-2 text-[13px] leading-relaxed text-[#b4b4bc]">
          <p className="font-medium text-[#f4f3ef]">
            Vedansh — Create. Narrate. Bring Stories to Life.
          </p>
          <p>
            Copyright © 2026 Vedansh Mandloi. All rights reserved.
          </p>
          <p className="text-xs leading-relaxed text-[#8e8e98]">
            Licensed under the <strong className="font-medium text-[#d4d4d8]">PolyForm Noncommercial License 1.0.0</strong>. You may view, copy, modify, and share this software for personal, educational, research, and other non-commercial purposes while preserving copyright and license notices. Commercial use, monetization, resale, or commercial distribution requires separate written permission from Vedansh Mandloi. Provided &ldquo;as is,&rdquo; without warranty of any kind. See <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-[#f4f3ef]">LICENSE</code> and <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-[#f4f3ef]">THIRD_PARTY_NOTICES.md</code> in the repository root for full terms.
          </p>
        </div>
      </section>
    </div>
  );
}
