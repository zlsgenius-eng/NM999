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
  average,
  demoDanceLandmarks,
  derivePoints,
  landmarksToWorld,
  mid,
  retargetBones,
} from "./mirror-math.js?v=20261214e";

const VISION_URL = new URL("./vendor/mediapipe/vision_bundle.mjs", import.meta.url).href;
const WASM_URL = new URL("./vendor/mediapipe/wasm", import.meta.url).href;
const MODEL_URL = new URL("./vendor/models/pose_landmarker_lite.task", import.meta.url).href;
const BUILTIN_CHARACTERS = {
  mint: {
    label: "薄荷卡通小人",
    url: new URL("./vendor/models/character_mint.glb?v=20261226a", import.meta.url).href,
  },
  cat: {
    label: "橘猫卡通人物",
    url: new URL("./vendor/models/character_cat.glb?v=20261226a", import.meta.url).href,
  },
  robot: {
    label: "机器人",
    url: new URL("./vendor/models/character_robot.glb?v=20261226a", import.meta.url).href,
  },
  align: {
    label: "经典方块人物",
    url: new URL("./vendor/models/align_character.glb?v=20261226a", import.meta.url).href,
  },
};

const UP = new THREE.Vector3(0, 1, 0);
const CAMERA_DISTANCE_DEFAULT = 5.6;
const CAMERA_DISTANCE_MIN = 5.0;
const CAMERA_DISTANCE_MAX = 7.2;
const CAMERA_TARGET_Y = 0.06;
const CAMERA_ZOOM_STORAGE_KEY = "align.mirror.cameraDistance.v1";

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
  landmarker: null,
  landmarkerPromise: null,
  video: null,
  stream: null,
  latestLandmarks: null,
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
  currentCharacter: "mint",
  customFile: null,
  modelLoadId: 0,
  focusMode: false,
  cameraDistance: CAMERA_DISTANCE_DEFAULT,
};

function resolveRef(ref, points, derived) {
  if (typeof ref === "number") return points[ref] || null;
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
  retargetBones(state.gltfBones, points, derived);
  for (const item of state.gltfBones) {
    item.bone.quaternion.set(item.localQuat.x, item.localQuat.y, item.localQuat.z, item.localQuat.w);
    item.bone.position.set(item.position.x, item.position.y, item.position.z);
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
    localQuat: { x: 0, y: 0, z: 0, w: 1 },
    worldQuat: { x: 0, y: 0, z: 0, w: 1 },
    position: { x: 0, y: 0, z: 0 },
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
  state.scene.updateMatrixWorld(true);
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
    const visionModule = await import(VISION_URL);
    const vision = await visionModule.FilesetResolver.forVisionTasks(WASM_URL);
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
        width: { ideal: 1280 },
        height: { ideal: 720 },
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
  setMirrorBadges();

  try {
    await ensureLandmarker();
    if (state.capturing) startDetectLoop();
  } catch (error) {
    console.error("Mirror pose model failed after camera opened:", error);
    setModelStatus("摄像头已打开，但动作识别模型加载失败；请刷新页面重试。");
  }
}

function stopCamera() {
  state.capturing = false;
  if (state.detectTimer) {
    clearTimeout(state.detectTimer);
    state.detectTimer = null;
  }
  state.stream?.getTracks().forEach((track) => track.stop());
  state.stream = null;
  if (state.video) {
    state.video.pause();
    state.video.srcObject = null;
    state.video.classList.remove("is-live");
  }
  setMirrorBadges();
}

function startDetectLoop() {
  if (state.detectTimer) clearTimeout(state.detectTimer);
  const tick = async () => {
    if (!state.capturing || !state.landmarker) return;
    if (!state.detecting) {
      state.detecting = true;
      try {
        const results = await state.landmarker.detectForVideo(state.video, performance.now());
        if (state.capturing) {
          state.latestLandmarks = results.landmarks && results.landmarks[0] ? results.landmarks[0] : null;
        }
      } catch (error) {
        console.warn("Mirror detect failed:", error);
      } finally {
        state.detecting = false;
      }
    }
    state.detectTimer = setTimeout(tick, 16);
  };
  state.detectTimer = setTimeout(tick, 16);
}

function startDemo() {
  stopCamera();
  state.demo = true;
  state.latestLandmarks = demoDanceLandmarks(0);
  setMirrorBadges();
}

function stopAll() {
  stopCamera();
  state.demo = false;
  state.latestLandmarks = null;
  setMirrorBadges();
}

function renderLoop() {
  state.renderRaf = requestAnimationFrame(renderLoop);
  if (!state.active) return;
  if (state.demo) {
    state.latestLandmarks = demoDanceLandmarks(performance.now());
  }
  if (state.latestLandmarks && state.latestLandmarks.length === 33) {
    const points = landmarksToWorld(state.latestLandmarks, state.worldOpts);
    if (state.rigMode === "gltf") applyGltfPose(points);
    else updatePuppet(points);
  }
  state.renderer.render(state.scene, state.camera);
  updateFps();
}

function updateFps() {
  const now = performance.now();
  state.fpsSamples.push(now);
  state.fpsSamples = state.fpsSamples.filter((t) => now - t < 1000);
  if (now - state.lastFpsAt > 500) {
    state.lastFpsAt = now;
    const fps = state.fpsSamples.length;
    const el = document.getElementById("mirrorFps");
    if (el) el.textContent = `${fps} FPS`;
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
      poseHint.textContent = "请站到画面中，做你想让 3D 人物跟着做的动作";
    } else if (state.demo) {
      poseHint.textContent = "正在演示：跳舞、踏步、跳动。点击“用摄像头”切换到真人同步。";
    } else {
      poseHint.textContent = "点击“用摄像头开始”捕捉你的动作，或先看“演示动作”。";
    }
  }
}

function resizeRenderer() {
  const canvas = document.getElementById("mirrorCanvas");
  const wrap = canvas?.parentElement;
  if (!canvas || !wrap || !state.renderer) return;
  const width = wrap.clientWidth || 640;
  const height = wrap.clientHeight || 480;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    state.camera.position.set(0, 0.12, state.cameraDistance);
    state.camera.lookAt(0, CAMERA_TARGET_Y, 0);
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
  });
  mirrorToggle?.addEventListener("change", () => {
    state.worldOpts.mirror = mirrorToggle.checked;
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
    state.demo = false;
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
  setupScene();
  wireEvents();
  state.active = document.body.dataset.view === "mirror";
  state.renderRaf = requestAnimationFrame(renderLoop);
  syncFullscreenUI();
  loadCharacter("mint");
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
