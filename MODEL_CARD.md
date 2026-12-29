# TraceLens v1 model card
**Intended use:** investigation education and replay of normalized, synthetic greenhouse traces. Not an automated production incident response system.

**Model:** Bernoulli Naive Bayes, five known classes, nine binary features, Laplace smoothing. Each feature records the IDs of the observations that support it. The model is fit deterministically when imported, without external dependencies. A guard rejects sparse, conflicting, low-score and unsupported predictions.

**Data:** 400 generated training traces (80/class). 245 held-out traces (35 each of five known classes, incomplete evidence and two overlapping faults); separate seeds and trace IDs. All are fictional. No real hardware measurements or customer logs. The fixture labels are never included in event objects given to the classifier.

**Results:** 245 correct synthetic verdicts, 70 abstentions, 245 traces with citation IDs that refer to actual input events. The rule baseline also scores 245/245. Scores are normalized likelihood estimates, not calibrated real-world probabilities. Current synthetic test patterns share the simulator's assumptions with training, so this is a functional regression benchmark, not independent real-world evidence.

**Limits:** only one correlated trace, timestamp order is assumed, 2-second sample-age threshold is domain-specific, failure signatures can overlap or be absent. Evidence selection is deterministic and not proof of causation. Unrecognized log semantics require adapters; the tool does not validate authenticity, collect live logs, or fix physical systems. Full replay exports can contain locally imported data. The optional redacted replay preserves evidence patterns with synthetic IDs, timestamps and bucketed measurements; it is not an anonymization guarantee. Inspect all fixtures before sharing.
