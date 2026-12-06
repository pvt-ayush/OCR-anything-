import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPageToBatch,
  computeResizedDimensions,
  computeTextStats,
  deriveNoteTitle,
  enhanceInkPixels,
  formatRelativeTime,
  MAX_PAGES,
  removePageFromBatch,
} from './scannerLogic';

test('computeResizedDimensions preserves aspect ratio and caps longest edge', () => {
  assert.deepEqual(computeResizedDimensions(3600, 1800, 1800), { width: 1800, height: 900 });
  assert.deepEqual(computeResizedDimensions(1500, 3000, 1800), { width: 900, height: 1800 });
  // Does not upscale small images
  assert.deepEqual(computeResizedDimensions(800, 600, 1800), { width: 800, height: 600 });
});

test('addPageToBatch enforces 5-page cap and removePageFromBatch removes by id', () => {
  let pages: Array<{ id: string }> = [];
  for (let i = 1; i <= MAX_PAGES; i++) {
    const res = addPageToBatch(pages, { id: `p${i}` });
    assert.equal(res.added, true);
    pages = res.pages;
  }
  assert.equal(pages.length, 5);

  const overflow = addPageToBatch(pages, { id: 'p6' });
  assert.equal(overflow.added, false);
  assert.equal(overflow.pages.length, 5);

  const reduced = removePageFromBatch(pages, 'p3');
  assert.equal(reduced.length, 4);
  assert.equal(reduced.some((p) => p.id === 'p3'), false);
});

test('enhanceInkPixels increases contrast between faint ink and dim paper', () => {
  // 90% dim off-white paper (185, 180, 165) + 10% faint gray ink (105, 105, 115)
  const totalPixels = 100;
  const rgba = new Uint8ClampedArray(totalPixels * 4);
  for (let i = 0; i < totalPixels; i++) {
    const isInk = i < 10;
    rgba[i * 4] = isInk ? 105 : 185;
    rgba[i * 4 + 1] = isInk ? 105 : 180;
    rgba[i * 4 + 2] = isInk ? 115 : 165;
    rgba[i * 4 + 3] = 255;
  }
  const initialContrast = 180 - 105;
  enhanceInkPixels(rgba);

  const enhancedInkLum = Math.round(0.299 * rgba[0] + 0.587 * rgba[1] + 0.114 * rgba[2]);
  const paperIdx = 50 * 4;
  const enhancedPaperLum = Math.round(
    0.299 * rgba[paperIdx] + 0.587 * rgba[paperIdx + 1] + 0.114 * rgba[paperIdx + 2]
  );

  assert.ok(
    enhancedPaperLum - enhancedInkLum > initialContrast + 80,
    `Expected strong contrast boost, got paper=${enhancedPaperLum} ink=${enhancedInkLum}`
  );
  assert.ok(enhancedPaperLum >= 235, `Expected brightened paper, got ${enhancedPaperLum}`);
  assert.ok(enhancedInkLum <= 35, `Expected darkened ink, got ${enhancedInkLum}`);
});

test('computeTextStats and deriveNoteTitle parse multi-line notes cleanly', () => {
  const sample = '# Meeting Notes\n\n- Call Sarah\n- Ship v2 scanner';
  assert.deepEqual(computeTextStats(sample), {
    words: 7,
    characters: sample.length,
    lines: 4,
  });
  assert.equal(deriveNoteTitle(sample), 'Meeting Notes');
  assert.deepEqual(computeTextStats('   '), { words: 0, characters: 0, lines: 0 });
  assert.equal(deriveNoteTitle(''), 'Untitled Scan');
});

test('formatRelativeTime returns readable compact labels', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTime(now - 10_000, now), 'Just now');
  assert.equal(formatRelativeTime(now - 5 * 60_000, now), '5m ago');
  assert.equal(formatRelativeTime(now - 3 * 3600_000, now), '3h ago');
});
