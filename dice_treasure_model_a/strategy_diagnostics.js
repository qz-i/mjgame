
"use strict";
const assert=(v)=>{if(!v)throw Error('assert');};
const Z=0n, DICE=6n;
const X=16, C=32, sz=1;
const BONUS=14;
const wheel=y=>y%8===3;
const zb=()=>Array(sz).fill(Z);
const mul=(v,k)=>v.map(x=>x*k);
const plus=(a,b)=>a.map((x,i)=>x+b[i]);
const minus=(a,b)=>a.map((x,i)=>x-b[i]);
function incB(v,q){return [v[0]+q];}
function incD(v,q,k){return v;}
function blank(y){
  return {q:1n, f:Array(32).fill(zb()), arr:Array(32).fill(zb()), hit:Array(7).fill(zb())};
}
function model(A0){
  const A=BigInt(A0), Q=6n*30n*A*A, Q6=6n*Q, Qw=6n*30n*A;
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
        const post=incD(d===1?d1base:mul(nxt.f[d-1],A),q*A,1n);
        const v=plus(plus(mul(f[d],120n*A),mul(post,30n)),mul(minus(s,f[d]),A));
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
    const rows=Array.from({length:X},(_,y)=>({q:23n, f:Array.from({length:C},(_,d)=>Array.from({length:sz},(_,i)=>BigInt(((y+11)*(d+5)*(i+31))%397)))}));
    function outcome(y,d,k) {
      const result=zb();let mass=0n;
      const emit=(z,t,b,dist,den=1n,num=1n)=>{
        assert(t>=1 && t<32 && Q%den===0n);
        let mult=Q/den*num, v=rows[z].f[t], reward=rows[z].q;
        mass+=mult;
        for(let j=0;j<b;j++)v=incB(v,reward);
        v=incD(v,reward,BigInt(dist));
        for(let i=0;i<sz;i++)result[i]+=mult*v[i];
      };
      function land(t,b,den){
        if(!wheel(y)){emit(y,t,b,0,den); return;}
        emit(y,t,b,0,den*6n,4n);
        for(let nt=1;nt<32;nt++) if(nt!==t)emit(y,nt,b,0,den*180n);
        if(t===1) {
          for(let nt=1;nt<32;nt++) if(A0===31||nt!==31)emit((y+1)%X,nt,b+1,1,den*6n*A);
        } else emit((y+1)%X,t-1,b,1,den*6n);
      }
      if(d>0)land(d,0,1n);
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
    const pow=[1n];for(let i=1;i<=2*M+1;i++)pow.push(Q6*pow[i-1]);
    let prev=[Array.from({length:X},(_,y)=>({...blank(y),q:pow[y===BONUS?0:1]}))];
    for (let y=0;y<X;y++) build(y,prev[0]);
    const summaries=[];
    const samples=new Set([180,100,60,30,20,10,5,1]);
    const dec=(a,b)=>Number(a*10000000000000n/b)/1e13;
    for(let m=1;m<=M;m++){
      const cur=Array(Math.min(m,R)+1);
      for(let r=0;r<cur.length;r++){
        const rows=Array(X);cur[r]=rows;
        const n=m-r;
        const selected=r>0&&samples.has(n);
        const summary={n,r,remoteAny:Array(7).fill(0),direct:Array(7).fill(0),beyond6:0,offTarget:[],position1:[],initialEB:null};
        function row(x){
          const notBonus=x!==BONUS;
          const q=pow[2*m+Number(notBonus)];
          const f=Array(C), on=Array(7), rn=Array(7);
          for(let k=1;k<=6;k++){
            const y=(x+k)%X, bonus=y===BONUS;
            if(n){on[k]={row:(bonus?rows:prev[r])[y],mul:pow[bonus||!notBonus?0:1]};}
            if(r){rn[k]={row:(bonus?cur[r-1]:prev[r-1])[y],mul:pow[bonus||!notBonus?0:1]*6n};}
          }
          for(let d=1;d<C;d++){
            let best=-1n,a0=-1,a1=-1,normal=null,rb=-1n,ra=-1,rd=null;
            if(n){
              let v=Z;
              for(let k=1;k<=6;k++){
                const dd=(d-k+C)%C,o=on[k];
                v+=(dd===0?o.row.hit[k]:o.row.arr[dd])[0]*o.mul;
              }
              normal=v;best=v;a0=a1=0;
            }
            if(r){
              for(let k=1;k<=6;k++){
                const dd=(d-k+C)%C,o=rn[k];
                const v=(dd===0?o.row.hit[k]:o.row.arr[dd])[0]*o.mul;
                if(k===d)rd=v;
                if(v>rb){rb=v;ra=k;}
                if(v>best){best=v;a0=a1=k;}
                else if(v===best)a1=k;
              }
            }
            if(selected){
              if(a0>0) {
                if(d<=6) {summary.remoteAny[d]++;if(a0===d)summary.direct[d]++;}
                else summary.beyond6++;
                if(a0!==d&&summary.offTarget.length<8)summary.offTarget.push({x:x+1,d,a:a0});
              }
              if(x===0&&d<=6){
                const noRemote=prev[r-1][x].f[d][0]*pow[2];
                summary.position1.push({d,a:a0,last:a1,bestRemote:ra,remoteAdv:dec(rb-normal,q),hitAdv:dec(rd-normal,q),marginal:dec(best-noRemote,q),normal:dec(normal,q),hit:dec(rd,q)});
              }
            }
            f[d]=[best];
          }
          return {q,f};
        }
        rows[BONUS]=row(BONUS);build(BONUS,rows);
        for(let x=0;x<X;x++)if(x!==BONUS)rows[x]=row(x);
        for(let x=0;x<X;x++)if(x!==BONUS)build(x,rows);
        if(selected){
          summary.initialEB=dec(sum(rows[0].f)[0],31n*rows[0].q);
          summaries.push(summary);
        }
      }
      prev=cur;
    }
    return summaries;
  }
  return {solve};
}
const t=Date.now(), res=model(31).solve(185,5);
const fs=require('node:fs'),path=require('node:path');fs.writeFileSync(path.join(__dirname,'strategy_diagnostics.json'),JSON.stringify({milliseconds:Date.now()-t,summaries:res},null,2));console.log('Strategy diagnostics saved.');

