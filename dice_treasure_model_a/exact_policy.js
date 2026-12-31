
"use strict";
const assert = require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const POLICY=Buffer.alloc(186*6*16*32,255);
const index=(m,r,x,d)=>(((m*6+r)*16+x)*32+d);
const Z=0n, DICE=6n;
const X=16, C=32, sz=7;
const BONUS=14;
const wheel=y=>y%8===3;
const zb=()=>Array(sz).fill(Z);
const mul=(v,k)=>v.map(x=>x*k);
const plus=(a,b)=>a.map((x,i)=>x+b[i]);
const minus=(a,b)=>a.map((x,i)=>x-b[i]);
function incB(v,q){
  return [v[0]+q,v[1]+2n*v[0]+q,v[2],v[3],v[4]+2n*v[0]+q,v[5],v[6]];
}
function incD(v,q,k){
  const a=k*q, b=k*a;
  return [v[0],v[1],v[2]+a,v[3]+2n*k*v[2]+b,v[4],v[5]+a,v[6]+2n*k*v[5]+b];
}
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
    let prev=Array.from({length:1},()=>Array.from({length:X},(_,y)=>({...blank(y),q:pow[y===BONUS?0:1]})));
    for (let y=0;y<X;y++) build(y,prev[0]);
    // For bonus moves with low remaining budgets, rows are built in a topological order.
    // Entry state uses the first matched optimum; the comparison policy uses the last.
    let ties=0,num=0, startActions=null;
    const pip=Array.from({length:7},(_,k)=>BigInt(k));
    for(let m=1;m<=M;m++){
      const cur=Array(Math.min(m,R)+1);
      for(let r=0;r<cur.length;r++){
        const rows=Array(X);cur[r]=rows;
        const onlyNorm=r===0, onlyRemote=r===m;
        function row(x){
          const notBonus=x!==BONUS;
          const q=pow[2*m+Number(notBonus)];
          const f=Array(C), on=Array(7), rn=Array(7), qSix=q/6n;
          for(let k=1;k<=6;k++){
            const y=(x+k)%X, bonus=y===BONUS;
            assert(!bonus||notBonus);
            if(!onlyRemote){
              const src=bonus?rows:prev[r], ix=bonus||!notBonus?0:1;
              on[k]={row:src[y],mul:pow[ix]};
            }
            if(!onlyNorm){
              const src=bonus?cur[r-1]:prev[r-1],ix=bonus||!notBonus?0:1;
              rn[k]={row:src[y],mul:pow[ix]*6n};
            }
          }
          const sel=new Array(7);
          if(m===M&&r===R&&x===0)startActions=[];
          for(let d=1;d<C;d++){
            let best=-1n, a0=-1, a1=-1;
            if(!onlyRemote){
              let v=Z;
              for(let k=1;k<=6;k++){
                const d2=(d-k+C)%C, o=on[k];
                v+=(d2===0?o.row.hit[k]:o.row.arr[d2])[0]*o.mul;
              }
              best=v;a0=a1=0;
            }
            if(!onlyNorm){
              for(let k=1;k<=6;k++){
                const d2=(d-k+C)%C, o=rn[k], f2=d2===0?o.row.hit[k]:o.row.arr[d2];
                const v=f2[0]*o.mul;
                sel[k]=f2;
                if(v>best){best=v;a0=a1=k;}
                else if(v===best) a1=k;
              }
            }
            num++; if(a0!==a1) ties++; POLICY[index(m,r,x,d)]=a0;
            if(m===M&&r===R&&x===0)startActions.push([a0,a1]);
            const v=[best,Z,Z,Z,Z,Z,Z];
            function withPolicy(a, offset){
              if(a===0){
                for(let k=1;k<=6;k++){
                  const d2=(d-k+C)%C, o=on[k], f2=d2===0?o.row.hit[k]:o.row.arr[d2], k1=pip[k];
                  // Each of the 6 elementary outcomes has unit q/6.
                  v[offset]+=f2[offset]*o.mul;
                  v[offset+1]+=f2[offset+1]*o.mul+k1*qSix;
                  v[offset+2]+=(f2[offset+2]+2n*k1*f2[offset+1])*o.mul+k1*k1*qSix;
                }
              } else {
                const o=rn[a], f2=sel[a], k1=pip[a];
                v[offset]=f2[offset]*o.mul;
                v[offset+1]=f2[offset+1]*o.mul+k1*q;
                v[offset+2]=(f2[offset+2]+2n*k1*f2[offset+1])*o.mul+k1*k1*q;
              }
            }
            withPolicy(a0,1); withPolicy(a1,4);
            f[d]=v;
          }
          return {q,f};
        }
        rows[BONUS]=row(BONUS);build(BONUS,rows);
        for(let x=0;x<X;x++)if(x!==BONUS)rows[x]=row(x);
        for(let x=0;x<X;x++)if(x!==BONUS)build(x,rows);
      }
      prev=cur;
    }
    const start=prev[R][0], meanS=sum(start.f);
    return {den:31n*start.q,numerators:meanS,num,ties,startActions};
  }
  return {audit,solve};
}
function dec(z,k){const s=z.toString().padStart(k+1,'0');return s.slice(0,-k)+'.'+s.slice(-k);}
function root(n) {
  if(n<2n)return n;
  let u=1n<<BigInt((n.toString(2).length+1)>>1);
  while(true){const v=(u+n/u)>>1n;if(v>=u)return u;u=v;}
}
function show(den,ns,which,k=15){
  const off=1+which*3,b=ns[0],b2=ns[off],d=ns[off+1],d2=ns[off+2];
  const sc=10n**BigInt(k);
  const frac=(a,b)=>dec((2n*a*sc+b)/(2n*b),k);
  function sd(s,den){
    assert(s>=0n, 'negative variance');
    const t=s*sc*sc;
    let j=root(t)/den;
    if(4n*t>=((2n*j+1n)*den)**2n)j++;
    return dec(j,k);
  }
  return {EB:frac(b,den),EB2:frac(b2,den),sdB:sd(b2*den-b*b,den),
          ED:frac(d,den),ED2:frac(d2,den),EL:frac(d,32n*den),
          EL2:frac(d2,1024n*den),sdL:sd(d2*den-d*d,32n*den)};
}
for(const n of [31]){
  const start=Date.now(),m=model(n);
  m.audit();
  const one=m.solve(1,1);
  assert(one.numerators[0]*31n*6n*BigInt(n)===(36n*BigInt(n)+1n)*one.den);
  const ord=m.solve(1,0);
  assert(ord.numerators[0]*31n*36n*BigInt(n)===(37n*BigInt(n)+1n)*ord.den);
  const full=m.solve(185,5);
  const result={collection:n,first:show(full.den,full.numerators,0),last:show(full.den,full.numerators,1),states:full.num,ties:full.ties,startActions:full.startActions,timeMs:Date.now()-start};
  fs.writeFileSync(path.join(__dirname,'policy.bin'),POLICY);
  fs.writeFileSync(path.join(__dirname,'exact_moments.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
}

