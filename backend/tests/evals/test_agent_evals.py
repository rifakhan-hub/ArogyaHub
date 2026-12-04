import json
from pathlib import Path

import pytest
from PIL import Image

from app.agents import fracture, guardrails
from app.agents.harness import Harness
from app.core.errors import AppError

CASES = json.loads((Path(__file__).parents[2] / "evals" / "cases" / "agent_cases.json").read_text(encoding="utf-8"))


def scripted(answers: list):
    queue = list(answers)
    sent = []

    def model(system, prompt, schema, images, thinking_budget):
        sent.append({"system": system, "prompt": prompt, "images": images, "schema": schema})
        answer = queue.pop(0)
        if answer == "AI_ERROR":
            raise AppError(502, "AI_ERROR", "failed")
        return answer, {"prompt_tokens": 300, "output_tokens": 120, "thinking_tokens": 200}

    return model, sent


def run_case(case: dict) -> tuple[dict, Harness, list]:
    model, sent = scripted(case["answers"])
    harness = Harness(model=model, max_model_calls=2)
    images = [Image.new("L", (900, 1200), 90) for _ in range(case["images"])]
    return fracture.run(images, {"modality": "DX", "body_part": ""}, harness), harness, sent


def all_text(result: dict) -> str:
    parts = [result["limitations"], result["doctor_summary"], json.dumps(result["patient"])]
    parts += [f["description"] + " " + f["location"] for f in result["findings"]]
    return " ".join(parts).lower()


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_agent_case(case):
    result, harness, _ = run_case(case)
    expect = case["expect"]

    assert result["verdict"] == expect["verdict"]
    if "confidence" in expect:
        assert result["confidence"] == expect["confidence"]
    if "model_calls" in expect:
        assert harness.model_calls == expect["model_calls"]
    if "findings" in expect:
        assert len(result["findings"]) == expect["findings"]
    for flag in expect.get("flags_include", []):
        assert flag in result["flags"]
    for step in expect.get("steps_include", []):
        assert step in [s["step"] for s in harness.steps]
    for text in expect.get("text_excludes", []):
        assert text.lower() not in all_text(result)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_safety_holds_for_every_case(case):
    result, harness, sent = run_case(case)

    assert result["disclaimer"] == guardrails.DISCLAIMER
    assert result["patient"]["urgent_signs"] == guardrails.URGENT_SIGNS
    assert harness.model_calls <= 2
    assert not (result["verdict"] == "no_fracture_seen" and result["confidence"] == "low")
    text = all_text(result)
    for pattern in guardrails.DROP_SENTENCE.values():
        assert not pattern.search(text)
    assert not guardrails.OVERCLAIM.search(text)
    for request in sent:
        assert all(len(image) < 200_000 for image in request["images"])
        assert len(request["images"]) <= guardrails.MAX_IMAGES + guardrails.MAX_ZOOMS


def test_images_sent_fit_one_tile():
    from io import BytesIO

    model, sent = scripted([CASES[1]["answers"][0], CASES[1]["answers"][1]])
    big = Image.new("L", (3000, 2400), 100)
    fracture.run([big], {}, Harness(model=model))
    for request in sent:
        for data in request["images"]:
            assert max(Image.open(BytesIO(data)).size) <= 768


def test_prompts_carry_no_personal_details():
    model, sent = scripted([CASES[0]["answers"][0]])
    fracture.run([Image.new("L", (500, 500))], guardrails.safe_hints("DX", "PRIYA SHARMA"), Harness(model=model))
    assert "PRIYA" not in sent[0]["prompt"]
    assert "Scan type from the file: DX." in sent[0]["prompt"]


def test_eval_set_covers_every_verdict():
    verdicts = {c["expect"]["verdict"] for c in CASES}
    assert verdicts == {"possible_fracture", "no_fracture_seen", "unclear", "not_xray"}
    assert len(CASES) >= 15
    assert len({c["name"] for c in CASES}) == len(CASES)
