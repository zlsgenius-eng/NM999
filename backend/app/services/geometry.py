import math
from dataclasses import dataclass


@dataclass(frozen=True)
class Point2D:
    x: float
    y: float


def distance(a: Point2D, b: Point2D) -> float:
    return math.hypot(b.x - a.x, b.y - a.y)


def midpoint(a: Point2D, b: Point2D) -> Point2D:
    return Point2D((a.x + b.x) / 2, (a.y + b.y) / 2)


def triangle_angle(a: Point2D, vertex: Point2D, c: Point2D) -> float:
    """Return the 0-180 degree AVB angle using the law of cosines."""
    ab = distance(a, vertex)
    bc = distance(vertex, c)
    ac = distance(a, c)
    if ab < 1e-6 or bc < 1e-6:
        raise ValueError("triangle sides must have non-zero length")
    cosine = (ab * ab + bc * bc - ac * ac) / (2 * ab * bc)
    return math.degrees(math.acos(max(-1.0, min(1.0, cosine))))


def signed_horizontal_angle(left: Point2D, right: Point2D) -> float:
    if distance(left, right) < 1e-6:
        raise ValueError("horizontal reference points must be distinct")
    return math.degrees(math.atan2(right.y - left.y, right.x - left.x))


def signed_vertical_angle(top: Point2D, bottom: Point2D) -> float:
    """Positive values mean the top point shifts toward image right."""
    if distance(top, bottom) < 1e-6:
        raise ValueError("vertical reference points must be distinct")
    return math.degrees(math.atan2(top.x - bottom.x, bottom.y - top.y))


def knee_extension_offset(hip: Point2D, knee: Point2D, ankle: Point2D) -> float:
    return abs(180.0 - triangle_angle(hip, knee, ankle))
