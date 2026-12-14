import base64
import io

from PIL import Image, ImageDraw, ImageFont, ImageOps, UnidentifiedImageError

from app.errors import ApiError
from app.models import AnalysisPayload, KeypointName
from app.services.geometry import Point2D, midpoint

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_SIDE = 4096
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_SIDE * MAX_IMAGE_SIDE + 1

BONES = [
    ("left_shoulder", "right_shoulder"),
    ("left_shoulder", "left_elbow"), ("left_elbow", "left_wrist"),
    ("right_shoulder", "right_elbow"), ("right_elbow", "right_wrist"),
    ("left_shoulder", "left_hip"), ("right_shoulder", "right_hip"),
    ("left_hip", "right_hip"),
    ("left_hip", "left_knee"), ("left_knee", "left_ankle"),
    ("right_hip", "right_knee"), ("right_knee", "right_ankle"),
    ("left_ear", "left_shoulder"), ("right_ear", "right_shoulder"),
]


def decode_base64_image(value: str) -> bytes:
    encoded = value.split(",", 1)[1] if value.startswith("data:") and "," in value else value
    try:
        return base64.b64decode(encoded, validate=True)
    except (ValueError, TypeError) as error:
        raise ApiError(400, "INVALID_IMAGE", "image_base64 不是有效的 base64 图片。") from error


def load_image(data: bytes, expected_width: int, expected_height: int) -> Image.Image:
    if not data:
        raise ApiError(400, "INVALID_IMAGE", "图片内容为空。")
    if len(data) > MAX_IMAGE_BYTES:
        raise ApiError(400, "IMAGE_TOO_LARGE", "图片不能超过 10 MiB。")
    try:
        source = Image.open(io.BytesIO(data))
        if source.format not in ALLOWED_FORMATS:
            raise ApiError(400, "INVALID_IMAGE", "仅支持 JPEG、PNG 或 WebP 图片。")
        image = ImageOps.exif_transpose(source)
        image.load()
        image = image.convert("RGB")
    except ApiError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise ApiError(400, "INVALID_IMAGE", "图片无法安全解码。") from error
    if image.width > MAX_IMAGE_SIDE or image.height > MAX_IMAGE_SIDE:
        raise ApiError(400, "IMAGE_TOO_LARGE", "图片单边尺寸不能超过 4096 像素。")
    if (image.width, image.height) != (expected_width, expected_height):
        raise ApiError(
            400,
            "IMAGE_DIMENSION_MISMATCH",
            "声明尺寸与 EXIF 转正后的原图不一致。",
            {"declared": [expected_width, expected_height], "actual": [image.width, image.height]},
        )
    return image


def _dashed_line(draw: ImageDraw.ImageDraw, start, end, fill, width=3, dash=14, gap=10):
    x1, y1 = start
    x2, y2 = end
    length = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
    if length == 0:
        return
    dx = (x2 - x1) / length
    dy = (y2 - y1) / length
    cursor = 0.0
    while cursor < length:
        segment_end = min(cursor + dash, length)
        draw.line(
            [(x1 + dx * cursor, y1 + dy * cursor), (x1 + dx * segment_end, y1 + dy * segment_end)],
            fill=fill,
            width=width,
        )
        cursor += dash + gap


def create_overlay(image: Image.Image, payload: AnalysisPayload, metrics: list[dict]) -> tuple[bytes, str]:
    canvas = image.convert("RGBA")
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    points = {point.name.value: Point2D(point.x, point.y) for point in payload.keypoints}
    confidence = {point.name.value: point.confidence for point in payload.keypoints}
    width, height = canvas.size
    scale = max(1.0, width / 720)

    shoulder_mid = midpoint(points["left_shoulder"], points["right_shoulder"])
    hip_mid = midpoint(points["left_hip"], points["right_hip"])
    reference = (190, 245, 205, 230)
    _dashed_line(draw, (hip_mid.x, 0), (hip_mid.x, height), reference, round(3 * scale))
    _dashed_line(
        draw,
        (max(0, shoulder_mid.x - width * 0.22), shoulder_mid.y),
        (min(width, shoulder_mid.x + width * 0.22), shoulder_mid.y),
        reference,
        round(3 * scale),
    )
    _dashed_line(
        draw,
        (max(0, hip_mid.x - width * 0.18), hip_mid.y),
        (min(width, hip_mid.x + width * 0.18), hip_mid.y),
        reference,
        round(3 * scale),
    )

    for start_name, end_name in BONES:
        if start_name not in points or end_name not in points:
            continue
        start = points[start_name]
        end = points[end_name]
        draw.line([(start.x, start.y), (end.x, end.y)], fill=(6, 35, 38, 180), width=round(8 * scale))
        draw.line([(start.x, start.y), (end.x, end.y)], fill=(63, 216, 190, 245), width=round(4 * scale))

    affected_points = {
        name
        for metric in metrics if metric["status"] != "good"
        for name in metric["evidence_points"]
    }
    radius = round(6 * scale)
    for name, point in points.items():
        color = (255, 165, 92, 255) if name in affected_points else (238, 255, 251, 255)
        alpha = 255 if confidence.get(name, 1) >= 0.45 else 100
        draw.ellipse(
            [point.x - radius, point.y - radius, point.x + radius, point.y + radius],
            fill=(*color[:3], alpha),
            outline=(6, 35, 38, alpha),
            width=max(1, round(2 * scale)),
        )

    font = ImageFont.load_default()
    draw.text((12, 12), "DASHED: REFERENCE  /  SOLID: DETECTED", fill=(238, 255, 251, 255), font=font)
    result = Image.alpha_composite(canvas, overlay).convert("RGB")
    output = io.BytesIO()
    result.save(output, format="PNG", optimize=True)
    data = output.getvalue()
    return data, "data:image/png;base64," + base64.b64encode(data).decode("ascii")
