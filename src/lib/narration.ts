/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

export type TtsModelId = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';

export type NarrationLanguageCode =
  | 'hinglish'
  | 'hi-IN'
  | 'en-IN'
  | 'en-US'
  | 'mr-IN'
  | 'bn-IN'
  | 'ta-IN'
  | 'te-IN'
  | 'gu-IN'
  | 'kn-IN'
  | 'ml-IN'
  | 'pa-IN';

export type GeminiVoiceId =
  | 'Charon'
  | 'Fenrir'
  | 'Puck'
  | 'Kore'
  | 'Zephyr'
  | 'Orus'
  | 'Aoede'
  | 'Leda'
  | 'Callirrhoe'
  | 'Autonoe'
  | 'Enceladus'
  | 'Iapetus'
  | 'Umbriel'
  | 'Algieba'
  | 'Despina'
  | 'Erinome'
  | 'Algenib'
  | 'Rasalgethi'
  | 'Laomedeia'
  | 'Achernar'
  | 'Alnilam'
  | 'Schedar'
  | 'Gacrux'
  | 'Pulcherrima'
  | 'Achird'
  | 'Zubenelgenubi'
  | 'Vindemiatrix'
  | 'Sadachbia'
  | 'Sadaltager'
  | 'Sulafat';

export type VoiceFilterTag =
  | 'all'
  | 'favorites'
  | 'informative'
  | 'warm'
  | 'friendly'
  | 'mature'
  | 'calm'
  | 'gentle'
  | 'energetic'
  | 'bright'
  | 'conversational'
  | 'smooth'
  | 'professional';

export type SpeakerRoleId =
  | 'main-narrator'
  | 'second-narrator'
  | 'historical-character'
  | 'interviewer'
  | 'guest-speaker';

export interface NarrationLanguageOption {
  code: NarrationLanguageCode;
  apiLanguageCode: string; // BCP-47 code sent to Gemini TTS speech_config
  label: string;
  nativeName: string;
  regionLabel: string;
  scriptName: string;
  isCodeMixed?: boolean;
  supportsDevanagariToggle?: boolean;
  fontClass?: string;
  wordsPerSecond: number;
  previewSample: string;
}

export interface GeminiVoiceOption {
  id: GeminiVoiceId;
  name: string;
  trait: string; // Official Gemini prebuilt voice descriptor
  shortLabel: string;
  description: string;
  filterTags: Exclude<VoiceFilterTag, 'all' | 'favorites'>[];
  compatibleLanguages: NarrationLanguageCode[];
  recommendedFor: string;
}

export interface TtsModelOption {
  id: TtsModelId;
  label: string;
  shortLabel: string;
  summary: string;
  supportsMultiSpeaker: boolean;
  supportsExpressiveTags: boolean;
}

export interface NarrationStylePreset {
  id: string;
  label: string;
  category: 'storytelling' | 'explainer' | 'broadcast' | 'neutral';
  summary: string;
  styleInstruction: string;
  wordsPerSecond: number;
}

export interface DeliveryControls {
  pace: number; // 0.8 .. 1.25 (1.0 = natural)
  expression: 'restrained' | 'balanced' | 'expressive';
  tone: 'neutral' | 'warm' | 'authoritative' | 'curious' | 'gentle';
  emotionalIntensity: 'low' | 'medium' | 'high';
  pauseDuration: 'tight' | 'natural' | 'measured';
  emphasisWords: string; // comma-separated words/phrases to stress gently
}

export interface PronunciationEntry {
  id: string;
  term: string;
  pronunciation: string;
}

export interface SpeakerRoleOption {
  id: SpeakerRoleId;
  label: string;
  description: string;
}

export const DEFAULT_DELIVERY_CONTROLS: DeliveryControls = {
  pace: 1.0,
  expression: 'balanced',
  tone: 'warm',
  emotionalIntensity: 'medium',
  pauseDuration: 'natural',
  emphasisWords: '',
};

export const TTS_MODELS: TtsModelOption[] = [
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash Lite TTS',
    shortLabel: 'Flash Lite (Fast)',
    summary: 'Low-latency, cost-efficient default for everyday narration, dubbing, and previews.',
    supportsMultiSpeaker: false,
    supportsExpressiveTags: false,
  },
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS',
    shortLabel: 'Flash (Expressive)',
    summary: 'Flagship voice quality for expressive storytelling and dual-speaker dialogue.',
    supportsMultiSpeaker: true,
    supportsExpressiveTags: true,
  },
];

// All languages below are verified supported by the Gemini 3.8 multilingual TTS engine.
// Hinglish is treated explicitly as a code-mixed narration style mapped to hi-IN.
export const NARRATION_LANGUAGES: NarrationLanguageOption[] = [
  {
    code: 'hinglish',
    apiLanguageCode: 'hi-IN',
    label: 'Hinglish',
    nativeName: 'Roman Hindi + English',
    regionLabel: 'Code-mixed · India',
    scriptName: 'Roman / Devanagari',
    isCodeMixed: true,
    supportsDevanagariToggle: true,
    wordsPerSecond: 2.45,
    previewSample:
      'Namaste dosto, aaj hum ek aisi real story dekhne wale hain jo sunne mein bilkul impossible lagti hai.',
  },
  {
    code: 'hi-IN',
    apiLanguageCode: 'hi-IN',
    label: 'Hindi (India)',
    nativeName: 'हिन्दी',
    regionLabel: 'India',
    scriptName: 'Devanagari',
    supportsDevanagariToggle: true,
    fontClass: 'font-devanagari',
    wordsPerSecond: 2.35,
    previewSample: 'नमस्कार, आज हम एक ऐसी रोचक कहानी जानेंगे जो सुनने में अविश्वसनीय लगती है।',
  },
  {
    code: 'en-IN',
    apiLanguageCode: 'en-IN',
    label: 'English (India)',
    nativeName: 'English · India',
    regionLabel: 'India',
    scriptName: 'Latin',
    wordsPerSecond: 2.55,
    previewSample:
      'Welcome to Vedansh. Today we are exploring a remarkable true story with clear, natural pacing.',
  },
  {
    code: 'en-US',
    apiLanguageCode: 'en-US',
    label: 'English (US)',
    nativeName: 'English · United States',
    regionLabel: 'United States',
    scriptName: 'Latin',
    wordsPerSecond: 2.6,
    previewSample:
      'Welcome to Vedansh. Today we are walking through a fascinating story, told clearly and naturally.',
  },
  {
    code: 'mr-IN',
    apiLanguageCode: 'mr-IN',
    label: 'Marathi (India)',
    nativeName: 'मराठी',
    regionLabel: 'India',
    scriptName: 'Devanagari',
    fontClass: 'font-devanagari',
    wordsPerSecond: 2.25,
    previewSample: 'नमस्कार, आज आपण एक अत्यंत रंजक आणि खरी गोष्ट शांतपणे समजून घेणार आहोत.',
  },
  {
    code: 'bn-IN',
    apiLanguageCode: 'bn-IN',
    label: 'Bengali (India)',
    nativeName: 'বাংলা',
    regionLabel: 'India',
    scriptName: 'Bengali',
    wordsPerSecond: 2.25,
    previewSample: 'নমস্কার, আজ আমরা একটি অসাধারণ সত্য ঘটনা সহজ ও স্পষ্টভাবে শুনবো।',
  },
  {
    code: 'ta-IN',
    apiLanguageCode: 'ta-IN',
    label: 'Tamil (India)',
    nativeName: 'தமிழ்',
    regionLabel: 'India',
    scriptName: 'Tamil',
    wordsPerSecond: 2.0,
    previewSample: 'வணக்கம், இன்று ஒரு சுவாரஸ்யமான உண்மைக் கதையை தெளிவாகவும் இயல்பாகவும் கேட்போம்.',
  },
  {
    code: 'te-IN',
    apiLanguageCode: 'te-IN',
    label: 'Telugu (India)',
    nativeName: 'తెలుగు',
    regionLabel: 'India',
    scriptName: 'Telugu',
    wordsPerSecond: 2.1,
    previewSample: 'నమస్కారం, ఈరోజు మనం ఒక ఆసక్తికరమైన నిజ జీవిత కథను స్పష్టంగా తెలుసుకుందాం.',
  },
  {
    code: 'gu-IN',
    apiLanguageCode: 'gu-IN',
    label: 'Gujarati (India)',
    nativeName: 'ગુજરાતી',
    regionLabel: 'India',
    scriptName: 'Gujarati',
    wordsPerSecond: 2.3,
    previewSample: 'નમસ્તે, આજે આપણે એક રસપ્રદ અને સાચી વાર્તા સરળ રીતે સાંભળીશું.',
  },
  {
    code: 'kn-IN',
    apiLanguageCode: 'kn-IN',
    label: 'Kannada (India)',
    nativeName: 'ಕನ್ನಡ',
    regionLabel: 'India',
    scriptName: 'Kannada',
    wordsPerSecond: 2.1,
    previewSample: 'ನಮಸ್ಕಾರ, ಇಂದು ನಾವು ಒಂದು ಕುತೂಹಲಕಾರಿ ನೈಜ ಕಥೆಯನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ತಿಳಿದುಕೊಳ್ಳೋಣ.',
  },
  {
    code: 'ml-IN',
    apiLanguageCode: 'ml-IN',
    label: 'Malayalam (India)',
    nativeName: 'മലയാളം',
    regionLabel: 'India',
    scriptName: 'Malayalam',
    wordsPerSecond: 1.95,
    previewSample: 'നമസ്കാരം, ഇന്ന് നമുക്ക് കൗതുകകരമായ ഒരു യഥാർത്ഥ കഥ വ്യക്തമായി കേൾക്കാം.',
  },
  {
    code: 'pa-IN',
    apiLanguageCode: 'pa-IN',
    label: 'Punjabi (India)',
    nativeName: 'ਪੰਜਾਬੀ',
    regionLabel: 'India',
    scriptName: 'Gurmukhi',
    wordsPerSecond: 2.35,
    previewSample: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ, ਅੱਜ ਅਸੀਂ ਇੱਕ ਬਹੁਤ ਹੀ ਦਿਲਚਸਪ ਅਤੇ ਸੱਚੀ ਕਹਾਣੀ ਸੁਣਾਂਗੇ।',
  },
];

const ALL_LANG_CODES: NarrationLanguageCode[] = NARRATION_LANGUAGES.map((l) => l.code);

export const VOICE_FILTER_TAGS: Array<{ id: VoiceFilterTag; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'informative', label: 'Informative' },
  { id: 'warm', label: 'Warm' },
  { id: 'friendly', label: 'Friendly' },
  { id: 'mature', label: 'Mature' },
  { id: 'calm', label: 'Calm' },
  { id: 'gentle', label: 'Gentle' },
  { id: 'energetic', label: 'Energetic' },
  { id: 'bright', label: 'Bright' },
  { id: 'conversational', label: 'Conversational' },
  { id: 'smooth', label: 'Smooth' },
  { id: 'professional', label: 'Professional' },
];

// Official 30 prebuilt voices documented by Gemini TTS.
// No assumed gender labels are attached because provider voice IDs are multilingual personas.
export const GEMINI_VOICE_LIBRARY: GeminiVoiceOption[] = [
  {
    id: 'Charon',
    name: 'Charon',
    trait: 'Informative',
    shortLabel: 'Calm & Informative',
    description: 'Clear, steady, and professional delivery well suited to stories and explainers.',
    filterTags: ['informative', 'calm', 'professional', 'mature'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Documentaries, explainers, factual reels',
  },
  {
    id: 'Kore',
    name: 'Kore',
    trait: 'Firm',
    shortLabel: 'Strong & Poised',
    description: 'Composed, articulate, and focused pacing with confident clarity.',
    filterTags: ['professional', 'informative', 'calm'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Explainers, news briefs, education',
  },
  {
    id: 'Puck',
    name: 'Puck',
    trait: 'Upbeat',
    shortLabel: 'Upbeat & Conversational',
    description: 'Lively, approachable creator energy for Shorts, Reels, and engaging stories.',
    filterTags: ['conversational', 'energetic', 'friendly', 'bright'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'YouTube Shorts, Reels, casual storytelling',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    trait: 'Excitable',
    shortLabel: 'Expressive & Energetic',
    description: 'Dynamic, passionate delivery that builds momentum on dramatic story turns.',
    filterTags: ['energetic', 'bright', 'conversational'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'High-energy storytelling, dramatic hooks',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    trait: 'Bright',
    shortLabel: 'Bright & Clear',
    description: 'Crisp, open, and balanced tone that stays easy to follow across long segments.',
    filterTags: ['bright', 'friendly', 'smooth', 'informative'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Tutorials, product stories, general voiceover',
  },
  {
    id: 'Sulafat',
    name: 'Sulafat',
    trait: 'Warm',
    shortLabel: 'Warm & Inviting',
    description: 'Soft warmth and natural phrasing that feels comforting and relatable.',
    filterTags: ['warm', 'gentle', 'conversational'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Audiobooks, human-interest stories, narration',
  },
  {
    id: 'Gacrux',
    name: 'Gacrux',
    trait: 'Mature',
    shortLabel: 'Mature & Grounded',
    description: 'Measured, seasoned tone with calm authority and unhurried presence.',
    filterTags: ['mature', 'calm', 'informative', 'professional'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Long-form narration, history, essays',
  },
  {
    id: 'Rasalgethi',
    name: 'Rasalgethi',
    trait: 'Informative',
    shortLabel: 'Professional Narrator',
    description: 'Articulate, structured narration ideal for educational and documentary series.',
    filterTags: ['informative', 'professional', 'mature', 'smooth'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Educational videos, deep-dive explainers',
  },
  {
    id: 'Sadaltager',
    name: 'Sadaltager',
    trait: 'Knowledgeable',
    shortLabel: 'Thoughtful & Clear',
    description: 'Expert, reassuring pacing suited to technical, science, and academic scripts.',
    filterTags: ['informative', 'professional', 'calm'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Science explainers, courses, essays',
  },
  {
    id: 'Achird',
    name: 'Achird',
    trait: 'Friendly',
    shortLabel: 'Friendly & Approachable',
    description: 'Easy-going conversational delivery that feels like a trusted friend explaining.',
    filterTags: ['friendly', 'warm', 'conversational'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Creator vlogs, explainers, tutorials',
  },
  {
    id: 'Callirrhoe',
    name: 'Callirrhoe',
    trait: 'Easy-going',
    shortLabel: 'Relaxed & Friendly',
    description: 'Unforced, friendly rhythm with smooth transitions between ideas.',
    filterTags: ['friendly', 'conversational', 'calm', 'smooth'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Lifestyle videos, podcasts, storytelling',
  },
  {
    id: 'Umbriel',
    name: 'Umbriel',
    trait: 'Easy-going',
    shortLabel: 'Relaxed & Natural',
    description: 'Laid-back, natural cadence without sounding stiff or scripted.',
    filterTags: ['calm', 'conversational', 'friendly', 'smooth'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Long narration, chill explainers, podcasts',
  },
  {
    id: 'Algieba',
    name: 'Algieba',
    trait: 'Smooth',
    shortLabel: 'Smooth & Flowing',
    description: 'Polished, seamless flow across longer sentences and paragraphs.',
    filterTags: ['smooth', 'warm', 'professional'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Audiobooks, essays, brand storytelling',
  },
  {
    id: 'Despina',
    name: 'Despina',
    trait: 'Smooth',
    shortLabel: 'Smooth & Gentle',
    description: 'Silky, understated phrasing that keeps listeners relaxed and engaged.',
    filterTags: ['smooth', 'gentle', 'warm', 'calm'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Fiction, reflections, calm education',
  },
  {
    id: 'Vindemiatrix',
    name: 'Vindemiatrix',
    trait: 'Gentle',
    shortLabel: 'Gentle & Mild',
    description: 'Soft-spoken clarity with unhurried pacing and warm emotional balance.',
    filterTags: ['gentle', 'calm', 'warm'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Wellness, stories, bedtime narration',
  },
  {
    id: 'Achernar',
    name: 'Achernar',
    trait: 'Soft',
    shortLabel: 'Soft & Warm',
    description: 'Quiet, intimate tone well suited for personal essays and reflective stories.',
    filterTags: ['warm', 'gentle', 'calm', 'smooth'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Audiobooks, reflective reels, poetry',
  },
  {
    id: 'Orus',
    name: 'Orus',
    trait: 'Firm',
    shortLabel: 'Calm & Firm',
    description: 'Resolute, composed voice that keeps factual narration crisp and grounded.',
    filterTags: ['professional', 'mature', 'calm'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'News summaries, investigative pieces',
  },
  {
    id: 'Aoede',
    name: 'Aoede',
    trait: 'Breezy',
    shortLabel: 'Relaxed & Natural',
    description: 'Airy, effortless delivery suited for modern conversational narration.',
    filterTags: ['conversational', 'friendly', 'smooth', 'bright'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Reels, culture stories, lifestyle',
  },
  {
    id: 'Leda',
    name: 'Leda',
    trait: 'Youthful',
    shortLabel: 'Youthful & Lively',
    description: 'Fresh, upbeat energy ideal for fast-moving shorts and educational explainers.',
    filterTags: ['bright', 'energetic', 'friendly'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Shorts, youth education, trivia',
  },
  {
    id: 'Autonoe',
    name: 'Autonoe',
    trait: 'Bright',
    shortLabel: 'Bright & Cheerful',
    description: 'Uplifting, clear delivery with natural sparkle and strong intelligibility.',
    filterTags: ['bright', 'friendly', 'energetic'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'How-to videos, welcoming intros',
  },
  {
    id: 'Enceladus',
    name: 'Enceladus',
    trait: 'Breathy',
    shortLabel: 'Soft & Intimate',
    description: 'Subtle, airy texture ideal for quiet storytelling and atmospheric reads.',
    filterTags: ['gentle', 'calm', 'warm'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Atmospheric fiction, slow essays',
  },
  {
    id: 'Iapetus',
    name: 'Iapetus',
    trait: 'Clear',
    shortLabel: 'Clear & Clean',
    description: 'Crisp articulation for numbers, dates, and multilingual terminology.',
    filterTags: ['informative', 'professional', 'smooth'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Tutorials, training, factual reels',
  },
  {
    id: 'Erinome',
    name: 'Erinome',
    trait: 'Clear',
    shortLabel: 'Clear & Articulate',
    description: 'Clean diction and poised pacing across technical and everyday scripts.',
    filterTags: ['informative', 'professional', 'bright'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Education, guides, accessibility',
  },
  {
    id: 'Algenib',
    name: 'Algenib',
    trait: 'Gravelly',
    shortLabel: 'Textured & Characterful',
    description: 'Distinctive grounded texture for historical quotes and dramatic tales.',
    filterTags: ['mature', 'warm', 'conversational'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Character lines, gritty storytelling',
  },
  {
    id: 'Laomedeia',
    name: 'Laomedeia',
    trait: 'Upbeat',
    shortLabel: 'Positive & Upbeat',
    description: 'Bright, encouraging momentum for energetic presentations and reels.',
    filterTags: ['energetic', 'bright', 'friendly'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Social videos, explainers, launches',
  },
  {
    id: 'Alnilam',
    name: 'Alnilam',
    trait: 'Firm',
    shortLabel: 'Confident & Firm',
    description: 'Direct, steady confidence suitable for keynote-style or factual narration.',
    filterTags: ['professional', 'informative', 'mature'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Business explainers, news, reports',
  },
  {
    id: 'Schedar',
    name: 'Schedar',
    trait: 'Even',
    shortLabel: 'Even & Steady',
    description: 'Balanced, predictable cadence ideal for multi-part educational narration.',
    filterTags: ['calm', 'informative', 'smooth'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Multi-part series, study guides',
  },
  {
    id: 'Pulcherrima',
    name: 'Pulcherrima',
    trait: 'Forward',
    shortLabel: 'Forward & Direct',
    description: 'Crisp, purposeful delivery that keeps attention focused on key takeaways.',
    filterTags: ['professional', 'energetic', 'bright'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Presentations, briefings, Shorts',
  },
  {
    id: 'Zubenelgenubi',
    name: 'Zubenelgenubi',
    trait: 'Casual',
    shortLabel: 'Casual & Conversational',
    description: 'Natural, unpretentious storytelling that feels spontaneous and human.',
    filterTags: ['conversational', 'friendly', 'warm'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Creator commentary, casual reels',
  },
  {
    id: 'Sadachbia',
    name: 'Sadachbia',
    trait: 'Lively',
    shortLabel: 'Lively & Dynamic',
    description: 'Engaging rhythm with natural inflection for animated narration.',
    filterTags: ['energetic', 'bright', 'conversational'],
    compatibleLanguages: ALL_LANG_CODES,
    recommendedFor: 'Entertainment, fast explainers',
  },
];

export const NARRATION_STYLE_PRESETS: NarrationStylePreset[] = [
  {
    id: 'cinematic-doc',
    label: 'Cinematic Documentary',
    category: 'storytelling',
    summary: 'Atmospheric, grounded documentary voice with quiet tension and natural poise.',
    styleInstruction:
      'Deliver as a grounded, human documentary narrator. Clear, warm, composed, and resonant without sounding like a movie-trailer cliché or shouting. Build quiet intrigue and let important facts land cleanly.',
    wordsPerSecond: 2.3,
  },
  {
    id: 'creator-doc',
    label: 'Historical Storytelling',
    category: 'storytelling',
    summary: 'Warm, conversational history storyteller with realistic pauses and clear numbers.',
    styleInstruction:
      'Sound like a thoughtful storyteller sharing an intriguing true historical story with a viewer. Warm, clear, confident, and conversational — never formal news reading, never robotic, never an advertisement. Keep numbers and historical names crisp.',
    wordsPerSecond: 2.45,
  },
  {
    id: 'calm-educational',
    label: 'Calm Educational',
    category: 'explainer',
    summary: 'Unhurried, supportive teaching tone designed for clarity and comprehension.',
    styleInstruction:
      'Speak calmly and patiently like a knowledgeable teacher explaining an idea clearly. Smooth transitions, gentle emphasis on key concepts, comfortable breathing room between thoughts.',
    wordsPerSecond: 2.2,
  },
  {
    id: 'professional-explainer',
    label: 'Professional Explainer',
    category: 'explainer',
    summary: 'Crisp, structured modern explainer style for YouTube, guides, and tutorials.',
    styleInstruction:
      'Deliver with polished, articulate clarity suitable for a high-quality explainer video. Balanced warmth and professionalism, steady rhythm, clean pronunciation of technical terms and figures.',
    wordsPerSecond: 2.45,
  },
  {
    id: 'conversational',
    label: 'Conversational',
    category: 'storytelling',
    summary: 'Natural everyday cadence tailored for Reels, Shorts, and creator commentary.',
    styleInstruction:
      'Speak casually and naturally as if talking directly to a curious listener across the table. Relaxed breathing, relatable tone, smooth phrasing, zero announcer stiffness.',
    wordsPerSecond: 2.55,
  },
  {
    id: 'news-informative',
    label: 'News-style Informative',
    category: 'broadcast',
    summary: 'Objective, clear, and concise factual delivery with crisp diction.',
    styleInstruction:
      'Deliver with crisp, neutral journalistic clarity. Direct, composed, trustworthy, and well-paced with clear pronunciation of dates, places, names, and statistics. Avoid sensationalism.',
    wordsPerSecond: 2.55,
  },
  {
    id: 'dramatic-storytelling',
    label: 'Dramatic Storytelling',
    category: 'storytelling',
    summary: 'Controlled suspense and emotional contrast for gripping narrative moments.',
    styleInstruction:
      'Tell the story with controlled suspense and vivid vocal contrast. Keep emotions authentic and grounded — never theatrical overacting or shouting. Use meaningful brief pauses before reveals.',
    wordsPerSecond: 2.25,
  },
  {
    id: 'energetic-presentation',
    label: 'Energetic Presentation',
    category: 'broadcast',
    summary: 'Upbeat, forward momentum suited for short-form hooks and fast explainers.',
    styleInstruction:
      'Deliver with bright, focused energy and confident momentum. Keep the voice engaging and crisp without sounding rushed, shrill, or like a loud commercial.',
    wordsPerSecond: 2.65,
  },
  {
    id: 'audiobook-narration',
    label: 'Audiobook Narration',
    category: 'storytelling',
    summary: 'Intimate, unhurried literary pacing ideal for long-form chapters and fiction.',
    styleInstruction:
      'Narrate softly and intimately like a seasoned audiobook reader. Rich natural phrasing, unhurried sentence flow, warm subtle character variation, and restful pauses at paragraph breaks.',
    wordsPerSecond: 2.15,
  },
  {
    id: 'minimal-neutral',
    label: 'Minimal Neutral Narration',
    category: 'neutral',
    summary: 'Clean, understated voiceover with minimal stylistic coloring.',
    styleInstruction:
      'Speak cleanly and neutrally with minimal stylistic exaggeration. Clear diction, even tempo, natural pauses, and dry studio tone suitable for any topic.',
    wordsPerSecond: 2.4,
  },
];

export const SPEAKER_ROLES: SpeakerRoleOption[] = [
  { id: 'main-narrator', label: 'Main Narrator', description: 'Primary voice across the project.' },
  { id: 'second-narrator', label: 'Second Narrator', description: 'Co-host or alternate perspective.' },
  { id: 'historical-character', label: 'Historical Character', description: 'Quoted figures or dialogue lines.' },
  { id: 'interviewer', label: 'Interviewer', description: 'Questions and conversation prompts.' },
  { id: 'guest-speaker', label: 'Guest Speaker', description: 'Commentary or expert response.' },
];

export function getLanguageOption(code: string): NarrationLanguageOption {
  return NARRATION_LANGUAGES.find((l) => l.code === code) ?? NARRATION_LANGUAGES[0];
}

export function getVoiceOption(voiceId: string): GeminiVoiceOption | undefined {
  return GEMINI_VOICE_LIBRARY.find((v) => v.id === voiceId);
}

export function isValidVoiceId(value: string): value is GeminiVoiceId {
  return GEMINI_VOICE_LIBRARY.some((v) => v.id === value);
}

export function isValidLanguageCode(value: string): value is NarrationLanguageCode {
  return NARRATION_LANGUAGES.some((l) => l.code === value);
}

export function isValidTtsModelId(value: string): value is TtsModelId {
  return TTS_MODELS.some((m) => m.id === value);
}

export function filterVoices(
  voices: GeminiVoiceOption[],
  query: string,
  tag: VoiceFilterTag,
  favorites: string[],
): GeminiVoiceOption[] {
  const q = query.trim().toLowerCase();
  const favSet = new Set(favorites);
  return voices.filter((voice) => {
    if (tag === 'favorites' && !favSet.has(voice.id)) return false;
    if (tag !== 'all' && tag !== 'favorites' && !voice.filterTags.includes(tag)) return false;
    if (!q) return true;
    return (
      voice.name.toLowerCase().includes(q) ||
      voice.trait.toLowerCase().includes(q) ||
      voice.shortLabel.toLowerCase().includes(q) ||
      voice.description.toLowerCase().includes(q) ||
      voice.recommendedFor.toLowerCase().includes(q)
    );
  });
}

export function clampDeliveryControls(input: Partial<DeliveryControls> | undefined): DeliveryControls {
  const paceNum = Number(input?.pace ?? 1.0);
  const pace = Number.isFinite(paceNum) ? Math.max(0.8, Math.min(1.25, Math.round(paceNum * 20) / 20)) : 1.0;
  const expression =
    input?.expression === 'restrained' || input?.expression === 'balanced' || input?.expression === 'expressive'
      ? input.expression
      : 'balanced';
  const tone =
    input?.tone === 'neutral' ||
    input?.tone === 'warm' ||
    input?.tone === 'authoritative' ||
    input?.tone === 'curious' ||
    input?.tone === 'gentle'
      ? input.tone
      : 'warm';
  const emotionalIntensity =
    input?.emotionalIntensity === 'low' ||
    input?.emotionalIntensity === 'medium' ||
    input?.emotionalIntensity === 'high'
      ? input.emotionalIntensity
      : 'medium';
  const pauseDuration =
    input?.pauseDuration === 'tight' ||
    input?.pauseDuration === 'natural' ||
    input?.pauseDuration === 'measured'
      ? input.pauseDuration
      : 'natural';
  const emphasisWords =
    typeof input?.emphasisWords === 'string' ? input.emphasisWords.trim().slice(0, 200) : '';
  return { pace, expression, tone, emotionalIntensity, pauseDuration, emphasisWords };
}

export function buildLanguageGuidance(languageCode: NarrationLanguageCode): string {
  switch (languageCode) {
    case 'hinglish':
      return 'Language: Natural Indian Hinglish (code-mixed Hindi and English). Use a natural Indian accent, pronounce Hindi words natively and English terms smoothly in Indian English.';
    case 'hi-IN':
      return 'Language: Natural Hindi (India, Devanagari). Pronounce words clearly with native Indian Hindi intonation and avoid robotic literal reading.';
    case 'en-IN':
      return 'Language: Indian English (en-IN). Warm, natural Indian English accent with clear articulation of names, dates, and terms.';
    case 'en-US':
      return 'Language: American English (en-US). Natural conversational American pronunciation and clear pacing.';
    case 'mr-IN':
      return 'Language: Marathi (India). Speak in authentic, natural Marathi with clear pronunciation and native rhythm.';
    case 'bn-IN':
      return 'Language: Bengali (India). Speak in authentic, natural Bengali with smooth phrasing and native cadence.';
    case 'ta-IN':
      return 'Language: Tamil (India). Speak in clear, natural Tamil with authentic pronunciation and natural pauses.';
    case 'te-IN':
      return 'Language: Telugu (India). Speak in natural, expressive Telugu with crisp diction and comfortable pacing.';
    case 'gu-IN':
      return 'Language: Gujarati (India). Speak in clear, natural Gujarati with smooth conversational flow.';
    case 'kn-IN':
      return 'Language: Kannada (India). Speak in natural, clear Kannada with authentic phrasing and pacing.';
    case 'ml-IN':
      return 'Language: Malayalam (India). Speak in clear, natural Malayalam with authentic cadence and diction.';
    case 'pa-IN':
      return 'Language: Punjabi (India). Speak in natural, warm Punjabi with clear pronunciation and steady rhythm.';
  }
}

export function buildDeliveryInstruction(
  presetInstruction: string,
  languageCode: NarrationLanguageCode,
  delivery: DeliveryControls = DEFAULT_DELIVERY_CONTROLS,
  glossary: PronunciationEntry[] = [],
  customNotes = '',
): string {
  const parts: string[] = [buildLanguageGuidance(languageCode), presetInstruction];

  const paceDesc =
    delivery.pace < 0.92
      ? `Speaking pace: unhurried and deliberate (${delivery.pace.toFixed(2)}x).`
      : delivery.pace > 1.08
      ? `Speaking pace: slightly brisk yet clear (${delivery.pace.toFixed(2)}x), never rushed.`
      : `Speaking pace: natural conversational tempo (${delivery.pace.toFixed(2)}x).`;
  parts.push(paceDesc);

  parts.push(`Vocal tone: ${delivery.tone}. Expression level: ${delivery.expression}. Emotional intensity: ${delivery.emotionalIntensity}.`);

  const pauseDesc =
    delivery.pauseDuration === 'tight'
      ? 'Keep pauses brief and crisp between sentences (around 0.2s).'
      : delivery.pauseDuration === 'measured'
      ? 'Allow thoughtful, unhurried pauses between sentences (around 0.55s–0.75s).'
      : 'Keep realistic, natural pauses between sentences (around 0.3s–0.5s).';
  parts.push(pauseDesc);

  if (delivery.emphasisWords.trim()) {
    parts.push(`Place gentle, natural emphasis on: ${delivery.emphasisWords.trim()}.`);
  }

  const cleanGlossary = glossary.filter((g) => g.term.trim() && g.pronunciation.trim());
  if (cleanGlossary.length > 0) {
    const rules = cleanGlossary.map((g) => `"${g.term.trim()}" as "${g.pronunciation.trim()}"`).join('; ');
    parts.push(`Pronunciation guidance: ${rules}.`);
  }

  if (customNotes.trim()) {
    parts.push(`Additional creator notes (never read aloud): ${customNotes.trim()}`);
  }

  parts.push('Generate clean dry narration only with no music, sound effects, timestamps, or stage labels read aloud.');
  return parts.join(' ');
}

export function estimateUsageSummary(charCount: number, modelId: TtsModelId): {
  characters: number;
  estimatedMinutes: number;
  tierLabel: string;
} {
  const safeChars = Math.max(0, charCount);
  const estimatedMinutes = Math.round((safeChars / 900) * 10) / 10;
  return {
    characters: safeChars,
    estimatedMinutes: Math.max(0.1, estimatedMinutes),
    tierLabel: modelId === 'gemini-3.8-flash-lite-tts' ? 'Lower-cost standard TTS' : 'Expressive flagship TTS',
  };
}
