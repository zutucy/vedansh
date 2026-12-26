import type { NextFunction, Request, Response } from 'express';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SAFE_PROJECT_ID_PATTERN = UUID_PATTERN;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isValidProjectId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_PROJECT_ID_PATTERN.test(value);
}

/**
 * Scrubs any accidental secret/key patterns from errors or log messages.
 */
export function scrubSensitiveText(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(api[_-]?key\s*[:=]\s*)['"]?[0-9A-Za-z_-]{12,}['"]?/gi, '$1[REDACTED]');
}

/**
 * Validates actual container magic bytes for uploaded videos instead of trusting extension alone.
 */
export function validateVideoMagicBytes(header: Buffer, ext: string): { ok: boolean; error?: string } {
  if (header.byteLength < 12) {
    return { ok: false, error: 'File is too small to be a valid video.' };
  }

  // ISO BMFF family (MP4, M4V, MOV): bytes 4..8 are "ftyp"
  const boxType = header.subarray(4, 8).toString('ascii');
  const isIsoBmff = boxType === 'ftyp' || boxType === 'moov' || boxType === 'wide' || boxType === 'mdat';

  // EBML family (WebM, MKV): starts with 0x1A 0x45 0xDF 0xA3
  const isEbml =
    header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3;

  if (ext === '.webm' || ext === '.mkv') {
    if (!isEbml) {
      return { ok: false, error: 'File header does not match a valid WebM or MKV video.' };
    }
    return { ok: true };
  }

  if (ext === '.mp4' || ext === '.m4v' || ext === '.mov') {
    if (!isIsoBmff) {
      return { ok: false, error: 'File header does not match a valid MP4 or MOV video.' };
    }
    return { ok: true };
  }

  return { ok: false, error: 'Unsupported video container format.' };
}

/**
 * Validates actual container magic bytes for uploaded audio files.
 */
export function validateAudioMagicBytes(header: Buffer, ext: string): { ok: boolean; error?: string } {
  if (header.byteLength < 2) {
    return { ok: false, error: 'File is too small to be a valid audio file.' };
  }
  const ascii4 = header.byteLength >= 4 ? header.subarray(0, 4).toString('ascii') : '';
  const ascii8_12 = header.byteLength >= 12 ? header.subarray(8, 12).toString('ascii') : '';
  const boxType = header.byteLength >= 8 ? header.subarray(4, 8).toString('ascii') : '';

  if (ext === '.wav') {
    if (header.byteLength < 12 || ascii4 !== 'RIFF' || ascii8_12 !== 'WAVE') {
      return { ok: false, error: 'File header does not match a valid WAV audio file.' };
    }
    return { ok: true };
  }
  if (ext === '.mp3') {
    const isId3 = header.byteLength >= 3 && header.subarray(0, 3).toString('ascii') === 'ID3';
    const isSync = header[0] === 0xff && (header[1] & 0xe0) === 0xe0;
    if (!isId3 && !isSync) {
      return { ok: false, error: 'File header does not match a valid MP3 audio file.' };
    }
    return { ok: true };
  }
  if (ext === '.m4a') {
    if (header.byteLength < 12 || (boxType !== 'ftyp' && boxType !== 'moov' && boxType !== 'mdat')) {
      return { ok: false, error: 'File header does not match a valid M4A audio file.' };
    }
    return { ok: true };
  }
  if (ext === '.ogg') {
    if (header.byteLength < 4 || ascii4 !== 'OggS') {
      return { ok: false, error: 'File header does not match a valid OGG audio file.' };
    }
    return { ok: true };
  }
  if (ext === '.flac') {
    if (header.byteLength < 4 || ascii4 !== 'fLaC') {
      return { ok: false, error: 'File header does not match a valid FLAC audio file.' };
    }
    return { ok: true };
  }
  if (ext === '.webm') {
    const isEbml =
      header.byteLength >= 4 &&
      header[0] === 0x1a &&
      header[1] === 0x45 &&
      header[2] === 0xdf &&
      header[3] === 0xa3;
    if (!isEbml) {
      return { ok: false, error: 'File header does not match a valid WebM audio file.' };
    }
    return { ok: true };
  }
  return { ok: false, error: 'Unsupported audio container format.' };
}

/**
 * Validates safe URL strings for client references.
 */
export function isSafeMediaUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  if (value.startsWith('/api/') || value.startsWith('/assets/')) return !value.includes('..');
  return false;
}

/**
 * Sets secure HTTP response headers compatible with AI Studio iframe previews.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  // Avoid X-Frame-Options because AI Studio hosts previews in an iframe.
  next();
}

/**
 * Blocks cross-origin mutation requests to API routes while allowing same-origin and non-browser tools.
 */
export function sameOriginApiGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    if (expectedHost && originHost !== expectedHost) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter per IP + bucket name.
 */
export function createRateLimiter(options: { name: string; maxRequests: number; windowMs: number }) {
  const buckets = new Map<string, RateBucket>();

  // Periodically prune expired buckets to avoid memory leaks
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, Math.max(30_000, options.windowMs));
  timer.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
    const clientKey = `${options.name}:${forwarded || req.socket.remoteAddress || 'local'}`;
    const now = Date.now();
    const existing = buckets.get(clientKey);

    if (!existing || existing.resetAt <= now) {
      buckets.set(clientKey, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: `Too many requests. Please wait ${retrySec}s and try again.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

export function sanitizeHeaderFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/-+/g, '-').slice(0, 80) || 'vedansh-export';
}
