"use strict";
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=n=>fs.readFileSync(path.join(__dirname,n));
const h=read('report.html').toString('utf8'),summary=JSON.parse(read('distribution_summary.json')),exact=JSON.parse(read('exact_moments.json'));
assert.equal(exact.model,'A-v2');assert.equal(exact.states,1636800);
const payload=h.match(/<script type="application\/octet-stream" id="policy-data">([^<]+)<\/script>/)[1],policy=read('policy.bin');
assert.deepEqual(Buffer.from(payload,'base64'),policy);assert.equal(policy.length,186*6*16*3*32);
assert.equal((h.match(/<svg xmlns=/g)||[]).length,4);
assert((h.match(/<math display=/g)||[]).length>=3);
for(const i of ['points','chests','laps'])assert(h.includes(summary[i].min_positive));
assert(!/<script[^>]+src=/.test(h));
assert(h.includes(exact.first.EB)&&h.includes(exact.first.EL));
const nodes=Object.fromEntries(['n','r','x','c','f','go','decision','policy-data'].map(k=>[k,{value:'',textContent:'',events:{},addEventListener(t,f){this.events[t]=f}}]));
const fill=(n,r,x,c,f)=>Object.assign(nodes.n,{value:String(n)})&&Object.assign(nodes.r,{value:String(r)})&&Object.assign(nodes.x,{value:String(x)})&&Object.assign(nodes.c,{value:String(c)})&&Object.assign(nodes.f,{value:String(f)});
fill(180,5,1,2,0);nodes['policy-data'].textContent=payload;
const document={getElementById:k=>nodes[k],querySelectorAll:()=>[]};
const js=h.match(/<script>\s*([\s\S]+)<\/script>/)[1];
vm.runInNewContext(js,{document,atob:x=>Buffer.from(x,'base64').toString('latin1')});
function check(n,r,x,c,f){
 fill(n,r,x,c,f);nodes.go.events.click();
 const m=n+r,d=(c-x+32)%32,a=policy[((((m*6+r)*16+(x-1)%16)*3+f)*32+d)];
 if(a===0)assert(nodes.decision.textContent.includes('普通骰'));
 else {
  const step=f===1?2*a:f===2?Math.ceil(a/2):a;
  assert(nodes.decision.textContent.includes('原点数 '+a)&&nodes.decision.textContent.includes('实际移动 '+step+' 格'));
 }
}
check(180,5,1,2,0);check(180,5,1,7,0);check(20,5,4,6,1);check(10,5,4,6,2);check(0,2,12,20,1);check(180,5,12,14,1);
fill(0,0,1,2,0);nodes.go.events.click();assert(nodes.decision.textContent.includes('游戏结束'));
fill(999,5,1,2,0);nodes.go.events.click();assert(nodes.decision.textContent.includes('合法整数'));
console.log('Offline report: 4 SVG charts, MathML, all tiny tails, byte-exact v2 policy, 8 query cases PASS.');

