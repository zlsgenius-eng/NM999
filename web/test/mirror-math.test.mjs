import assert from "node:assert/strict";
import test from "node:test";

import {
  GLTF_RIG_DEFS,
  JOINT,
  boneWorldPositions,
  demoDanceLandmarks,
  derivePoints,
  landmarksToWorld,
  smoothWorldPoints,
  quatApply,
  quatConjugate,
  quatFromUnitVectors,
  quatMultiply,
  retargetBones,
} from "../mirror-math.js";

const STANDING = [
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
].map(([x, y]) => ({ x, y, z: 0, visibility: 0.95 }));

function makeBones() {
  const byName = {};
  const bones = GLTF_RIG_DEFS.map((def) => {
    const item = {
      ...def,
      localQuat: { x: 0, y: 0, z: 0, w: 1 },
      worldQuat: { x: 0, y: 0, z: 0, w: 1 },
      position: { x: 0, y: 0, z: 0 },
    };
    byName[def.name] = item;
    return item;
  });
  for (const item of bones) {
    item.parent = item.parent ? byName[item.parent] : null;
  }
  return bones;
}

test("landmarksToWorld mirrors x, flips y, and applies scale", () => {
  const pts = landmarksToWorld(STANDING, { scale: 4, useDepth: false });
  assert.equal(pts.length, 33);
  // 左侧肩（MediaPipe x=0.42，未镜像前偏左）镜像后应到右侧世界 +X
  assert.ok(pts[JOINT.LEFT_SHOULDER].x > 0);
  assert.ok(pts[JOINT.RIGHT_SHOULDER].x < 0);
  // y 向上：头在上为正
  assert.ok(pts[JOINT.NOSE].y > pts[JOINT.LEFT_ANKLE].y);
  // 高度范围合理：头顶约 1.28，脚踝约 -1.6
  assert.ok(Math.abs(pts[JOINT.NOSE].y - 1.28) < 1e-6);
  assert.ok(Math.abs(pts[JOINT.LEFT_ANKLE].y + 1.6) < 1e-6);
  // 关闭镜像后左右反转
  const unmirrored = landmarksToWorld(STANDING, { scale: 4, mirror: false, useDepth: false });
  assert.ok(unmirrored[JOINT.LEFT_SHOULDER].x < 0);
});

test("landmarksToWorld depth toggle uses z only when enabled", () => {
  const flat = landmarksToWorld(STANDING, { scale: 4, useDepth: false });
  const deep = landmarksToWorld(STANDING, { scale: 4, useDepth: true });
  assert.ok(flat.every((p) => p.z === 0));
  assert.ok(deep.every((p) => Math.abs(p.z) <= 4 * 0.9));
});

test("smoothWorldPoints eases toward targets with frame-rate independent damping", () => {
  const target = [{ x: 1, y: 2, z: 0.5, visibility: 1 }];
  const initial = [{ x: 0, y: 2, z: 0.5, visibility: 1 }];
  const first = smoothWorldPoints(initial, target, 1 / 60);
  assert.ok(first[0].x > 0 && first[0].x < 1);

  const next = smoothWorldPoints(first, target, 1 / 60);
  assert.ok(next[0].x > first[0].x);
  assert.ok(next[0].x < target[0].x);

  const at120Hz = smoothWorldPoints(first, target, 1 / 120);
  const twoHalfFrames = smoothWorldPoints(
    smoothWorldPoints(first, target, 1 / 120),
    target,
    1 / 120,
  );
  assert.ok(Math.abs(twoHalfFrames[0].x - next[0].x) < 1e-9);
  assert.ok(at120Hz[0].x < next[0].x);
});

test("smoothWorldPoints preserves missing position without marking it visible", () => {
  const previous = [{ x: 0.4, y: 0.8, z: 0.1, visibility: 1 }];
  const smoothed = smoothWorldPoints(previous, [null], 1 / 60);
  assert.equal(smoothed[0].x, 0.4);
  assert.equal(smoothed[0].visibility, 0);

  const lowVisibility = smoothWorldPoints(previous, [{ x: 0.9, y: 0.9, visibility: 0.2 }], 1 / 60);
  assert.equal(lowVisibility[0].x, 0.4);
  assert.equal(lowVisibility[0].visibility, 0.2);
});

test("smoothWorldPoints snaps after tracking loss or an implausible jump", () => {
  const previous = [{ x: 0, y: 0, z: 0, visibility: 1 }];
  const snapped = smoothWorldPoints(previous, [{ x: 2, y: 0, z: 0, visibility: 1 }], 1 / 60);
  assert.equal(snapped[0].x, 2);
});

test("quaternion helpers rotate vectors consistently", () => {
  const q = quatFromUnitVectors({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 });
  const out = quatApply(q, { x: 0, y: 1, z: 0 });
  assert.ok(Math.abs(out.x - 1) < 1e-6);
  assert.ok(Math.abs(out.y) < 1e-6);
  // 逆旋转回来
  const back = quatApply(quatConjugate(q), out);
  assert.ok(Math.abs(back.y - 1) < 1e-6);
  // 组合旋转等价于直接旋转
  const q2 = quatFromUnitVectors({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  const combined = quatApply(quatMultiply(q2, q), { x: 0, y: 1, z: 0 });
  assert.ok(Math.abs(combined.z - 1) < 1e-6);
});

test("retargetBones places every joint at the landmark-derived target", () => {
  const bones = makeBones();
  const points = landmarksToWorld(STANDING, { scale: 4, useDepth: false });
  const derived = derivePoints(points);
  retargetBones(bones, points, derived);

  const world = boneWorldPositions(bones);
  // 髋部根节点应位于两髋中点
  assert.ok(Math.abs(world.get("hips").x) < 1e-9);
  assert.ok(Math.abs(world.get("hips").y - derived.hipMid.y) < 1e-6);
  // 脊柱应在两肩中点
  assert.ok(Math.abs(world.get("spine").x - derived.shoulderMid.x) < 1e-6);
  assert.ok(Math.abs(world.get("spine").y - derived.shoulderMid.y) < 1e-6);
  // 左手腕应与关键点重合
  assert.ok(Math.abs(world.get("wrist_l").x - points[JOINT.LEFT_WRIST].x) < 1e-6);
  assert.ok(Math.abs(world.get("wrist_l").y - points[JOINT.LEFT_WRIST].y) < 1e-6);
  // 所有四元数均为单位长度
  for (const item of bones) {
    const q = item.localQuat;
    const len = Math.sqrt(q.x ** 2 + q.y ** 2 + q.z ** 2 + q.w ** 2);
    assert.ok(Math.abs(len - 1) < 1e-6);
  }
});

test("demo dance landmarks stay in normalized image bounds", () => {
  for (let t = 0; t < 4000; t += 400) {
    const lm = demoDanceLandmarks(t);
    assert.equal(lm.length, 33);
    for (const p of lm) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
      assert.ok(p.x >= -0.1 && p.x <= 1.1, `x out of bounds at t=${t}: ${p.x}`);
      assert.ok(p.y >= -0.1 && p.y <= 1.1, `y out of bounds at t=${t}: ${p.y}`);
    }
  }
});
