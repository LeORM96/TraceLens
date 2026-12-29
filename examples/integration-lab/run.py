"""Controlled runtime integration demonstration (emulated device, real local HTTP and Chromium).
The trace is captured from executed components, never produced by TraceLens's fixture generator.
"""
import argparse
import datetime as dt
import json
import math
import pathlib
import queue
import subprocess
import threading
import time
import urllib.error
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
CASES = {
    "healthy": "healthy", "stale-device": "sensor", "queue-full": "gateway",
    "invalid-payload": "api", "stale-browser": "browser",
    "overlapping": "unknown", "partial-telemetry": "unknown",
}
HTML = """<!doctype html><meta charset="utf-8"><title>Local telemetry dashboard</title>
<h1>Device measurement</h1><p>Rendered sequence: <output id="seq">0</output></p>
<p>Measurement: <output id="value">—</output></p>
<script>
let cached=null; window.freeze=false;
window.refresh=async()=>{
  const r=await fetch('/latest',{cache:'no-store'}); if(!r.ok) throw Error('Read failed');
  const latest=await r.json();
  if(!window.freeze || !cached) cached=latest;
  document.querySelector('#seq').textContent=String(cached.seq);
  document.querySelector('#value').textContent=String(cached.value);
  // Log the sequence actually rendered by the browser, not the expected sequence.
  await fetch('/render',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({seq:Number(document.querySelector('#seq').textContent)})});
  return {fetched:latest.seq, rendered:Number(document.querySelector('#seq').textContent)};
};
</script>"""

class Capture:
    def __init__(self):
        self.trace = uuid.uuid4().hex
        self.events = []
        self.lock = threading.Lock()
        self.latest = {"seq": 0, "value": 0.0}

    def record(self, stage, kind, **fields):
        with self.lock:
            item = {
                "id": f"obs-{len(self.events)+1:04d}", "trace": self.trace,
                "timestamp": dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds"),
                "stage": stage, "type": kind, **fields,
            }
            self.events.append(item)

def handler_for(capture):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def respond(self, status, payload, html=False):
            raw = payload.encode() if html else json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "text/html; charset=utf-8" if html else "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path == "/":
                self.respond(200, HTML, html=True)
            elif self.path == "/latest":
                with capture.lock:
                    latest = dict(capture.latest)
                self.respond(200, latest)
            else:
                self.respond(404, {"error": "not found"})

        def do_POST(self):
            try:
                length = int(self.headers.get("Content-Length", 0))
                if not 0 < length <= 4096:
                    raise ValueError("Invalid length")
                data = json.loads(self.rfile.read(length))
                seq = data.get("seq")
                if type(seq) is not int or seq < 0:
                    raise ValueError("Invalid sequence")
            except (ValueError, TypeError, AttributeError):
                self.respond(400, {"error": "invalid input"})
                return
            if self.path == "/ingest":
                value = data.get("value")
                # This is actual server validation, not a prewritten trace verdict.
                if type(value) not in (int, float) or not math.isfinite(value):
                    capture.record("api", "reject", seq=seq, status=422)
                    self.respond(422, {"error": "numeric value required"})
                    return
                with capture.lock:
                    capture.latest = {"seq": seq, "value": value}
                capture.record("api", "store", seq=seq, status=201, value=value)
                self.respond(201, {"stored": seq})
            elif self.path == "/render":
                capture.record("browser", "render", seq=seq)
                self.respond(200, {"recorded": seq})
            else:
                self.respond(404, {"error": "not found"})
    return Handler

def post(base, path, data):
    req = urllib.request.Request(base + path, data=json.dumps(data).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)

def acquire(seq):
    # Fictional measurement produced by the sensor emulator; acquisition time is measured.
    return {"seq": seq, "value": 20.0 + seq / 10, "acquired": time.monotonic()}

def send(capture, base, sample, *, blocked=False, invalid=False):
    age = (time.monotonic() - sample["acquired"]) * 1000
    capture.record("device", "sample", seq=sample["seq"], age_ms=round(age, 3), value=sample["value"])
    capture.record("gateway", "receive", seq=sample["seq"])
    buffer = queue.Queue(maxsize=1)
    if blocked:
        buffer.put_nowait({"pending": "occupied slot"})
    try:
        buffer.put_nowait(sample)
    except queue.Full:
        capture.record("gateway", "drop", seq=sample["seq"])
        return {"status": None, "age_ms": age, "dropped": True}
    pending = buffer.get_nowait()
    capture.record("gateway", "forward", seq=pending["seq"])
    status, _ = post(base, "/ingest", {
        "seq": pending["seq"], "value": "invalid" if invalid else pending["value"]
    })
    return {"status": status, "age_ms": age, "dropped": False}

def trial(browser, case, output, trial_no):
    c = Capture()
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler_for(c))
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    base = "http://127.0.0.1:" + str(server.server_port)
    page = browser.new_page()
    try:
        page.goto(base)
        # Establish one known-good reading, from the real network and UI.
        baseline = acquire(1)
        assert send(c, base, baseline)["status"] == 201
        assert page.evaluate("window.refresh()") == {"fetched": 1, "rendered": 1}

        held = case in ("stale-device", "overlapping")
        blocked = case == "queue-full"
        invalid = case in ("invalid-payload", "overlapping")
        if held:
            # Reuse the same sample after truly holding it in memory >2 sec.
            time.sleep(2.15)
            sample = baseline
        else:
            sample = acquire(2)
        if case == "stale-browser":
            page.evaluate("window.freeze=true")
        action = send(c, base, sample, blocked=blocked, invalid=invalid)
        observed = page.evaluate("window.refresh()")
        dom_seq = int(page.locator("#seq").inner_text())
        stored = json.load(urllib.request.urlopen(base+"/latest", timeout=5))["seq"]

        # Independent behavior assertions; none consult the TraceLens classifier.
        assert observed["rendered"] == dom_seq and observed["fetched"] == stored
        assert action["dropped"] == blocked
        assert action["status"] == (None if blocked else 422 if invalid else 201)
        assert (action["age_ms"] > 2000) == held
        assert stored == (1 if held or blocked or invalid else 2)
        assert dom_seq == (1 if case == "stale-browser" else stored)
        events = list(c.events)
        if case == "partial-telemetry":
            # Instrumentation export has incomplete coverage: only client observations.
            events = [e for e in events if e["stage"] == "browser"]
        # The model sees just runtime observations, not the injected scenario name.
        file = output / f"{case}-{trial_no:02d}.ndjson"
        file.write_text("\n".join(json.dumps(event) for event in events)+"\n", encoding="utf8")
        result = subprocess.run(["node", str(ROOT/"src/replay.mjs"), "--json", str(file)],
                                capture_output=True, text=True, check=True)
        r = json.loads(result.stdout)
        ids = {e["id"] for e in events}
        actual_ids = [i for citation in r["citations"] for i in citation["ids"]]
        observed_signal = {
            "sensor": ("stale_sample",), "gateway": ("gateway_drop",), "api": ("api_reject",),
            "browser": ("stale_render",), "healthy": ("render_matches", "stages_complete"),
        }
        true_label = CASES[case]
        expected_features = (("stale_sample", "api_reject") if case == "overlapping"
                             else () if case == "partial-telemetry" else observed_signal[true_label])
        actual_features = tuple(citation["feature"] for citation in r["citations"])
        return {
            "case": case, "trial": trial_no, "expected": true_label, "predicted": r["label"],
            "rule_baseline": r["baseline"], "decision_source": r.get("decisionSource", "legacy"), "model_score": r["score"], "events": len(events), "valid_ids": all(i in ids for i in actual_ids),
            "evidence_features_correct": set(actual_features) == set(expected_features),
            "cited_features": actual_features, "citation_ids": actual_ids, "runtime_assertions_pass": True,
            "observed": {"http_status": action["status"], "gateway_dropped": action["dropped"],
                         "sample_age_ms": round(action["age_ms"], 3), "api_stored": stored, "dom_rendered": dom_seq},
            "fixture": file.name,
        }
    finally:
        page.close()
        server.shutdown()
        server.server_close()
        t.join(timeout=2)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=pathlib.Path)
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--browser", help="Optional Chromium executable; uses Playwright's browser by default")
    args = parser.parse_args()
    if not 1 <= args.repeats <= 10:
        parser.error("--repeats must be between 1 and 10")
    args.output.mkdir(parents=True, exist_ok=False)
    all_rows = []
    with sync_playwright() as p:
        kwargs = {"headless": True}
        if args.browser:
            kwargs["executable_path"] = args.browser
        browser = p.chromium.launch(**kwargs)
        try:
            for n in range(1, args.repeats+1):
                for case in CASES:
                    row = trial(browser, case, args.output, n)
                    all_rows.append(row)
                    print(json.dumps(row), flush=True)
        finally:
            browser.close()
    count = len(all_rows)
    summary = {
        "scope": "Controlled local runtime pipeline; emulated sensor, actual bounded queue, HTTP server and Chromium DOM. No physical hardware, production traffic, independent users or customer data.",
        "trials": count, "correct_diagnoses": sum(r["predicted"] == r["expected"] for r in all_rows),
        "rule_baseline_correct": sum(r["rule_baseline"] == r["expected"] for r in all_rows),
        "valid_citation_ids": sum(r["valid_ids"] for r in all_rows),
        "correct_evidence_features": sum(r["evidence_features_correct"] for r in all_rows),
        "runtime_assertions_pass": sum(r["runtime_assertions_pass"] for r in all_rows),
        "decision_sources": {source: sum(r["decision_source"] == source for r in all_rows) for source in ("model","rule","abstention","legacy")},
        "rows": all_rows,
    }
    (args.output/"summary.json").write_text(json.dumps(summary, indent=2)+"\n", encoding="utf8")
    print(json.dumps({k:v for k,v in summary.items() if k != "rows"}, indent=2))
    if any(summary[k] != count for k in ("correct_diagnoses", "valid_citation_ids", "correct_evidence_features", "runtime_assertions_pass")):
        raise SystemExit("One or more integration checks failed.")

if __name__ == "__main__":
    main()
