
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=n=>fs.readFileSync(path.join(__dirname,n));
const h=read('report.html').toString('utf8');
const payload=h.match(/<script type="application\/octet-stream" id="policy-data">([^<]+)<\/script>/)[1];
assert.deepEqual(Buffer.from(payload,'base64'),read('policy.bin'));
assert.equal((h.match(/<svg xmlns=/g)||[]).length,4);
assert.equal((h.match(/<math display=/g)||[]).length,2);
assert(h.includes('4.832339805224401827e-1081'));
assert(h.includes('1.472982594165140000e-148'));
assert(!/<script[^>]+src=/.test(h));
const nodes=Object.fromEntries(['n','r','x','c','go','decision','policy-data'].map(k=>[k,{value:'',textContent:'',events:{},addEventListener(t,f){this.events[t]=f}}]));
nodes.n.value='180';nodes.r.value='5';nodes.x.value='1';nodes.c.value='2';nodes['policy-data'].textContent=payload;
const document={getElementById:k=>nodes[k],querySelectorAll:()=>[]};
const js=h.match(/<script>\s*([\s\S]+)<\/script>/)[1];
vm.runInNewContext(js,{document,atob: x=>Buffer.from(x,'base64').toString('latin1')});
assert(nodes.decision.textContent.includes('指定 1 点'));
nodes.c.value='7';nodes.go.events.click();assert(nodes.decision.textContent.includes('普通骰'));
nodes.x.value='13';nodes.c.value='15';nodes.go.events.click();assert(nodes.decision.textContent.includes('指定 2 点'));
nodes.n.value='0';nodes.r.value='0';nodes.go.events.click();assert(nodes.decision.textContent.includes('游戏结束'));
nodes.n.value='999';nodes.go.events.click();assert(nodes.decision.textContent.includes('合法整数'));
console.log('Offline report: charts, formulas, tiny tails, byte-exact policy payload, and 5 query scenarios PASS.');

