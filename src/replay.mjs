import fs from "node:fs";
import {analyze,adapters,redactedReproduction} from "./engine.mjs";

const usage="Usage: node src/replay.mjs [--json | --redact] [--expect LABEL] <trace.json|trace.ndjson>\nLabels: healthy, sensor, gateway, api, browser, unknown";
function parseArgs(args){
  let mode="human",file,expect;
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(arg==="--help"||arg==="-h")return {help:true};
    if(arg==="--json"||arg==="--redact"){
      if(mode!=="human")throw Error("Choose only one output mode.");
      mode=arg.slice(2);
    }else if(arg==="--expect"){
      if(expect!==undefined)throw Error("Use --expect once.");
      expect=args[++i];
      if(!["healthy","sensor","gateway","api","browser","unknown"].includes(expect))throw Error("Invalid expected label. "+usage);
    }else if(arg.startsWith("-")||file)throw Error(usage);
    else file=arg;
  }
  if(!file)throw Error(usage);
  return {mode,file,expect};
}
try{
  const {help,mode,file,expect}=parseArgs(process.argv.slice(2));
  if(help)console.log(usage);
  else{
    const stat=fs.statSync(file);
    if(!stat.isFile())throw Error("Expected a regular input file.");
    if(stat.size>2_000_000)throw Error("File exceeds 2 MB limit.");
    const text=fs.readFileSync(file,"utf8");
    let fixture,events;
    if(file.toLowerCase().endsWith(".json")){
      fixture=JSON.parse(text);
      events=adapters.json(JSON.stringify(Array.isArray(fixture)?fixture:fixture?.events));
    }else events=adapters.ndjson(text);
    const r=analyze(events);
    const actualCitations=[...new Set(r.citations.flatMap(c=>c.ids))].sort();
    const hasAssertion=!Array.isArray(fixture)&&fixture!=null&&(Object.hasOwn(fixture,"expectedDiagnostic")||Object.hasOwn(fixture,"expectedCitations"));
    if(hasAssertion&&(fixture.expectedDiagnostic!==r.label||!Array.isArray(fixture.expectedCitations)||JSON.stringify([...fixture.expectedCitations].sort())!==JSON.stringify(actualCitations)))throw Error("Replay assertion failed.");
    if(expect!==undefined&&expect!==r.label)throw Error("Expected "+expect+" but got "+r.label+".");
    const output={label:r.label,diagnosis:r.diagnosis,layer:r.layer,score:r.score,decisionSource:r.decisionSource,reason:r.reason,citations:r.citations,actions:r.actions,baseline:r.baseline};
    if(mode==="redact")console.log(JSON.stringify(redactedReproduction(r),null,2));
    else if(mode==="json")console.log(JSON.stringify({...output,assertions:{fixture:hasAssertion?"passed":"not_requested",expectedLabel:expect===undefined?"not_requested":"passed"}},null,2));
    else{
      console.log(JSON.stringify(output,null,2));
      if(hasAssertion)console.log("Replay assertion passed.");
      if(expect!==undefined)console.log("Expected label assertion passed.");
    }
  }
}catch(e){console.error(e.message);process.exitCode=1;}
