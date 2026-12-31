# -*- coding: utf-8 -*-
"""Headless Edge browser integration test against the actual local homepage (no personal profile)."""
import threading, subprocess, tempfile, os, functools, re
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
ROOT=Path(__file__).resolve().parent
EDGE=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
HARNESS=r'''<!doctype html><meta charset="utf-8"><title>Site test</title><body data-test="pending"><pre id="result">pending</pre><iframe id="page" src="/index.html" style="width:100%;height:800px;border:0"></iframe><script>
const sleep=ms=>new Promise(r=>setTimeout(r,ms)), frame=document.getElementById('page');
const log=[];if(new URLSearchParams(location.search).has('mobile'))frame.style.width='360px';
function check(ok,msg){if(!ok)throw Error(msg);log.push(msg);}
async function wait(fn,msg){for(let i=0;i<1000;i++){if(fn())return;await sleep(50)}throw Error('timeout '+msg+' / '+frame.contentDocument?.getElementById('solver-status')?.textContent+' / '+frame.contentDocument?.getElementById('action-title')?.textContent)}
(async()=>{
 await wait(()=>frame.contentDocument&&frame.contentDocument.querySelector('#chest-chart')?.children.length>3,'initial render');
 const doc=frame.contentDocument,w=frame.contentWindow,$=id=>doc.getElementById(id);
 const val=(id,v,event='change')=>{$(id).value=String(v);$(id).dispatchEvent(new w.Event(event,{bubbles:true}));};
 const fire=(id,event)=>$(id).dispatchEvent(new w.Event(event,{bubbles:true,cancelable:true}));
 const bodyText=id=>$(id).textContent.trim();
 check(doc.querySelectorAll('main section.section').length===8,'eight editorial sections');
 check(doc.querySelectorAll('#hero-ring circle').length===32&&doc.querySelectorAll('#board button').length===32,'two 32-cell diagrams');
 check(bodyText('purple-none')==='15.7267%'&&bodyText('purple-atleast')==='84.2733%','default purple calculator');
 check(bodyText('reward-mean')==='51.2440 尘'&&bodyText('reward-sd')==='31.7871 尘','default dust conversion');
 check(doc.documentElement.scrollWidth<=frame.clientWidth+2,'responsive page without horizontal overflow');
 fire('solver-form','submit');
 await wait(()=>!$('action-comparison').hidden&&bodyText('remain-chests')!=='—','strict policy + continuation table');
 check(bodyText('action-title')==='使用遥控骰'&&bodyText('action-detail').includes('原点数 1')&&$('action-rows').children.length===7,'default solver strict remote + seven action values');
 check(bodyText('remain-chests')==='11.98608'&&bodyText('remain-pulls')==='1.02738','remaining expected reward metrics');
 val('player',4);val('chest',6);val('ordinary',10);val('remote',5);val('factor',2);fire('solver-form','submit');
 await wait(()=>bodyText('action-detail').includes('实际移动 2')&&!$('action-comparison').hidden,'half multiplier');
 check(bodyText('action-detail').includes('原点数 3'),'ceil-half actual displacement');
 val('ordinary',0);val('remote',0);fire('solver-form','submit');check(bodyText('remain-chests')==='0.00000','terminal value');
 val('chest',4);fire('solver-form','submit');check(bodyText('action-title')==='请检查输入','invalid overlapping state');
 val('chest',2);val('player',1);val('ordinary',180);val('remote',5);val('factor',0);
 // Change chart units and include fixed rewards; the point probe shifts too.
 val('reward-unit','pulls');$('fixed-reward').checked=true;fire('fixed-reward','change');
 check(bodyText('reward-mean')==='3.2249 抽'&&bodyText('reward-sd')==='0.6357 抽','pull units + fixed rewards');
 val('reward-unit','points');check(bodyText('reward-mean')==='32.2488 积分','points units + fixed rewards');
 val('reward-view','all');check($('reward-chart').querySelectorAll('polyline').length>0,'full logarithmic distribution');
 val('reward-probe',1872,'input');check(bodyText('reward-pmf').includes('10^-1078%'),'nonzero extreme score tail');
 val('chest-view','all');check($('chest-chart').querySelectorAll('polyline').length>0,'full chest logarithmic distribution');
 val('purple-n',0,'input');val('purple-p',100);val('purple-k',0);fire('purple-form','submit');check(bodyText('purple-none')==='100.0000%'&&bodyText('purple-exactly')==='100.0000%','zero-box binomial edge');
 val('purple-n',20,'input');$('purple-reset').click();check(bodyText('purple-none')==='4.5821%','reset to one seventh');
 check(doc.querySelectorAll('#strategy-rows tr').length===7,'all seven strategy comparison rows');
 document.body.dataset.test='pass';document.getElementById('result').textContent='PASS | '+log.join(' | ');
})().catch(e=>{document.body.dataset.test='fail';document.getElementById('result').textContent='FAIL | '+e.message+' | '+log.join(' | ');});
</script></body>'''
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT),**kw)
    def log_message(self,*a):
        if '.bin' in self.path: print('HTTP',self.path,a,flush=True)
    def do_GET(self):
        if self.path.startswith('/__browser_test.html'):
            b=HARNESS.encode('utf8');self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
        else:super().do_GET()
def main():
    if not EDGE.exists():raise SystemExit('Headless Edge is not installed')
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with tempfile.TemporaryDirectory(prefix='star-headless-',dir=str(ROOT)) as tmp:
            assert Path(tmp).resolve().parent==ROOT
            for width in [1360,390]:
                profile=Path(tmp)/('profile-'+str(width))
                args=[str(EDGE),'--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--hide-scrollbars','--user-data-dir='+str(profile),'--window-size='+str(width)+',960','--dump-dom','--virtual-time-budget=90000',f'http://127.0.0.1:{server.server_port}/__browser_test.html'+('?mobile=1' if width==390 else '')]
                res=subprocess.run(args,capture_output=True,timeout=65,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                out=res.stdout.decode('utf8',errors='replace')
                message=re.search(r'<pre id="result">([^<]*)</pre>',out)
                print('Viewport',width,'result:',message.group(1) if message else out[:200],flush=True)
                assert res.returncode==0 and 'data-test="pass"' in out,(res.returncode,res.stderr.decode('utf8',errors='replace')[-1200:])
    finally:server.shutdown()
if __name__=='__main__':main()
