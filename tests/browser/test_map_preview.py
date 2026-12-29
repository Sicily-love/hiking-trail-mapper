#!/usr/bin/env python3
"""Exercise both preview adapters in real Chrome with WebGL enabled and measure a common scene."""
import base64
import struct
import zlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import websocket

ROOT = Path(__file__).resolve().parents[2]
HTML = Path(os.environ.get('HTM_MAP_PREVIEW_HTML', ROOT / 'dist-preview/map-preview.html'))
CHROME = next((str(path) for path in [os.environ.get('CHROME_BIN'), shutil.which('google-chrome'), shutil.which('chromium'), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] if path and Path(path).exists()), None)
if not CHROME or not HTML.is_file():
    raise SystemExit('Chrome and the map preview release are required')


def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


profile = tempfile.mkdtemp(prefix='ors-map-preview-')
port = free_port()
server = ThreadingHTTPServer(('127.0.0.1', 0), lambda *a, **kw: QuietHandler(*a, directory=str(HTML.parent), **kw))
threading.Thread(target=server.serve_forever, daemon=True).start()
http_url = f'http://127.0.0.1:{server.server_port}/{HTML.name}?preview-test=1'
file_url = HTML.as_uri() + '?preview-test=1'
flags = ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--remote-allow-origins=*', '--enable-precise-memory-info', '--js-flags=--expose-gc', '--window-size=1440,900']
if os.environ.get('HTM_PREVIEW_SWIFTSHADER') == '1':
    flags += ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
process = subprocess.Popen([CHROME, *flags, f'--remote-debugging-port={port}', f'--user-data-dir={profile}', file_url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
connection = None
checks = []
metrics = {}


def check(name, condition, details=None):
    checks.append(bool(condition))
    print(f"  {'✓' if condition else '✗'} {name}" + (f' · {details}' if details is not None else ''), flush=True)


try:
    for _ in range(100):
        try:
            targets = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=1).read())
            page = next(target for target in targets if target['type'] == 'page')
            break
        except Exception:
            time.sleep(.1)
    else:
        raise RuntimeError('Chrome not reachable')
    connection = websocket.create_connection(page['webSocketDebuggerUrl'], timeout=60)
    message_id = 0

    def call(method, params=None):
        global message_id
        message_id += 1
        connection.send(json.dumps({'id':message_id, 'method':method, 'params':params or {}}))
        while True:
            reply = json.loads(connection.recv())
            if reply.get('method') == 'Fetch.requestPaused':
                global raster_hits
                raster_hits += 1
                request_id=reply['params']['requestId']
                connection.send(json.dumps({'id':-raster_hits,'method':'Fetch.fulfillRequest','params':{'requestId':request_id,'responseCode':200,'responseHeaders':[{'name':'Content-Type','value':'image/png'},{'name':'Access-Control-Allow-Origin','value':'*'}],'body':base64.b64encode(tile_png).decode()}}))
                continue
            if reply.get('id') == message_id:
                if 'error' in reply:
                    raise RuntimeError(str(reply['error']))
                return reply.get('result', {})

    def evaluate(expression):
        result = call('Runtime.evaluate', {'expression':expression, 'returnByValue':True, 'awaitPromise':True})
        if 'exceptionDetails' in result:
            raise RuntimeError(str(result['exceptionDetails']))
        return result.get('result',{}).get('value')

    def wait_ready():
        for _ in range(180):
            result = evaluate('window.__ORS_MAP_PREVIEW_TEST__?.stats()')
            if result and result['ready']:
                return result
            time.sleep(.1)
        raise RuntimeError('Preview did not become ready: ' + str(evaluate('document.body.innerText.slice(0,1200)')))

    def settle():
        evaluate('new Promise(resolve=>setTimeout(resolve,250))')

    # Produce a deterministic 256px raster tile locally. Both engines exercise their actual
    # raster source while the test avoids external imagery latency and service limits.
    def png_chunk(kind, data):
        return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
    tile_pixel=bytes([64,94,65])*256
    tile_png=b'\x89PNG\r\n\x1a\n'+png_chunk(b'IHDR',struct.pack('>IIBBBBB',256,256,8,2,0,0,0))+png_chunk(b'IDAT',zlib.compress((b'\x00'+tile_pixel)*256))+png_chunk(b'IEND',b'')
    raster_hits=0

    def test_raster(engine):
        global message_id,raster_hits
        call('Fetch.enable',{'patterns':[{'urlPattern':'*arcgisonline.com*','requestStage':'Request'}]})
        # Handle intercepted browser tile requests inside the normal CDP response loop.
        evaluate("[...document.querySelectorAll('label')].find(label=>label.textContent.includes('卫星底图')).querySelector('input').click()")
        evaluate('new Promise(resolve=>setTimeout(resolve,800))')
        check(f'{engine} satellite tiles requested',raster_hits>0,raster_hits)
        check(f'{engine} satellite PNG export',evaluate('__ORS_MAP_PREVIEW_TEST__.export()')['size']>5000)
        evaluate("[...document.querySelectorAll('label')].find(label=>label.textContent.includes('卫星底图')).querySelector('input').click()")
        call('Fetch.disable')
        raster_hits=0


    initial = wait_ready()
    check('file:// starts with MapLibre WebGL', initial['engine']=='maplibre', initial)
    if initial['engine'] != 'maplibre':
        raise RuntimeError('WebGL unavailable')
    gpu = evaluate('''(()=>{const c=document.createElement('canvas');const gl=c.getContext('webgl2')||c.getContext('webgl');const ext=gl?.getExtension('WEBGL_debug_renderer_info');return gl?{version:gl.getParameter(gl.VERSION),renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)}:null;})()''')
    check('WebGL context', bool(gpu), gpu)
    metrics['gpu'] = gpu
    check('labels and endpoints rendered', initial['labels']>0 and initial['markers']>=5)
    alignment = evaluate('''(()=>{const marker=document.querySelector('[data-marker-id="B"]');const box=marker.getBoundingClientRect(),map=document.querySelector('.preview-map').getBoundingClientRect(),point=__ORS_MAP_PREVIEW_TEST__.project(__ORS_MAP_PREVIEW_TEST__.marker());return Math.hypot(box.x+box.width/2-map.x-point.x,box.y+box.height/2-map.y-point.y);})()''')
    check('MapLibre marker aligned to projected track point',alignment<3,alignment)
    roundtrip = evaluate('''(()=>{const p=__ORS_MAP_PREVIEW_TEST__; const target=p.sample().point;const actual=p.unproject(p.project(target));return Math.max(Math.abs(target[0]-actual[0]),Math.abs(target[1]-actual[1]));})()''')
    check('MapLibre latitude/longitude projection roundtrip', roundtrip<0.00002,roundtrip)
    check('MapLibre PNG export', evaluate('__ORS_MAP_PREVIEW_TEST__.export()')['size']>5000)
    if os.environ.get('HTM_PREVIEW_SCREENSHOT'):
        image = call('Page.captureScreenshot', {'format':'png'})['data']
        Path(os.environ['HTM_PREVIEW_SCREENSHOT']).write_bytes(base64.b64decode(image))

    # Compare the two engines against identical view, geometry, and interaction inputs.
    for engine in ('maplibre','leaflet'):
        if engine != initial['engine']:
            evaluate(f"__ORS_MAP_PREVIEW_TEST__.setEngine('{engine}')")
        state=wait_ready()
        check(f'{engine} selected',state['engine']==engine)
        result=evaluate('''(async()=>{const p=__ORS_MAP_PREVIEW_TEST__;let start=performance.now();p.loadLarge();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const first=performance.now()-start;await new Promise(r=>setTimeout(r,600));let heap=performance.memory?.usedJSHeapSize;start=performance.now();p.setMode('day');await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const modeMs=performance.now()-start;await new Promise(r=>setTimeout(r,400));if(window.gc)window.gc();return {...p.stats(),firstMs:first,modeMs,heapBytes:heap,stableHeapBytes:performance.memory?.usedJSHeapSize};})()''')
        metrics[engine]=result
        check(f'{engine} 216k shared fixture, bounded display',result['points']==216000 and 0<result['rendered']<=60000,result)
        check(f'{engine} PNG on large scene',evaluate('__ORS_MAP_PREVIEW_TEST__.export()')['size']>5000)
        test_raster(engine)
        # Reset via actual controls before pointer and touch checks.
        evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='恢复样例').click()")
        settle()
        marker=evaluate('''(()=>{const el=document.querySelector('[data-marker-id="B"]');const r=el.getBoundingClientRect(); const map=document.querySelector('.preview-map').getBoundingClientRect();const dst=__ORS_MAP_PREVIEW_TEST__.project(__ORS_MAP_PREVIEW_TEST__.sample().point);return {x:r.x+r.width/2,y:r.y+r.height/2,dx:map.x+dst.x,dy:map.y+dst.y,b:__ORS_MAP_PREVIEW_TEST__.sample().b};})()''')
        call('Input.dispatchMouseEvent',{'type':'mouseMoved','x':marker['x'],'y':marker['y']})
        call('Input.dispatchMouseEvent',{'type':'mousePressed','button':'left','buttons':1,'clickCount':1,'x':marker['x'],'y':marker['y']})
        for i in range(1,9):
            call('Input.dispatchMouseEvent',{'type':'mouseMoved','button':'left','buttons':1,'x':marker['x']+(marker['dx']-marker['x'])*i/8,'y':marker['y']+(marker['dy']-marker['y'])*i/8})
        call('Input.dispatchMouseEvent',{'type':'mouseReleased','button':'left','clickCount':1,'x':marker['dx'],'y':marker['dy']})
        settle()
        after=evaluate('__ORS_MAP_PREVIEW_TEST__.sample().b')
        check(f'{engine} drag and snap B to track',after!=marker['b'],f"{marker['b']} → {after}")
    call('Emulation.setDeviceMetricsOverride',{'width':390,'height':844,'deviceScaleFactor':2,'mobile':True})
    call('Emulation.setTouchEmulationEnabled',{'enabled':True,'maxTouchPoints':5})
    evaluate("__ORS_MAP_PREVIEW_TEST__.setEngine('maplibre')")
    mobile=wait_ready()
    evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='恢复样例').click()")
    settle()
    layout=evaluate('''(()=>{const map=document.querySelector('.preview-map').getBoundingClientRect();const side=document.querySelector('.preview-sidebar').getBoundingClientRect();return {width:map.width,height:map.height,side:side.height,overflow:document.documentElement.scrollWidth>innerWidth};})()''')
    check('390px mobile responsive map',mobile['engine']=='maplibre' and layout['width']>=380 and layout['height']>200 and not layout['overflow'],layout)
    marker=evaluate('''(()=>{const r=document.querySelector('[data-marker-id="B"]').getBoundingClientRect();const map=document.querySelector('.preview-map').getBoundingClientRect();const dst=__ORS_MAP_PREVIEW_TEST__.project(__ORS_MAP_PREVIEW_TEST__.sample().point);return {x:r.x+r.width/2,y:r.y+r.height/2,dx:map.x+dst.x,dy:map.y+dst.y,b:__ORS_MAP_PREVIEW_TEST__.sample().b};})()''')
    call('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':marker['x'],'y':marker['y']}]})
    for i in range(1,9):
        call('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':marker['x']+(marker['dx']-marker['x'])*i/8,'y':marker['y']+(marker['dy']-marker['y'])*i/8}]})
    call('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    settle()
    after=evaluate('__ORS_MAP_PREVIEW_TEST__.sample().b')
    check('MapLibre touch drag on mobile',after!=marker['b'],f"{marker['b']} → {after}")
    if os.environ.get('HTM_PREVIEW_SCREENSHOT'):
        image=call('Page.captureScreenshot',{'format':'png'})['data']
        path=Path(os.environ['HTM_PREVIEW_SCREENSHOT']);path.with_name(path.stem+'-mobile.png').write_bytes(base64.b64decode(image))
    call('Page.navigate',{'url':http_url})
    hosted=wait_ready();check('HTTP hosted MapLibre starts',hosted['engine']=='maplibre')
    print(json.dumps(metrics,ensure_ascii=False),flush=True)
finally:
    if connection:connection.close()
    process.terminate()
    try:process.wait(timeout=5)
    except subprocess.TimeoutExpired:process.kill();process.wait(timeout=5)
    server.shutdown();server.server_close();shutil.rmtree(profile,ignore_errors=True)

print(f'结果: {sum(checks)}/{len(checks)} passed')
raise SystemExit(0 if all(checks) else 1)
