import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANALYSIS_LIMIT,
  ANALYSIS_USAGE_KEY,
  readAnalysisCount,
  recordSuccessfulAnalysis,
} from '../src/services/analysisUsage.js';

function createStorage(initialValue = null) {
  const values = new Map();
  if (initialValue !== null) values.set(ANALYSIS_USAGE_KEY, initialValue);
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('successful analyses increment once and stop at the configured browser limit', () => {
  const storage = createStorage();

  assert.equal(readAnalysisCount(storage), 0);
  for (let count = 1; count <= ANALYSIS_LIMIT; count += 1) {
    assert.equal(recordSuccessfulAnalysis(storage), count);
  }
  assert.equal(readAnalysisCount(storage), ANALYSIS_LIMIT);
  assert.throws(() => recordSuccessfulAnalysis(storage), /limit of 5 successful analyses/);
  assert.equal(readAnalysisCount(storage), ANALYSIS_LIMIT);
});

test('invalid saved usage data does not produce an invalid count', () => {
  const storage = createStorage('not-a-count');
  assert.equal(readAnalysisCount(storage), 0);
});
