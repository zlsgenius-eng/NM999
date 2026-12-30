// 3D 动作镜像：摄像头实时捕捉人体动作，驱动 3D 人物同步运动。
// 两种模式：
//   1. 简易人偶（默认，无需外部模型，打开即用）
//   2. Blender 模型（加载 .glb，按骨骼名映射驱动）
// MediaPipe 模型与 Three.js 全部随项目本地提供，不依赖 Google CDN。

import * as THREE from "three";
import { GLTFLoader } from "./vendor/three/GLTFLoader.js";
import {
  GLTF_RIG_DEFS,
  JOINT,
  LOWER_BONE_NAMES,
  assessUpperBody,
  demoDanceLandmarks,
  derivePoints,
  isUsablePoint,
  landmarksToWorld,
  retargetBones,
  smoothWorldPoints,
} from "./mirror-math.js?v=20261230b";
import {
  amplifyExpressionWeights,
  EXPRESSION_KEYS,
  faceDetectionIntervalMs,
  hasVisibleExpression,
  normalizeExpressionCategories,
  smoothExpressionWeights,
} from "./mirror-face.js?v=20261230b";

const VISION_URL = new URL("./vendor/mediapipe/vision_bundle.mjs", import.meta.url).href;
const WASM_URL = new URL("./vendor/mediapipe/wasm", import.meta.url).href;
const MODEL_URL = new URL("./vendor/models/pose_landmarker_lite.task", import.meta.url).href;
const FACE_MODEL_URL = new URL("./vendor/models/face_landmarker.task", import.meta.url).href;
const BUILTIN_CHARACTERS = {
  boy: {
    label: "男孩·彩色运动装",
    url: new URL("./vendor/models/character_boy.glb?v=20261230b", import.meta.url).href,
  },
  girl: {
    label: "女孩·彩色卡通装",
    url: new URL("./vendor/models/character_girl.glb?v=20261230b", import.meta.url).href,
  },
  mint: {
    label: "薄荷卡通小人",
    url: new URL("./vendor/models/character_mint.glb?v=20261230b", import.meta.url).href,
  },
  cat: {
    label: "橘猫卡通人物",
    url: new URL("./vendor/models/character_cat.glb?v=20261230b", import.meta.url).href,
  },
  robot: {
    label: "机器人",
    url: new URL("./vendor/models/character_robot.glb?v=20261230b", import.meta.url).href,
  },
  align: {
    label: "经典方块人物",
    url: new URL("./vendor/models/align_character.glb?v=20261230b", import.meta.url).href,
  },
};

const UP = new THREE.Vector3(0, 1, 0);
const CAMERA_DISTANCE_DEFAULT = 5.6;
const CAMERA_DISTANCE_MIN = 5.0;
const CAMERA_DISTANCE_MAX = 7.2;
const CAMERA_TARGET_Y = 0.06;
const CAMERA_UPPER_TARGET_Y = 0.88;
const CAMERA_UPPER_DISTANCE_FACTOR = 0.64;
const CAMERA_ZOOM_STORAGE_KEY = "align.mirror.cameraDistance.v1";
const TRACKING_MODE_STORAGE_KEY = "align.mirror.trackingMode.v1";
const PERFORMANCE_STORAGE_KEY = "align.mirror.performanceMode.v1";

// 简易人偶的“骨骼段”：a/b 是 MediaPipe 下标或派生点名字
const SEGMENTS = [
  { key: "pelvis", a: JOINT.LEFT_HIP, b: JOINT.RIGHT_HIP, radius: 0.08, color: "#19483d" },
  { key: "torso", a: "hipMid", b: "shoulderMid", radius: 0.16, color: "#2f6e5b" },
  { key: "neck", a: "shoulderMid", b: "head", radius: 0.06, color: "#2f6e5b" },
  { key: "clavicle", a: JOINT.LEFT_SHOULDER, b: JOINT.RIGHT_SHOULDER, radius: 0.05, color: "#19483d" },
  { key: "upperL", a: JOINT.LEFT_SHOULDER, b: JOINT.LEFT_ELBOW, radius: 0.075, color: "#8fdfbd" },
  { key: "foreL", a: JOINT.LEFT_ELBOW, b: JOINT.LEFT_WRIST, radius: 0.06, color: "#8fdfbd" },
  { key: "handL", a: JOINT.LEFT_WRIST, b: "handTipL", radius: 0.05, color: "#f0d9b8" },
  { key: "upperR", a: JOINT.RIGHT_SHOULDER, b: JOINT.RIGHT_ELBOW, radius: 0.075, color: "#8fdfbd" },
  { key: "foreR", a: JOINT.RIGHT_ELBOW, b: JOINT.RIGHT_WRIST, radius: 0.06, color: "#8fdfbd" },
  { key: "handR", a: JOINT.RIGHT_WRIST, b: "handTipR", radius: 0.05, color: "#f0d9b8" },
  { key: "thighL", a: JOINT.LEFT_HIP, b: JOINT.LEFT_KNEE, radius: 0.105, color: "#3a7d68" },
  { key: "shinL", a: JOINT.LEFT_KNEE, b: JOINT.LEFT_ANKLE, radius: 0.085, color: "#3a7d68" },
  { key: "footL", a: JOINT.LEFT_ANKLE, b: JOINT.LEFT_FOOT, radius: 0.05, color: "#f0d9b8" },
  { key: "thighR", a: JOINT.RIGHT_HIP, b: JOINT.RIGHT_KNEE, radius: 0.105, color: "#3a7d68" },
  { key: "shinR", a: JOINT.RIGHT_KNEE, b: JOINT.RIGHT_ANKLE, radius: 0.085, color: "#3a7d68" },
  { key: "footR", a: JOINT.RIGHT_ANKLE, b: JOINT.RIGHT_FOOT, radius: 0.05, color: "#f0d9b8" },
];

// 关节小球
const JOINTS = [
  { key: "hipMid", ref: "hipMid", radius: 0.09 },
  { key: "shoulderMid", ref: "shoulderMid", radius: 0.08 },
  { key: "head", ref: "head", radius: 0.21 },
  { key: "elbowL", ref: JOINT.LEFT_ELBOW, radius: 0.05 },
  { key: "wristL", ref: JOINT.LEFT_WRIST, radius: 0.045 },
  { key: "elbowR", ref: JOINT.RIGHT_ELBOW, radius: 0.05 },
  { key: "wristR", ref: JOINT.RIGHT_WRIST, radius: 0.045 },
  { key: "kneeL", ref: JOINT.LEFT_KNEE, radius: 0.06 },
  { key: "ankleL", ref: JOINT.LEFT_ANKLE, radius: 0.05 },
  { key: "kneeR", ref: JOINT.RIGHT_KNEE, radius: 0.06 },
  { key: "ankleR", ref: JOINT.RIGHT_ANKLE, radius: 0.05 },
];

const state = {
  active: false,
  capturing: false,
  demo: false,
  detecting: false,
  visionModule: null,
  vision: null,
  visionPromise: null,
  landmarker: null,
  landmarkerPromise: null,
  faceLandmarker: null,
  faceLandmarkerPromise: null,
  faceEnabled: true,
  video: null,
  stream: null,
  latestLandmarks: null,
  displayPoints: null,
  latestFaceTargets: null,
  lastFaceResultAt: 0,
  lastFaceCategoryCount: 0,
  faceStatus: "idle",
  faceDelegate: "",
  faceRecoveryAttempted: false,
  lastFaceError: "",
  expressionSmoothedWeights: Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0])),
  expressionWeights: Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0])),
  expressionTargets: [],
  puppetFace: null,
  faceFrame: 0,
  faceErrorCount: 0,
  performanceMode: true,
  poseDetecting: false,
  faceDetecting: false,
  detectionSession: 0,
  poseFrameHandle: null,
  faceTimer: null,
  lastPoseVideoTime: -1,
  lastFaceVideoTime: -1,
  lastPoseTimestamp: 0,
  lastFaceTimestamp: 0,
  lastFaceStartedAt: 0,
  lastFrameAt: 0,
  poseSamples: [],
  faceSamples: [],
  poseInferenceMs: 0,
  faceInferenceMs: 0,
  poseFps: 0,
  faceFps: 0,
  renderer: null,
  scene: null,
  camera: null,
  puppet: null,
  puppetSegments: [],
  puppetJoints: [],
  gltfGroup: null,
  gltfBones: null,
  rigMode: "puppet",
  renderRaf: null,
  detectTimer: null,
  fpsSamples: [],
  lastFpsAt: 0,
  worldOpts: { scale: 4, useDepth: true, mirror: true },
  modelStatus: "idle",
  currentCharacter: "boy",
  customFile: null,
  modelLoadId: 0,
  focusMode: false,
  cameraDistance: CAMERA_DISTANCE_DEFAULT,
  trackingMode: "upper",
  lastGuidanceKey: "",
  lastExpressionHintAt: 0,
  lastExpressionMeterAt: 0,
  expressionMeterEls: null,
};

function resolveRef(ref, points, derived) {
  if (typeof ref === "number") {
    const point = points[ref] || null;
    return isUsablePoint(point) ? point : null;
  }
  if (typeof ref === "string") return derived[ref] || null;
  return null;
}

function makeCapsule(radius, color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05 });
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, 1, 6, 10), material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function makeSphere(radius, color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05 });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), material);
  return mesh;
}

function buildPuppet() {
  const group = new THREE.Group();
  const segments = SEGMENTS.map((def) => ({
    def,
    mesh: makeCapsule(def.radius, def.color),
  }));
  for (const seg of segments) group.add(seg.mesh);
  const joints = JOINTS.map((def) => ({
    def,
    mesh: makeSphere(def.radius, "#baf3d6"),
  }));
  for (const joint of joints) group.add(joint.mesh);

  // 简易人偶也有一套基础表情；GLB 模型则使用 Blender/ARKit Morph Targets。
  const head = joints.find((joint) => joint.def.ref === "head");
  if (head) {
    const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x173f35, roughness: 0.55 });
    const mouthMaterial = new THREE.MeshStandardMaterial({ color: 0x7a352d, roughness: 0.65 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8), eyeMaterial);
    const eyeR = eyeL.clone();
    eyeL.position.set(-0.073, 0.045, 0.194);
    eyeR.position.set(0.073, 0.045, 0.194);
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 10), mouthMaterial);
    mouth.position.set(0, -0.075, 0.19);
    mouth.scale.set(1.05, 0.24, 0.16);
    head.mesh.add(eyeL, eyeR, mouth);
    state.puppetFace = { eyeL, eyeR, mouth };
  }

  state.puppet = group;
  state.puppetSegments = segments;
  state.puppetJoints = joints;
  state.scene.add(group);
}

function placeSegment(seg, a, b) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) return;
  seg.mesh.position.copy(a).addScaledVector(dir, 0.5);
  seg.mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  seg.mesh.scale.set(1, len, 1);
}

function updatePuppet(points) {
  const derived = derivePoints(points);
  for (const seg of state.puppetSegments) {
    const a = resolveRef(seg.def.a, points, derived);
    const b = resolveRef(seg.def.b, points, derived);
    if (a && b) placeSegment(seg, new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z));
  }
  for (const joint of state.puppetJoints) {
    const p = resolveRef(joint.def.ref, points, derived);
    if (p) joint.mesh.position.set(p.x, p.y, p.z);
  }
}

function applyGltfPose(points) {
  if (!state.gltfBones) return;
  const derived = derivePoints(points);
  retargetBones(state.gltfBones, points, derived, {
    upperBodyOnly: state.trackingMode === "upper",
  });
  for (const item of state.gltfBones) {
    item.bone.quaternion.set(item.localQuat.x, item.localQuat.y, item.localQuat.z, item.localQuat.w);
    item.bone.position.set(item.position.x, item.position.y, item.position.z);
  }
}

function collectExpressionTargets(model) {
  const targets = [];
  model.traverse((object) => {
    if (!object.isMesh || !object.morphTargetDictionary || !object.morphTargetInfluences) return;
    const dictionary = object.morphTargetDictionary;
    const normalized = new Map(Object.keys(dictionary).map((name) => [name.toLowerCase(), name]));
    const mapping = {};
    for (const key of EXPRESSION_KEYS) {
      const candidates = [key, key.replace("Left", "_L").replace("Right", "_R")];
      if (key.startsWith("mouthSmile")) candidates.push("mouthSmile", "smile");
      for (const candidate of candidates) {
        const actual = dictionary[candidate] !== undefined
          ? candidate
          : normalized.get(candidate.toLowerCase());
        if (actual !== undefined) {
          mapping[key] = dictionary[actual];
          break;
        }
      }
    }
    if (Object.keys(mapping).length) targets.push({ mesh: object, mapping });
  });
  state.expressionTargets = targets;
}

function applyExpressionWeights() {
  const weights = state.expressionWeights;
  for (const target of state.expressionTargets) {
    const influences = target.mesh.morphTargetInfluences;
    for (const [key, index] of Object.entries(target.mapping)) {
      if (influences[index] !== undefined) influences[index] = weights[key] || 0;
    }
  }
  const face = state.puppetFace;
  if (face) {
    const blinkL = weights.eyeBlinkLeft || 0;
    const blinkR = weights.eyeBlinkRight || 0;
    face.eyeL.scale.y = Math.max(0.08, 1 - blinkL * 0.94);
    face.eyeR.scale.y = Math.max(0.08, 1 - blinkR * 0.94);
    const jaw = weights.jawOpen || 0;
    const smile = Math.max(weights.mouthSmileLeft || 0, weights.mouthSmileRight || 0);
    face.mouth.scale.set(1.05 + smile * 0.65, 0.24 + jaw * 1.6, 0.16);
    face.mouth.position.y = -0.075 - jaw * 0.025;
  }
}

function demoExpressionTargets(now) {
  const t = now / 1000;
  const blinkPhase = t % 3.7;
  const blink = blinkPhase > 3.5 ? Math.sin(((blinkPhase - 3.5) / 0.2) * Math.PI) : 0;
  return {
    eyeBlinkLeft: blink,
    eyeBlinkRight: blink,
    jawOpen: 0.08 + Math.max(0, Math.sin(t * 1.6)) * 0.12,
    mouthSmileLeft: 0.48,
    mouthSmileRight: 0.48,
    browInnerUp: 0,
  };
}

function setExpressionStatus(text, tone = "") {
  const el = document.getElementById("mirrorExpressionStatus");
  if (!el) return;
  el.textContent = text;
  el.dataset.tone = tone;
  const retry = document.getElementById("mirrorFaceRetryButton");
  if (retry) retry.hidden = !(state.faceStatus === "error" && state.faceEnabled);
}

function updateExpressionStatus() {
  if (!state.faceEnabled) {
    setExpressionStatus("表情同步已关闭；身体动作仍会继续");
    return;
  }
  if (state.faceStatus === "error") {
    setExpressionStatus("表情识别加载失败；可点“重试”，身体动作仍可使用", "warn");
    return;
  }
  if (state.faceStatus === "loading" || state.faceLandmarkerPromise) {
    setExpressionStatus("正在加载人脸表情识别，请稍等…");
    return;
  }
  if (!state.faceLandmarker) {
    setExpressionStatus("表情模型尚未就绪；身体动作仍可使用");
    return;
  }
  if (state.demo) {
    setExpressionStatus("正在演示眨眼、微笑和张嘴；点击“用摄像头开始”使用你的表情", "live");
    return;
  }
  if (!state.capturing) {
    setExpressionStatus("表情识别已就绪；开始摄像头后，请把脸完整放入画面");
    return;
  }
  if (!state.latestFaceTargets) {
    const hasRecentResult = state.lastFaceResultAt
      && performance.now() - state.lastFaceResultAt < 2500;
    const fullModeHint = state.trackingMode === "full"
      ? "；全身模式脸较小，可切换到“上半身”提高识别"
      : "";
    setExpressionStatus((hasRecentResult
      ? "暂时没看到人脸，请靠近一些、正对镜头并保持光线均匀"
      : "正在寻找人脸：请靠近一些，把脸完整放入画面，不要被头发或手遮挡") + fullModeHint);
    return;
  }
  if (state.lastFaceCategoryCount === 0) {
    setExpressionStatus("已看到人脸，但暂时没有读到表情数据；请正对镜头");
    return;
  }
  if (hasVisibleExpression(state.expressionWeights)) {
    setExpressionStatus("已捕捉到表情：下面的强度条会随眨眼、微笑和张嘴变化", "live");
  } else {
    setExpressionStatus("已看到人脸：请眨眼、微笑或张嘴，角色会同步", "live");
  }
}

function updateExpressionMeters(now) {
  if (now - state.lastExpressionMeterAt < 100) return;
  state.lastExpressionMeterAt = now;
  if (!state.expressionMeterEls) {
    state.expressionMeterEls = new Map(
      [...document.querySelectorAll("[data-expression-meter]")]
        .map((element) => [element.dataset.expressionMeter, element]),
    );
  }
  for (const key of EXPRESSION_KEYS) {
    const element = state.expressionMeterEls.get(key);
    if (!element) continue;
    const value = state.capturing || state.demo ? (state.expressionWeights[key] || 0) : 0;
    const fill = element.querySelector("[data-expression-fill]");
    if (fill) fill.style.transform = `scaleX(${value.toFixed(3)})`;
    element.dataset.active = value >= 0.18 ? "true" : "false";
    element.setAttribute("aria-valuenow", String(Math.round(value * 100)));
    element.title = `${Math.round(value * 100)}%`;
  }
}

function restoreLowerBodyRest() {
  if (!state.gltfBones) return;
  for (const item of state.gltfBones) {
    if (!LOWER_BONE_NAMES.has(item.name) || !item.restPosition || !item.restQuaternion) continue;
    item.bone.position.copy(item.restPosition);
    item.bone.quaternion.copy(item.restQuaternion);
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
  }
}

function setPuppetLowerBodyVisible(visible) {
  for (const segment of state.puppetSegments) {
    if (/^(thigh|shin|foot)/.test(segment.def.key)) segment.mesh.visible = visible;
  }
  for (const joint of state.puppetJoints) {
    if (/^(knee|ankle)/.test(joint.def.key)) joint.mesh.visible = visible;
  }
}

async function loadGLB(source) {
  const loadId = ++state.modelLoadId;
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(source);
  const model = gltf.scene || gltf.scenes[0];

  const byName = {};
  model.traverse((object) => {
    if (object.isBone) byName[object.name] = object;
  });

  const bones = GLTF_RIG_DEFS.map((def) => ({
    ...def,
    parentName: def.parent,
    parent: null,
    bone: byName[def.name] || null,
    restPosition: byName[def.name] ? byName[def.name].position.clone() : null,
    restQuaternion: byName[def.name] ? byName[def.name].quaternion.clone() : null,
    localQuat: byName[def.name] ? {
      x: byName[def.name].quaternion.x,
      y: byName[def.name].quaternion.y,
      z: byName[def.name].quaternion.z,
      w: byName[def.name].quaternion.w,
    } : { x: 0, y: 0, z: 0, w: 1 },
    worldQuat: { x: 0, y: 0, z: 0, w: 1 },
    position: byName[def.name] ? {
      x: byName[def.name].position.x,
      y: byName[def.name].position.y,
      z: byName[def.name].position.z,
    } : { x: 0, y: 0, z: 0 },
  }));

  const missing = bones.filter((item) => !item.bone);
  if (missing.length) {
    const names = missing.map((item) => item.name);
    disposeObject(model);
    throw new Error(`模型缺少这些骨骼：${names.join("、")}。请用随附的 Blender 脚本生成人物，或按说明重命名骨骼。`);
  }

  // 快速连续切换时，只让最后一次选择生效，避免旧模型覆盖新模型。
  if (loadId !== state.modelLoadId) {
    disposeObject(model);
    return null;
  }

  if (state.gltfGroup) {
    state.scene.remove(state.gltfGroup);
    disposeObject(state.gltfGroup);
  }
  state.gltfGroup = new THREE.Group();
  state.gltfGroup.add(model);
  state.scene.add(state.gltfGroup);

  const byItem = {};
  for (const item of bones) byItem[item.name] = item;
  for (const item of bones) item.parent = item.parentName ? byItem[item.parentName] : null;
  state.gltfBones = bones;
  collectExpressionTargets(model);
  state.scene.updateMatrixWorld(true);
  if (state.rigMode === "gltf" || state.currentCharacter !== "puppet") {
    const supported = state.expressionTargets.some((target) => Object.keys(target.mapping).length >= 3);
    if (state.capturing || state.demo) {
      updateExpressionStatus();
    } else {
      setExpressionStatus(supported
        ? "人物表情通道已就绪；开始摄像头后可同步眨眼、微笑和张嘴"
        : "该模型没有表情变形；身体动作仍可同步");
    }
  }
  return model;
}

async function loadCharacter(key) {
  const select = document.getElementById("mirrorModelSelect");
  const reloadButton = document.getElementById("mirrorLoadDefaultButton");
  if (key === "puppet") {
    state.currentCharacter = "puppet";
    state.modelLoadId += 1;
    if (select) select.value = "puppet";
    setRigMode("puppet");
    setModelStatus("当前使用简易人偶");
    setExpressionStatus("简易人偶支持眨眼、微笑和张嘴");
    return;
  }

  const character = BUILTIN_CHARACTERS[key];
  if (!character) return;
  state.currentCharacter = key;
  if (select) select.value = key;
  if (reloadButton) reloadButton.disabled = true;
  setModelStatus(`正在加载${character.label}…`);
  try {
    const model = await loadGLB(character.url);
    if (!model || state.currentCharacter !== key) return;
    setRigMode("gltf");
    setModelStatus(`已切换：${character.label}`);
  } catch (error) {
    console.error(error);
    if (state.currentCharacter === key) {
      setModelStatus(`人物加载失败：${error.message}`);
      state.currentCharacter = "puppet";
      if (select) select.value = "puppet";
      setRigMode("puppet");
    }
  } finally {
    if (reloadButton) reloadButton.disabled = false;
  }
}

async function loadCustomModel(file) {
  if (!file) return;
  const select = document.getElementById("mirrorModelSelect");
  let customOption = select?.querySelector('option[value="custom"]');
  if (select && !customOption) {
    customOption = document.createElement("option");
    customOption.value = "custom";
    select.append(customOption);
  }
  if (customOption) customOption.textContent = `我的模型：${file.name}`;

  const previousCharacter = state.currentCharacter;
  state.customFile = file;
  state.currentCharacter = "custom";
  if (select) select.value = "custom";
  setModelStatus(`正在加载“${file.name}”…`);
  const url = URL.createObjectURL(file);
  try {
    const model = await loadGLB(url);
    if (!model || state.currentCharacter !== "custom") return;
    setRigMode("gltf");
    setModelStatus(`已加载你的模型：${file.name}`);
    const supported = state.expressionTargets.some((target) => Object.keys(target.mapping).length >= 3);
    setExpressionStatus(supported
      ? "已识别模型表情变形，可同步眨眼、微笑和张嘴"
      : "该模型没有通用表情变形；身体动作仍可同步");
  } catch (error) {
    console.error(error);
    if (state.currentCharacter === "custom") {
      setModelStatus(`模型加载失败：${error.message}`);
      state.currentCharacter = previousCharacter;
      if (select) select.value = previousCharacter;
      setRigMode(state.rigMode);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
  });
}

function setRigMode(mode) {
  state.rigMode = mode === "gltf" ? "gltf" : "puppet";
  if (state.puppet) state.puppet.visible = state.rigMode === "puppet";
  if (state.gltfGroup) state.gltfGroup.visible = state.rigMode === "gltf";
}

async function ensureLandmarker() {
  if (state.landmarker) return state.landmarker;
  if (state.landmarkerPromise) return state.landmarkerPromise;
  state.modelStatus = "loading";
  setModelStatus("正在加载动作识别模型…");
  state.landmarkerPromise = (async () => {
    const { visionModule, vision } = await ensureVisionFileset();
    const create = async (delegate) => visionModule.PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.4,
      minPosePresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
      outputSegmentationMasks: false,
    });
    let landmarker;
    try {
      landmarker = await create("GPU");
    } catch (gpuError) {
      console.warn("Mirror GPU inference unavailable, falling back to CPU.", gpuError);
      landmarker = await create("CPU");
    }
    state.landmarker = landmarker;
    state.modelStatus = "ready";
    setModelStatus("动作识别模型已就绪");
    return landmarker;
  })();
  try {
    await state.landmarkerPromise;
  } catch (error) {
    state.modelStatus = "error";
    setModelStatus("模型加载失败，请检查网络后重试");
    throw error;
  } finally {
    state.landmarkerPromise = null;
  }
  return state.landmarker;
}

async function ensureVisionFileset() {
  if (state.visionModule && state.vision) {
    return { visionModule: state.visionModule, vision: state.vision };
  }
  if (!state.visionPromise) {
    state.visionPromise = (async () => {
      const visionModule = await import(VISION_URL);
      const vision = await visionModule.FilesetResolver.forVisionTasks(WASM_URL);
      state.visionModule = visionModule;
      state.vision = vision;
      return { visionModule, vision };
    })();
  }
  try {
    return await state.visionPromise;
  } finally {
    state.visionPromise = null;
  }
}

async function createFaceLandmarker(delegate) {
  const { visionModule, vision } = await ensureVisionFileset();
  return visionModule.FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: false,
    // 真实摄像头里脸可能偏小或光线一般，适度放宽初筛，后续仍由跟踪置信度过滤。
    minFaceDetectionConfidence: 0.35,
    minFacePresenceConfidence: 0.35,
    minTrackingConfidence: 0.35,
  });
}

async function ensureFaceLandmarker() {
  if (state.faceLandmarker) return state.faceLandmarker;
  if (state.faceLandmarkerPromise) return state.faceLandmarkerPromise;
  state.faceStatus = "loading";
  state.lastFaceError = "";
  state.faceRecoveryAttempted = false;
  setExpressionStatus("正在加载人脸表情识别…");
  state.faceLandmarkerPromise = (async () => {
    let landmarker;
    let delegate = "GPU";
    try {
      landmarker = await createFaceLandmarker("GPU");
    } catch (gpuError) {
      console.warn("Face GPU inference unavailable, falling back to CPU.", gpuError);
      delegate = "CPU";
      landmarker = await createFaceLandmarker("CPU");
    }
    state.faceLandmarker = landmarker;
    state.faceDelegate = delegate;
    state.faceErrorCount = 0;
    state.lastFaceError = "";
    state.faceStatus = "ready";
    setExpressionStatus(state.capturing
      ? "表情识别已开启：请把脸完整放入画面"
      : "表情模型已就绪；开始摄像头后即可同步表情", "live");
    return landmarker;
  })();
  try {
    return await state.faceLandmarkerPromise;
  } catch (error) {
    state.faceStatus = "error";
    state.lastFaceError = error?.message || String(error);
    setExpressionStatus("表情模型加载失败；可点“重试”，身体动作仍可使用", "warn");
    throw error;
  } finally {
    state.faceLandmarkerPromise = null;
  }
}

async function recoverFaceLandmarkerAfterError() {
  if (state.faceRecoveryAttempted || state.faceDelegate !== "GPU") return false;
  state.faceRecoveryAttempted = true;
  state.faceStatus = "loading";
  setExpressionStatus("表情识别遇到兼容问题，正在自动切换兼容模式…", "warn");
  const previous = state.faceLandmarker;
  state.faceLandmarker = null;
  try {
    previous?.close?.();
  } catch {
    // 已发生推理错误，释放旧实例失败不影响 CPU 重建。
  }
  try {
    const landmarker = await createFaceLandmarker("CPU");
    state.faceLandmarker = landmarker;
    state.faceDelegate = "CPU";
    state.faceErrorCount = 0;
    state.lastFaceError = "";
    state.faceStatus = "ready";
    setExpressionStatus("表情识别已切换到兼容模式，请正对镜头", "live");
    return true;
  } catch (error) {
    state.faceStatus = "error";
    state.lastFaceError = error?.message || String(error);
    setExpressionStatus("表情识别暂时不可用；可点“重试”，身体动作仍可使用", "warn");
    return false;
  }
}

function cameraErrorMessage(error) {
  const name = error?.name || "";
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return "当前页面不能调用摄像头。请通过启动器打开 http://127.0.0.1:8000/#mirror，不要直接双击 index.html。";
  }
  if (["NotAllowedError", "PermissionDeniedError", "SecurityError"].includes(name)) {
    return "摄像头权限未允许。请点击浏览器地址栏左侧的摄像头图标选择“允许”，再到 macOS“系统设置 → 隐私与安全性 → 摄像头”允许当前浏览器。";
  }
  if (["NotFoundError", "DevicesNotFoundError", "OverconstrainedError"].includes(name)) {
    return "没有找到可用的摄像头，或摄像头不支持当前画面格式。请确认摄像头已连接，或关闭其他占用摄像头的软件后重试。";
  }
  if (["NotReadableError", "TrackStartError", "AbortError"].includes(name)) {
    return "摄像头暂时无法启动，可能正被其他软件（会议、相机等）占用。请关闭那些软件后重试。";
  }
  return `摄像头打开失败（${name || "未知错误"}）：${error?.message || "请检查浏览器权限后重试。"}`;
}

async function startCamera() {
  if (state.capturing) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("CAMERA_API_UNAVAILABLE");
  }
  if (state.stream) state.stream.getTracks().forEach((t) => t.stop());

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "user" },
        width: { ideal: state.performanceMode ? 960 : 1280 },
        height: { ideal: state.performanceMode ? 540 : 720 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });
  } catch (error) {
    // 个别旧摄像头不支持理想分辨率时，用最低约束再试一次。
    if (error?.name === "OverconstrainedError" || error?.name === "ConstraintNotSatisfiedError") {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    } else {
      throw error;
    }
  }

  state.stream = stream;
  if (!state.video) throw new Error("视频元素未初始化，请刷新页面重试。");
  state.video.srcObject = stream;
  await state.video.play();
  state.video.classList.add("is-live");
  state.capturing = true;
  state.demo = false;
  state.displayPoints = null;
  setMirrorBadges();

  // 两个模型并行加载；识别循环先跑起来，人体模型未就绪时也能单独处理表情。
  startDetectLoop();
  ensureLandmarker().catch((error) => {
    console.error("Mirror pose model failed after camera opened:", error);
    setModelStatus("摄像头已打开，但动作识别模型加载失败；请刷新页面重试。");
  });
  if (state.faceEnabled) {
    ensureFaceLandmarker().catch((error) => {
      console.warn("Mirror face model failed after camera opened:", error);
    });
  }
}

function stopCamera() {
  state.capturing = false;
  state.detectionSession += 1;
  state.latestFaceTargets = null;
  state.lastFaceResultAt = 0;
  state.lastFaceCategoryCount = 0;
  state.faceFrame = 0;
  state.poseFps = 0;
  state.faceFps = 0;
  if (state.detectTimer) {
    clearTimeout(state.detectTimer);
    state.detectTimer = null;
  }
  if (state.faceTimer) {
    clearTimeout(state.faceTimer);
    state.faceTimer = null;
  }
  if (state.poseFrameHandle !== null && state.video?.cancelVideoFrameCallback) {
    state.video.cancelVideoFrameCallback(state.poseFrameHandle);
  }
  state.poseFrameHandle = null;
  state.lastPoseVideoTime = -1;
  state.lastFaceVideoTime = -1;
  state.stream?.getTracks().forEach((track) => track.stop());
  state.stream = null;
  if (state.video) {
    state.video.pause();
    state.video.srcObject = null;
    state.video.classList.remove("is-live");
  }
  setMirrorBadges();
  if (state.faceStatus !== "error") updateExpressionStatus();
}

function recordInferenceSample(kind, durationMs) {
  const now = performance.now();
  const sampleKey = kind === "pose" ? "poseSamples" : "faceSamples";
  state[sampleKey].push(now);
  state[sampleKey] = state[sampleKey].filter((time) => now - time < 1000);
  if (kind === "pose") {
    state.poseInferenceMs = state.poseInferenceMs
      ? state.poseInferenceMs * 0.7 + durationMs * 0.3
      : durationMs;
  } else {
    state.faceInferenceMs = state.faceInferenceMs
      ? state.faceInferenceMs * 0.7 + durationMs * 0.3
      : durationMs;
  }
}

function startDetectLoop() {
  if (state.detectTimer) clearTimeout(state.detectTimer);
  if (state.faceTimer) clearTimeout(state.faceTimer);
  const session = ++state.detectionSession;
  const isCurrent = () => state.capturing && state.detectionSession === session;
  state.poseSamples = [];
  state.faceSamples = [];
  state.lastPoseVideoTime = -1;
  state.lastFaceVideoTime = -1;
  state.lastFaceStartedAt = 0;

  const schedulePose = () => {
    if (!isCurrent()) return;
    const video = state.video;
    // 推理期间往往已经来了新帧；立即处理最新帧，避免再等下一次摄像头回调。
    if (video?.readyState >= 2 && video.currentTime !== state.lastPoseVideoTime) {
      state.detectTimer = setTimeout(poseTick, 0);
      return;
    }
    if (video?.requestVideoFrameCallback) {
      state.poseFrameHandle = video.requestVideoFrameCallback(() => {
        state.poseFrameHandle = null;
        poseTick();
      });
    } else {
      state.detectTimer = setTimeout(poseTick, 0);
    }
  };

  const isFaceDue = (now = performance.now()) => {
    if (
      !state.capturing || !state.faceEnabled || !state.faceLandmarker
      || state.faceDetecting || state.poseDetecting
    ) return false;
    const interval = faceDetectionIntervalMs({
      trackingMode: state.trackingMode,
      performanceMode: state.performanceMode,
      hasFace: Boolean(state.latestFaceTargets),
    });
    const video = state.video;
    return now - state.lastFaceStartedAt >= interval
      && video?.readyState >= 2
      && video.currentTime !== state.lastFaceVideoTime;
  };

  const detectFaceFrame = async () => {
    const now = performance.now();
    if (!isFaceDue(now)) return false;
    const videoTime = state.video.currentTime;
    state.faceDetecting = true;
    state.lastFaceStartedAt = now;
    state.lastFaceVideoTime = videoTime;
    const startedAt = performance.now();
    try {
      const timestamp = Math.max(performance.now(), state.lastFaceTimestamp + 1);
      state.lastFaceTimestamp = timestamp;
      const faceResults = await state.faceLandmarker.detectForVideo(state.video, timestamp);
      if (isCurrent()) {
        recordInferenceSample("face", performance.now() - startedAt);
        const categories = faceResults.faceBlendshapes?.[0]?.categories || [];
        const faceLandmarks = faceResults.faceLandmarks?.[0];
        const faceDetected = categories.length > 0 || Boolean(faceLandmarks?.length);
        state.lastFaceCategoryCount = categories.length;
        state.lastFaceResultAt = performance.now();
        state.latestFaceTargets = categories.length
          ? normalizeExpressionCategories(categories)
          : null;
        state.faceStatus = faceDetected ? "detected" : "no_face";
        state.faceErrorCount = 0;
        state.lastFaceError = "";
      }
    } catch (faceError) {
      if (isCurrent()) {
        state.latestFaceTargets = null;
        state.faceErrorCount += 1;
        state.lastFaceError = faceError?.message || String(faceError);
        if (state.faceErrorCount === 3) {
          console.warn("Mirror face detection failed:", faceError);
          await recoverFaceLandmarkerAfterError();
        }
      }
    } finally {
      state.faceDetecting = false;
    }
    return true;
  };

  const poseTick = async () => {
    state.detectTimer = null;
    if (!isCurrent()) return;
    // 到了表情识别时间，先让表情跑完，再继续人体推理，避免人体连续占用导致表情饥饿。
    if (isFaceDue()) await detectFaceFrame();
    if (!isCurrent()) return;
    if (!state.landmarker) {
      state.detectTimer = setTimeout(poseTick, 200);
      return;
    }
    // 表情推理进行中时稍后再取动作帧，优先避免两个模型同时争抢 GPU。
    if (state.faceDetecting) {
      state.detectTimer = setTimeout(poseTick, 8);
      return;
    }
    try {
      if (state.video.readyState >= 2 && state.video.videoWidth > 0) {
        const videoTime = state.video.currentTime;
        if (videoTime === state.lastPoseVideoTime) {
          state.detectTimer = setTimeout(poseTick, 8);
          return;
        }
        state.lastPoseVideoTime = videoTime;
        state.poseDetecting = true;
        const startedAt = performance.now();
        const timestamp = Math.max(performance.now(), state.lastPoseTimestamp + 1);
        state.lastPoseTimestamp = timestamp;
        let results;
        try {
          results = await state.landmarker.detectForVideo(state.video, timestamp);
        } finally {
          state.poseDetecting = false;
        }
        if (isCurrent()) {
          recordInferenceSample("pose", performance.now() - startedAt);
          state.latestLandmarks = results.landmarks && results.landmarks[0]
            ? results.landmarks[0]
            : null;
          if (state.trackingMode === "upper") {
            state.upperBodyReadiness = state.latestLandmarks
              ? assessUpperBody(state.latestLandmarks)
              : null;
          }
        }
      }
    } catch (error) {
      console.warn("Mirror pose detection failed:", error);
    }
    if (isCurrent()) schedulePose();
  };

  const faceTick = async () => {
    if (!isCurrent()) return;
    if (!state.poseDetecting) await detectFaceFrame();
    if (isCurrent()) state.faceTimer = setTimeout(faceTick, 35);
  };

  schedulePose();
  state.faceTimer = setTimeout(faceTick, 30);
}

function startDemo() {
  stopCamera();
  state.demo = true;
  state.displayPoints = null;
  state.latestLandmarks = demoDanceLandmarks(0);
  setMirrorBadges();
}

function stopAll() {
  stopCamera();
  state.demo = false;
  state.latestLandmarks = null;
  state.displayPoints = null;
  setMirrorBadges();
}

function renderLoop() {
  state.renderRaf = requestAnimationFrame(renderLoop);
  const now = performance.now();
  const deltaSeconds = state.lastFrameAt ? (now - state.lastFrameAt) / 1000 : 1 / 60;
  state.lastFrameAt = now;
  if (!state.active) return;
  if (state.demo) {
    state.latestLandmarks = demoDanceLandmarks(performance.now());
  }
  if (state.latestLandmarks && state.latestLandmarks.length === 33) {
    const targetPoints = landmarksToWorld(state.latestLandmarks, state.worldOpts);
    state.displayPoints = state.demo
      ? targetPoints
      : smoothWorldPoints(state.displayPoints, targetPoints, deltaSeconds);
    const points = state.displayPoints;
    if (state.rigMode === "gltf") applyGltfPose(points);
    else updatePuppet(points);
  }
  const expressionTarget = state.demo
    ? demoExpressionTargets(performance.now())
    : (state.faceEnabled ? state.latestFaceTargets : null);
  const smoothedExpression = smoothExpressionWeights(
    state.expressionSmoothedWeights,
    expressionTarget || {},
    state.demo ? 0.22 : 0.38,
    deltaSeconds,
  );
  state.expressionSmoothedWeights = smoothedExpression;
  state.expressionWeights = amplifyExpressionWeights(smoothedExpression);
  applyExpressionWeights();
  updateCaptureGuidance();
  updateExpressionMeters(now);
  state.renderer.render(state.scene, state.camera);
  updateFps();
}

function updateCaptureGuidance() {
  const now = performance.now();
  if (now - state.lastExpressionHintAt < 900) return;
  state.lastExpressionHintAt = now;
  if (state.capturing && state.trackingMode === "upper") {
    const hint = document.getElementById("mirrorPoseHint");
    const readiness = state.upperBodyReadiness;
    if (hint) {
      if (!readiness || !readiness.ready) {
        hint.textContent = "请靠近一些，让脸、肩膀和上半身进入画面；腰部以下不用入镜。";
      } else if (!readiness.leftArm && !readiness.rightArm) {
        hint.textContent = "已识别头部和肩膀。把双手、手肘也放进画面，手臂就能跟着动。";
      } else {
        hint.textContent = "上半身和手臂已识别。面对镜头眨眼、微笑或张嘴，人偶会同步表情。";
      }
    }
  }
  updateExpressionStatus();
}

function updateFps() {
  const now = performance.now();
  state.fpsSamples.push(now);
  state.fpsSamples = state.fpsSamples.filter((t) => now - t < 1000);
  state.poseSamples = state.poseSamples.filter((t) => now - t < 1000);
  state.faceSamples = state.faceSamples.filter((t) => now - t < 1000);
  state.poseFps = state.capturing ? state.poseSamples.length : 0;
  state.faceFps = state.capturing ? state.faceSamples.length : 0;
  if (now - state.lastFpsAt > 500) {
    state.lastFpsAt = now;
    const fps = state.fpsSamples.length;
    const el = document.getElementById("mirrorFps");
    if (el) {
      el.textContent = state.capturing
        ? `${fps} FPS · 动作识别 ${state.poseFps}/秒`
        : `${fps} FPS`;
      el.title = state.capturing
        ? `画面 ${fps} FPS；人体识别 ${state.poseFps} 次/秒（约 ${state.poseInferenceMs.toFixed(1)} 毫秒/次）；表情 ${state.faceFps} 次/秒（约 ${state.faceInferenceMs.toFixed(1)} 毫秒/次）`
        : "画面渲染帧率";
    }
  }
}

function setModelStatus(text) {
  const el = document.getElementById("mirrorModelStatus");
  if (el) el.textContent = text;
}

function setMirrorBadges() {
  const cameraBadge = document.getElementById("mirrorCameraBadge");
  if (cameraBadge) {
    if (state.capturing) {
      cameraBadge.textContent = "摄像头已开启";
      cameraBadge.dataset.state = "on";
    } else if (state.demo) {
      cameraBadge.textContent = "演示动作播放中";
      cameraBadge.dataset.state = "demo";
    } else {
      cameraBadge.textContent = "等待开始";
      cameraBadge.dataset.state = "idle";
    }
  }
  const startButton = document.getElementById("mirrorStartButton");
  if (startButton) {
    startButton.textContent = state.capturing ? "关闭摄像头" : "用摄像头开始";
  }
  const poseHint = document.getElementById("mirrorPoseHint");
  if (poseHint) {
    if (state.capturing) {
      poseHint.textContent = state.trackingMode === "upper"
        ? "请靠近镜头，让脸、肩膀和双手进入画面；腰部以下不用入镜。"
        : "请站到画面中，做你想让 3D 人物跟着做的动作";
    } else if (state.demo) {
      poseHint.textContent = "正在演示：跳舞、踏步、跳动。点击“用摄像头”切换到真人同步。";
    } else {
      poseHint.textContent = state.trackingMode === "upper"
        ? "上半身模式：点击“用摄像头开始”，让脸、肩膀和双手入镜；也可以先看演示。"
        : "点击“用摄像头开始”捕捉你的动作，或先看“演示动作”。";
    }
  }
}

function resizeRenderer() {
  const canvas = document.getElementById("mirrorCanvas");
  const wrap = canvas?.parentElement;
  if (!canvas || !wrap || !state.renderer) return;
  const width = wrap.clientWidth || 640;
  const height = wrap.clientHeight || 480;
  const dprLimit = state.performanceMode ? 1.5 : 2;
  const dpr = Math.min(window.devicePixelRatio || 1, dprLimit);
  state.renderer.setPixelRatio(dpr);
  state.renderer.setSize(width, height, false);
  if (state.camera) {
    state.camera.aspect = width / height;
    state.camera.updateProjectionMatrix();
  }
}

function nativeFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function syncFullscreenUI() {
  const active = Boolean(nativeFullscreenElement() || state.focusMode);
  const button = document.getElementById("mirrorFullscreenButton");
  const text = document.getElementById("mirrorFullscreenText");
  if (button) {
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  if (text) text.textContent = active ? "退出全屏" : "全屏";
  window.requestAnimationFrame(() => resizeRenderer());
}

function setMirrorFocusMode(enabled) {
  state.focusMode = Boolean(enabled);
  document.body.classList.toggle("mirror-focus-mode", state.focusMode);
  syncFullscreenUI();
  window.setTimeout(() => resizeRenderer(), 80);
}

export async function enterMirrorFullscreen({ userInitiated = false } = {}) {
  const workspace = document.getElementById("mirrorWorkspace");
  if (!workspace) return false;
  if (nativeFullscreenElement()) return true;

  const request = workspace.requestFullscreen || workspace.webkitRequestFullscreen;
  if (request) {
    await request.call(workspace, { navigationUI: "hide" });
    syncFullscreenUI();
    return true;
  }

  // iPhone Safari 等不支持任意元素全屏的浏览器，使用页面内固定大屏。
  if (userInitiated) {
    setMirrorFocusMode(true);
    return true;
  }
  throw new Error("当前浏览器不支持元素全屏");
}

async function exitMirrorFullscreen() {
  if (nativeFullscreenElement()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) await exit.call(document);
  }
  if (state.focusMode) setMirrorFocusMode(false);
  syncFullscreenUI();
}

async function toggleMirrorFullscreen() {
  if (nativeFullscreenElement() || state.focusMode) {
    await exitMirrorFullscreen();
    return;
  }
  try {
    await enterMirrorFullscreen({ userInitiated: true });
  } catch (error) {
    console.warn("Native fullscreen unavailable, using focus mode:", error);
    setMirrorFocusMode(true);
  }
}

function setCameraDistance(distance, { persist = true } = {}) {
  const parsed = Number.parseFloat(distance);
  if (!Number.isFinite(parsed)) return;
  state.cameraDistance = Math.min(
    CAMERA_DISTANCE_MAX,
    Math.max(CAMERA_DISTANCE_MIN, parsed),
  );
  if (state.camera) {
    const upper = state.trackingMode === "upper";
    const targetY = upper ? CAMERA_UPPER_TARGET_Y : CAMERA_TARGET_Y;
    const distance = state.cameraDistance * (upper ? CAMERA_UPPER_DISTANCE_FACTOR : 1);
    state.camera.position.set(0, targetY + 0.06, distance);
    state.camera.lookAt(0, targetY, 0);
    state.camera.updateProjectionMatrix();
  }
  const range = document.getElementById("mirrorZoomRange");
  const output = document.getElementById("mirrorZoomValue");
  if (range) {
    range.value = String(state.cameraDistance);
    range.setAttribute(
      "aria-valuetext",
      `人物大小约 ${Math.round((CAMERA_DISTANCE_DEFAULT / state.cameraDistance) * 100)}%`,
    );
  }
  if (output) {
    output.textContent = `${Math.round((CAMERA_DISTANCE_DEFAULT / state.cameraDistance) * 100)}%`;
  }
  const zoomHint = document.getElementById("mirrorZoomHint");
  if (zoomHint) {
    zoomHint.textContent = state.trackingMode === "upper"
      ? "上半身模式已自动拉近；往左更大，往右稍远，腰部以下无需入镜。"
      : "往左放大，太近时可能裁掉脚或头顶。";
  }
  if (persist) {
    try {
      localStorage.setItem(CAMERA_ZOOM_STORAGE_KEY, String(state.cameraDistance));
    } catch {
      // 隐私模式或禁用本地存储时，仅保留本次页面内调整。
    }
  }
}

function readSavedCameraDistance() {
  try {
    const saved = Number.parseFloat(localStorage.getItem(CAMERA_ZOOM_STORAGE_KEY));
    if (Number.isFinite(saved)) return saved;
  } catch {
    // 忽略不可用的本地存储。
  }
  return CAMERA_DISTANCE_DEFAULT;
}

function readSavedTrackingMode() {
  try {
    const saved = localStorage.getItem(TRACKING_MODE_STORAGE_KEY);
    if (saved === "full" || saved === "upper") return saved;
  } catch {
    // 忽略不可用的本地存储。
  }
  return "upper";
}

function readSavedPerformanceMode() {
  try {
    return localStorage.getItem(PERFORMANCE_STORAGE_KEY) !== "quality";
  } catch {
    return true;
  }
}

function savePerformanceMode(enabled) {
  try {
    localStorage.setItem(PERFORMANCE_STORAGE_KEY, enabled ? "performance" : "quality");
  } catch {
    // 忽略不可用的本地存储。
  }
}

function applyTrackingMode(mode, { persist = true } = {}) {
  state.trackingMode = mode === "full" ? "full" : "upper";
  state.displayPoints = null;
  const select = document.getElementById("mirrorTrackingMode");
  if (select) select.value = state.trackingMode;
  setCameraDistance(state.cameraDistance, { persist: false });
  restoreLowerBodyRest();
  setPuppetLowerBodyVisible(state.trackingMode === "full");
  state.upperBodyReadiness = null;
  const poseHint = document.getElementById("mirrorPoseHint");
  if (poseHint && !state.capturing && !state.demo) {
    poseHint.textContent = state.trackingMode === "upper"
      ? "上半身模式：站近一点，让脸、肩膀和双手入镜；不用拍到脚。"
      : "全身模式：请让头、肩、髋、膝和脚尽量完整入镜。";
  }
  if (persist) {
    try {
      localStorage.setItem(TRACKING_MODE_STORAGE_KEY, state.trackingMode);
    } catch {
      // 忽略不可用的本地存储。
    }
  }
  window.requestAnimationFrame(() => resizeRenderer());
}

function setupScene() {
  const canvas = document.getElementById("mirrorCanvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  state.renderer = renderer;

  const scene = new THREE.Scene();
  state.scene = scene;

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 50);
  state.camera = camera;
  setCameraDistance(readSavedCameraDistance(), { persist: false });

  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(2.5, 5, 3.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbaf3d6, 0.6);
  fill.position.set(-3, 1.5, -2);
  scene.add(fill);

  const grid = new THREE.GridHelper(10, 12, 0x8fdfbd, 0x2f6e5b);
  grid.position.y = -1.98;
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  scene.add(grid);

  buildPuppet();
  setRigMode("puppet");
  resizeRenderer();
}

function wireEvents() {
  const startBtn = document.getElementById("mirrorStartButton");
  const demoBtn = document.getElementById("mirrorDemoButton");
  const stopBtn = document.getElementById("mirrorStopButton");
  const depthToggle = document.getElementById("mirrorDepthToggle");
  const mirrorToggle = document.getElementById("mirrorMirrorToggle");
  const modelSelect = document.getElementById("mirrorModelSelect");
  const loadDefaultBtn = document.getElementById("mirrorLoadDefaultButton");
  const modelFile = document.getElementById("mirrorModelFile");
  const uploadBtn = document.getElementById("mirrorUploadButton");
  const resetBtn = document.getElementById("mirrorResetButton");
  const modelStatusText = document.getElementById("mirrorModelStatusText");
  const zoomRange = document.getElementById("mirrorZoomRange");
  const zoomResetButton = document.getElementById("mirrorZoomResetButton");
  const trackingModeSelect = document.getElementById("mirrorTrackingMode");
  const faceToggle = document.getElementById("mirrorFaceToggle");
  const performanceToggle = document.getElementById("mirrorPerformanceToggle");

  zoomRange?.addEventListener("input", () => {
    setCameraDistance(zoomRange.value);
  });
  zoomResetButton?.addEventListener("click", () => {
    setCameraDistance(CAMERA_DISTANCE_DEFAULT);
  });

  startBtn?.addEventListener("click", async () => {
    if (state.capturing) {
      stopCamera();
      return;
    }
    startBtn.disabled = true;
    try {
      await startCamera();
    } catch (error) {
      console.error("Mirror camera failed:", error);
      if (state.stream) {
        state.stream.getTracks().forEach((track) => track.stop());
        state.stream = null;
      }
      state.capturing = false;
      setModelStatus(cameraErrorMessage(error));
      setMirrorBadges();
    } finally {
      startBtn.disabled = false;
    }
  });

  demoBtn?.addEventListener("click", () => startDemo());
  stopBtn?.addEventListener("click", () => stopAll());

  depthToggle?.addEventListener("change", () => {
    state.worldOpts.useDepth = depthToggle.checked;
    state.displayPoints = null;
  });
  mirrorToggle?.addEventListener("change", () => {
    state.worldOpts.mirror = mirrorToggle.checked;
    state.displayPoints = null;
  });
  performanceToggle?.addEventListener("change", () => {
    state.performanceMode = performanceToggle.checked;
    savePerformanceMode(state.performanceMode);
    state.lastFaceStartedAt = 0;
    resizeRenderer();
    setExpressionStatus(state.performanceMode
      ? "动作优先已开启：降低表情检测频率，让身体动作更跟手"
      : "画质优先已开启：提高表情检测频率和画面分辨率");
  });
  trackingModeSelect?.addEventListener("change", () => {
    applyTrackingMode(trackingModeSelect.value);
  });
  faceToggle?.addEventListener("change", () => {
    state.faceEnabled = faceToggle.checked;
    if (!state.faceEnabled) {
      state.latestFaceTargets = null;
      state.expressionSmoothedWeights = Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0]));
      state.expressionWeights = Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0]));
      setExpressionStatus("表情同步已关闭；身体动作仍会继续");
    } else {
      state.faceStatus = state.faceLandmarker ? "ready" : "idle";
      updateExpressionStatus();
      if (state.capturing) {
        ensureFaceLandmarker().catch((error) => {
          console.warn("Mirror face model failed:", error);
        });
      }
    }
  });
  document.getElementById("mirrorFaceRetryButton")?.addEventListener("click", () => {
    state.faceRecoveryAttempted = false;
    ensureFaceLandmarker().catch((error) => {
      console.warn("Mirror face model retry failed:", error);
    });
  });

  modelSelect?.addEventListener("change", () => {
    const key = modelSelect.value;
    if (key === "puppet") {
      loadCharacter("puppet");
    } else if (BUILTIN_CHARACTERS[key]) {
      loadCharacter(key);
    } else if (key === "custom" && state.customFile) {
      loadCustomModel(state.customFile);
    }
  });

  loadDefaultBtn?.addEventListener("click", () => {
    if (BUILTIN_CHARACTERS[state.currentCharacter]) {
      loadCharacter(state.currentCharacter);
    } else if (state.currentCharacter === "custom" && state.customFile) {
      loadCustomModel(state.customFile);
    } else {
      uploadBtn?.click();
    }
  });

  uploadBtn?.addEventListener("click", () => modelFile.click());

  modelFile?.addEventListener("change", () => {
    const file = modelFile.files?.[0];
    if (file) loadCustomModel(file);
    modelFile.value = "";
  });

  const fullscreenButton = document.getElementById("mirrorFullscreenButton");
  fullscreenButton?.addEventListener("click", () => {
    toggleMirrorFullscreen().catch((error) => {
      console.error(error);
      setModelStatus("全屏切换失败，可使用浏览器菜单中的全屏显示。");
    });
  });
  document.addEventListener("fullscreenchange", syncFullscreenUI);
  document.addEventListener("webkitfullscreenchange", syncFullscreenUI);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.focusMode) {
      event.preventDefault();
      setMirrorFocusMode(false);
    }
  });

  resetBtn?.addEventListener("click", () => {
    state.latestLandmarks = null;
    state.displayPoints = null;
    state.latestFaceTargets = null;
    state.demo = false;
    state.expressionSmoothedWeights = Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0]));
    state.expressionWeights = Object.fromEntries(EXPRESSION_KEYS.map((key) => [key, 0]));
    applyExpressionWeights();
    restoreLowerBodyRest();
    if (state.gltfBones) {
      state.gltfBones.forEach((item) => {
        if (!item.restPosition || !item.restQuaternion) return;
        item.bone.position.copy(item.restPosition);
        item.bone.quaternion.copy(item.restQuaternion);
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
        item.worldQuat = { x: 0, y: 0, z: 0, w: 1 };
      });
      state.scene.updateMatrixWorld(true);
    }
    setMirrorBadges();
  });

  if (typeof ResizeObserver !== "undefined") {
    const wrap = document.getElementById("mirrorCanvas")?.parentElement;
    if (wrap) {
      new ResizeObserver(() => resizeRenderer()).observe(wrap);
    }
  }
  window.addEventListener("resize", resizeRenderer);
  modelStatusText?.addEventListener("click", () => {
    if (state.modelStatus === "error") ensureLandmarker().catch(() => {});
  });
}

export function initMirror() {
  state.video = document.getElementById("mirrorVideo");
  state.performanceMode = readSavedPerformanceMode();
  const performanceToggle = document.getElementById("mirrorPerformanceToggle");
  if (performanceToggle) performanceToggle.checked = state.performanceMode;
  setupScene();
  wireEvents();
  const faceToggle = document.getElementById("mirrorFaceToggle");
  state.faceEnabled = faceToggle ? faceToggle.checked : true;
  applyTrackingMode(readSavedTrackingMode(), { persist: false });
  state.active = document.body.dataset.view === "mirror";
  state.renderRaf = requestAnimationFrame(renderLoop);
  syncFullscreenUI();
  loadCharacter("boy");
}

export function setMirrorActive(active) {
  state.active = Boolean(active);
  if (!active) {
    stopCamera();
    state.demo = false;
    if (state.focusMode) setMirrorFocusMode(false);
    if (nativeFullscreenElement()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) Promise.resolve(exit.call(document)).catch(() => {});
    }
    if (state.renderRaf) {
      cancelAnimationFrame(state.renderRaf);
      state.renderRaf = null;
    }
  } else if (!state.renderRaf) {
    state.renderRaf = requestAnimationFrame(renderLoop);
  }
  resizeRenderer();
}

// 只读运行状态，便于本机自动化验证和排查“表情有没有真正驱动模型”。
export function getMirrorRuntimeSnapshot() {
  return {
    trackingMode: state.trackingMode,
    capturing: state.capturing,
    demo: state.demo,
    faceReady: Boolean(state.faceLandmarker),
    faceStatus: state.faceStatus,
    faceDetected: Boolean(state.latestFaceTargets),
    faceDelegate: state.faceDelegate,
    faceErrorCount: state.faceErrorCount,
    lastFaceError: state.lastFaceError,
    lastFaceCategoryCount: state.lastFaceCategoryCount,
    lastFaceResultAgeMs: state.lastFaceResultAt
      ? Math.round(performance.now() - state.lastFaceResultAt)
      : null,
    latestFaceTargets: state.latestFaceTargets ? { ...state.latestFaceTargets } : null,
    poseReady: Boolean(state.landmarker),
    poseFps: state.poseFps,
    faceFps: state.faceFps,
    poseInferenceMs: Number(state.poseInferenceMs.toFixed(1)),
    faceInferenceMs: Number(state.faceInferenceMs.toFixed(1)),
    performanceMode: state.performanceMode,
    landmarks: state.latestLandmarks?.length || 0,
    upperBodyReadiness: state.upperBodyReadiness,
    expressionWeights: { ...state.expressionWeights },
    expressionMeshes: state.expressionTargets.length,
    expressionMappings: state.expressionTargets.map((target) => ({
      mesh: target.mesh.name,
      channels: Object.keys(target.mapping).length,
      influences: Object.fromEntries(Object.entries(target.mapping).map(([key, index]) => [
        key,
        target.mesh.morphTargetInfluences[index],
      ])),
    })),
  };
}
