export const ANALYSIS_LIMIT = 5;
export const ANALYSIS_USAGE_KEY = 'datalensai.successful-analyses.v1';

export function readAnalysisCount(storage = window.localStorage) {
  const value = storage.getItem(ANALYSIS_USAGE_KEY);
  if (value === null) return 0;
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0
    ? Math.min(count, ANALYSIS_LIMIT)
    : 0;
}

export function recordSuccessfulAnalysis(storage = window.localStorage) {
  const currentCount = readAnalysisCount(storage);
  if (currentCount >= ANALYSIS_LIMIT) {
    throw new Error(`You have reached the limit of ${ANALYSIS_LIMIT} successful analyses in this browser.`);
  }
  const nextCount = currentCount + 1;
  storage.setItem(ANALYSIS_USAGE_KEY, String(nextCount));
  return nextCount;
}
