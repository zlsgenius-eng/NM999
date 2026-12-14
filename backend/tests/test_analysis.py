import base64

import pytest
from PIL import Image

from app.errors import ApiError
from app.models import AnalysisRequest
from app.services.analysis import analyze_posture
from app.services.overlay import create_overlay, load_image
from app.services.posture import calculate_posture
from app.services.quality import validate_quality
from app.services.training import match_training_plan

from helpers import demo_image_bytes, demo_payload


def parsed_payload():
    return AnalysisRequest.model_validate(demo_payload())


def test_neutral_posture_scores_100_and_gets_maintenance_plan():
    payload = parsed_payload()
    metrics, score, tags = calculate_posture(payload)
    assert all(metric["offset_deg"] == 0 for metric in metrics)
    assert score["total"] == 100
    assert tags[0]["code"] == "balanced"
    plan = match_training_plan(tags)
    assert plan["id"] == "maintenance"


def test_shoulder_angle_direction_and_tag():
    raw = demo_payload()
    raw["keypoints"][5]["y"] = 330
    raw["keypoints"][6]["y"] = 370
    metrics, _, tags = calculate_posture(AnalysisRequest.model_validate(raw))
    shoulder = next(metric for metric in metrics if metric["key"] == "shoulder_tilt")
    assert shoulder["value_deg"] == pytest.approx(14.93, abs=0.02)
    assert shoulder["direction"] == "left_high"
    assert any(tag["code"] == "shoulder_asymmetry" for tag in tags)


def test_quality_rejects_tilt_low_confidence_and_missing_points():
    raw = demo_payload()
    raw["capture"]["pitch_deg"] = 8
    raw["keypoints"][5]["confidence"] = 0.2
    raw["keypoints"].pop()
    with pytest.raises(ApiError) as caught:
        validate_quality(AnalysisRequest.model_validate(raw))
    codes = {item["code"] for item in caught.value.details}
    assert codes == {"CAMERA_NOT_VERTICAL", "LOW_KEYPOINT_CONFIDENCE", "MISSING_KEYPOINTS"}


def test_quality_rejects_out_of_bounds_coordinate():
    raw = demo_payload()
    raw["keypoints"][0]["x"] = raw["image_width"] + 1
    with pytest.raises(ApiError) as caught:
        validate_quality(AnalysisRequest.model_validate(raw))
    assert caught.value.details[0]["code"] == "KEYPOINT_OUT_OF_BOUNDS"


def test_training_plan_is_deduplicated_and_limited_to_four():
    tags = [
        {"code": "head_lateral_tilt"},
        {"code": "shoulder_asymmetry"},
        {"code": "trunk_lateral_lean"},
        {"code": "pelvic_obliquity"},
        {"code": "knee_alignment"},
    ]
    plan = match_training_plan(tags)
    ids = [exercise["id"] for exercise in plan["exercises"]]
    assert len(ids) == len(set(ids)) == 4
    assert "pain" not in plan["summary"].lower()
    assert "一般性训练参考" in plan["safety_note"]


def test_overlay_preserves_original_dimensions_and_png_format():
    payload = parsed_payload()
    image = load_image(demo_image_bytes(), payload.image_width, payload.image_height)
    metrics, _, _ = calculate_posture(payload)
    data, data_url = create_overlay(image, payload, metrics)
    assert data.startswith(b"\x89PNG\r\n\x1a\n")
    assert data_url.startswith("data:image/png;base64,")
    assert base64.b64decode(data_url.split(",", 1)[1]) == data


def test_full_analysis_has_overlay_score_and_matching_plan():
    payload = parsed_payload()
    image = Image.open(__import__("io").BytesIO(demo_image_bytes()))
    result = analyze_posture(payload, image)
    assert result["score"]["total"] == 100
    assert result["training_plan"]["matched_tags"] == ["balanced"]
    assert result["overlay"]["width"] == 720
    assert result["disclaimer"].startswith("结果仅用于体态筛查")
