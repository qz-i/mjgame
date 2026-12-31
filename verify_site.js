"use strict";
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const root=__dirname,M=require(path.join(root,'assets','model.js')),dir=path.join(root,'dice_treasure_model_a');
const read=n=>fs.readFileSync(path.join(dir,n)),json=n=>JSON.parse(read(n));
const policy=new Uint8Array(read('policy.bin')),buf=read('state_values.bin'),view=M.decodeValues(buf),meta=json('state_values.json');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(policy.length,M.SIZE);assert.equal(buf.length,meta.encodedLength);assert.equal(view.byteLength,M.SIZE*3);assert.equal(meta.scale,M.SCALE);assert.equal(meta.policySha256,hash(policy));assert.equal(meta.encodedSha256,hash(buf));assert.equal(meta.valueSha256,hash(Buffer.from(view.buffer)));
let worst=0,decisionGap=0,count=0;
function check(s){
 const a=M.evaluate(policy,view,s);if(!a.actions.length){assert.equal(a.value,0);return;}
 const chosen=a.actions.find(x=>x.action===a.action).value,best=Math.max(...a.actions.map(x=>x.value));
 worst=Math.max(worst,Math.abs(chosen-a.value));decisionGap=Math.max(decisionGap,best-chosen);count++;
 assert(Math.abs(chosen-a.value)<1.1e-6);assert(best-chosen<1.1e-6);
}
for(const f of [0,1,2])for(let d=1;d<=31;d++)check(M.state(1,1+d,180,5,f));
let seed=20261231;const rnd=n=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%n;};
for(let j=0;j<1500;j++){
 const r=rnd(6),n=rnd(186-r),x=rnd(32)+1,d=rnd(31)+1,f=rnd(3),c=(x-1+d)%32+1;
 check(M.state(x,c,n,r,f));
}
const diag=json('strategy_diagnostics.json').summaries.find(x=>x.n===180&&x.r===5);
for(let f=0;f<3;f++)for(const row of diag.position1[f]){
 const s=M.state(1,1+row.d,180,5,f);
 assert(Math.abs(M.actionValue(view,s,0)-row.normal)<5.1e-7);
 if(row.hit!==null)assert(Math.abs(M.actionValue(view,s,row.hitRaw)-row.hit)<5.1e-7);
}
const exact=json('exact_moments.json');let initial=0;
for(let d=1;d<=31;d++)initial+=M.evaluate(policy,view,M.state(1,d+1,180,5,0)).value/31;
assert(Math.abs(initial-Number(exact.first.EB))<5e-7);
assert.equal(M.unitValue(10,'dust',true),160);assert.equal(M.unitValue(10,'pulls',true),3.2);assert.equal(M.unitValue(10,'points',true),32);assert.equal(M.unitValue(10,'pulls',false),1);
const p=M.binomial(12,1/7,1);assert(Math.abs(Math.exp(p.logNone)-(6/7)**12)<1e-15);assert(Math.abs(Math.exp(p.logExactly)-12/7*(6/7)**11)<1e-14);
assert.equal(M.binomial(0,1,0).logNone,0);assert.equal(M.binomial(20,1,20).logExactly,0);assert.equal(M.binomial(20,0,1).logExactly,-Infinity);
assert(M.percentLog10(M.log10Probability('4.487781880693028948e-1080')).includes('10^-1078'));
assert.throws(()=>M.state(1,1,5,1,0));assert.throws(()=>M.binomial(12,2,1));
const context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'assets','site-data.js'),'utf8'),context);
const D=context.window.STAR_DATA;
assert.equal(D.model,'A-v2');assert.equal(D.chests.length,371);assert.equal(D.points.length,1851);assert.equal(D.laps.length,1480);
assert.equal(D.strategy.onlyOrdinary.toFixed(6),'7.048450');assert.equal(D.strategy.values[9].toFixed(6),'11.952664');
const e=Number(D.summary.points.mean),sd=Number(D.summary.points.sd);
assert.equal(M.unitValue(e,'pulls',true).toFixed(3),'3.225');assert.equal(M.unitValue(e,'dust').toFixed(4),'51.2440');assert.equal(M.unitValue(sd,'dust').toFixed(4),'31.7871');
console.log('PASS: '+count+' decision samples, independent action kernel vs BigInt diagnostics, quantized optimum, SHA256, units, purple probabilities, chart data and extreme tails.');
console.log({worstSelectedValueError:worst,maxSelectedActionGap:decisionGap,initial});
