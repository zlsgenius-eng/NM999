<template>
  <view class="page">
    <view class="status-bar" :style="{ height: statusBarHeight + 'px' }"></view>
    <view class="header">
      <view class="brand">
        <view class="brand-mark">人</view>
        <view>
          <text class="brand-name">Align</text>
          <text class="brand-sub">体态评估</text>
        </view>
      </view>
      <view class="api-state" :class="apiOnline ? 'online' : 'offline'">
        <view class="dot"></view>
        <text>{{ apiText }}</text>
      </view>
    </view>

    <view class="hero">
      <text class="eyebrow">MOBILE POSTURE SCREENING</text>
      <text class="hero-title">看见身体的对位，从一次自然站立开始。</text>
      <text class="hero-lead">手机拍摄正面全身，本机识别关键点，再由几何算法估算五项正面体态指标。结果用于自测、多次对比与一般性练习提示。</text>
      <button class="primary-button" @tap="goCapture">开始体态检测 <text>→</text></button>
      <button class="ghost-button" @tap="openDemoReport">查看示例报告</button>
      <view class="privacy-line"><view class="privacy-dot"></view><text>原图不在服务端持久化 · 结果不作为诊断依据</text></view>
    </view>

    <view class="visual-card">
      <view class="visual-grid"></view>
      <view class="scan-frame">
        <view class="scan-corner one"></view>
        <view class="scan-corner two"></view>
        <view class="body">
          <view class="head"></view>
          <view class="neck"></view>
          <view class="torso"></view>
          <view class="arms"></view>
          <view class="legs"></view>
          <view class="plumb"></view>
        </view>
      </view>
      <view class="float-chip top">✓ 全身入框</view>
      <view class="float-chip bottom"><text>1.7°</text><small>肩线偏移</small></view>
    </view>

    <view class="trust-list">
      <view class="trust-item"><text class="num">01</text><text class="trust-title">浏览器端关键点</text><text class="trust-text">33 点识别，本机生成拍摄帧。</text></view>
      <view class="trust-item"><text class="num">02</text><text class="trust-title">五项正面指标</text><text class="trust-text">头颈、肩线、躯干、骨盆与膝线。</text></view>
      <view class="trust-item"><text class="num">03</text><text class="trust-title">安全边界明确</text><text class="trust-text">只做筛查提示，不替代专业评估。</text></view>
    </view>

    <view class="section-head">
      <view>
        <text class="eyebrow">RECENT SCREENINGS</text>
        <text class="section-title">最近的检测</text>
      </view>
      <text class="section-note">仅保存在本机</text>
    </view>
    <view v-if="history.length" class="history-list">
      <view v-for="item in history" :key="item.id" class="history-card">
        <view class="history-top"><text>{{ formatDate(item.createdAt) }}</text><text class="history-score">{{ item.score }}</text></view>
        <text class="history-summary">{{ item.summary }}</text>
      </view>
    </view>
    <view v-else class="history-empty">完成第一次分析后，评分与关注标签会保存在本机。</view>

    <view class="boundary-card">
      <view class="boundary-icon">i</view>
      <view>
        <text class="boundary-title">这是一项体态筛查工具</text>
        <text class="boundary-text">手机平面影像会受到站位、距离、镜头畸变与遮挡影响。疼痛、麻木、明显不对称或近期外伤，请咨询合格专业人员。</text>
      </view>
    </view>
    <view class="footer">Align · 手机影像体态估算原型</view>
  </view>
</template>

<script>
import { getHealth, explainApiError } from "@/common/api.js";
import { createDemoReport } from "@/common/demo-report.js";
import { getHistory, saveLastAnalysis } from "@/common/storage.js";

export default {
  data() {
    return {
      statusBarHeight: 24,
      apiOnline: false,
      apiText: "检查分析服务",
      history: [],
    };
  },
  onLoad() {
    const system = uni.getSystemInfoSync();
    this.statusBarHeight = system.statusBarHeight || 24;
    this.checkHealth();
  },
  onShow() {
    this.history = getHistory();
  },
  methods: {
    async checkHealth() {
      try {
        const health = await getHealth();
        this.apiOnline = health.status === "ok";
        this.apiText = `服务就绪 · ${health.algorithm_version}`;
      } catch (error) {
        this.apiOnline = false;
        this.apiText = explainApiError(error);
      }
    },
    goCapture() {
      uni.navigateTo({ url: "/pages/capture/capture" });
    },
    openDemoReport() {
      const report = createDemoReport();
      saveLastAnalysis(report);
      uni.navigateTo({ url: "/pages/report/report" });
    },
    formatDate(value) {
      if (!value) return "刚刚";
      const date = new Date(value);
      return `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    },
  },
};
</script>

<style scoped>
.page { min-height: 100vh; padding: 0 24rpx 54rpx; overflow: hidden; background: radial-gradient(circle at 12% 0%, rgba(143,223,189,.24), transparent 520rpx), #f4f0e8; }
.status-bar { width: 100%; }
.header { display: flex; align-items: center; justify-content: space-between; padding: 18rpx 4rpx 26rpx; }
.brand { display: flex; align-items: center; gap: 18rpx; }
.brand-mark { display: flex; width: 72rpx; height: 72rpx; align-items: center; justify-content: center; border-radius: 23rpx; color: #8fdfbd; background: #0e322b; font-size: 25rpx; font-weight: 700; }
.brand-name { display: block; font-size: 33rpx; font-weight: 700; letter-spacing: -1rpx; }
.brand-sub { display: block; margin-top: 2rpx; color: #71847e; font-size: 17rpx; letter-spacing: 4rpx; }
.api-state { display: flex; max-width: 280rpx; align-items: center; gap: 12rpx; color: #71847e; font-size: 18rpx; }
.dot { width: 13rpx; height: 13rpx; flex: 0 0 13rpx; border-radius: 50%; background: #e7a54a; }
.api-state.online .dot { background: #2fa978; }
.api-state.offline .dot { background: #c7544c; }
.hero { padding: 58rpx 6rpx 48rpx; }
.eyebrow { display: block; margin-bottom: 24rpx; color: #19483d; font-size: 18rpx; font-weight: 800; letter-spacing: 5rpx; }
.hero-title { display: block; max-width: 680rpx; font-size: 74rpx; font-weight: 650; line-height: 1.08; letter-spacing: -4rpx; }
.hero-lead { display: block; margin: 30rpx 0 36rpx; color: #36564e; font-size: 27rpx; line-height: 1.8; }
.primary-button, .ghost-button { display: flex; height: 100rpx; align-items: center; justify-content: center; margin: 0; border-radius: 28rpx; font-size: 28rpx; font-weight: 700; line-height: 1; }
.primary-button { color: #fffdf8; background: #0e322b; box-shadow: 0 20rpx 38rpx rgba(14,50,43,.18); }
.primary-button text { margin-left: 16rpx; }
.ghost-button { margin-top: 18rpx; border: 1rpx solid rgba(16,42,36,.18); color: #102a24; background: rgba(255,253,248,.55); }
.privacy-line { display: flex; align-items: center; gap: 12rpx; margin-top: 24rpx; color: #71847e; font-size: 19rpx; }
.privacy-dot { width: 11rpx; height: 11rpx; border-radius: 50%; background: #3fb787; }
.visual-card { position: relative; height: 760rpx; overflow: hidden; border-radius: 46rpx; background: linear-gradient(145deg, #31574c, #0a221c); box-shadow: 0 32rpx 70rpx rgba(14,50,43,.2); }
.visual-grid { position: absolute; inset: 0; opacity: .35; background-image: linear-gradient(rgba(255,255,255,.03) 1rpx, transparent 1rpx), linear-gradient(90deg, rgba(255,255,255,.03) 1rpx, transparent 1rpx); background-size: 44rpx 44rpx; }
.scan-frame { position: absolute; inset: 100rpx 150rpx 95rpx; border: 1rpx solid rgba(186,243,214,.18); border-radius: 44rpx; }
.scan-corner { position: absolute; width: 62rpx; height: 62rpx; border-color: #8fdfbd; border-style: solid; }
.scan-corner.one { top: -2rpx; left: -2rpx; border-width: 4rpx 0 0 4rpx; border-radius: 24rpx 0 0 0; }
.scan-corner.two { right: -2rpx; bottom: -2rpx; border-width: 0 4rpx 4rpx 0; border-radius: 0 0 24rpx; }
.body { position: absolute; inset: 74rpx 60rpx 26rpx; }
.head { position: absolute; top: 0; left: 50%; width: 84rpx; height: 105rpx; border: 4rpx solid #8fdfbd; border-radius: 50%; transform: translateX(-50%); }
.neck { position: absolute; top: 100rpx; left: 50%; width: 4rpx; height: 70rpx; background: #8fdfbd; }
.torso { position: absolute; top: 165rpx; left: 50%; width: 4rpx; height: 215rpx; background: #8fdfbd; }
.arms::before, .arms::after, .legs::before, .legs::after { content: ""; position: absolute; width: 4rpx; height: 245rpx; background: #8fdfbd; transform-origin: top; }
.arms::before { top: 182rpx; left: 50%; transform: rotate(31deg); }
.arms::after { top: 182rpx; left: 50%; transform: rotate(-31deg); }
.legs::before { top: 376rpx; left: 50%; height: 285rpx; transform: rotate(13deg); }
.legs::after { top: 376rpx; left: 50%; height: 285rpx; transform: rotate(-13deg); }
.plumb { position: absolute; top: 0; bottom: 0; left: 50%; border-left: 2rpx dashed rgba(231,165,74,.8); }
.float-chip { position: absolute; padding: 18rpx 23rpx; border: 1rpx solid rgba(186,243,214,.22); border-radius: 20rpx; color: #effff7; background: rgba(6,29,24,.74); font-size: 19rpx; }
.float-chip.top { top: 50rpx; right: 36rpx; }
.float-chip.bottom { right: 30rpx; bottom: 150rpx; }
.float-chip text { display: block; color: #8fdfbd; font-size: 31rpx; font-weight: 700; }
.float-chip small { color: #effff7; font-size: 18rpx; }
.trust-list { margin-top: 46rpx; border-top: 1rpx solid rgba(16,42,36,.12); }
.trust-item { padding: 28rpx 0; border-bottom: 1rpx solid rgba(16,42,36,.12); }
.num { display: block; margin-bottom: 14rpx; color: #8b9e98; font-size: 17rpx; font-weight: 800; letter-spacing: 3rpx; }
.trust-title { display: block; font-size: 25rpx; font-weight: 700; }
.trust-text { display: block; margin-top: 8rpx; color: #71847e; font-size: 21rpx; }
.section-head { display: flex; align-items: flex-end; justify-content: space-between; margin-top: 70rpx; }
.section-title { display: block; font-size: 45rpx; font-weight: 650; letter-spacing: -2rpx; }
.section-note { color: #71847e; font-size: 20rpx; }
.history-list { display: grid; gap: 18rpx; margin-top: 24rpx; }
.history-card { padding: 28rpx; border: 1rpx solid rgba(16,42,36,.12); border-radius: 28rpx; background: rgba(255,253,248,.84); }
.history-top { display: flex; align-items: center; justify-content: space-between; color: #71847e; font-size: 20rpx; }
.history-score { color: #19483d; font-size: 42rpx; font-weight: 700; }
.history-summary { display: block; margin-top: 16rpx; font-size: 24rpx; font-weight: 600; }
.history-empty { margin-top: 24rpx; padding: 60rpx 30rpx; border: 1rpx dashed rgba(16,42,36,.2); border-radius: 28rpx; color: #71847e; font-size: 22rpx; text-align: center; }
.boundary-card { display: flex; gap: 24rpx; margin-top: 64rpx; padding: 34rpx; border-radius: 30rpx; color: #edfbf5; background: #0e322b; }
.boundary-icon { display: flex; width: 55rpx; height: 55rpx; flex: 0 0 55rpx; align-items: center; justify-content: center; border: 1rpx solid rgba(143,223,189,.35); border-radius: 50%; color: #8fdfbd; font-family: Georgia, serif; font-style: italic; }
.boundary-title { display: block; margin-bottom: 10rpx; font-size: 26rpx; font-weight: 700; }
.boundary-text { display: block; color: rgba(237,251,245,.62); font-size: 20rpx; line-height: 1.7; }
.footer { padding: 45rpx 0 10rpx; color: #71847e; font-size: 18rpx; text-align: center; }
</style>
