# Integrate TraceLens into a local replay check

TraceLens is an educational, evidence-first diagnostic tool for a specific four-stage event contract. It does not directly ingest OpenTelemetry spans, arbitrary vendor logs or live devices. Adapt your own records explicitly and validate the mapping. All examples here are fictional.

## Try one fictional measurement

From the repository root, generate two independent replays with the
[mock producer](../examples/mock-device.mjs). Use new filenames to avoid
overwriting existing files.

```sh
node examples/mock-device.mjs healthy > healthy.ndjson
node src/replay.mjs --json --expect healthy healthy.ndjson
node examples/mock-device.mjs stale-client > stale.ndjson
node src/replay.mjs --json --expect browser stale.ndjson
```

Each line represents an observation. The probe reports sample 42 with an
age of 15 ms. The relay forwards it and the API records a successful write
(status 201). The screen reports the sequence it actually displayed.
In the healthy case this is 42. In the stale case only the displayed sequence
changes, to 41. Look for the IDs `write` and `screen` under `render_matches`
or `stale_render` to see which observations support the comparison.

Try deleting the last line of `stale.ndjson` and replaying it with
`--expect unknown`. Without a render observation the tool cannot tell what
the screen showed. A malformed sequence or a different trace ID on that
line instead causes an input error. Keep the two files separate because
the example reuses the same event IDs. All values and times are fictional.

## 1. Correlate and normalize

For each incident, collect one correlation trace across the device, gateway, API and browser. Map each observation to an event object; don't derive missing failure facts from absent logs.

```ndjson
{"id":"d1","trace":"demo","timestamp":"2026-01-01T00:00:00.000Z","stage":"device","type":"sample","seq":8,"age_ms":15}
{"id":"g1","trace":"demo","timestamp":"2026-01-01T00:00:00.100Z","stage":"gateway","type":"forward","seq":8}
{"id":"a1","trace":"demo","timestamp":"2026-01-01T00:00:00.200Z","stage":"api","type":"store","seq":8,"status":201}
{"id":"b1","trace":"demo","timestamp":"2026-01-01T00:00:00.500Z","stage":"browser","type":"render","seq":7}
```

Save as `incident.ndjson`. IDs must be unique; correlation IDs must match. Timestamps should use UTC ISO format. Sequence numbers must be comparable across stages. For example, when a browser renders sequence 7 after an API persists sequence 8, the tool cites both events as a stale-render signal. Timestamp ordering may be wrong if device clocks differ; trace sequencing and clock synchronization are your responsibility.

## 2. Run reproducible checks

```sh
node src/replay.mjs --json --expect browser incident.ndjson
node src/replay.mjs --redact incident.ndjson > incident.replay.json
node src/replay.mjs --json incident.replay.json
```

The last command checks the exported fixture's expected verdict AND cited IDs. Use this same command in a CI step. Preserve a separately reviewed synthetic fixture in version control rather than a real customer log.

## 3. Interpret results

The model returns a label, evidence-linked investigation checklist, normalized model score (not calibrated probability), and rule baseline. A low-coverage or conflicting trace can result in `unknown`; do not treat it as a successful diagnosis for a known failure. If an explicit single failure is observed across sufficient stages yet the model disagrees, the tool can use a rule-supported verdict with null model score; it identifies this decision source. The two choices of export differ:

- Full replay: normalized source fields, intended for your private local investigation.
- Redacted replay: synthetic IDs/timestamps, rank-preserving sequence comparisons, threshold buckets and removed text/values. The pattern of events may still identify an incident. Check before sharing. This is a diagnostic reproduction, not an original trace or a latency analysis artifact.

## 4. Build an adapter

Map explicit observations (not a guessed cause) to the documented event contract in README. Keep originals outside the repo; construct synthetic fixtures that cover valid input, missing fields, mixed trace IDs, time ordering, and conflicting evidence. Add one focused test for every behavior change. See the contributor guide and model card.

## 5. Evaluate honestly

Run `npm test` and `npm run evaluate`. The benchmark is generated from the same conceptual simulator as training, so it is a regression test, not an independent estimate of field accuracy. For a real pilot, label incidents independently, separate train/test incidents, report false positives and abstentions, and avoid publishing raw logs.

For an executed example rather than a handwritten log, see the [controlled runtime test harness and results](../examples/integration-lab/README.md).
