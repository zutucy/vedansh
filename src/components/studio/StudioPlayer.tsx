import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { MixSettings, ScriptScene, StudioProject, VoiceoverResult } from '../../lib/voiceover';
import { WaveformTimeline } from '../WaveformTimeline';

interface StudioPlayerProps {
  project: StudioProject;
  activeTake: VoiceoverResult | null;
  showCaptions: boolean;
  onToggleCaptions: () => void;
  onToggleOriginalAudio: () => void;
  onSeekExternal?: (timeSec: number) => void;
  compact?: boolean;
  useDevanagariCaptions?: boolean;
}

export function StudioPlayer({
  project,
  activeTake,
  showCaptions,
  onToggleCaptions,
  onToggleOriginalAudio,
  onSeekExternal,
  compact = false,
  useDevanagariCaptions = false,
}: StudioPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const mix: MixSettings = project.mix;
  const isSfxMuted = mix.sfxVolume <= 0.005;
  const isLandscape = project.width > project.height * 1.15;

  const activeSceneIndex = Math.max(
    0,
    project.scenes.findIndex(
      (s, i) => currentTime >= s.startSec && (i === project.scenes.length - 1 || currentTime < s.endSec),
    ),
  );
  const activeScene: ScriptScene | undefined = project.scenes[activeSceneIndex] ?? project.scenes[0];
  const captionText = activeScene
    ? useDevanagariCaptions
      ? activeScene.ttsText
      : activeScene.displayText
    : '';

  // Clean up playback on unmount
  useEffect(() => {
    const v = videoRef.current;
    const a = voiceAudioRef.current;
    return () => {
      v?.pause();
      a?.pause();
    };
  }, [project.id]);

  // Apply live audio levels
  useEffect(() => {
    const video = videoRef.current;
    const vo = voiceAudioRef.current;
    if (video) {
      if (activeTake) {
        video.muted = !project.hasAudio || mix.sfxVolume <= 0.005;
        video.volume = Math.max(0, Math.min(1, mix.sfxVolume));
      } else {
        video.muted = !project.hasAudio;
        video.volume = 0.85;
      }
    }
    if (vo) {
      vo.volume = Math.max(0, Math.min(1, mix.voVolume));
    }
  }, [activeTake, project.hasAudio, mix.sfxVolume, mix.voVolume]);

  // Sync video + VO audio + trim out boundary
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let rafId = 0;
    const syncClock = () => {
      if (!video.paused && !video.ended) {
        const t = video.currentTime;
        if (t >= mix.trimEndSec - 0.03 && mix.trimEndSec < project.durationSec - 0.05) {
          video.pause();
          voiceAudioRef.current?.pause();
          setCurrentTime(mix.trimEndSec);
          return;
        }
        setCurrentTime(t);

        const vo = voiceAudioRef.current;
        if (vo && activeTake) {
          const desiredVoTime = t - mix.voOffsetSec;
          const voDur = vo.duration || activeTake.durationSec || project.durationSec;
          if (desiredVoTime < 0 || desiredVoTime >= voDur) {
            if (!vo.paused) vo.pause();
          } else if (vo.paused) {
            vo.currentTime = desiredVoTime;
            vo.play().catch(() => {});
          } else if (Math.abs(vo.currentTime - desiredVoTime) > 0.16) {
            vo.currentTime = desiredVoTime;
          }
        }
        rafId = requestAnimationFrame(syncClock);
      }
    };

    const onPlay = () => {
      setIsPlaying(true);
      rafId = requestAnimationFrame(syncClock);
    };
    const onPause = () => {
      setIsPlaying(false);
      cancelAnimationFrame(rafId);
      setCurrentTime(video.currentTime);
      voiceAudioRef.current?.pause();
    };
    const onEnded = () => {
      setIsPlaying(false);
      cancelAnimationFrame(rafId);
      setCurrentTime(mix.trimStartSec);
      video.currentTime = mix.trimStartSec;
      const vo = voiceAudioRef.current;
      if (vo) {
        vo.pause();
        vo.currentTime = 0;
      }
    };
    const onTimeUpdate = () => setCurrentTime(video.currentTime);

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', onEnded);
    video.addEventListener('timeupdate', onTimeUpdate);

    return () => {
      cancelAnimationFrame(rafId);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('timeupdate', onTimeUpdate);
    };
  }, [activeTake, project.id, project.durationSec, mix.trimEndSec, mix.trimStartSec, mix.voOffsetSec]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(project.durationSec, timeSec));
      setCurrentTime(clamped);
      if (videoRef.current) videoRef.current.currentTime = clamped;
      if (voiceAudioRef.current && activeTake) {
        const desiredVoTime = clamped - mix.voOffsetSec;
        const voDur = voiceAudioRef.current.duration || activeTake.durationSec || project.durationSec;
        if (desiredVoTime >= 0 && desiredVoTime < voDur) {
          voiceAudioRef.current.currentTime = desiredVoTime;
        } else {
          voiceAudioRef.current.pause();
        }
      }
      onSeekExternal?.(clamped);
    },
    [project.durationSec, activeTake, mix.voOffsetSec, onSeekExternal],
  );

  const handleTogglePlay = useCallback(() => {
    const video = videoRef.current;
    const vo = voiceAudioRef.current;
    if (!video) return;

    if (video.paused || video.ended) {
      if (video.currentTime < mix.trimStartSec || video.currentTime >= mix.trimEndSec - 0.1) {
        video.currentTime = mix.trimStartSec;
      }
      video.play().catch(() => {});
      if (vo && activeTake) {
        const desiredVoTime = video.currentTime - mix.voOffsetSec;
        const voDur = vo.duration || activeTake.durationSec || project.durationSec;
        if (desiredVoTime >= 0 && desiredVoTime < voDur) {
          vo.currentTime = desiredVoTime;
          vo.play().catch(() => {});
        }
      }
    } else {
      video.pause();
      vo?.pause();
    }
  }, [activeTake, project.durationSec, mix.trimStartSec, mix.trimEndSec, mix.voOffsetSec]);

  const handleRestart = useCallback(() => {
    handleSeek(mix.trimStartSec);
    videoRef.current?.play().catch(() => {});
  }, [handleSeek, mix.trimStartSec]);

  const handleFullscreen = useCallback(() => {
    const target = containerRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      target.requestFullscreen?.().catch(() => {});
    }
  }, []);

  return (
    <div className="space-y-4">
      {activeTake && <audio ref={voiceAudioRef} src={activeTake.audioUrl} preload="auto" />}

      {/* Video Stage */}
      <div
        ref={containerRef}
        className={`relative mx-auto overflow-hidden rounded-2xl border border-white/[0.08] bg-[#08080a] ${
          isLandscape
            ? 'w-full aspect-video'
            : compact
            ? 'w-full max-w-[232px] aspect-[9/16]'
            : 'w-full max-w-[276px] aspect-[9/16]'
        }`}
      >
        <video
          key={project.id}
          ref={videoRef}
          src={project.isDefault ? `${project.videoUrl}#t=0.2` : project.videoUrl}
          playsInline
          preload="metadata"
          onClick={handleTogglePlay}
          aria-label={project.title}
          className="h-full w-full bg-[#08080a] object-contain"
        />

        {showCaptions && captionText && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-4 pt-10 pb-4">
            <p className="text-center text-sm font-medium leading-snug text-[#f4f3ef] drop-shadow">
              {captionText}
            </p>
          </div>
        )}

        {!isPlaying && (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label="Play video preview"
            className="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors hover:bg-black/30"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/30 bg-[#0f0f12]/80 text-[#f4f3ef] backdrop-blur-sm">
              <Play className="ml-0.5 h-6 w-6" aria-hidden="true" />
            </span>
          </button>
        )}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#f4f3ef] px-4 text-xs font-semibold text-[#0c0c0d] whitespace-nowrap transition-colors hover:bg-white"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Play
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart from trim start"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#161619] text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f3ef]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleCaptions}
            aria-pressed={showCaptions}
            aria-label={showCaptions ? 'Hide captions' : 'Show captions'}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
              showCaptions
                ? 'border-[#e06834]/60 bg-[#e06834]/12 text-[#f4f3ef]'
                : 'border-white/10 bg-[#161619] text-[#a1a1aa] hover:text-[#f4f3ef]'
            }`}
          >
            <Subtitles className="h-3.5 w-3.5" aria-hidden="true" />
            Captions
          </button>

          <button
            type="button"
            onClick={onToggleOriginalAudio}
            disabled={!project.hasAudio}
            aria-pressed={!isSfxMuted}
            aria-label={isSfxMuted ? 'Unmute original video audio' : 'Mute original video audio'}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-[#161619] px-3 text-xs font-medium text-[#a1a1aa] whitespace-nowrap transition-colors hover:border-white/20 hover:text-[#f4f3ef] disabled:opacity-40"
          >
            {isSfxMuted ? (
              <>
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                Orig Off
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 text-[#c8bba8]" aria-hidden="true" />
                {Math.round(mix.sfxVolume * 100)}%
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleFullscreen}
            aria-label="Toggle fullscreen preview"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#161619] text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f3ef]"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Synced Waveform Timeline */}
      <WaveformTimeline
        scenes={project.scenes}
        durationSec={project.durationSec}
        currentTime={currentTime}
        activeSceneIndex={activeSceneIndex}
        peaks={activeTake?.peaks ?? []}
        audioDurationSec={activeTake?.durationSec ?? 0}
        mix={mix}
        onSeek={handleSeek}
        onSelectScene={(idx) => {
          const scene = project.scenes[idx];
          if (scene) handleSeek(scene.startSec);
        }}
      />
    </div>
  );
}
