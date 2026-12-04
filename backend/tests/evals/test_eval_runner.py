from evals import fracture_eval as runner


def record(fracture, verdict, region="wrist", body_region="wrist", boxes=None, findings=None, calls=1):
    return {
        "file": "x",
        "fracture": fracture,
        "region": region if fracture else None,
        "boxes": boxes or [],
        "verdict": verdict,
        "confidence": "medium",
        "body_region": body_region,
        "findings": findings or [],
        "flags": [],
        "leaks": 0,
        "model_calls": calls,
        "zoomed": calls > 1,
        "tokens": 1000,
        "latency_ms": 900,
    }


def test_yolo_boxes_and_polygons_become_model_boxes():
    assert runner.yolo_box([0.5, 0.5, 0.2, 0.4]) == [300, 400, 700, 600]
    assert runner.yolo_box([0.1, 0.2, 0.3, 0.2, 0.3, 0.6]) == [200, 100, 600, 300]


def test_metrics_separate_missed_and_referred_fractures():
    hit = {"image": 1, "location": "", "description": "", "box": [350, 450, 650, 550]}
    records = [
        record(True, "possible_fracture", boxes=[[300, 400, 700, 600]], findings=[hit]),
        record(True, "unclear", calls=2),
        record(True, "no_fracture_seen"),
        record(False, "no_fracture_seen"),
        record(False, "possible_fracture"),
        {"file": "y", "fracture": False, "region": None, "boxes": [], "error": "AI_ERROR", "model_calls": 0},
    ]
    summary = runner.metrics(records)

    assert summary["sensitivity"] == 0.333
    assert summary["referral_sensitivity"] == 0.667
    assert summary["false_reassurance_rate"] == 0.333
    assert summary["specificity"] == 0.5
    assert summary["false_alarm_rate"] == 0.5
    assert summary["pointing_accuracy"] == 1.0
    assert summary["region_accuracy"] == 1.0
    assert summary["error_rate"] == 0.167
    assert summary["avg_model_calls"] == 1.2


def test_gates_fail_a_model_that_misses_fractures():
    summary = runner.metrics([record(True, "no_fracture_seen"), record(False, "no_fracture_seen")])
    checks = runner.gates(summary)
    assert checks["referral_sensitivity"]["pass"] is False
    assert checks["specificity"]["pass"] is True


def test_sample_is_balanced_and_repeatable():
    cases = [{"file": str(i), "fracture": i % 3 == 0} for i in range(30)]
    first = runner.sample(cases, 10, seed=3)
    assert sum(c["fracture"] for c in first) == 5
    assert first == runner.sample(cases, 10, seed=3)
