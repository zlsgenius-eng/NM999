import assert from "node:assert/strict";
import test from "node:test";

import {
  EXPRESSION_KEYS,
  normalizeExpressionCategories,
  smoothExpressionWeights,
} from "../mirror-face.js";

test("MediaPipe blendshape categories map to the six expression channels", () => {
  const categories = EXPRESSION_KEYS.map((categoryName, index) => ({
    categoryName,
    score: (index + 1) / 10,
  }));
  const weights = normalizeExpressionCategories(categories);
  assert.equal(weights.eyeBlinkLeft, 0.1);
  assert.equal(weights.jawOpen, 0.3);
  assert.equal(weights.mouthSmileRight, 0.5);
  assert.equal(weights.browInnerUp, 0.6);
});

test("expression aliases and missing categories are handled safely", () => {
  const weights = normalizeExpressionCategories([
    { categoryName: "mouthOpen", score: 0.82 },
    { categoryName: "eyeBlink_L", score: 0.4 },
    { categoryName: "unrelated", score: 1 },
  ]);
  assert.equal(weights.jawOpen, 0.82);
  assert.equal(weights.eyeBlinkLeft, 0.4);
  assert.equal(weights.eyeBlinkRight, 0);
  assert.equal(weights.mouthSmileLeft, 0);
});

test("expression smoothing eases toward target and decays to zero", () => {
  const initial = Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0]));
  const next = smoothExpressionWeights(initial, { jawOpen: 1 }, 0.5);
  assert.equal(next.jawOpen, 0.5);
  const released = smoothExpressionWeights(next, {}, 0.5);
  assert.equal(released.jawOpen, 0.25);
});

test("expression smoothing keeps the same response time at 60 and 120 Hz", () => {
  const initial = Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0]));
  const at60 = smoothExpressionWeights(initial, { jawOpen: 1 }, 0.38, 1 / 60);
  const at120Twice = smoothExpressionWeights(
    smoothExpressionWeights(initial, { jawOpen: 1 }, 0.38, 1 / 120),
    { jawOpen: 1 },
    0.38,
    1 / 120,
  );
  assert.ok(Math.abs(at60.jawOpen - at120Twice.jawOpen) < 1e-9);
});
