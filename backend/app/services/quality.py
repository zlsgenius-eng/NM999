from app.errors import ApiError
from app.models import AnalysisPayload, KeypointName

MAX_TILT_DEG = 5.0
MIN_STABLE_MS = 800
MIN_POINT_CONFIDENCE = 0.45
MIN_MEAN_CONFIDENCE = 0.60

REQUIRED_CONFIDENCE_POINTS = {
    KeypointName.LEFT_EAR,
    KeypointName.RIGHT_EAR,
    KeypointName.LEFT_SHOULDER,
    KeypointName.RIGHT_SHOULDER,
    KeypointName.LEFT_HIP,
    KeypointName.RIGHT_HIP,
    KeypointName.LEFT_KNEE,
    KeypointName.RIGHT_KNEE,
    KeypointName.LEFT_ANKLE,
    KeypointName.RIGHT_ANKLE,
}


def validate_quality(payload: AnalysisPayload) -> dict:
    issues = []
    points = {point.name: point for point in payload.keypoints}
    missing = sorted(REQUIRED_CONFIDENCE_POINTS - set(points), key=lambda name: name.value)
    if missing:
        issues.append({
            "code": "MISSING_KEYPOINTS",
            "message": "关键点不完整，请确保全身无遮挡。",
            "points": [name.value for name in missing],
        })

    out_of_bounds = [
        point.name.value for point in payload.keypoints
        if point.x > payload.image_width or point.y > payload.image_height
    ]
    if out_of_bounds:
        issues.append({
            "code": "KEYPOINT_OUT_OF_BOUNDS",
            "message": "关键点超出原图坐标范围，请检查模型输出与原图尺寸。",
            "points": out_of_bounds,
        })

    capture = payload.capture
    if not capture.alignment_passed or abs(capture.pitch_deg) > MAX_TILT_DEG or abs(capture.roll_deg) > MAX_TILT_DEG:
        issues.append({
            "code": "CAMERA_NOT_VERTICAL",
            "message": f"拍摄时手机不够垂直，请将俯仰和横滚均控制在 {MAX_TILT_DEG:.0f}° 内。",
        })
    if capture.stable_ms < MIN_STABLE_MS:
        issues.append({
            "code": "CAMERA_NOT_STABLE",
            "message": f"垂直稳定时间不足 {MIN_STABLE_MS}ms，请保持姿势后重拍。",
        })

    required_points = [points[name] for name in REQUIRED_CONFIDENCE_POINTS if name in points]
    mean_confidence = (
        sum(point.confidence for point in required_points) / len(required_points)
        if required_points else 0.0
    )
    low_confidence = [
        point.name.value for point in required_points
        if point.confidence < MIN_POINT_CONFIDENCE
    ]
    if low_confidence:
        issues.append({
            "code": "LOW_KEYPOINT_CONFIDENCE",
            "message": "部分必需关键点置信度不足，请改善光线并避免遮挡。",
            "points": low_confidence,
        })
    if mean_confidence < MIN_MEAN_CONFIDENCE:
        issues.append({
            "code": "LOW_MEAN_CONFIDENCE",
            "message": "整体关键点置信度不足，无法可靠出分。",
        })

    if issues:
        raise ApiError(422, "QUALITY_FAILED", "照片质量未通过，暂不出具体态评分。", issues)

    optional_points = set(points) - REQUIRED_CONFIDENCE_POINTS
    warnings = [
        f"{points[name].value} 置信度较低，仅降低该骨骼线的显示权重。"
        for name in optional_points if points[name].confidence < MIN_POINT_CONFIDENCE
    ]
    return {
        "passed": True,
        "mean_confidence": round(mean_confidence, 4),
        "required_point_count": len(REQUIRED_CONFIDENCE_POINTS),
        "capture": {
            "pitch_deg": capture.pitch_deg,
            "roll_deg": capture.roll_deg,
            "stable_ms": capture.stable_ms,
            "sensor_source": capture.sensor_source,
        },
        "warnings": warnings,
    }
