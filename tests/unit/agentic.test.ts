import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

test('agentic coding setup is consistent', () => {
  const out = execFileSync(process.execPath, ['tools/check-agentic.mjs'], { encoding: 'utf8' });
  assert.match(out, /^OK: 5 agents, 4 skills, 3 rules/);
});
