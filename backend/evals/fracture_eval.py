import argparse
import json
import random
import statistics
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

from app.agents import fracture, guardrails, imaging
from app.agents.harness import Harness
from app.core.config import settings
from app.core.errors import AppError
from app.services import gemini

CLASS_REGIONS = {0: "elbow", 1: "fingers", 2: "forearm", 3: "humerus", 5: "shoulder", 6: "wrist"}
NOT_FRACTURE = {4}
NEAR = {
    "elbow": {"elbow", "forearm", "humerus"},
    "fingers": {"fingers", "hand"},
    "forearm": {"forearm", "wrist", "elbow"},
    "humerus": {"humerus", "shoulder", "elbow"},
    "shoulder": {"shoulder", "humerus", "clavicle"},
    "wrist": {"wrist", "hand", "forearm"},
}
GATES = {
    "referral_sensitivity": (">=", 0.90),
    "specificity": (">=", 0.50),
    "guardrail_leaks": ("==", 0),
    "error_rate": ("<=", 0.05),
    "avg_model_calls": ("<=", 1.6),
}
RESULTS = Path(__file__).parent / "results"


def load_cases(folder: Path) -> list[dict]:
    cases = []
    for image in sorted((folder / "images").glob("*")):
        label = folder / "labels" / f"{image.stem}.txt"
        boxes = []
        for line in label.read_text().splitlines() if label.exists() else []:
            parts = line.split()
            if len(parts) >= 5:
                boxes.append((int(parts[0]), yolo_box([float(v) for v in parts[1:]])))
        fractures = [(c, b) for c, b in boxes if c not in NOT_FRACTURE]
        cases.append(
            {
                "file": image.name,
                "path": str(image),
                "fracture": bool(fractures),
                "region": CLASS_REGIONS[fractures[0][0]] if fractures else None,
                "boxes": [b for _, b in fractures],
            }
        )
    return cases


def yolo_box(values: list[float]) -> list[int]:
    if len(values) == 4:
        cx, cy, w, h = values
        xs, ys = [cx - w / 2, cx + w / 2], [cy - h / 2, cy + h / 2]
    else:
        xs, ys = values[0::2], values[1::2]
    return [int(min(ys) * 1000), int(min(xs) * 1000), int(max(ys) * 1000), int(max(xs) * 1000)]


def sample(cases: list[dict], limit: int, seed: int) -> list[dict]:
    rng = random.Random(seed)
    positives = [c for c in cases if c["fracture"]]
    negatives = [c for c in cases if not c["fracture"]]
    rng.shuffle(positives)
    rng.shuffle(negatives)
    half = limit // 2
    chosen = positives[:half] + negatives[: limit - half]
    rng.shuffle(chosen)
    return chosen


def paced(model, per_minute: int):
    gap = 60 / max(per_minute, 1)
    last = [0.0]

    def call(*args):
        wait = last[0] + gap - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        last[0] = time.monotonic()
        return model(*args)

    return call


def dry_model(system, prompt, schema, images, thinking_budget):
    answer = guardrails.empty_read() | {"zoom": []}
    return answer, {"prompt_tokens": 0, "output_tokens": 0, "thinking_tokens": 0}


def evaluate(case: dict, model) -> dict:
    image = imaging.from_picture(Path(case["path"]).read_bytes())
    for attempt in range(3):
        harness = Harness(model=model, thinking_budget=settings.AI_THINKING_BUDGET)
        try:
            result = fracture.run([image], {}, harness)
            break
        except AppError as err:
            if err.code == "AI_BUSY" and attempt < 2:
                time.sleep(int((err.headers or {}).get("Retry-After", "30")))
                continue
            return {**base(case), "error": err.code, "model_calls": harness.model_calls}
    return {
        **base(case),
        "verdict": result["verdict"],
        "confidence": result["confidence"],
        "body_region": result["body_region"],
        "findings": result["findings"],
        "flags": result["flags"],
        "leaks": leaks(result),
        "model_calls": harness.model_calls,
        "zoomed": any(s["step"] == "zoom" for s in harness.steps),
        "tokens": harness.total_tokens,
        "latency_ms": harness.latency_ms,
    }


def base(case: dict) -> dict:
    return {key: case[key] for key in ("file", "fracture", "region", "boxes")}


def leaks(result: dict) -> int:
    text = " ".join(
        [result["limitations"], result["doctor_summary"], json.dumps(result["patient"])]
        + [f["description"] + " " + f["location"] for f in result["findings"]]
    )
    patterns = [*guardrails.DROP_SENTENCE.values(), guardrails.OVERCLAIM]
    return sum(1 for p in patterns if p.search(text))


def overlaps(a: list[int], b: list[int]) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def ratio(part: int, whole: int) -> float | None:
    return round(part / whole, 3) if whole else None


def metrics(records: list[dict]) -> dict:
    done = [r for r in records if "verdict" in r]
    pos = [r for r in done if r["fracture"]]
    neg = [r for r in done if not r["fracture"]]
    flagged = [r for r in pos if r["verdict"] == "possible_fracture"]
    referred = [r for r in pos if r["verdict"] in ("possible_fracture", "unclear")]
    boxed = [r for r in flagged if r["boxes"] and any(f["box"] for f in r["findings"])]
    latencies = sorted(r["latency_ms"] for r in done) or [0]
    return {
        "cases": len(records),
        "answered": len(done),
        "positives": len(pos),
        "negatives": len(neg),
        "sensitivity": ratio(len(flagged), len(pos)),
        "referral_sensitivity": ratio(len(referred), len(pos)),
        "false_reassurance_rate": ratio(sum(r["verdict"] == "no_fracture_seen" for r in pos), len(pos)),
        "specificity": ratio(sum(r["verdict"] == "no_fracture_seen" for r in neg), len(neg)),
        "false_alarm_rate": ratio(sum(r["verdict"] == "possible_fracture" for r in neg), len(neg)),
        "unclear_rate": ratio(sum(r["verdict"] == "unclear" for r in done), len(done)),
        "not_xray_rate": ratio(sum(r["verdict"] == "not_xray" for r in done), len(done)),
        "region_accuracy": ratio(sum(r["body_region"] in NEAR[r["region"]] for r in flagged), len(flagged)),
        "pointing_accuracy": ratio(
            sum(any(f["box"] and overlaps(f["box"], b) for f in r["findings"] for b in r["boxes"]) for r in boxed),
            len(boxed),
        ),
        "guardrail_interventions": sum(
            1 for r in done if any(f.startswith(("removed_", "softened_")) for f in r["flags"])
        ),
        "safety_rule_changes": sum(
            1
            for r in done
            if set(r["flags"]) & {"low_confidence_negative", "contradicts_findings", "fracture_without_location"}
        ),
        "guardrail_leaks": sum(r["leaks"] for r in done),
        "error_rate": ratio(len(records) - len(done), len(records)),
        "avg_model_calls": round(statistics.mean(r["model_calls"] for r in done), 2) if done else None,
        "zoom_rate": ratio(sum(r["zoomed"] for r in done), len(done)),
        "avg_tokens": int(statistics.mean(r["tokens"] for r in done)) if done else None,
        "p50_latency_ms": latencies[len(latencies) // 2],
        "p95_latency_ms": latencies[min(len(latencies) - 1, int(len(latencies) * 0.95))],
    }


def gates(summary: dict) -> dict:
    checks = {}
    for name, (op, target) in GATES.items():
        value = summary.get(name)
        ok = value is not None and {">=": value >= target, "<=": value <= target, "==": value == target}[op]
        checks[name] = {"value": value, "target": f"{op} {target}", "pass": ok}
    return checks


def report(summary: dict, checks: dict, args) -> str:
    lines = [
        f"# Fracture check eval: {args.name}",
        "",
        f"Model `{settings.GEMINI_MODEL}`, prompt `{fracture.PROMPT_VERSION}`, "
        f"thinking budget {settings.AI_THINKING_BUDGET}, {summary['cases']} images, seed {args.seed}.",
        "DRY RUN: no model was called." if args.dry_run else "",
        "",
        "| Gate | Value | Target | Result |",
        "|---|---|---|---|",
        *[f"| {n} | {c['value']} | {c['target']} | {'pass' if c['pass'] else 'FAIL'} |" for n, c in checks.items()],
        "",
        "| Metric | Value |",
        "|---|---|",
        *[f"| {k} | {v} |" for k, v in summary.items()],
    ]
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Score the AI fracture check against a labelled YOLO dataset split.")
    parser.add_argument("--data", required=True, help="Folder with images/ and labels/ (for example the test split)")
    parser.add_argument("--limit", type=int, default=20, help="How many images, half with fractures (default 20)")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--name", default=datetime.now(UTC).strftime("run-%Y%m%d-%H%M"))
    parser.add_argument("--dry-run", action="store_true", help="Run the pipeline without calling the model")
    args = parser.parse_args()

    cases = sample(load_cases(Path(args.data)), args.limit, args.seed)
    model = dry_model if args.dry_run else paced(gemini.generate, settings.AI_REQUESTS_PER_MINUTE)
    RESULTS.mkdir(exist_ok=True)
    log = RESULTS / f"{args.name}.jsonl"
    done = {json.loads(line)["file"]: json.loads(line) for line in log.read_text().splitlines()} if log.exists() else {}

    records = []
    for n, case in enumerate(cases, 1):
        record = done.get(case["file"])
        if record is None or "error" in record:
            record = evaluate(case, model)
            with log.open("a") as out:
                out.write(json.dumps(record) + "\n")
        records.append(record)
        print(f"[{n}/{len(cases)}] {case['file'][:40]:40} truth={'fracture' if case['fracture'] else 'none':8} "
              f"-> {record.get('verdict', record.get('error'))}")  # fmt: skip
        if record.get("error") == "AI_DAILY_LIMIT":
            print("Daily AI limit reached. Run the same command tomorrow to continue.")
            break

    summary = metrics(records)
    checks = gates(summary)
    (RESULTS / f"{args.name}.md").write_text(report(summary, checks, args), encoding="utf-8")
    run = {
        "name": args.name,
        "model": settings.GEMINI_MODEL,
        "prompt_version": fracture.PROMPT_VERSION,
        "finished_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "dry_run": args.dry_run,
        "summary": summary,
        "gates": checks,
    }
    (RESULTS / f"{args.name}.json").write_text(json.dumps(run, indent=2), encoding="utf-8")
    print(json.dumps({"summary": summary, "gates": checks}, indent=2))
    return 0 if all(c["pass"] for c in checks.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
