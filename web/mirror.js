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
const DEFAULT_GLB_URL = new URL("./vendor/models/align_character.glb", import.meta.url).href;

const UP = new THREE.Vector3(0, 1, 0);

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
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(source);
  const model = gltf.scene || gltf.scenes[0];
  if (state.gltfGroup) {
    state.scene.remove(state.gltfGroup);
    disposeObject(state.gltfGroup);
  }
  state.gltfGroup = new THREE.Group();
  state.gltfGroup.add(model);
  state.scene.add(state.gltfGroup);

  const byName = {};
  model.traverse((object) => {
    if (object.isBone) byName[object.name] = object;
  });

  const bones = GLTF_RIG_DEFS.map((def) => ({
    ...def,
    parentName: def.parent,
    parent: null,
    bone: byName[def.name] || null,
    localQuat: { x: 0, y: 0, z: 0, w: 1 },
    worldQuat: { x: 0, y: 0, z: 0, w: 1 },
    position: { x: 0, y: 0, z: 0 },
  }));

  const missing = bones.filter((item) => !item.bone);
  if (missing.length) {
    const names = missing.map((item) => item.name);
    throw new Error(`模型缺少这些骨骼：${names.join("、")}。请用随附的 Blender 脚本生成人物，或按说明重命名骨骼。`);
  }
  const byItem = {};
  for (const item of bones) byItem[item.name] = item;
  for (const item of bones) item.parent = item.parentName ? byItem[item.parentName] : null;
  state.gltfBones = bones;
  state.scene.updateMatrixWorld(true);
  return model;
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

function setupScene() {
  const canvas = document.getElementById("mirrorCanvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  state.renderer = renderer;

  const scene = new THREE.Scene();
  state.scene = scene;

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 50);
  camera.position.set(0, 0.5, 4.8);
  camera.lookAt(0, 0.15, 0);
  state.camera = camera;

  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(2.5, 5, 3.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbaf3d6, 0.6);
  fill.position.set(-3, 1.5, -2);
  scene.add(fill);

  const grid = new THREE.GridHelper(10, 12, 0x8fdfbd, 0x2f6e5b);
  grid.position.y = -1.95;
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
    const mode = modelSelect.value;
    if (mode === "gltf" && !state.gltfGroup) {
      loadDefaultBtn.disabled = true;
      setModelStatus("正在加载内置 3D 人物…");
      loadGLB(DEFAULT_GLB_URL)
        .then(() => {
          setRigMode("gltf");
          setModelStatus("已加载内置 3D 人物（可用 Blender 脚本重新生成）");
        })
        .catch((error) => {
          console.error(error);
          setModelStatus(`内置人物加载失败：${error.message}`);
          modelSelect.value = "puppet";
          setRigMode("puppet");
        })
        .finally(() => {
          loadDefaultBtn.disabled = false;
        });
    } else {
      setRigMode(mode);
    }
  });

  loadDefaultBtn?.addEventListener("click", async () => {
    loadDefaultBtn.disabled = true;
    setModelStatus("正在加载内置 3D 人物…");
    try {
      await loadGLB(DEFAULT_GLB_URL);
      modelSelect.value = "gltf";
      setRigMode("gltf");
      setModelStatus("已加载内置 3D 人物（可用 Blender 脚本重新生成）");
    } catch (error) {
      console.error(error);
      setModelStatus(`内置人物加载失败：${error.message}`);
    } finally {
      loadDefaultBtn.disabled = false;
    }
  });

  uploadBtn?.addEventListener("click", () => modelFile.click());

  modelFile?.addEventListener("change", () => {
    const file = modelFile.files?.[0];
    if (!file) return;
    setModelStatus(`正在加载“${file.name}”…`);
    const url = URL.createObjectURL(file);
    loadGLB(url)
      .then(() => {
        URL.revokeObjectURL(url);
        modelSelect.value = "gltf";
        setRigMode("gltf");
        setModelStatus(`已加载你的模型：${file.name}`);
      })
      .catch((error) => {
        URL.revokeObjectURL(url);
        console.error(error);
        setModelStatus(`模型加载失败：${error.message}`);
      });
  });

  resetBtn?.addEventListener("click", () => {
    state.latestLandmarks = null;
    state.demo = false;
    if (state.gltfBones) {
      state.gltfBones.forEach((item) => {
        item.localQuat = { x: 0, y: 0, z: 0, w: 1 };
        item.worldQuat = { x: 0, y: 0, z: 0, w: 1 };
        item.position = { x: 0, y: 0, z: 0 };
        item.bone.quaternion.set(0, 0, 0, 1);
        item.bone.position.set(0, 0, 0);
      });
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
  state.active = true;
  state.renderRaf = requestAnimationFrame(renderLoop);
}

export function setMirrorActive(active) {
  state.active = Boolean(active);
  if (!active) {
    stopCamera();
    state.demo = false;
    if (state.renderRaf) {
      cancelAnimationFrame(state.renderRaf);
      state.renderRaf = null;
    }
  } else if (!state.renderRaf) {
    state.renderRaf = requestAnimationFrame(renderLoop);
  }
  resizeRenderer();
}
