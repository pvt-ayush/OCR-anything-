export type OutputFormat = 'verbatim' | 'markdown' | 'bullets';

export type ActiveTab = 'scanner' | 'history' | 'download' | 'settings';

export type OcrEngineMode = 'auto' | 'local' | 'cloud';

export type ScanLanguageCode =
  | 'auto'
  | 'hi'
  | 'hi-en'
  | 'en'
  | 'mr'
  | 'bn'
  | 'ta'
  | 'te'
  | 'gu'
  | 'pa'
  | 'ur'
  | 'ar'
  | 'es'
  | 'fr'
  | 'de'
  | 'ja'
  | 'ko'
  | 'zh';

export type TranslateTargetCode =
  | 'en'
  | 'hi'
  | 'mr'
  | 'bn'
  | 'ta'
  | 'te'
  | 'es'
  | 'fr'
  | 'de'
  | 'ar'
  | 'ja'
  | 'zh';

export type ClientPlatform = 'windows' | 'android' | 'ios' | 'macos' | 'linux';

export type PinSource = 'none' | 'env' | 'settings';

export interface PinStatus {
  enabled: boolean;
  source: PinSource;
  unlocked: boolean;
}

export interface ScannedPage {
  id: string;
  originalDataUrl: string;
  enhancedDataUrl: string;
  width: number;
  height: number;
  rotation: number; // 0 | 90 | 180 | 270
  useEnhanced: boolean;
  createdAt: number;
}

export interface ScanHistoryItem {
  id: string;
  title: string;
  text: string;
  translatedText?: string;
  translatedTo?: TranslateTargetCode;
  language?: ScanLanguageCode;
  format: OutputFormat;
  pageCount: number;
  thumbnailDataUrl: string;
  createdAt: number;
}
