/* 圣星巡礼 interactive homepage. All data and computations use Model A v2. */
(() => {
'use strict';
const M=window.StarModel,D=window.STAR_DATA;
if(!M||!D||D.model!=='A-v2')return;
const $=id=>document.getElementById(id);
const SVG='http://www.w3.org/2000/svg';
function svg(tag,attrs={},text){const e=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;}
const format=(v,n=4)=>Number(v).toFixed(n);
const unitLabel={points:'积分',dust:'尘',pulls:'抽'};
const root='dice_treasure_model_a/';
function text(id,v){$(id).textContent=v;}
function number(id){const v=$(id).value.trim();return v===''?NaN:Number(v);}
function renderHero(){
 const g=$('hero-ring');for(let i=0;i<32;i++){
  const theta=2*Math.PI*i/32-Math.PI/2,x=210+163*Math.cos(theta),y=210+163*Math.sin(theta);
  const wheel=[3,11,19,27].includes(i),reward=[14,30].includes(i);
  g.append(svg('circle',{cx:x,cy:y,r:wheel||reward?7.8:4.3,fill:wheel?'#eaca86':reward?'#82c7b3':'#9eacb1',stroke:wheel||reward?'#f7e9cb':'none','stroke-width':1.3}));
  if(wheel||reward||i===0){const r=181;g.append(svg('text',{x:210+r*Math.cos(theta),y:210+r*Math.sin(theta)+4,'text-anchor':'middle',fill:'#f6e9cb','font-size':10},String(i+1)));}
 }
}
renderHero();
// Holiday summary values are derived from the verified distribution.
const s=Number(D.summary.points.mean),sd=Number(D.summary.points.sd),eb=Number(D.exact.EB);
const summaries=[(M.FIXED_DUST/M.DUST_PER_PULL).toFixed(2),(M.unitValue(s,'pulls')).toFixed(3),(M.unitValue(s,'pulls',true)).toFixed(3),eb.toFixed(3)];
document.querySelectorAll('.metric strong').forEach((el,i)=>{const small=el.querySelector('small');el.replaceChildren(document.createTextNode(summaries[i]+' '),small);});
const compact=[eb,Number(D.exact.sdB),s*M.DUST_PER_POINT,sd*M.DUST_PER_POINT,Number(D.exact.EL)];
document.querySelectorAll('.compact-metrics strong').forEach((el,i)=>{const small=el.querySelector('small');el.replaceChildren(document.createTextNode(compact[i].toFixed(4)),small);});

// Optional point-and-click board, synchronized with the numerical inputs.
const board=$('board'),tiles=[];
for(let i=0;i<32;i++){
 const edge=Math.floor(i/8),t=i%8,[row,col]=[[1,1+t],[1+t,9],[9,9-t],[9-t,1]][edge],cell=document.createElement('button');
 const type=[3,11,19,27].includes(i)?'wheel':[14,30].includes(i)?'reward':'';
 cell.type='button';cell.className='board-cell '+type;cell.style.setProperty('--row',row);cell.style.setProperty('--col',col);cell.textContent=String(i+1);
 cell.dataset.position=String(i+1);cell.dataset.type=type;
 cell.addEventListener('click',()=>{
   const field=document.querySelector('input[name="board-target"]:checked').value;
   $(field).value=String(i+1);updateBoard();
 });
 board.append(cell);tiles.push(cell);
}
function updateBoard(){
 const p=number('player'),c=number('chest');
 for(const b of tiles){
  const v=Number(b.dataset.position),type=b.dataset.type;
  b.classList.toggle('player',v===p);b.classList.toggle('chest',v===c);
  const state=(v===p?' 玩家':'')+(v===c?' 宝箱':'');
  b.setAttribute('aria-label','第'+v+'格'+(type==='wheel'?' 转盘':type==='reward'?' 补骰':'')+state);
  b.setAttribute('aria-pressed',String(v===p||v===c));
 }
 text('board-distance',Number.isInteger(p)&&Number.isInteger(c)&&p>=1&&p<=32&&c>=1&&c<=32?'相距 '+((c-p+32)%32)+' 格':'请填写有效位置');
}
for(const k of ['player','chest'])$(k).addEventListener('input',updateBoard);
updateBoard();

// Lazy same-origin fetch: exact actions first, continuation values second.
let policyPromise=null,valuePromise=null,serial=0;
function getPolicy(){
 if(!policyPromise)policyPromise=fetch(root+'policy.bin').then(r=>{if(!r.ok)throw Error('策略表 HTTP '+r.status);return r.arrayBuffer();}).then(b=>{if(b.byteLength!==M.SIZE)throw Error('策略表长度异常');return new Uint8Array(b);}).catch(e=>{policyPromise=null;throw e;});
 return policyPromise;
}
function getValues(){
 if(!valuePromise)valuePromise=fetch(root+'state_values.bin?v=delta2').then(r=>{if(!r.ok)throw Error('价值表 HTTP '+r.status);return r.arrayBuffer();}).then(b=>M.decodeValues(b)).catch(e=>{valuePromise=null;throw e;});
 return valuePromise;
}
function clearValues(){for(const id of ['remain-chests','remain-dust','remain-pulls'])text(id,'—');$('action-comparison').hidden=true;$('action-rows').replaceChildren();}
function status(v){text('solver-status',v);}
function showRec(rec,s){
 text('action-title',rec.text);
 if(rec.action===null)text('action-detail','所有骰子已经用完。');
 else if(rec.action===0)text('action-detail','当前距箱 '+s.d+' 格，'+M.modeName[s.f]+'。普通骰的原点数1～6按等概率产生。');
 else text('action-detail','指定原点数 '+rec.action+'，实际移动 '+rec.actual+' 格，先落至第 '+rec.landing+' 格。');
}
function showValues(result){
 const reward=M.rewards(result.value);text('remain-chests',format(result.value,5));text('remain-dust',format(reward.dust,4));text('remain-pulls',format(reward.pulls,5));
 if(!result.actions.length)return;
 const tbody=$('action-rows');tbody.replaceChildren();
 for(const r of result.actions){
  const tr=document.createElement('tr');if(r.action===result.action)tr.className='recommended';
  const vals=[r.action===0?'普通骰':'遥控 '+r.action+'（走 '+r.actual+' 格）',format(r.value,6),r.action===result.action?'推荐':r.tie?'≈ 0':format(r.gap,6)];
  for(const v of vals){const td=document.createElement('td');td.textContent=v;tr.append(td);}
  tbody.append(tr);
 }
 $('action-comparison').hidden=false;
}
$('solver-form').addEventListener('submit',async e=>{
 e.preventDefault();const request=++serial;clearValues();
 let s;try{s=M.state(number('player'),number('chest'),number('ordinary'),number('remote'),number('factor'));}catch(err){text('action-title','请检查输入');text('action-detail',err.message);status('没有计算非法状态。');return;}
 if(s.n+s.r===0){showRec({action:null,text:'骰子已用完，巡礼结束。'},s);showValues({value:0,actions:[]});status('终止状态：剩余期望为0。');return;}
 const button=$('solve-button');button.disabled=true;status('正在加载精确策略表…');text('action-title','正在计算');text('action-detail','正在读取 Model A v2 的严格最优动作。');
 try{
  const policy=await getPolicy();if(request!==serial)return;
  const rec=M.recommendation(policy,s);showRec(rec,s);
  status('严格动作已得出。正在加载续局价值表，计算剩余箱数、等价收益与动作差距…');
  button.disabled=false;
  const view=await getValues();if(request!==serial)return;
  const result=M.evaluate(policy,view,s);showValues(result);
  status('严格动作由 BigInt 精确表给出；数值期望为百万分之一量化表的近似。仅计未来随机宝箱，不含固定或已领取奖励。');
 }catch(err){if(request!==serial)return;
  if($('action-title').textContent==='正在计算'){
   text('action-title','本站数据暂未加载');text('action-detail','可打开完整报告中的离线精确动作查表器。');
  }
  status('部分数据未加载，请重试或使用完整报告：'+err.message);
 }finally{if(request===serial)button.disabled=false;}
});

// Discrete probability mass charts. In the full-support view logarithms are taken from
// the scientific-notation strings, so probabilities as small as 10^-1080 never become zero.
function prettyX(v,unit){if(unit==='pulls')return (Math.round(v*100)/100).toString();return (Math.round(v*100000)/100000).toString();}
function drawChart(id,data,opt){
 const el=$(id);el.replaceChildren();
 const positive=data.filter(([,p])=>M.log10Probability(p)!==-Infinity);
 const full=opt.view==='all',last=positive.at(-1)[0];
 const lo=full?positive[0][0]:Math.max(positive[0][0],Math.floor(opt.mean-4.5*opt.sd)),hi=full?last:Math.min(last,Math.ceil(opt.mean+4.5*opt.sd));
 const picked=positive.filter(r=>r[0]>=lo&&r[0]<=hi);
 const w=780,h=300,left=78,right=22,top=20,bottom=50,pw=w-left-right,ph=h-top-bottom;
 const x=i=>left+(i-lo)*pw/(hi-lo||1);
 const logs=picked.map(([,p])=>M.log10Probability(p));
 const minY=full?Math.min(-1,Math.floor(Math.min(...logs)/10)*10):0;
 const maxY=full?0:Math.max(...picked.map(([,p])=>Number(p)))*1.13;
 const y=v=>top+(maxY-v)*ph/(maxY-minY||1);
 el.append(svg('rect',{x:left,y:top,width:pw,height:ph,rx:5,fill:'#fdfcf5'}));
 for(let j=0;j<5;j++){
  const v=minY+(maxY-minY)*j/4,yy=y(v);el.append(svg('line',{x1:left,y1:yy,x2:w-right,y2:yy,stroke:'#d9dfd6'}));
  const label=full?'10^'+Math.round(v):((v*100).toFixed(v*100<1?2:1)+'%');
  el.append(svg('text',{x:left-9,y:yy+4,'text-anchor':'end','font-size':12,fill:'#51676b'},label));
 }
 for(let j=0;j<7;j++){
  const i=Math.round(lo+(hi-lo)*j/6),xx=x(i);
  el.append(svg('line',{x1:xx,y1:h-bottom,x2:xx,y2:h-bottom+5,stroke:'#78918f'}),svg('text',{x:xx,y:h-bottom+20,'text-anchor':'middle','font-size':12,fill:'#51676b'},prettyX(opt.transform(i),opt.unit)));
 }
 if(!full){
  const bw=Math.max(1,Math.min(28,pw/(hi-lo+1)*.78));
  for(const [i,p] of picked){
    const yy=y(Number(p)),bar=svg('rect',{x:x(i)-bw/2,y:yy,width:bw,height:Math.max(0,h-bottom-yy),rx:1.3,fill:opt.color});
    bar.append(svg('title',{},prettyX(opt.transform(i),opt.unit)+' · P='+p));el.append(bar);
  }
  if(opt.mean>=lo&&opt.mean<=hi){
   const xx=x(opt.mean);el.append(svg('line',{x1:xx,y1:top,x2:xx,y2:h-bottom,stroke:'#a2732d','stroke-width':1.7,'stroke-dasharray':'5 4'}));
  }
 }else{
  let segment=[],prior=null;
  function flush(){if(segment.length===1){const [xx,yy]=segment[0].split(',');el.append(svg('circle',{cx:xx,cy:yy,r:1.5,fill:opt.color}));}else if(segment.length)el.append(svg('polyline',{points:segment.join(' '),fill:'none',stroke:opt.color,'stroke-width':1.6,'stroke-linejoin':'round'}));segment=[];}
  for(const [i,p] of picked){if(prior!==null&&i!==prior+1)flush();segment.push(x(i).toFixed(2)+','+y(M.log10Probability(p)).toFixed(2));prior=i;}flush();
 }
 if(!full&&Number.isFinite(opt.probe)&&opt.probe>=lo&&opt.probe<=hi){const xx=x(opt.probe);el.append(svg('line',{x1:xx,y1:top,x2:xx,y2:h-bottom,stroke:'#7a5891','stroke-width':1.5,'stroke-dasharray':'2 4'}));}
 el.append(svg('text',{x:left+pw/2,y:h-8,'text-anchor':'middle','font-size':13,fill:'#38535b'},opt.xLabel+' · '+(full?'完整非零支持集':'常见区间')));
 const cap=full?'纵轴为 log₁₀ 概率（按 10 的幂标记）。结构性零概率不绘制；完整原始尾部请查 CSV。':'纵轴为每个离散取值的概率；金色虚线为期望，紫色虚线为当前查询值。';
 text(opt.caption,cap);
}
function probe(data,raw,prefix){
 if(!Number.isFinite(raw)||raw<0){for(const id of ['pmf','cdf','tail'])text(prefix+'-'+id,'—');return;}
 const exact=Math.abs(raw-Math.round(raw))<1e-8?data.find(r=>r[0]===Math.round(raw)):null;
 text(prefix+'-pmf',M.percentLog10(exact?M.log10Probability(exact[1]):-Infinity));
 text(prefix+'-cdf',M.percentLog10(M.sumLog10(data.filter(r=>r[0]<=raw+1e-8).map(r=>r[1]))));
 text(prefix+'-tail',M.percentLog10(M.sumLog10(data.filter(r=>r[0]>=raw-1e-8).map(r=>r[1]))));
}
function chestChart(){
 const k=number('chest-probe');
 drawChart('chest-chart',D.chests,{view:$('chest-view').value,mean:eb,sd:Number(D.exact.sdB),transform:i=>i,unit:'chests',xLabel:'宝箱数量（个）',color:'#317a80',caption:'chest-chart-caption',probe:k});
 if(Number.isInteger(k)&&k>=0)probe(D.chests,k,'chest');else probe(D.chests,NaN,'chest');
}
$('chest-view').addEventListener('change',chestChart);$('chest-probe').addEventListener('input',chestChart);
let currentUnit=$('reward-unit').value,currentFixed=$('fixed-reward').checked;
function rawReward(v,unit,fixed){
 const mul=unit==='points'?1:unit==='dust'?M.DUST_PER_POINT:M.DUST_PER_POINT/M.DUST_PER_PULL;
 return (v-M.unitValue(0,unit,fixed))/mul;
}
function rewardChart(changed=false){
 const unit=$('reward-unit').value,fixed=$('fixed-reward').checked;
 if(changed&&Number.isFinite(number('reward-probe'))){
   const old=rawReward(number('reward-probe'),currentUnit,currentFixed);
   $('reward-probe').value=prettyX(M.unitValue(old,unit,fixed),unit);
 }
 currentUnit=unit;currentFixed=fixed;
 const label=unitLabel[unit],pr=$('reward-probe');pr.step=String(M.unitValue(1,unit,false));text('probe-unit',label);
 text('reward-mean',format(M.unitValue(s,unit,fixed),4)+' '+label);
 text('reward-sd',format(M.unitValue(sd,unit,false),4)+' '+label);
 text('reward-fixed',fixed?'合计收益 · 含110尘固定奖励':'额外收益 · 不含固定奖励');
 const raw=rawReward(number('reward-probe'),unit,fixed);
 drawChart('reward-chart',D.points,{view:$('reward-view').value,mean:s,sd,transform:i=>M.unitValue(i,unit,fixed),unit,xLabel:'奖励收益（'+label+'）',color:'#ac8343',caption:'reward-chart-caption',probe:raw});
 if(Number.isFinite(raw)&&raw<0){text('reward-pmf','0%');text('reward-cdf','0%');text('reward-tail','100%');}
 else probe(D.points,raw,'reward');
}
$('reward-unit').addEventListener('change',()=>rewardChart(true));$('fixed-reward').addEventListener('change',()=>rewardChart(true));$('reward-view').addEventListener('change',()=>rewardChart());$('reward-probe').addEventListener('input',()=>rewardChart());
chestChart();rewardChart();

// Transparent independent binomial probability calculator.
const ptable=$('purple-table');ptable.replaceChildren();
for(const n of [1,3,5,7,10,12,15,20]){const tr=document.createElement('tr'),a=document.createElement('td'),b=document.createElement('td');a.textContent=n+'个';b.textContent=(100*Math.exp(M.binomial(n,1/7,0).logNone)).toFixed(2)+'%';tr.append(a,b);ptable.append(tr);}
function purpleCalc(){
 try{
  const v=M.binomial(number('purple-n'),number('purple-p')/100,number('purple-k'));$('purple-error').hidden=true;
  text('purple-none',M.percentLog10(v.logNone/Math.LN10));
  text('purple-atleast',M.percentLog10(v.logAtLeast/Math.LN10));
  text('purple-exactly',M.percentLog10(v.logExactly/Math.LN10));
  text('purple-mean',format(v.mean,4)+' 个');
 }catch(e){text('purple-error',e.message);$('purple-error').hidden=false;for(const id of ['none','atleast','exactly','mean'])text('purple-'+id,'—');}
}
$('purple-form').addEventListener('submit',e=>{e.preventDefault();purpleCalc();});
$('purple-n').addEventListener('input',()=>{const n=number('purple-n');if(Number.isInteger(n)&&n>=0&&n<=10000){$('purple-k').max=String(n);if(number('purple-k')>n)$('purple-k').value=String(n);}});
$('purple-reset').addEventListener('click',()=>{$('purple-p').value=String(100/7);purpleCalc();});
purpleCalc();

const st=D.strategy.values,opt=st[0],strategies=[
 ['仅180颗普通骰子',D.strategy.onlyOrdinary],['仅在最近可命中档使用遥控',st[1]],['固定两档命中阈值',st[2]],['只要能命中就使用遥控',st[6]],['简易倍率自适应策略',st[7]],['精细倍率自适应策略',st[9],'fine'],['精确最优策略',opt,'best']
];
$('strategy-rows').replaceChildren();
for(const [label,v,type] of strategies){
 const tr=document.createElement('tr');if(type)tr.className=type;
 const a=document.createElement('td'),b=document.createElement('td'),c=document.createElement('td'),bar=document.createElement('div'),fill=document.createElement('span');
 a.textContent=label;b.textContent=v.toFixed(6);bar.className='strategy-bar';bar.setAttribute('aria-hidden','true');fill.style.width=(100*v/opt).toFixed(4)+'%';bar.append(fill);c.append(bar);tr.append(a,b,c);$('strategy-rows').append(tr);
}
})();
