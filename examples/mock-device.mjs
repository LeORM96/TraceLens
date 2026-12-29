// Fictional observations from one measurement and its trip to a dashboard.
const [mode, ...extra] = process.argv.slice(2);
if (extra.length || !["healthy", "stale-client"].includes(mode)) {
  console.error("Usage: node examples/mock-device.mjs healthy|stale-client");
  process.exit(1);
}

const trace = "greenhouse-42";
const start = Date.parse("2026-01-01T00:00:00Z");
const stored = 42;
const displayed = mode === "healthy" ? stored : stored - 1;

function emit(id, ms, stage, type, seq, fields = {}) {
  const timestamp = new Date(start + ms).toISOString();
  console.log(JSON.stringify({id, trace, timestamp, stage, type, seq, ...fields}));
}

emit("probe", 0, "device", "sample", stored, {age_ms: 15, value: 21.5});
emit("relay", 100, "gateway", "forward", stored);
emit("write", 200, "api", "store", stored, {status: 201});
emit("screen", 500, "browser", "render", displayed);
