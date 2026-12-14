import base64
import copy
import io

from PIL import Image, ImageDraw

WIDTH = 720
HEIGHT = 1280
COORDS = {
    "nose": (360, 145), "left_eye": (342, 132), "right_eye": (378, 132),
    "left_ear": (325, 148), "right_ear": (395, 148),
    "left_shoulder": (285, 350), "right_shoulder": (435, 350),
    "left_elbow": (250, 520), "right_elbow": (470, 520),
    "left_wrist": (235, 675), "right_wrist": (485, 675),
    "left_hip": (315, 690), "right_hip": (405, 690),
    "left_knee": (315, 940), "right_knee": (405, 940),
    "left_ankle": (315, 1180), "right_ankle": (405, 1180),
}


def demo_keypoints():
    return [
        {"name": name, "x": x, "y": y, "confidence": 0.95}
        for name, (x, y) in COORDS.items()
    ]


def demo_image_bytes():
    image = Image.new("RGB", (WIDTH, HEIGHT), (222, 232, 226))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((170, 70, 550, 1220), radius=140, fill=(202, 216, 207))
    draw.ellipse((310, 90, 410, 190), fill=(134, 157, 145))
    draw.line([(360, 190), (360, 690)], fill=(134, 157, 145), width=90)
    draw.line([(290, 350), (240, 675)], fill=(134, 157, 145), width=45)
    draw.line([(430, 350), (480, 675)], fill=(134, 157, 145), width=45)
    draw.line([(315, 690), (315, 1180)], fill=(134, 157, 145), width=55)
    draw.line([(405, 690), (405, 1180)], fill=(134, 157, 145), width=55)
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def demo_payload():
    return {
        "image_base64": "data:image/png;base64," + base64.b64encode(demo_image_bytes()).decode("ascii"),
        "image_width": WIDTH,
        "image_height": HEIGHT,
        "view": "front",
        "keypoints": demo_keypoints(),
        "capture": {
            "pitch_deg": 0.8,
            "roll_deg": -0.6,
            "stable_ms": 1200,
            "alignment_passed": True,
            "sensor_source": "demo",
        },
        "pose_model": "demo-fixture",
        "demo": True,
    }


def payload_without_image(payload):
    result = copy.deepcopy(payload)
    result.pop("image_base64")
    return result
