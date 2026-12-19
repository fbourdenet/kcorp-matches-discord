import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';

function runIndex(env: Record<string, string> = {}) {
  return spawnSync(process.execPath, ['src/index.ts'], {
    env: {
      PATH: process.env.PATH ?? '',
      LIQUIPEDIA_USER_AGENT: 'test',
      DRY_RUN: '1',
      ...env,
    },
    encoding: 'utf8',
    timeout: 5_000,
  });
}

describe('index: checks the environment before any request', () => {
  it('an invalid TARGET_DATE stops the run at once, with the expected format', () => {
    const run = runIndex({ TARGET_DATE: 'nimporte quoi' });

    assert.equal(run.status, 1);
    assert.match(run.stderr, /TARGET_DATE invalide : nimporte quoi/);
  });

  it('a calendar day that does not exist is rejected instead of rolling over', () => {
    const run = runIndex({ TARGET_DATE: '2026-02-31' });

    assert.equal(run.status, 1);
    assert.match(run.stderr, /TARGET_DATE invalide : 2026-02-31/);
  });

  it('a time without an offset is rejected instead of depending on the server timezone', () => {
    const run = runIndex({ TARGET_DATE: '2026-09-24T08:00:00' });

    assert.equal(run.status, 1);
    assert.match(run.stderr, /TARGET_DATE invalide : 2026-09-24T08:00:00/);
  });

  it('an unknown DRY_RUN value stops the run instead of posting', () => {
    const run = runIndex({ DRY_RUN: 'oui' });

    assert.equal(run.status, 1);
    assert.match(run.stderr, /DRY_RUN invalide : oui/);
  });

  it('a malformed webhook URL is rejected before any Liquipedia request', () => {
    const run = runIndex({ DRY_RUN: '0', DISCORD_WEBHOOK_URL: 'pas-une-url' });

    assert.equal(run.status, 1);
    assert.match(run.stderr, /DISCORD_WEBHOOK_URL invalide/);
    assert.doesNotMatch(run.stderr, /pas-une-url/);
  });
});
