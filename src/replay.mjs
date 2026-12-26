import fs from "node:fs";
import {analyze,adapters} from "./engine.mjs";
try{
  const file=process.argv[2]; if(!file)throw Error("Usage: node src/replay.mjs <trace.json|trace.ndjson>");
  const stat=fs.statSync(file); if(stat.size>2_000_000)throw Error("File exceeds 2 MB limit.");
  const text=fs.readFileSync(file,"utf8");
  let fixture,events;
  if(file.endsWith(".json")){fixture=JSON.parse(text);events=adapters.json(JSON.stringify(Array.isArray(fixture)?fixture:fixture.events));}
  else events=adapters.ndjson(text);
  const r=analyze(events);
  const actualCitations=[...new Set(r.citations.flatMap(c=>c.ids))].sort();
  console.log(JSON.stringify({label:r.label,diagnosis:r.diagnosis,layer:r.layer,score:r.score,reason:r.reason,citations:r.citations,actions:r.actions,baseline:r.baseline},null,2));
  if(fixture?.expectedDiagnostic!==undefined){
    if(fixture.expectedDiagnostic!==r.label||!Array.isArray(fixture.expectedCitations)||JSON.stringify([...fixture.expectedCitations].sort())!==JSON.stringify(actualCitations))throw Error("Replay assertion failed.");
    console.log("Replay assertion passed.");
  }
}catch(e){console.error(e.message);process.exitCode=1;}
