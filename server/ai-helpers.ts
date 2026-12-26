/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { GoogleGenAI } from '@google/genai';
import { getLanguageOption } from '../src/lib/narration.ts';
import type { NarrationLanguageCode, ScriptScene } from '../src/lib/voiceover.ts';
import { scrubSensitiveText } from './security.ts';

const execFileAsync = promisify(execFile);

export function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = scrubSensitiveText(err instanceof Error ? err.message : String(err));
  if (/API_KEY_INVALID|API key not valid/i.test(raw)) {
    return {
      status: 400,
      message: 'The configured Gemini API key appears invalid. Please verify it in server Secrets.',
    };
  }
  if (/PERMISSION_DENIED|403/.test(raw)) {
    return {
      status: 403,
      message: 'Permission denied for Gemini API. Please check your key permissions in Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/.test(raw)) {
    return {
      status: 429,
      message: 'API quota or rate limit reached. Billing tier or a short pause may be required.',
    };
  }
  if (/NOT_FOUND|404/.test(raw)) {
    return {
      status: 404,
      message: 'The requested AI model endpoint was not found or is unavailable for this account.',
    };
  }
  return {
    status: 500,
    message: raw.length > 240 ? `${raw.slice(0, 240)}...` : raw || 'AI request failed.',
  };
}

export async function synthesizeWithRetry(
  audioAi: GoogleGenAI,
  params: Parameters<GoogleGenAI['interactions']['create']>[0],
  maxAttempts = 2,
): Promise<Buffer> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const interaction = (await audioAi.interactions.create(params)) as {
        output_audio?: { data?: string; mime_type?: string };
      };
      const base64Audio = interaction?.output_audio?.data;
      if (!base64Audio) {
        throw new Error('Speech synthesis returned no audio data.');
      }
      return Buffer.from(base64Audio, 'base64');
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = /503|500|502|504|ECONNRESET|ETIMEDOUT|temporarily/i.test(msg);
      if (!retryable || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * attempt));
    }
  }
  throw lastErr ?? new Error('Voice synthesis failed.');
}

/**
 * Concatenates multiple WAV segments seamlessly at 24kHz mono with a clean natural silence gap
 * and subtle fade-in/out to prevent clicks between chunks.
 */
export async function concatWavSegments(segments: Buffer[], gapSec = 0.28): Promise<Buffer> {
  if (segments.length === 0) throw new Error('No audio segments to combine.');
  if (segments.length === 1) return segments[0];

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vedansh-concat-'));
  try {
    const inputArgs: string[] = ['-y'];
    const filterParts: string[] = [];
    const concatInputs: string[] = [];
    const safeGap = Math.max(0.05, Math.min(1.5, gapSec));

    for (let i = 0; i < segments.length; i++) {
      const segPath = path.join(tmpDir, `seg-${i}.wav`);
      await fs.writeFile(segPath, segments[i]);
      inputArgs.push('-i', segPath);
      const label = `a${i}`;
      const padTail = i < segments.length - 1 ? `,apad=pad_dur=${safeGap.toFixed(2)}` : '';
      filterParts.push(`[${i}:a]aresample=24000,aformat=channel_layouts=mono,afade=t=in:st=0:d=0.015${padTail}[${label}]`);
      concatInputs.push(`[${label}]`);
    }

    const outPath = path.join(tmpDir, 'combined.wav');
    filterParts.push(`${concatInputs.join('')}concat=n=${segments.length}:v=0:a=1,alimiter=limit=0.95[out]`);

    await execFileAsync(
      'ffmpeg',
      [
        ...inputArgs,
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[out]',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        outPath,
      ],
      { timeout: 45000 },
    );

    return await fs.readFile(outPath);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function translateScenesWithGemini(
  ai: GoogleGenAI,
  scenes: ScriptScene[],
  sourceLang: NarrationLanguageCode,
  targetLang: NarrationLanguageCode,
): Promise<Array<{ id: string; displayText: string; ttsText: string; direction: string }>> {
  const srcMeta = getLanguageOption(sourceLang);
  const tgtMeta = getLanguageOption(targetLang);

  const scriptRules =
    targetLang === 'hinglish'
      ? 'Output natural code-mixed Indian Hinglish. Write clean Roman Hindi + natural English words in displayText, AND Devanagari Hindi + common English words in ttsText for crisp hi-IN pronunciation.'
      : targetLang === 'hi-IN'
      ? 'Output authentic, natural Hindi in correct Devanagari script in BOTH displayText and ttsText. Avoid stiff literal translations.'
      : `Output natural, idiomatic ${tgtMeta.label} in native ${tgtMeta.scriptName} script in BOTH displayText and ttsText.`;

  const prompt = [
    `Translate these ${scenes.length} narration scenes from ${srcMeta.label} (${srcMeta.scriptName}) to ${tgtMeta.label} (${tgtMeta.scriptName}).`,
    scriptRules,
    'STRICT RULES:',
    '- Preserve EVERY historical fact, date, number, statistic, proper noun, person name, and place name accurately.',
    '- Do NOT invent new facts, remove key details, or change the meaning.',
    '- Keep phrasing natural and conversational for spoken narration — never robotic word-for-word translation.',
    '- Keep spoken length close to each scene window so narration fits comfortably.',
    '- Keep direction concise (5-10 words) in English.',
    'Return exactly one object per scene in the same order with matching id.',
    'SCENES:',
    JSON.stringify(
      scenes.map((s) => ({
        id: s.id,
        label: s.label,
        windowSec: Math.round((s.endSec - s.startSec) * 100) / 100,
        text: s.displayText || s.ttsText,
        direction: s.direction,
      })),
    ),
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: prompt,
    generation_config: { thinking_level: 'minimal' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          scenes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                displayText: { type: 'string' },
                ttsText: { type: 'string' },
                direction: { type: 'string' },
              },
              required: ['id', 'displayText', 'ttsText', 'direction'],
            },
          },
        },
        required: ['scenes'],
      },
    },
    store: false,
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{"scenes":[]}') as {
    scenes?: Array<{ id?: string; displayText?: string; ttsText?: string; direction?: string }>;
  };

  return scenes.map((scene, idx) => {
    const match =
      parsed.scenes?.find((r) => r.id === scene.id) ?? parsed.scenes?.[idx] ?? {};
    const displayText =
      typeof match.displayText === 'string' && match.displayText.trim()
        ? match.displayText.trim().slice(0, 420)
        : scene.displayText;
    const ttsText =
      typeof match.ttsText === 'string' && match.ttsText.trim()
        ? match.ttsText.trim().slice(0, 420)
        : displayText;
    const direction =
      typeof match.direction === 'string' && match.direction.trim()
        ? match.direction.trim().slice(0, 180)
        : scene.direction;
    return { id: scene.id, displayText, ttsText, direction };
  });
}

export async function detectLanguageWithGemini(
  ai: GoogleGenAI,
  sampleText: string,
): Promise<{ language: NarrationLanguageCode; confidence: string }> {
  const allowed = ['hinglish', 'hi-IN', 'en-IN', 'en-US', 'mr-IN', 'bn-IN', 'ta-IN', 'te-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'pa-IN'];
  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: [
      'Identify the language of this narration script. Choose exactly one code from:',
      allowed.join(', '),
      'Note: Romanized Hindi mixed with English is "hinglish". Devanagari Hindi is "hi-IN".',
      `Text: "${sampleText.slice(0, 800)}"`,
    ].join('\n'),
    generation_config: { thinking_level: 'minimal' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          language: { type: 'string' },
          confidence: { type: 'string' },
        },
        required: ['language', 'confidence'],
      },
    },
    store: false,
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    language?: string;
    confidence?: string;
  };
  const code = allowed.includes(parsed.language ?? '') ? (parsed.language as NarrationLanguageCode) : 'hinglish';
  return {
    language: code,
    confidence: typeof parsed.confidence === 'string' ? parsed.confidence.slice(0, 24) : 'medium',
  };
}
