import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {adapters,analyze,redactedReproduction} from "../src/engine.mjs";
const beforeDir=fileURLToPath(new URL("../examples/integration-lab/results/v1.1.0/",import.meta.url));
const capture=JSON.parse(readFileSync(beforeDir+"summary.json","utf8"));
test("initial runtime capture preserves before-fix observations, model errors and baseline results",()=>{
  assert.equal(capture.trials,21);
  assert.equal(capture.correct_diagnoses,9);
  assert.equal(capture.rule_baseline_correct,21);
  assert.equal(capture.runtime_assertions_pass,21);
  assert.equal(readdirSync(beforeDir).filter(f=>f.endsWith(".ndjson")).length,21);
});
for(const row of capture.rows)test("runtime transition regression: "+row.fixture,()=>{
  const events=adapters.ndjson(readFileSync(beforeDir+row.fixture,"utf8"));
  const result=analyze(events);
  assert.equal(result.label,row.expected);
  assert.equal(result.baseline,row.expected);
  assert.ok(result.citations.every(c=>c.ids.length&&c.ids.every(id=>events.some(e=>e.id===id))));
  if(row.predicted!==row.expected&&row.expected!=="unknown"){
    assert.equal(result.decisionSource,"rule");
    assert.equal(result.score,null);
  }
  if(row.expected==="unknown"){
    assert.equal(result.decisionSource,"abstention");
    assert.equal(result.score,null);
  }
  const redacted=analyze(redactedReproduction(result).events);
  assert.equal(redacted.label,result.label);
  assert.equal(redacted.decisionSource,result.decisionSource);
  assert.deepEqual(redacted.ranked,result.ranked);
});

test("fresh runtime capture preserves logged verdict and citation evidence",()=>{
  const afterDir=fileURLToPath(new URL("../examples/integration-lab/results/v1.2.0/",import.meta.url));
  const after=JSON.parse(readFileSync(afterDir+"summary.json","utf8"));
  assert.equal(after.trials,21);
  assert.equal(after.correct_diagnoses,21);
  assert.equal(after.correct_evidence_features,21);
  assert.deepEqual(after.decision_sources,{model:3,rule:12,abstention:6,legacy:0});
  for(const row of after.rows){
    const r=analyze(adapters.ndjson(readFileSync(afterDir+row.fixture,"utf8")));
    assert.equal(r.label,row.expected);
    assert.equal(r.decisionSource,row.decision_source);
    assert.deepEqual(r.citations.flatMap(c=>c.ids),row.citation_ids);
  }
});
