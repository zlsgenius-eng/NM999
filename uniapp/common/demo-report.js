export function createDemoReport() {
  const createdAt = new Date().toISOString();
  return {
    analysis_id: `demo-${Date.now()}`,
    created_at: createdAt,
    algorithm_version: "posture-front-1.0.0",
    pose_model: "demo-fixture",
    is_demo: true,
    view: "front",
    quality: { passed: true, mean_confidence: 0.95 },
    score: {
      total: 82,
      grade: "B",
      summary: "局部轻度关注",
      method: "演示结果：五项分段线性加权。",
      is_demo: true,
    },
    metrics: [
      { key: "head_lateral_tilt", label: "头颈侧倾", offset_deg: 1.8, score: 94, status: "good", status_label: "范围内", description: "双耳中点与双肩中点连线相对竖直方向的偏移。" },
      { key: "shoulder_tilt", label: "高低肩", offset_deg: 3.7, score: 78, status: "mild", status_label: "轻度关注", description: "左右肩峰连线相对水平面的夹角。" },
      { key: "trunk_lateral_lean", label: "躯干侧倾", offset_deg: 1.2, score: 96, status: "good", status_label: "范围内", description: "双肩中点与双髋中点连线相对竖直方向的偏移。" },
      { key: "pelvic_tilt", label: "骨盆侧倾", offset_deg: 2.4, score: 92, status: "good", status_label: "范围内", description: "左右髋点连线相对水平面的夹角。" },
      { key: "knee_extension_offset", label: "膝线偏移", offset_deg: 4.9, score: 98, status: "good", status_label: "范围内", description: "髋、膝、踝三点角相对 180° 的偏移。" },
    ],
    tags: [
      { code: "shoulder_asymmetry", label: "肩部水平关注", severity: "mild", offset_deg: 3.7 },
      { code: "balanced", label: "整体对位较好", severity: "good", offset_deg: 0 },
    ],
    overlay: null,
    training_plan: {
      id: "alignment_foundation",
      title: "基础对位与稳定训练",
      summary: "选择对称、低负荷、可控制的动作，不针对单侧做强行矫正。",
      duration_minutes: 6,
      sessions_per_week: 3,
      exercises: [
        {
          id: "chest_stretch",
          name: "门框胸肌拉伸",
          goal: "改善胸前侧紧张带来的含胸姿势倾向。",
          duration_sec: 90,
          sets: 2,
          reps: "每侧 20 秒",
          cues: ["前臂轻扶门框", "身体小幅前移", "不耸肩、不追求疼痛拉伸"],
        },
        {
          id: "scapular_retraction",
          name: "肩胛后缩控制",
          goal: "练习肩胛骨后缩与下沉的控制感。",
          duration_sec: 90,
          sets: 2,
          reps: "8–12 次",
          cues: ["双臂自然放松", "肩胛轻向后下方移动", "避免腰部代偿"],
        },
      ],
      safety_note: "本方案为一般性训练参考，不是个体化康复处方。出现疼痛、麻木、头晕或近期外伤时请停止，并咨询合格专业人员。",
    },
    disclaimer: "演示数据仅用于产品流程预览，不构成医学诊断或治疗建议。",
  };
}
