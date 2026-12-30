// 3D 动作镜像 · 纯几何/数学工具（无任何外部依赖，便于单元测试）
// 坐标系约定：世界坐标 Y 向上，X 向右，Z 朝屏幕外（朝向观察者）。
// 骨骼假设：Blender 默认导出的骨骼，骨长方向为骨骼局部 +Y。

export const UP = { x: 0, y: 1, z: 0 };

export const JOINT = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,
  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  MOUTH_LEFT: 9,
  MOUTH_RIGHT: 10,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT: 31,
  RIGHT_FOOT: 32,
};

export const MIN_POINT_VISIBILITY = 0.5;
export const LOWER_BODY_JOINTS = [23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
export const LOWER_BONE_NAMES = new Set([
  "hip_l", "knee_l", "ankle_l", "foot_l",
  "hip_r", "knee_r", "ankle_r", "foot_r",
]);

export function isUsablePoint(point, minVisibility = MIN_POINT_VISIBILITY) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  if (point.visibility === undefined || point.visibility === null) return true;
  return Number.isFinite(point.visibility) && point.visibility >= minVisibility;
}

// MediaPipe 33 点 → 世界坐标（镜像后），返回 {x,y,z} 数组
export function landmarksToWorld(landmarks, opts = {}) {
  const scale = opts.scale ?? 4;
  const scaleX = opts.scaleX ?? scale;
  const scaleY = opts.scaleY ?? scale;
  const scaleZ = opts.scaleZ ?? scale * 0.9;
  const useDepth = opts.useDepth !== false;
  const mirror = opts.mirror !== false;
  return landmarks.map((lm) => {
    if (!lm || !Number.isFinite(lm.x) || !Number.isFinite(lm.y)) return null;
    const x = (mirror ? 1 - lm.x : lm.x) - 0.5;
    return {
      x: x * scaleX,
      y: (0.5 - lm.y) * scaleY,
      z: (useDepth ? (lm.z ?? 0) : 0) * scaleZ,
      visibility: lm.visibility,
      presence: lm.presence,
    };
  });
}

// 按显示器帧间隔平滑世界坐标。识别结果通常只有 15~30 次/秒，而且可能抖动；
// 每帧向最新目标靠近可以补上识别帧之间的动作，同时避免固定 Alpha 在不同
// 刷新率下产生不同延迟。关键点被遮挡时保留短暂的旧位置，但把可见度置 0，
// 这样重获该点时不会从远处突然跳变，骨骼重定向仍会按缺失点处理。
export function smoothWorldPoints(previous, targetPoints, deltaSeconds, opts = {}) {
  if (!Array.isArray(targetPoints)) return null;
  const dt = Math.min(0.1, Math.max(1 / 240, Number(deltaSeconds) || 1 / 60));
  const slowLambda = opts.slowLambda ?? 18;
  const fastLambda = opts.fastLambda ?? 36;
  const fastDistance = opts.fastDistance ?? 0.055;
  const snapDistance = opts.snapDistance ?? 1.35;
  const minVisibility = opts.minVisibility ?? MIN_POINT_VISIBILITY;
  const count = Math.max(targetPoints.length, previous?.length || 0);
  const output = new Array(count).fill(null);

  for (let i = 0; i < count; i += 1) {
    const target = targetPoints[i] || null;
    const current = previous?.[i] || null;
    const usable = isUsablePoint(target, minVisibility);

    if (!usable) {
      if (current) {
        output[i] = {
          ...current,
          visibility: target?.visibility ?? 0,
          presence: target?.presence ?? current.presence,
        };
      }
      continue;
    }

    if (!current) {
      output[i] = { ...target };
      continue;
    }

    const dx = target.x - current.x;
    const dy = target.y - current.y;
    const dz = (target.z || 0) - (current.z || 0);
    const distance = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(distance) || distance > snapDistance) {
      output[i] = { ...target };
      continue;
    }

    const lambda = distance > fastDistance ? fastLambda : slowLambda;
    const alpha = 1 - Math.exp(-lambda * dt);
    output[i] = {
      x: current.x + dx * alpha,
      y: current.y + dy * alpha,
      z: (current.z || 0) + dz * alpha,
      visibility: target.visibility,
      presence: target.presence,
    };
  }
  return output;
}

export function mid(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

function safeMid(a, b) {
  if (a && b) return mid(a, b);
  return a || b || null;
}

function horizontalDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function average(list) {
  if (!list.length) return { x: 0, y: 0, z: 0 };
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of list) {
    x += p.x;
    y += p.y;
    z += p.z;
  }
  const n = list.length;
  return { x: x / n, y: y / n, z: z / n };
}

export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scale(v, s) {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function length(v) {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

export function lengthSq(v) {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function normalize(v) {
  const l = length(v);
  if (l < 1e-9) return { x: 0, y: 1, z: 0 };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function quatNormalize(q) {
  const l = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  if (l < 1e-9) return { x: 0, y: 0, z: 0, w: 1 };
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}

// 最短弧旋转四元数：把单位向量 from 转到 to
export function quatFromUnitVectors(from, to) {
  let r = dot(from, to) + 1;
  let q;
  if (r < 1e-6) {
    r = 0;
    if (Math.abs(from.x) > Math.abs(from.z)) {
      q = { x: -from.y, y: from.x, z: 0, w: r };
    } else {
      q = { x: 0, y: -from.z, z: from.y, w: r };
    }
  } else {
    q = {
      x: from.y * to.z - from.z * to.y,
      y: from.z * to.x - from.x * to.z,
      z: from.x * to.y - from.y * to.x,
      w: r,
    };
  }
  return quatNormalize(q);
}

// 四元数乘法（a 后乘 b）
export function quatMultiply(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function quatConjugate(q) {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

// 用单位四元数旋转向量
export function quatApply(q, v) {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + q.y * tz - q.z * ty,
    y: v.y + q.w * ty + q.z * tx - q.x * tz,
    z: v.z + q.w * tz + q.x * ty - q.y * tx,
  };
}

const IDENTITY_QUAT = { x: 0, y: 0, z: 0, w: 1 };

// 从 33 点世界坐标推导合成参考点。低置信度点不参与计算；
// 上半身模式看不到髋部时，用肩宽和躯干长度构造稳定的虚拟髋部，避免下肢污染上半身。
export function derivePoints(points, opts = {}) {
  const minVisibility = opts.minVisibility ?? MIN_POINT_VISIBILITY;
  const usable = (index) => {
    const point = points[index];
    return isUsablePoint(point, minVisibility) ? point : null;
  };

  const leftShoulder = usable(JOINT.LEFT_SHOULDER);
  const rightShoulder = usable(JOINT.RIGHT_SHOULDER);
  const leftHip = usable(JOINT.LEFT_HIP);
  const rightHip = usable(JOINT.RIGHT_HIP);
  const leftEar = usable(JOINT.LEFT_EAR);
  const rightEar = usable(JOINT.RIGHT_EAR);
  const nose = usable(JOINT.NOSE);
  const shoulderMid = safeMid(leftShoulder, rightShoulder) || { x: 0, y: 0.72, z: 0 };

  let hipMid = safeMid(leftHip, rightHip);
  if (!hipMid) {
    const shoulderWidth = leftShoulder && rightShoulder
      ? horizontalDistance(leftShoulder, rightShoulder)
      : 0.64;
    const torsoLength = Math.min(1.12, Math.max(0.72, shoulderWidth * 1.45));
    hipMid = { x: shoulderMid.x, y: shoulderMid.y - torsoLength, z: shoulderMid.z };
  }

  let head = safeMid(leftEar, rightEar);
  if (!head && nose) head = add(nose, { x: 0, y: 0.18, z: -0.02 });
  if (!head) head = add(shoulderMid, { x: 0, y: 0.58, z: 0 });

  const handTip = (wristIndex, fingerIndices) => {
    const wrist = usable(wristIndex);
    if (!wrist) return null;
    const fingers = fingerIndices.map(usable).filter(Boolean);
    if (fingers.length) return average(fingers);
    return add(wrist, { x: 0, y: -0.12, z: 0 });
  };

  return {
    hipMid,
    shoulderMid,
    head,
    nose,
    leftShoulder,
    rightShoulder,
    leftElbow: usable(JOINT.LEFT_ELBOW),
    rightElbow: usable(JOINT.RIGHT_ELBOW),
    leftWrist: usable(JOINT.LEFT_WRIST),
    rightWrist: usable(JOINT.RIGHT_WRIST),
    handTipL: handTip(JOINT.LEFT_WRIST, [JOINT.LEFT_PINKY, JOINT.LEFT_INDEX, JOINT.LEFT_THUMB]),
    handTipR: handTip(JOINT.RIGHT_WRIST, [JOINT.RIGHT_PINKY, JOINT.RIGHT_INDEX, JOINT.RIGHT_THUMB]),
    footL: usable(JOINT.LEFT_FOOT),
    footR: usable(JOINT.RIGHT_FOOT),
    headTop: add(head, { x: 0, y: 0.2, z: 0 }),
    headTopUp: add(head, { x: 0, y: 0.42, z: 0 }),
  };
}

// glTF/Blender 骨骼映射表（顺序 = 父先子后）。ref 可以是 33 点下标或派生点名字。
export const GLTF_RIG_DEFS = [
  { name: "hips", parent: null, head: "hipMid", tail: "shoulderMid" },
  { name: "spine", parent: "hips", head: "shoulderMid", tail: "head" },
  { name: "neck", parent: "spine", head: "head", tail: "headTop" },
  { name: "head", parent: "neck", head: "headTop", tail: "headTopUp" },
  { name: "shoulder_l", parent: "spine", head: JOINT.LEFT_SHOULDER, tail: JOINT.LEFT_ELBOW },
  { name: "elbow_l", parent: "shoulder_l", head: JOINT.LEFT_ELBOW, tail: JOINT.LEFT_WRIST },
  { name: "wrist_l", parent: "elbow_l", head: JOINT.LEFT_WRIST, tail: "handTipL" },
  { name: "hand_l", parent: "wrist_l", head: "handTipL", tail: null },
  { name: "shoulder_r", parent: "spine", head: JOINT.RIGHT_SHOULDER, tail: JOINT.RIGHT_ELBOW },
  { name: "elbow_r", parent: "shoulder_r", head: JOINT.RIGHT_ELBOW, tail: JOINT.RIGHT_WRIST },
  { name: "wrist_r", parent: "elbow_r", head: JOINT.RIGHT_WRIST, tail: "handTipR" },
  { name: "hand_r", parent: "wrist_r", head: "handTipR", tail: null },
  { name: "hip_l", parent: "hips", head: JOINT.LEFT_HIP, tail: JOINT.LEFT_KNEE },
  { name: "knee_l", parent: "hip_l", head: JOINT.LEFT_KNEE, tail: JOINT.LEFT_ANKLE },
  { name: "ankle_l", parent: "knee_l", head: JOINT.LEFT_ANKLE, tail: JOINT.LEFT_FOOT },
  { name: "foot_l", parent: "ankle_l", head: JOINT.LEFT_FOOT, tail: null },
  { name: "hip_r", parent: "hips", head: JOINT.RIGHT_HIP, tail: JOINT.RIGHT_KNEE },
  { name: "knee_r", parent: "hip_r", head: JOINT.RIGHT_KNEE, tail: JOINT.RIGHT_ANKLE },
  { name: "ankle_r", parent: "knee_r", head: JOINT.RIGHT_ANKLE, tail: JOINT.RIGHT_FOOT },
  { name: "foot_r", parent: "ankle_r", head: JOINT.RIGHT_FOOT, tail: null },
];

function resolveRef(ref, points, derived, minVisibility = MIN_POINT_VISIBILITY) {
  if (typeof ref === "number") {
    const point = points[ref] || null;
    return isUsablePoint(point, minVisibility) ? point : null;
  }
  if (typeof ref === "string") return derived[ref] || null;
  return null;
}

// 把 33 点世界坐标重定向到骨骼（父先子后顺序处理）。
// bones 每一项：{ name, parent, head, tail, localQuat, worldQuat, position }
// 返回时写入 item.localQuat / item.worldQuat / item.position（position 为父空间局部坐标）。
export function retargetBones(bones, points, derived = null, opts = {}) {
  const d = derived || derivePoints(points, opts);
  const upperBodyOnly = Boolean(opts.upperBodyOnly);
  const minVisibility = opts.minVisibility ?? MIN_POINT_VISIBILITY;
  for (const item of bones) {
    const parentWorldQuat = item.parent ? item.parent.worldQuat : IDENTITY_QUAT;
    const parentWorldPos = item.parent ? item.parent.worldPos : { x: 0, y: 0, z: 0 };
    if (upperBodyOnly && LOWER_BONE_NAMES.has(item.name)) {
      if (item.restPosition && item.restQuaternion) {
        item.position = {
          x: item.restPosition.x,
          y: item.restPosition.y,
          z: item.restPosition.z,
        };
        item.localQuat = {
          x: item.restQuaternion.x,
          y: item.restQuaternion.y,
          z: item.restQuaternion.z,
          w: item.restQuaternion.w,
        };
        item.worldQuat = quatMultiply(parentWorldQuat, item.localQuat);
      }
      continue;
    }
    const head = resolveRef(item.head, points, d, minVisibility);
    const tail = resolveRef(item.tail, points, d, minVisibility);
    let worldDir = null;
    if (head && tail) {
      const diff = sub(tail, head);
      if (lengthSq(diff) > 1e-8) worldDir = normalize(diff);
    }
    if (head && (!item.parent || item.parent.worldPos)) {
      item.worldPos = { ...head };
      item.position = item.parent
        ? quatApply(quatConjugate(parentWorldQuat), sub(head, parentWorldPos))
        : { ...head };
    }
    if (worldDir) {
      const localDir = quatApply(quatConjugate(parentWorldQuat), worldDir);
      const localQuat = quatFromUnitVectors(UP, localDir);
      item.localQuat = localQuat;
    }
    item.worldQuat = quatMultiply(parentWorldQuat, item.localQuat || IDENTITY_QUAT);
  }
  return bones;
}

// 上半身拍摄提示：只要求头部和肩至少可用，手臂可用性单独反馈，不阻断画面。
export function assessUpperBody(landmarks, minVisibility = MIN_POINT_VISIBILITY) {
  const usable = (index) => isUsablePoint(landmarks?.[index], minVisibility);
  const head = usable(JOINT.NOSE) || usable(JOINT.LEFT_EAR) || usable(JOINT.RIGHT_EAR);
  const leftShoulder = usable(JOINT.LEFT_SHOULDER);
  const rightShoulder = usable(JOINT.RIGHT_SHOULDER);
  const shoulders = leftShoulder || rightShoulder;
  const leftArm = leftShoulder && usable(JOINT.LEFT_ELBOW) && usable(JOINT.LEFT_WRIST);
  const rightArm = rightShoulder && usable(JOINT.RIGHT_ELBOW) && usable(JOINT.RIGHT_WRIST);
  const missing = [];
  if (!head) missing.push("头部");
  if (!shoulders) missing.push("肩膀");
  if (!leftArm && !rightArm) missing.push("手臂");
  return {
    ready: head && shoulders,
    head,
    shoulders,
    leftArm,
    rightArm,
    missing,
  };
}

// 由骨骼树重建各骨骼世界位置（用于测试/校验）
export function boneWorldPositions(bones) {
  const world = new Map();
  for (const item of bones) {
    world.set(item.name, item.worldPos || { x: 0, y: 0, z: 0 });
  }
  return world;
}

// 演示用自然站立 33 点（归一化坐标，y 向下）
export const DEMO_POSE = [
  [0.5, 0.18], [0.48, 0.14], [0.47, 0.13], [0.46, 0.14],
  [0.52, 0.14], [0.53, 0.13], [0.54, 0.14],
  [0.44, 0.16], [0.56, 0.16],
  [0.48, 0.21], [0.52, 0.21],
  [0.42, 0.32], [0.58, 0.32],
  [0.36, 0.42], [0.64, 0.42],
  [0.33, 0.52], [0.67, 0.52],
  [0.32, 0.53], [0.68, 0.53], [0.31, 0.52], [0.69, 0.52], [0.33, 0.51], [0.67, 0.51],
  [0.45, 0.56], [0.55, 0.56],
  [0.45, 0.72], [0.55, 0.72],
  [0.46, 0.9], [0.54, 0.9],
  [0.46, 0.94], [0.54, 0.94],
  [0.47, 0.97], [0.53, 0.97],
];

// 演示“跳舞”动作：随时间变化的 33 点关键点
export function demoDanceLandmarks(timeMs = 0) {
  const t = timeMs / 1000;
  const lm = DEMO_POSE.map(([x, y]) => ({ x, y, z: 0, visibility: 1 }));
  // 双臂摆动
  const swing = Math.sin(t * 2.2) * 0.05;
  const armLift = Math.sin(t * 2.2 + Math.PI / 2) * 0.02;
  lm[13].x += swing;
  lm[13].y -= armLift;
  lm[15].x += swing * 1.5;
  lm[15].y -= armLift * 1.4;
  for (const i of [17, 19, 21]) {
    lm[i].x += swing * 1.5;
    lm[i].y -= armLift * 1.4;
  }
  lm[14].x -= swing;
  lm[14].y -= armLift;
  lm[16].x -= swing * 1.5;
  lm[16].y -= armLift * 1.4;
  for (const i of [18, 20, 22]) {
    lm[i].x -= swing * 1.5;
    lm[i].y -= armLift * 1.4;
  }
  // 左右腿交替抬起（原地踏步）
  const phase = Math.sin(t * 1.6);
  if (phase > 0) {
    const lift = phase * 0.18;
    lm[25].x += 0.02;
    lm[25].y -= lift;
    lm[25].z = -0.05;
    lm[27].x += 0.06;
    lm[27].y -= lift * 1.35;
    lm[29].x += 0.05;
    lm[29].y -= lift * 1.25;
    lm[31].x += 0.05;
    lm[31].y -= lift * 1.15;
    lm[23].y -= lift * 0.25;
    lm[24].y -= lift * 0.25;
  } else {
    const lift = -phase * 0.18;
    lm[26].x -= 0.02;
    lm[26].y -= lift;
    lm[26].z = -0.05;
    lm[28].x -= 0.06;
    lm[28].y -= lift * 1.35;
    lm[30].x -= 0.05;
    lm[30].y -= lift * 1.25;
    lm[32].x -= 0.05;
    lm[32].y -= lift * 1.15;
    lm[23].y -= lift * 0.25;
    lm[24].y -= lift * 0.25;
  }
  // 轻微上下起伏（模拟跳动）
  const hop = Math.max(0, Math.sin(t * 1.6 + Math.PI / 2));
  const jump = hop * hop * 0.08;
  for (const p of lm) p.y -= jump;
  // 轻微头部左右摆动
  const tilt = Math.sin(t * 1.1) * 0.008;
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8]) lm[i].x += tilt;
  return lm;
}
