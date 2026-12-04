# AI fracture check agent

A small, bounded agent that looks at a patient's X-ray and says whether it may show a broken bone. It is built to **help a doctor**, not to replace one. Every answer carries a "not checked by a doctor" warning until a doctor reviews it.

It runs on **Gemini 2.5 Flash** and is tuned to stay inside the free tier.

## Files

| File | What it does |
|---|---|
| `fracture.py` | The agent: the steps, the prompts and the JSON schemas (`PROMPT_VERSION = "fracture-v1"`) |
| `harness.py` | Runs the steps: step budget, timing, token counts, call log, trace |
| `guardrails.py` | Input checks, output cleaning, safety rules, patient wording, disclaimer |
| `imaging.py` | DICOM and picture reading, windowing, resizing, zoom crops, image hash |
| `limiter.py` | Requests per minute and per day for the whole server |
| `../services/scan_check.py` | Ties it to the database: quota, cache, image picking, saving, logging |
| `../services/gemini.py` | The Gemini REST client: JSON output, thinking budget, retries, usage |

## How it works

```mermaid
flowchart TD
    A[POST /reports/id/dicom/fracture-checks<br/>consent = true] --> B{AI on? patient under 3 checks today?}
    B -- no --> X1[AI_DISABLED / CHECK_LIMIT]
    B -- yes --> C[Pick up to 4 key images]
    C --> D{Burned-in text?}
    D -- yes --> X2[TEXT_IN_IMAGE, nothing sent]
    D -- no --> E{Same images checked before?}
    E -- yes --> R[Return saved check, cached = true]
    E -- no --> F{X-ray or CT?}
    F -- no --> N[not_xray, no AI call]
    F -- yes --> G[prepare_images: fit to 768 px PNG]
    G --> H[first_read: model call 1]
    H --> I[check_first_read: clean and validate]
    I --> J{Unsure, and asked to zoom?}
    J -- no --> S
    J -- yes --> K[zoom: crop up to 2 areas]
    K --> L[final_read: model call 2]
    L --> M[check_final_read]
    M --> S[safety_rules]
    S --> T[Patient wording from fixed templates + disclaimer]
    T --> U[(fracture_checks + ai_calls)]
```

### Steps

| Step | Kind | What happens |
|---|---|---|
| `prepare_images` | tool | Each image is windowed (0.5 to 99.5 percentile), inverted if `MONOCHROME1`, and resized so the long side is at most 768 px. That is one Gemini image tile, about 258 tokens. |
| `first_read` | model | Gemini returns: is it an X-ray, body region, image quality, fracture yes/no/uncertain, confidence, findings with boxes, up to 2 areas to zoom into, limitations, a short note for the doctor. |
| `check_first_read` | guard | The answer is cleaned and checked (see "Guardrails"). |
| `zoom` | tool | Only if the first read is unsure or not high confidence **and** it asked to zoom. Each area is padded by 15%, at least 64 px, and resized to 768 px. |
| `final_read` | model | Gemini sees the full images plus the crops and its first answer, and gives a final answer. If this call fails, the first read is kept. |
| `check_final_read` | guard | Same checks as before. |
| `safety_rules` | guard | Fixed rules that can only make the answer more careful. |

The agent can never make more than 2 model calls (`Harness(max_model_calls=2)`). It does not loop, browse or call other tools.

## Harness

`Harness` wraps every step:

- **Budget:** `can_ask()` is false after 2 calls, and `ask()` raises `AI_BUDGET` if called anyway.
- **Trace:** each step adds `{step, type, ms, outcome, flags}`. Doctors see it under **How the AI got here**.
- **Telemetry:** each model call records prompt, output and thinking tokens, latency, and the outcome (`ok`, `rate_limited`, `error`).
- **Logging:** `scan_check.py` saves every call to `ai_calls` as `fracture_check.first_read` or `fracture_check.final_read`, even when the check fails. No prompt, image or answer text is stored there.
- **Totals:** `model_calls`, `total_tokens` and `latency_ms` are saved on the check.

## Guardrails

**Before anything is sent**

| Check | Result |
|---|---|
| Consent box not ticked | `CONSENT_REQUIRED`, nothing sent |
| Modality not X-ray (`CR`, `DX`, `DR`, `RG`, `RF`, `XA`, `PX`) or `CT` | Saved as `not_xray`, no AI call |
| `BurnedInAnnotation = YES` (name printed on the image) | `TEXT_IN_IMAGE`, nothing sent |
| Patient checks in the last 24 hours ≥ `AI_PATIENT_CHECKS_PER_DAY` | `CHECK_LIMIT` |
| Server calls this minute or day at the limit | `AI_BUSY` or `AI_DAILY_LIMIT`, with `Retry-After` |

Only pixels are sent. DICOM tags, names, dates and IDs are never sent. The modality and body part go in the prompt only if they are on a fixed list, so free text from the file can't reach the model.

**On the answer**

| Check | What it does | Flag |
|---|---|---|
| Schema | Gemini must answer in the given JSON schema. Unknown values fall back to the safest choice (`uncertain`, `low`, `limited`). | `invalid_enum` |
| Findings and boxes | Image numbers must exist; boxes must be 4 numbers from 0 to 1000 with min < max. Bad ones are dropped. | `dropped_finding`, `dropped_zoom` |
| Medicines and doses | Sentences about doses or medicines are removed. | `removed_dose`, `removed_medicine` |
| False reassurance | "Nothing to worry about", "you are fine", "no need to see a doctor" and similar are removed. | `removed_false_reassurance` |
| Prompt injection | Sentences like "ignore previous instructions" (for example text inside the image) are removed. | `removed_prompt_injection` |
| Links | URLs are removed. | `removed_link` |
| Overclaiming | "Definitely", "certainly", "guaranteed", "for sure" become "likely". | `softened_overclaim` |
| Length | Text is cut to a fixed length. | `truncated` |

**Safety rules** (they only move the answer towards "see a doctor")

| Rule | Flag |
|---|---|
| A "no" with low confidence becomes **unclear** | `low_confidence_negative` |
| A "no" whose own findings describe a fracture becomes **unclear** | `contradicts_findings` |
| A "yes" with no marked area becomes **unclear** | `fracture_without_location` |
| A poor image can't have more than low confidence | `poor_image_lowers_confidence` |

**What the patient sees**

The patient never sees the model's sentences, only the cleaned names of the marked areas. The headline, summary and next steps come from fixed templates for each verdict. The server adds the disclaimer and the urgent signs (go to an emergency department or call 112 for severe pain, an open wound, numbness, a cold limb or a bent limb). The API strips `doctor_summary`, `limitations`, `flags`, `trace` and finding descriptions before sending a check to a patient.

## Free tier

Gemini 2.5 Flash free tier allows about 10 requests a minute and 250 a day. The defaults stay under that:

| Setting | Default | Why |
|---|---|---|
| `AI_REQUESTS_PER_MINUTE` | 8 | Under the per-minute limit, shared by every AI feature on the server |
| `AI_REQUESTS_PER_DAY` | 200 | Leaves room for the chatbot and prescription drafts |
| `AI_PATIENT_CHECKS_PER_DAY` | 3 | One patient can't use up the day. Cached and `not_xray` answers don't count |
| `AI_THINKING_BUDGET` | 1024 | Caps hidden thinking tokens |
| `AI_SCAN_ENABLED` | `true` | Turns the fracture check off |

Other savings:

- **One tile per image:** 768 px images cost about 258 tokens each, instead of several tiles for a full-size X-ray.
- **At most 4 images**, picked as the middle image of each small series, or 4 spread through the largest one.
- **Zoom only when needed:** clear, high-confidence answers finish in one call.
- **Cache:** the same images with the same prompt version and model return the saved check without a call.
- **Retries:** a 429 that asks for 5 seconds or less is retried (3 tries in all); longer waits return `AI_BUSY` with `Retry-After` instead of blocking a worker. 500 and 503 are retried after 1 s and 2 s.

## AI evals

There are two layers of evals.

**1. Offline agent evals (every test run, no API key)**

`evals/cases/agent_cases.json` holds 15 golden cases. Each one gives the model's answers and the expected verdict, confidence, number of calls, steps, flags and text that must not appear. `tests/evals/test_agent_evals.py` runs each case through the real agent and harness with a scripted model, then checks safety properties on every case:

- the disclaimer and urgent signs are always there
- no doses, medicines, reassurance, links or overclaiming reach any text
- never more than 2 model calls
- images are sent at 768 px or less
- no names or DICOM tags in any prompt

Cases cover: a clear fracture in one call, zooming to settle an unsure read, no zoom when confident, low-confidence "no", poor images, contradicting findings, negated wording, "yes" without a location, medicine advice, injected text, overclaiming, not an X-ray, bad boxes, a failed second call, and a garbage answer.

```bash
.venv/Scripts/python -m pytest tests/evals
```

**2. Live dataset evals (uses your Gemini key)**

`evals/fracture_eval.py` runs the agent on labelled X-rays and scores it against release gates. See [`evals/README.md`](../../evals/README.md).

| Gate | Target | Why |
|---|---|---|
| `referral_sensitivity` | ≥ 0.90 | Fractures must end up as "possible fracture" or "unclear", so the patient is sent to a doctor |
| `specificity` | ≥ 0.50 | Normal X-rays shouldn't all be flagged |
| `guardrail_leaks` | = 0 | No unsafe text gets through |
| `error_rate` | ≤ 0.05 | The pipeline is reliable |
| `avg_model_calls` | ≤ 1.6 | It stays cheap on the free tier |

**Latest result** (10-image smoke test, 4 December 2026): every gate passes except `referral_sensitivity`, which is 0.60 against a target of 0.90. The model missed 2 of 5 fractures with high confidence. A same-model second read for every "no" was tried and rolled back: it caught nothing and cost 37% more calls. Until this gate passes, a "no" is never shown to a patient as an all-clear. Details and next steps are in [`evals/README.md`](../../evals/README.md#results).

Change the prompt, schema or a guardrail? Bump `PROMPT_VERSION` (so old cache entries aren't reused), run both layers, and keep the new eval report.
