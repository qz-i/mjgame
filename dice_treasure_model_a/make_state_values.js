// Export numerical continuation values under the exact BigInt optimal action table.
// Model A v2. Action choice remains policy.bin, never the quantized table.
"use strict";
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const X=16,C=32,F=3,M=185,R=5,SCALE=1000000,BONUS=14,SIZE=(M+1)*6*X*F*C;
const dir=__dirname,policy=fs.readFileSync(path.join(dir,'policy.bin')),out=Buffer.alloc(SIZE*3);
assert.equal(policy.length,SIZE);
const exact=JSON.parse(fs.readFileSync(path.join(dir,'exact_moments.json'),'utf8'));
const idx=(m,r,x,f,d)=>((((m*6+r)*16+x)*3+f)*32+d);
const step=(f,k)=>f===1?2*k:f===2?Math.ceil(k/2):k;
const wheel=x=>x%8===3;
const blank=()=>({f:Array.from({length:F},()=>new Float64Array(C))});
let count=0,maxValue=0,maxPolicyGap=0,initial=0;
function build(y,rows){
 const row=rows[y],f=row.f,arr=new Float64Array(C);
 if(!wheel(y)){for(let d=1;d<C;d++)arr[d]=f[0][d];}
 else{
   const next=rows[(y+1)%X].f[0];let base=0,nextSum=0;
   for(let d=1;d<C;d++){base+=f[0][d];nextSum+=next[d];}
   for(let d=1;d<C;d++){
     const forward=d===1?1+nextSum/31:next[d-1];
     arr[d]=(2*f[0][d]+f[1][d]+f[2][d]+forward+(base-f[0][d])/30)/6;
   }
 }
 let s=0;for(let d=1;d<C;d++)s+=arr[d];arr[0]=1+s/31;
 row.arr=arr;
}
let prev=[Array.from({length:X},blank)];for(let x=0;x<X;x++)build(x,prev[0]);
for(let m=1;m<=M;m++){
 const cur=Array(Math.min(R,m)+1);
 for(let r=0;r<cur.length;r++){
  const n=m-r,rows=Array(X);cur[r]=rows;
  function row(x){
    const f=Array.from({length:F},()=>new Float64Array(C));
    for(let mode=0;mode<F;mode++){
      const on=Array(7),rn=Array(7),ds=Array(7);
      for(let k=1;k<=6;k++){
        const t=step(mode,k),y=(x+t)%X,bonus=y===BONUS;ds[k]=t;
        if(n)on[k]=(bonus?rows:prev[r])[y].arr;
        if(r)rn[k]=(bonus?cur[r-1]:prev[r-1])[y].arr;
      }
      for(let d=1;d<C;d++){
        const ix=idx(m,r,x,mode,d),a=policy[ix];
        assert(a<=6&&(a===0?n>0:r>0));
        let nv=0,rv=-1;
        if(n)for(let k=1;k<=6;k++)nv+=on[k][(d-ds[k]+C)%C]/6;
        if(r)for(let k=1;k<=6;k++)rv=Math.max(rv,rn[k][(d-ds[k]+C)%C]);
        const v=a===0?nv:rn[a][(d-ds[a]+C)%C];
        maxPolicyGap=Math.max(maxPolicyGap,Math.max(n?nv:-1,rv)-v);
        f[mode][d]=v;count++;maxValue=Math.max(maxValue,v);
        const scaled=Math.round(v*SCALE);assert(scaled>=0&&scaled<=0xffffff);out.writeUIntLE(scaled,ix*3,3);
      }
    }
    return {f};
  }
  rows[BONUS]=row(BONUS);build(BONUS,rows);
  for(let x=0;x<X;x++)if(x!==BONUS)rows[x]=row(x);
  for(let x=0;x<X;x++)if(x!==BONUS)build(x,rows);
  if(m===185&&r===5)for(let d=1;d<C;d++)initial+=rows[0].f[0][d]/31;
 }
 prev=cur;
}
assert.equal(count,1636800);assert(Math.abs(initial-Number(exact.first.EB))<2e-12);assert(maxPolicyGap<2e-12);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
// Reversible second-order prediction along remaining total dice, ZigZag LEB128.
const stride=6*16*3*32,packed=Buffer.alloc(count*4);let cursor=0;
const get=i=>out.readUIntLE(i*3,3);
for(let m=1;m<=M;m++)for(let r=0;r<=Math.min(R,m);r++)for(let x=0;x<X;x++)for(let f=0;f<F;f++)for(let d=1;d<C;d++){
  const i=idx(m,r,x,f,d),pred=m>=r+2?2*get(i-stride)-get(i-2*stride):m>=r+1?get(i-stride):0;
  const delta=get(i)-pred;let z=delta>=0?2*delta:-2*delta-1;
  while(z>=128){packed[cursor++]=(z&127)|128;z=Math.floor(z/128);}packed[cursor++]=z;
}
const encoded=packed.subarray(0,cursor);
const meta={model:'A-v2',entries:SIZE,states:count,scale:SCALE,format:'delta2-zigzag-leb128-v1',encodedLength:encoded.length,rawBytes:out.length,maxValue,maxPolicyGap,initialEB:initial,policySha256:sha(policy),valueSha256:sha(out),encodedSha256:sha(encoded),quantizationAbsoluteError:0.5/SCALE};
fs.writeFileSync(path.join(dir,'state_values.bin'),encoded);
fs.writeFileSync(path.join(dir,'state_values.json'),JSON.stringify(meta,null,2));
console.log(JSON.stringify({...meta,bytes:encoded.length}));
