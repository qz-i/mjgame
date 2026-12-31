/* Model A v2 public calculator; functions shared by browser and test harness. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.StarModel=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const M=185,R=5,X=16,F=3,C=32,SIZE=(M+1)*6*X*F*C,SCALE=1e6;
const idx=(m,r,x,f,d)=>((((m*6+r)*X+x)*F+f)*C+d);
const step=(f,k)=>f===1?2*k:f===2?Math.ceil(k/2):k;
const modeName=['正常','加倍','减半（向上取整）'];
const reward=x=>x%16===14,wheel=x=>x%8===3;
function state(player,chest,n,r,f){
 const values=[player,chest,n,r,f];
 if(!values.every(Number.isInteger)||player<1||player>32||chest<1||chest>32||player===chest||n<0||r<0||r>5||n+r>185||f<0||f>2)throw new Error('请输入合法整数：玩家与宝箱均在1～32且不同，普通骰≥0、遥控骰0～5，骰子总数≤185。');
 return {player,chest,n,r,f,x:(player-1)%16,d:(chest-player+32)%32};
}
function decodeValues(encoded){
 const source=encoded instanceof Uint8Array?encoded:new Uint8Array(encoded);
 const raw=new Uint8Array(SIZE*3),stride=6*16*3*32;let pos=0,count=0;
 const get=i=>{const j=i*3;return raw[j]+256*raw[j+1]+65536*raw[j+2];};
 for(let m=1;m<=M;m++)for(let r=0;r<=Math.min(R,m);r++)for(let x=0;x<X;x++)for(let f=0;f<F;f++)for(let d=1;d<C;d++){
   const i=idx(m,r,x,f,d),pred=m>=r+2?2*get(i-stride)-get(i-2*stride):m>=r+1?get(i-stride):0;
   let z=0,mul=1,octets=0,c;
   do{if(pos>=source.length||octets++>=5)throw Error('价值表编码损坏。');c=source[pos++];z+=(c&127)*mul;mul*=128;}while(c&128);
   const delta=z%2?-(z+1)/2:z/2,v=pred+delta;
   if(!Number.isInteger(v)||v<0||v>0xffffff)throw Error('价值表数值损坏。');
   const j=i*3;raw[j]=v&255;raw[j+1]=(v>>>8)&255;raw[j+2]=(v>>>16)&255;count++;
 }
 if(pos!==source.length||count!==1636800)throw Error('价值表编码长度无效。');
 return new DataView(raw.buffer);
}
function value(view,n,r,x,f,d){
 if(n+r===0)return 0;
 const i=idx(n+r,r,x%16,f,d)*3;return (view.getUint16(i,true)+65536*view.getUint8(i+2))/SCALE;
}
function recommendation(policy,s){
 if(s.n+s.r===0)return {action:null,text:'骰子已用完，巡礼结束。',actual:0};
 if(policy.length!==SIZE)throw Error('策略数据长度无效。');
 const a=policy[idx(s.n+s.r,s.r,s.x,s.f,s.d)];
 if(a>6||(a===0&&!s.n)||(a>0&&!s.r))throw Error('当前状态无合法策略记录。');
 if(a===0)return {action:a,text:'使用普通骰',actual:null};
 return {action:a,text:'使用遥控骰',actual:step(s.f,a),landing:(s.player-1+step(s.f,a))%32+1};
}
// Direct, explicit conditional event kernel. Value table represents continuation under strict policy.
function actionValue(view,s,a){
 if(a===0&&s.n===0||a>0&&s.r===0||a<0||a>6)throw Error('不合法的动作');
 function dice(k){
   const z=step(s.f,k),y=(s.x+z)%16,d=(s.d-z+C)%C;
   const n=s.n-(a===0?1:0)+(reward(y)?1:0),r=s.r-(a?1:0);
   const V=(x,f,b)=>value(view,n,r,x,f,b);
   function avg(x,f,exclude=0){let t=0,count=0;for(let b=1;b<C;b++)if(b!==exclude){t+=V(x,f,b);count++;}return t/count;}
   function after(b){
     if(!wheel(y))return V(y,0,b);
     const y1=(y+1)%16,forward=b===1?1+avg(y1,0):V(y1,0,b-1);
     return (2*V(y,0,b)+V(y,1,b)+V(y,2,b)+avg(y,0,b)+forward)/6;
   }
   if(d!==0)return after(d);
   let total=0;for(let b=1;b<C;b++)total+=after(b);return 1+total/31;
 }
 if(a>0)return dice(a);
 let total=0;for(let k=1;k<=6;k++)total+=dice(k);return total/6;
}
function evaluate(policy,view,s){
 const rec=recommendation(policy,s);
 if(view.byteLength!==SIZE*3)throw Error('价值表数据长度无效。');
 if(rec.action===null)return {value:0,actions:[],...rec};
 const v=value(view,s.n,s.r,s.x,s.f,s.d),acts=[];
 if(s.n)acts.push(0);if(s.r)for(let k=1;k<=6;k++)acts.push(k);
 const rows=acts.map(a=>({action:a,value:actionValue(view,s,a),actual:a===0?null:step(s.f,a)}));
 const chosen=rows.find(r=>r.action===rec.action).value;
 return {...rec,value:v,actions:rows.map(r=>({...r,gap:Math.max(0,chosen-r.value),tie:Math.abs(chosen-r.value)<1.1e-6}))};
}
const DUST_PER_POINT=5,DUST_PER_PULL=50,FIXED_DUST=110,EXPECTED_POINT_PER_CHEST=6/7;
function rewards(b){const points=b*EXPECTED_POINT_PER_CHEST;return {points,dust:points*DUST_PER_POINT,pulls:points*DUST_PER_POINT/DUST_PER_PULL};}
function unitValue(points,unit,fixed=false){
 const dust=points*DUST_PER_POINT+(fixed?FIXED_DUST:0);
 if(unit==='points')return dust/DUST_PER_POINT;
 if(unit==='dust')return dust;
 if(unit==='pulls')return dust/DUST_PER_PULL;
 throw Error('无效单位');
}
function binomial(n,p,k){
 if(!Number.isInteger(n)||n<0||n>10000||!Number.isFinite(p)||p<0||p>1||!Number.isInteger(k)||k<0||k>n)throw Error('宝箱数须为0～10000整数，概率须为0～100%，指定数量须为0至宝箱数之间的整数。');
 let logNone=n===0||p===0?0:p===1?-Infinity:n*Math.log1p(-p);
 let logAtLeast=logNone===0?-Infinity:logNone===-Infinity?0:Math.log(-Math.expm1(logNone));
 let logExactly;
 if(p===0||p===1||n===0){const target=p===1?n:0;logExactly=k===target?0:-Infinity;}
 else{
   let logChoose=0;const l=Math.min(k,n-k);
   for(let i=1;i<=l;i++)logChoose+=Math.log(n-l+i)-Math.log(i);
   logExactly=Math.min(0,logChoose+k*Math.log(p)+(n-k)*Math.log1p(-p));
 }
 return {logNone,logAtLeast,logExactly,mean:n*p};
}
function log10Probability(s){
 if(!s||s==='0')return -Infinity;const [a,b='0']=String(s).toLowerCase().split('e');
 if(Number(a)<=0)return -Infinity;return Math.log10(Number(a))+Number(b);
}
function sumLog10(rows){
 let max=-Infinity;for(const p of rows)max=Math.max(max,log10Probability(p));if(max===-Infinity)return max;
 let sum=0;for(const p of rows){const l=log10Probability(p);if(Number.isFinite(l))sum+=10**(l-max);}
 return Math.min(0,max+Math.log10(sum));
}
function percentLog10(l,digits=4){
 if(l===-Infinity)return '0%';if(!Number.isFinite(l))return '—';
 const v=l+2;
 if(v>=-digits)return (10**v).toFixed(digits)+'%';
 const e=Math.floor(v),mantissa=10**(v-e);return mantissa.toFixed(6)+' × 10^'+e+'%';
}
return {SIZE,SCALE,idx,step,modeName,state,decodeValues,value,recommendation,actionValue,evaluate,rewards,unitValue,binomial,log10Probability,sumLog10,percentLog10,DUST_PER_POINT,DUST_PER_PULL,FIXED_DUST,EXPECTED_POINT_PER_CHEST};
});
