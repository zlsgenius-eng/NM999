export const MODEL_VERSION = "mediapipe-tasks-vision-0.10.35";

export const COCO17_POINTS = [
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

export const REQUIRED_POINTS = [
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

export const REQUIRED_LANDMARK_INDEXES = [
  7, 8, 11, 12, 23, 24, 25, 26, 27, 28,
];

export const MIN_VISIBILITY = 0.6;
export const MIN_BODY_HEIGHT_RATIO = 0.6;

export const DEMO_COORDS = {
  nose: [360, 145],
  left_eye: [342, 132],
  right_eye: [378, 132],
  left_ear: [325, 148],
  right_ear: [395, 148],
  left_shoulder: [285, 350],
  right_shoulder: [435, 350],
  left_elbow: [250, 520],
  right_elbow: [470, 520],
  left_wrist: [235, 675],
  right_wrist: [485, 675],
  left_hip: [315, 690],
  right_hip: [405, 690],
  left_knee: [315, 940],
  right_knee: [405, 940],
  left_ankle: [315, 1180],
  right_ankle: [405, 1180],
};

export function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function normalizeAngleDelta(value) {
  let angle = Number(value) || 0;
  while (angle > 180) angle -= 360;
  while (angle < -180) angle += 360;
  return angle;
}

export function landmarkConfidence(point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return 0;
  if (Number.isFinite(point.visibility)) return clamp(point.visibility, 0, 1);
  if (Number.isFinite(point.presence)) return clamp(point.presence, 0, 1);
  return 1;
}

export function mapMediaPipeToCoco(landmarks, width, height) {
  if (!Array.isArray(landmarks) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return [];
  }
  return COCO17_POINTS.map(([name, index]) => {
    const point = landmarks[index] ?? {};
    return {
      name,
      x: clamp((Number(point.x) || 0) * width, 0, width),
      y: clamp((Number(point.y) || 0) * height, 0, height),
      confidence: landmarkConfidence(point),
    };
  });
}

export function pointMap(keypoints) {
  return Object.fromEntries((keypoints || []).map((point) => [point.name, point]));
}

export function evaluatePose(landmarks) {
  const keypoints = Array.isArray(landmarks) ? mapMediaPipeToCoco(landmarks, 1, 1) : [];
  const points = pointMap(keypoints);
  const missing = REQUIRED_POINTS.filter((name) => (points[name]?.confidence ?? 0) < MIN_VISIBILITY);
  const visiblePoints = REQUIRED_POINTS.map((name) => points[name]).filter(Boolean);
  const xs = visiblePoints.map((point) => point.x);
  const ys = visiblePoints.map((point) => point.y);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 0;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxY = ys.length ? Math.max(...ys) : 0;
  const heightRatio = maxY - minY;
  const inFrame = visiblePoints.length === REQUIRED_POINTS.length
    && minX >= 0.015
    && maxX <= 0.985
    && minY >= 0.015
    && maxY <= 0.99
    && heightRatio >= MIN_BODY_HEIGHT_RATIO;
  const meanConfidence = visiblePoints.length
    ? visiblePoints.reduce((total, point) => total + point.confidence, 0) / REQUIRED_POINTS.length
    : 0;
  return {
    keypoints,
    points,
    missing,
    inFrame,
    heightRatio,
    meanConfidence,
    ready: missing.length === 0 && inFrame && meanConfidence >= MIN_VISIBILITY,
  };
}

export function calculateEarShoulderAngle(ear, shoulder, mirrored = false) {
  if (!ear || !shoulder) return null;
  const x1 = mirrored ? 1 - ear.x : ear.x;
  const x2 = mirrored ? 1 - shoulder.x : shoulder.x;
  return Math.atan2(Math.abs(x1 - x2), Math.abs(ear.y - shoulder.y)) * 180 / Math.PI;
}

export function midpointPoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function signedHorizontalDeg(left, right) {
  return Math.atan2(right.y - left.y, right.x - left.x) * 180 / Math.PI;
}

export function signedVerticalDeg(top, bottom) {
  return Math.atan2(top.x - bottom.x, bottom.y - top.y) * 180 / Math.PI;
}

export function interiorAngleDeg(a, vertex, c) {
  const abX = a.x - vertex.x;
  const abY = a.y - vertex.y;
  const cbX = c.x - vertex.x;
  const cbY = c.y - vertex.y;
  const abLength = Math.hypot(abX, abY);
  const cbLength = Math.hypot(cbX, cbY);
  if (abLength < 1e-6 || cbLength < 1e-6) return null;
  const cosine = Math.max(-1, Math.min(1, (abX * cbX + abY * cbY) / (abLength * cbLength)));
  return Math.acos(cosine) * 180 / Math.PI;
}

export function calculateLivePostureMetrics(landmarks) {
  const usable = (indexes) => indexes.every((index) => landmarkConfidence(landmarks?.[index]) >= MIN_VISIBILITY);
  const value = (indexes, calculator) => {
    if (!usable(indexes)) return null;
    return calculator();
  };
  const head = value(
    [7, 8, 11, 12],
    () => Math.abs(signedVerticalDeg(
      midpointPoint(landmarks[7], landmarks[8]),
      midpointPoint(landmarks[11], landmarks[12]),
    )),
  );
  const shoulder = value([11, 12], () => Math.abs(signedHorizontalDeg(landmarks[11], landmarks[12])));
  const trunk = value(
    [11, 12, 23, 24],
    () => Math.abs(signedVerticalDeg(
      midpointPoint(landmarks[11], landmarks[12]),
      midpointPoint(landmarks[23], landmarks[24]),
    )),
  );
  const pelvis = value([23, 24], () => Math.abs(signedHorizontalDeg(landmarks[23], landmarks[24])));
  const knee = value([23, 24, 25, 26, 27, 28], () => {
    const left = interiorAngleDeg(landmarks[23], landmarks[25], landmarks[27]);
    const right = interiorAngleDeg(landmarks[24], landmarks[26], landmarks[28]);
    if (left === null || right === null) return null;
    return Math.max(Math.abs(180 - left), Math.abs(180 - right));
  });
  return { head, shoulder, trunk, pelvis, knee };
}

export function movementDelta(current, previous) {
  if (!Array.isArray(current) || !Array.isArray(previous) || current.length !== previous.length) {
    return Number.POSITIVE_INFINITY;
  }
  let maximum = 0;
  for (const index of REQUIRED_LANDMARK_INDEXES) {
    const a = current[index];
    const b = previous[index];
    if (!a || !b) return Number.POSITIVE_INFINITY;
    maximum = Math.max(maximum, Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }
  return maximum;
}

export function angleHealth(value, good = 3, severe = 15) {
  const offset = Math.abs(Number(value) || 0);
  return clamp(100 - (offset / severe) * 100, 0, 100);
}

export function formatSeconds(value) {
  const total = Math.max(0, Math.round(Number(value) || 0));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function buildDemoKeypoints(width = 720, height = 1280, shoulderDelta = 0) {
  return COCO17_POINTS.map(([name]) => {
    const [baseX, baseY] = DEMO_COORDS[name];
    const shoulderShift = name === "left_shoulder" ? -shoulderDelta / 2
      : name === "right_shoulder" ? shoulderDelta / 2
        : 0;
    return {
      name,
      x: baseX / 720 * width,
      y: (baseY + shoulderShift) / 1280 * height,
      confidence: 0.95,
    };
  });
}

export function createDemoPayload(width = 720, height = 1280) {
  return {
    image_width: width,
    image_height: height,
    view: "front",
    keypoints: buildDemoKeypoints(width, height),
    capture: {
      pitch_deg: 0,
      roll_deg: 0,
      stable_ms: 1800,
      alignment_passed: true,
      sensor_source: "demo",
    },
    pose_model: "web-demo-fixture",
    demo: true,
  };
}

export function canvasToJpegDataUrl(canvas, quality = 0.9) {
  return canvas.toDataURL("image/jpeg", quality);
}

export function scoreGradeTone(grade) {
  return ["A", "B"].includes(grade) ? "good" : "attention";
}
