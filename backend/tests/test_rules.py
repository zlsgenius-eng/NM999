from app.services.rules import METRIC_SPECS, grade_score, score_offset


def test_piecewise_score_boundaries():
    spec = METRIC_SPECS["shoulder_tilt"]
    assert score_offset(3, spec) == (100, "good")
    assert score_offset(6, spec) == (85, "mild")
    assert score_offset(10, spec) == (55, "moderate")
    assert score_offset(15, spec) == (0, "severe")
    assert score_offset(30, spec) == (0, "severe")


def test_score_is_monotonic():
    spec = METRIC_SPECS["trunk_lateral_lean"]
    scores = [score_offset(value / 10, spec)[0] for value in range(0, 201)]
    assert scores == sorted(scores, reverse=True)


def test_grade_labels():
    assert grade_score(90)[0] == "A"
    assert grade_score(75)[0] == "B"
    assert grade_score(60)[0] == "C"
    assert grade_score(59)[0] == "D"
