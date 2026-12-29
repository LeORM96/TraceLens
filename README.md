# TraceLens
**Evidence-first machine learning for device-to-cloud incident replay.**

TraceLens is a small, no-key, open-source fault-investigation lab. Replay synthetic greenhouse telemetry across device, gateway, API and browser layers; inspect a learned diagnostic, the exact cited event IDs and a deterministic rule baseline. Export a full replay or a minimal redacted diagnostic fixture and rerun it in CI. Import your own normalized, single-trace JSON or NDJSON data locally.

**[Try the public demo](https://leorm96.github.io/TraceLens/)** — no login or API key required.

**[Controlled runtime integration case study](examples/integration-lab/README.md)**: 21 genuine local software-pipeline trials captured from executed HTTP, queue and Chromium components (emulated sensor). The initial gate scored 9/21; the explicit rule fallback now yields 21/21, including six correct abstentions. Raw captures and limitations are public. This is not field or independent-user validation.

[![Regression tests](https://github.com/LeORM96/TraceLens/actions/workflows/test.yml/badge.svg)](https://github.com/LeORM96/TraceLens/actions/workflows/test.yml) · [MIT license](LICENSE) · [Releases](https://github.com/LeORM96/TraceLens/releases) · [Contributor guide](CONTRIBUTING.md)

TraceLens is early-stage. It is useful for teaching incident diagnosis, rehearsing synthetic failures, and creating repeatable regression fixtures for instrumented device-to-cloud pipelines. No adoption or production-accuracy claim is made.

## Run

Requires Node.js 20+ for development/tests and Python 3 for the included static server. No dependencies or external services.

```sh
npm test
npm run evaluate
npm start
```

Open http://localhost:8000. Select an incident, analyze it, click an evidence ID to jump to its event, filter by layer, and export a replay. Use **Remove cited events** to see how the verdict changes when evidence is unavailable. The browser does all processing locally; there is no upload, login, API key, cloud database or network inference.

```sh
node src/replay.mjs examples/browser.json
```

The command asserts the diagnosis and cited IDs for a replay fixture, exits nonzero on mismatch, and prints evidence plus suggested next investigation steps. It does not execute commands on a live device or service.

### CI and privacy-friendly repros

```sh
node src/replay.mjs --json --expect browser examples/browser.json
node src/replay.mjs --redact examples/browser.json > share-replay.json
node src/replay.mjs --json share-replay.json
```

`--json` emits one JSON document on success (diagnostic, citations, baseline and assertion results). `--expect` checks a verdict even for bare event arrays or NDJSON. Invalid input or any failed assertion exits nonzero and reports to stderr. `--redact` emits a replay fixture for minimal diagnostic reproduction. The browser's **Redacted replay** button uses the same exporter.

A full replay preserves normalized source IDs, messages, timestamps, sequences and values; it is **not anonymized**. The redacted variant uses synthetic IDs/timestamps, replaces correlation IDs, ranks sequence numbers, buckets ages and statuses, drops messages and measured values and replaces unrecognized event types. It retains event order, stage patterns, and model-relevant comparisons. Inspect all outputs before sharing: the retained event pattern can itself be sensitive. The redacted output is not suitable as a forensic record and is not a guarantee of anonymity.

See [integration recipe](docs/integration.md) for mapping source logs, CI checks, and evidence limitations. No npm registry install or telemetry tracking is required.

## Architecture

```text
JSON / NDJSON / synthetic simulator
  -> normalized single correlation trace
  -> temporal, cross-layer feature extraction + event ID index
  -> learned Bernoulli Naive Bayes classification
  -> evidence / coverage / ambiguity gate
  -> diagnosis + citations + rules baseline + replay fixture
```

- **Device:** stale samples / sensor acquisition age.
- **Gateway:** explicit queue drops and forwarding observations.
- **API:** rejected / persisted messages.
- **Browser:** compare rendering sequence with the most recent preceding API store.
- **Ambiguity:** refuse confident diagnosis for sparse/conflicting traces.
- **Healthy:** require positive cross-layer evidence, not merely absence of errors.

### Event contract

Each input object requires a unique nonempty `id`, a common `trace` correlation ID, ISO timestamp, `stage` (device, gateway, api, browser), and a nonempty `type`. Optional `seq` is a nonnegative safe integer, `age_ms` is a nonnegative sample age, `status` is HTTP 100–599, `message` is display-only text, `value` is numeric. Recognized operational types: sample, receive, drop, forward, reject, store, render, heartbeat. Mixed traces are rejected, not silently merged. Max 5,000 events / 2 MB on import; unknown fields discarded, content rendered as text.

```json
{"id":"e1","trace":"demo-1","timestamp":"2026-01-01T00:00:00Z","stage":"device","type":"sample","seq":4,"age_ms":9000,"message":"Temperature sample"}
```

### Machine learning / evaluation

A dependency-free Bernoulli Naive Bayes model learns class priors and feature likelihoods from 400 seeded, labeled synthetic traces (80 each for healthy, sensor, gateway, API and browser); labels are kept outside event inputs. Laplace smoothing prevents zero-probability features. Model scores are normalized, **not calibrated confidence**. Coverage and corroborating feature gates abstain rather than invent causes. An observed single explicit fault across at least three stages can override an unsupported model verdict using a separately labeled rule-supported fallback with no model confidence; conflicting or sparse traces remain unknown. The simulator creates noise, heartbeat variation, dropped observations, and distinct trace/sequence IDs. Held-out seeds are disjoint; ambiguous and sparse cases are evaluated but excluded from training. The evaluator separately checks the rules baseline and citation ID validity.

Current benchmark: 245/245 held-out synthetic verdicts correct, including 70/70 expected abstentions; baseline also 245/245. All 245 traces have valid citation references. This demonstrates reproducibility on known signatures, **not superiority over rules, generalization to real logs, or causal proof**. Real installations require adapters, domain-specific thresholds, independent labeled incident corpora, and model validation. Neither this tool nor its suggested investigation checklist automatically changes systems.

## Extend

- Add a source adapter in `src/engine.mjs` converting logs to the event contract; validate via `normalize`.
- Add a stage/type mapping, feature extractor with event IDs, labeled simulator fixtures, tests and documented evaluation.
- For new real-world data, keep train/test incidents separated by incident/environment, avoid identifying labels in inputs, and report false diagnoses and abstention rates.
- Never publish credentials, personal data, live infrastructure identifiers or customer logs in example fixtures.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), [ROADMAP.md](ROADMAP.md) and [SECURITY.md](SECURITY.md). Run tests and evaluate before submitting changes, document source/label provenance and cite any external datasets. Bug reports and adapter ideas are welcome via [GitHub Issues](https://github.com/LeORM96/TraceLens/issues/new/choose). Original code and fictional fixtures under MIT.
