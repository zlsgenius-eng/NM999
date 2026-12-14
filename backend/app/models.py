from enum import Enum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class KeypointName(str, Enum):
    NOSE = "nose"
    LEFT_EYE = "left_eye"
    RIGHT_EYE = "right_eye"
    LEFT_EAR = "left_ear"
    RIGHT_EAR = "right_ear"
    LEFT_SHOULDER = "left_shoulder"
    RIGHT_SHOULDER = "right_shoulder"
    LEFT_ELBOW = "left_elbow"
    RIGHT_ELBOW = "right_elbow"
    LEFT_WRIST = "left_wrist"
    RIGHT_WRIST = "right_wrist"
    LEFT_HIP = "left_hip"
    RIGHT_HIP = "right_hip"
    LEFT_KNEE = "left_knee"
    RIGHT_KNEE = "right_knee"
    LEFT_ANKLE = "left_ankle"
    RIGHT_ANKLE = "right_ankle"


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Keypoint(StrictModel):
    name: KeypointName
    x: float = Field(ge=0, allow_inf_nan=False)
    y: float = Field(ge=0, allow_inf_nan=False)
    confidence: float = Field(ge=0, le=1, allow_inf_nan=False)


class CaptureMetadata(StrictModel):
    pitch_deg: float = Field(ge=-180, le=180, allow_inf_nan=False)
    roll_deg: float = Field(ge=-180, le=180, allow_inf_nan=False)
    stable_ms: int = Field(ge=0, le=10_000)
    alignment_passed: bool
    sensor_source: Literal["gravity_gyroscope", "gravity_only", "demo"]


class AnalysisPayload(StrictModel):
    image_width: int = Field(ge=64, le=4096)
    image_height: int = Field(ge=64, le=4096)
    view: Literal["front"] = "front"
    keypoints: list[Keypoint] = Field(min_length=1, max_length=17)
    capture: CaptureMetadata
    pose_model: str = Field(default="external", min_length=1, max_length=80)
    demo: bool = False

    @model_validator(mode="after")
    def validate_unique_names(self):
        names = [point.name for point in self.keypoints]
        if len(names) != len(set(names)):
            raise ValueError("keypoint names must be unique")
        return self


class AnalysisRequest(AnalysisPayload):
    image_base64: str = Field(min_length=4, max_length=14_000_000)


class ControlTelemetry(StrictModel):
    phone_connected: bool = True
    camera_running: bool = False
    facing_mode: Literal["user", "environment"] = "user"
    sensor_available: bool = False
    sensor_calibrated: bool = False
    manual_override: bool = False
    pitch_deg: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    roll_deg: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    vertical: bool = False
    body_height_ratio: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    body_ready: bool = False
    valid_points: int = Field(default=0, ge=0, le=17)
    total_points: int = Field(default=10, ge=1, le=17)
    stable_ms: int = Field(default=0, ge=0, le=10_000)
    stable: bool = False
    countdown: int | None = Field(default=None, ge=0, le=5)
    live_metrics: dict[str, float | None] = Field(default_factory=dict)
    message: str = Field(default="", max_length=160)
    ack_command_ids: list[str] = Field(default_factory=list, max_length=20)


class ControlCommandRequest(StrictModel):
    action: Literal[
        "start_camera",
        "stop_camera",
        "switch_camera",
        "calibrate",
        "manual_calibration",
        "capture",
    ]
