import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_MODEL,
  buildFailoverChain,
  generateWithFailover,
  PRIMARY_MODEL,
} from './geminiFailover';

test('buildFailoverChain creates 2-step chain with primary key and 4-step chain with backup key', () => {
  const primaryOnly = buildFailoverChain('key-1', '');
  assert.equal(primaryOnly.length, 2);
  assert.equal(primaryOnly[0].model, PRIMARY_MODEL);
  assert.equal(primaryOnly[1].model, BACKUP_MODEL);

  const withBackup = buildFailoverChain('key-1', 'key-2');
  assert.equal(withBackup.length, 4);
  assert.deepEqual(
    withBackup.map((t) => `${t.tier}:${t.apiKey}:${t.model}`),
    [
      `primary:key-1:${PRIMARY_MODEL}`,
      `backup-model:key-1:${BACKUP_MODEL}`,
      `backup-key:key-2:${PRIMARY_MODEL}`,
      `backup-key-model:key-2:${BACKUP_MODEL}`,
    ]
  );

  // Deduplicates identical backup key and ignores placeholder
  assert.equal(buildFailoverChain('key-1', 'key-1').length, 2);
  assert.equal(buildFailoverChain('MY_GEMINI_API_KEY', 'key-2').length, 2);
  assert.equal(buildFailoverChain('MY_GEMINI_API_KEY', '').length, 0);
});

test('generateWithFailover fails over to backup model on transient 502 error', async () => {
  const seen: string[] = [];
  const res = await generateWithFailover({
    primaryKey: 'key-1',
    backupKey: '',
    contents: 'test',
    systemInstruction: 'test',
    contextLabel: 'Extraction',
    backoffMs: 0,
    invoke: async (target) => {
      seen.push(`${target.tier}:${target.model}`);
      if (target.tier === 'primary') {
        throw new Error('502 Bad Gateway');
      }
      return 'Recovered via backup model';
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.text, 'Recovered via backup model');
    assert.equal(res.data.tier, 'backup-model');
    assert.equal(res.data.model, BACKUP_MODEL);
    assert.equal(res.data.attempts, 2);
  }
  assert.deepEqual(seen, [`primary:${PRIMARY_MODEL}`, `backup-model:${BACKUP_MODEL}`]);
});

test('generateWithFailover skips rejected key and fails over directly to backup API key', async () => {
  const seen: string[] = [];
  const res = await generateWithFailover({
    primaryKey: 'bad-key',
    backupKey: 'good-backup-key',
    contents: 'test',
    systemInstruction: 'test',
    contextLabel: 'Translation',
    backoffMs: 0,
    invoke: async (target) => {
      seen.push(`${target.tier}:${target.apiKey}`);
      if (target.apiKey === 'bad-key') {
        throw new Error('403 API_KEY_INVALID');
      }
      return 'Translated via backup key';
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.text, 'Translated via backup key');
    assert.equal(res.data.tier, 'backup-key');
    assert.equal(res.data.attempts, 2);
  }
  // Should skip backup-model on bad-key and go straight to backup-key!
  assert.deepEqual(seen, ['primary:bad-key', 'backup-key:good-backup-key']);
});

test('generateWithFailover fails over to backup API key when primary key hits 429 quota', async () => {
  const res = await generateWithFailover({
    primaryKey: 'quota-exhausted-key',
    backupKey: 'fresh-backup-key',
    contents: 'test',
    systemInstruction: 'test',
    contextLabel: 'Extraction',
    backoffMs: 0,
    invoke: async (target) => {
      if (target.apiKey === 'quota-exhausted-key') {
        throw new Error('429 RESOURCE_EXHAUSTED');
      }
      return 'Extracted via backup key';
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.text, 'Extracted via backup key');
    assert.equal(res.data.tier, 'backup-key');
  }
});

test('generateWithFailover returns 503 when no keys are configured and 429 when all fail with quota', async () => {
  const noKeys = await generateWithFailover({
    primaryKey: '',
    backupKey: '',
    contents: 'test',
    systemInstruction: 'test',
    contextLabel: 'Extraction',
    backoffMs: 0,
  });
  assert.equal(noKeys.ok, false);
  if (!noKeys.ok) {
    assert.equal(noKeys.status, 503);
  }

  const all429 = await generateWithFailover({
    primaryKey: 'key-1',
    backupKey: 'key-2',
    contents: 'test',
    systemInstruction: 'test',
    contextLabel: 'Translation',
    backoffMs: 0,
    invoke: async () => {
      throw new Error('429 RESOURCE_EXHAUSTED');
    },
  });
  assert.equal(all429.ok, false);
  if (!all429.ok) {
    assert.equal(all429.status, 429);
  }
});
