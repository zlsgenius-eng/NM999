import assert from "node:assert/strict";
import test from "node:test";

import {
  COCO17_POINTS,
  buildDemoKeypoints,
  calculateEarShoulderAngle,
  calculateLivePostureMetrics,
  evaluatePose,
  formatSeconds,
  mapMediaPipeToCoco,
  movementDelta,
  normalizeAngleDelta,
} from "../core.js";

const REQUIRED = {
  7: [0.45, 0.12],
  8: [0.55, 0.12],
  11: [0.38, 0.3],
  12: [0.62, 0.3],
  23: [0.44, 0.55],
  24: [0.56, 0.55],
  25: [0.44, 0.72],
  26: [0.56, 0.72],
  27: [0.44, 0.92],
  28: [0.56, 0.92],
};

function landmarks() {
  return Array.from({ length: 33 }, (_, index) => {
    const [x, y] = REQUIRED[index] || [0.5, 0.5];
    return { x, y, visibility: 0.95 };
  });
}

test("MediaPipe 33-point landmarks map to the COCO-17 contract", () => {
  const result = mapMediaPipeToCoco(landmarks(), 720, 1280);
  assert.equal(result.length, 17);
  assert.deepEqual(result.map((point) => point.name), COCO17_POINTS.map(([name]) => name));
  assert.deepEqual(result[5], { name: "left_shoulder", x: 273.6, y: 384, confidence: 0.95 });
});

test("a complete centered body passes the client quality checks", () => {
  const pose = evaluatePose(landmarks());
  assert.equal(pose.ready, true);
  assert.deepEqual(pose.missing, []);
  assert.equal(Math.round(pose.heightRatio * 100), 80);
});

test("occluded required landmarks are rejected instead of being scored as zero", () => {
  const points = landmarks();
  points[27] = { x: 0.44, y: 0.92, visibility: 0.2 };
  const pose = evaluatePose(points);
  assert.equal(pose.ready, false);
  assert.deepEqual(pose.missing, ["left_ankle"]);
});

test("angle and movement helpers behave at boundaries", () => {
  assert.equal(Math.round(calculateEarShoulderAngle({ x: 0.4, y: 0.2 }, { x: 0.5, y: 0.3 })), 45);
  assert.equal(normalizeAngleDelta(359), -1);
  assert.equal(movementDelta(landmarks(), landmarks()), 0);
  assert.equal(formatSeconds(90), "01:30");
});

test("demo fixture has the full front-view keypoint set", () => {
  const points = buildDemoKeypoints(720, 1280, 20);
  assert.equal(points.length, 17);
  assert.ok(points.every((point) => point.confidence === 0.95));
  assert.notEqual(
    points.find((point) => point.name === "left_shoulder").y,
    points.find((point) => point.name === "right_shoulder").y,
  );
});

test("live metric overview computes all five front-view angles from landmarks", () => {
  const neutral = calculateLivePostureMetrics(landmarks());
  assert.ok(Object.values(neutral).every((value) => Math.abs(value) < 0.0001));

  const shifted = landmarks();
  shifted[12] = { x: 0.62, y: 0.34, visibility: 0.95 };
  const result = calculateLivePostureMetrics(shifted);
  assert.ok(result.shoulder > 3);
  assert.ok(Number.isFinite(result.head));
  assert.ok(Number.isFinite(result.knee));
});

test("live metric overview omits a metric when its evidence points are hidden", () => {
  const points = landmarks();
  points[27] = { x: 0.44, y: 0.92, visibility: 0.2 };
  const result = calculateLivePostureMetrics(points);
  assert.equal(result.knee, null);
  assert.ok(Number.isFinite(result.shoulder));
});
