import type { OutputFormat, ScanLanguageCode, TranslateTargetCode } from '../types';

export interface ScanLanguageOption {
  code: ScanLanguageCode;
  label: string;
  nativeLabel: string;
  tesseractCode: string;
  geminiPromptName: string;
}

export interface TranslateTargetOption {
  code: TranslateTargetCode;
  label: string;
  nativeLabel: string;
  englishName: string;
}

export const SCAN_LANGUAGES: readonly ScanLanguageOption[] = [
  {
    code: 'auto',
    label: 'Auto (Any Language)',
    nativeLabel: 'Auto',
    tesseractCode: 'eng+hin',
    geminiPromptName: 'any language present on the page',
  },
  {
    code: 'hi',
    label: 'Hindi (हिन्दी)',
    nativeLabel: 'हिन्दी',
    tesseractCode: 'hin',
    geminiPromptName: 'Hindi (Devanagari script / हिन्दी)',
  },
  {
    code: 'hi-en',
    label: 'Hindi + English',
    nativeLabel: 'हिन्दी + EN',
    tesseractCode: 'hin+eng',
    geminiPromptName: 'Hindi (Devanagari script) and English',
  },
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    tesseractCode: 'eng',
    geminiPromptName: 'English',
  },
  {
    code: 'mr',
    label: 'Marathi (मराठी)',
    nativeLabel: 'मराठी',
    tesseractCode: 'mar',
    geminiPromptName: 'Marathi (Devanagari script)',
  },
  {
    code: 'bn',
    label: 'Bengali (বাংলা)',
    nativeLabel: 'বাংলা',
    tesseractCode: 'ben',
    geminiPromptName: 'Bengali',
  },
  {
    code: 'ta',
    label: 'Tamil (தமிழ்)',
    nativeLabel: 'தமிழ்',
    tesseractCode: 'tam',
    geminiPromptName: 'Tamil',
  },
  {
    code: 'te',
    label: 'Telugu (తెలుగు)',
    nativeLabel: 'తెలుగు',
    tesseractCode: 'tel',
    geminiPromptName: 'Telugu',
  },
  {
    code: 'gu',
    label: 'Gujarati (ગુજરાતી)',
    nativeLabel: 'ગુજરાતી',
    tesseractCode: 'guj',
    geminiPromptName: 'Gujarati',
  },
  {
    code: 'pa',
    label: 'Punjabi (ਪੰਜਾਬੀ)',
    nativeLabel: 'ਪੰਜਾਬੀ',
    tesseractCode: 'pan',
    geminiPromptName: 'Punjabi (Gurmukhi script)',
  },
  {
    code: 'ur',
    label: 'Urdu (اردو)',
    nativeLabel: 'اردو',
    tesseractCode: 'urd',
    geminiPromptName: 'Urdu',
  },
  {
    code: 'ar',
    label: 'Arabic (العربية)',
    nativeLabel: 'العربية',
    tesseractCode: 'ara',
    geminiPromptName: 'Arabic',
  },
  {
    code: 'es',
    label: 'Spanish (Español)',
    nativeLabel: 'Español',
    tesseractCode: 'spa',
    geminiPromptName: 'Spanish',
  },
  {
    code: 'fr',
    label: 'French (Français)',
    nativeLabel: 'Français',
    tesseractCode: 'fra',
    geminiPromptName: 'French',
  },
  {
    code: 'de',
    label: 'German (Deutsch)',
    nativeLabel: 'Deutsch',
    tesseractCode: 'deu',
    geminiPromptName: 'German',
  },
  {
    code: 'ja',
    label: 'Japanese (日本語)',
    nativeLabel: '日本語',
    tesseractCode: 'jpn',
    geminiPromptName: 'Japanese',
  },
  {
    code: 'ko',
    label: 'Korean (한국어)',
    nativeLabel: '한국어',
    tesseractCode: 'kor',
    geminiPromptName: 'Korean',
  },
  {
    code: 'zh',
    label: 'Chinese (中文)',
    nativeLabel: '中文',
    tesseractCode: 'chi_sim',
    geminiPromptName: 'Chinese',
  },
] as const;

export const TRANSLATE_TARGETS: readonly TranslateTargetOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', englishName: 'English' },
  { code: 'hi', label: 'Hindi (हिन्दी)', nativeLabel: 'हिन्दी', englishName: 'Hindi (Devanagari script)' },
  { code: 'mr', label: 'Marathi (मराठी)', nativeLabel: 'मराठी', englishName: 'Marathi' },
  { code: 'bn', label: 'Bengali (বাংলা)', nativeLabel: 'বাংলা', englishName: 'Bengali' },
  { code: 'ta', label: 'Tamil (தமிழ்)', nativeLabel: 'தமிழ்', englishName: 'Tamil' },
  { code: 'te', label: 'Telugu (తెలుగు)', nativeLabel: 'తెలుగు', englishName: 'Telugu' },
  { code: 'es', label: 'Spanish (Español)', nativeLabel: 'Español', englishName: 'Spanish' },
  { code: 'fr', label: 'French (Français)', nativeLabel: 'Français', englishName: 'French' },
  { code: 'de', label: 'German (Deutsch)', nativeLabel: 'Deutsch', englishName: 'German' },
  { code: 'ar', label: 'Arabic (العربية)', nativeLabel: 'العربية', englishName: 'Arabic' },
  { code: 'ja', label: 'Japanese (日本語)', nativeLabel: '日本語', englishName: 'Japanese' },
  { code: 'zh', label: 'Chinese (中文)', nativeLabel: '中文', englishName: 'Simplified Chinese' },
] as const;

const VALID_SCAN_CODES = new Set<string>(SCAN_LANGUAGES.map((l) => l.code));
const VALID_TRANSLATE_CODES = new Set<string>(TRANSLATE_TARGETS.map((l) => l.code));

export function normalizeScanLanguage(raw: unknown): ScanLanguageCode {
  if (typeof raw === 'string' && VALID_SCAN_CODES.has(raw)) {
    return raw as ScanLanguageCode;
  }
  return 'auto';
}

export function normalizeTranslateTarget(raw: unknown): TranslateTargetCode {
  if (typeof raw === 'string' && VALID_TRANSLATE_CODES.has(raw)) {
    return raw as TranslateTargetCode;
  }
  return 'en';
}

export function getScanLanguageOption(code: ScanLanguageCode): ScanLanguageOption {
  return SCAN_LANGUAGES.find((item) => item.code === code) ?? SCAN_LANGUAGES[0];
}

export function getTranslateTargetOption(code: TranslateTargetCode): TranslateTargetOption {
  return TRANSLATE_TARGETS.find((item) => item.code === code) ?? TRANSLATE_TARGETS[0];
}

export function getTesseractLangCode(code: ScanLanguageCode): string {
  return getScanLanguageOption(code).tesseractCode;
}

export function detectContainsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/**
 * Builds the multilingual preservation clause appended to the Gemini OCR system instruction.
 * Always keeps output in the document's original native script (e.g., Hindi Devanagari)
 * unless the user explicitly invokes translation.
 */
export function buildExtractionLanguageInstruction(scanLang: ScanLanguageCode): string {
  if (scanLang === 'auto') {
    return [
      'Support ANY language and script (including Hindi/Devanagari, Indian regional scripts, Arabic, Urdu, CJK, Cyrillic, Latin, and mixed-language documents).',
      'Always transcribe text strictly in the ORIGINAL language and native Unicode script written on the page (for example, write Hindi documents in proper Hindi Devanagari script—do NOT transliterate to Roman letters and do NOT translate to English).',
    ].join(' ');
  }

  const opt = getScanLanguageOption(scanLang);
  return [
    `The document is primarily written in ${opt.geminiPromptName}.`,
    'Transcribe all text accurately in its ORIGINAL language and native Unicode script (do NOT transliterate to Roman letters and do NOT translate unless explicitly requested).',
    'Preserve any mixed-script words, numbers, dates, or headings faithfully.',
  ].join(' ');
}

/**
 * Builds the system instruction for translating extracted OCR notes into the requested target language.
 */
export function buildTranslationInstruction(
  targetCode: TranslateTargetCode,
  format: OutputFormat
): string {
  const target = getTranslateTargetOption(targetCode);
  const formatGuidance =
    format === 'markdown'
      ? 'Preserve all Markdown headings, bullet lists, checkboxes, and tables cleanly.'
      : format === 'bullets'
        ? 'Preserve the clean bulleted note structure and section headings.'
        : 'Preserve line breaks, paragraphs, numbered lists, dates, and page separators (like "--- Page 2 ---") faithfully.';

  return [
    `You are InkSnap, an accurate multilingual document translator.`,
    `Translate the provided scanned document text into natural, clear, accurate ${target.englishName}.`,
    formatGuidance,
    'Keep names, numbers, dates, and technical terms accurate.',
    'Do not summarize, omit sentences, or add commentary or code fences.',
    'Return ONLY the translated text.',
  ].join(' ');
}
