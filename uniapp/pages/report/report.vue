<template>
  <view class="page">
    <view v-if="!report" class="empty-panel">
      <view class="empty-art">人</view>
      <text class="empty-title">还没有检测报告</text>
      <text class="empty-text">先完成一张正面全身照。质量门禁通过后才会生成评分。</text>
      <button class="primary-button" @tap="goCapture">去检测</button>
    </view>

    <block v-else>
      <view class="heading">
        <text class="eyebrow">POSTURE REPORT</text>
        <text class="page-title">评估报告</text>
        <view class="badge-row">
          <text v-if="report.is_demo" class="badge demo">演示数据</text>
          <text class="badge">正面视图</text>
          <text class="badge">v{{ report.algorithm_version }}</text>
        </view>
        <text class="report-meta">{{ formatDate(report.created_at) }} · 编号 {{ shortId }}</text>
      </view>

      <view class="score-card">
        <view class="score-ring" :style="scoreStyle">
          <view class="score-inner"><text class="score-value">{{ report.score.total }}</text><text class="score-unit">/ 100</text></view>
        </view>
        <view class="score-copy">
          <text class="grade">{{ report.score.grade }} 级</text>
          <text class="score-title">{{ report.score.summary }}</text>
          <text class="score-method">{{ report.score.method }}</text>
        </view>
      </view>

      <view class="overlay-card">
        <view class="card-head"><text>骨骼叠加</text><text>平均置信度 {{ confidencePercent }}%</text></view>
        <image v-if="report.overlay && report.overlay.data_url" class="overlay-image" :src="report.overlay.data_url" mode="widthFix"></image>
        <view v-else class="overlay-placeholder">
          <view class="demo-body">
            <view class="demo-head"></view><view class="demo-line"></view>
            <view class="demo-arms"></view><view class="demo-legs"></view>
          </view>
          <text>演示报告未附骨骼图</text>
        </view>
      </view>

      <view class="metrics-card">
        <view class="card-head"><text>五项指标</text><text>二维图像估算</text></view>
        <view v-for="metric in report.metrics" :key="metric.key" class="metric-row">
          <view class="metric-head">
            <view><text class="metric-name">{{ metric.label }}</text><text class="metric-desc">{{ metric.description }}</text></view>
            <view class="metric-value"><strong>{{ Number(metric.offset_deg).toFixed(1) }}°</strong><text>{{ metric.status_label }}</text></view>
          </view>
          <view class="metric-track"><view class="metric-fill" :class="metric.status" :style="{ width: Math.max(4, metric.score) + '%' }"></view></view>
        </view>
      </view>

      <view class="tag-card">
        <text class="card-title">本次关注</text>
        <view class="tags">
          <text v-for="tag in report.tags" :key="tag.code" class="tag" :class="tag.severity">{{ tag.label }}</text>
        </view>
      </view>

      <view class="plan-card">
        <text class="eyebrow light">NEXT STEP</text>
        <text class="plan-title">{{ report.training_plan.title }}</text>
        <text class="plan-summary">{{ report.training_plan.summary }}</text>
        <view class="plan-meta">
          <view><strong>{{ report.training_plan.duration_minutes }}</strong><text>分钟</text></view>
          <view><strong>{{ report.training_plan.exercises.length }}</strong><text>个动作</text></view>
          <view><strong>{{ report.training_plan.sessions_per_week }}</strong><text>次 / 周</text></view>
        </view>
        <button class="plan-button" @tap="startTraining">开始跟练 →</button>
      </view>

      <text class="disclaimer">{{ report.disclaimer }}</text>
    </block>
  </view>
</template>

<script>
import { getLastAnalysis } from "@/common/storage.js";

export default {
  data() {
    return { report: null };
  },
  computed: {
    shortId() {
      return this.report?.analysis_id?.slice(0, 8) || "—";
    },
    confidencePercent() {
      return Math.round((this.report?.quality?.mean_confidence || 0) * 100);
    },
    scoreStyle() {
      const score = Math.max(0, Math.min(100, this.report?.score?.total || 0));
      return {
        background: `conic-gradient(#0e322b ${score}%, rgba(16,42,36,.08) ${score}% 100%)`,
      };
    },
  },
  onShow() {
    this.report = getLastAnalysis();
  },
  methods: {
    goCapture() {
      uni.redirectTo({ url: "/pages/capture/capture" });
    },
    startTraining() {
      uni.navigateTo({ url: "/pages/training/training" });
    },
    formatDate(value) {
      if (!value) return "刚刚";
      const date = new Date(value);
      return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    },
  },
};
</script>

<style scoped>
.page { min-height: 100vh; padding: 34rpx 24rpx 60rpx; background: radial-gradient(circle at 90% 8%, rgba(143,223,189,.2), transparent 500rpx), #f4f0e8; }
.eyebrow { display: block; color: #19483d; font-size: 17rpx; font-weight: 800; letter-spacing: 4rpx; }
.heading { margin-bottom: 28rpx; }
.page-title { display: block; margin-top: 10rpx; font-size: 66rpx; font-weight: 650; letter-spacing: -4rpx; }
.badge-row { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 20rpx; }
.badge { padding: 10rpx 18rpx; border: 1rpx solid rgba(16,42,36,.12); border-radius: 999rpx; color: #36564e; background: rgba(255,253,248,.65); font-size: 18rpx; }
.badge.demo { border-color: rgba(231,165,74,.26); color: #845716; background: #fff2dc; }
.report-meta { display: block; margin-top: 18rpx; color: #71847e; font-size: 20rpx; }
.score-card, .overlay-card, .metrics-card, .tag-card { margin-top: 20rpx; border: 1rpx solid rgba(16,42,36,.12); border-radius: 32rpx; background: rgba(255,253,248,.88); box-shadow: 0 18rpx 38rpx rgba(14,50,43,.07); }
.score-card { display: flex; align-items: center; gap: 30rpx; padding: 36rpx 30rpx; }
.score-ring { display: flex; width: 210rpx; height: 210rpx; flex: 0 0 210rpx; align-items: center; justify-content: center; border-radius: 50%; }
.score-inner { display: flex; width: 166rpx; height: 166rpx; align-items: center; justify-content: center; flex-direction: column; border-radius: 50%; background: #fffdf8; }
.score-value { font-size: 65rpx; font-weight: 600; line-height: 1; letter-spacing: -4rpx; }
.score-unit { margin-top: 6rpx; color: #71847e; font-size: 17rpx; }
.score-copy { flex: 1; }
.grade { display: inline-block; padding: 8rpx 16rpx; border-radius: 999rpx; color: #19483d; background: #e2f5eb; font-size: 18rpx; font-weight: 700; }
.score-title { display: block; margin-top: 16rpx; font-size: 34rpx; font-weight: 650; }
.score-method { display: block; margin-top: 9rpx; color: #71847e; font-size: 18rpx; line-height: 1.5; }
.card-head { display: flex; align-items: center; justify-content: space-between; padding: 27rpx 28rpx; border-bottom: 1rpx solid rgba(16,42,36,.09); font-size: 24rpx; font-weight: 700; }
.card-head text:last-child { color: #71847e; font-size: 18rpx; font-weight: 500; }
.overlay-card { overflow: hidden; }
.overlay-image { display: block; width: 100%; background: #edf3f0; }
.overlay-placeholder { display: flex; height: 500rpx; align-items: center; justify-content: center; flex-direction: column; background: linear-gradient(145deg, #dbe8e1, #b8cec3); }
.overlay-placeholder text { margin-top: 22rpx; color: rgba(16,42,36,.55); font-size: 19rpx; }
.demo-body { position: relative; width: 250rpx; height: 340rpx; }
.demo-head { position: absolute; top: 0; left: 50%; width: 62rpx; height: 78rpx; border-radius: 50%; background: #78968a; transform: translateX(-50%); }
.demo-line { position: absolute; top: 78rpx; left: 50%; width: 38rpx; height: 170rpx; border-radius: 20rpx; background: #78968a; transform: translateX(-50%); }
.demo-arms::before, .demo-arms::after, .demo-legs::before, .demo-legs::after { content: ""; position: absolute; width: 26rpx; border-radius: 18rpx; background: #78968a; }
.demo-arms::before { top: 92rpx; left: 64rpx; height: 160rpx; transform: rotate(27deg); }
.demo-arms::after { top: 92rpx; right: 64rpx; height: 160rpx; transform: rotate(-27deg); }
.demo-legs::before { top: 235rpx; left: 78rpx; height: 150rpx; transform: rotate(7deg); }
.demo-legs::after { top: 235rpx; right: 78rpx; height: 150rpx; transform: rotate(-7deg); }
.metrics-card { overflow: hidden; }
.metric-row { padding: 22rpx 28rpx; border-bottom: 1rpx solid rgba(16,42,36,.08); }
.metric-row:last-child { border-bottom: 0; }
.metric-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20rpx; }
.metric-name { display: block; font-size: 23rpx; font-weight: 700; }
.metric-desc { display: block; margin-top: 6rpx; color: #71847e; font-size: 17rpx; line-height: 1.45; }
.metric-value { flex: 0 0 120rpx; text-align: right; }
.metric-value strong { display: block; font-size: 25rpx; }
.metric-value text { display: block; margin-top: 3rpx; color: #71847e; font-size: 17rpx; }
.metric-track { height: 9rpx; margin-top: 15rpx; overflow: hidden; border-radius: 999rpx; background: rgba(16,42,36,.08); }
.metric-fill { height: 100%; border-radius: inherit; background: #8fdfbd; }
.metric-fill.mild { background: #e7a54a; }
.metric-fill.moderate, .metric-fill.severe { background: #c7544c; }
.tag-card { padding: 28rpx; }
.card-title { display: block; font-size: 24rpx; font-weight: 700; }
.tags { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 18rpx; }
.tag { padding: 10rpx 16rpx; border-radius: 12rpx; color: #7a4b0f; background: #fff2dc; font-size: 19rpx; }
.tag.good { color: #19483d; background: #e2f5eb; }
.plan-card { margin-top: 20rpx; padding: 34rpx 30rpx; border-radius: 32rpx; color: #edfbf5; background: radial-gradient(circle at 90% 10%, rgba(143,223,189,.18), transparent 350rpx), #0e322b; }
.eyebrow.light { color: #8fdfbd; }
.plan-title { display: block; margin-top: 15rpx; font-size: 36rpx; font-weight: 650; }
.plan-summary { display: block; margin-top: 10rpx; color: rgba(237,251,245,.6); font-size: 20rpx; line-height: 1.6; }
.plan-meta { display: flex; gap: 50rpx; margin-top: 28rpx; }
.plan-meta strong { display: block; color: #8fdfbd; font-size: 39rpx; font-weight: 600; }
.plan-meta text { display: block; margin-top: 4rpx; color: rgba(237,251,245,.5); font-size: 17rpx; }
.plan-button { height: 88rpx; margin: 28rpx 0 0; border-radius: 22rpx; color: #0e322b; background: #8fdfbd; font-size: 24rpx; font-weight: 700; line-height: 88rpx; }
.disclaimer { display: block; margin-top: 24rpx; color: #71847e; font-size: 18rpx; line-height: 1.6; }
.empty-panel { display: flex; min-height: 75vh; align-items: center; justify-content: center; flex-direction: column; padding: 40rpx; text-align: center; }
.empty-art { display: flex; width: 220rpx; height: 260rpx; align-items: center; justify-content: center; margin-bottom: 28rpx; border-radius: 110rpx 110rpx 45rpx 45rpx; color: #71847e; background: rgba(16,42,36,.06); font-size: 70rpx; }
.empty-title { font-size: 34rpx; font-weight: 700; }
.empty-text { max-width: 500rpx; margin: 12rpx 0 28rpx; color: #71847e; font-size: 21rpx; line-height: 1.7; }
.primary-button { width: 320rpx; height: 88rpx; margin: 0; border-radius: 22rpx; color: #fffdf8; background: #0e322b; font-size: 24rpx; line-height: 88rpx; }
</style>
