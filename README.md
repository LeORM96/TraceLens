# TraceLens
**Evidence-first machine learning for device-to-cloud incident replay.**

TraceLens is a small, no-key, open-source fault-investigation lab. Replay synthetic greenhouse telemetry across device, gateway, API and browser layers; inspect a learned diagnostic, the exact cited event IDs and a deterministic rule baseline. Export a sanitized replay fixture and rerun the diagnostic in CI. Import your own normalized, single-trace JSON or NDJSON data locally.

**[Try the public demo](https://leorm96.github.io/TraceLens/)** — no login or API key required.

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

A dependency-free Bernoulli Naive Bayes model learns class priors and feature likelihoods from 400 seeded, labeled synthetic traces (80 each for healthy, sensor, gateway, API and browser); labels are kept outside event inputs. Laplace smoothing prevents zero-probability features. Model scores are normalized, **not calibrated confidence**. Coverage and corroborating feature gates abstain rather than invent causes. The simulator creates noise, heartbeat variation, dropped observations, and distinct trace/sequence IDs. Held-out seeds are disjoint; ambiguous and sparse cases are evaluated but excluded from training. The evaluator separately checks the rules baseline and citation ID validity.

Current benchmark: 245/245 held-out synthetic verdicts correct, including 70/70 expected abstentions; baseline also 245/245. All 245 traces have valid citation references. This demonstrates reproducibility on known signatures, **not superiority over rules, generalization to real logs, or causal proof**. Real installations require adapters, domain-specific thresholds, independent labeled incident corpora, and model validation. Neither this tool nor its suggested investigation checklist automatically changes systems.

## Extend

- Add a source adapter in `src/engine.mjs` converting logs to the event contract; validate via `normalize`.
- Add a stage/type mapping, feature extractor with event IDs, labeled simulator fixtures, tests and documented evaluation.
- For new real-world data, keep train/test incidents separated by incident/environment, avoid identifying labels in inputs, and report false diagnoses and abstention rates.
- Never publish credentials, personal data, live infrastructure identifiers or customer logs in example fixtures.

## Contributing

Read CONTRIBUTING.md. Run tests and evaluate before submitting changes, document source/label provenance and cite any external datasets. Original code and fictional fixtures under MIT.
