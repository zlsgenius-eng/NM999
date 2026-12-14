from app.models import AnalysisRequest
from app.services.quality import validate_quality

from helpers import demo_payload


def test_optional_non_measurement_points_can_be_omitted():
    raw = demo_payload()
    raw["keypoints"] = [
        point for point in raw["keypoints"]
        if point["name"] not in {"nose", "left_elbow", "left_wrist"}
    ]
    quality = validate_quality(AnalysisRequest.model_validate(raw))
    assert quality["passed"] is True
    assert quality["required_point_count"] == 10
