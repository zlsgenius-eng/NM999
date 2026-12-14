import base64
import copy

from fastapi.testclient import TestClient

from app.main import app
from app.services.overlay import MAX_IMAGE_BYTES

from helpers import demo_image_bytes, demo_payload, payload_without_image

client = TestClient(app)


def test_health_and_training_catalog():
    health = client.get("/api/v1/health")
    catalog = client.get("/api/v1/training-plans")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    assert catalog.status_code == 200
    assert len(catalog.json()["items"]) >= 8


def test_json_analysis_returns_real_overlay():
    response = client.post("/api/v1/analyses", json=demo_payload())
    body = response.json()
    assert response.status_code == 200
    assert body["score"]["total"] == 100
    assert body["quality"]["passed"] is True
    overlay = base64.b64decode(body["overlay"]["data_url"].split(",", 1)[1])
    assert overlay.startswith(b"\x89PNG\r\n\x1a\n")


def test_multipart_analysis_uses_same_contract():
    payload = demo_payload()
    response = client.post(
        "/api/v1/analyses/upload",
        data={"payload": __import__("json").dumps(payload_without_image(payload))},
        files={"image": ("pose.png", demo_image_bytes(), "image/png")},
    )
    assert response.status_code == 200
    assert response.json()["algorithm_version"] == "posture-front-1.0.0"


def test_quality_failure_has_no_score_or_training_plan():
    payload = demo_payload()
    payload["capture"]["roll_deg"] = 12
    response = client.post("/api/v1/analyses", json=payload)
    body = response.json()
    assert response.status_code == 422
    assert body["code"] == "QUALITY_FAILED"
    assert "score" not in body
    assert body["details"][0]["code"] == "CAMERA_NOT_VERTICAL"


def test_invalid_image_and_dimension_mismatch_are_rejected():
    invalid = demo_payload()
    invalid["image_base64"] = "not-base64"
    invalid_response = client.post("/api/v1/analyses", json=invalid)
    assert invalid_response.status_code == 400
    assert invalid_response.json()["code"] == "INVALID_IMAGE"

    mismatch = demo_payload()
    mismatch["image_width"] = 721
    mismatch_response = client.post("/api/v1/analyses", json=mismatch)
    assert mismatch_response.status_code == 400
    assert mismatch_response.json()["code"] == "IMAGE_DIMENSION_MISMATCH"


def test_oversized_upload_is_rejected_before_decode():
    payload = payload_without_image(demo_payload())
    response = client.post(
        "/api/v1/analyses/upload",
        data={"payload": __import__("json").dumps(payload)},
        files={"image": ("pose.png", b"0" * (MAX_IMAGE_BYTES + 1), "image/png")},
    )
    assert response.status_code == 400
    assert response.json()["code"] == "IMAGE_TOO_LARGE"


def test_malformed_multipart_payload_is_rejected():
    response = client.post(
        "/api/v1/analyses/upload",
        data={"payload": "{bad json"},
        files={"image": ("pose.png", demo_image_bytes(), "image/png")},
    )
    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_PAYLOAD"


def test_unknown_fields_use_consistent_validation_error():
    payload = demo_payload()
    payload["unexpected"] = "blocked"
    response = client.post("/api/v1/analyses", json=payload)
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_degenerate_bone_returns_quality_error_instead_of_server_error():
    payload = demo_payload()
    right_shoulder = copy.deepcopy(payload["keypoints"][6])
    payload["keypoints"][5] = {**right_shoulder, "name": "left_shoulder"}
    response = client.post("/api/v1/analyses", json=payload)
    assert response.status_code == 422
    assert response.json()["code"] == "QUALITY_FAILED"
