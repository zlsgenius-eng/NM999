import {
  MODEL_VERSION,
  REQUIRED_POINTS,
  angleHealth,
  buildDemoKeypoints,
  calculateEarShoulderAngle,
  calculateLivePostureMetrics,
  canvasToJpegDataUrl,
  createDemoPayload,
  evaluatePose,
  formatSeconds,
  mapMediaPipeToCoco,
  movementDelta,
  normalizeAngleDelta,
} from "./core.js";
import { enterMirrorFullscreen, initMirror, setMirrorActive } from "./mirror.js?v=20261226b";

const VISION_URL = new URL("./vendor/mediapipe/vision_bundle.mjs", import.meta.url).href;
const WASM_URL = new URL("./vendor/mediapipe/wasm", import.meta.url).href;
const MODEL_URL = new URL("./vendor/models/pose_landmarker_lite.task", import.meta.url).href;
const HISTORY_KEY = "align.recentScreenings.v1";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const STABLE_TARGET_MS = 1500;
const VERTICAL_TOLERANCE_DEG = 5;
const STABLE_MOVEMENT_THRESHOLD = 0.009;

const API_BASE = (() => {
  if (typeof window.POSTURE_API_BASE === "string") return window.POSTURE_API_BASE.replace(/\/$/, "");
  if (["http:", "https:"].includes(location.protocol)) return "";
  return "http://127.0.0.1:8000";
})();

const $ = (id) => document.getElementById(id);
const elements = {
  main: $("main"),
  globalAlert: $("globalAlert"),
  globalAlertText: $("globalAlertText"),
  dismissAlert: $("dismissAlert"),
  apiStatus: $("apiStatus"),
  apiStatusText: $("apiStatusText"),
  historyList: $("historyList"),
  demoReportButton: $("demoReportButton"),
  captureHelpButton: $("captureHelpButton"),
  helpDialog: $("helpDialog"),
  closeHelpButton: $("closeHelpButton"),
  video: $("video"),
  cameraCanvas: $("cameraCanvas"),
  cameraStage: $("cameraStage"),
  cameraEmpty: $("cameraEmpty"),
  cameraModeText: $("cameraModeText"),
  cameraResolution: $("cameraResolution"),
  startCameraButton: $("startCameraButton"),
  switchCameraButton: $("switchCameraButton"),
  calibrateButton: $("calibrateButton"),
  shutterButton: $("shutterButton"),
  uploadButton: $("uploadButton"),
  photoInput: $("photoInput"),
  cameraHint: $("cameraHint"),
  captureToast: $("captureToast"),
  countdownBadge: $("countdownBadge"),
  countdownNumber: $("countdownNumber"),
  pitchValue: $("pitchValue"),
  rollValue: $("rollValue"),
  stableValue: $("stableValue"),
  qualityScore: $("qualityScore"),
  qualityModel: $("qualityModel"),
  qualityVertical: $("qualityVertical"),
  qualityBody: $("qualityBody"),
  qualityStable: $("qualityStable"),
  demoCaptureButton: $("demoCaptureButton"),
  manualCalibrationButton: $("manualCalibrationButton"),
  mobileLiveStatus: $("mobileLiveStatus"),
  mobileQualityVertical: $("mobileQualityVertical"),
  mobileQualityBody: $("mobileQualityBody"),
  mobileQualityKeys: $("mobileQualityKeys"),
  mobileQualityStable: $("mobileQualityStable"),
  liveHead: $("liveHead"),
  liveShoulder: $("liveShoulder"),
  liveTrunk: $("liveTrunk"),
  livePelvis: $("livePelvis"),
  liveKnee: $("liveKnee"),
  controlPairBadge: $("controlPairBadge"),
  controlConnectionBadge: $("controlConnectionBadge"),
  controlSessionCode: $("controlSessionCode"),
  controlQrImage: $("controlQrImage"),
  controlQrFallback: $("controlQrFallback"),
  controlBaseUrl: $("controlBaseUrl"),
  refreshControlPair: $("refreshControlPair"),
  copyControlLink: $("copyControlLink"),
  controlLinkHint: $("controlLinkHint"),
  controlLastCommand: $("controlLastCommand"),
  controlCommandHint: $("controlCommandHint"),
  controlDashboard: $("controlDashboard"),
  controlSensorTile: $("controlSensorTile"),
  controlSensorValue: $("controlSensorValue"),
  controlSensorDetail: $("controlSensorDetail"),
  controlBodyTile: $("controlBodyTile"),
  controlBodyValue: $("controlBodyValue"),
  controlBodyDetail: $("controlBodyDetail"),
  controlPointsTile: $("controlPointsTile"),
  controlPointsValue: $("controlPointsValue"),
  controlPointsDetail: $("controlPointsDetail"),
  controlStableTile: $("controlStableTile"),
  controlStableValue: $("controlStableValue"),
  controlStableDetail: $("controlStableDetail"),
  controlCameraState: $("controlCameraState"),
  controlLiveHead: $("controlLiveHead"),
  controlLiveShoulder: $("controlLiveShoulder"),
  controlLiveTrunk: $("controlLiveTrunk"),
  controlLivePelvis: $("controlLivePelvis"),
  controlLiveKnee: $("controlLiveKnee"),
  controlCommandLog: $("controlCommandLog"),
  analysisOverlay: $("analysisOverlay"),
  reportSubtitle: $("reportSubtitle"),
  reportBadges: $("reportBadges"),
  reportEmpty: $("reportEmpty"),
  reportContent: $("reportContent"),
  scoreRing: $("scoreRing"),
  scoreValue: $("scoreValue"),
  scoreGrade: $("scoreGrade"),
  scoreSummary: $("scoreSummary"),
  scoreMethod: $("scoreMethod"),
  reportTags: $("reportTags"),
  overlayImage: $("overlayImage"),
  overlayQuality: $("overlayQuality"),
  metricList: $("metricList"),
  radarChart: $("radarChart"),
  planTitle: $("planTitle"),
  planSummary: $("planSummary"),
  planDuration: $("planDuration"),
  planExercises: $("planExercises"),
  reportDisclaimer: $("reportDisclaimer"),
  trainingTitle: $("trainingTitle"),
  trainingSubtitle: $("trainingSubtitle"),
  trainingDurationBadge: $("trainingDurationBadge"),
  trainingEmpty: $("trainingEmpty"),
  trainingContent: $("trainingContent"),
  exerciseIndex: $("exerciseIndex"),
  exerciseGoal: $("exerciseGoal"),
  exerciseSets: $("exerciseSets"),
  exerciseName: $("exerciseName"),
  exerciseCues: $("exerciseCues"),
  exerciseGlyph: document.querySelector(".exercise-glyph"),
  timerValue: $("timerValue"),
  timerLabel: $("timerLabel"),
  timerProgress: $("timerProgress"),
  previousExercise: $("previousExercise"),
  toggleExercise: $("toggleExercise"),
  nextExercise: $("nextExercise"),
  trainingSafety: $("trainingSafety"),
  completedCount: $("completedCount"),
  exerciseList: $("exerciseList"),
};

const state = {
  view: "home",
  apiOnline: false,
  wechatWarned: false,
  vision: null,
  poseLandmarker: null,
  imageLandmarker: null,
  drawingUtils: null,
  PoseLandmarkerClass: null,
  modelPromise: null,
  mediaStream: null,
  running: false,
  starting: false,
  animationId: 0,
  lastHudAt: 0,
  lastVideoTime: -1,
  latestLandmarks: null,
  previousLandmarks: null,
  latestPose: null,
  facingMode: "user",
  stableSince: null,
  stableMs: 0,
  countdownTimer: null,
  countdownActive: false,
  captureInFlight: false,
  sensor: {
    enabled: false,
    calibrating: false,
    calibrated: false,
    raw: null,
    baseline: null,
    lastEventAt: 0,
    kind: null,
    orientationBound: false,
    motionBound: false,
    manualOverride: false,
    source: "demo",
  },
  report: null,
  training: {
    plan: null,
    index: 0,
    remaining: 0,
    running: false,
    timer: null,
    completed: new Set(),
  },
  control: {
    phoneSessionId: null,
    phoneLoopTimer: null,
    phoneSending: false,
    phoneAckCommandIds: [],
    phoneMessage: "",
    controllerSessionId: null,
    controllerPollTimer: null,
    controllerPolling: false,
    controllerWasOnline: false,
    baseUrl: "",
    link: "",
    logs: [],
  },
};

class ApiRequestError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.body = body;
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showAlert(message) {
  elements.globalAlertText.textContent = message;
  elements.globalAlert.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function hideAlert() {
  elements.globalAlert.hidden = true;
}

function setApiStatus(status, text) {
  elements.apiStatus.className = `api-status ${status}`;
  elements.apiStatusText.textContent = text;
}

function setQuality(element, status, detail) {
  element.dataset.state = status;
  element.querySelector("small").textContent = detail;
}

function updateQualityScore() {
  const items = [
    elements.qualityModel,
    elements.qualityVertical,
    elements.qualityBody,
    elements.qualityStable,
  ];
  elements.qualityScore.textContent = `${items.filter((item) => item.dataset.state === "pass").length} / 4`;
}

function setMobileQuality(element, state, value, detail) {
  element.dataset.state = state;
  element.querySelector("strong").textContent = value;
  element.querySelector("small").textContent = detail;
}

function setLiveMetric(element, value, threshold) {
  const valid = Number.isFinite(value);
  element.textContent = valid ? `${value.toFixed(1)}°` : "—";
  element.parentElement.classList.toggle("over", valid && value > threshold);
}

function renderMobileHud(landmarks = state.latestLandmarks) {
  const pose = state.latestPose;
  const values = sensorValues();
  if (state.sensor.manualOverride) {
    setMobileQuality(elements.mobileQualityVertical, "pass", "演示校验", "未验证真实倾角");
  } else if (!values) {
    setMobileQuality(elements.mobileQualityVertical, "idle", "待校准", "俯仰 — · 横滚 —");
  } else {
    const vertical = verticalReady();
    setMobileQuality(
      elements.mobileQualityVertical,
      vertical ? "pass" : "fail",
      vertical ? "已通过" : "请调平",
      `俯仰 ${values.pitch.toFixed(1)}° · 横滚 ${values.roll.toFixed(1)}°`,
    );
  }

  if (!pose || !pose.keypoints?.length) {
    setMobileQuality(elements.mobileQualityBody, "idle", "等待入镜", "高度需达到 60%");
    setMobileQuality(elements.mobileQualityKeys, "idle", "0 / 10", "耳、肩、髋、膝、踝");
    setMobileQuality(elements.mobileQualityStable, "idle", "0.0 / 1.5s", "保持自然站立");
    elements.mobileLiveStatus.textContent = "等待入镜";
    ["liveHead", "liveShoulder", "liveTrunk", "livePelvis", "liveKnee"].forEach((key) => setLiveMetric(elements[key], null, 0));
    return;
  }

  const heightPercent = Math.round(pose.heightRatio * 100);
  if (pose.ready) {
    setMobileQuality(elements.mobileQualityBody, "pass", "已入框", `全身高度 ${heightPercent}%`);
  } else {
    const bodyValue = pose.missing.length ? "关键点遮挡" : "高度不足";
    const bodyDetail = pose.missing.length ? `${pose.missing.length} 个必需点无效` : `${heightPercent}% · 需 ≥60%`;
    setMobileQuality(elements.mobileQualityBody, "fail", bodyValue, bodyDetail);
  }

  const validPointCount = Math.max(0, REQUIRED_POINTS.length - pose.missing.length);
  setMobileQuality(
    elements.mobileQualityKeys,
    validPointCount === REQUIRED_POINTS.length ? "pass" : "fail",
    `${validPointCount} / ${REQUIRED_POINTS.length}`,
    validPointCount === REQUIRED_POINTS.length ? "必需关键点完整" : `${pose.missing.length} 个点需要调整`,
  );

  if (pose.ready && state.stableMs >= STABLE_TARGET_MS) {
    setMobileQuality(elements.mobileQualityStable, "pass", `${(state.stableMs / 1000).toFixed(1)}s`, "稳定时间已满足");
  } else if (pose.ready) {
    setMobileQuality(
      elements.mobileQualityStable,
      "idle",
      `${(state.stableMs / 1000).toFixed(1)} / 1.5s`,
      state.countdownActive ? "倒计时中，请保持不动" : "保持自然站立",
    );
  } else {
    setMobileQuality(elements.mobileQualityStable, "idle", "0.0 / 1.5s", "等待全身入框");
  }

  if (state.countdownActive) {
    elements.mobileLiveStatus.textContent = "准备拍摄";
  } else if (pose.ready && verticalReady() && state.stableMs >= STABLE_TARGET_MS) {
    elements.mobileLiveStatus.textContent = "条件满足";
  } else if (!pose.ready) {
    elements.mobileLiveStatus.textContent = "调整入框";
  } else if (!verticalReady()) {
    elements.mobileLiveStatus.textContent = "等待竖直校准";
  } else {
    elements.mobileLiveStatus.textContent = "保持站立稳定";
  }

  const metrics = calculateLivePostureMetrics(landmarks);
  setLiveMetric(elements.liveHead, metrics.head, 3);
  setLiveMetric(elements.liveShoulder, metrics.shoulder, 3);
  setLiveMetric(elements.liveTrunk, metrics.trunk, 3);
  setLiveMetric(elements.livePelvis, metrics.pelvis, 3);
  setLiveMetric(elements.liveKnee, metrics.knee, 5);
}

function showCaptureToast(message, isError = false) {
  if (state.control.phoneSessionId) state.control.phoneMessage = message;
  elements.captureToast.textContent = message;
  elements.captureToast.classList.toggle("error", isError);
  elements.captureToast.hidden = false;
  window.clearTimeout(showCaptureToast.timeout);
  showCaptureToast.timeout = window.setTimeout(() => {
    elements.captureToast.hidden = true;
  }, 4400);
}

function speak(message) {
  if (!("speechSynthesis" in window) || document.visibilityState !== "visible") return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = "zh-CN";
  utterance.rate = 0.95;
  utterance.volume = 0.75;
  window.speechSynthesis.speak(utterance);
}

function stopSpeech() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

function navigate(route, options = {}) {
  const validRoute = ["home", "capture", "report", "training", "mirror", "control"].includes(route) ? route : "home";
  const previousRoute = state.view;
  if (state.view === "capture" && validRoute !== "capture") {
    stopCamera();
  }
  if (state.view === "training" && validRoute !== "training") {
    pauseTrainingTimer();
  }
  if (previousRoute === "control" && validRoute !== "control") {
    stopControlConsole();
  }
  if (previousRoute === "mirror" && validRoute !== "mirror") {
    setMirrorActive(false);
  }
  state.view = validRoute;
  document.body.dataset.view = validRoute;
  document.querySelectorAll("[data-view]").forEach((view) => {
    view.classList.toggle("active", view.dataset.view === validRoute);
  });
  document.querySelectorAll("[data-route]").forEach((button) => {
    if (button.classList.contains("nav-item")) {
      button.classList.toggle("active", button.dataset.route === validRoute);
    }
  });
  if (validRoute === "report") renderReportState();
  if (validRoute === "training") renderTrainingState();
  if (validRoute === "control" && previousRoute !== "control") {
    startControlConsole();
  }
  if (validRoute === "mirror") {
    setMirrorActive(true);
    if (options.userGesture) {
      // 浏览器只允许在真实点击等用户手势中进入原生全屏；失败时保留大屏布局。
      enterMirrorFullscreen({ userInitiated: true }).catch(() => {});
    }
  }
  if (!options.preserveScroll) window.scrollTo({ top: 0, behavior: options.instant ? "auto" : "smooth" });
  if (options.hash !== false) {
    history.replaceState(null, "", `${location.search}#${validRoute}`);
  }
}

async function apiRequest(path, options = {}, timeoutMs = 45000) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (!response.ok) {
      throw new ApiRequestError(
        body?.message || `分析服务返回 HTTP ${response.status}`,
        response.status,
        body,
      );
    }
    return body;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new ApiRequestError("分析超时，请检查网络后重试。", 0, null);
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function checkApiHealth() {
  setApiStatus("", "检查分析服务");
  try {
    const health = await apiRequest("/api/v1/health", {}, 5000);
    state.apiOnline = health.status === "ok";
    setApiStatus("ready", `分析服务就绪 · ${health.algorithm_version}`);
  } catch {
    state.apiOnline = false;
    setApiStatus("error", "分析服务未连接");
  }
}

function qualityIssueMessage(error) {
  if (!error) return "无法完成分析，请稍后重试。";
  if (error.status === 0) {
    return `${error.message} 请确认分析服务已启动，并允许当前页面访问 ${API_BASE || location.origin}。`;
  }
  if (error.body?.code === "QUALITY_FAILED") {
    const details = (error.body.details || []).map((item) => item.message).filter(Boolean);
    return details.length ? `照片未通过质控：${details.join(" ")}` : error.message;
  }
  if (error.body?.code === "IMAGE_DIMENSION_MISMATCH") {
    return "图片尺寸与分析坐标不一致，请重新拍摄或选择原图。";
  }
  if (error.body?.code === "IMAGE_TOO_LARGE" || error.body?.code === "INVALID_IMAGE") {
    return "图片无法处理。请选择小于 10 MiB 的 JPEG、PNG 或 WebP 原图。";
  }
  return error.message || "无法完成分析，请稍后重试。";
}

function loadHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveHistory(report) {
  const historyItems = loadHistory();
  const item = {
    id: report.analysis_id,
    date: report.created_at,
    score: report.score.total,
    grade: report.score.grade,
    summary: report.score.summary,
    tags: (report.tags || []).map((tag) => tag.label).join(" · "),
    isDemo: Boolean(report.is_demo),
  };
  const next = [item, ...historyItems.filter((entry) => entry.id !== item.id)].slice(0, 6);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable in private browsing; the report still works.
  }
  renderHistory();
}

function formatDate(value) {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return "刚刚";
  }
}

function renderHistory() {
  const items = loadHistory();
  if (!items.length) {
    elements.historyList.innerHTML = '<div class="history-empty">还没有检测记录。完成第一次分析后，评分与关注标签会保存在本机浏览器。</div>';
    return;
  }
  elements.historyList.innerHTML = items.map((item) => `
    <article class="history-card">
      <div class="history-card-head">
        <span>${escapeHtml(formatDate(item.date))}${item.isDemo ? " · 演示" : ""}</span>
        <b>${escapeHtml(item.score)}</b>
      </div>
      <p>${escapeHtml(item.summary || "体态评估")}</p>
      <small>${escapeHtml(item.tags || "暂无关注标签")}</small>
    </article>
  `).join("");
}

async function prepareModel() {
  if (state.poseLandmarker && state.imageLandmarker) return true;
  if (state.modelPromise) return state.modelPromise;
  setQuality(elements.qualityModel, "idle", "正在加载 MediaPipe");
  elements.startCameraButton.disabled = true;
  state.modelPromise = (async () => {
    try {
      const visionModule = await import(VISION_URL);
      state.PoseLandmarkerClass = visionModule.PoseLandmarker;
      state.vision = await visionModule.FilesetResolver.forVisionTasks(WASM_URL);
      const createLandmarker = async (delegate, runningMode) => state.PoseLandmarkerClass.createFromOptions(state.vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode,
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputSegmentationMasks: false,
      });
      try {
        state.poseLandmarker = await createLandmarker("GPU", "VIDEO");
        state.imageLandmarker = await createLandmarker("GPU", "IMAGE");
      } catch (gpuError) {
        console.warn("GPU inference unavailable, falling back to CPU.", gpuError);
        state.poseLandmarker = await createLandmarker("CPU", "VIDEO");
        state.imageLandmarker = await createLandmarker("CPU", "IMAGE");
      }
      state.drawingUtils = new visionModule.DrawingUtils(elements.cameraCanvas.getContext("2d"));
      setQuality(elements.qualityModel, "pass", "MediaPipe 33 点已就绪");
      updateQualityScore();
      elements.startCameraButton.disabled = false;
      elements.startCameraButton.textContent = state.running ? "关闭相机" : "开启相机";
      return true;
    } catch (error) {
      console.error("MediaPipe initialization failed:", error);
      setQuality(elements.qualityModel, "fail", "模型加载失败");
      elements.startCameraButton.disabled = false;
      elements.startCameraButton.textContent = "重试模型";
      showAlert("识别模型加载失败。请检查网络能否访问 jsDelivr 与 Google Storage，然后再次点击“开启相机”。");
      return false;
    } finally {
      state.modelPromise = null;
      updateQualityScore();
    }
  })();
  return state.modelPromise;
}

function resizeCameraCanvas() {
  const width = elements.video.videoWidth;
  const height = elements.video.videoHeight;
  if (!width || !height) return false;
  elements.cameraCanvas.width = width;
  elements.cameraCanvas.height = height;
  elements.cameraStage.style.setProperty("--camera-aspect", `${width} / ${height}`);
  elements.cameraResolution.textContent = `${width} × ${height}`;
  return true;
}

function mirroredLandmarks(landmarks) {
  return landmarks.map((point) => ({ ...point, x: 1 - point.x }));
}

function drawPreview() {
  const context = elements.cameraCanvas.getContext("2d");
  const width = elements.cameraCanvas.width;
  const height = elements.cameraCanvas.height;
  context.clearRect(0, 0, width, height);
  if (elements.video.readyState < 2) return;
  const mirrorPreview = state.facingMode === "user";
  if (mirrorPreview) {
    context.save();
    context.translate(width, 0);
    context.scale(-1, 1);
    context.drawImage(elements.video, 0, 0, width, height);
    context.restore();
  } else {
    context.drawImage(elements.video, 0, 0, width, height);
  }
  if (!state.latestLandmarks) return;

  const points = mirrorPreview ? mirroredLandmarks(state.latestLandmarks) : state.latestLandmarks;
  state.drawingUtils.drawConnectors(points, state.PoseLandmarkerClass.POSE_CONNECTIONS, {
    color: "rgba(186, 243, 214, 0.88)",
    lineWidth: Math.max(2, width / 420),
  });
  state.drawingUtils.drawLandmarks(points, {
    color: "#fffdf8",
    fillColor: "#17654f",
    lineWidth: 1,
    radius: Math.max(2, width / 520),
  });

  for (const [name, indexes] of [["left", [7, 11]], ["right", [8, 12]]]) {
    const ear = points[indexes[0]];
    const shoulder = points[indexes[1]];
    if (!ear || !shoulder) continue;
    const angle = calculateEarShoulderAngle(ear, shoulder, false);
    const over = angle !== null && angle > 12;
    context.save();
    context.setLineDash([7, 6]);
    context.lineWidth = 2;
    context.strokeStyle = over ? "#ffc5bc" : "#8fdfbd";
    context.beginPath();
    context.moveTo(ear.x * width, ear.y * height);
    context.lineTo(shoulder.x * width, shoulder.y * height);
    context.stroke();
    context.restore();
  }
}

function resetStability() {
  state.stableSince = null;
  state.stableMs = 0;
  elements.stableValue.textContent = "0.0s";
  setQuality(elements.qualityStable, "idle", "保持自然站立");
}

function cancelCountdown() {
  if (!state.countdownActive) return;
  window.clearInterval(state.countdownTimer);
  state.countdownTimer = null;
  state.countdownActive = false;
  elements.countdownBadge.hidden = true;
  stopSpeech();
}

function sensorValues() {
  if (!state.sensor.calibrated || !state.sensor.raw || !state.sensor.baseline) return null;
  return {
    pitch: normalizeAngleDelta(state.sensor.raw.beta - state.sensor.baseline.beta),
    roll: normalizeAngleDelta(state.sensor.raw.gamma - state.sensor.baseline.gamma),
  };
}

function verticalReady() {
  const values = sensorValues();
  return Boolean(values)
    && Math.abs(values.pitch) <= VERTICAL_TOLERANCE_DEG
    && Math.abs(values.roll) <= VERTICAL_TOLERANCE_DEG;
}

function updateVerticalQuality() {
  const values = sensorValues();
  if (!values) {
    elements.pitchValue.textContent = "—";
    elements.rollValue.textContent = "—";
    setQuality(elements.qualityVertical, "idle", state.sensor.enabled ? "等待校准" : "请先校准");
    return;
  }
  if (state.sensor.manualOverride) {
    elements.pitchValue.textContent = "演示";
    elements.rollValue.textContent = "演示";
    setQuality(elements.qualityVertical, "pass", "演示校验（未验证真实倾角）");
    renderMobileHud();
    return;
  }
  elements.pitchValue.textContent = `${values.pitch.toFixed(1)}°`;
  elements.rollValue.textContent = `${values.roll.toFixed(1)}°`;
  const passed = verticalReady();
  setQuality(
    elements.qualityVertical,
    passed ? "pass" : "fail",
    passed ? "俯仰与横滚均在 5° 内" : "请调整手机至竖直",
  );
  renderMobileHud();
}

function updatePoseQuality(pose) {
  if (!pose || !pose.keypoints.length) {
    setQuality(elements.qualityBody, "idle", "等待检测");
    elements.cameraHint.textContent = "请让头顶到脚踝完整进入画面。";
    return;
  }
  if (pose.ready) {
    const heightPercent = Math.round(pose.heightRatio * 100);
    setQuality(elements.qualityBody, "pass", `全身入框 · 高度占 ${heightPercent}%`);
    elements.cameraHint.textContent = "关键点完整。自然站立，等待稳定后会自动倒计时。";
  } else {
    const detail = pose.missing.length
      ? "耳、肩、髋、膝或踝点被遮挡"
      : `请后退或抬高镜头，全身高度需 ≥60%`;
    setQuality(elements.qualityBody, "fail", detail);
    elements.cameraHint.textContent = "请确保头顶、双脚和身体两侧没有裁切，并避免衣物或头发遮挡关节。";
  }
}

function updateStability(landmarks, pose) {
  if (!pose?.ready) {
    state.previousLandmarks = landmarks;
    resetStability();
    cancelCountdown();
    return;
  }
  const delta = movementDelta(landmarks, state.previousLandmarks);
  if (Number.isFinite(delta) && delta <= STABLE_MOVEMENT_THRESHOLD) {
    if (state.stableSince === null) state.stableSince = performance.now();
    state.stableMs = performance.now() - state.stableSince;
  } else {
    state.stableSince = null;
    state.stableMs = 0;
    cancelCountdown();
  }
  state.previousLandmarks = landmarks;
  elements.stableValue.textContent = `${(state.stableMs / 1000).toFixed(1)}s`;
  if (state.stableMs >= STABLE_TARGET_MS) {
    setQuality(elements.qualityStable, "pass", "稳定时间已满足");
    maybeStartCountdown();
  } else if (state.stableMs > 250) {
    setQuality(elements.qualityStable, "idle", `保持不动 · ${(state.stableMs / 1000).toFixed(1)} / 1.5s`);
  } else {
    setQuality(elements.qualityStable, "idle", "保持自然站立");
  }
}

function updateMeasurementState(landmarks) {
  if (!landmarks) {
    state.latestPose = null;
    elements.shutterButton.disabled = true;
    updatePoseQuality(null);
    resetStability();
    cancelCountdown();
    updateQualityScore();
    renderMobileHud(null);
    return;
  }
  const pose = evaluatePose(landmarks);
  state.latestPose = pose;
  updatePoseQuality(pose);
  updateStability(landmarks, pose);
  const sensorOk = verticalReady();
  elements.shutterButton.disabled = !(pose.ready && sensorOk) || state.captureInFlight;
  updateQualityScore();
  renderMobileHud(landmarks);
}

function maybeStartCountdown() {
  if (
    state.countdownActive
    || state.captureInFlight
    || !state.latestPose?.ready
    || !verticalReady()
    || state.view !== "capture"
  ) return;

  state.countdownActive = true;
  let count = 3;
  elements.countdownNumber.textContent = String(count);
  elements.countdownBadge.hidden = false;
  speak("请保持不动，3");
  state.countdownTimer = window.setInterval(() => {
    count -= 1;
    if (count <= 0) {
      elements.countdownNumber.textContent = "✓";
      speak("拍摄");
      window.clearInterval(state.countdownTimer);
      state.countdownTimer = null;
      elements.countdownBadge.hidden = true;
      state.countdownActive = false;
      captureVideoFrame();
      return;
    }
    elements.countdownNumber.textContent = String(count);
    speak(String(count));
  }, 1000);
}

function renderLoop() {
  if (!state.running) return;
  try {
    if (elements.video.readyState >= 2 && elements.video.currentTime !== state.lastVideoTime) {
      state.lastVideoTime = elements.video.currentTime;
      const result = state.poseLandmarker.detectForVideo(elements.video, performance.now());
      state.latestLandmarks = result.landmarks?.[0] ?? null;
      updateMeasurementState(state.latestLandmarks);
    }
    drawPreview();
    state.animationId = requestAnimationFrame(renderLoop);
  } catch (error) {
    console.error("Pose detection loop failed:", error);
    stopCamera();
    showAlert("实时检测中断。请关闭其他占用摄像头的应用后重试；若持续失败，请换用最新版 Chrome、Edge 或 Safari。");
  }
}

async function startCamera() {
  if (state.running || state.starting) return;
  state.starting = true;
  hideAlert();
  const ready = await prepareModel();
  if (!ready) {
    state.starting = false;
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    showAlert("当前浏览器无法调用摄像头。请通过 localhost/HTTPS 使用最新版 Chrome、Edge 或 Safari。");
    state.starting = false;
    return;
  }
  if (!state.wechatWarned && /MicroMessenger/i.test(navigator.userAgent)) {
    state.wechatWarned = true;
    showAlert("你正在微信内置浏览器中打开。若摄像头或姿态数值不可用，请点右上角“…”选择“在默认浏览器中打开”，再使用 Safari 或 Chrome。");
  }
  elements.startCameraButton.disabled = true;
  elements.startCameraButton.textContent = "请求相机权限…";
  try {
    state.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: state.facingMode },
        width: { ideal: 1280 },
        height: { ideal: 960 },
        frameRate: { ideal: 24, max: 30 },
      },
    });
    await new Promise((resolve, reject) => {
      elements.video.onloadedmetadata = async () => {
        try {
          await elements.video.play();
          resolve();
        } catch (error) {
          reject(error);
        }
      };
      elements.video.onerror = () => reject(new Error("视频流加载失败"));
      elements.video.srcObject = state.mediaStream;
    });
    if (!resizeCameraCanvas()) throw new Error("摄像头没有返回有效画面尺寸");
    const videoTrack = state.mediaStream.getVideoTracks()[0];
    const actualFacing = videoTrack?.getSettings?.().facingMode;
    if (actualFacing === "user" || actualFacing === "environment") {
      state.facingMode = actualFacing;
    }
    elements.cameraEmpty.hidden = true;
    elements.cameraModeText.textContent = state.facingMode === "user" ? "前镜头实时检测" : "后镜头实时检测";
    elements.cameraModeText.parentElement.parentElement.classList.add("live");
    state.running = true;
    state.lastVideoTime = -1;
    state.latestLandmarks = null;
    state.previousLandmarks = null;
    resetStability();
    elements.startCameraButton.disabled = false;
    elements.startCameraButton.textContent = "关闭相机";
    elements.switchCameraButton.disabled = false;
    elements.switchCameraButton.textContent = state.facingMode === "user" ? "切换后镜头" : "切换前镜头";
    elements.calibrateButton.disabled = false;
    elements.uploadButton.disabled = false;
    videoTrack?.addEventListener("ended", () => {
      if (state.running) {
        stopCamera();
        showAlert("摄像头连接已结束。请重新开启相机。");
      }
    }, { once: true });
    state.animationId = requestAnimationFrame(renderLoop);
  } catch (error) {
    console.error("Camera startup failed:", error);
    state.mediaStream?.getTracks().forEach((track) => track.stop());
    state.mediaStream = null;
    elements.video.srcObject = null;
    showAlert(cameraErrorMessage(error));
    elements.startCameraButton.disabled = false;
    elements.startCameraButton.textContent = "开启相机";
  } finally {
    state.starting = false;
  }
}

function cameraErrorMessage(error) {
  const messages = {
    NotAllowedError: "摄像头权限被拒绝。请在浏览器地址栏的相机权限中允许访问，然后重试。",
    NotFoundError: "未检测到可用摄像头。请连接相机或换用带摄像头的设备。",
    NotReadableError: "摄像头暂时无法读取，可能正被其他应用占用。",
    OverconstrainedError: "摄像头不支持请求的视频规格，请更换设备后重试。",
    SecurityError: "浏览器阻止了摄像头访问。请通过 localhost 或 HTTPS 打开页面。",
  };
  return messages[error?.name] || `无法开启摄像头：${error?.message || "请检查设备权限"}`;
}

function stopCamera() {
  state.running = false;
  cancelAnimationFrame(state.animationId);
  cancelCountdown();
  state.mediaStream?.getTracks().forEach((track) => track.stop());
  state.mediaStream = null;
  elements.video.pause();
  elements.video.srcObject = null;
  const context = elements.cameraCanvas.getContext("2d");
  context.clearRect(0, 0, elements.cameraCanvas.width, elements.cameraCanvas.height);
  elements.cameraEmpty.hidden = false;
  elements.cameraModeText.textContent = "相机未开启";
  elements.cameraModeText.parentElement.parentElement.classList.remove("live");
  elements.cameraResolution.textContent = "—";
  elements.startCameraButton.disabled = !(state.poseLandmarker && state.imageLandmarker);
  elements.startCameraButton.textContent = state.poseLandmarker ? "开启相机" : "重试模型";
  elements.switchCameraButton.disabled = true;
  elements.calibrateButton.disabled = true;
  elements.shutterButton.disabled = true;
  state.latestLandmarks = null;
  state.latestPose = null;
  state.previousLandmarks = null;
  resetStability();
  setQuality(elements.qualityBody, "idle", "等待检测");
  updateQualityScore();
  renderMobileHud(null);
}

async function switchCamera() {
  if (!state.running || state.starting) return;
  const previousFacing = state.facingMode;
  state.facingMode = previousFacing === "user" ? "environment" : "user";
  showCaptureToast(state.facingMode === "environment" ? "正在切换后镜头…" : "正在切换前镜头…");
  stopCamera();
  await startCamera();
  if (!state.running) {
    state.facingMode = previousFacing;
    showAlert("切换镜头失败。若手机浏览器没有授予第二个镜头权限，请回到“开启相机”重试。");
  }
}

function cameraCaptureMetadata(demo = false) {
  const values = sensorValues();
  if (demo || !values) {
    return {
      pitch_deg: 0,
      roll_deg: 0,
      stable_ms: 1800,
      alignment_passed: true,
      sensor_source: "demo",
    };
  }
  return {
    pitch_deg: Number(values.pitch.toFixed(2)),
    roll_deg: Number(values.roll.toFixed(2)),
    stable_ms: Math.round(state.stableMs),
    alignment_passed: verticalReady() && state.stableMs >= 800,
    sensor_source: "gravity_only",
  };
}

function createRawVideoCanvas() {
  const width = elements.video.videoWidth;
  const height = elements.video.videoHeight;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(elements.video, 0, 0, width, height);
  return canvas;
}

async function captureVideoFrame({ demo = false } = {}) {
  if (state.captureInFlight) return;
  if (!state.latestLandmarks || !state.latestPose?.ready) {
    showCaptureToast("关键点尚未完整，请让全身进入画面后再拍摄。", true);
    return;
  }
  if (!demo && !verticalReady()) {
    showCaptureToast("手机尚未通过竖直校准。请固定手机、点击“校准竖直”后再拍。", true);
    return;
  }
  state.captureInFlight = true;
  cancelCountdown();
  elements.shutterButton.disabled = true;
  const canvas = createRawVideoCanvas();
  const keypoints = mapMediaPipeToCoco(state.latestLandmarks, canvas.width, canvas.height);
  const isDemoCapture = demo || state.sensor.manualOverride;
  const capture = cameraCaptureMetadata(isDemoCapture);
  const payload = {
    image_base64: canvasToJpegDataUrl(canvas, 0.9),
    image_width: canvas.width,
    image_height: canvas.height,
    view: "front",
    keypoints,
    capture,
    pose_model: MODEL_VERSION,
    demo: isDemoCapture,
  };
  stopCamera();
  await submitAnalysis(payload);
}

async function submitAnalysis(payload) {
  elements.analysisOverlay.hidden = false;
  hideAlert();
  try {
    const result = await apiRequest("/api/v1/analyses", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.report = result;
    renderReport(result);
    saveHistory(result);
    setApiStatus("ready", "分析完成");
    navigate("report");
  } catch (error) {
    console.error("Analysis failed:", error);
    showAlert(qualityIssueMessage(error));
    setApiStatus(state.apiOnline ? "ready" : "error", state.apiOnline ? "分析服务就绪" : "分析服务未连接");
    if (state.view === "capture") {
      showCaptureToast(qualityIssueMessage(error), true);
    }
  } finally {
    elements.analysisOverlay.hidden = true;
    state.captureInFlight = false;
    elements.shutterButton.disabled = true;
  }
}

async function requestSensorPermission(eventConstructor) {
  if (typeof eventConstructor?.requestPermission !== "function") return true;
  try {
    return await eventConstructor.requestPermission() === "granted";
  } catch {
    return false;
  }
}

async function waitForSensor(timeoutMs) {
  const start = performance.now();
  while (performance.now() - start < timeoutMs && !state.sensor.raw) {
    await new Promise((resolve) => setTimeout(resolve, 70));
  }
  return Boolean(state.sensor.raw);
}

async function enableOrientationSensor() {
  if ("DeviceOrientationEvent" in window) {
    const allowed = await requestSensorPermission(DeviceOrientationEvent);
    if (allowed) {
      if (!state.sensor.orientationBound) {
        window.addEventListener("deviceorientation", handleOrientation, true);
        state.sensor.orientationBound = true;
        state.sensor.enabled = true;
      }
      if (await waitForSensor(900)) return true;
    }
  }

  if ("DeviceMotionEvent" in window) {
    const allowed = await requestSensorPermission(DeviceMotionEvent);
    if (allowed) {
      if (!state.sensor.motionBound) {
        window.addEventListener("devicemotion", handleMotion, true);
        state.sensor.motionBound = true;
        state.sensor.enabled = true;
      }
      if (await waitForSensor(1100)) return true;
    }
  }
  return false;
}

function recordSensorReading(beta, gamma, kind) {
  state.sensor.raw = { beta, gamma };
  state.sensor.kind = kind;
  state.sensor.lastEventAt = performance.now();
  if (state.sensor.calibrated) updateVerticalQuality();
}

function handleOrientation(event) {
  if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
  recordSensorReading(event.beta, event.gamma, "orientation");
}

function handleMotion(event) {
  const gravity = event.accelerationIncludingGravity;
  if (!gravity) return;
  const x = Number(gravity.x);
  const y = Number(gravity.y);
  const z = Number(gravity.z);
  if (![x, y, z].every(Number.isFinite)) return;
  const pitch = Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI;
  const roll = Math.atan2(x, Math.hypot(y, z)) * 180 / Math.PI;
  recordSensorReading(pitch, roll, "motion");
}

async function calibrateVertical() {
  elements.calibrateButton.disabled = true;
  elements.calibrateButton.textContent = "正在读取重力…";
  try {
    const available = await enableOrientationSensor();
    if (!available) {
      setQuality(elements.qualityVertical, "fail", "设备未提供姿态传感器");
      elements.manualCalibrationButton.hidden = false;
      const inWeChat = /MicroMessenger/i.test(navigator.userAgent);
      showCaptureToast(
        inWeChat
          ? "微信内置浏览器可能限制姿态传感器。请点右上角“…”选择在 Safari 或 Chrome 中打开。"
          : "未读取到设备姿态。可点下方“使用演示校验继续拍摄”，或改用 Safari/Chrome。",
        true,
      );
      return;
    }
    state.sensor.manualOverride = false;
    state.sensor.baseline = { ...state.sensor.raw };
    state.sensor.calibrated = true;
    elements.manualCalibrationButton.hidden = true;
    updateVerticalQuality();
    showCaptureToast("校准完成。手机保持不动，系统会在站立稳定后自动倒计时。");
  } finally {
    elements.calibrateButton.disabled = !state.running;
    elements.calibrateButton.textContent = "重新校准";
    updateQualityScore();
  }
}

function useManualCalibration() {
  if (!state.running) {
    showCaptureToast("请先开启相机，再使用演示校验。", true);
    return;
  }
  state.sensor.manualOverride = true;
  state.sensor.calibrated = true;
  state.sensor.raw = { beta: 0, gamma: 0 };
  state.sensor.baseline = { beta: 0, gamma: 0 };
  state.sensor.source = "demo";
  elements.manualCalibrationButton.hidden = true;
  updateVerticalQuality();
  updateQualityScore();
  showCaptureToast("已启用演示校验：仍会检测真实人体关键点，但报告会标注为演示数据。");
}

async function handlePhotoUpload(file) {
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    showAlert("仅支持 JPEG、PNG 或 WebP 图片。");
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showAlert("图片超过 10 MiB，请选择较小的原图。");
    return;
  }
  stopCamera();
  elements.analysisOverlay.hidden = false;
  hideAlert();
  try {
    const ready = await prepareModel();
    if (!ready) throw new Error("识别模型未就绪");
    const image = await loadImageFile(file);
    const maxSide = 2048;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.round(image.naturalWidth * scale);
    const height = Math.round(image.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(image, 0, 0, width, height);
    const result = state.imageLandmarker.detect(canvas);
    const landmarks = result.landmarks?.[0];
    if (!landmarks) throw new Error("照片中没有识别到人体，请选择正面全身照。");
    const pose = evaluatePose(landmarks);
    if (!pose.ready) {
      const reason = pose.missing.length
        ? "耳、肩、髋、膝或踝关键点被遮挡，或置信度不足。"
        : "人体未完整进入画面，或全身高度不足画面的 60%。";
      throw new Error(`照片未通过质控：${reason}`);
    }
    const payload = {
      image_base64: canvasToJpegDataUrl(canvas, 0.92),
      image_width: width,
      image_height: height,
      view: "front",
      keypoints: mapMediaPipeToCoco(landmarks, width, height),
      capture: {
        pitch_deg: 0,
        roll_deg: 0,
        stable_ms: 1800,
        alignment_passed: true,
        sensor_source: "demo",
      },
      pose_model: MODEL_VERSION,
      demo: true,
    };
    await submitAnalysis(payload);
  } catch (error) {
    console.error("Photo analysis failed:", error);
    showAlert(error instanceof ApiRequestError ? qualityIssueMessage(error) : error.message);
  } finally {
    elements.analysisOverlay.hidden = true;
    elements.photoInput.value = "";
  }
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("图片无法读取，请换一张原图。"));
    };
    image.src = url;
  });
}

function createDemoCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 1280;
  const context = canvas.getContext("2d");
  const background = context.createLinearGradient(0, 0, 720, 1280);
  background.addColorStop(0, "#d8e6df");
  background.addColorStop(1, "#b8cdc3");
  context.fillStyle = background;
  context.fillRect(0, 0, 720, 1280);
  context.fillStyle = "rgba(255,255,255,0.32)";
  context.fillRect(0, 0, 720, 260);
  const body = "#78968a";
  context.fillStyle = body;
  context.beginPath();
  context.ellipse(360, 148, 55, 66, 0, 0, Math.PI * 2);
  context.fill();
  context.lineCap = "round";
  context.strokeStyle = body;
  context.lineWidth = 82;
  context.beginPath();
  context.moveTo(360, 218);
  context.lineTo(360, 690);
  context.stroke();
  context.lineWidth = 42;
  context.beginPath();
  context.moveTo(307, 350);
  context.lineTo(235, 675);
  context.moveTo(413, 350);
  context.lineTo(485, 675);
  context.stroke();
  context.lineWidth = 52;
  context.beginPath();
  context.moveTo(315, 690);
  context.lineTo(315, 1180);
  context.moveTo(405, 690);
  context.lineTo(405, 1180);
  context.stroke();
  context.font = "700 22px -apple-system, BlinkMacSystemFont, sans-serif";
  context.fillStyle = "rgba(16,42,36,0.55)";
  context.fillText("ALIGN · DEMO FRAME", 38, 62);
  return canvas;
}

async function runDemoReport() {
  elements.analysisOverlay.hidden = false;
  hideAlert();
  try {
    const canvas = createDemoCanvas();
    const payload = {
      ...createDemoPayload(canvas.width, canvas.height),
      image_base64: canvasToJpegDataUrl(canvas, 0.9),
    };
    const result = await apiRequest("/api/v1/analyses", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.report = result;
    renderReport(result);
    saveHistory(result);
    navigate("report");
  } catch (error) {
    console.error("Demo report failed:", error);
    showAlert(`${qualityIssueMessage(error)} 可在 backend 目录运行：.venv/bin/uvicorn app.main:app --reload --port 8000`);
  } finally {
    elements.analysisOverlay.hidden = true;
  }
}

function renderReportState() {
  if (!state.report) {
    elements.reportEmpty.hidden = false;
    elements.reportContent.hidden = true;
    elements.reportBadges.innerHTML = "";
    elements.reportSubtitle.textContent = "完成一次检测后，这里会展示五项指标与练习建议。";
    return;
  }
  elements.reportEmpty.hidden = true;
  elements.reportContent.hidden = false;
}

function renderReport(report) {
  elements.reportSubtitle.textContent = `${formatDate(report.created_at)} · 编号 ${report.analysis_id.slice(0, 8)}`;
  elements.reportBadges.innerHTML = [
    report.is_demo ? '<span class="soft-badge demo">演示数据</span>' : "",
    `<span class="soft-badge">${escapeHtml(report.view === "front" ? "正面视图" : report.view)}</span>`,
    `<span class="soft-badge">v${escapeHtml(report.algorithm_version)}</span>`,
  ].join("");

  const total = report.score.total;
  elements.scoreRing.style.setProperty("--score", String(total));
  elements.scoreValue.textContent = String(total);
  elements.scoreGrade.textContent = `${report.score.grade} 级`;
  elements.scoreSummary.textContent = report.score.summary;
  elements.scoreMethod.textContent = report.score.method;
  elements.reportTags.innerHTML = report.tags.map((tag) => `
    <span class="tag ${tag.severity === "good" ? "good" : ""}">
      ${escapeHtml(tag.label)}${tag.offset_deg ? ` · ${Number(tag.offset_deg).toFixed(1)}°` : ""}
    </span>
  `).join("");

  elements.overlayImage.src = report.overlay.data_url;
  elements.overlayQuality.textContent = `平均置信度 ${(report.quality.mean_confidence * 100).toFixed(0)}%`;
  elements.metricList.innerHTML = report.metrics.map((metric) => {
    const score = Math.max(0, Math.min(100, metric.score));
    return `
      <article class="metric-row" data-status="${escapeHtml(metric.status)}">
        <div class="metric-name">
          <strong>${escapeHtml(metric.label)}</strong>
          <small>${escapeHtml(metric.description)}</small>
        </div>
        <div class="metric-bar" aria-label="${escapeHtml(metric.label)}得分 ${score}"><i style="width:${score}%"></i></div>
        <div class="metric-status">
          <strong>${Number(metric.offset_deg).toFixed(1)}°</strong>
          <span>${escapeHtml(metric.status_label)}</span>
        </div>
      </article>
    `;
  }).join("");
  renderRadar(report.metrics);

  const plan = report.training_plan;
  elements.planTitle.textContent = plan.title;
  elements.planSummary.textContent = plan.summary;
  elements.planDuration.textContent = String(plan.duration_minutes);
  elements.planExercises.textContent = String(plan.exercises.length);
  elements.reportDisclaimer.textContent = report.disclaimer;
  renderTrainingPlan(plan);
  renderReportState();
}

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  return element;
}

function renderRadar(metrics) {
  const svg = elements.radarChart;
  svg.replaceChildren();
  const centerX = 160;
  const centerY = 145;
  const radius = 96;
  const count = metrics.length;
  const pointAt = (index, value) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / count;
    return [
      centerX + Math.cos(angle) * radius * value,
      centerY + Math.sin(angle) * radius * value,
    ];
  };
  for (const level of [0.25, 0.5, 0.75, 1]) {
    const points = metrics.map((_, index) => pointAt(index, level).join(",")).join(" ");
    svg.append(svgElement("polygon", {
      points,
      fill: "none",
      stroke: level === 1 ? "rgba(16,42,36,0.18)" : "rgba(16,42,36,0.08)",
      "stroke-width": 1,
    }));
  }
  metrics.forEach((metric, index) => {
    const [x, y] = pointAt(index, 1);
    svg.append(svgElement("line", {
      x1: centerX,
      y1: centerY,
      x2: x,
      y2: y,
      stroke: "rgba(16,42,36,0.09)",
      "stroke-width": 1,
    }));
    const labelRadius = radius + 30;
    const labelX = centerX + Math.cos(-Math.PI / 2 + index * Math.PI * 2 / count) * labelRadius;
    const labelY = centerY + Math.sin(-Math.PI / 2 + index * Math.PI * 2 / count) * labelRadius;
    const label = svgElement("text", {
      x: labelX,
      y: labelY,
      "text-anchor": labelX < centerX - 8 ? "end" : labelX > centerX + 8 ? "start" : "middle",
      "dominant-baseline": "middle",
      fill: "#71847e",
      "font-size": 9,
      "font-weight": 700,
    });
    label.textContent = metric.label;
    svg.append(label);
  });
  const values = metrics.map((metric, index) => pointAt(index, Math.max(0.08, metric.score / 100)).join(",")).join(" ");
  svg.append(svgElement("polygon", {
    points: values,
    fill: "rgba(143,223,189,0.32)",
    stroke: "#17654f",
    "stroke-width": 2,
    "stroke-linejoin": "round",
  }));
  metrics.forEach((metric, index) => {
    const [x, y] = pointAt(index, Math.max(0.08, metric.score / 100));
    svg.append(svgElement("circle", {
      cx: x,
      cy: y,
      r: 3,
      fill: "#0e322b",
      stroke: "#fffdf8",
      "stroke-width": 1.5,
    }));
  });
}

function renderTrainingPlan(plan) {
  state.training.plan = plan;
  state.training.index = 0;
  state.training.remaining = plan.exercises[0]?.duration_sec || 0;
  state.training.completed = new Set();
  pauseTrainingTimer();
  elements.trainingTitle.textContent = plan.title;
  elements.trainingSubtitle.textContent = plan.summary;
  elements.trainingDurationBadge.textContent = `${plan.duration_minutes} 分钟 · ${plan.sessions_per_week} 次/周`;
  elements.trainingSafety.textContent = plan.safety_note;
  elements.trainingEmpty.hidden = true;
  elements.trainingContent.hidden = false;
  renderExercise();
}

function renderTrainingState() {
  if (!state.training.plan) {
    elements.trainingEmpty.hidden = false;
    elements.trainingContent.hidden = true;
    elements.trainingDurationBadge.textContent = "等待报告";
    return;
  }
  elements.trainingEmpty.hidden = true;
  elements.trainingContent.hidden = false;
}

const EXERCISE_GLYPHS = {
  neck_mobility: "颈",
  chest_stretch: "胸",
  scapular_retraction: "肩",
  dead_bug: "核",
  side_bridge: "侧",
  glute_bridge: "髋",
  clamshell: "展",
  short_foot: "足",
  sit_to_stand: "站",
  posture_reset: "正",
  walking: "行",
};

function renderExercise() {
  const plan = state.training.plan;
  if (!plan) return;
  const exercise = plan.exercises[state.training.index];
  const total = plan.exercises.length;
  elements.exerciseIndex.textContent = `动作 ${state.training.index + 1} / ${total}`;
  elements.exerciseGoal.textContent = exercise.goal;
  elements.exerciseSets.textContent = `${exercise.sets} 组 · ${exercise.reps}`;
  elements.exerciseName.textContent = exercise.name;
  elements.exerciseGlyph.textContent = EXERCISE_GLYPHS[exercise.id] || "练";
  elements.exerciseCues.innerHTML = exercise.cues.map((cue) => `<li>${escapeHtml(cue)}</li>`).join("");
  elements.exerciseList.innerHTML = plan.exercises.map((item, index) => `
    <button type="button" data-exercise-index="${index}" class="${index === state.training.index ? "active" : ""}">
      <span class="num">${String(index + 1).padStart(2, "0")}</span>
      <span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.reps)}</small></span>
      <span class="${state.training.completed.has(index) ? "done" : ""}">${state.training.completed.has(index) ? "✓" : ""}</span>
    </button>
  `).join("");
  elements.completedCount.textContent = `${state.training.completed.size} 完成`;
  elements.previousExercise.disabled = state.training.index === 0;
  elements.nextExercise.disabled = state.training.index === total - 1;
  elements.timerValue.textContent = formatSeconds(state.training.remaining);
  elements.timerLabel.textContent = state.training.completed.has(state.training.index) ? "本动作已完成" : "准备开始";
  elements.toggleExercise.textContent = state.training.completed.has(state.training.index) ? "再练一次" : "开始计时";
  updateTimerProgress(exercise.duration_sec);
}

function updateTimerProgress(duration) {
  const progress = duration > 0
    ? Math.min(100, Math.max(0, (1 - state.training.remaining / duration) * 100))
    : 0;
  elements.timerProgress.style.width = `${progress}%`;
}

function toggleTrainingTimer() {
  if (!state.training.plan) return;
  const exercise = state.training.plan.exercises[state.training.index];
  if (state.training.completed.has(state.training.index)) {
    state.training.completed.delete(state.training.index);
    state.training.remaining = exercise.duration_sec;
    renderExercise();
  }
  if (state.training.running) {
    pauseTrainingTimer();
    elements.timerLabel.textContent = "已暂停";
    elements.toggleExercise.textContent = "继续计时";
    return;
  }
  state.training.running = true;
  elements.timerLabel.textContent = "保持自然呼吸";
  elements.toggleExercise.textContent = "暂停";
  state.training.timer = window.setInterval(() => {
    state.training.remaining -= 1;
    if (state.training.remaining <= 0) {
      state.training.remaining = 0;
      finishCurrentExercise();
      return;
    }
    elements.timerValue.textContent = formatSeconds(state.training.remaining);
    updateTimerProgress(exercise.duration_sec);
  }, 1000);
}

function pauseTrainingTimer() {
  if (state.training.timer) window.clearInterval(state.training.timer);
  state.training.timer = null;
  state.training.running = false;
}

function finishCurrentExercise() {
  pauseTrainingTimer();
  state.training.completed.add(state.training.index);
  elements.timerValue.textContent = "00:00";
  elements.timerProgress.style.width = "100%";
  elements.timerLabel.textContent = "本动作已完成";
  elements.toggleExercise.textContent = "再练一次";
  renderExercise();
  if (state.training.completed.size === state.training.plan.exercises.length) {
    elements.timerLabel.textContent = "本次训练完成，请缓慢起身";
    speak("本次训练完成，请缓慢起身");
  }
}

function moveExercise(offset) {
  if (!state.training.plan) return;
  pauseTrainingTimer();
  const next = Math.max(0, Math.min(state.training.plan.exercises.length - 1, state.training.index + offset));
  if (next === state.training.index) return;
  state.training.index = next;
  state.training.remaining = state.training.plan.exercises[next].duration_sec;
  renderExercise();
}

function selectExercise(index) {
  if (!state.training.plan) return;
  const parsed = Number(index);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed >= state.training.plan.exercises.length) return;
  pauseTrainingTimer();
  state.training.index = parsed;
  state.training.remaining = state.training.plan.exercises[parsed].duration_sec;
  renderExercise();
}

const CONTROL_ACTION_LABELS = {
  start_camera: "开启手机相机",
  stop_camera: "关闭手机相机",
  switch_camera: "切换前后镜头",
  calibrate: "校准手机竖直",
  manual_calibration: "演示校验继续",
  capture: "立即拍摄并分析",
};

function cleanControlBaseUrl(value) {
  let normalized = String(value || "").trim();
  if (!normalized) return "";
  if (!/^https?:\/\//i.test(normalized)) normalized = `https://${normalized}`;
  return normalized.replace(/\/+$/, "");
}

function defaultControlBaseUrl() {
  if (typeof window.CONTROL_PUBLIC_BASE === "string") {
    return cleanControlBaseUrl(window.CONTROL_PUBLIC_BASE);
  }
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(location.hostname);
  if (["http:", "https:"].includes(location.protocol) && !localHost) return location.origin;
  return cleanControlBaseUrl(localStorage.getItem("align.control.baseUrl") || "");
}

function setControlButtonsEnabled(enabled) {
  document.querySelectorAll("[data-control-action]").forEach((button) => {
    button.disabled = !enabled;
  });
}

function renderControlLog() {
  if (!state.control.logs.length) {
    elements.controlCommandLog.innerHTML = "<span>等待手机连接…</span>";
    return;
  }
  elements.controlCommandLog.innerHTML = state.control.logs.map((entry) => `
    <div class="control-log-entry ${escapeHtml(entry.type)}">
      <span>${escapeHtml(entry.message)}</span>
      <span>${escapeHtml(entry.time)}</span>
    </div>
  `).join("");
}

function appendControlLog(message, type = "") {
  const time = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
  if (state.control.logs[0]?.message === message) return;
  state.control.logs.unshift({ message, type, time });
  state.control.logs = state.control.logs.slice(0, 8);
  renderControlLog();
}

function renderControlPairing() {
  const sessionId = state.control.controllerSessionId;
  elements.controlSessionCode.textContent = sessionId || "------";
  const baseUrl = cleanControlBaseUrl(elements.controlBaseUrl.value);
  state.control.baseUrl = baseUrl;
  if (baseUrl) localStorage.setItem("align.control.baseUrl", baseUrl);
  const link = sessionId && baseUrl ? `${baseUrl}/?control=${sessionId}#capture` : "";
  state.control.link = link;
  elements.copyControlLink.disabled = !link;
  elements.controlQrImage.classList.remove("ready");
  elements.controlQrFallback.hidden = false;
  if (!link) {
    elements.controlQrImage.removeAttribute("src");
    elements.controlQrFallback.textContent = baseUrl
      ? "正在创建配对编号…"
      : "电脑当前使用 localhost。请先填写手机可访问的 HTTPS 公网地址，再生成二维码。";
    return;
  }
  elements.controlQrFallback.textContent = "正在生成二维码…";
  elements.controlQrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=16&data=${encodeURIComponent(link)}&t=${Date.now()}`;
  elements.controlLinkHint.textContent = "手机扫码后保持采集页打开；电脑可实时看到手机数值并远程控制。";
}

async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

async function ensureControllerSession() {
  if (state.control.controllerSessionId) {
    renderControlPairing();
    startControlPolling();
    return;
  }
  elements.controlSessionCode.textContent = "创建中";
  elements.controlQrFallback.textContent = "正在创建配对编号…";
  try {
    const created = await apiRequest("/api/v1/control/sessions", { method: "POST" }, 8000);
    state.control.controllerSessionId = created.session_id;
    if (!elements.controlBaseUrl.value.trim()) {
      elements.controlBaseUrl.value = defaultControlBaseUrl();
    }
    renderControlPairing();
    appendControlLog(`控制台已创建，配对编号 ${created.session_id}`);
    startControlPolling();
  } catch (error) {
    elements.controlQrFallback.textContent = "控制服务未连接，请确认后端已启动。";
    appendControlLog(`控制台初始化失败：${error.message}`, "error");
  }
}

function stopControlConsole() {
  if (state.control.controllerPollTimer) {
    window.clearInterval(state.control.controllerPollTimer);
  }
  state.control.controllerPollTimer = null;
  state.control.controllerPolling = false;
}

function startControlPolling() {
  stopControlConsole();
  pollControlConsole();
  state.control.controllerPollTimer = window.setInterval(pollControlConsole, 650);
}

async function pollControlConsole() {
  if (
    state.control.controllerPolling
    || !state.control.controllerSessionId
    || state.view !== "control"
  ) return;
  state.control.controllerPolling = true;
  try {
    const session = await apiRequest(
      `/api/v1/control/sessions/${state.control.controllerSessionId}`,
      {},
      6000,
    );
    renderControlConsole(session);
  } catch (error) {
    if (error.status === 404) {
      stopControlConsole();
      state.control.controllerSessionId = null;
      appendControlLog("配对已过期，正在重新创建…", "error");
      ensureControllerSession();
    }
  } finally {
    state.control.controllerPolling = false;
  }
}

function setControlTile(tile, valueElement, detailElement, stateName, value, detail) {
  tile.dataset.state = stateName;
  valueElement.textContent = value;
  detailElement.textContent = detail;
}

function renderControlConsole(session) {
  const online = Boolean(session.phone_online);
  const telemetry = session.telemetry || {};
  elements.controlConnectionBadge.textContent = online ? "手机已连接" : "等待手机连接";
  elements.controlConnectionBadge.classList.toggle("good", online);
  setControlButtonsEnabled(online);

  if (online && !state.control.controllerWasOnline) {
    appendControlLog("手机已连接，手机数值开始实时回传", "success");
  } else if (!online && state.control.controllerWasOnline) {
    appendControlLog("手机已断开连接", "error");
  }
  state.control.controllerWasOnline = online;

  if (!online) {
    setControlTile(elements.controlSensorTile, elements.controlSensorValue, elements.controlSensorDetail, "idle", "待连接", "俯仰 — · 横滚 —");
    setControlTile(elements.controlBodyTile, elements.controlBodyValue, elements.controlBodyDetail, "idle", "等待手机", "需要看到头顶到脚踝");
    setControlTile(elements.controlPointsTile, elements.controlPointsValue, elements.controlPointsDetail, "idle", "0 / 10", "等待 MediaPipe 识别");
    setControlTile(elements.controlStableTile, elements.controlStableValue, elements.controlStableDetail, "idle", "0.0 / 1.5s", "保持自然站立");
    elements.controlCameraState.textContent = "相机未开启";
    elements.controlCameraState.classList.remove("good");
    elements.controlCommandHint.textContent = "等待手机扫描二维码并保持采集页打开。";
    ["controlLiveHead", "controlLiveShoulder", "controlLiveTrunk", "controlLivePelvis", "controlLiveKnee"]
      .forEach((key) => setLiveMetric(elements[key], null, 0));
    return;
  }

  if (telemetry.manual_override) {
    setControlTile(elements.controlSensorTile, elements.controlSensorValue, elements.controlSensorDetail, "pass", "演示校验", "未验证手机真实倾角");
  } else if (telemetry.sensor_calibrated && Number.isFinite(telemetry.pitch_deg) && Number.isFinite(telemetry.roll_deg)) {
    setControlTile(
      elements.controlSensorTile,
      elements.controlSensorValue,
      elements.controlSensorDetail,
      telemetry.vertical ? "pass" : "fail",
      telemetry.vertical ? "已通过" : "请调平",
      `俯仰 ${Number(telemetry.pitch_deg).toFixed(1)}° · 横滚 ${Number(telemetry.roll_deg).toFixed(1)}°`,
    );
  } else {
    setControlTile(elements.controlSensorTile, elements.controlSensorValue, elements.controlSensorDetail, "idle", "待校准", "请点击“校准手机竖直”");
  }

  const heightPercent = Number.isFinite(telemetry.body_height_ratio)
    ? Math.round(telemetry.body_height_ratio * 100)
    : 0;
  if (telemetry.body_ready) {
    setControlTile(elements.controlBodyTile, elements.controlBodyValue, elements.controlBodyDetail, "pass", "已入框", `全身高度 ${heightPercent}%`);
  } else {
    setControlTile(
      elements.controlBodyTile,
      elements.controlBodyValue,
      elements.controlBodyDetail,
      telemetry.camera_running ? "fail" : "idle",
      telemetry.camera_running ? "未达标" : "等待相机",
      telemetry.camera_running ? (heightPercent ? `当前 ${heightPercent}% · 需 ≥60%` : "正在寻找人体关键点") : "请先开启手机相机",
    );
  }

  const validPoints = Number(telemetry.valid_points) || 0;
  const totalPoints = Number(telemetry.total_points) || 10;
  setControlTile(
    elements.controlPointsTile,
    elements.controlPointsValue,
    elements.controlPointsDetail,
    online && validPoints === totalPoints ? "pass" : telemetry.camera_running ? "fail" : "idle",
    `${validPoints} / ${totalPoints}`,
    validPoints === totalPoints ? "必需关键点完整" : telemetry.camera_running ? "部分关键点被遮挡或未入镜" : "打开相机后开始识别",
  );

  const stableMs = Number(telemetry.stable_ms) || 0;
  if (telemetry.stable) {
    setControlTile(elements.controlStableTile, elements.controlStableValue, elements.controlStableDetail, "pass", `${(stableMs / 1000).toFixed(1)}s`, "稳定时间已满足");
  } else {
    setControlTile(
      elements.controlStableTile,
      elements.controlStableValue,
      elements.controlStableDetail,
      "idle",
      `${(stableMs / 1000).toFixed(1)} / 1.5s`,
      telemetry.camera_running ? "保持自然站立" : "打开相机后开始检测",
    );
  }

  if (telemetry.camera_running) {
    const lens = telemetry.facing_mode === "environment" ? "后镜头" : "前镜头";
    elements.controlCameraState.textContent = `${lens}运行中`;
    elements.controlCameraState.classList.add("good");
  } else {
    elements.controlCameraState.textContent = "相机未开启";
    elements.controlCameraState.classList.remove("good");
  }

  const liveMetrics = telemetry.live_metrics || {};
  setLiveMetric(elements.controlLiveHead, liveMetrics.head, 3);
  setLiveMetric(elements.controlLiveShoulder, liveMetrics.shoulder, 3);
  setLiveMetric(elements.controlLiveTrunk, liveMetrics.trunk, 3);
  setLiveMetric(elements.controlLivePelvis, liveMetrics.pelvis, 3);
  setLiveMetric(elements.controlLiveKnee, liveMetrics.knee, 5);

  if (!telemetry.camera_running) {
    elements.controlCommandHint.textContent = "手机已连接，但相机未开启。点击“开启手机相机”，如手机提示权限请点允许。";
  } else if (telemetry.countdown != null) {
    elements.controlCommandHint.textContent = `手机正在倒计时：${telemetry.countdown}，请保持站立不动。`;
  } else if (telemetry.vertical && telemetry.body_ready && telemetry.stable) {
    elements.controlCommandHint.textContent = "所有条件已满足，可以点击“立即拍摄并分析”，或等待手机自动拍照。";
  } else if (!telemetry.vertical) {
    elements.controlCommandHint.textContent = "手机姿态尚未通过：请手机固定竖直后点击“校准手机竖直”，或使用演示校验继续。";
  } else {
    elements.controlCommandHint.textContent = "手机已连接：请调整全身入框并保持自然站立。";
  }
}

async function startControlConsole() {
  setControlButtonsEnabled(false);
  renderControlLog();
  if (!elements.controlBaseUrl.value.trim()) {
    elements.controlBaseUrl.value = defaultControlBaseUrl();
  }
  await ensureControllerSession();
}

async function sendControlCommand(action) {
  if (!state.control.controllerSessionId || !state.control.controllerWasOnline) {
    appendControlLog("手机尚未连接，不能发送控制命令", "error");
    return;
  }
  const label = CONTROL_ACTION_LABELS[action] || action;
  try {
    await apiRequest(
      `/api/v1/control/sessions/${state.control.controllerSessionId}/commands`,
      { method: "POST", body: JSON.stringify({ action }) },
      8000,
    );
    elements.controlLastCommand.textContent = label;
    appendControlLog(`已发送：${label}`, "success");
  } catch (error) {
    appendControlLog(`发送失败：${error.message}`, "error");
  }
}

function collectPhoneTelemetry(ackCommandIds = []) {
  const values = sensorValues();
  const pose = state.latestPose;
  const validPoints = pose ? Math.max(0, REQUIRED_POINTS.length - pose.missing.length) : 0;
  const live = state.latestLandmarks ? calculateLivePostureMetrics(state.latestLandmarks) : {};
  const countdownNumber = Number.parseInt(elements.countdownNumber.textContent, 10);
  return {
    phone_connected: true,
    camera_running: state.running,
    facing_mode: state.facingMode,
    sensor_available: Boolean(state.sensor.raw),
    sensor_calibrated: state.sensor.calibrated,
    manual_override: state.sensor.manualOverride,
    pitch_deg: values ? Number(values.pitch.toFixed(2)) : null,
    roll_deg: values ? Number(values.roll.toFixed(2)) : null,
    vertical: verticalReady(),
    body_height_ratio: pose ? Math.max(0, Math.min(1, pose.heightRatio)) : null,
    body_ready: Boolean(pose?.ready),
    valid_points: validPoints,
    total_points: REQUIRED_POINTS.length,
    stable_ms: Math.min(10_000, Math.round(state.stableMs)),
    stable: state.stableMs >= STABLE_TARGET_MS,
    countdown: state.countdownActive && Number.isFinite(countdownNumber) ? countdownNumber : null,
    live_metrics: {
      head: live.head ?? null,
      shoulder: live.shoulder ?? null,
      trunk: live.trunk ?? null,
      pelvis: live.pelvis ?? null,
      knee: live.knee ?? null,
    },
    message: (state.control.phoneMessage || "").slice(0, 160),
    ack_command_ids: ackCommandIds,
  };
}

async function performPhoneControlCommand(action) {
  if (!action) return;
  if (action !== "stop_camera" && state.view !== "capture") {
    navigate("capture");
  }
  if (action === "start_camera") {
    state.control.phoneMessage = "电脑请求开启相机";
    if (!state.running) await startCamera();
    return;
  }
  if (action === "stop_camera") {
    stopCamera();
    state.control.phoneMessage = "电脑已关闭相机";
    return;
  }
  if (action === "switch_camera") {
    if (!state.running) await startCamera();
    if (state.running) await switchCamera();
    return;
  }
  if (action === "calibrate") {
    if (!state.running) await startCamera();
    if (state.running) await calibrateVertical();
    return;
  }
  if (action === "manual_calibration") {
    if (!state.running) await startCamera();
    useManualCalibration();
    return;
  }
  if (action === "capture") {
    if (!state.running || !state.latestPose?.ready) {
      showCaptureToast("电脑请求拍摄，但手机关键点尚未完整，请调整站位。", true);
      return;
    }
    await captureVideoFrame();
  }
}

async function phoneControlTick() {
  if (state.control.phoneSending || !state.control.phoneSessionId) return;
  state.control.phoneSending = true;
  const ackIds = [...state.control.phoneAckCommandIds];
  state.control.phoneAckCommandIds = [];
  try {
    const response = await apiRequest(
      `/api/v1/control/sessions/${state.control.phoneSessionId}/telemetry`,
      {
        method: "POST",
        body: JSON.stringify(collectPhoneTelemetry(ackIds)),
      },
      6000,
    );
    for (const command of response.commands || []) {
      try {
        await performPhoneControlCommand(command.action);
      } finally {
        state.control.phoneAckCommandIds.push(command.id);
      }
    }
  } catch {
    state.control.phoneAckCommandIds = [...ackIds, ...state.control.phoneAckCommandIds];
  } finally {
    state.control.phoneSending = false;
  }
}

function startPhoneControlLoop() {
  if (!state.control.phoneSessionId) return;
  if (state.control.phoneLoopTimer) window.clearInterval(state.control.phoneLoopTimer);
  elements.controlPairBadge.hidden = false;
  phoneControlTick();
  state.control.phoneLoopTimer = window.setInterval(phoneControlTick, 700);
}

function stopPhoneControlLoop() {
  if (state.control.phoneLoopTimer) window.clearInterval(state.control.phoneLoopTimer);
  state.control.phoneLoopTimer = null;
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    const routeTarget = event.target.closest("[data-route]");
    if (routeTarget) {
      event.preventDefault();
      navigate(routeTarget.dataset.route, { userGesture: event.isTrusted });
      return;
    }
    const controlButton = event.target.closest("[data-control-action]");
    if (controlButton) {
      sendControlCommand(controlButton.dataset.controlAction);
    }
  });
  elements.dismissAlert.addEventListener("click", hideAlert);
  elements.captureHelpButton.addEventListener("click", () => elements.helpDialog.showModal());
  elements.closeHelpButton.addEventListener("click", () => elements.helpDialog.close());
  elements.helpDialog.addEventListener("click", (event) => {
    if (event.target === elements.helpDialog) elements.helpDialog.close();
  });
  elements.startCameraButton.addEventListener("click", () => {
    if (state.running) stopCamera();
    else startCamera();
  });
  elements.calibrateButton.addEventListener("click", calibrateVertical);
  elements.switchCameraButton.addEventListener("click", switchCamera);
  elements.manualCalibrationButton.addEventListener("click", useManualCalibration);
  elements.shutterButton.addEventListener("click", () => captureVideoFrame());
  elements.uploadButton.addEventListener("click", () => elements.photoInput.click());
  elements.photoInput.addEventListener("change", () => handlePhotoUpload(elements.photoInput.files?.[0]));
  elements.demoCaptureButton.addEventListener("click", () => {
    navigate("capture");
    runDemoReport();
  });
  elements.demoReportButton.addEventListener("click", runDemoReport);
  elements.previousExercise.addEventListener("click", () => moveExercise(-1));
  elements.nextExercise.addEventListener("click", () => moveExercise(1));
  elements.toggleExercise.addEventListener("click", toggleTrainingTimer);
  elements.exerciseList.addEventListener("click", (event) => {
    const target = event.target.closest("[data-exercise-index]");
    if (target) selectExercise(target.dataset.exerciseIndex);
  });
  elements.controlQrImage.addEventListener("load", () => {
    elements.controlQrImage.classList.add("ready");
    elements.controlQrFallback.hidden = true;
  });
  elements.controlQrImage.addEventListener("error", () => {
    elements.controlQrImage.classList.remove("ready");
    elements.controlQrFallback.hidden = false;
    elements.controlQrFallback.textContent = "二维码生成失败，请复制右侧手机链接。";
  });
  elements.refreshControlPair.addEventListener("click", renderControlPairing);
  elements.controlBaseUrl.addEventListener("change", renderControlPairing);
  elements.copyControlLink.addEventListener("click", async () => {
    if (!state.control.link) return;
    const copied = await copyTextToClipboard(state.control.link);
    elements.controlLinkHint.textContent = copied
      ? "手机链接已复制，可以发送到手机浏览器打开。"
      : `复制失败，请手动复制：${state.control.link}`;
  });
  window.addEventListener("hashchange", () => {
    const route = location.hash.slice(1);
    navigate(route || "home", { hash: false });
  });
  window.addEventListener("pagehide", () => {
    stopCamera();
    pauseTrainingTimer();
    stopControlConsole();
    stopPhoneControlLoop();
  });
}

function init() {
  const params = new URLSearchParams(location.search);
  const pairedSession = (params.get("control") || "").toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(pairedSession)) {
    state.control.phoneSessionId = pairedSession;
  }
  bindEvents();
  renderHistory();
  navigate(location.hash.slice(1) || (params.has("pc") ? "control" : "home"), { hash: false, instant: true });
  if (state.control.phoneSessionId) startPhoneControlLoop();
  checkApiHealth();
  prepareModel();
  initMirror();
}

init();
