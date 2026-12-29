#!/usr/bin/env python3
"""Run the actual optional Fastify service and verify frontend integration in Chrome."""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import websocket

ROOT=Path(__file__).resolve().parents[2]
DIST=Path(os.environ.get('HTM_PWA_DIST',ROOT/'dist-web'))
CHROME=next((str(path) for path in [os.environ.get('CHROME_BIN'),shutil.which('google-chrome'),shutil.which('chromium'),'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] if path and Path(path).exists()),None)
if not CHROME or not (DIST/'index.html').exists():raise SystemExit('Chrome and hosted release are required')
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),lambda *a,**kw:Quiet(*a,directory=str(DIST),**kw))
threading.Thread(target=server.serve_forever,daemon=True).start()
api=subprocess.Popen(['node',str(ROOT/'tests/browser/geo_api_fixture.mjs'),str(server.server_port)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,cwd=ROOT)
profile=tempfile.mkdtemp(prefix='ors-geo-api-')
chrome=None
ws=None
checks=[]
def check(name,valid,detail=''):
    checks.append(bool(valid));print(f"  {'✓' if valid else '✗'} {name} {detail}",flush=True)
try:
    line=api.stdout.readline();api_port=json.loads(line)['port'];base=f'http://127.0.0.1:{api_port}'
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));debug_port=sock.getsockname()[1]
    url=f'http://127.0.0.1:{server.server_port}/?studio-test=1&geo-api={base}'
    chrome=subprocess.Popen([CHROME,'--headless=new','--disable-gpu','--no-sandbox','--disable-dev-shm-usage','--remote-allow-origins=*',f'--user-data-dir={profile}',f'--remote-debugging-port={debug_port}',url],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            targets=json.loads(urllib.request.urlopen(f'http://127.0.0.1:{debug_port}/json',timeout=1).read());page=next(target for target in targets if target['type']=='page');break
        except Exception:time.sleep(.1)
    else:raise RuntimeError('Chrome did not start')
    ws=websocket.create_connection(page['webSocketDebuggerUrl'],timeout=45);message=0
    def call(method,params):
        global message
        message+=1;ws.send(json.dumps({'id':message,'method':method,'params':params}))
        while True:
            item=json.loads(ws.recv())
            if item.get('id')==message:return item.get('result',{})
    def evaluate(expression):
        result=call('Runtime.evaluate',{'expression':expression,'returnByValue':True,'awaitPromise':True})
        if 'exceptionDetails' in result:raise RuntimeError(str(result['exceptionDetails']))
        return result.get('result',{}).get('value')
    for _ in range(100):
        if evaluate('!!window.__HTM_RUNTIME_INSPECTOR__ && !!document.getElementById("geo-service-check")'):break
        time.sleep(.1)
    else:raise RuntimeError('Configured studio did not boot')
    state=evaluate('''(async()=>{const s=window.__HTM_RUNTIME_INSPECTOR__;const scope=s.testDriver;const trail={id:'geo-fixture',name:'API fixture',group:'API group',track:[[29.71,99.61,3000,0,0,1],[29.72,99.62,3100,1.5,100,1]],track_breaks:[],stats:{distance_km:1.5,ascent_m:100,descent_m:0,max_elev:3100,min_elev:3000},waypoints:[],escape_routes:[],color:'#f97316'};scope.replaceProject({title:'API test',trails:[trail],calc_method:{}});s.stateActions.setActiveGroup('API group');s.stateActions.replaceActiveTrails(['geo-fixture']);s.stateActions.setPrimaryTrail('geo-fixture');await new Promise(r=>setTimeout(r,60));document.querySelector('.map-layers-control').open=true;document.getElementById('geo-service-check').click();for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,30));if(!document.getElementById('geo-service-check').disabled)break;}return document.querySelector('.geo-service-row').textContent;})()''')
    check('configured service detection through real CORS', any(label in state for label in ('增强服务可用', 'Geo API available')),state.strip())
    water=evaluate('''(async()=>{document.getElementById('waterways-load').click();for(let i=0;i<120;i++){await new Promise(r=>setTimeout(r,30));if(!document.getElementById('waterways-load').disabled)break;}return {status:document.getElementById('waterways-status').textContent,count:document.querySelector('.waterways-badge').textContent};})()''')
    check('active-group waterway reaches Fastify and renders OSM row',any(label in water['status'] for label in ('已加载 1 段', '1 waterway segments loaded')) and water['count'].strip()=='1',water)
    api.terminate();api.wait(timeout=10)
    failure=evaluate('''(async()=>{document.getElementById('geo-service-check').click();for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,40));if(!document.getElementById('geo-service-check').disabled)break;}return {status:document.querySelector('.geo-service-row').textContent,rows:window.__HTM_RUNTIME_INSPECTOR__.DATA.trails.length,visible:document.querySelector('.waterways-badge').textContent};})()''')
    check('service shutdown leaves project and rendered cache available',any(label in failure['status'] for label in ('增强服务暂不可用', 'Geo API unavailable')) and failure['rows']==1 and failure['visible'].strip()=='1',failure)
    call('Page.navigate',{'url':f'http://127.0.0.1:{server.server_port}/?studio-test=1'})
    for _ in range(100):
        if evaluate('!!window.__HTM_RUNTIME_INSPECTOR__ && !!document.getElementById("waterways-load") && !document.getElementById("geo-service-check")'):break
        time.sleep(.1)
    check('ordinary static mode starts independently',evaluate('!!window.__HTM_RUNTIME_INSPECTOR__ && !document.getElementById("geo-service-check")'))
finally:
    if ws:ws.close()
    if chrome:chrome.terminate();chrome.wait(timeout=10)
    if api.poll() is None:api.terminate();api.wait(timeout=10)
    server.shutdown();server.server_close();shutil.rmtree(profile,ignore_errors=True)
print(f'结果: {sum(checks)}/{len(checks)} passed')
raise SystemExit(0 if all(checks) else 1)
