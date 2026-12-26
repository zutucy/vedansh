# Vedansh

**Create. Narrate. Bring Stories to Life.**

Vedansh is a multilingual AI audio, video, and storytelling studio for creators, educators, researchers, podcasters, and filmmakers. Produce voiceovers, videos, documentaries, fiction, lessons, and audio-only stories from a unified dark workspace.

## Key Features
- **3 Creation Workflows**: Upload a **Video Project** (with optional AI scene analysis), create an **Audio-Only** project (paste a script or upload `.mp3`, `.wav`, `.m4a`, `.ogg`, `.webm`, `.flac`), or pair **Video + Audio** together.
- **Multilingual Narration (12 Verified Options)**: Hinglish (code-mixed Roman Hindi + English mapped to `hi-IN`), Hindi, English (India & US), Marathi, Bengali, Tamil, Telugu, Gujarati, Kannada, Malayalam, and Punjabi.
- **Translation & Version History**: Detect source language, translate scripts while preserving dates/names/facts, review & edit translations side-by-side before applying, and keep original script versions intact.
- **30-Voice Studio Library**: Searchable and filterable catalog of official Gemini prebuilt voices with persistent favorites, live cached TTS voice previews, and zero guessed gender labels.
- **Configurable TTS Engine & Delivery Controls**: Choose between `gemini-3.8-flash-lite-tts` (default fast/cost-efficient) and `gemini-3.8-flash-tts` (flagship expressive & dual-speaker dialogue). Fine-tune pace, pauses, tone, emotional intensity, emphasis words, and pronunciation glossary.
- **Multi-Speaker & Long-Form Narration**: Assign speaker roles per scene and safely chunk longer single-take scripts without cutting sentences.
- **Subtitles & Export Masters**: Export editable **SRT** and **VTT** subtitles, uncompressed **WAV** audio, silent trimmed **MP4**, and merged **Video + Audio MP4** with optional embedded soft subtitles (`mov_text`).

## Setup
1. Install dependencies: `npm install`
2. Configure environment variables (see `.env.example`):
   - `GEMINI_API_KEY`: Server-side API key for optional scene analysis, translation, language detection, live voice previews, and TTS synthesis. Never exposed to the browser.
3. Ensure `ffmpeg` and `ffprobe` are available on the server PATH for media processing and exports.
4. Run locally: `npm run dev` (serves on port `3000`).
5. Production build: `npm run build` followed by `npm start`.

## API Usage Notice
AI scene analysis, language detection, translation, live voice previews, and audio synthesis use the server-configured Gemini API key and are subject to provider quotas, rate limits, and billing tiers.

## License
Copyright © 2026 **Vedansh Mandloi**.

Licensed under the **PolyForm Noncommercial License 1.0.0** (https://polyformproject.org/licenses/noncommercial/1.0.0). Free for personal, educational, and non-commercial use with attribution and copyright notices preserved. Commercial use, resale, or commercial distribution requires separate written permission from Vedansh Mandloi. See [`LICENSE`](./LICENSE) and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).
