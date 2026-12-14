from fastapi.testclient import TestClient

from app.main import app
from app.services.control import control_store

client = TestClient(app)


def telemetry_payload(**overrides):
    payload = {
        "phone_connected": True,
        "camera_running": True,
        "facing_mode": "environment",
        "sensor_available": True,
        "sensor_calibrated": True,
        "manual_override": False,
        "pitch_deg": 0.8,
        "roll_deg": -0.4,
        "vertical": True,
        "body_height_ratio": 0.78,
        "body_ready": True,
        "valid_points": 10,
        "total_points": 10,
        "stable_ms": 1600,
        "stable": True,
        "countdown": None,
        "live_metrics": {"head": 1.2, "shoulder": 2.3, "trunk": 0.6, "pelvis": 1.0, "knee": 3.0},
        "message": "等待倒计时",
        "ack_command_ids": [],
    }
    payload.update(overrides)
    return payload


def create_session():
    control_store.reset()
    response = client.post("/api/v1/control/sessions")
    assert response.status_code == 200
    return response.json()["session_id"]


def test_control_session_receives_phone_telemetry():
    session_id = create_session()
    initial = client.get(f"/api/v1/control/sessions/{session_id}").json()
    assert initial["phone_online"] is False
    assert initial["telemetry"] == {}

    response = client.post(
        f"/api/v1/control/sessions/{session_id}/telemetry",
        json=telemetry_payload(),
    )
    assert response.status_code == 200
    assert response.json()["commands"] == []

    state = client.get(f"/api/v1/control/sessions/{session_id}").json()
    assert state["phone_online"] is True
    assert state["telemetry"]["pitch_deg"] == 0.8
    assert state["telemetry"]["facing_mode"] == "environment"
    assert state["telemetry"]["live_metrics"]["shoulder"] == 2.3


def test_computer_command_is_delivered_and_acknowledged():
    session_id = create_session()
    response = client.post(
        f"/api/v1/control/sessions/{session_id}/commands",
        json={"action": "capture"},
    )
    command = response.json()["command"]
    assert command["action"] == "capture"

    polled = client.post(
        f"/api/v1/control/sessions/{session_id}/telemetry",
        json=telemetry_payload(),
    ).json()
    assert polled["commands"] == [command]

    acknowledged = client.post(
        f"/api/v1/control/sessions/{session_id}/telemetry",
        json=telemetry_payload(ack_command_ids=[command["id"]]),
    ).json()
    assert acknowledged["commands"] == []
    state = client.get(f"/api/v1/control/sessions/{session_id}").json()
    assert state["pending_command_count"] == 0


def test_unknown_session_and_invalid_command_are_rejected():
    control_store.reset()
    missing = client.get("/api/v1/control/sessions/ABC123")
    assert missing.status_code == 404
    assert missing.json()["code"] == "CONTROL_SESSION_NOT_FOUND"

    session_id = create_session()
    invalid = client.post(
        f"/api/v1/control/sessions/{session_id}/commands",
        json={"action": "delete_everything"},
    )
    assert invalid.status_code == 422
    assert invalid.json()["code"] == "VALIDATION_ERROR"


def test_telemetry_creates_a_missing_session_after_reconnect():
    control_store.reset()
    response = client.post(
        "/api/v1/control/sessions/ABC123/telemetry",
        json=telemetry_payload(message="重连成功"),
    )
    assert response.status_code == 200
    state = client.get("/api/v1/control/sessions/ABC123").json()
    assert state["phone_online"] is True
    assert state["telemetry"]["message"] == "重连成功"
