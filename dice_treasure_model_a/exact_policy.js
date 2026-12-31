// Model A, v2: wheel may modify the NEXT dice movement.
"use strict";
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Z=0n,X=16,C=32,F=3,M=185,R=5,BONUS=14,sz=7;
const MODE=['normal','double','half'];
const A=31n,Q=6n*30n*A*A,Q6=6n*Q;
const idx=(m,r,x,f,d)=>((((m*6+r)*X+x)*F+f)*C+d);
const POLICY=Buffer.alloc((M+1)*6*X*F*C,255);
const wheel=x=>x%8===3;
const step=(f,k)=>f===1?2*k:f===2?Math.ceil(k/2):k;
const zb=()=>Array(sz).fill(Z), mul=(v,k)=>v.map(x=>x*k), plus=(a,b)=>a.map((x,i)=>x+b[i]),minus=(a,b)=>a.map((x,i)=>x-b[i]);
const sum=f=>f.slice(1).reduce(plus,zb());
function incB(v,q){return [v[0]+q,v[1]+2n*v[0]+q,v[2],v[3],v[4]+2n*v[0]+q,v[5],v[6]];}
function incD(v,q,k){const a=k*q,b=k*a;return [v[0],v[1],v[2]+a,v[3]+2n*k*v[2]+b,v[4],v[5]+a,v[6]+2n*k*v[5]+b];}
function blank(q){return {q,f:Array.from({length:F},()=>Array.from({length:C},zb))};}
function build(y,rows){
  const row=rows[y],q=row.q, f=row.f, base=f[0], s=sum(base);
  const arr=Array(C);
  // Dice modifier is consumed before arriving. A nonwheel landing leaves NORMAL.
  if(!wheel(y)){
    for(let d=1;d<C;d++)arr[d]=mul(base[d],Q);
    arr[0]=mul(incB(s,q*A),Q/A);
  } else {
    const nxt=rows[(y+1)%X]; assert(nxt.q===q);
    const d1base=incB(sum(nxt.f[0]),q*A);
    const w=Array(C);
    for(let d=1;d<C;d++){
      const post=incD(d===1?d1base:mul(nxt.f[0][d-1],A),q*A,1n);
      // 2/6 unchanged; 1/6 each double, half, refresh, advance.
      let v=plus(plus(mul(base[d],60n*A),mul(f[1][d],30n*A)),mul(f[2][d],30n*A));
      v=plus(plus(v,mul(post,30n)),mul(minus(s,base[d]),A));
      w[d]=v;
      arr[d]=mul(v,A);
    }
    arr[0]=incB(sum(w),q*Q); // collect and refresh before wheel
  }
  row.arr=arr;
}
// Independent explicit event enumeration; synthetic arbitrary continuation moments.
function audit(){
  const rows=Array.from({length:X},(_,y)=>({q:23n,f:Array.from({length:F},(_,f)=>Array.from({length:C},(_,d)=>Array.from({length:sz},(_,i)=>BigInt(((y+11)*(f+7)*(d+5)*(i+31))%397))))}));
  function outcome(y,d){
    const result=zb();let mass=0n;
    const emit=(z,t,f,b,dist,den=1n,num=1n)=>{
      assert(t>=1&&t<C&&Q%den===0n);let mult=Q/den*num,v=rows[z].f[f][t],unit=rows[z].q;
      mass+=mult;for(let i=0;i<b;i++)v=incB(v,unit);v=incD(v,unit,BigInt(dist));for(let i=0;i<sz;i++)result[i]+=mult*v[i];
    };
    function landed(t,b,den){
      if(!wheel(y)){emit(y,t,0,b,0,den);return;}
      emit(y,t,0,b,0,den*6n,2n);
      emit(y,t,1,b,0,den*6n);
      emit(y,t,2,b,0,den*6n);
      for(let nt=1;nt<C;nt++)if(nt!==t)emit(y,nt,0,b,0,den*180n);
      if(t===1)for(let nt=1;nt<C;nt++)emit((y+1)%X,nt,0,b+1,1,den*6n*A);
      else emit((y+1)%X,t-1,0,b,1,den*6n);
    }
    if(d!==0)landed(d,0,1n);else for(let t=1;t<C;t++)landed(t,1,A);
    assert(mass===Q);return result;
  }
  for(let y=0;y<X;y++){build(y,rows);for(let d=0;d<C;d++)assert.deepEqual(rows[y].arr[d],outcome(y,d));}
  assert.deepEqual(Array.from({length:6},(_,i)=>step(0,i+1)),[1,2,3,4,5,6]);
  assert.deepEqual(Array.from({length:6},(_,i)=>step(1,i+1)),[2,4,6,8,10,12]);
  assert.deepEqual(Array.from({length:6},(_,i)=>step(2,i+1)),[1,1,2,2,3,3]);
}
const dec=(a,b)=>Number(a*10000000000000n/b)/1e13;
function solve(maxM,maxR,savePolicy=false){
  const pow=[1n];for(let i=1;i<=2*maxM+1;i++)pow.push(Q6*pow[i-1]);
  let prev=[Array.from({length:X},(_,y)=>blank(pow[y===BONUS?0:1]))];
  for(let y=0;y<X;y++)build(y,prev[0]);
  let ties=0,num=0,startActions=[],diagnostics=[];
  const chosenN=new Set([180,120,100,60,40,30,20,10,5,1]);
  for(let m=1;m<=maxM;m++){
    const cur=Array(Math.min(m,maxR)+1);
    for(let r=0;r<cur.length;r++){
      const n=m-r,rows=Array(X);cur[r]=rows;
      const selected=savePolicy&&n>0&&r>0&&chosenN.has(n);
      const diag=selected?{n,r,position1:Array.from({length:F},()=>[]),remoteAny:Array.from({length:F},()=>Array(32).fill(0)),direct:Array.from({length:F},()=>Array(32).fill(0)),initialEB:[],offTarget:Array.from({length:F},()=>[])}:null;
      function row(x){
        const notBonus=x!==BONUS,rank=2*m+Number(notBonus),q=pow[rank],qSix=q/6n;
        const f=Array.from({length:F},()=>Array(C));
        for(let mode=0;mode<F;mode++){
          const on=Array(7),rn=Array(7),distance=Array(7);
          for(let k=1;k<=6;k++){
            const t=step(mode,k),y=(x+t)%X,bonus=y===BONUS;distance[k]=t;
            assert(!bonus||notBonus);
            const ix=bonus||!notBonus?0:1;
            if(n)on[k]={row:(bonus?rows:prev[r])[y],mul:pow[ix]};
            if(r)rn[k]={row:(bonus?cur[r-1]:prev[r-1])[y],mul:pow[ix]*6n};
          }
          const sel=Array(7),pips=distance.map(x=>x===undefined?0n:BigInt(x));
          const add1=pips.map(k=>k*qSix),add2=pips.map(k=>k*k*qSix);
          for(let d=1;d<C;d++){
            let best=-1n,a0=-1,a1=-1,normal=null,rb=-1n,ra=-1,hit=null,ha=-1;
            if(n){
              let v=Z;for(let k=1;k<=6;k++){const o=on[k];v+=o.row.arr[(d-distance[k]+C)%C][0]*o.mul;}
              best=v;normal=v;a0=a1=0;
            }
            if(r){
              for(let k=1;k<=6;k++){
                const o=rn[k],f2=o.row.arr[(d-distance[k]+C)%C],v=f2[0]*o.mul;sel[k]=f2;
                if(v>rb){rb=v;ra=k;}
                if(distance[k]===d&&(hit===null||v>hit)){hit=v;ha=k;}
                if(v>best){best=v;a0=a1=k;}else if(v===best)a1=k;
              }
            }
            num++;if(a0!==a1)ties++;
            if(savePolicy)POLICY[idx(m,r,x,mode,d)]=a0;
            if(m===maxM&&r===maxR&&x===0&&mode===0)startActions.push([a0,a1]);
            if(selected){
              if(a0>0){diag.remoteAny[mode][d]++;if(distance[a0]===d)diag.direct[mode][d]++;else if(diag.offTarget[mode].length<12)diag.offTarget[mode].push({x:x+1,d,a:a0});}
              if(x===0&&d<=13){diag.position1[mode].push({d,a:a0,last:a1,bestRemote:ra,hitRaw:ha,remoteAdv:dec(rb-normal,q),hitAdv:hit===null?null:dec(hit-normal,q),normal:dec(normal,q),hit:hit===null?null:dec(hit,q)});}
            }
            const v=[best,Z,Z,Z,Z,Z,Z];
            function moments(a,offset){
              if(a===0){
                for(let k=1;k<=6;k++){
                  const o=on[k],f2=o.row.arr[(d-distance[k]+C)%C],k1=pips[k];
                  v[offset]+=f2[offset]*o.mul;
                  v[offset+1]+=f2[offset+1]*o.mul+add1[k];
                  v[offset+2]+=(f2[offset+2]+2n*k1*f2[offset+1])*o.mul+add2[k];
                }
              }else{
                const o=rn[a],f2=sel[a],k1=pips[a];
                v[offset]=f2[offset]*o.mul;
                v[offset+1]=f2[offset+1]*o.mul+k1*q;
                v[offset+2]=(f2[offset+2]+2n*k1*f2[offset+1])*o.mul+k1*k1*q;
              }
            }
            moments(a0,1);moments(a1,4);f[mode][d]=v;
          }
        }
        return {q,f};
      }
      rows[BONUS]=row(BONUS);build(BONUS,rows);
      for(let x=0;x<X;x++)if(x!==BONUS)rows[x]=row(x);
      for(let x=0;x<X;x++)if(x!==BONUS)build(x,rows);
      if(diag){diag.initialEB=rows[0].f.map(v=>dec(sum(v)[0],31n*rows[0].q));diagnostics.push(diag);}
    }
    prev=cur;
    if(savePolicy&&m%20===0)console.log('Exact DP m='+m);
  }
  const start=prev[maxR][0],den=31n*start.q;
  return {den,numerators:sum(start.f[0]),allNumerators:start.f.map(sum),num,ties,startActions,diagnostics};
}
function fixed(z,k){const s=z.toString().padStart(k+1,'0');return s.slice(0,-k)+'.'+s.slice(-k);}
function sqrtint(n){if(n<2n)return n;let u=1n<<BigInt((n.toString(2).length+1)>>1);for(;;){const v=(u+n/u)>>1n;if(v>=u)return u;u=v;}}
function show(den,ns,which,k=15){
  const off=1+which*3,b=ns[0],b2=ns[off],d=ns[off+1],d2=ns[off+2],sc=10n**BigInt(k);
  const frac=(a,b)=>fixed((2n*a*sc+b)/(2n*b),k);
  function sd(s,den){assert(s>=0n);const t=s*sc*sc;let j=sqrtint(t)/den;if(4n*t>=((2n*j+1n)*den)**2n)j++;return fixed(j,k);}
  return {EB:frac(b,den),EB2:frac(b2,den),sdB:sd(b2*den-b*b,den),ED:frac(d,den),ED2:frac(d2,den),EL:frac(d,32n*den),EL2:frac(d2,1024n*den),sdL:sd(d2*den-d*d,32n*den)};
}
const startTime=Date.now();audit();
const one=solve(1,1),ord=solve(1,0);
assert(one.numerators[0]*31n*6n*A===(36n*A+1n)*one.den);
assert(ord.numerators[0]*31n*36n*A===(37n*A+1n)*ord.den);
// No wheel can be reached from the initial square with a doubled single ordinary die.
assert(ord.allNumerators[1][0]*31n===ord.den);
const full=solve(M,R,true);
const result={model:'A-v2',collection:31,modifiers:MODE,first:show(full.den,full.numerators,0),last:show(full.den,full.numerators,1),states:full.num,ties:full.ties,startActions:full.startActions,initialModeMeans:full.allNumerators.map(v=>show(full.den,v,0).EB),timeMs:Date.now()-startTime};
fs.writeFileSync(path.join(__dirname,'policy.bin'),POLICY);
fs.writeFileSync(path.join(__dirname,'exact_moments.json'),JSON.stringify(result,null,2));
fs.writeFileSync(path.join(__dirname,'strategy_diagnostics.json'),JSON.stringify({model:'A-v2',summaries:full.diagnostics},null,2));
console.log(JSON.stringify(result));
