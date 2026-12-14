from datetime import datetime, timezone
from uuid import uuid4

from PIL import Image

from app import ALGORITHM_VERSION
from app.errors import ApiError
from app.models import AnalysisPayload
from app.services.overlay import create_overlay
from app.services.posture import calculate_posture
from app.services.quality import validate_quality
from app.services.training import match_training_plan

DISCLAIMER = "结果仅用于体态筛查与一般性训练参考，不构成医学诊断或治疗建议。正面照片无法评估头前引等矢状面指标。"


def analyze_posture(payload: AnalysisPayload, image: Image.Image) -> dict:
    quality = validate_quality(payload)
    try:
        metrics, score, tags = calculate_posture(payload)
    except ValueError as error:
        raise ApiError(
            422,
            "QUALITY_FAILED",
            "关键点形成退化骨骼连线，暂不出具体态评分。",
            [{"code": "DEGENERATE_GEOMETRY", "message": str(error)}],
        ) from error
    plan = match_training_plan(tags)
    _, overlay_data_url = create_overlay(image, payload, metrics)
    return {
        "analysis_id": str(uuid4()),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "algorithm_version": ALGORITHM_VERSION,
        "pose_model": payload.pose_model,
        "is_demo": payload.demo,
        "view": payload.view,
        "quality": quality,
        "metrics": metrics,
        "score": score,
        "tags": tags,
        "overlay": {
            "mime_type": "image/png",
            "width": image.width,
            "height": image.height,
            "data_url": overlay_data_url,
            "legend": {"dashed": "标准水平/竖直参考线", "solid": "实际骨骼连线", "orange_points": "需关注指标证据点"},
        },
        "training_plan": plan,
        "disclaimer": DISCLAIMER,
    }
