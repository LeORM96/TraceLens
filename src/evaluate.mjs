import {testSet} from "./fixtures.mjs";
import {analyze, ruleBaseline} from "./engine.mjs";
export function evaluate(){
  const rows=testSet().map(({label,events})=>{const r=analyze(events);const expected=label==="multiple"?"unknown":label; return {label,expected,predicted:r.label,baseline:ruleBaseline(events),validCitations:r.citations.every(c=>c.ids.every(id=>r.events.some(e=>e.id===id))),cited:r.citations.length>0};});
  const count=p=>rows.filter(p).length;
  return {total:rows.length,correct:count(x=>x.expected===x.predicted),baselineCorrect:count(x=>x.expected===x.baseline),citationValidity:count(x=>x.validCitations),abstained:count(x=>x.predicted==="unknown"),byCase:Object.fromEntries([...new Set(rows.map(r=>r.label))].map(label=>[label,{total:count(r=>r.label===label),correct:count(r=>r.label===label&&r.expected===r.predicted)}]))};
}
if(process.argv[1]?.endsWith("evaluate.mjs"))console.log(JSON.stringify(evaluate(),null,2));
