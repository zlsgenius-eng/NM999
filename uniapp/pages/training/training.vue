<template>
  <view class="page">
    <view v-if="!plan" class="empty-panel">
      <view class="empty-art">练</view>
      <text class="empty-title">报告生成后可开始跟练</text>
      <text class="empty-text">训练动作会根据关注标签匹配，最多展示四个动作。</text>
      <button class="primary-button" @tap="backToReport">查看报告</button>
    </view>

    <block v-else>
      <view class="heading">
        <text class="eyebrow">GUIDED EXERCISE</text>
        <text class="page-title">{{ plan.title }}</text>
        <text class="lead">{{ plan.summary }}</text>
        <view class="duration-badge">{{ plan.duration_minutes }} 分钟 · {{ plan.sessions_per_week }} 次/周</view>
      </view>

      <view class="player">
        <view class="player-top"><text>动作 {{ index + 1 }} / {{ plan.exercises.length }}</text><text>{{ current.goal }}</text></view>
        <view class="exercise-visual">
          <view class="breath one"></view><view class="breath two"></view>
          <text class="glyph">{{ glyph }}</text>
        </view>
        <view class="exercise-copy">
          <text class="sets">{{ current.sets }} 组 · {{ current.reps }}</text>
          <text class="exercise-name">{{ current.name }}</text>
        </view>
        <view class="timer-wrap"><text class="timer">{{ timeText }}</text><text class="timer-label">{{ timerLabel }}</text></view>
        <view class="timer-track"><view class="timer-fill" :style="{ width: progress + '%' }"></view></view>
        <view class="controls">
          <button class="icon-button" :disabled="index === 0" @tap="previous">←</button>
          <button class="start-button" @tap="toggleTimer">{{ running ? "暂停" : completed.includes(index) ? "再练一次" : "开始计时" }}</button>
          <button class="icon-button" :disabled="index === plan.exercises.length - 1" @tap="next">→</button>
        </view>
      </view>

      <view class="cue-card">
        <view class="card-head"><text>动作要点</text><text>保持自然呼吸</text></view>
        <text v-for="cue in current.cues" :key="cue" class="cue-line">◆ {{ cue }}</text>
      </view>

      <view class="safety-card">
        <text class="safety-title">停止条件</text>
        <text class="safety-text">{{ plan.safety_note }}</text>
      </view>

      <view class="list-card">
        <view class="card-head"><text>本次动作</text><text>{{ completed.length }} 完成</text></view>
        <view v-for="(exercise, exerciseIndex) in plan.exercises" :key="exercise.id" class="exercise-row" :class="{ active: exerciseIndex === index }" @tap="select(exerciseIndex)">
          <view class="exercise-num">{{ String(exerciseIndex + 1).padStart(2, "0") }}</view>
          <view class="exercise-list-copy"><text>{{ exercise.name }}</text><small>{{ exercise.reps }}</small></view>
          <text class="done-mark">{{ completed.includes(exerciseIndex) ? "✓" : "" }}</text>
        </view>
      </view>
    </block>
  </view>
</template>

<script>
import { getLastAnalysis } from "@/common/storage.js";

const GLYPHS = {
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

export default {
  data() {
    return {
      plan: null,
      index: 0,
      remaining: 0,
      duration: 0,
      running: false,
      timer: null,
      completed: [],
      timerLabel: "准备开始",
    };
  },
  computed: {
    current() {
      return this.plan?.exercises?.[this.index] || {};
    },
    timeText() {
      const minutes = Math.floor(this.remaining / 60);
      const seconds = this.remaining % 60;
      return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    },
    progress() {
      if (!this.duration) return 0;
      return Math.min(100, Math.max(0, (1 - this.remaining / this.duration) * 100));
    },
    glyph() {
      return GLYPHS[this.current.id] || "练";
    },
  },
  onLoad() {
    const report = getLastAnalysis();
    this.plan = report?.training_plan || null;
    this.loadExercise(0);
  },
  onUnload() {
    this.clearTimer();
  },
  methods: {
    loadExercise(index) {
      if (!this.plan) return;
      this.clearTimer();
      this.index = index;
      this.duration = this.current.duration_sec;
      this.remaining = this.duration;
      this.timerLabel = this.completed.includes(index) ? "本动作已完成" : "准备开始";
    },
    toggleTimer() {
      if (this.running) {
        this.pause();
        return;
      }
      if (this.completed.includes(this.index)) {
        this.completed = this.completed.filter((item) => item !== this.index);
        this.remaining = this.duration;
      }
      this.running = true;
      this.timerLabel = "保持自然呼吸";
      this.timer = setInterval(() => {
        this.remaining -= 1;
        if (this.remaining <= 0) this.finish();
      }, 1000);
    },
    pause() {
      this.clearTimer();
      this.timerLabel = "已暂停";
    },
    clearTimer() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.running = false;
    },
    finish() {
      this.clearTimer();
      this.remaining = 0;
      if (!this.completed.includes(this.index)) this.completed = [...this.completed, this.index];
      this.timerLabel = this.completed.length === this.plan.exercises.length ? "本次训练完成" : "本动作已完成";
    },
    previous() {
      if (this.index > 0) this.loadExercise(this.index - 1);
    },
    next() {
      if (this.index < this.plan.exercises.length - 1) this.loadExercise(this.index + 1);
    },
    select(index) {
      this.loadExercise(index);
    },
    backToReport() {
      uni.navigateBack();
    },
  },
};
</script>

<style scoped>
.page { min-height: 100vh; padding: 34rpx 24rpx 60rpx; background: radial-gradient(circle at 12% 4%, rgba(143,223,189,.22), transparent 480rpx), #f4f0e8; }
.heading { position: relative; margin-bottom: 28rpx; padding-right: 170rpx; }
.eyebrow { display: block; color: #19483d; font-size: 17rpx; font-weight: 800; letter-spacing: 4rpx; }
.page-title { display: block; margin-top: 10rpx; font-size: 59rpx; font-weight: 650; line-height: 1.12; letter-spacing: -4rpx; }
.lead { display: block; margin-top: 14rpx; color: #71847e; font-size: 22rpx; line-height: 1.65; }
.duration-badge { position: absolute; right: 0; bottom: 0; padding: 10rpx 18rpx; border: 1rpx solid rgba(16,42,36,.12); border-radius: 999rpx; color: #36564e; background: rgba(255,253,248,.68); font-size: 18rpx; }
.player { overflow: hidden; border-radius: 38rpx; color: #edfbf5; background: #0e322b; box-shadow: 0 26rpx 60rpx rgba(14,50,43,.2); }
.player-top { display: flex; justify-content: space-between; gap: 20rpx; padding: 24rpx; color: rgba(237,251,245,.52); font-size: 17rpx; }
.player-top text:last-child { max-width: 440rpx; text-align: right; }
.exercise-visual { position: relative; display: flex; height: 430rpx; align-items: center; justify-content: center; overflow: hidden; background-image: linear-gradient(rgba(143,223,189,.04) 1rpx, transparent 1rpx), linear-gradient(90deg, rgba(143,223,189,.04) 1rpx, transparent 1rpx); background-size: 44rpx 44rpx; }
.breath { position: absolute; width: 300rpx; height: 300rpx; border: 1rpx solid rgba(143,223,189,.2); border-radius: 50%; }
.breath.two { width: 200rpx; height: 200rpx; }
.glyph { color: #8fdfbd; font-size: 108rpx; font-weight: 300; }
.exercise-copy { text-align: center; }
.sets { display: block; color: #8fdfbd; font-size: 18rpx; font-weight: 700; }
.exercise-name { display: block; margin-top: 10rpx; font-size: 39rpx; font-weight: 650; letter-spacing: -1rpx; }
.timer-wrap { margin-top: 24rpx; text-align: center; }
.timer { display: block; font-size: 80rpx; font-weight: 400; line-height: 1; letter-spacing: -3rpx; }
.timer-label { display: block; margin-top: 10rpx; color: rgba(237,251,245,.52); font-size: 18rpx; }
.timer-track { height: 5rpx; margin: 30rpx 28rpx 0; overflow: hidden; border-radius: 999rpx; background: rgba(255,255,255,.12); }
.timer-fill { height: 100%; background: #8fdfbd; transition: width .3s linear; }
.controls { display: flex; align-items: center; justify-content: center; gap: 20rpx; padding: 36rpx 28rpx 44rpx; }
.icon-button { display: flex; width: 80rpx; height: 80rpx; align-items: center; justify-content: center; margin: 0; border: 1rpx solid rgba(255,255,255,.15); border-radius: 50%; color: #edfbf5; background: rgba(255,255,255,.04); font-size: 25rpx; line-height: 80rpx; }
.icon-button[disabled] { opacity: .25; }
.start-button { width: 250rpx; height: 86rpx; margin: 0; border-radius: 22rpx; color: #0e322b; background: #8fdfbd; font-size: 24rpx; font-weight: 700; line-height: 86rpx; }
.cue-card, .safety-card, .list-card { margin-top: 20rpx; padding: 0 28rpx 28rpx; border: 1rpx solid rgba(16,42,36,.12); border-radius: 30rpx; background: rgba(255,253,248,.88); }
.card-head { display: flex; justify-content: space-between; padding: 26rpx 0 20rpx; font-size: 23rpx; font-weight: 700; }
.card-head text:last-child { color: #71847e; font-size: 18rpx; font-weight: 500; }
.cue-line { display: block; margin-top: 12rpx; color: #36564e; font-size: 21rpx; line-height: 1.55; }
.safety-card { padding: 28rpx; color: #754019; background: #fff2dc; border-color: rgba(231,165,74,.18); }
.safety-title { display: block; font-size: 23rpx; font-weight: 700; }
.safety-text { display: block; margin-top: 9rpx; font-size: 19rpx; line-height: 1.65; }
.exercise-row { display: flex; align-items: center; gap: 18rpx; padding: 17rpx 14rpx; border-radius: 18rpx; }
.exercise-row.active { background: #e2f5eb; }
.exercise-num { display: flex; width: 46rpx; height: 46rpx; align-items: center; justify-content: center; border-radius: 50%; color: #71847e; background: rgba(16,42,36,.07); font-size: 17rpx; }
.exercise-row.active .exercise-num { color: #fffdf8; background: #0e322b; }
.exercise-list-copy { flex: 1; }
.exercise-list-copy text { display: block; font-size: 22rpx; font-weight: 650; }
.exercise-list-copy small { display: block; margin-top: 4rpx; color: #71847e; font-size: 17rpx; }
.done-mark { color: #319a71; font-size: 25rpx; }
.empty-panel { display: flex; min-height: 75vh; align-items: center; justify-content: center; flex-direction: column; text-align: center; }
.empty-art { display: flex; width: 210rpx; height: 210rpx; align-items: center; justify-content: center; margin-bottom: 28rpx; border-radius: 50%; color: #71847e; background: rgba(16,42,36,.06); font-size: 70rpx; }
.empty-title { font-size: 32rpx; font-weight: 700; }
.empty-text { max-width: 500rpx; margin: 12rpx 0 28rpx; color: #71847e; font-size: 21rpx; line-height: 1.7; }
.primary-button { width: 320rpx; height: 88rpx; margin: 0; border-radius: 22rpx; color: #fffdf8; background: #0e322b; font-size: 24rpx; line-height: 88rpx; }
</style>
