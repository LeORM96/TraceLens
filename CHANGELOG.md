# Changelog

## 1.2.0 — 2026-12-29
- Fixed a healthy-to-fault transition bug identified by actual loopback HTTP, queue and Chromium runtime checks. Explicit single-fault evidence can yield a clearly labeled rule-supported fallback, not a model confidence claim.
- Added a reproducible controlled integration harness, 42 raw fictional captures, both before/after summaries, and 23 new regression tests.
- The original 245 synthetic evaluation results are unchanged. Runtime diagnostic outcomes improved from 9/21 to 21/21; the rules baseline already achieved 21/21. No production or independent adoption claim.

## 1.1.0 — 2026-12-29
- Added machine-readable CLI diagnostics, explicit expected-label assertions and strict input errors.
- Added minimal redacted fixture output in the browser and CLI; full replays retain source data, and redacted exports still require manual review.
- Added regression tests for redaction, replay assertions, malformed inputs and CLI result parity.
- Added a contributor onboarding guide, integration recipe, roadmap, issue templates and security guidance.
- The inference model and synthetic benchmark are unchanged.

## 1.0.0
- Initial browser-based evidence-linked investigation lab, synthetic fixtures, CLI replay, model card and regression checks.
