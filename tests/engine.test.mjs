import test from "node:test";
import assert from "node:assert/strict";
import {scenario,trainingSet,testSet,CASES} from "../src/fixtures.mjs";
import {normalize,extract,analyze,train,adapters,reproduction,MODEL,ruleBaseline} from "../src/engine.mjs";
import {evaluate} from "../src/evaluate.mjs";
for(const label of Object.keys(CASES))test("diagnoses "+label+" with evidence",()=>{
  const events=scenario(label,42).events,r=analyze(events);
  assert.equal(r.label,label==="multiple"?"unknown":label);
  assert.equal(r.baseline,ruleBaseline(events));
  if(r.label!=="unknown")assert.ok(r.citations.length>0);
  assert.ok(r.citations.every(c=>c.ids.length&&c.ids.every(id=>events.some(e=>e.id===id))));
});
test("disjoint training and test trace IDs",()=>{
  const ids=new Set(trainingSet().map(s=>s.events[0].trace));
  assert.equal(ids.size,400);assert.ok(testSet().every(s=>!ids.has(s.events[0].trace)));
});
test("training uses learned probabilities and excludes truth labels from events",()=>{
  assert.equal(MODEL.total,400);assert.ok(trainingSet().every(s=>s.events.every(e=>!Object.hasOwn(e,"label"))));
  assert.ok(MODEL.probabilities.sensor.stale_sample>MODEL.probabilities.healthy.stale_sample);
  const reversed=trainingSet().map(s=>({...s,label:s.label==="sensor"?"healthy":s.label==="healthy"?"sensor":s.label}));
  assert.notDeepEqual(train(reversed).probabilities,MODEL.probabilities);
});
test("held-out synthetic benchmark and baseline are both scored",()=>{
  const r=evaluate();assert.equal(r.total,245);assert.equal(r.correct,245);assert.equal(r.baselineCorrect,245);assert.equal(r.abstained,70);assert.equal(r.citationValidity,245);
});
test("normalizes shuffled input without mutation",()=>{const events=scenario("api").events.reverse();const copy=JSON.stringify(events);assert.equal(analyze(events).label,"api");assert.equal(JSON.stringify(events),copy);});
test("JSON and NDJSON adapters agree",()=>{const e=scenario("gateway").events;assert.deepEqual(adapters.json(JSON.stringify(e)),adapters.ndjson(e.map(x=>JSON.stringify(x)).join("\n")));});
test("rejects mixed correlation traces",()=>assert.throws(()=>normalize([...scenario("healthy",1).events,...scenario("healthy",2).events.map(e=>({...e,id:"b"+e.id}))]),/one correlation trace/));
test("rejects invalid shape, duplicate ID, bad time, unknown stage and invalid age",()=>{
  const e=scenario("healthy").events[0];for(const input of [null,[],[null],[e,e],[{...e,timestamp:"no"}],[{...e,stage:"unknown"}],[{...e,age_ms:-1}]])assert.throws(()=>normalize(input));
});
test("does not infer stale browser from a later API write",()=>{
  const e=scenario("healthy").events[0];const input=[{...e,id:"b",stage:"browser",type:"render",seq:1},{...e,id:"a",timestamp:new Date(Date.parse(e.timestamp)+100).toISOString(),stage:"api",type:"store",seq:2}];assert.equal(extract(normalize(input)).features.stale_render,0);assert.equal(analyze(input).label,"unknown");
});
test("abstains for healthy-looking but insufficient traces",()=>{const events=scenario("healthy",7).events.filter(e=>e.stage==="browser"||e.stage==="api");assert.equal(analyze(events).label,"unknown");});
test("replay fixture is portable and preserves citation IDs",()=>{const r=analyze(scenario("browser").events),fixture=JSON.parse(JSON.stringify(reproduction(r))),out=analyze(fixture.events);assert.equal(out.label,fixture.expectedDiagnostic);assert.deepEqual([...new Set(out.citations.flatMap(c=>c.ids))],fixture.expectedCitations);});
test("malicious content remains inert data and unknown fields dropped",()=>{const e=scenario("healthy").events;const normalized=normalize(e.map(x=>({...x,message:"<img onerror=alert(1)>",label:"sensor"})));assert.equal(normalized[0].message,"<img onerror=alert(1)>");assert.ok(!Object.hasOwn(normalized[0],"label"));});
test("unsupported event types never create a positive evidence signal",()=>{const events=scenario("healthy").events.map(e=>({...e,type:"unrecognized",status:null}));assert.equal(analyze(events).label,"unknown");});

test("timestamps require an explicit zone and a real calendar date",()=>{
  const e=scenario("healthy").events[0];
  for(const timestamp of [
    "01/02/2026", "2026-01-01", "2026-01-01T00:00:00",
    "2026-01-01 01:00:00Z", "2026-02-29T10:00:00Z", "2024-04-31T23:45:00+02:00",
    "2026-01-01T24:00:00Z", "2026-01-01T00:00:00+24:00", "2026-01-01T00:00:00-05:60"
  ])assert.throws(()=>normalize([{...e,timestamp}]),/timestamp/,timestamp);
});

test("equivalent offsets sort by ID after UTC normalization across leap day",()=>{
  const e=scenario("healthy").events[0];
  const events=normalize([
    {...e,id:"c",timestamp:"2024-03-01T05:15:00.1+05:30"},
    {...e,id:"a",timestamp:"2024-02-29T23:45:00.100Z"},
    {...e,id:"b",timestamp:"2024-02-29T19:45:00.10-04:00"}
  ]);
  assert.deepEqual(events.map(e=>e.id),["a","b","c"]);
  assert.ok(events.every(e=>e.timestamp==="2024-02-29T23:45:00.100Z"));
});
