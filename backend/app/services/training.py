from copy import deepcopy


EXERCISES = {
    "neck_mobility": {
        "id": "neck_mobility",
        "name": "颈部活动与控制",
        "goal": "在无痛范围内练习头颈回正与轻柔活动。",
        "duration_sec": 90,
        "sets": 2,
        "reps": "每方向 4 次",
        "cues": ["坐直并放松肩部", "缓慢回到中立位，不甩头", "保持自然呼吸"],
    },
    "chest_stretch": {
        "id": "chest_stretch",
        "name": "门框胸肌拉伸",
        "goal": "改善胸前侧紧张带来的含胸姿势倾向。",
        "duration_sec": 90,
        "sets": 2,
        "reps": "每侧 20 秒",
        "cues": ["前臂轻扶门框", "身体小幅前移", "不耸肩、不追求疼痛拉伸"],
    },
    "scapular_retraction": {
        "id": "scapular_retraction",
        "name": "肩胛后缩控制",
        "goal": "练习肩胛骨后缩与下沉的控制感。",
        "duration_sec": 90,
        "sets": 2,
        "reps": "8–12 次",
        "cues": ["双臂自然放松", "肩胛轻向后下方移动", "避免腰部代偿"],
    },
    "dead_bug": {
        "id": "dead_bug",
        "name": "死虫式核心控制",
        "goal": "练习躯干稳定与四肢协调。",
        "duration_sec": 120,
        "sets": 2,
        "reps": "每侧 6 次",
        "cues": ["腰背保持舒适中立", "缓慢伸展对侧手脚", "腰部不适时缩小幅度"],
    },
    "side_bridge": {
        "id": "side_bridge",
        "name": "跪姿侧桥",
        "goal": "进行低负荷的躯干侧向稳定训练。",
        "duration_sec": 120,
        "sets": 2,
        "reps": "每侧 10–20 秒",
        "cues": ["从膝支撑短力臂开始", "身体保持长直线", "左右两侧均匀练习"],
    },
    "glute_bridge": {
        "id": "glute_bridge",
        "name": "臀桥",
        "goal": "练习髋伸与骨盆控制。",
        "duration_sec": 120,
        "sets": 2,
        "reps": "10–15 次",
        "cues": ["双脚踩稳", "轻收腹部后抬髋", "不过度顶腰"],
    },
    "clamshell": {
        "id": "clamshell",
        "name": "蚌式开合",
        "goal": "练习髋外展肌群的低负荷控制。",
        "duration_sec": 120,
        "sets": 2,
        "reps": "每侧 10–12 次",
        "cues": ["骨盆保持叠放", "膝盖缓慢打开", "避免身体向后翻转"],
    },
    "short_foot": {
        "id": "short_foot",
        "name": "短足足底控制",
        "goal": "练习足弓与下肢力线的基础控制。",
        "duration_sec": 90,
        "sets": 2,
        "reps": "每侧 6–8 次",
        "cues": ["脚趾放松", "轻缩短足底", "不要蜷曲脚趾"],
    },
    "sit_to_stand": {
        "id": "sit_to_stand",
        "name": "坐站对位练习",
        "goal": "在功能性动作中练习膝与脚尖方向协调。",
        "duration_sec": 120,
        "sets": 2,
        "reps": "8–12 次",
        "cues": ["使用稳固座椅", "膝盖跟随脚尖方向", "缓慢坐下，不追求深度"],
    },
    "posture_reset": {
        "id": "posture_reset",
        "name": "自然站立重置",
        "goal": "建立轻松、可持续的站立对位感。",
        "duration_sec": 90,
        "sets": 2,
        "reps": "60 秒",
        "cues": ["双脚舒适承重", "视线平视", "避免刻意挺腰或夹肩"],
    },
    "walking": {
        "id": "walking",
        "name": "轻松步行",
        "goal": "以低强度活动维持日常运动量。",
        "duration_sec": 120,
        "sets": 1,
        "reps": "2–5 分钟",
        "cues": ["选择平坦路面", "保持可交谈强度", "不以矫正姿势为目标"],
    },
}

TAG_EXERCISES = {
    "head_lateral_tilt": ["neck_mobility", "scapular_retraction"],
    "shoulder_asymmetry": ["chest_stretch", "scapular_retraction"],
    "trunk_lateral_lean": ["dead_bug", "side_bridge"],
    "pelvic_obliquity": ["glute_bridge", "clamshell"],
    "knee_alignment": ["short_foot", "sit_to_stand"],
    "balanced": ["posture_reset", "walking"],
}

SAFETY_NOTE = "本方案为一般性训练参考，不是个体化康复处方。出现疼痛、麻木、头晕或近期外伤时请停止，并咨询合格医疗或康复专业人员。"


def match_training_plan(tags: list[dict]) -> dict:
    selected = []
    matched_tags = []
    for tag in tags:
        code = tag["code"]
        matched_tags.append(code)
        for exercise_id in TAG_EXERCISES.get(code, []):
            if exercise_id not in selected:
                selected.append(exercise_id)
    if not selected:
        selected = TAG_EXERCISES["balanced"]
        matched_tags = ["balanced"]
    selected = selected[:4]
    exercises = [deepcopy(EXERCISES[exercise_id]) for exercise_id in selected]
    duration_minutes = max(1, round(sum(item["duration_sec"] * item["sets"] for item in exercises) / 60))
    is_balanced = matched_tags == ["balanced"]
    return {
        "id": "maintenance" if is_balanced else "alignment_foundation",
        "title": "日常体态保持" if is_balanced else "基础对位与稳定训练",
        "summary": "优先选择对称、低负荷、可控制的动作，不针对单侧做强行矫正。",
        "matched_tags": matched_tags,
        "sessions_per_week": 3,
        "duration_minutes": duration_minutes,
        "exercises": exercises,
        "safety_note": SAFETY_NOTE,
    }


def list_training_exercises() -> list[dict]:
    return [deepcopy(exercise) for exercise in EXERCISES.values()]
