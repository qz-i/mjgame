// Nonnegative numerical DP comparing human-readable strategies under corrected Model A.
"use strict";
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const X=16,C=32,F=3,M=185,R=5,BONUS=14;
const policy=fs.readFileSync(path.join(__dirname,'policy.bin'));
const idx=(m,r,x,f,d)=>((((m*6+r)*X+x)*F+f)*C+d);
const step=(f,k)=>f===1?2*k:f===2?Math.ceil(k/2):k;
const hit=(f,d)=>f===0&&d<=6?d:f===1&&d%2===0&&d<=12?d/2:f===2&&d<=3?2*d-1:0;
const tier=(ratio,cut)=>1+cut.filter(t=>ratio<t).length;
const half=rho=>rho>=8?0:rho>=5?1:rho>=3?2:3;
const modesThreshold=(rho,f)=>f===0?tier(rho,[24,12,8,5,3]):f===1?(rho>=20?0:tier(rho,[24,12,8,5,3])):half(rho);
function simple(n,r,x,f,d){
 const k=hit(f,d);if(!k)return 0;
 const j=f===1?d/2:d;
 return j<=modesThreshold(n/r,f)?k:0;
}
function refined(n,r,x,f,d,variant=0){
 const k=hit(f,d);if(!k)return 0;
 const rho=n/r, eta=n/(r+1.5),pos=x+1,j=f===1?d/2:d;
 if(f===2) return j<=half(rho)?k:0;
 if(f===1){
   const cuts=variant===1?[14,10,7,4.7,3.3,2.4]:[15,11,8,5.4,3.7,2.6];
   const t=cuts.filter(z=>eta<z).length;
   return j<=t?k:0;
 }
 const t=tier(eta,variant===1?[14,8.5,5.5,3.6,2.1]:[15,8.6,5.6,3.8,2.2]);
 let allowed=d<=t;
 if(d===1){
    if(eta>=40)allowed=[1,8,9,14,16].includes(pos);
    else if(eta>=20)allowed=[1,3,6,7,8,9,11,14,15,16].includes(pos);
    else if(eta>=12&&[4,12].includes(pos))allowed=false;
 }
 if(d===2){
    if(eta>=30)allowed=false;
    else if(eta>=20)allowed=[7,8,13,15].includes(pos);
    else if(eta>=13)allowed=[2,5,6,7,8,10,13,15,16].includes(pos);
    else if(eta>=8&&[3,11].includes(pos))allowed=false;
 }
 return allowed?k:0;
}
const labels=['exact','fixed-1','fixed-2','fixed-3','fixed-4','fixed-5','fixed-6','simple','refined-A','refined-B','normal-refined-special-exact'];
const N=labels.length,zero=()=>new Float64Array(N);
function action(j,n,r,x,f,d,a){
 if(j===0||n===0)return a;if(r===0)return 0;
 if(j>=1&&j<=6){const k=hit(f,d);return k&&(f===1?d/2:d)<=j?k:0;}
 if(j===7)return simple(n,r,x,f,d);
 if(j===8||j===9)return refined(n,r,x,f,d,j-8);
 return f===0?refined(n,r,x,f,d,0):a;
}
function blank(){return {f:Array.from({length:F},()=>Array.from({length:C},zero))};}
function build(y,rows){
 const row=rows[y],f=row.f,arr=Array.from({length:C},zero),base=zero();
 for(let d=1;d<C;d++)for(let j=0;j<N;j++)base[j]+=f[0][d][j];
 if(!([3,11].includes(y))){
   for(let d=1;d<C;d++)arr[d]=f[0][d];
 }else{
   const next=rows[(y+1)%X].f[0],sumNext=zero();
   for(let d=1;d<C;d++)for(let j=0;j<N;j++)sumNext[j]+=next[d][j];
   for(let d=1;d<C;d++){
      for(let j=0;j<N;j++){
         const forward=d===1?1+sumNext[j]/31:next[d-1][j];
         arr[d][j]=(2*f[0][d][j]+f[1][d][j]+f[2][d][j]+forward+(base[j]-f[0][d][j])/30)/6;
      }
   }
 }
 for(let j=0;j<N;j++){let s=0;for(let d=1;d<C;d++)s+=arr[d][j];arr[0][j]=1+s/31;}
 row.arr=arr;
}
let prev=[Array.from({length:X},blank)];for(let x=0;x<X;x++)build(x,prev[0]);
const samples=[];
for(let m=1;m<=M;m++){
 const cur=Array(Math.min(R,m)+1);
 for(let r=0;r<cur.length;r++){
  const n=m-r,rows=Array(X);cur[r]=rows;
  function row(x){
   const f=Array.from({length:F},()=>Array.from({length:C},zero));
   for(let mode=0;mode<F;mode++){
    const on=Array(7),rn=Array(7),ds=Array(7);
    for(let k=1;k<=6;k++){
      const t=step(mode,k),y=(x+t)%X,bonus=y===BONUS;ds[k]=t;
      if(n)on[k]=(bonus?rows:prev[r])[y].arr;
      if(r)rn[k]=(bonus?cur[r-1]:prev[r-1])[y].arr;
    }
    for(let d=1;d<C;d++){
      const a=policy[idx(m,r,x,mode,d)],v=f[mode][d];
      const nv=zero();
      if(n)for(let k=1;k<=6;k++){
        const w=on[k][(d-ds[k]+C)%C];
        for(let j=0;j<N;j++)nv[j]+=w[j]/6;
      }
      for(let j=0;j<N;j++){
        const k=j===0||n===0?a:r===0?0:action(j,n,r,x,mode,d,a);
        assert(k>=0&&k<=6);
        v[j]=k===0?nv[j]:rn[k][(d-ds[k]+C)%C][j];
      }
    }
   }
   return {f};
  }
  rows[BONUS]=row(BONUS);build(BONUS,rows);
  for(let x=0;x<X;x++)if(x!==BONUS)rows[x]=row(x);
  for(let x=0;x<X;x++)if(x!==BONUS)build(x,rows);
  if(n===180){
   const values=zero();for(let d=1;d<C;d++)for(let j=0;j<N;j++)values[j]+=rows[0].f[0][d][j]/31;
   samples.push({n,r,values:Array.from(values)});
  }
 }
 prev=cur;
 if(m%40===0)console.log('Compare m='+m);
}
const exact=JSON.parse(fs.readFileSync(path.join(__dirname,'exact_moments.json'),'utf8')).first;
assert(Math.abs(samples.at(-1).values[0]-Number(exact.EB))<2e-12);
const result={model:'A-v2',labels,res:samples};
fs.writeFileSync(path.join(__dirname,'strategy_results.json'),JSON.stringify(result,null,2));
for(const file of ['threshold_results.json','adaptive_results.json','human_strategy_results.json'])fs.writeFileSync(path.join(__dirname,file),JSON.stringify(result,null,2));
console.log(JSON.stringify(samples.at(-1)));
