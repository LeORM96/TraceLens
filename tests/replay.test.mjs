import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {scenario,testSet} from "../src/fixtures.mjs";
import {analyze,redactedReproduction} from "../src/engine.mjs";

const cli=fileURLToPath(new URL("../src/replay.mjs",import.meta.url));
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:"utf8"});
const example=fileURLToPath(new URL("../examples/browser.json",import.meta.url));
function withTemp(fn){
  const dir=mkdtempSync(join(tmpdir(),"tracelens-"));
  try{return fn(dir)}finally{rmSync(dir,{recursive:true,force:true})}
}

test("redacted fixtures preserve labels, feature scores and citation relationships across 245 traces",()=>{
  for(const {events} of testSet()){
    const original=analyze(events),fixture=redactedReproduction(original),redacted=analyze(fixture.events);
    const map=new Map(original.events.map((e,i)=>[e.id,fixture.events[i].id]));
    assert.equal(redacted.label,original.label);
    assert.equal(redacted.baseline,original.baseline);
    assert.deepEqual(redacted.ranked,original.ranked);
    assert.deepEqual(redacted.citations,original.citations.map(c=>({...c,ids:c.ids.map(id=>map.get(id))})));
  }
});
test("redaction removes source metadata, text, raw measurements, and unrecognized event types",()=>{
  const events=scenario("browser",44).events.map((e,i)=>({...e,id:"secret-id-"+i,trace:"private-customer",message:"SECRET_TOKEN",value:98.7654321,seq:e.seq===null?null:e.seq+1000000,...(i===0?{type:"PRIVATE_TYPE"}:{})}));
  const original=analyze(events),f=redactedReproduction(original),serialized=JSON.stringify(f);
  for(const privateValue of ["secret-id","private-customer","SECRET_TOKEN","98.7654321","PRIVATE_TYPE","2026-",String(events[0].seq)])assert.ok(!serialized.includes(privateValue),privateValue);
  assert.ok(f.events.every(e=>e.message===""&&e.value===null&&e.trace==="redacted-trace"));
  assert.equal(analyze(f.events).label,original.label);
  assert.ok(events.some(e=>e.message==="SECRET_TOKEN"));
});
test("redaction preserves same-timestamp sort order and sequence equality",()=>{
  const event={trace:"t",timestamp:"2026-01-01T00:00:00.000Z",seq:234,stage:"api",type:"store"};
  const original=analyze([{...event,id:"c",stage:"browser",type:"render"}, {...event,id:"b"}, {...event,id:"a",stage:"device",type:"sample",age_ms:24}]);
  const redacted=analyze(redactedReproduction(original).events);
  assert.deepEqual(redacted.features,original.features);
  assert.equal(redacted.label,"healthy");
});
test("CLI default output remains human readable with replay assertion",()=>{
  const result=run(example);assert.equal(result.status,0);assert.match(result.stdout,/Replay assertion passed/);
});
test("CLI JSON is machine-readable and verifies both assertions",()=>{
  const result=run("--json","--expect","browser",example);assert.equal(result.status,0);assert.equal(result.stderr,"");
  const output=JSON.parse(result.stdout);assert.equal(output.label,"browser");assert.deepEqual(output.assertions,{fixture:"passed",expectedLabel:"passed"});
});
test("CLI redaction emits a replayable fixture with expected citations",()=>withTemp(dir=>{
  const result=run("--redact",example);assert.equal(result.status,0);const f=JSON.parse(result.stdout);
  const path=join(dir,"redacted.json");writeFileSync(path,result.stdout);
  assert.equal(f.events[0].trace,"redacted-trace");assert.equal(run("--json",path).status,0);
}));
test("CLI exits nonzero on expected-label mismatch, unknown flags and incomplete assertion",()=>withTemp(dir=>{
  assert.notEqual(run("--json","--expect","api",example).status,0);
  assert.match(run("--expect","api",example).stderr,/Expected api but got browser/);
  assert.notEqual(run("--nonsense",example).status,0);
  const path=join(dir,"invalid.json");writeFileSync(path,JSON.stringify({events:scenario("healthy").events,expectedCitations:[]}));
  assert.match(run(path).stderr,/Replay assertion failed/);
}));
test("CLI JSON and NDJSON agree on normalized inputs",()=>withTemp(dir=>{
  const events=scenario("gateway").events;const json=join(dir,"events.JSON"),ndjson=join(dir,"events.ndjson");
  writeFileSync(json,JSON.stringify(events));writeFileSync(ndjson,events.map(e=>JSON.stringify(e)).join("\n"));
  const a=run("--json",json),b=run("--json",ndjson);assert.equal(a.status,0);assert.equal(b.status,0);assert.deepEqual(JSON.parse(a.stdout),JSON.parse(b.stdout));
}));
test("CLI rejects oversized, malformed, and mixed-trace inputs",()=>withTemp(dir=>{
  const large=join(dir,"large.json"),bad=join(dir,"bad.json"),mixed=join(dir,"mixed.ndjson");
  writeFileSync(large," ".repeat(2_000_001));writeFileSync(bad,"{");
  writeFileSync(mixed,[...scenario("unknown",1).events,...scenario("unknown",2).events.map(e=>({...e,id:"e2"}))].map(e=>JSON.stringify(e)).join("\n"));
  for(const p of [large,bad,mixed])assert.notEqual(run("--json",p).status,0);
}));

const producer=fileURLToPath(new URL("../examples/mock-device.mjs",import.meta.url));
function produce(mode){
  const result=spawnSync(process.execPath,[producer,mode],{encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  return result.stdout;
}

test("mock device reports the observed sequences and cites their source IDs",()=>withTemp(dir=>{
  const file=join(dir,"device.ndjson");
  for(const [mode,label,feature] of [
    ["healthy","healthy","render_matches"],
    ["stale-client","browser","stale_render"]
  ]){
    writeFileSync(file,produce(mode));
    const result=run("--json","--expect",label,file);
    assert.equal(result.status,0,result.stderr);
    const report=JSON.parse(result.stdout);
    assert.equal(report.label,label);
    assert.deepEqual(report.citations.find(c=>c.feature===feature)?.ids,["write","screen"]);
    if(label==="healthy"){
      assert.deepEqual(report.citations.find(c=>c.feature==="stages_complete")?.ids,
        ["probe","relay","write","screen"]);
    }
  }
}));

test("mock device replay distinguishes absent, malformed and unrelated observations",()=>withTemp(dir=>{
  const file=join(dir,"device.ndjson");
  const events=produce("stale-client").trim().split("\n").map(line=>JSON.parse(line));
  const screen=events.pop();
  writeFileSync(file,events.map(e=>JSON.stringify(e)).join("\n"));
  const missing=run("--json","--expect","unknown",file);
  assert.equal(missing.status,0,missing.stderr);
  assert.deepEqual(JSON.parse(missing.stdout).citations,[]);
  for(const [change,error] of [
    [{seq:"41"},/Invalid sequence at screen/],
    [{trace:"other"},/mixed traces/]
  ]){
    writeFileSync(file,[...events,{...screen,...change}].map(e=>JSON.stringify(e)).join("\n"));
    const invalid=run("--json",file);
    assert.equal(invalid.status,1);
    assert.match(invalid.stderr,error);
  }
}));
