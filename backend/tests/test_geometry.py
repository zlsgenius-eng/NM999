import math

import pytest

from app.services.geometry import (
    Point2D,
    distance,
    knee_extension_offset,
    midpoint,
    signed_horizontal_angle,
    signed_vertical_angle,
    triangle_angle,
)


def test_distance_and_midpoint():
    assert distance(Point2D(0, 0), Point2D(3, 4)) == 5
    assert midpoint(Point2D(2, 4), Point2D(4, 8)) == Point2D(3, 6)


def test_triangle_angle_right_and_straight():
    right = triangle_angle(Point2D(1, 0), Point2D(0, 0), Point2D(0, 1))
    straight = triangle_angle(Point2D(-1, 0), Point2D(0, 0), Point2D(1, 0))
    assert math.isclose(right, 90, abs_tol=1e-8)
    assert math.isclose(straight, 180, abs_tol=1e-8)


def test_triangle_angle_clamps_floating_point_noise():
    value = triangle_angle(Point2D(-1e8, 0), Point2D(0, 0), Point2D(1e8, 0))
    assert 0 <= value <= 180


def test_zero_length_triangle_is_rejected():
    with pytest.raises(ValueError, match="non-zero"):
        triangle_angle(Point2D(0, 0), Point2D(0, 0), Point2D(1, 1))


def test_signed_reference_angles():
    assert signed_horizontal_angle(Point2D(0, 0), Point2D(10, 10)) == 45
    assert signed_vertical_angle(Point2D(10, 0), Point2D(0, 10)) == 45
    assert signed_vertical_angle(Point2D(-10, 0), Point2D(0, 10)) == -45


def test_knee_extension_offset():
    assert knee_extension_offset(Point2D(0, 0), Point2D(0, 5), Point2D(0, 10)) == 0
    assert math.isclose(knee_extension_offset(Point2D(0, 0), Point2D(5, 5), Point2D(0, 10)), 90)
