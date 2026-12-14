const LAST_ANALYSIS_KEY = "align:last-analysis";
const HISTORY_KEY = "align:history";

export function saveLastAnalysis(result) {
  uni.setStorageSync(LAST_ANALYSIS_KEY, result);
  const summary = {
    id: result.analysis_id,
    createdAt: result.created_at,
    score: result.score?.total,
    grade: result.score?.grade,
    summary: result.score?.summary,
    isDemo: Boolean(result.is_demo),
  };
  const history = getHistory().filter((item) => item.id !== summary.id).slice(0, 5);
  uni.setStorageSync(HISTORY_KEY, [summary, ...history]);
}

export function getLastAnalysis() {
  return uni.getStorageSync(LAST_ANALYSIS_KEY) || null;
}

export function getHistory() {
  const value = uni.getStorageSync(HISTORY_KEY);
  return Array.isArray(value) ? value : [];
}

export function clearAlignStorage() {
  uni.removeStorageSync(LAST_ANALYSIS_KEY);
  uni.removeStorageSync(HISTORY_KEY);
}
