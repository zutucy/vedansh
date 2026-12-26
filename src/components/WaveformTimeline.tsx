import React, { useRef } from 'react';
import type { MixSettings, ScriptScene } from '../lib/voiceover';
import { formatTimecode } from '../lib/voiceover';

interface WaveformTimelineProps {
  scenes: ScriptScene[];
  durationSec: number;
  currentTime: number;
  activeSceneIndex: number;
  peaks: number[];
  audioDurationSec: number;
  mix: MixSettings;
  onSeek: (timeSec: number) => void;
  onSelectScene: (index: number) => void;
}

export function WaveformTimeline({
  scenes,
  durationSec,
  currentTime,
  activeSceneIndex,
  peaks,
  audioDurationSec,
  mix,
  onSeek,
  onSelectScene,
}: WaveformTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const safeDur = Math.max(1, durationSec);

  const seekFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(ratio * safeDur);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    seekFromClientX(e.clientX);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeek(Math.min(safeDur, currentTime + 0.5));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - 0.5));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onSeek(mix.trimStartSec);
    } else if (e.key === 'End') {
      e.preventDefault();
      onSeek(mix.trimEndSec);
    }
  };

  const playheadPct = Math.max(0, Math.min(100, (currentTime / safeDur) * 100));
  const trimStartPct = Math.max(0, Math.min(100, (mix.trimStartSec / safeDur) * 100));
  const trimEndPct = Math.max(trimStartPct, Math.min(100, (mix.trimEndSec / safeDur) * 100));
  const audioLeftPct = (mix.voOffsetSec / safeDur) * 100;
  const audioWidthPct = audioDurationSec > 0 ? (audioDurationSec / safeDur) * 100 : 0;

  return (
    <div className="space-y-3" data-testid="waveform-timeline">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#a1a1aa]">
        <span className="font-mono tabular-nums text-[#f4f3ef]">
          {formatTimecode(currentTime)}
          <span className="text-[#767681]"> / {formatTimecode(safeDur)}</span>
        </span>
        <span className="font-mono tabular-nums">
          {audioDurationSec > 0
            ? `VO ${audioDurationSec.toFixed(2)}s${Math.abs(mix.voOffsetSec) > 0.01 ? ` (${mix.voOffsetSec > 0 ? '+' : ''}${mix.voOffsetSec.toFixed(1)}s)` : ''}`
            : 'No voiceover track yet'}
        </span>
      </div>

      {/* Scrub Track */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Timeline playhead"
        aria-valuemin={0}
        aria-valuemax={safeDur}
        aria-valuenow={Math.round(currentTime * 10) / 10}
        aria-valuetext={formatTimecode(currentTime)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onKeyDown={handleKeyDown}
        className="relative h-20 select-none overflow-hidden rounded-xl border border-white/[0.08] bg-[#101012] cursor-ew-resize"
      >
        {/* Scene bands */}
        {scenes.map((scene, idx) => {
          const leftPct = (scene.startSec / safeDur) * 100;
          const widthPct = ((scene.endSec - scene.startSec) / safeDur) * 100;
          const isActive = idx === activeSceneIndex;
          return (
            <div
              key={scene.id}
              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
              className={`absolute inset-y-0 border-r border-white/[0.07] last:border-r-0 transition-colors ${
                isActive ? 'bg-white/[0.05]' : 'bg-transparent'
              }`}
            >
              <span
                className={`absolute top-1.5 left-1.5 font-mono text-[10px] leading-none tabular-nums ${
                  isActive ? 'text-[#f4f3ef]' : 'text-[#767681]'
                }`}
              >
                {String(scene.index).padStart(2, '0')}
              </span>
            </div>
          );
        })}

        {/* Audio Waveform Bars */}
        {peaks.length > 0 ? (
          <div
            style={{ left: `${audioLeftPct}%`, width: `${audioWidthPct || 100}%` }}
            className="pointer-events-none absolute inset-y-0 flex items-center gap-[1.5px] px-1 pt-5 pb-1.5"
            aria-hidden="true"
          >
            {peaks.map((peak, i) => {
              const barPct = audioLeftPct + ((i + 0.5) / peaks.length) * (audioWidthPct || 100);
              const passed = barPct <= playheadPct;
              const heightPct = Math.max(10, Math.round(peak * 86));
              return (
                <span
                  key={i}
                  style={{ height: `${heightPct}%` }}
                  className={`flex-1 rounded-[1px] transition-colors ${
                    passed ? 'bg-[#e06834]' : 'bg-[#c8bba8]/40'
                  }`}
                />
              );
            })}
          </div>
        ) : (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-3.5 text-center text-xs text-[#767681]"
            aria-hidden="true"
          >
            Generate a voiceover in Voice Studio to view synced waveform
          </div>
        )}

        {/* Trim Out / In dim masks */}
        {trimStartPct > 0.3 && (
          <div
            style={{ width: `${trimStartPct}%` }}
            className="pointer-events-none absolute inset-y-0 left-0 border-r border-white/50 bg-black/65"
            aria-hidden="true"
          />
        )}
        {trimEndPct < 99.7 && (
          <div
            style={{ left: `${trimEndPct}%`, right: 0 }}
            className="pointer-events-none absolute inset-y-0 border-l border-white/50 bg-black/65"
            aria-hidden="true"
          />
        )}

        {/* Playhead */}
        <div
          style={{ left: `${playheadPct}%` }}
          className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2 bg-[#f4f3ef]"
          aria-hidden="true"
        >
          <span className="absolute -top-0.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-xs bg-[#e06834]" />
        </div>
      </div>

      {/* Scrollable Scene Marker Row */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {scenes.map((scene, idx) => {
          const isActive = idx === activeSceneIndex;
          return (
            <button
              key={scene.id}
              type="button"
              onClick={() => onSelectScene(idx)}
              aria-label={`Jump to scene ${scene.index}: ${scene.label}`}
              className={`flex min-w-[74px] flex-1 flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                isActive
                  ? 'border-[#e06834]/70 bg-[#1e1e24] text-[#f4f3ef]'
                  : 'border-white/[0.07] bg-[#141417] text-[#a1a1aa] hover:border-white/15 hover:text-[#f4f3ef]'
              }`}
            >
              <span className="font-mono text-[10px] leading-none tabular-nums">
                {scene.startSec.toFixed(1)}s
              </span>
              <span className="mt-1 w-full truncate text-[11px] font-medium leading-none">
                {scene.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
