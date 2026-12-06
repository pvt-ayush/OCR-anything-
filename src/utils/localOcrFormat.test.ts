import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWindowsShortcutContent,
  combineLocalPages,
  detectClientPlatform,
  formatLocalOcrText,
} from './localOcrFormat';

test('formatLocalOcrText cleans whitespace and formats verbatim, markdown, and bullets', () => {
  const raw = '  Meeting Notes   \n\n\n• Buy coffee\n• Ship build  \n1) Review PR\n';

  const verbatim = formatLocalOcrText(raw, 'verbatim');
  assert.equal(verbatim, 'Meeting Notes\n\n• Buy coffee\n• Ship build\n1) Review PR');

  const markdown = formatLocalOcrText(raw, 'markdown');
  assert.equal(markdown, '# Meeting Notes\n\n- Buy coffee\n- Ship build\n1. Review PR');

  const bullets = formatLocalOcrText(raw, 'bullets');
  assert.equal(bullets, '- Meeting Notes\n- Buy coffee\n- Ship build\n- 1) Review PR');
});

test('combineLocalPages joins multiple pages with Page N separators starting from page 2', () => {
  assert.equal(combineLocalPages([]), '');
  assert.equal(combineLocalPages(['Single page']), 'Single page');
  assert.equal(
    combineLocalPages(['First page', 'Second page', 'Third page']),
    'First page\n\n--- Page 2 ---\n\nSecond page\n\n--- Page 3 ---\n\nThird page'
  );
});

test('detectClientPlatform identifies Windows, Android, iOS, iPadOS, macOS, and Linux', () => {
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0'),
    'windows'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile'),
    'android'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1'),
    'ios'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5),
    'ios'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Chrome/130.0.0.0', 0),
    'macos'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0', 0),
    'linux'
  );
});

test('buildWindowsShortcutContent creates a valid CRLF Windows .url file', () => {
  const content = buildWindowsShortcutContent('https://inksnap.example.com/');
  assert.equal(
    content,
    '[InternetShortcut]\r\nURL=https://inksnap.example.com/\r\nIconIndex=0\r\n'
  );
});
