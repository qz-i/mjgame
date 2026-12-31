# -*- coding: utf-8 -*-
"""Create the offline report from the verified local results. Python 3.10+ stdlib only."""
import base64, csv, decimal, html, json, math
from pathlib import Path
D = decimal.Decimal
decimal.getcontext().prec = 80
HERE = Path(__file__).resolve().parent
def readjson(name): return json.loads((HERE/name).read_text(encoding='utf-8-sig'))
def esc(x): return html.escape(str(x), quote=True)
summary=readjson('distribution_summary.json')
exact=readjson('exact_moments.json')
diagnostics=readjson('strategy_diagnostics.json')['summaries']
strategy=readjson('strategy_results.json')
assert strategy['model']=='A-v2'
threshold=next(x['values'] for x in strategy['res'] if x['r']==5)
human=[threshold[0],threshold[7],threshold[9]]
policy=(HERE/'policy.bin').read_bytes()
assert exact['model']=='A-v2'
assert len(policy)==186*6*16*3*32
count=0
for m in range(1,186):
    for r in range(min(5,m)+1):
        for x in range(16):
            for f in range(3):
                for d in range(1,32):
                    a=policy[((((m*6+r)*16+x)*3+f)*32+d)]
                    assert 0<=a<=6 and (m>r or a>0) and (r>0 or a==0)
                    count+=1
assert count==exact['states']==1636800
data={}
for ident,name,denom in [('chests','chest_distribution.csv',1),('points','points_distribution.csv',1),('laps','laps_distribution.csv',32)]:
    with (HERE/name).open(encoding='utf-8-sig',newline='') as f:
        rows=[(int(list(r.values())[0]), r['probability'], D(r['probability'])) for r in csv.DictReader(f)]
    assert len(rows)==rows[-1][0]+1 and all(i==n for n,(i,_,_) in enumerate(rows))
    positive=[(i,p) for i,_,p in rows if p]
    mass=sum(p for _,_,p in rows)
    mean=sum(D(i)*p/denom for i,_,p in rows)
    second=sum((D(i)/denom)**2*p for i,_,p in rows)
    assert all(p>=0 for _,_,p in rows)
    assert abs(mass-1)<D('2e-15')
    assert abs(mean-D(summary[ident]['mean']))<D('2e-14')
    assert abs(second-D(summary[ident]['second_moment']))<D('2e-12')
    assert min(p for _,p in positive)==D(summary[ident]['min_positive'])
    assert len(positive)==summary[ident]['positive_count']
    assert positive[0][0]==summary[ident]['first'] and positive[-1][0]==summary[ident]['last']
    data[ident]=rows
assert abs(D(summary['chests']['mean'])-D(exact['first']['EB']))<D('1e-13')
assert abs(D(summary['laps']['mean'])-D(exact['first']['EL']))<D('1e-13')
assert abs(D(summary['points']['mean'])-D(exact['first']['EB'])*6/7)<D('1e-13')
assert D(summary['points']['min_positive'])<D('1e-1000')
assert D(summary['chests']['min_positive'])<D('1e-700')
def fixed(name,key='mean',digits=12): return f"{D(summary[name][key]):.{digits}f}"
def num(i,den):return f"{D(i)/den:.5f}" if den==32 else str(i)
def sci(x):return f"{D(x):.6E}"
def pct(p):return f"{float(p)*100:.4f}%"
def quantile(rows,q):
    z=D(0)
    for i,_,p in rows:
        z+=p
        if z>=D(str(q)):return i
    return rows[-1][0]
def chart(ident,log=False):
    rows=data[ident]; den=32 if ident=='laps' else 1
    available=[(i,p) for i,_,p in rows if p]
    mean=float(summary[ident]['mean']); sd=float(summary[ident]['sd'])
    if log:
        lo=available[0][0]; hi=available[-1][0]
        yfloor=math.floor(float(min(p for i,p in available).log10())/10)*10
        if yfloor==0:yfloor=-10
        ymax=0
    else:
        lo=max(available[0][0],math.floor((mean-4.5*sd)*den))
        hi=min(available[-1][0],math.ceil((mean+4.5*sd)*den))
        yfloor=0; ymax=max(float(p) for i,p in available if lo<=i<=hi)*1.12
    W,H=860,330; left,right,top,bottom=88,24,20,52
    pw=W-left-right; ph=H-top-bottom
    def X(i):return left+(i-lo)*pw/(hi-lo or 1)
    def Y(v):return top+(ymax-v)*ph/(ymax-yfloor)
    out=[f'<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="{esc(ident)} {"对数全范围" if log else "中心概率"}" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid meet">']
    out.append(f'<rect x="{left}" y="{top}" width="{pw}" height="{ph}" rx="3" fill="#f7f9fc"/>')
    for j in range(6):
        val=yfloor+(ymax-yfloor)*j/5; yy=Y(val)
        txt=f'10^{val:.0f}' if log else f'{val:.2%}'
        out.append(f'<path d="M{left} {yy:.2f}H{W-right}" stroke="#dbe3ec"/><text x="{left-10}" y="{yy+4:.2f}" text-anchor="end" fill="#475569" font-size="12">{txt}</text>')
    for j in range(7):
        i=round(lo+(hi-lo)*j/6); xx=X(i); label=f'{i/den:.2f}' if den==32 else str(i)
        out.append(f'<path d="M{xx:.2f} {H-bottom}v5" stroke="#64748b"/><text x="{xx:.2f}" y="{H-bottom+20}" text-anchor="middle" fill="#475569" font-size="12">{label}</text>')
    if not log and lo<=mean*den<=hi:
        xx=X(mean*den)
        out.append(f'<path d="M{xx:.2f} {top}V{H-bottom}" stroke="#b45309" stroke-width="1.6" stroke-dasharray="5 4"/>')
    if not log and ident=='points':
        wid=max(1,pw/(hi-lo+1)*.8)
        for i,p in available:
            if lo<=i<=hi:
                yy=Y(float(p)); hh=H-bottom-yy
                out.append(f'<rect x="{X(i)-wid/2:.2f}" y="{yy:.2f}" width="{wid:.2f}" height="{max(0,hh):.2f}" fill="#1b7893" rx="1"><title>{i} 分 · P={p}</title></rect>')
    else:
        seg=[]; last=None
        def flush():
            if seg:
                if len(seg)==1:
                    xx,yy=seg[0].split(',')
                    out.append(f'<circle cx="{xx}" cy="{yy}" r="1.6" fill="#1b7893"/>')
                else:out.append('<polyline points="'+' '.join(seg)+'" fill="none" stroke="#1b7893" stroke-width="1.65" stroke-linejoin="round"/>')
            seg.clear()
        for i,p in available:
            if not lo<=i<=hi:continue
            if last is not None and i!=last+1:flush()
            yy=Y(float(p.log10()) if log else float(p))
            seg.append(f'{X(i):.2f},{yy:.2f}');last=i
        flush()
    out.append(f'<text x="{left+pw/2:.2f}" y="{H-7}" text-anchor="middle" fill="#475569" font-size="12">{"圈数 L" if ident=="laps" else "点数 S" if ident=="points" else "宝箱数 B"}（{"全支持集；零概率不绘制" if log else "中心区域，虚线为期望"}）</text></svg>')
    return ''.join(out)
def full_table(ident):
    den=32 if ident=='laps' else 1
    head='<th>累计格数 D</th><th>圈数 L = D/32</th>' if den==32 else '<th>取值</th>'
    rows=[]
    for i,s,p in data[ident]:
        value=f'<td>{i}</td><td>{num(i,den)}</td>' if den==32 else f'<td>{i}</td>'
        rows.append(f'<tr data-key="{i}">{value}<td class="mono">{esc(s)}</td></tr>')
    return f'<div class="table-scroll"><table><thead><tr>{head}<th>概率（科学计数）</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>'
def pop_table(ident):
    den=32 if ident=='laps' else 1
    rows=data[ident]
    top=sorted(rows,key=lambda r:r[2],reverse=True)[:8]
    head='<th>实际格数</th><th>圈数</th>' if den==32 else '<th>点数</th>'
    tr=[]
    for i,s,p in top:
        cells=f'<td>{i}</td><td>{num(i,den)}</td>' if den==32 else f'<td>{i}</td>'
        tr.append(f'<tr>{cells}<td class="mono">{esc(s)}</td><td>{pct(p)}</td></tr>')
    return f'<table><thead><tr>{head}<th>概率</th><th>百分比</th></tr></thead><tbody>{"".join(tr)}</tbody></table>'
def section_distribution(ident,title,var,unit):
    s=summary[ident]; rows=data[ident]; den=32 if ident=='laps' else 1
    qs=[quantile(rows,q) for q in [0.025,0.25,0.5,0.75,0.975]]
    mode=max(rows,key=lambda r:r[2])[0]
    file='laps_distribution.csv' if ident=='laps' else 'points_distribution.csv'
    label='实际移动格数 D；每格对应 1/32 圈' if ident=='laps' else '整数点数'
    return f'''
<section id="{ident}" class="chapter">
<h2>{title}</h2>
<div class="stat-row"><div><span>期望 E[{var}]</span><strong>{fixed(ident)}</strong><small>{unit}</small></div>
<div><span>标准差 SD({var})</span><strong>{fixed(ident,'sd')}</strong><small>{unit}</small></div>
<div><span>众数</span><strong>{num(mode,den)}</strong><small>{unit}</small></div></div>
<p>正概率取值范围 <b>{num(s['first'],den)} 至 {num(s['last'],den)}</b>，共 {s['positive_count']} 个支持点（中间可能有不可达的取值）。最小非零概率 <code>{esc(s['min_positive'])}</code>，严格保留，不改写成 0。分位数（2.5%、25%、50%、75%、97.5%）为 {', '.join(num(i,den) for i in qs)}。</p>
<figure>{chart(ident)}<figcaption>图：中心区的概率质量函数。纵轴是单个取值的概率，不是概率密度；虚线为期望。</figcaption></figure>
<figure>{chart(ident,True)}<figcaption>图：整个非零支持集的 log₁₀ 概率图。越靠下表示概率越小；不可达点不绘制。完整尾部请查下表。</figcaption></figure>
<h3>最常见的八个取值</h3>{pop_table(ident)}
<details><summary>展开完整分布列（{len(rows)} 行）</summary><p>{label}；全部科学计数以19位有效数字表示，0 表示结构性不可达。支持集外概率为0。</p>
<label>按{"累计格数" if den==32 else "点数"}筛选：<input type="number" class="table-filter" data-target="{ident}-full" placeholder="留空显示全部"></label>
<div id="{ident}-full">{full_table(ident)}</div></details>
<p class="small">同目录原始数据：<a href="{file}" download>{file}</a>（仅打开本HTML时也可使用全部内嵌分布）。</p>
</section>'''
def getdiag(n,r):return next(s for s in diagnostics if s['n']==n and s['r']==r)
def action(a):return '普通' if a==0 else '遥控'+str(a)
def exact_action(n,r,x,f,d):
    return policy[(((((n+r)*6+r)*16+(x-1)%16)*3+f)*32+d)]
def actual(f,k):return 2*k if f==1 else (k+1)//2 if f==2 else k
startdiag=getdiag(180,5)['position1']
advrows=''
for f,label,ds in [(0,'通常',range(1,7)),(1,'×2',range(2,13,2)),(2,'减半',range(1,4))]:
    for v in startdiag[f]:
        if v['d'] not in ds:continue
        advrows+=f'<tr><td>{label}</td><td>{v["d"]}</td><td>{v["normal"]:.9f}</td><td>{v["hit"]:.9f}</td><td class="{"gain" if v["hitAdv"]>0 else "loss"}">{v["hitAdv"]:+.9f}</td><td>{action(v["a"])}</td></tr>'
strategies=''
for n in [180,100,60,40,30,20,10,5,1]:
    opts=[]
    for f,x in [(0,1),(1,4),(2,4)]:
        rs=[]
        for r in [5,1]:
            selected=[str(d) for d in range(1,32) if exact_action(n,r,x,f,d)>0]
            rs.append('、'.join(selected) if selected else '无')
        opts.append(' / '.join(rs))
    strategies+=f'<tr><td>{n}</td><td>{opts[0]}</td><td>{opts[1]}</td><td>{opts[2]}</td></tr>'
thresholdrows=''.join(f'<tr><td>可命中档 j ≤ {i}</td><td>{threshold[i]:.9f}</td><td>{threshold[0]-threshold[i]:.9f}</td></tr>' for i in range(1,7))
thresholdrows+=f'<tr><td>倍率自适应（简易）</td><td>{human[1]:.9f}</td><td>{human[0]-human[1]:.9f}</td></tr><tr><td>倍率自适应（精细）</td><td>{human[2]:.9f}</td><td>{human[0]-human[2]:.9f}</td></tr><tr class="emph"><td>精确最优</td><td>{threshold[0]:.9f}</td><td>0</td></tr>'
from functools import lru_cache
@lru_cache(None)
def p0(d):
    if d<=0:return 1.0 if d==0 else 0.0
    return sum(p0(d-k) for k in range(1,7))/6
def plain(f,d):
    return sum(p0(d-actual(f,k)) for k in range(1,7))/6
@lru_cache(None)
def hitprob(x,d,f):
    if d<=0:return 1.0 if d==0 else 0.0
    total=0
    for k in range(1,7):
        h=d-actual(f,k);y=(x+actual(f,k))%16
        if h==0:total+=1
        elif h>0:
            if y in [3,11]:
                total+=(2*hitprob(y,h,0)+hitprob(y,h,1)+hitprob(y,h,2)+hitprob((y+1)%16,h-1,0))/6
            else:total+=hitprob(y,h,0)
    return total/6
probrows=''.join(f'<tr><td>{d}</td><td>{p0(d):.6%}</td><td>{plain(1,d):.6%}</td><td>{plain(2,d):.6%}</td><td>{hitprob(0,d,0):.6%}</td></tr>' for d in range(1,13))
wheelrange=f'{min(hitprob(x,6,0) for x in range(16)):.6%}～{max(hitprob(x,6,0) for x in range(16)):.6%}'
template=r'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>32格环形宝箱棋：倍率转盘版严格最优策略与概率分布（模型 A）</title>
<style>
:root{color-scheme:light;--ink:#20312b;--muted:#53675f;--paper:#fffef9;--line:#d7e1d9;--accent:#175d49;--bg:#f5f5ec}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.72 system-ui,"Microsoft YaHei","PingFang SC",sans-serif}header{color:white;background:radial-gradient(ellipse at 80% 25%,#35674f,transparent 62%),linear-gradient(120deg,#193d32,#174d42);padding:48px 24px 32px}header .inside,main{max-width:1050px;margin:auto}header h1{font-size:clamp(26px,4vw,42px);line-height:1.22;margin:0 0 14px}header p{color:#dceff4;margin:0}.eyebrow{font-size:.79rem;letter-spacing:.16em;font-weight:700;color:#9cdae8}main{padding:24px 18px 60px}.toc{margin:0 0 20px;padding:13px 18px;border:1px solid var(--line);background:#fff;border-radius:10px;display:flex;flex-wrap:wrap;gap:8px 20px}.toc a{font-size:.9rem;color:#1d6075;text-decoration:none;font-weight:600}.chapter{background:var(--paper);border:1px solid var(--line);border-radius:12px;margin:0 0 18px;padding:clamp(18px,3.2vw,34px);box-shadow:0 3px 20px #294a5b08}.chapter h2{font-size:1.55rem;margin:0 0 18px;color:#163d50;border-bottom:1px solid var(--line);padding-bottom:8px}.chapter h3{font-size:1.14rem;margin:25px 0 8px;color:#255165}.chapter p{margin:11px 0}.stat-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:10px 0 20px}.stat-row>div,.cards>div{padding:15px 18px;background:#f0f7f9;border:1px solid #d3e6ec;border-radius:9px;min-width:0}.stat-row span,.cards span{display:block;font-size:.83rem;color:#526679}.stat-row strong,.cards strong{display:block;font-size:clamp(15px,2.5vw,25px);line-height:1.3;font-variant-numeric:tabular-nums;color:#174c62;overflow-wrap:anywhere}.stat-row small,.cards small{color:#526679}.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:10px 0 20px}.callout{background:#fff8eb;border-left:4px solid #ca8a22;padding:13px 16px;border-radius:4px;margin:16px 0}.note{background:#eef8f6;border-left:4px solid #278476;padding:12px 16px;margin:15px 0}.eq{overflow-x:auto;background:#f7fafc;border:1px solid #e0e8ef;padding:13px 16px;margin:12px 0;border-radius:7px;color:#1a3544}.eq div{margin:5px 0;white-space:nowrap;font-family:"Cambria Math","Times New Roman",serif;font-size:1.14rem}.eq math{min-width:max-content}.small,figcaption{color:var(--muted);font-size:.89rem}code,.mono{font-family:ui-monospace,Consolas,monospace;font-size:.87rem;overflow-wrap:anywhere}pre{white-space:pre-wrap;background:#f5f8fa;border:1px solid var(--line);padding:15px;border-radius:8px}table{width:100%;border-collapse:collapse;margin:12px 0 18px;font-variant-numeric:tabular-nums;font-size:.92rem}th,td{padding:8px 11px;text-align:left;border-bottom:1px solid #e6eef2}th{background:#e9f3f5;color:#1e4f62;font-weight:650}tbody tr:nth-child(even){background:#f8fafb}.table-scroll{max-height:550px;overflow:auto;border:1px solid var(--line);border-radius:7px}.table-scroll table{margin:0}.table-scroll th{position:sticky;top:0}.gain{color:#187352;font-weight:bold}.loss{color:#a34427}.emph{font-weight:700;background:#e0f0ed!important}figure{margin:20px 0;border:1px solid var(--line);padding:8px 10px 11px;border-radius:8px}figure svg{display:block;width:100%;height:auto}figcaption{text-align:center}details{margin:17px 0;padding:10px 13px;border:1px solid var(--line);border-radius:7px}summary{cursor:pointer;font-weight:650;color:var(--accent)}.form{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}.form label{display:flex;flex-direction:column;font-size:.86rem;color:#365567}input,select{font:inherit;width:100%;padding:8px;border:1px solid #bfcfda;border-radius:6px;background:#fffefa} .version{display:inline-block;margin-top:12px;padding:4px 12px;border-radius:100px;background:#e3f194;color:#1b4b3d;font-size:.86rem;font-weight:800} .wheel-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:16px 0}.wheel-row>div{border:1px solid #d7e1d9;background:#f2f8ed;padding:12px;text-align:center;border-radius:8px;font-weight:700}.wheel-row small{display:block;color:#627368;font-weight:500}button{font:inherit;padding:9px 16px;background:#17657c;color:white;border:0;border-radius:6px;margin:12px 0;cursor:pointer}#decision{min-height:3em;font-size:1.2rem;font-weight:650;color:#15546a;padding:12px;border:1px solid #c9e3eb;background:#eef9fb;border-radius:7px}a{color:#155e75}.table-filter{width:180px;margin:10px 0}@media(max-width:640px){.cards,.stat-row,.form{grid-template-columns:repeat(2,minmax(0,1fr))}th,td{padding:6px;font-size:.83rem}.chapter{padding:15px}}@media print{body{background:#fff}header{color:#222;background:none;padding:14px}header p,.eyebrow{color:#444}main{padding:0}.chapter{box-shadow:none;break-inside:auto}.toc{display:none}figure{break-inside:avoid}}
</style></head><body>
<header><div class="inside"><p class="eyebrow">精确动态规划　/　倍率转盘 v2　/　完整离散分布</p><h1>32格环形宝箱棋<br>最优控制与概率分布</h1><p>模型 A · 初始180颗普通骰、5颗遥控骰 · 目标：最大化最终宝箱抽奖次数 E[B]</p><span class="version">新规则 · 下次步数 ×2 / ⌈k/2⌉</span></div></header>
<main><nav class="toc"><a href="#overview">结果概览</a><a href="#model">数学模型</a><a href="#bellman">严格最优证明</a><a href="#distribution">分布求解</a><a href="#points">点数分布</a><a href="#laps">圈数分布</a><a href="#audit">复现与校验</a><a href="#strategy">推荐策略 / 查询器</a></nav>
<section id="overview" class="chapter"><h2>结果概览</h2>
<div class="cards"><div><span>宝箱期望 E[B]</span><strong>%%EB%%</strong><small>次</small></div><div><span>宝箱标准差</span><strong>%%SDB%%</strong><small>次</small></div><div><span>点数期望 E[S]</span><strong>%%ES%%</strong><small>分</small></div><div><span>点数标准差</span><strong>%%SDS%%</strong><small>分</small></div><div><span>圈数期望 E[L]</span><strong>%%EL%%</strong><small>圈</small></div><div><span>圈数标准差</span><strong>%%SDL%%</strong><small>圈</small></div></div>
<div class="callout"><b>计分约定：</b>每次获得宝箱独立抽奖，5分与1分的概率各为1/7，未说明的剩余5/7按0分处理；抽奖分值与棋盘、骰子、转盘、策略独立。如果其余概率实际对应其他点数，点数分布须相应修改，宝箱和圈数分布不变。</div>
<p>计算采用用户确认的模型 A：收集后只排除玩家当前格（也就是原宝箱格），从其余31格均匀刷新；转盘的刷新效果排除不同的当前玩家格及当时宝箱格，从30格均匀刷新。倍率为本次掷骰前已获得的状态；对下一次普通或遥控骰的点数生效一次，之后清除。转盘立即额外前进1格不受倍率影响；若本次落转盘产生新倍率，则赋给下次。以普通骰优先，其后遥控1～6依次优先消除最优动作平局。这个平局规则是为了唯一确定分布，不改变最大 E[B]。</p>
</section>
<section id="model" class="chapter"><h2>1. 状态空间及精确单步概率核</h2>
<p>用零基位置 x,c∈{0,…,31} 表示玩家与宝箱，实际格号分别为 x+1、c+1。令 d=(c−x) mod 32，完成一步所有事件以后必有 d∈{1,…,31}。状态 s=(x,d,n,r,f)，其中 n、r 为剩余普通、遥控骰数，f∈{0,1,2} 分别表示正常、下次步数加倍、下次步数减半上取整。初始 x=0，n=180，r=5，f=0，d 在1～31上均匀。</p>
<p>规则关于平移16格完全对称（奖励零基格14、30；转盘零基格3、11、19、27），故将 x 对16取模即可，保留完整的32格相对距离 d 以及倍率 f。可行动作为普通骰 O（当 n&gt;0）以及遥控骰 R<sub>k</sub>（当 r&gt;0，k=1,…,6）。</p>
<div class="eq"><div>A(s) = { O | n&gt;0 } ∪ { R<sub>k</sub> | r&gt;0, 1≤k≤6 }.</div><div>P(K=k | O)=1/6； P(K=k | R<sub>j</sub>)=1<sub>{k=j}</sub>。</div></div>
<h3>骰子点数与实际位移</h3>
<div class="eq"><math display="block" xmlns="http://www.w3.org/1998/Math/MathML"><mi>g</mi><mo>(</mo><mi>f</mi><mo>,</mo><mi>k</mi><mo>)</mo><mo>=</mo><mo>{</mo><mtable columnalign="left"><mtr><mtd><mi>k</mi></mtd><mtd><mtext>f=0（通常）</mtext></mtd></mtr><mtr><mtd><mn>2</mn><mi>k</mi></mtd><mtd><mtext>f=1（加倍）</mtext></mtd></mtr><mtr><mtd><mo>⌈</mo><mfrac><mi>k</mi><mn>2</mn></mfrac><mo>⌉</mo></mtd><mtd><mtext>f=2（减半上取整）</mtext></mtd></mtr></mtable></math><div>k 是原骰面点数；g(f,k) 是本次实际骰子移动格数。正常：1～6；加倍：2、4、6、8、10、12；减半：1、1、2、2、3、3。</div></div>
<div class="wheel-row"><div>立即 +1<small>1/6</small></div><div>刷新宝箱<small>1/6</small></div><div>下次 ×2<small>1/6</small></div><div>下次 ⌈÷2⌉<small>1/6</small></div><div>无效果<small>1/3</small></div></div>
<h3>从一次骰子落点到下一完整状态</h3>
<ol><li>根据动作消耗相应骰子，骰子结果为原点数 k，落点 y=(x+g(f,k)) mod 32，实际移动 z 初始为 g(f,k)。旧倍率 f 随即清除，下一状态倍率默认 f′=0。</li>
<li>若 y=c，则新增宝箱数 b=1 并从 c′∈{0,…,31}\{y} 中均匀抽取；否则 b=0，c′=c。落在奖励格15、31时补1颗普通骰。</li>
<li>若 y 不在转盘格，结束结算。否则以1/6概率转盘前进1格，1/6概率刷新宝箱，1/6概率令 f′=1（下一次加倍），1/6概率令 f′=2（下一次减半上取整），剩余2/6概率无效果。</li>
<li>刷新分支：宝箱 c″ 在排除 y、c′ 的30格上均匀，b、z 不因刷新变化。</li>
<li>额外前进分支：y′=(y+1) mod 32，z 加1。若 y′=c′，b 再加1，并从除 y′ 外的31格刷新。额外移动也检查奖励，但在本棋盘的额外落点只可能为5、13、21、29，因此没有额外骰奖励；不会再触发转盘。</li></ol>
<p>对上述所有有限分支逐个相乘、同结果相加，定义 T<sub>a</sub>(s,s′,b,z)=P(下一状态 s′、新增宝箱 b、实际走 z 格 | s,a)。其值非负，且对每个合法 s,a：</p>
<div class="eq"><div>∑<sub>s′,b,z</sub> T<sub>a</sub>(s,s′,b,z)=1,　b∈{0,1,2},　z∈{1,…,13}.</div></div>
<p>每步所有分支的概率分母均整除 Q=6²×30×31²=1,037,880。两个6分别来自普通骰与转盘；两次31来自可能连续两次收箱；30来自转盘刷新。此公分母可以统一全部分支。</p>
</section>
<section id="bellman" class="chapter"><h2>2. Bellman 递推：证明策略严格最优</h2>
<h3>2.1 有奖励骰，仍然是有限无环问题</h3>
<p>令 m=n+r，奖励格集合用 R={14,30} 表示，秩 H(s)=2m+1<sub>{x∉R}</sub>。没有奖励时 m→m−1，故 H 至少下降1。有奖励时 m 保持不变，然而任何一次掷骰最多实际移动13格（加倍后12，再由转盘额外前进1），两个奖励格相隔16格，从奖励格出发不可能下一步又得到骰子奖励；因此这种转移必从非奖励格到奖励格，H 恰好下降1。</p>
<div class="eq"><div>H(s′) &lt; H(s)　(T<sub>a</sub>(s,s′,b,z)&gt;0).</div></div>
<p>初始 H=371；终止时 m=0，无骰可投且最终一步不可能得到奖励，故最多370次投掷。保守的累计支撑界为 B≤740、D≤4810。按 H 从小到大依次求值即可，不存在同层循环，无需迭代近似，也无须限制游戏圈数。共求解1,636,800个非终止状态（m≤185、r≤min(5,m)、16个位置类、31个相对距离、3种倍率）。</p>
<h3>2.2 最优价值及证明</h3>
<p>V(s) 是从当前状态开始的最大期望新增宝箱次数。终止状态 V(s)=0。由单步条件期望及未来最优性：</p>
<div class="eq"><math display="block" xmlns="http://www.w3.org/1998/Math/MathML"><mrow><mi>V</mi><mo>(</mo><mi>s</mi><mo>)</mo><mo>=</mo><munder><mo>max</mo><mrow><mi>a</mi><mo>∈</mo><mi>A</mi><mo>(</mo><mi>s</mi><mo>)</mo></mrow></munder><munder><mo>∑</mo><mrow><msup><mi>s</mi><mo>′</mo></msup><mo>,</mo><mi>b</mi><mo>,</mo><mi>z</mi></mrow></munder><msub><mi>T</mi><mi>a</mi></msub><mo>(</mo><mi>s</mi><mo>,</mo><msup><mi>s</mi><mo>′</mo></msup><mo>,</mo><mi>b</mi><mo>,</mo><mi>z</mi><mo>)</mo><mo>[</mo><mi>b</mi><mo>+</mo><mi>V</mi><mo>(</mo><msup><mi>s</mi><mo>′</mo></msup><mo>)</mo><mo>]</mo><mo>.</mo></mrow></math></div>
<p><b>归纳证明：</b>对 H 最小的终止状态，价值0显然正确。设所有较小秩状态的 V 已是最优值。对于当前任何历史依赖、随机化策略，给定当前 s 后首先选择某个 a，其后续期望至多为上述式中的条件期望；随机混合动作也不可能超过最大值。取实现最大值的 a，并在每个后继采用归纳给出的最优策略，即达到该上界。因此递推确实给出全局最优，不仅是某个启发式策略。</p>
<p>由于所有单步分母整除 Q，且 H 每步至少下降1，V(s) 可以用 Q<sup>H(s)</sup> 为共同分母。实现中用 Node.js BigInt 存储整型分子，精确比较动作而非浮点阈值判定。若有多个最大值动作，固定优先顺序 O、R<sub>1</sub>、R<sub>2</sub>、…、R<sub>6</sub>，得到唯一确定的策略 π(s)。实际策略表记录每个状态的动作。</p>
<h3>2.3 在最优策略下递推原始矩</h3>
<p>令 M<sub>B</sub>(s)=E[B<sub>剩余</sub>²|s]，U(s)=E[D<sub>剩余</sub>|s]，M<sub>D</sub>(s)=E[D<sub>剩余</sub>²|s]。所有终止状态为0。以下 Σ 表示对 s′,b,z 求和，T=T<sub>π(s)</sub>(s,s′,b,z)：</p>
<div class="eq"><div>M<sub>B</sub>(s)=Σ T·[b²+2bV(s′)+M<sub>B</sub>(s′)]</div><div>U(s)=Σ T·[z+U(s′)]</div><div>M<sub>D</sub>(s)=Σ T·[z²+2zU(s′)+M<sub>D</sub>(s′)]</div></div>
<p>这些公式由 (b+B′)²、(z+D′)² 展开，给定该分支时下一状态内的后续随机过程仅依赖 s′。初始对31个 d 平均，例如 E[B]=(1/31)∑<sub>d=1</sub><sup>31</sup>V(0,d,180,5,0)。必须先平均原始矩再算方差，不能平均各初值的方差。最后 L=D/32：</p>
<div class="eq"><div>σ<sub>B</sub>=√(E[B²]−E[B]²)，　E[L]=E[D]/32，</div><div>E[L²]=E[D²]/1024，　σ<sub>L</sub>=√(E[L²]−E[L]²)。</div></div>
<table><thead><tr><th>量</th><th>精确有理数求值后舍入至15位小数</th></tr></thead><tbody>
<tr><td>E[B]</td><td>%%EX_EB%%</td></tr><tr><td>E[B²]</td><td>%%EX_EB2%%</td></tr><tr><td>σ<sub>B</sub></td><td>%%EX_SDB%%</td></tr><tr><td>E[D]</td><td>%%EX_ED%%</td></tr><tr><td>E[L]</td><td>%%EX_EL%%</td></tr><tr><td>E[L²]</td><td>%%EX_EL2%%</td></tr><tr><td>σ<sub>L</sub></td><td>%%EX_SDL%%</td></tr></tbody></table>
<p>检测到 %%TIES%% 个精确同优的非终止状态。反向平局优先也能取得相同最大 E[B]，但 E[L] 变为 %%LAST_EL%%，标准差变为 %%LAST_SD%%。因此本文全部分布明确采用 O、R<sub>1</sub>…R<sub>6</sub> 的顺序。</p>
</section>
<section id="distribution" class="chapter"><h2>3. 从策略到完整分布：前向传播与计分卷积</h2>
<h3>3.1 宝箱数、实际移动格数的边缘分布</h3>
<p>对累计宝箱数及累计格数分别建立前向数组 F<sub>B</sub>(s,k)、F<sub>D</sub>(s,k)，表示游戏进入状态 s 且累计计数为 k 的概率质量。初始化 F(0,d,180,5,0;0)=1/31，其余为0。按秩 H 下降处理状态，对于每个合法分支只做如下非负加法：</p>
<div class="eq"><div>F<sub>B</sub>(s′,k+b) ← F<sub>B</sub>(s′,k+b)+F<sub>B</sub>(s,k)·T<sub>π(s)</sub>(s,s′,b,z)</div><div>F<sub>D</sub>(s′,k+z) ← F<sub>D</sub>(s′,k+z)+F<sub>D</sub>(s,k)·T<sub>π(s)</sub>(s,s′,b,z)</div></div>
<p>终止时对所有 n=r=0 的状态求和：</p><div class="eq"><div>p<sub>B</sub>(k)=∑<sub>s:n=r=0</sub> F<sub>B</sub>(s,k)，　p<sub>L</sub>(k/32)=∑<sub>s:n=r=0</sub> F<sub>D</sub>(s,k).</div></div>
<p>不用把 B、D 的联合分布全部储存：两类统计分别由边缘分布得到。累计 D 时 x=D mod16 可以直接确定，因此还可省掉位置维度。C++前向实现按骰子落点汇总（旧倍率已消耗），再逐事件结算并将转盘分支写入不同下一次倍率；转盘刷新通过旧宝箱距离的前缀和、后缀和直接计算“除去旧距离”对应的总质量，不作可能消掉极小尾概率的“大数减大数”。</p>
<h3>3.2 点数分布</h3>
<p>用 Y 表示每箱独立得分。在计分约定下：</p>
<div class="eq"><div>P(Y=0)=5/7，　P(Y=1)=1/7，　P(Y=5)=1/7。</div><div>E[Y]=6/7，　E[Y²]=26/7，　Var(Y)=146/49。</div></div>
<p>令 S=∑<sub>i=1</sub><sup>B</sup>Y<sub>i</sub>。条件 B=b 后是 b 次独立卷积。概率生成函数及分布系数为：</p>
<div class="eq"><math display="block" xmlns="http://www.w3.org/1998/Math/MathML"><mrow><msub><mi>G</mi><mi>S</mi></msub><mo>(</mo><mi>t</mi><mo>)</mo><mo>=</mo><munder><mo>∑</mo><mi>b</mi></munder><msub><mi>p</mi><mi>B</mi></msub><mo>(</mo><mi>b</mi><mo>)</mo><msup><mrow><mo>(</mo><mfrac><mrow><mn>5</mn><mo>+</mo><mi>t</mi><mo>+</mo><msup><mi>t</mi><mn>5</mn></msup></mrow><mn>7</mn></mfrac><mo>)</mo></mrow><mi>b</mi></msup><mo>,</mo><mspace width="1em"/><mi>P</mi><mo>(</mo><mi>S</mi><mo>=</mo><mi>j</mi><mo>)</mo><mo>=</mo><mo>[</mo><msup><mi>t</mi><mi>j</mi></msup><mo>]</mo><msub><mi>G</mi><mi>S</mi></msub><mo>(</mo><mi>t</mi><mo>)</mo></mrow></math></div>
<p>从多项式1开始逐次乘 (5+t+t⁵)/7，再按 p<sub>B</sub>(b) 加权累加；未做概率抽样。由全期望和全方差公式：</p>
<div class="eq"><div>E[S]=(6/7)·E[B]</div><div>Var(S)=(146/49)·E[B]+(36/49)·Var(B).</div></div>
<details><summary>宝箱数 B 的完整分布列（校验和点数卷积的输入）</summary><p>CSV：<a href="chest_distribution.csv" download>chest_distribution.csv</a>。全部概率保留19位有效数字。</p>%%CHEST_TABLE%%</details>
</section>
%%POINT_SECTION%%
%%LAP_SECTION%%
<section id="audit" class="chapter"><h2>6. 计算精度、审计与复现</h2>
<p><b>精确策略和原始矩：</b>BigInt 递推只作整数运算，除最终展示的有理数及根号舍入外，不使用近似值。代码对每个位置的31种非碰撞及1种碰撞情形，合计16×32=512个落点情形，以独立逐事件枚举验证核的概率归一化及七个递推量，并核对三种倍率的原点数映射及只剩一颗骰子时的闭式 E[B]。</p>
<p><b>全分布：</b>用 GCC long double（二进制64位有效尾数，最小十进制正常指数 −4931）作非负传播。任何正概率终局至少有一条正概率路径；初始概率为1/31，每步概率至少1/Q，投掷至多370次，每箱独立得分最小分支概率1/7，保守的 B≤740。因此每条正概率棋盘与得分路径的概率至少为 31<sup>−1</sup>Q<sup>−370</sup>7<sup>−740</sup> &gt;10<sup>−2854</sup>，高于正常数下限。数学上的正概率不会因为数值下溢被变为0；输出19位有效数字体现计算表示精度，不保证所有末位完全无误。</p>
<p>每步用非负加法和乘法，尾部没有相消。若用单位舍入误差 u≈2<sup>−64</sup>，长度为 N 的非负运算链满足标准累计误差界 γ<sub>N</sub>=Nu/(1−Nu)（Nu&lt;1）。这一性质保护了尾部的相对数值精度。保守计数：1100个 (m,r) 层，每层2个处理阶段，两类边缘传播各阶段最多16×741+4811=16,667个行缓冲（每行含三种倍率）；即使给每行8000次实数运算（包括三种倍率、两动作类别、两次收箱、轮盘结算及常数舍入裕量），也小于2.934×10¹¹次，加上得分卷积及终止求和，总数小于4×10¹¹。非负传播中的误差因子沿依赖路径累积，乘法仅为分支常数，最后的条件谱乘积来自两个独立计算；采用更保守 u=2⁻⁶³，则相对误差保守界 γ&lt;4.4×10⁻⁸，足以支持至少六位有效数字。这里报告的是高精度数值分布，而不是逐项任意精度有理数。另对总概率、期望与二阶矩作实际独立检查。</p>
<table><thead><tr><th>分布</th><th>实际总概率</th><th>E[X]</th><th>E[X²]</th></tr></thead><tbody>%%AUDIT_ROWS%%</tbody></table>
<p class="note">C++ 归一化与精确矩审计全部通过；Python 使用 Decimal 重读所有 CSV 又独立核对质量、均值、二阶矩、首末非零支持点及最小正概率，并验证1,636,800个动作均合法。最终文件中存在低于 10<sup>−1000</sup> 的点数正概率，仍以科学计数保存。</p>
<h3>本地复现（不联网）</h3>
<pre>cd dice_treasure_model_a
node exact_policy.js
g++ -O3 -std=c++17 distribution.cpp -o distribution.exe
.\distribution.exe
node strategy_compare.js
python make_report.py
node verify_report.js</pre>
<p>需要 Node.js、支持至少64位 long double 尾数及充分扩展指数的 GCC/G++（本地 GCC 已成功运行）和 Python 3.10+。环境检查与数据校验写在代码内部。</p>
<ul><li><a href="exact_original.js">exact_original.js</a>：历史参考：旧版（没有倍率效果）首次实际运行的 BigInt 程序，不参与本页新版统计。</li><li><a href="exact_policy.js">exact_policy.js</a>：严格模型 A 精确实现，生成 <a href="policy.bin">policy.bin</a> 及 <a href="exact_moments.json">exact_moments.json</a>。</li><li><a href="distribution.cpp">distribution.cpp</a>：按策略前向传播及点数卷积源代码，生成三份 CSV 与 <a href="distribution_summary.json">distribution_summary.json</a>。</li><li><a href="strategy_compare.js">strategy_compare.js</a>：新版完整核的策略对照实算，并生成 <a href="strategy_results.json">strategy_results.json</a>；精确程序同时生成 <a href="strategy_diagnostics.json">strategy_diagnostics.json</a>。</li><li><a href="make_report.py">make_report.py</a>：生成本页，执行 Decimal 二次审计，并内嵌全部数据、图表、策略查询表。</li></ul>
</section>
<section id="strategy" class="chapter"><h2>7. 为什么推荐这套策略？实战操作指南</h2>
<h3>7.1 普通骰连续逼近时，距离的真正含义</h3>
<p>不计沿途转盘时，设连续掷普通骰，直到首次命中或越过当前宝箱，p(d) 为命中概率。令 p(0)=1，p(j)=0（j&lt;0）。对1≤d≤6，p(d)=1/6·∑<sub>k=1</sub><sup>6</sup>p(d−k)，所以对 1≤d≤5，p(d+1)=(7/6)p(d)。</p>
<div class="eq"><div>p(d)=(1/6)(7/6)<sup>d−1</sup>　(1≤d≤6).</div></div>
<table><thead><tr><th>距离 d</th><th>通常、无沿途转盘</th><th>下一次加倍、无沿途转盘</th><th>下一次减半、无沿途转盘</th><th>通常、从1格出发含转盘</th></tr></thead><tbody>%%PROB_ROWS%%</tbody></table>
<p>距离6格时普通骰首次不可能跨过目标（除转盘事件令宝箱变化）；距离1格时普通骰只在掷出1时命中。此局部机制说明遥控适合保留到难以普通命中的近距离机会。但是局部差值没有包括剩余骰预算、转盘、奖励格及未来宝箱，不能直接当作严格最优判据。含转盘时，通常倍率时，距离6格的原宝箱在首次刷新或超越前命中率依起点而异，范围为 %%WHEEL_RANGE%%。若已取得倍率 f，先按 g(f,k) 走一步，未触发沿途转盘时后续倍率恢复正常，故概率为 (1/6)Σ p(d−g(f,k))；减半时三种实际点数各占1/3，遥控往往更应该保留；加倍时只有偶数距离可直接命中。</p>
<h3>7.2 精确机会成本及动态阈值</h3>
<p>设 W<sub>a</sub>(s)=Σ T<sub>a</sub>(s,s′,b,z)[b+V(s′)] 为动作价值。令 Δ<sub>d</sub>=W<sub>R_d</sub>(s)−W<sub>O</sub>(s)，即两个动作之后都使用严格最优续策。下表为玩家第1格、180普通骰、5遥控骰的三种倍率状态对比（非通常倍率在该位置仅为反事实诊断），数值由 BigInt 精确递推得出；正值表示立即遥控好于普通。加倍只列偶数距离，减半只列1～3格。</p>
<table><thead><tr><th>倍率</th><th>距离</th><th>先普通 E[B]</th><th>立刻遥控命中 E[B]</th><th>净优势</th><th>最优动作</th></tr></thead><tbody>%%ADV_ROWS%%</tbody></table>
<p>剩余骰越多，遥控机会越珍贵；游戏接近结束，继续等待距离1格可能浪费剩余遥控。下面是严格最优使用遥控的距离示例：通常状态取第1格，加倍/减半取转盘第4格（可实际到达）。每格列中的斜杠前/后分别代表剩5/1颗遥控；包括末段为布局而使用遥控、未必直接命中的情况。</p>
<table><thead><tr><th>剩余普通骰 n</th><th>通常（5 / 1）</th><th>加倍（5 / 1）</th><th>减半（5 / 1）</th></tr></thead><tbody>%%STRATEGY_ROWS%%</tbody></table>
<p>位置也重要。初始骰预算、通常状态下，16个位置类中仅10类在 d=1 时遥控；d=2 时位置类7、8、13、15使用遥控。相同骰预算下，加倍状态在转盘位置往往继续等机会，减半更适合先用普通。固定只看距离不是严格最优。</p>
<h3>7.3 比较实战规则的实际收益</h3>
<p>固定规则按可命中档 j：通常 j=d，加倍（偶数 d）j=d/2，减半 j=d；若 j≤k 且能直接命中则立即遥控，否则普通。普通用完后采用精确查询器的终局动作。以下均由同一完整概率核计算，而非模拟。</p>
<table><thead><tr><th>策略</th><th>期望宝箱数</th><th>距最优的损失</th></tr></thead><tbody>%%THRESHOLD_ROWS%%</tbody></table>
<h3>7.4 可直接记住的倍率自适应近优规则</h3>
<p>两种骰都有时，令 ρ=n/r，η=n/(r+1.5)。定义可命中档 j：通常 j=d；加倍仅偶数距离可命中，j=d/2；减半 j=d≤3。先按表找最大可接受的档位 t。如果 j≤t 就遥控命中，否则普通。原点数对应：通常 k=d，加倍 k=d/2，减半 k=2d−1（或2d，同样有效）。</p>
<table><thead><tr><th>倍率</th><th>精细规则（区间从左到右；下限含等号）</th><th>最大档 t</th></tr></thead><tbody>
<tr><td>通常</td><td>η≥14 / 8.5≤η&lt;14 / 5.5≤η&lt;8.5 / 3.6≤η&lt;5.5 / 2.1≤η&lt;3.6 / η&lt;2.1</td><td>1 / 2 / 3 / 4 / 5 / 6</td></tr>
<tr><td>加倍</td><td>η≥14 / 10≤η&lt;14 / 7≤η&lt;10 / 4.7≤η&lt;7 / 3.3≤η&lt;4.7 / 2.4≤η&lt;3.3 / η&lt;2.4</td><td>0 / 1 / 2 / 3 / 4 / 5 / 6</td></tr>
<tr><td>减半</td><td>ρ≥8 / 5≤ρ&lt;8 / 3≤ρ&lt;5 / ρ&lt;3</td><td>0 / 1 / 2 / 3</td></tr></tbody></table>
<p><b>通常倍率下的两个位置修正：</b>用位置类 p=1+((玩家格−1) mod16)。① d=1：η≥40仅 p∈{1,8,9,14,16}用；20≤η&lt;40仅 p∈{1,3,6,7,8,9,11,14,15,16}用；12≤η&lt;20排除4、12。② d=2：η≥30不用；20≤η&lt;30仅 p∈{7,8,13,15}用；13≤η&lt;20仅 p∈{2,5,6,7,8,10,13,15,16}用；8≤η&lt;13排除3、11；其余遵循表。r=0只能普通；n=0使用精确查询。</p>
<p class="note">简单动态规则（ρ分档，通常/加倍阈值24、12、8、5、3且加倍ρ≥20先普通，减半同上）E[B]≈%%SIMPLE%%。精细规则 E[B]≈%%REFINED%%，距离严格最优仅 %%GAP%% 个箱。报告优先推荐精确查询器；精细规则仅作为方便人工记忆的近似。</p>
<h3>7.5 严格最优策略查询器（离线，推荐实际使用）</h3>
<p>输入当前状态即可得到 Bellman 精确策略表中的动作。任意合法状态均可查询；每次完成宝箱、转盘、补骰结算后，更新输入。无需计算概率或联网。格号均为实际1～32格。请选择当前是否有待生效的下一次倍率；通常在转盘格上才会出现非通常倍率。</p>
<div class="form"><label>剩余普通骰 n<input id="n" type="number" min="0" max="185" step="1" value="180"></label><label>剩余遥控骰 r<input id="r" type="number" min="0" max="5" step="1" value="5"></label><label>玩家当前格<input id="x" type="number" min="1" max="32" step="1" value="1"></label><label>宝箱当前格<input id="c" type="number" min="1" max="32" step="1" value="2"></label><label>下一次步数<select id="f"><option value="0">通常 ×1</option><option value="1">加倍 ×2</option><option value="2">减半，向上取整</option></select></label></div>
<button id="go">查询最优下一步</button><p id="decision" role="status">等待输入</p><p class="small">严格表按优先顺序普通、遥控1～6选第一最优动作；初始若箱在第2格，查询给出遥控1，其他初始位置均先普通。即使 d&gt;6，也可能在末段因奖励或调整位置得到合理的遥控建议。</p>
<p><b>最终推荐：</b>以最大宝箱期望为唯一目标时，优先采用精确查询器，保证每一步使用 Bellman 最优决策。无法查询时用精细动态阈值，而不是见到六格内宝箱就消耗遥控：早期珍惜遥控，后期逐渐扩大距离，减半状态更慎用遥控、加倍状态留意奇偶和机会成本，兼顾奖励格与转盘。这是“近距离使用遥控更划算”的严格量化和可操作推广。</p>
</section>
</main><script type="application/octet-stream" id="policy-data">%%POLICY%%</script>
<script>
(function(){'use strict';
 const bin=atob(document.getElementById('policy-data').textContent.trim());
 const id=s=>document.getElementById(s);
 function query(){
   const vals=['n','r','x','c','f'].map(s=>id(s).value.trim()===''?NaN:Number(id(s).value));
   const [n,r,x,c,f]=vals;
   if(!vals.every(Number.isInteger)||n<0||r<0||r>5||n+r>185||x<1||x>32||c<1||c>32||x===c||f<0||f>2){id('decision').textContent='请输入合法整数：n≥0、0≤r≤5、n+r≤185；玩家与宝箱格号均在1～32且不同。';return}
   if(n+r===0){id('decision').textContent='骰子已用完，游戏结束。';return}
   const d=(c-x+32)%32,phase=(x-1)%16,m=n+r;
   const a=bin.charCodeAt(((((m*6+r)*16+phase)*3+f)*32+d));
   if(!(a>=0&&a<=6)){id('decision').textContent='状态不在策略表中。';return}
   if(a===0){id('decision').textContent='严格最优：使用一颗普通骰。当前距离宝箱 '+d+' 格。'}
   else{const actual=f===1?2*a:f===2?Math.ceil(a/2):a,landing=((x-1+actual)%32)+1;id('decision').textContent='严格最优：使用遥控骰，指定原点数 '+a+'（实际移动 '+actual+' 格），先落至第 '+landing+' 格。当前距离宝箱 '+d+' 格。'}
 }
 id('go').addEventListener('click',query);
 for(const s of ['n','r','x','c','f'])id(s).addEventListener('change',query);
 query();
 for(const el of document.querySelectorAll('.table-filter')){
    el.addEventListener('input',()=>{const key=el.value.trim();for(const tr of document.querySelectorAll('#'+el.dataset.target+' tbody tr'))tr.style.display=key===''||tr.dataset.key===key?'':'none';});
 }
})();</script></body></html>'''
replacements={
 'EB':exact['first']['EB'],'SDB':exact['first']['sdB'],'ES':fixed('points'),'SDS':fixed('points','sd'),
 'EL':exact['first']['EL'],'SDL':exact['first']['sdL'],'EX_EB':exact['first']['EB'],'EX_EB2':exact['first']['EB2'],
 'EX_SDB':exact['first']['sdB'],'EX_ED':exact['first']['ED'],'EX_EL':exact['first']['EL'],
 'EX_EL2':exact['first']['EL2'],'EX_SDL':exact['first']['sdL'],'LAST_EL':exact['last']['EL'],'LAST_SD':exact['last']['sdL'],
 'POINT_SECTION':section_distribution('points','4. 最终点数 S 的完整离散分布','S','分'),
 'LAP_SECTION':section_distribution('laps','5. 最终行走圈数 L 的完整离散分布','L','圈'),
 'CHEST_TABLE':full_table('chests'),'AUDIT_ROWS':''.join(f'<tr><td>{nm}</td><td class="mono">{summary[key]["mass"]}</td><td class="mono">{summary[key]["mean"]}</td><td class="mono">{summary[key]["second_moment"]}</td></tr>' for key,nm in [('chests','B 宝箱'),('points','S 点数'),('laps','L 圈数')]),
 'PROB_ROWS':probrows,'ADV_ROWS':advrows,'STRATEGY_ROWS':strategies,'THRESHOLD_ROWS':thresholdrows,
 'SIMPLE':f'{human[1]:.9f}','REFINED':f'{human[2]:.9f}','GAP':f'{human[0]-human[2]:.9f}',
 'TIES':str(exact['ties']),'WHEEL_RANGE':wheelrange,'POLICY':base64.b64encode(policy).decode('ascii')}
for k,v in replacements.items():template=template.replace('%%'+k+'%%',v)
assert '%%' not in template
(HERE/'report.html').write_text(template,encoding='utf-8')
print('Report generated. CSV Decimal audit and policy bitmap audit PASS.')
print('HTML size:', (HERE/'report.html').stat().st_size)

