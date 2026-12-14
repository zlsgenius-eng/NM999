<template>
  <view class="page">
    <view class="status-bar" :style="{ height: statusBarHeight + 'px' }"></view>
    <view class="topbar">
      <button class="back-button" @tap="goBack">←</button>
      <view class="title-block">
        <text class="eyebrow">GUIDED CAPTURE</text>
        <text class="page-title">正面自然站立</text>
      </view>
      <button class="help-button" @tap="showHelp">说明</button>
    </view>
    <text class="lead">手机竖直固定，全身进入画面。耳、肩、髋、膝、踝无遮挡。</text>

    <view class="camera-card">
      <view class="camera-meta">
        <view class="camera-state"><view class="live-dot" :class="{ active: cameraVisible }"></view><text>{{ cameraVisible ? "相机已开启" : "相机未开启" }}</text></view>
        <text>{{ readingText }}</text>
      </view>
      <view class="camera-stage">
        <camera
          v-if="cameraVisible"
          class="camera"
          device-position="front"
          flash="off"
          @error="onCameraError"
        ></camera>
        <view v-else class="camera-empty">
          <view class="empty-figure">人</view>
          <text class="empty-title">准备拍摄正面全身</text>
          <text class="empty-text">建议让手机与髋部同高，人与手机保持约 2–3 米距离。</text>
        </view>
        <view class="guide-frame">
          <view class="corner tl"></view><view class="corner tr"></view>
          <view class="corner bl"></view><view class="corner br"></view>
        </view>
        <view v-if="countdownActive" class="countdown"><text>{{ countdown }}</text><small>保持不动</small></view>
      </view>
      <view class="compact-hud">
        <view><text>手机传感器</text><strong>{{ sensorReady ? "已连接" : "待连接" }}</strong></view>
        <view><text>竖直状态</text><strong>{{ reading && reading.vertical ? "已通过" : calibrated ? "请调平" : "待校准" }}</strong></view>
        <view><text>站立稳定</text><strong>{{ stableSeconds }}</strong></view>
        <view><text>关键点</text><strong>{{ hasModel ? "模型已接入" : "待接入" }}</strong></view>
      </view>
      <view class="camera-controls">
        <button class="control-button" @tap="toggleCamera">{{ cameraVisible ? "关闭相机" : "开启相机" }}</button>
        <button class="shutter" :disabled="!cameraVisible || busy" @tap="capturePhoto"><view></view></button>
        <button class="control-button" @tap="choosePhoto">选择照片</button>
      </view>
      <text class="camera-hint">{{ hint }}</text>
    </view>

    <view class="quality-card">
      <view class="card-head"><text>拍摄质控</text><text>{{ qualityCount }} / 3</text></view>
      <view class="quality-item" :data-state="sensorReady ? 'pass' : 'idle'">
        <view class="quality-mark"></view>
        <view><text class="quality-title">设备姿态</text><text class="quality-text">{{ sensorText }}</text></view>
      </view>
      <view class="quality-item" :data-state="reading && reading.vertical ? 'pass' : reading ? 'fail' : 'idle'">
        <view class="quality-mark"></view>
        <view><text class="quality-title">手机竖直</text><text class="quality-text">{{ verticalText }}</text></view>
      </view>
      <view class="quality-item" :data-state="reading && reading.stable ? 'pass' : 'idle'">
        <view class="quality-mark"></view>
        <view><text class="quality-title">站立稳定</text><text class="quality-text">{{ stableText }}</text></view>
      </view>
      <view class="sensor-grid">
        <view><text>俯仰</text><strong>{{ pitchText }}</strong></view>
        <view><text>横滚</text><strong>{{ rollText }}</strong></view>
        <view><text>稳定</text><strong>{{ stableSeconds }}</strong></view>
      </view>
    </view>

    <view class="sidebar-actions">
      <button class="secondary-button" @tap="calibrate">校准竖直</button>
      <button class="text-button" @tap="openDemo">没有模型？查看演示报告</button>
    </view>

    <view class="tip-card">
      <text class="tip-title">让估算更稳定</text>
      <text class="tip-line">• 手机固定，不要手持拍摄。</text>
      <text class="tip-line">• 镜头与髋部同高，避免俯拍。</text>
      <text class="tip-line">• 自然呼吸，不要刻意挺胸或夹肩。</text>
    </view>
  </view>
</template>

<script>
import { analyzeUpload, explainApiError } from "@/common/api.js";
import { createDemoReport } from "@/common/demo-report.js";
import { detectPose, hasPoseDetector } from "@/common/pose.js";
import { createTiltSensor } from "@/common/sensor.js";
import { saveLastAnalysis } from "@/common/storage.js";

export default {
  data() {
    return {
      statusBarHeight: 24,
      cameraVisible: false,
      busy: false,
      hasModel: false,
      reading: null,
      calibrated: false,
      countdownActive: false,
      countdown: 3,
      countdownTimer: null,
      hint: "开启相机后，先点击“校准竖直”，再让全身进入画面。",
    };
  },
  computed: {
    sensorReady() {
      return Boolean(this.reading);
    },
    sensorText() {
      return this.reading ? "重力方向已读取" : "等待读取设备传感器";
    },
    verticalText() {
      if (!this.reading) return "请先校准";
      return this.reading.vertical ? "俯仰与横滚均在 5° 内" : "请调整手机至竖直";
    },
    stableText() {
      if (!this.reading) return "保持自然站立";
      return this.reading.stable ? "稳定时间已满足" : `${(this.reading.stableMs / 1000).toFixed(1)} / 1.5s`;
    },
    pitchText() {
      return this.reading?.pitch == null ? "—" : `${this.reading.pitch.toFixed(1)}°`;
    },
    rollText() {
      return this.reading?.roll == null ? "—" : `${this.reading.roll.toFixed(1)}°`;
    },
    stableSeconds() {
      return this.reading ? `${(this.reading.stableMs / 1000).toFixed(1)}s` : "0.0s";
    },
    readingText() {
      return this.reading ? "重力测倾" : "待校准";
    },
    qualityCount() {
      return [this.sensorReady, this.reading?.vertical, this.reading?.stable].filter(Boolean).length;
    },
  },
  onLoad() {
    const system = uni.getSystemInfoSync();
    this.statusBarHeight = system.statusBarHeight || 24;
    this.sensor = createTiltSensor({
      onReading: (reading) => {
        this.reading = reading;
      },
    });
  },
  onShow() {
    this.hasModel = hasPoseDetector();
  },
  onUnload() {
    this.clearCountdown();
    this.sensor?.stop();
  },
  methods: {
    goBack() {
      uni.navigateBack();
    },
    showHelp() {
      uni.showModal({
        title: "拍摄说明",
        content: "手机固定并与髋部同高；人与手机保持约 2–3 米距离；头顶到脚踝完整入镜；点击校准竖直后自然站立。",
        showCancel: false,
      });
    },
    toggleCamera() {
      if (this.cameraVisible) {
        this.cameraVisible = false;
        return;
      }
      this.cameraVisible = true;
      this.sensor?.start();
      uni.showToast({ title: "相机已开启", icon: "none" });
    },
    calibrate() {
      if (!this.sensor?.latest) {
        uni.showToast({ title: "正在读取传感器，请稍候", icon: "none" });
        return;
      }
      this.calibrated = this.sensor.calibrate();
      uni.showToast({ title: "竖直校准完成", icon: "success" });
    },
    onCameraError() {
      this.cameraVisible = false;
      uni.showModal({
        title: "无法使用相机",
        content: "请在系统设置中允许相机权限，或使用“选择照片”分析已有正面全身照。",
        showCancel: false,
      });
    },
    async capturePhoto() {
      if (!hasPoseDetector()) {
        this.promptProviderMissing();
        return;
      }
      if (!this.calibrated) {
        uni.showToast({ title: "请先校准手机竖直", icon: "none" });
        return;
      }
      if (!this.reading?.vertical) {
        uni.showToast({ title: "请调整手机至竖直", icon: "none" });
        return;
      }
      if (!this.reading?.stable) {
        uni.showToast({ title: "请保持站立稳定 1.5 秒", icon: "none" });
        return;
      }
      this.startCountdown(async () => {
        try {
          const tempPath = await this.takePhoto();
          await this.analyzePhoto(tempPath, { imported: false });
        } catch (error) {
          uni.showToast({ title: error.message || "拍摄失败", icon: "none" });
        }
      });
    },
    startCountdown(done) {
      if (this.countdownActive) return;
      this.countdownActive = true;
      this.countdown = 3;
      this.countdownTimer = setInterval(() => {
        this.countdown -= 1;
        if (this.countdown <= 0) {
          this.clearCountdown();
          done();
        }
      }, 1000);
    },
    clearCountdown() {
      if (this.countdownTimer) clearInterval(this.countdownTimer);
      this.countdownTimer = null;
      this.countdownActive = false;
    },
    takePhoto() {
      return new Promise((resolve, reject) => {
        const context = uni.createCameraContext();
        context.takePhoto({
          quality: "high",
          success: (result) => resolve(result.tempImagePath),
          fail: (error) => reject(new Error(error.errMsg || "相机拍摄失败")),
        });
      });
    },
    choosePhoto() {
      if (!hasPoseDetector()) {
        this.promptProviderMissing();
        return;
      }
      uni.chooseImage({
        count: 1,
        sizeType: ["original"],
        sourceType: ["album"],
        success: async (result) => {
          const path = result.tempFilePaths?.[0];
          if (path) await this.analyzePhoto(path, { imported: true });
        },
      });
    },
    async analyzePhoto(imagePath, { imported }) {
      this.busy = true;
      uni.showLoading({ title: "识别关键点", mask: true });
      try {
        const image = await this.getImageInfo(imagePath);
        if (image.width > 4096 || image.height > 4096) {
          throw new Error("图片单边尺寸不能超过 4096 像素，请先缩小原图。");
        }
        const pose = await detectPose({ imagePath, width: image.width, height: image.height });
        const reading = this.reading;
        const capture = imported || !reading
          ? {
            pitch_deg: 0,
            roll_deg: 0,
            stable_ms: 1800,
            alignment_passed: true,
            sensor_source: "demo",
          }
          : {
            pitch_deg: Number(reading.pitch.toFixed(2)),
            roll_deg: Number(reading.roll.toFixed(2)),
            stable_ms: Math.round(reading.stableMs),
            alignment_passed: Boolean(reading.vertical && reading.stable),
            sensor_source: "gravity_only",
          };
        const payload = {
          image_width: image.width,
          image_height: image.height,
          view: "front",
          keypoints: pose.keypoints,
          capture,
          pose_model: "registered-provider",
          demo: Boolean(imported || !reading),
        };
        uni.showLoading({ title: "生成评估报告", mask: true });
        const report = await analyzeUpload({ filePath: imagePath, payload });
        saveLastAnalysis(report);
        uni.navigateTo({ url: "/pages/report/report" });
      } catch (error) {
        uni.showModal({ title: "无法完成分析", content: explainApiError(error), showCancel: false });
      } finally {
        uni.hideLoading();
        this.busy = false;
      }
    },
    getImageInfo(path) {
      return new Promise((resolve, reject) => {
        uni.getImageInfo({
          src: path,
          success: resolve,
          fail: (error) => reject(new Error(error.errMsg || "无法读取图片")),
        });
      });
    },
    promptProviderMissing() {
      uni.showModal({
        title: "本机模型未接入",
        content: "当前源码提供真实模型注册接口，但没有内置权重或伪造识别结果。可先查看明确标注的演示报告。",
        confirmText: "演示报告",
        cancelText: "取消",
        success: (result) => {
          if (result.confirm) this.openDemo();
        },
      });
    },
    openDemo() {
      const report = createDemoReport();
      saveLastAnalysis(report);
      uni.navigateTo({ url: "/pages/report/report" });
    },
  },
};
</script>

<style scoped>
.page { min-height: 100vh; padding: 0 24rpx 54rpx; background: radial-gradient(circle at 12% 5%, rgba(143,223,189,.24), transparent 480rpx), #f4f0e8; }
.status-bar { width: 100%; }
.topbar { display: flex; align-items: center; gap: 20rpx; padding: 14rpx 0 20rpx; }
.back-button, .help-button { display: flex; width: 70rpx; height: 70rpx; align-items: center; justify-content: center; margin: 0; border: 1rpx solid rgba(16,42,36,.14); border-radius: 22rpx; color: #102a24; background: rgba(255,253,248,.58); font-size: 28rpx; }
.help-button { width: auto; padding: 0 22rpx; font-size: 22rpx; }
.title-block { flex: 1; }
.eyebrow { display: block; color: #19483d; font-size: 17rpx; font-weight: 800; letter-spacing: 4rpx; }
.page-title { display: block; margin-top: 4rpx; font-size: 43rpx; font-weight: 650; letter-spacing: -2rpx; }
.lead { display: block; margin: 0 4rpx 28rpx; color: #71847e; font-size: 23rpx; line-height: 1.7; }
.camera-card { overflow: hidden; border: 1rpx solid rgba(16,42,36,.12); border-radius: 38rpx; background: rgba(255,253,248,.86); box-shadow: 0 24rpx 54rpx rgba(14,50,43,.1); }
.camera-meta { display: flex; height: 78rpx; align-items: center; justify-content: space-between; padding: 0 26rpx; border-bottom: 1rpx solid rgba(16,42,36,.1); color: #71847e; font-size: 19rpx; }
.camera-state { display: flex; align-items: center; gap: 12rpx; color: #36564e; }
.live-dot { width: 12rpx; height: 12rpx; border-radius: 50%; background: #94a69f; }
.live-dot.active { background: #2fa978; }
.camera-stage { position: relative; height: 900rpx; overflow: hidden; background: linear-gradient(145deg, #244e42, #081c17); }
.camera { width: 100%; height: 100%; }
.camera-empty { display: flex; height: 100%; align-items: center; flex-direction: column; justify-content: center; padding: 50rpx; color: #edfbf5; text-align: center; }
.empty-figure { display: flex; width: 190rpx; height: 260rpx; align-items: center; justify-content: center; margin-bottom: 30rpx; border: 2rpx solid rgba(143,223,189,.26); border-radius: 95rpx 95rpx 45rpx 45rpx; color: rgba(143,223,189,.7); font-size: 65rpx; }
.empty-title { font-size: 31rpx; font-weight: 700; }
.empty-text { max-width: 480rpx; margin-top: 14rpx; color: rgba(237,251,245,.58); font-size: 21rpx; line-height: 1.7; }
.guide-frame { position: absolute; inset: 55rpx 100rpx 45rpx; pointer-events: none; }
.corner { position: absolute; width: 65rpx; height: 65rpx; border-color: rgba(186,243,214,.58); border-style: solid; }
.corner.tl { top: 0; left: 0; border-width: 3rpx 0 0 3rpx; border-radius: 22rpx 0 0 0; }
.corner.tr { top: 0; right: 0; border-width: 3rpx 3rpx 0 0; border-radius: 0 22rpx 0 0; }
.corner.bl { bottom: 0; left: 0; border-width: 0 0 3rpx 3rpx; border-radius: 0 0 0 22rpx; }
.corner.br { right: 0; bottom: 0; border-width: 0 3rpx 3rpx 0; border-radius: 0 0 22rpx; }
.countdown { display: flex; position: absolute; top: 50%; left: 50%; width: 210rpx; height: 210rpx; align-items: center; justify-content: center; flex-direction: column; border: 2rpx solid rgba(186,243,214,.45); border-radius: 50%; color: #f2fff9; background: rgba(6,29,24,.76); transform: translate(-50%,-50%); }
.countdown text { font-size: 75rpx; font-weight: 600; }
.countdown small { color: rgba(242,255,249,.65); font-size: 18rpx; }
.compact-hud { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rpx; border-top: 1rpx solid rgba(16,42,36,.08); border-bottom: 1rpx solid rgba(16,42,36,.08); background: rgba(16,42,36,.07); }
.compact-hud view { min-width: 0; padding: 15rpx 7rpx; background: #fffdf8; text-align: center; }
.compact-hud text { display: block; color: #71847e; font-size: 16rpx; }
.compact-hud strong { display: block; margin-top: 5rpx; overflow: hidden; font-size: 19rpx; text-overflow: ellipsis; white-space: nowrap; }
.camera-controls { display: flex; align-items: center; justify-content: space-between; gap: 14rpx; padding: 26rpx; }
.control-button { height: 80rpx; margin: 0; padding: 0 22rpx; border: 1rpx solid rgba(16,42,36,.15); border-radius: 22rpx; color: #102a24; background: #fffdf8; font-size: 23rpx; line-height: 80rpx; }
.shutter { display: flex; width: 112rpx; height: 112rpx; flex: 0 0 112rpx; align-items: center; justify-content: center; margin: 0; border: 2rpx solid rgba(16,42,36,.22); border-radius: 50%; background: transparent; }
.shutter view { width: 82rpx; height: 82rpx; border-radius: 50%; background: #0e322b; box-shadow: inset 0 0 0 4rpx rgba(255,255,255,.28); }
.shutter[disabled] { opacity: .35; }
.camera-hint { display: block; padding: 0 26rpx 26rpx; color: #71847e; font-size: 20rpx; line-height: 1.6; }
.quality-card, .tip-card { margin-top: 22rpx; padding: 28rpx; border: 1rpx solid rgba(16,42,36,.12); border-radius: 30rpx; background: rgba(255,253,248,.86); }
.card-head { display: flex; justify-content: space-between; margin-bottom: 12rpx; font-size: 24rpx; font-weight: 700; }
.card-head text:last-child { color: #71847e; font-size: 18rpx; }
.quality-item { display: flex; align-items: center; gap: 18rpx; padding: 18rpx 14rpx; border-radius: 18rpx; }
.quality-item[data-state="pass"] { background: #e2f5eb; }
.quality-item[data-state="fail"] { background: #feeae6; }
.quality-mark { display: flex; width: 43rpx; height: 43rpx; flex: 0 0 43rpx; align-items: center; justify-content: center; border: 1rpx solid rgba(16,42,36,.2); border-radius: 50%; color: #71847e; background: #fffdf8; font-size: 20rpx; }
.quality-item[data-state="pass"] .quality-mark::after { content: "✓"; color: #19483d; font-weight: 800; }
.quality-item[data-state="fail"] .quality-mark::after { content: "!"; color: #c7544c; font-weight: 800; }
.quality-title { display: block; font-size: 22rpx; font-weight: 650; }
.quality-text { display: block; margin-top: 5rpx; color: #71847e; font-size: 18rpx; }
.sensor-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 2rpx; margin-top: 22rpx; overflow: hidden; border: 1rpx solid rgba(16,42,36,.1); border-radius: 20rpx; background: rgba(16,42,36,.08); }
.sensor-grid view { padding: 20rpx 8rpx; background: #fffdf8; text-align: center; }
.sensor-grid text { display: block; color: #71847e; font-size: 17rpx; }
.sensor-grid strong { display: block; margin-top: 7rpx; font-size: 24rpx; }
.sidebar-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 16rpx; margin-top: 20rpx; }
.secondary-button { height: 82rpx; margin: 0; border: 1rpx solid rgba(16,42,36,.16); border-radius: 22rpx; color: #102a24; background: rgba(255,253,248,.6); font-size: 23rpx; line-height: 82rpx; }
.text-button { height: 82rpx; margin: 0; border: 0; color: #71847e; background: transparent; font-size: 20rpx; line-height: 82rpx; }
.tip-card { display: flex; flex-direction: column; gap: 12rpx; }
.tip-title { margin-bottom: 5rpx; font-size: 24rpx; font-weight: 700; }
.tip-line { color: #71847e; font-size: 20rpx; line-height: 1.5; }
</style>
