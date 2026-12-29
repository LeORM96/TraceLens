# Controlled runtime integration demonstration

**Question:** Can TraceLens localize failures in a separate running device-to-cloud-style web pipeline, including traces where normal traffic precedes a fault?

This is a controlled integration experiment with an emulated sensor, actual bounded queue, Python HTTP server and headless Chromium. It is **not** an independently operated deployment, physical IoT hardware, production incident dataset or customer adoption evidence. All measurements are fictional. Event records are captured when the components execute; none are produced by TraceLens's seeded simulator.

## Reproduce

Python 3, Node 20+, and Python Playwright with Chromium are required for this optional experiment. The core TraceLens app and replay CLI still need no Playwright dependency.

```sh
python -m pip install playwright
python -m playwright install chromium
python examples/integration-lab/run.py --output runtime-capture --repeats 3
```

Use a new output directory each time; existing directories are not overwritten. An existing compatible Chromium executable can be passed with `--browser /path/to/chromium`. The test binds only to loopback on ephemeral ports. No credentials, user logs, external devices or services are used.

A known-good reading is actually acquired, queued, sent over HTTP, stored, fetched and shown in the browser DOM before each injected condition. The test verifies HTTP responses, queue behavior, measured sample age, stored sequence and observed DOM sequence independently of the diagnostic. The model gets only captured events with opaque trace IDs; the injected case and expected label remain outside model input.

| Condition | Independent observation | Expected verdict |
|---|---|---|
| Healthy | HTTP 201; stored and rendered sequence 2 | healthy |
| Stale device | Real sample held >2 seconds; old sequence | sensor |
| Full gateway queue | Actual maxsize=1 queue refuses enqueue; no ingestion | gateway |
| Invalid payload | Actual HTTP 422 from numeric schema validation | api |
| Stale browser | HTTP stores sequence 2; DOM remains sequence 1 | browser |
| Overlap | Stale sample and HTTP 422 | unknown |
| Partial telemetry | Only browser observability exported | unknown |

Three repetitions per condition produce 21 trials. This is not a random incident sample.

## Observed results, 29 December 2026

| Metric | v1.1.0 before | v1.2.0 after |
|---|---:|---:|
| Runtime behavior assertions passed | 21/21 | 21/21 |
| Diagnostic verdict correct | 9/21 | 21/21 |
| Correct evidence features | 15/21 | 21/21 |
| Citation IDs valid | 21/21 | 21/21 |
| Rule baseline correct | 21/21 | 21/21 |

The original synthetic benchmark was 245/245 but **did not expose healthy-to-fault transitions**. In the controlled experiment, the previous model gate falsely called queue-full and invalid-payload cases healthy, and abstained on stale-device and stale-browser cases. The rule baseline already got every case correct.

The fix does **not** retrain the classifier or improve its measured raw ML performance. If at least three pipeline stages are observed and exactly one explicit fault signature is present, the evidence gate never allows healthy observations from earlier traffic to hide that signature. When the model doesn't agree above threshold, the diagnostic explicitly labels itself **rule-supported** with a null model-confidence score. Sparse or conflicting traces still abstain. The corrected run consists of **3 model-supported, 12 rule-supported and 6 abstained verdicts**. All 12 rule-supported cases are controlled single-fault transitions. This is a tested hybrid fallback, not a claim of superiority over the rules baseline.

Both runs' raw, fictional NDJSON captures and summary reports are preserved in [results/v1.1.0](results/v1.1.0/) and [results/v1.2.0](results/v1.2.0/). The first run is now a regression fixture; the second is a fresh capture under the same controlled conditions, not an independent field validation. No cases were deleted.

## Inspect one observed incident yourself

```sh
node src/replay.mjs --json --expect browser examples/integration-lab/results/v1.2.0/stale-browser-01.ndjson
```

The final API store has sequence 2 and the later browser render has sequence 1. The diagnostic cites both exact observation IDs and points toward frontend state/subscription investigation rather than sensor or server failure. It does not automatically repair a system.

To see the same trace visually, download the [captured NDJSON](results/v1.2.0/stale-browser-01.ndjson), open [TraceLens live](https://leorm96.github.io/TraceLens/), select **Import trace** and inspect the highlighted supporting events.

The model card's limitations still apply. Next validate using opt-in external developers' independently produced, reviewed traces with provenance and known ground truth. Never share raw real-world logs.
