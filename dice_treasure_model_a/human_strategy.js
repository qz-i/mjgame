
"use strict";
const assert=(v)=>{if(!v)throw Error('assert');};
const Z=0, DICE=6;
const X=16, C=32, sz=3;
const fs=require('node:fs'),path=require('node:path');
const policy=fs.readFileSync(path.join(__dirname,'policy.bin'));
const BONUS=14;
const wheel=y=>y%8===3;
const zb=()=>Array(sz).fill(Z);
const mul=(v,k)=>v.map(x=>x*k);
const plus=(a,b)=>a.map((x,i)=>x+b[i]);
const minus=(a,b)=>a.map((x,i)=>x-b[i]);
function incB(v,q){return v.map(x=>x+q);}
function incD(v,q,k){return v;}
function blank(y){
  return {q:1, f:Array(32).fill(zb()), arr:Array(32).fill(zb()), hit:Array(7).fill(zb())};
}
function model(A0){
  const A=Number(A0), Q=6*30*A*A, Q6=6*Q, Qw=6*30*A;
  const sum=(f)=>f.slice(1).reduce(plus,zb());
  const exclusion=(s,f,k)=>A0===31?s:minus(s,f[32-k]);
  function build(y,rows){
    const row=rows[y], q=row.q, f=row.f, s=sum(f);
    const arr=Array(C),hit=Array(7);
    if(!wheel(y)){
      for(let d=1;d<C;d++) arr[d]=mul(f[d],Q);
      for(let k=1;k<=6;k++) hit[k]=mul(incB(exclusion(s,f,k),q*A),Q/A);
    } else {
      const nxt=rows[(y+1)%X];
      assert(nxt.q===q);
      const d1base=incB(exclusion(sum(nxt.f),nxt.f,1),q*A);
      const w=Array(C);
      for(let d=1;d<C;d++){
        const post=incD(d===1?d1base:mul(nxt.f[d-1],A),q*A,1);
        const v=plus(plus(mul(f[d],120*A),mul(post,30)),mul(minus(s,f[d]),A));
        w[d]=v;
        arr[d]=mul(v,A);
      }
      const sw=sum(w);
      for(let k=1;k<=6;k++) hit[k]=incB(exclusion(sw,w,k),q*Q);
    }
    row.arr=arr;
    row.hit=hit;
  }
  function audit() {
    const rows=Array.from({length:X},(_,y)=>({q:23, f:Array.from({length:C},(_,d)=>Array.from({length:sz},(_,i)=>Number(((y+11)*(d+5)*(i+31))%397)))}));
    function outcome(y,d,k) {
      const result=zb();let mass=0;
      const emit=(z,t,b,dist,den=1,num=1)=>{
        assert(t>=1 && t<32 && Q%den===0);
        let mult=Q/den*num, v=rows[z].f[t], reward=rows[z].q;
        mass+=mult;
        for(let j=0;j<b;j++)v=incB(v,reward);
        v=incD(v,reward,Number(dist));
        for(let i=0;i<sz;i++)result[i]+=mult*v[i];
      };
      function land(t,b,den){
        if(!wheel(y)){emit(y,t,b,0,den); return;}
        emit(y,t,b,0,den*6,4);
        for(let nt=1;nt<32;nt++) if(nt!==t)emit(y,nt,b,0,den*180);
        if(t===1) {
          for(let nt=1;nt<32;nt++) if(A0===31||nt!==31)emit((y+1)%X,nt,b+1,1,den*6*A);
        } else emit((y+1)%X,t-1,b,1,den*6);
      }
      if(d>0)land(d,0,1);
      else for(let t=1;t<32;t++)if(A0===31||t!==32-k)land(t,1,A);
      assert(mass===Q);
      return result;
    }
    for(let y=0;y<X;y++){
      build(y,rows);
      for(let d=1;d<C;d++) assert.deepEqual(rows[y].arr[d],outcome(y,d,1));
      for(let k=1;k<=6;k++) assert.deepEqual(rows[y].hit[k],outcome(y,0,k));
    }
  }


  function solve(M,R){
    let prev=[Array.from({length:X},(_,y)=>blank(y))];
    for(let y=0;y<X;y++)build(y,prev[0]);
    const picked=[];
    for(let m=1;m<=M;m++){
      const cur=Array(Math.min(m,R)+1);
      for(let r=0;r<cur.length;r++){
        const rows=Array(X);cur[r]=rows;
        const n=m-r;
        const ratio=n/Math.max(r,1);
        const ts=[[24,12,8,5,3],[30,15,10,6,3]].map(a=>1+a.filter(t=>ratio<t).length);
        function row(x){
          const f=Array(C),on=Array(7),rn=Array(7);
          for(let k=1;k<=6;k++){
            const y=(x+k)%X,bonus=y===BONUS;
            if(n)on[k]=(bonus?rows:prev[r])[y];
            if(r)rn[k]=(bonus?cur[r-1]:prev[r-1])[y];
          }
          for(let d=1;d<C;d++){
            const nv=zb(),rv=Array(sz).fill(-1),direct=zb(),fixed=zb();
            const forced=policy[(((m*6+r)*16+x)*32+d)];
            for(let k=1;k<=6;k++){
              const dd=(d-k+C)%C;
              if(n){
                const v=dd===0?on[k].hit[k]:on[k].arr[dd];
                for(let j=0;j<sz;j++)nv[j]+=v[j]/(6*Q);
              }
              if(r){
                const v=dd===0?rn[k].hit[k]:rn[k].arr[dd];
                for(let j=0;j<sz;j++){
                  const val=v[j]/Q;
                  if(val>rv[j])rv[j]=val;
                  if(k===d) direct[j]=val;
                  if(k===forced)fixed[j]=val;
                }
              }
            }
            const v=zb();
            v[0]=n&&r?Math.max(nv[0],rv[0]):n?nv[0]:rv[0];
            for(let j=1;j<sz;j++){
              let allowed=d<=ts[j-1];
              if(j===2){
                if(d===1&&ratio>=25&&(x%8===3||(ratio>=30&&x%8===1)))allowed=false;
                if(d===2&&ratio<=45&&((x+d)%16===14))allowed=true;
                if(d===1&&r===1&&n>=130&&(x+d)%16!==14)allowed=false;
              }
              v[j]=!n?fixed[j]:r&&allowed?direct[j]:nv[j];
            }
            f[d]=v;
          }
          return {q:1,f};
        }
        rows[BONUS]=row(BONUS);build(BONUS,rows);
        for(let x=0;x<X;x++)if(x!==BONUS)rows[x]=row(x);
        for(let x=0;x<X;x++)if(x!==BONUS)build(x,rows);
        if(n===180){picked.push({n,r,values:sum(rows[0].f).map(x=>x/31)});}
      }
      prev=cur;
    }
    return picked;
  }
  return {solve};
}
const t=Date.now(),res=model(31).solve(185,5);fs.writeFileSync(path.join(__dirname,'human_strategy_results.json'),JSON.stringify({ms:Date.now()-t,res},null,2));console.log(JSON.stringify(res[res.length-1]));

