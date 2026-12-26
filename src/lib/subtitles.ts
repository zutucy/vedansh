/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

export interface SubtitleCue {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

function pad(num: number, len = 2): string {
  return String(Math.floor(Math.max(0, num))).padStart(len, '0');
}

export function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}

export function formatVttTimestamp(seconds: number): string {
  return formatSrtTimestamp(seconds).replace(',', '.');
}

export function cuesFromScenes(
  scenes: Array<{ id: string; startSec: number; endSec: number; displayText: string; ttsText: string }>,
  useDevanagari = false,
): SubtitleCue[] {
  return scenes
    .map((scene, idx) => ({
      id: scene.id,
      index: idx + 1,
      startSec: Math.max(0, Math.round(scene.startSec * 1000) / 1000),
      endSec: Math.max(scene.startSec + 0.2, Math.round(scene.endSec * 1000) / 1000),
      text: (useDevanagari ? scene.ttsText : scene.displayText).trim() || scene.displayText.trim() || scene.ttsText.trim(),
    }))
    .filter((cue) => cue.text.length > 0);
}

export function sanitizeSubtitleCues(raw: unknown): SubtitleCue[] {
  if (!Array.isArray(raw)) return [];
  const list: SubtitleCue[] = [];
  for (let i = 0; i < raw.length && list.length < 120; i++) {
    const item = raw[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const text = typeof item.text === 'string' ? item.text.trim().slice(0, 420) : '';
    const startSec = Number(item.startSec);
    const endSec = Number(item.endSec);
    if (!text || !Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < 0 || endSec <= startSec) {
      continue;
    }
    list.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : `cue-${list.length + 1}`,
      index: list.length + 1,
      startSec: Math.round(startSec * 1000) / 1000,
      endSec: Math.round(endSec * 1000) / 1000,
      text,
    });
  }
  return list.sort((a, b) => a.startSec - b.startSec).map((c, idx) => ({ ...c, index: idx + 1 }));
}

export function serializeSrt(cues: SubtitleCue[]): string {
  return cues
    .map((cue, idx) => {
      return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${cue.text}`;
    })
    .join('\n\n')
    .concat(cues.length > 0 ? '\n' : '');
}

export function serializeVtt(cues: SubtitleCue[]): string {
  const body = cues
    .map((cue) => `${formatVttTimestamp(cue.startSec)} --> ${formatVttTimestamp(cue.endSec)}\n${cue.text}`)
    .join('\n\n');
  return body ? `WEBVTT\n\n${body}\n` : 'WEBVTT\n';
}

export function chunkTextForLongNarration(text: string, maxChars = 700): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const paragraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  const pushChunk = () => {
    if (current.trim()) {
      chunks.push(current.trim());
      current = '';
    }
  };

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).trim().length <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
      continue;
    }
    pushChunk();
    if (para.length <= maxChars) {
      current = para;
      continue;
    }
    // Split on sentence boundaries (Latin + Devanagari danda) without cutting mid-sentence
    const sentences = para.match(/[^.?!।]+[.?!।]?/g) ?? [para];
    for (const s of sentences) {
      const trimmed = s.trim();
      if (!trimmed) continue;
      if ((current + ' ' + trimmed).trim().length <= maxChars) {
        current = current ? `${current} ${trimmed}` : trimmed;
      } else {
        pushChunk();
        current = trimmed;
      }
    }
    pushChunk();
  }
  pushChunk();
  return chunks;
}
