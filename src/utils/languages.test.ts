import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExtractionLanguageInstruction,
  buildTranslationInstruction,
  detectContainsDevanagari,
  getTesseractLangCode,
  normalizeScanLanguage,
  normalizeTranslateTarget,
} from './languages';

test('normalizeScanLanguage and normalizeTranslateTarget accept valid codes and default safely', () => {
  assert.equal(normalizeScanLanguage('hi'), 'hi');
  assert.equal(normalizeScanLanguage('hi-en'), 'hi-en');
  assert.equal(normalizeScanLanguage('ja'), 'ja');
  assert.equal(normalizeScanLanguage('invalid'), 'auto');
  assert.equal(normalizeScanLanguage(undefined), 'auto');

  assert.equal(normalizeTranslateTarget('en'), 'en');
  assert.equal(normalizeTranslateTarget('hi'), 'hi');
  assert.equal(normalizeTranslateTarget('unknown'), 'en');
});

test('getTesseractLangCode maps Hindi, mixed Hindi+English, Auto, and global scripts properly', () => {
  assert.equal(getTesseractLangCode('hi'), 'hin');
  assert.equal(getTesseractLangCode('hi-en'), 'hin+eng');
  assert.equal(getTesseractLangCode('auto'), 'eng+hin');
  assert.equal(getTesseractLangCode('en'), 'eng');
  assert.equal(getTesseractLangCode('ta'), 'tam');
  assert.equal(getTesseractLangCode('ar'), 'ara');
});

test('buildExtractionLanguageInstruction preserves original script without translating', () => {
  const autoPrompt = buildExtractionLanguageInstruction('auto');
  assert.match(autoPrompt, /Hindi\/Devanagari/i);
  assert.match(autoPrompt, /do NOT translate/i);

  const hindiPrompt = buildExtractionLanguageInstruction('hi');
  assert.match(hindiPrompt, /Hindi \(Devanagari script/);
  assert.match(hindiPrompt, /ORIGINAL language/);
});

test('buildTranslationInstruction targets English or Hindi and preserves structure', () => {
  const toEn = buildTranslationInstruction('en', 'verbatim');
  assert.match(toEn, /English/);
  assert.match(toEn, /Return ONLY the translated text/);

  const toHi = buildTranslationInstruction('hi', 'markdown');
  assert.match(toHi, /Hindi \(Devanagari script\)/);
  assert.match(toHi, /Markdown/);
});

test('detectContainsDevanagari detects Hindi text accurately', () => {
  assert.equal(detectContainsDevanagari('नमस्ते दुनिया'), true);
  assert.equal(detectContainsDevanagari('Date: 26 Oct — बैठक का एजेंडा'), true);
  assert.equal(detectContainsDevanagari('Hello world 123'), false);
});
