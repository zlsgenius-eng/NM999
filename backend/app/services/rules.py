from dataclasses import dataclass


@dataclass(frozen=True)
class MetricSpec:
    label: str
    weight: float
    good: float
    mild: float
    moderate: float
    severe: float
    tag_code: str
    tag_label: str
    explanation: str


METRIC_SPECS = {
    "head_lateral_tilt": MetricSpec(
        "头颈侧倾", 0.15, 3, 6, 10, 15,
        "head_lateral_tilt", "头颈对位关注",
        "双耳中点与双肩中点连线相对竖直方向的偏移。",
    ),
    "shoulder_tilt": MetricSpec(
        "高低肩", 0.25, 3, 6, 10, 15,
        "shoulder_asymmetry", "肩部水平关注",
        "左右肩峰连线相对水平面的夹角。",
    ),
    "trunk_lateral_lean": MetricSpec(
        "躯干侧倾", 0.20, 3, 6, 10, 15,
        "trunk_lateral_lean", "躯干对位关注",
        "双肩中点与双髋中点连线相对竖直方向的偏移。",
    ),
    "pelvic_tilt": MetricSpec(
        "骨盆侧倾", 0.20, 3, 6, 10, 15,
        "pelvic_obliquity", "骨盆水平关注",
        "左右髋点连线相对水平面的夹角。",
    ),
    "knee_extension_offset": MetricSpec(
        "膝线偏移", 0.20, 5, 10, 15, 20,
        "knee_alignment", "下肢对位关注",
        "髋、膝、踝三点角相对 180° 的偏移，取左右较差侧。",
    ),
}

STATUS_LABELS = {
    "good": "范围内",
    "mild": "轻度关注",
    "moderate": "中度关注",
    "severe": "重点关注",
}


def score_offset(offset: float, spec: MetricSpec) -> tuple[int, str]:
    if offset <= spec.good:
        return 100, "good"
    if offset <= spec.mild:
        ratio = (offset - spec.good) / (spec.mild - spec.good)
        return round(100 - 15 * ratio), "mild"
    if offset <= spec.moderate:
        ratio = (offset - spec.mild) / (spec.moderate - spec.mild)
        return round(85 - 30 * ratio), "moderate"
    if offset <= spec.severe:
        ratio = (offset - spec.moderate) / (spec.severe - spec.moderate)
        return max(0, round(55 - 55 * ratio)), "severe"
    return 0, "severe"


def grade_score(total: int) -> tuple[str, str]:
    if total >= 90:
        return "A", "整体对位较好"
    if total >= 75:
        return "B", "局部轻度关注"
    if total >= 60:
        return "C", "建议规律训练"
    return "D", "建议专业评估"
