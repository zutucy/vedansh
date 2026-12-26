import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SCENES,
  VIDEO_DURATION_SEC,
  MAX_UPLOAD_BYTES,
  addSceneAfter,
  removeSceneById,
  countWords,
  estimateSceneDuration,
  computeTotalEstimatedDuration,
  getActiveSceneIndex,
  getPacingStatus,
  formatTimecode,
  formatBytes,
  slugifyFilename,
  parseWavDurationSec,
  extractWaveformPeaks,
  buildFullScriptText,
  clampMixSettings,
  validateVideoUploadMeta,
  buildScenesFromCutPoints,
  normalizeAiScenes,
  GEMINI_VOICE_LIBRARY,
  NARRATION_LANGUAGES,
  NARRATION_STYLE_PRESETS,
  TTS_MODELS,
  filterVoices,
  buildDeliveryInstruction,
  cuesFromScenes,
  serializeSrt,
  serializeVtt,
  chunkTextForLongNarration,
  validateAudioUploadMeta,
  MAX_AUDIO_UPLOAD_BYTES,
} from './voiceover';
import { parseRoute, routeToPath } from './router';
import { validateAudioMagicBytes, validateVideoMagicBytes, scrubSensitiveText } from '../../server/security';

function makeTestWav(durationSec: number, sampleRate = 24000): Uint8Array {
  const numSamples = Math.round(durationSec * sampleRate);
  const dataBytes = numSamples * 2;
  const buf = new Uint8Array(44 + dataBytes);
  const view = new DataView(buf.buffer);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) buf[off + i] = str.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i++) {
    const val = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 16000);
    view.setInt16(44 + i * 2, val, true);
  }
  return buf;
}

test('default scenes cover exact 0.00s to 27.00s timeline contiguously', () => {
  assert.equal(DEFAULT_SCENES.length, 7);
  assert.equal(DEFAULT_SCENES[0].startSec, 0);
  assert.equal(DEFAULT_SCENES[DEFAULT_SCENES.length - 1].endSec, VIDEO_DURATION_SEC);
  for (let i = 1; i < DEFAULT_SCENES.length; i++) {
    assert.equal(DEFAULT_SCENES[i].startSec, DEFAULT_SCENES[i - 1].endSec);
  }
});

test('addSceneAfter and removeSceneById preserve contiguous timeline', () => {
  const expanded = addSceneAfter(DEFAULT_SCENES, 1, VIDEO_DURATION_SEC);
  assert.equal(expanded.length, 8);
  assert.equal(expanded[0].startSec, 0);
  assert.equal(expanded[expanded.length - 1].endSec, VIDEO_DURATION_SEC);
  for (let i = 1; i < expanded.length; i++) {
    assert.equal(expanded[i].startSec, expanded[i - 1].endSec);
    assert.equal(expanded[i].index, i + 1);
  }

  const shrunk = removeSceneById(expanded, expanded[2].id);
  assert.equal(shrunk.length, 7);
  assert.equal(shrunk[0].startSec, 0);
  assert.equal(shrunk[shrunk.length - 1].endSec, VIDEO_DURATION_SEC);
  for (let i = 1; i < shrunk.length; i++) {
    assert.equal(shrunk[i].startSec, shrunk[i - 1].endSec);
  }
});

test('countWords ignores ellipses and Hindi danda punctuation', () => {
  assert.equal(countWords('1932 mein, ek fauj pakshiyon se haar gayi.'), 8);
  assert.equal(countWords('जीत किसकी? Emu… आज भी वहीं हैं।'), 7);
  assert.equal(countWords('   '), 0);
});

test('getActiveSceneIndex maps video timestamps to correct scene', () => {
  assert.equal(getActiveSceneIndex(0, DEFAULT_SCENES), 0);
  assert.equal(getActiveSceneIndex(3.54, DEFAULT_SCENES), 0);
  assert.equal(getActiveSceneIndex(3.55, DEFAULT_SCENES), 1);
  assert.equal(getActiveSceneIndex(15.55, DEFAULT_SCENES), 4);
  assert.equal(getActiveSceneIndex(27.0, DEFAULT_SCENES), 6);
  assert.equal(getActiveSceneIndex(99, DEFAULT_SCENES), 6);
});

test('pacing estimator lands near 27 seconds for the default script', () => {
  const est = computeTotalEstimatedDuration(DEFAULT_SCENES);
  assert.ok(est >= 21 && est <= 27.5, `expected ~24-26s duration, got ${est}`);
  assert.equal(getPacingStatus(26.2, 27), 'ideal');
  assert.equal(getPacingStatus(28.5, 27), 'over');
  assert.equal(getPacingStatus(18.0, 27), 'tight');
});

test('formatTimecode, formatBytes, and slugifyFilename work cleanly', () => {
  assert.equal(formatTimecode(0), '00:00.0');
  assert.equal(formatTimecode(3.55), '00:03.5');
  assert.equal(formatTimecode(27.0), '00:27.0');
  assert.equal(formatBytes(1024 * 1024 * 2.5), '2.5 MB');
  assert.equal(slugifyFilename('1932 Emu War: Final Cut!'), '1932-emu-war-final-cut');
});

test('estimateSceneDuration scales inversely with speaking speed', () => {
  const slow = estimateSceneDuration('Australia mein bees hazaar emu, gehu ke khet kha gaye.', 2.2);
  const fast = estimateSceneDuration('Australia mein bees hazaar emu, gehu ke khet kha gaye.', 3.2);
  assert.ok(slow > fast);
});

test('buildFullScriptText switches between Devanagari and Roman Hinglish cleanly', () => {
  const dev = buildFullScriptText(DEFAULT_SCENES, true);
  const rom = buildFullScriptText(DEFAULT_SCENES, false);
  assert.ok(dev.includes('उन्नीस सौ बत्तीस'));
  assert.ok(rom.includes('1932 mein'));
});

test('parseWavDurationSec and extractWaveformPeaks read PCM WAV correctly', () => {
  const wav = makeTestWav(1.5, 24000);
  const dur = parseWavDurationSec(wav);
  assert.ok(Math.abs(dur - 1.5) < 0.01, `expected ~1.5s, got ${dur}`);

  const peaks = extractWaveformPeaks(wav, 32);
  assert.equal(peaks.length, 32);
  assert.ok(peaks.every((p) => p >= 0.06 && p <= 1));
  assert.equal(parseWavDurationSec(new Uint8Array([1, 2, 3])), 0);
});

test('clampMixSettings enforces safe trim, volume, and offset bounds', () => {
  const mix = clampMixSettings(
    { voVolume: 5, sfxVolume: -1, voOffsetSec: 9, trimStartSec: 18, trimEndSec: 10 },
    20,
  );
  assert.equal(mix.voVolume, 1.5);
  assert.equal(mix.sfxVolume, 0);
  assert.equal(mix.voOffsetSec, 3);
  assert.equal(mix.trimStartSec, 18);
  assert.equal(mix.trimEndSec, 18.5);
});

test('validateVideoUploadMeta checks extension and size limit', () => {
  assert.equal(validateVideoUploadMeta('my-reel.mp4', 1024 * 1024).ok, true);
  assert.equal(validateVideoUploadMeta('clip.MOV', 5000).ext, '.mov');
  assert.equal(validateVideoUploadMeta('malware.exe', 5000).ok, false);
  assert.equal(validateVideoUploadMeta('empty.mp4', 0).ok, false);
  assert.equal(validateVideoUploadMeta('huge.mp4', MAX_UPLOAD_BYTES + 1).ok, false);
});

test('buildScenesFromCutPoints merges close cuts and handles cutless videos', () => {
  const windows = buildScenesFromCutPoints([3.4, 3.6, 7.5, 11.4], 15);
  assert.equal(windows[0].startSec, 0);
  assert.equal(windows[windows.length - 1].endSec, 15);
  assert.ok(windows.length >= 3);

  const fallback = buildScenesFromCutPoints([], 16);
  assert.ok(fallback.length >= 2);
  assert.equal(fallback[0].startSec, 0);
  assert.equal(fallback[fallback.length - 1].endSec, 16);
});

test('normalizeAiScenes safely fills missing fields and aligns windows', () => {
  const normalized = normalizeAiScenes(
    [{ label: 'Intro', displayText: 'Ek kahani shuru hoti hai.', ttsText: 'एक कहानी शुरू होती है।' }],
    [
      { startSec: 0, endSec: 4 },
      { startSec: 4, endSec: 8 },
    ],
  );
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].label, 'Intro');
  assert.equal(normalized[1].startSec, 4);
  assert.ok(normalized[1].displayText.length > 0);
});

test('parseRoute and routeToPath round-trip all Vedansh pages', () => {
  assert.deepEqual(parseRoute('/'), { page: 'dashboard' });
  assert.deepEqual(parseRoute('/dashboard'), { page: 'dashboard' });
  assert.deepEqual(parseRoute('/projects/new'), { page: 'new-project' });
  assert.deepEqual(parseRoute('/history'), { page: 'history' });
  assert.deepEqual(parseRoute('/settings'), { page: 'settings' });
  assert.deepEqual(parseRoute('/projects/default-emu-war/script'), {
    page: 'script',
    projectId: 'default-emu-war',
  });
  assert.equal(routeToPath({ page: 'mix-export', projectId: 'default-emu-war' }), '/projects/default-emu-war/mix-export');
});

test('validateVideoMagicBytes rejects spoofed extensions and accepts valid headers', () => {
  const validMp4 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const validWebm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81]);
  const fakeFile = Buffer.from('MZfake-executable-header');
  assert.equal(validateVideoMagicBytes(validMp4, '.mp4').ok, true);
  assert.equal(validateVideoMagicBytes(validWebm, '.webm').ok, true);
  assert.equal(validateVideoMagicBytes(fakeFile, '.mp4').ok, false);
  assert.equal(validateVideoMagicBytes(fakeFile, '.webm').ok, false);
});

test('scrubSensitiveText masks accidental key patterns', () => {
  const scrubbed = scrubSensitiveText('Error with key AIzaSyB1234567890abcdefghijklmnop failed');
  assert.equal(scrubbed.includes('AIzaSyB'), false);
  assert.ok(scrubbed.includes('[REDACTED_KEY]'));
});

test('narration catalog exposes 12 languages, 30 voices without assumed gender, 10 presets, and 2 TTS models', () => {
  assert.equal(NARRATION_LANGUAGES.length, 12);
  assert.equal(GEMINI_VOICE_LIBRARY.length, 30);
  assert.equal(NARRATION_STYLE_PRESETS.length, 10);
  assert.equal(TTS_MODELS.length, 2);
  assert.ok(NARRATION_LANGUAGES.some((l) => l.code === 'hinglish' && l.apiLanguageCode === 'hi-IN'));
  assert.ok(NARRATION_LANGUAGES.some((l) => l.code === 'en-IN'));
  assert.ok(NARRATION_LANGUAGES.some((l) => l.code === 'en-US'));
  assert.ok(GEMINI_VOICE_LIBRARY.every((v) => !('gender' in v)));
});

test('filterVoices handles search, trait tag, and favorites cleanly', () => {
  const favs = filterVoices(GEMINI_VOICE_LIBRARY, '', 'favorites', ['Charon', 'Kore']);
  assert.equal(favs.length, 2);

  const byName = filterVoices(GEMINI_VOICE_LIBRARY, 'puck', 'all', []);
  assert.equal(byName.length, 1);
  assert.equal(byName[0].id, 'Puck');
});

test('buildDeliveryInstruction includes language guidance, pace, tone, emphasis, and glossary', () => {
  const text = buildDeliveryInstruction(
    'Calm storytelling.',
    'hinglish',
    {
      pace: 1.1,
      expression: 'balanced',
      tone: 'warm',
      emotionalIntensity: 'medium',
      pauseDuration: 'natural',
      emphasisWords: '1932, Australia',
    },
    [{ id: 'g1', term: 'Emu', pronunciation: 'ee-myoo' }],
    'Avoid rushing numbers.',
  );
  assert.ok(text.includes('code-mixed'));
  assert.ok(text.includes('ee-myoo'));
  assert.ok(text.includes('1932, Australia'));
  assert.ok(text.includes('Avoid rushing numbers.'));
});

test('subtitles serialize cleanly to SRT and VTT formats', () => {
  const cues = cuesFromScenes(DEFAULT_SCENES.slice(0, 2));
  const srt = serializeSrt(cues);
  const vtt = serializeVtt(cues);
  assert.ok(srt.includes('00:00:00,000 --> 00:00:03,550'));
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(vtt.includes('00:00:00.000 --> 00:00:03.550'));
});

test('chunkTextForLongNarration splits on sentence boundaries without dropping text', () => {
  const script = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} tells part of the story clearly.`).join(' ');
  const chunks = chunkTextForLongNarration(script, 140);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.endsWith('.')));
  assert.equal(chunks.join(' '), script);
});

test('validateAudioUploadMeta and validateAudioMagicBytes validate formats and signatures', () => {
  assert.equal(validateAudioUploadMeta('voice.mp3', 2000).ok, true);
  assert.equal(validateAudioUploadMeta('track.flac', 5000).ok, true);
  assert.equal(validateAudioUploadMeta('bad.exe', 1000).ok, false);
  assert.equal(validateAudioUploadMeta('huge.wav', MAX_AUDIO_UPLOAD_BYTES + 1).ok, false);

  const wavHeader = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1');
  const mp3Header = Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00', 'latin1');
  const spoofed = Buffer.from('NOT_A_REAL_AUDIO_FILE_HEADER');
  assert.equal(validateAudioMagicBytes(wavHeader, '.wav').ok, true);
  assert.equal(validateAudioMagicBytes(mp3Header, '.mp3').ok, true);
  assert.equal(validateAudioMagicBytes(spoofed, '.wav').ok, false);
  assert.equal(validateAudioMagicBytes(spoofed, '.mp3').ok, false);
});

