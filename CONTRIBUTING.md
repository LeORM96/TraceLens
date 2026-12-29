# Contributing to TraceLens

TraceLens welcomes bug reports, documentation and focused pull requests. Start with [the project roadmap](ROADMAP.md) and [open issues](https://github.com/LeORM96/TraceLens/issues). Please avoid duplicate issues or speculative large changes without a brief design discussion.

## Local setup

Use Node.js 20+ and Python 3 (the browser demo is a static site).

```sh
git clone https://github.com/LeORM96/TraceLens.git
cd TraceLens
npm test
npm run evaluate
node src/replay.mjs --json --expect browser examples/browser.json
npm start
```

Open http://localhost:8000. Try the stale browser case, click a citation, export a redacted fixture and replay it via the CLI.

## Pull requests

1. Fork and branch from main; keep a change reviewable.
2. Add a failing test or a reproducible synthetic example for a bug.
3. Run the test/evaluation commands above and include the actual results.
4. Document user-visible behavior, limitations and data provenance.
5. Review all fixtures for sensitive data. Do not submit real logs, secrets, customer identifiers or unauthorized data.
6. Disclose substantive AI-generated contributions, review the changes, check licensing, and take responsibility for the submitted patch. Passing CI is not maintainer approval.

New adapters must reject malformed input, preserve source event identity and distinguish missing observations from failure evidence. For model changes, report the rule baseline, abstention rates, citation validity and train/test separation. Do not describe synthetic results as field accuracy.

Security issues: follow [SECURITY.md](SECURITY.md).
