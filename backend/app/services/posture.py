from app.models import AnalysisPayload, KeypointName
from app.services.geometry import (
    Point2D,
    knee_extension_offset,
    midpoint,
    signed_horizontal_angle,
    signed_vertical_angle,
)
from app.services.rules import METRIC_SPECS, STATUS_LABELS, grade_score, score_offset


def _point_map(payload: AnalysisPayload):
    return {
        point.name: Point2D(point.x, point.y)
        for point in payload.keypoints
    }


def _confidence_map(payload: AnalysisPayload):
    return {point.name: point.confidence for point in payload.keypoints}


def _direction(key: str, value: float, side: str | None = None) -> str:
    if key == "knee_extension_offset":
        return f"{side}_knee"
    if abs(value) < 0.05:
        return "neutral"
    if key in {"shoulder_tilt", "pelvic_tilt"}:
        return "left_high" if value > 0 else "right_high"
    return "right_lean" if value > 0 else "left_lean"


def _description(key: str, value: float, side: str | None = None) -> str:
    direction = _direction(key, value, side)
    descriptions = {
        "neutral": "当前指标处于设定参考范围内。",
        "left_high": "左侧相对升高。",
        "right_high": "右侧相对升高。",
        "left_lean": "相对中轴向左侧偏移。",
        "right_lean": "相对中轴向右侧偏移。",
        "left_knee": "左侧髋膝踝对位偏移为本次较差侧。",
        "right_knee": "右侧髋膝踝对位偏移为本次较差侧。",
    }
    return descriptions[direction]


def _metric(key: str, value: float, evidence: list[KeypointName], confidences, side=None):
    spec = METRIC_SPECS[key]
    offset = abs(value)
    score, status = score_offset(offset, spec)
    return {
        "key": key,
        "label": spec.label,
        "value_deg": round(value, 2),
        "offset_deg": round(offset, 2),
        "direction": _direction(key, value, side),
        "status": status,
        "status_label": STATUS_LABELS[status],
        "score": score,
        "weight": spec.weight,
        "thresholds_deg": {
            "good": spec.good,
            "mild": spec.mild,
            "moderate": spec.moderate,
            "severe": spec.severe,
        },
        "confidence": round(min(confidences[name] for name in evidence), 4),
        "evidence_points": [name.value for name in evidence],
        "description": _description(key, value, side),
        "explanation": spec.explanation,
    }


def calculate_posture(payload: AnalysisPayload) -> tuple[list[dict], dict, list[dict]]:
    points = _point_map(payload)
    confidences = _confidence_map(payload)
    left_shoulder = points[KeypointName.LEFT_SHOULDER]
    right_shoulder = points[KeypointName.RIGHT_SHOULDER]
    left_hip = points[KeypointName.LEFT_HIP]
    right_hip = points[KeypointName.RIGHT_HIP]
    shoulder_mid = midpoint(left_shoulder, right_shoulder)
    hip_mid = midpoint(left_hip, right_hip)
    ear_mid = midpoint(points[KeypointName.LEFT_EAR], points[KeypointName.RIGHT_EAR])

    knee_offsets = {
        "left": knee_extension_offset(
            left_hip, points[KeypointName.LEFT_KNEE], points[KeypointName.LEFT_ANKLE]
        ),
        "right": knee_extension_offset(
            right_hip, points[KeypointName.RIGHT_KNEE], points[KeypointName.RIGHT_ANKLE]
        ),
    }
    knee_side = max(knee_offsets, key=knee_offsets.get)
    knee_evidence = [
        KeypointName[f"{knee_side.upper()}_HIP"],
        KeypointName[f"{knee_side.upper()}_KNEE"],
        KeypointName[f"{knee_side.upper()}_ANKLE"],
    ]

    metrics = [
        _metric(
            "head_lateral_tilt", signed_vertical_angle(ear_mid, shoulder_mid),
            [KeypointName.LEFT_EAR, KeypointName.RIGHT_EAR, KeypointName.LEFT_SHOULDER, KeypointName.RIGHT_SHOULDER],
            confidences,
        ),
        _metric(
            "shoulder_tilt", signed_horizontal_angle(left_shoulder, right_shoulder),
            [KeypointName.LEFT_SHOULDER, KeypointName.RIGHT_SHOULDER], confidences,
        ),
        _metric(
            "trunk_lateral_lean", signed_vertical_angle(shoulder_mid, hip_mid),
            [KeypointName.LEFT_SHOULDER, KeypointName.RIGHT_SHOULDER, KeypointName.LEFT_HIP, KeypointName.RIGHT_HIP],
            confidences,
        ),
        _metric(
            "pelvic_tilt", signed_horizontal_angle(left_hip, right_hip),
            [KeypointName.LEFT_HIP, KeypointName.RIGHT_HIP], confidences,
        ),
        _metric("knee_extension_offset", knee_offsets[knee_side], knee_evidence, confidences, knee_side),
    ]

    total = round(sum(item["score"] * item["weight"] for item in metrics))
    grade, summary = grade_score(total)
    score = {
        "total": total,
        "grade": grade,
        "summary": summary,
        "method": "五项分段线性加权；仅在质量门禁通过后计算。",
        "is_demo": payload.demo,
    }

    severity_order = {"good": 0, "mild": 1, "moderate": 2, "severe": 3}
    tags = []
    for item in metrics:
        if item["status"] == "good":
            continue
        spec = METRIC_SPECS[item["key"]]
        tags.append({
            "code": spec.tag_code,
            "label": spec.tag_label,
            "severity": item["status"],
            "source_metric": item["key"],
            "offset_deg": item["offset_deg"],
        })
    tags.sort(key=lambda tag: (-severity_order[tag["severity"]], -tag["offset_deg"]))
    if not tags:
        tags.append({
            "code": "balanced",
            "label": "整体对位较好",
            "severity": "good",
            "source_metric": None,
            "offset_deg": 0,
        })
    return metrics, score, tags
