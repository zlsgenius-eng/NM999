import assert from "node:assert/strict";
import test from "node:test";

import {
  GLTF_RIG_DEFS,
  JOINT,
  assessUpperBody,
  boneWorldPositions,
  derivePoints,
  landmarksToWorld,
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
  const bones = GLTF_RIG_DEFS.map((def) => ({
    ...def,
    parentName: def.parent,
    localQuat: { x: 0, y: 0, z: 0, w: 1 },
    worldQuat: { x: 0, y: 0, z: 0, w: 1 },
    position: { x: 0, y: 0, z: 0 },
  }));
  for (const item of bones) byName[item.name] = item;
  for (const item of bones) item.parent = item.parentName ? byName[item.parentName] : null;
  return bones;
}

test("上半身模式不要求髋、膝、踝入镜，且手臂仍跟随", () => {
  const landmarks = STANDING.map((point) => ({ ...point }));
  for (let index = 23; index <= 32; index += 1) {
    landmarks[index].visibility = 0;
    landmarks[index].x = 0.5;
    landmarks[index].y = 1.2;
  }
  const assessment = assessUpperBody(landmarks);
  assert.equal(assessment.ready, true);
  assert.equal(assessment.leftArm, true);
  assert.deepEqual(assessment.missing, []);

  const points = landmarksToWorld(landmarks, { scale: 4, useDepth: false });
  const derived = derivePoints(points);
  assert.ok(Number.isFinite(derived.hipMid.y));
  assert.ok(derived.hipMid.y < derived.shoulderMid.y);

  const bones = makeBones();
  retargetBones(bones, points, derived, { upperBodyOnly: true });
  const world = boneWorldPositions(bones);
  assert.ok(Math.abs(world.get("wrist_l").x - points[JOINT.LEFT_WRIST].x) < 1e-6);
  assert.ok(Math.abs(world.get("wrist_r").y - points[JOINT.RIGHT_WRIST].y) < 1e-6);
  for (const item of bones) {
    for (const value of [item.position.x, item.position.y, item.position.z, item.localQuat.w]) {
      assert.ok(Number.isFinite(value), `${item.name} 不应产生 NaN`);
    }
  }
});

test("单侧手臂被遮挡时保留有效肩部与头部，不把遮挡坐标当成真实位置", () => {
  const landmarks = STANDING.map((point) => ({ ...point }));
  landmarks[JOINT.LEFT_ELBOW].visibility = 0.1;
  landmarks[JOINT.LEFT_WRIST].visibility = 0.1;
  landmarks[JOINT.NOSE].visibility = 0.9;
  const points = landmarksToWorld(landmarks, { scale: 4, useDepth: false });
  const derived = derivePoints(points);
  assert.equal(derived.leftElbow, null);
  assert.equal(derived.leftWrist, null);
  assert.ok(derived.head);
  const bones = makeBones();
  retargetBones(bones, points, derived, { upperBodyOnly: true });
  assert.ok(Number.isFinite(bones.find((item) => item.name === "shoulder_l").worldQuat.w));
});
