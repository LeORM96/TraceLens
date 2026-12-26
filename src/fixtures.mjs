// Synthetic greenhouse telemetry, not collected from a real installation.
// Labels stay on the fixture wrapper: the model receives events only.
export const CASES = {
  healthy: {name:"Healthy baseline", layer:"None", symptom:"All four stages agree.", actions:["Compare sequence and latency across the pipeline."]},
  sensor: {name:"Sensor freezes", layer:"Device", symptom:"Browser shows an old measurement.", actions:["Check sensor sample timestamps and acquisition heartbeat.","Replay a fresh measurement and verify the device sequence advances."]},
  gateway: {name:"Gateway drops messages", layer:"Gateway", symptom:"Device is active; API is missing measurements.", actions:["Inspect gateway queue and outbound acknowledgements.","Inject a known sequence and check the API receives it once."]},
  api: {name:"API rejects payload", layer:"API", symptom:"Gateway forwards data but ingestion fails.", actions:["Check response status and schema validation errors.","Replay valid and malformed payloads through the ingestion validator."]},
  browser: {name:"Browser state stays stale", layer:"Browser", symptom:"API has current data; dashboard displays old data.", actions:["Compare the latest API sequence to the rendered sequence.","Refresh the client subscription and verify the display advances."]},
  unknown: {name:"Incomplete evidence", layer:"Undetermined", symptom:"Only one partial observation is available.", actions:["Collect correlated observations from device, gateway, API and browser before diagnosing."]},
  multiple: {name:"Overlapping faults", layer:"Undetermined", symptom:"Several independent failure signals occur.", actions:["Separate incidents by trace and reproduce each layer independently."]}
};
export const STAGES = ["device","gateway","api","browser"];
// Deliberately varied noise and identifiers; seeded, deterministic, reproducible.
export function scenario(label, seed=1) {
  if (!(label in CASES)) throw new Error("Unknown case");
  let n=seed>>>0; const random=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
  const base=Date.UTC(2026,0,1)+seed*100000, seq=100+Math.floor(random()*500), trace="trace-"+seed;
  let id=0, events=[];
  function add(stage, type, s, offset, detail={}) {
    events.push({id:"e"+(++id).toString().padStart(2,"0"), trace, timestamp:new Date(base+offset).toISOString(), stage,type,seq:s,...detail});
  }
  const sensor=label==="sensor"||label==="multiple";
  const gateway=label==="gateway";
  const api=label==="api"||label==="multiple";
  const browser=label==="browser";
  if(label==="unknown") {add("browser","render",seq-1,800,{message:"Display observation"}); return {label,events};}
  for(let j=0;j<3;j++) {
    const t=j*1000, s=seq+j, observed=sensor?seq-4:s;
    add("device","sample",observed,t+Math.floor(random()*30),{age_ms:sensor?8000+Math.floor(random()*3000):Math.floor(random()*80),value:Math.round((19+random()*7)*10)/10,message:"Temperature sample"});
    add("gateway","receive",observed,t+80,{message:"Received frame"});
    if(gateway){add("gateway","drop",observed,t+150,{message:"Outbound queue full"});}
    else{
      add("gateway","forward",observed,t+140,{message:"Forwarded frame"});
      if(api) add("api","reject",observed,t+220,{status:422,message:"Schema validation rejected frame"});
      else add("api","store",observed,t+220,{status:201,message:"Stored measurement"});
    }
    add("browser","render",gateway||api||browser?seq-6:observed,t+500,{message:"Dashboard rendered"});
    if(random()>.35) add(STAGES[Math.floor(random()*4)],"heartbeat",null,t+650,{message:"Service heartbeat"});
  }
  // Sparse records intentionally occur in training and test data, but keep ≥2 distinct stages normally.
  if(random()<.35) events=events.filter(e=>e.type!=="heartbeat");
  if(random()<.25 && events.length>6) events.splice(Math.floor(random()*events.length),1);
  return {label,events:events.sort((a,b)=>a.timestamp.localeCompare(b.timestamp))};
}
export function trainingSet(){return ["healthy","sensor","gateway","api","browser"].flatMap((label,i)=>Array.from({length:80},(_,j)=>scenario(label,1000+i*100+j)));}
export function testSet(){return Object.keys(CASES).flatMap((label,i)=>Array.from({length:35},(_,j)=>scenario(label,9000+i*100+j)));}
