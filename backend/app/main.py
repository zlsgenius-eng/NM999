import json
import os
from pathlib import Path

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app import ALGORITHM_VERSION
from app.errors import ApiError
from app.models import AnalysisPayload, AnalysisRequest, ControlCommandRequest, ControlTelemetry
from app.services.analysis import analyze_posture
from app.services.control import control_store
from app.services.overlay import MAX_IMAGE_BYTES, decode_base64_image, load_image
from app.services.training import list_training_exercises

app = FastAPI(
    title="AI 智能体态识别 API",
    version=ALGORITHM_VERSION,
    description="接收 COCO-17 像素关键点，完成正面体态筛查、评分、骨骼叠加和训练规则匹配。",
)

origins = os.getenv(
    "POSTURE_CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080",
).split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in origins if origin.strip()],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

FRONTEND_DIR = Path(__file__).resolve().parents[2]


@app.exception_handler(ApiError)
async def handle_api_error(_: Request, error: ApiError):
    return JSONResponse(
        status_code=error.status_code,
        content={"code": error.code, "message": error.message, "details": error.details},
    )


@app.exception_handler(RequestValidationError)
async def handle_validation_error(_: Request, error: RequestValidationError):
    details = [
        {"field": ".".join(str(part) for part in item["loc"]), "message": item["msg"]}
        for item in error.errors()
    ]
    return JSONResponse(
        status_code=422,
        content={"code": "VALIDATION_ERROR", "message": "请求字段不符合接口契约。", "details": details},
    )


@app.get("/api/v1/health")
def health():
    return {"status": "ok", "algorithm_version": ALGORITHM_VERSION}


@app.get("/api/v1/training-plans")
def training_plans():
    return {"items": list_training_exercises(), "disclaimer": "一般性训练动作目录，不代表个体化康复处方。"}


@app.post("/api/v1/control/sessions")
def create_control_session():
    session = control_store.create()
    session["phone_path"] = f"/?control={session['session_id']}#capture"
    return session


@app.get("/api/v1/control/sessions/{session_id}")
def get_control_session(session_id: str):
    return control_store.get(session_id)


@app.post("/api/v1/control/sessions/{session_id}/telemetry")
def post_control_telemetry(session_id: str, telemetry: ControlTelemetry):
    return control_store.ingest(session_id, telemetry)


@app.post("/api/v1/control/sessions/{session_id}/commands")
def post_control_command(session_id: str, request: ControlCommandRequest):
    return {"command": control_store.enqueue(session_id, request.action)}


@app.post("/api/v1/analyses")
def create_analysis(request: AnalysisRequest):
    image_bytes = decode_base64_image(request.image_base64)
    image = load_image(image_bytes, request.image_width, request.image_height)
    return analyze_posture(request, image)


@app.post("/api/v1/analyses/upload")
async def create_upload_analysis(image: UploadFile = File(...), payload: str = Form(...)):
    try:
        parsed = AnalysisPayload.model_validate(json.loads(payload))
    except (json.JSONDecodeError, ValueError) as error:
        raise ApiError(400, "INVALID_PAYLOAD", "payload 必须是符合契约的 JSON 字符串。") from error
    image_bytes = await image.read(MAX_IMAGE_BYTES + 1)
    decoded = load_image(image_bytes, parsed.image_width, parsed.image_height)
    return analyze_posture(parsed, decoded)


@app.get("/", include_in_schema=False)
def frontend_index():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/realtime.html", include_in_schema=False)
def realtime_detector():
    return FileResponse(FRONTEND_DIR / "realtime.html")


app.mount("/web", StaticFiles(directory=FRONTEND_DIR / "web"), name="web")
