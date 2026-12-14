const COCO17_MAP = [
  ["nose", 0],
  ["left_eye", 2],
  ["right_eye", 5],
  ["left_ear", 7],
  ["right_ear", 8],
  ["left_shoulder", 11],
  ["right_shoulder", 12],
  ["left_elbow", 13],
  ["right_elbow", 14],
  ["left_wrist", 15],
  ["right_wrist", 16],
  ["left_hip", 23],
  ["right_hip", 24],
  ["left_knee", 25],
  ["right_knee", 26],
  ["left_ankle", 27],
  ["right_ankle", 28],
];

export const REQUIRED_POINT_NAMES = [
  "left_ear",
  "right_ear",
  "left_shoulder",
  "right_shoulder",
  "left_hip",
  "right_hip",
  "left_knee",
  "right_knee",
  "left_ankle",
  "right_ankle",
];

let provider = null;

/**
 * Register a real on-device pose provider.
 * Factory contract:
 *   async ({ imagePath, width, height }) => ({ landmarks: Array<{x,y,visibility}> })
 * landmarks use 33-normalized MediaPipe order.
 */
export function registerPoseDetector(factory) {
  if (typeof factory !== "function") {
    throw new TypeError("pose detector factory must be a function");
  }
  provider = factory;
}

export function hasPoseDetector() {
  return Boolean(provider);
}

export async function detectPose({ imagePath, width, height }) {
  if (!provider) {
    throw new Error("尚未接入本机姿态模型。请先调用 registerPoseDetector 注册真实提供者。");
  }
  const result = await provider({ imagePath, width, height });
  if (!Array.isArray(result?.landmarks) || result.landmarks.length < 29) {
    throw new Error("姿态提供者没有返回完整的 33 点结果。");
  }
  const keypoints = mapToCoco17(result.landmarks, width, height);
  const missing = REQUIRED_POINT_NAMES.filter(
    (name) => keypoints.find((point) => point.name === name)?.confidence < 0.6,
  );
  if (missing.length) {
    throw new Error(`必需关键点置信度不足：${missing.join("、")}`);
  }
  return { keypoints, landmarks: result.landmarks };
}

export function mapToCoco17(landmarks, width, height) {
  return COCO17_MAP.map(([name, index]) => {
    const point = landmarks[index] || {};
    return {
      name,
      x: clamp((Number(point.x) || 0) * width, 0, width),
      y: clamp((Number(point.y) || 0) * height, 0, height),
      confidence: clamp(Number(point.visibility ?? point.presence ?? 1), 0, 1),
    };
  });
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}
