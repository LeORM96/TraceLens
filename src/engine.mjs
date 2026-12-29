import {CASES,STAGES,trainingSet} from "./fixtures.mjs";
export const FEATURES=["stale_sample","gateway_drop","api_reject","stale_render","sensor_fresh","gateway_forward","api_store","render_matches","stages_complete"];
export function normalize(input){
  if(!Array.isArray(input)||!input.length||input.length>5000)throw Error("Expected 1–5,000 event objects.");
  const ids=new Set();
  const events=input.map((e,i)=>{
    if(!e||typeof e!=="object"||Array.isArray(e))throw Error("Event "+(i+1)+" must be an object.");
    const {id,trace,timestamp,stage,type,seq=null,age_ms=null,status=null,message="",value=null}=e;
    if(typeof id!=="string"||!id.trim()||id.length>100||ids.has(id))throw Error("Each event needs a unique, nonempty ID (max 100 chars).");
    ids.add(id);
    if(typeof trace!=="string"||!trace.trim()||trace.length>100||typeof timestamp!=="string"||!Number.isFinite(Date.parse(timestamp))||!STAGES.includes(stage)||typeof type!=="string"||!type.trim()||type.length>80)throw Error("Invalid trace, timestamp, stage or type at "+id);
    if(seq!==null&&(!Number.isSafeInteger(seq)||seq<0))throw Error("Invalid sequence at "+id);
    if(age_ms!==null&&(!Number.isFinite(age_ms)||age_ms<0))throw Error("Invalid sample age at "+id);
    if(status!==null&&(!Number.isInteger(status)||status<100||status>599))throw Error("Invalid status at "+id);
    return {id,trace,timestamp:new Date(timestamp).toISOString(),stage,type,seq,age_ms,status,message:typeof message==="string"?message.slice(0,500):"",value:typeof value==="number"&&Number.isFinite(value)?value:null};
  }).sort((a,b)=>a.timestamp.localeCompare(b.timestamp)||a.id.localeCompare(b.id));
  if(new Set(events.map(e=>e.trace)).size!==1)throw Error("Analyze one correlation trace at a time; mixed traces can create false causes.");
  return events;
}
// Extension point: import adapters return normalized events. JSON and NDJSON supported.
export const adapters={
  json:text=>normalize(JSON.parse(text)),
  ndjson:text=>normalize(text.split(/\r?\n/).filter(x=>x.trim()).map(x=>JSON.parse(x)))
};
export function extract(events) {
  const evidence=Object.fromEntries(FEATURES.map(f=>[f,[]]));
  const add=(f,...ids)=>{evidence[f].push(...ids.filter(Boolean));};
  let latestStore=null, lastRender=null;
  const stages=new Set(events.map(e=>e.stage));
  for(const e of events){
    if(e.stage==="device"&&e.type==="sample"&&e.age_ms!==null)add(e.age_ms>2000?"stale_sample":"sensor_fresh",e.id);
    if(e.stage==="gateway"&&e.type==="drop")add("gateway_drop",e.id);
    if(e.stage==="gateway"&&e.type==="forward")add("gateway_forward",e.id);
    if(e.stage==="api"&&(e.type==="reject"||e.status>=400))add("api_reject",e.id);
    if(e.stage==="api"&&e.type==="store"&&e.seq!==null){latestStore=e;add("api_store",e.id);}
    if(e.stage==="browser"&&e.type==="render"&&e.seq!==null&&latestStore){
      lastRender=e;
      if(e.seq<latestStore.seq)add("stale_render",latestStore.id,e.id);
      if(e.seq===latestStore.seq)add("render_matches",latestStore.id,e.id);
    }
  }
  if(stages.size===4)add("stages_complete",...STAGES.map(stage=>events.find(e=>e.stage===stage).id));
  for(const f of FEATURES)evidence[f]=[...new Set(evidence[f])];
  return {features:Object.fromEntries(FEATURES.map(f=>[f,Number(evidence[f].length>0)])),evidence,stages:[...stages]};
}
// Bernoulli Naive Bayes: learned likelihoods from labeled synthetic incidents.
export function train(samples=trainingSet()){
  const labels=[...new Set(samples.map(s=>s.label))]; const model={labels,counts:{},probabilities:{},total:samples.length};
  for(const label of labels){const rows=samples.filter(s=>s.label===label);model.counts[label]=rows.length;
    const count=Object.fromEntries(FEATURES.map(f=>[f,0]));
    for(const row of rows){const {features}=extract(normalize(row.events));for(const f of FEATURES)count[f]+=features[f];}
    model.probabilities[label]=Object.fromEntries(FEATURES.map(f=>[f,(count[f]+1)/(rows.length+2)]));
  }
  return model;
}
export const MODEL=train();
const signals={sensor:"stale_sample",gateway:"gateway_drop",api:"api_reject",browser:"stale_render"};
const explain={stale_sample:"Device sample age exceeds the lab's 2s threshold.",gateway_drop:"Gateway explicitly records a dropped frame.",api_reject:"API records a rejection/error response.",stale_render:"Rendered sequence is lower than the latest preceding stored sequence.",render_matches:"Browser render matches a preceding stored sequence.",stages_complete:"All four pipeline layers are represented."};
export function ruleBaseline(input){
  const {features:f,stages}=extract(normalize(input));
  const found=Object.entries(signals).filter(([,key])=>f[key]);
  if(stages.length<3||found.length>1)return "unknown";
  if(found.length===1)return found[0][0];
  return f.sensor_fresh&&f.api_store&&f.render_matches?"healthy":"unknown";
}
export function analyze(input,model=MODEL){
  const events=normalize(input); const {features,evidence,stages}=extract(events);
  const scores=model.labels.map(label=>({label,log:Math.log(model.counts[label]/model.total)+FEATURES.reduce((v,f)=>{const p=model.probabilities[label][f];return v+Math.log(features[f]?p:1-p)},0)}));
  const mx=Math.max(...scores.map(x=>x.log)), sum=scores.reduce((a,x)=>a+Math.exp(x.log-mx),0);
  const ranked=scores.map(x=>({label:x.label,score:Math.exp(x.log-mx)/sum})).sort((a,b)=>b.score-a.score);
  const best=ranked[0], found=Object.entries(signals).filter(([,key])=>features[key]);
  // The classifier was trained on isolated synthetic signatures. A trace may
  // include both a healthy prefix and a later fault. Never let earlier positive
  // observations mask an explicitly recorded fault; identify the fallback.
  let label="unknown", decisionSource="abstention", score=null, reason;
  if(stages.length<3) reason="Insufficient stage coverage";
  else if(found.length>1) reason="Conflicting failure signatures";
  else if(found.length===1){
    label=found[0][0];
    if(best.label===label&&best.score>=.72){
      decisionSource="model";score=best.score;reason="Evidence gate passed";
    }else{
      decisionSource="rule";reason="Explicit single-fault evidence; model did not agree above threshold. Rule-supported, not model confidence.";
    }
  }else if(best.label==="healthy"&&features.sensor_fresh&&features.api_store&&features.render_matches&&best.score>=.72){
    label="healthy";decisionSource="model";score=best.score;reason="Evidence gate passed";
  }else reason="Model lacks corroborating evidence or confidence";
  const selected=label==="unknown"?found.map(([,f])=>f):label==="healthy"?["render_matches","stages_complete"]:[signals[label]];
  const citations=selected.flatMap(f=>evidence[f].length?[{feature:f,explanation:explain[f],ids:evidence[f]}]:[]);
  return {label,layer:CASES[label].layer,diagnosis:CASES[label].name,score,ranked,citations,actions:CASES[label].actions,baseline:ruleBaseline(events),events,features,reason,decisionSource,model:"Synthetic Bernoulli Naive Bayes v1"};
}
export function reproduction(result){
  // Replay normalized events; source IDs, messages and values may still be sensitive.
  return {version:1,description:"Replay this trace and assert the current diagnostic verdict; this is not a live system repair.",events:result.events,expectedDiagnostic:result.label,expectedCitations:[...new Set(result.citations.flatMap(c=>c.ids))]};
}

// Build a minimal diagnostic reproduction without source identifiers, absolute
// timestamps, messages or raw measurements. Preserve only model-relevant
// comparisons. The result is not an anonymization guarantee or forensic log.
export function redactedReproduction(result){
  const normalized=normalize(result.events);
  const sequences=[...new Set(normalized.flatMap(e=>e.seq===null?[]:[e.seq]))].sort((a,b)=>a-b);
  const ranks=new Map(sequences.map((seq,i)=>[seq,i]));
  const recognized=new Set(["sample","receive","drop","forward","reject","store","render","heartbeat"]);
  const events=normalized.map((e,i)=>({
    id:"event-"+String(i+1).padStart(6,"0"),trace:"redacted-trace",
    timestamp:new Date(Date.UTC(2000,0,1)+i).toISOString(),
    stage:e.stage,type:recognized.has(e.type)?e.type:"other",
    seq:e.seq===null?null:ranks.get(e.seq),
    age_ms:e.age_ms===null?null:e.age_ms>2000?2001:0,
    status:e.status===null?null:e.status>=400?500:200
  }));
  const replay=analyze(events);
  return {...reproduction(replay),description:"Minimal diagnostic replay: synthetic IDs/times, ranked sequences, bucketed ages/statuses, no text or measured values. Review before sharing."};
}
