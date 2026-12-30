// 人脸表情分类名归一化与平滑。纯函数，便于 Node 单元测试。

export const EXPRESSION_KEYS = [
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "jawOpen",
  "mouthSmileLeft",
  "mouthSmileRight",
  "browInnerUp",
];

// 卡通角色的表情变形幅度比真人肌肉变化更含蓄，适当增益让用户能看出来。
export const EXPRESSION_GAIN = {
  eyeBlinkLeft: 1.25,
  eyeBlinkRight: 1.25,
  jawOpen: 1.4,
  mouthSmileLeft: 1.35,
  mouthSmileRight: 1.35,
  browInnerUp: 1.3,
};

const ALIASES = {
  eyeBlinkLeft: ["eyeBlinkLeft", "eyeBlink_L", "blinkLeft"],
  eyeBlinkRight: ["eyeBlinkRight", "eyeBlink_R", "blinkRight"],
  jawOpen: ["jawOpen", "mouthOpen"],
  mouthSmileLeft: ["mouthSmileLeft", "mouthSmile_L", "smileLeft", "mouthSmile"],
  mouthSmileRight: ["mouthSmileRight", "mouthSmile_R", "smileRight", "mouthSmile"],
  browInnerUp: ["browInnerUp", "browInnerUp_L", "browsUp"],
};

function categoryName(category) {
  return category?.categoryName || category?.displayName || category?.name || "";
}

export function normalizeExpressionCategories(categories = []) {
  const scores = new Map();
  for (const category of categories) {
    const name = categoryName(category);
    const score = Number(category?.score);
    if (name && Number.isFinite(score)) scores.set(name, Math.min(1, Math.max(0, score)));
  }

  const target = Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0]));
  for (const key of EXPRESSION_KEYS) {
    for (const alias of ALIASES[key]) {
      if (scores.has(alias)) {
        target[key] = scores.get(alias);
        break;
      }
    }
  }
  return target;
}

export function smoothExpressionWeights(current = {}, target = {}, alpha = 0.38, deltaSeconds = null) {
  let amount = Math.min(1, Math.max(0.05, alpha));
  if (Number.isFinite(deltaSeconds)) {
    const dt = Math.min(0.1, Math.max(1 / 240, deltaSeconds));
    // alpha 以 60Hz 为基准；不同刷新率下保持相同的时间响应。
    const lambda = -60 * Math.log(1 - amount);
    amount = 1 - Math.exp(-lambda * dt);
  }
  const next = {};
  for (const key of EXPRESSION_KEYS) {
    const previous = Number(current[key]) || 0;
    const goal = Number(target[key]) || 0;
    next[key] = previous + (goal - previous) * amount;
    if (next[key] < 0.002) next[key] = 0;
    if (next[key] > 0.998) next[key] = 1;
  }
  return next;
}

export function amplifyExpressionWeights(weights = {}) {
  const next = {};
  for (const key of EXPRESSION_KEYS) {
    const gain = Number(EXPRESSION_GAIN[key]) || 1;
    next[key] = Math.min(1, Math.max(0, (Number(weights[key]) || 0) * gain));
  }
  return next;
}

export function faceDetectionIntervalMs({
  trackingMode = "upper",
  performanceMode = true,
  hasFace = false,
} = {}) {
  const base = trackingMode === "full"
    ? 260
    : (performanceMode ? 150 : 85);
  // 暂时没脸时降低频率；一旦检测到人脸，下一周期会自动恢复高频。
  return hasFace ? base : base + 220;
}

export function hasVisibleExpression(weights = {}) {
  return EXPRESSION_KEYS.some((key) => (Number(weights[key]) || 0) >= 0.18);
}
