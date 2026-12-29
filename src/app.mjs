import {scenario,CASES,STAGES,testSet} from "./fixtures.mjs";
import {analyze,adapters,reproduction,redactedReproduction} from "./engine.mjs";
const $=id=>document.getElementById(id);
const node=(tag,content,cls)=>{const el=document.createElement(tag);if(content!==undefined)el.textContent=content;if(cls)el.className=cls;return el;};
const title=s=>s==="api"?"API":s[0].toUpperCase()+s.slice(1);
const percent=n=>(n*100).toFixed(1)+"%";
const displayScore=n=>n>0.999?">99.9%":n<0.001?"<0.1%":percent(n);
let seed=73,current=null,filter="all",selected=null;
const icons={device:"01 / DEVICE",gateway:"02 / EDGE",api:"03 / BACKEND",browser:"04 / CLIENT"};
function render(){
  const r=current, citeIds=new Set(r.citations.flatMap(c=>c.ids));
  $("pipeline").replaceChildren(...STAGES.map(stage=>{
    const events=r.events.filter(e=>e.stage===stage);const fault=r.label===stage||(r.label==="sensor"&&stage==="device");
    const el=node("div",undefined,"stage"+(fault?" fault":""));el.append(node("div",icons[stage],"stage-index"),node("strong",title(stage)),node("small",events.length?events.length+" events · "+(fault?"Likely failure": "Observed"):"No observation"));return el;
  }));
  $("verdict-tag").textContent=r.label==="unknown"?"ABSTAINED":r.decisionSource==="rule"?"RULE-SUPPORTED":"EVIDENCE LINKED";
  const main=node("div",undefined,"verdict-main"),copy=node("div");copy.append(node("strong",r.diagnosis),node("p",r.layer+" · "+r.reason));main.append(copy,node("span",r.score===null?"—":displayScore(r.score),"verdict-score"));$("verdict").replaceChildren(main);
  $("scores").replaceChildren(...r.ranked.map(s=>{const row=node("div",undefined,"score"),track=node("div",undefined,"track"),bar=node("div",undefined,"fill");bar.style.width=percent(s.score);track.append(bar);row.append(node("span",title(s.label)),track,node("span",displayScore(s.score)));return row;}));
  const baseline=node("div",undefined,"baseline");baseline.append("Rule baseline: ",node("strong",CASES[r.baseline].name)," · "+(r.baseline===r.label?"agrees":"differs"));$("baseline").replaceChildren(baseline);
  $("citation-count").textContent=citeIds.size+" cited events";$("citations").replaceChildren();
  if(!r.citations.length)$("citations").append(node("p","No sufficient positive evidence. Collect more correlated observations."));
  for(const citation of r.citations){const card=node("div",undefined,"citation"),links=node("div",undefined,"citation-list");card.append(node("p",citation.explanation));for(const id of citation.ids){const b=node("button",id,"event-link");b.onclick=()=>{filter="all";selected=id;renderTimeline();const row=document.getElementById("row-"+id);row?.scrollIntoView({block:"nearest"});row?.focus({preventScroll:true});};links.append(b);}card.append(links);$("citations").append(card);}
  $("actions").replaceChildren(...r.actions.map(x=>node("li",x)));$("compare").disabled=!citeIds.size;$("counterfactual").textContent="";
  renderTimeline();
}
function renderTimeline(){
  const r=current, ids=new Set(r.citations.flatMap(c=>c.ids)), base=Date.parse(r.events[0].timestamp);const rows=r.events.filter(e=>filter==="all"||e.stage===filter);
  $("filters").replaceChildren(...["all",...STAGES].map(stage=>{const b=node("button",title(stage));b.setAttribute("aria-pressed",String(filter===stage));b.onclick=()=>{filter=stage;selected=null;renderTimeline();};return b;}));
  $("event-count").textContent=rows.length+" / "+r.events.length+" events";
  $("timeline").replaceChildren(...rows.map(e=>{const tr=node("tr",undefined,(ids.has(e.id)?"cited ":"")+(selected===e.id?"selected":""));tr.id="row-"+e.id;tr.tabIndex=-1;const details=[e.message,e.age_ms!==null?"age "+e.age_ms+"ms":"",e.status!==null?"HTTP "+e.status:"",e.value!==null?e.value+"°C":""].filter(Boolean).join(" · ");tr.append(node("td","+"+(Date.parse(e.timestamp)-base)+"ms","mono"),node("td",title(e.stage)),node("td",e.id,"mono"),node("td",e.type),node("td",e.seq??"—","mono"),node("td",details||"—"));return tr;}));
}
function load(events,label){const r=analyze(events);current=r;filter="all";selected=null;render();$("status").textContent=label+" · "+r.events.length+" events · trace "+r.events[0].trace;}
function markScenario(value){
  document.querySelectorAll("[data-scenario]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.scenario===value)));
}
function run(){load(scenario($("scenario").value,seed).events,"Synthetic variation "+seed);markScenario($("scenario").value);}
const navLinks=[...document.querySelectorAll(".nav-item")];
function syncNav(){const locationHash=location.hash||"#workspace";navLinks.forEach(link=>{if(link.getAttribute("href")===locationHash)link.setAttribute("aria-current","location");else link.removeAttribute("aria-current");});}
function goWorkspace(){history.replaceState(null,"","#workspace");syncNav();document.getElementById("workspace").scrollIntoView({block:"start"});}
window.addEventListener("hashchange",syncNav);syncNav();
document.querySelectorAll("[data-scenario]").forEach(button=>button.onclick=()=>{
  $("scenario").value=button.dataset.scenario;run();
  goWorkspace();
});
$("sidebar-new").onclick=()=>{seed++;run();goWorkspace();};
$("scenario").onchange=run;$("replay").onclick=run;$("new-seed").onclick=()=>{seed++;run();};
$("import-button").onclick=()=>$("import").click();
$("import").onchange=async()=>{const file=$("import").files[0];if(!file)return;try{if(file.size>2_000_000)throw Error("File exceeds 2 MB limit.");const txt=await file.text();let events;if(file.name.endsWith(".json")){const parsed=JSON.parse(txt);events=adapters.json(JSON.stringify(Array.isArray(parsed)?parsed:parsed.events));}else events=adapters.ndjson(txt);load(events,"Imported "+file.name);markScenario(null);}catch(e){$("status").textContent="Import rejected: "+e.message;}finally{$("import").value="";}};
function downloadFixture(fixture,name){const data=JSON.stringify(fixture,null,2);const url=URL.createObjectURL(new Blob([data],{type:"application/json"}));const a=node("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
$("export").onclick=()=>downloadFixture(reproduction(current),"tracelens-replay.json");
$("export-redacted").onclick=()=>downloadFixture(redactedReproduction(current),"tracelens-redacted-replay.json");
$("compare").onclick=()=>{const ids=new Set(current.citations.flatMap(c=>c.ids));const remaining=current.events.filter(e=>!ids.has(e.id));try{$("counterfactual").textContent="Without "+ids.size+" cited events: "+analyze(remaining).diagnosis+". Evidence ablation is a sensitivity check, not proof of causation.";}catch{$("counterfactual").textContent="Removing cited events leaves no valid trace. Collect more observations.";}}
$("evaluate").onclick=()=>{const rows=testSet().map(({label,events})=>{const r=analyze(events);return {expected:label==="multiple"?"unknown":label,actual:r.label,baseline:r.baseline,valid:r.citations.every(c=>c.ids.every(id=>r.events.some(e=>e.id===id)))};});const c=rows.filter(x=>x.expected===x.actual).length,b=rows.filter(x=>x.expected===x.baseline).length,v=rows.filter(x=>x.valid).length;const result=$("results");result.replaceChildren(node("strong",c+" / "+rows.length+" correct"),node("p","Rule baseline: "+b+"/"+rows.length+" · Valid citation references: "+v+"/"+rows.length+" · Synthetic held-out seeds only."));};
$("theme").onclick=()=>{const theme=document.documentElement.dataset.theme==="dark"?"light":"dark";document.documentElement.dataset.theme=theme;try{localStorage.setItem("tracelens-theme",theme);}catch{}};
try{const saved=localStorage.getItem("tracelens-theme");if(["light","dark"].includes(saved))document.documentElement.dataset.theme=saved;}catch{}
function updateThemeButton(){const dark=document.documentElement.dataset.theme==="dark";$("theme").setAttribute("aria-pressed",String(dark));$("theme").innerHTML=dark?'<span aria-hidden="true">☀︎</span> Light':'<span aria-hidden="true">☾</span> Dark';}
$("theme").addEventListener("click",updateThemeButton);updateThemeButton();
run();
