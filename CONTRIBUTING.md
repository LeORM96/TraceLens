# Contributing to TraceLens
1. Fork and branch from main.
2. Make a focused change. Add seeded test fixtures and verify evidence IDs.
3. Run `npm test` and `npm run evaluate`.
4. Include the result, intended behavior and any known limitations in your pull request.
5. Use fictional or explicitly licensed data; do not share real logs or secrets.
New adapters must reject malformed inputs, preserve source event identity and distinguish missing observations from failure evidence.
