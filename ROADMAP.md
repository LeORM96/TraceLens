# TraceLens roadmap

TraceLens is an early-stage MIT-licensed lab; the roadmap is a set of proposed improvements, not promises or evidence of adoption.

## Available
- Browser-based synthetic incident replay with evidence navigation and model/rule comparison.
- Local normalized JSON/NDJSON input, deterministic regression fixtures and CLI assertions.
- Machine-readable output and minimal redacted fixture export.

## Next: beginner-friendly contributions
- Add sample adapters for common structured logs (explicit field mappings rather than guessing diagnoses).
- Add input schema examples and test malformed/timestamp edge cases.
- Document keyboard and screen-reader workflows; validate with assistive technology.
- Add a CI example for a small embedded or frontend test harness that produces normalized logs.

## Then: independent evaluation
- Collect opt-in, fictional or properly licensed labeled incident fixtures with provenance.
- Test held-out incident families, clock skew and missing observations; report false diagnoses and abstention rates.
- Publish results with methodology and compare against deterministic baselines. Avoid collecting identifying data or claiming production accuracy without independent evidence.

## Maintenance
Use issues for reproducible bugs and proposed improvements; prioritize correctness, privacy and contributor usability over new features. Releases should correspond to tested changes, with a changelog and documented known limitations.
