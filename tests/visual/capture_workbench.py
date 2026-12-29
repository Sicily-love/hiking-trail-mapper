#!/usr/bin/env python3
"""Capture repeatable Workbench 3 screenshots with real system Chrome."""
import base64
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import websocket

ROOT = Path(__file__).resolve().parents[2]
HTML = Path(os.environ.get("HTM_RELEASE_HTML", ROOT / "hiking-trail-mapper.html"))
SAMPLE = ROOT / "examples/sample-trails/route-variant-simplified.kml"
OUTPUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / "outdoor-route-studio"


def chrome_bin():
    candidates = [
        os.environ.get("CHROME_BIN"),
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ]
    return next((value for value in candidates if value and Path(value).exists()), None)


def free_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


chrome = chrome_bin()
if not chrome:
    raise SystemExit("Chrome not found; set CHROME_BIN")
OUTPUT.mkdir(parents=True, exist_ok=True)
profile = tempfile.mkdtemp(prefix="hiking-visual-")
port = free_port()
process = subprocess.Popen([
    chrome,
    "--headless=new",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-sandbox",
    "--remote-allow-origins=*",
    f"--remote-debugging-port={port}",
    f"--user-data-dir={profile}",
    f"file://{HTML}?studio-test=1",
], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

try:
    targets = None
    for _ in range(50):
        try:
            targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=1).read())
            if targets:
                break
        except Exception:
            time.sleep(0.2)
    if not targets:
        raise RuntimeError("Chrome did not expose a page target")
    pages = [target for target in targets if target.get("type") == "page"]
    page = next((target for target in pages if HTML.name in target.get("url", "")), pages[0])
    ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=30)
    message_id = 0

    def cdp(method, params=None):
        nonlocal_id = None
        global message_id
        message_id += 1
        nonlocal_id = message_id
        payload = {"id": nonlocal_id, "method": method}
        if params:
            payload["params"] = params
        ws.send(json.dumps(payload))
        while True:
            response = json.loads(ws.recv())
            if response.get("id") == nonlocal_id:
                return response

    def evaluate(expression):
        source = json.dumps(expression, ensure_ascii=False)
        expression = f"(function(scope) {{ with(scope) {{ return eval({source}); }} }})(window.__HTM_RUNTIME_INSPECTOR__ || {{}})"
        response = cdp("Runtime.evaluate", {
            "expression": expression,
            "returnByValue": True,
            "awaitPromise": True,
        })
        result = response.get("result", {}).get("result", {})
        if result.get("subtype") == "error":
            raise RuntimeError(result.get("description", "browser evaluation failed"))
        return result.get("value")

    for _ in range(80):
        if evaluate("!!window.__OUTDOOR_ROUTE_STUDIO__?.ready && !!window.__HTM_RUNTIME_INSPECTOR__"):
            break
        time.sleep(0.1)
    else:
        detail = evaluate("({href: location.href, studio: !!window.__OUTDOOR_ROUTE_STUDIO__, inspector: !!window.__HTM_RUNTIME_INSPECTOR__})")
        raise RuntimeError(f"Studio direct runtime did not become ready: {detail}")

    def hide_transient_ui():
        evaluate("document.getElementById('toast')?.style.setProperty('display', 'none', 'important')")

    def wait_for_map_tiles(timeout=8):
        deadline = time.time() + timeout
        while time.time() < deadline:
            status = evaluate("""
              (() => {
                const visible = [...document.querySelectorAll('.leaflet-tile-pane .leaflet-tile')]
                  .filter(tile => {
                    const rect = tile.getBoundingClientRect();
                    const style = getComputedStyle(tile.parentElement);
                    return style.opacity !== '0' && rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight;
                  });
                return {
                  total: visible.length,
                  ready: visible.filter(tile => tile.complete && tile.naturalWidth > 0).length,
                  loading: visible.filter(tile => tile.classList.contains('leaflet-tile-loading')).length,
                };
              })()
            """)
            if status["total"] and status["ready"] == status["total"] and not status["loading"]:
                return status
            time.sleep(0.2)
        return status

    cdp("Page.enable")
    cdp("Runtime.enable")
    time.sleep(2.5)
    sample_b64 = base64.b64encode(SAMPLE.read_bytes()).decode("ascii")
    trail_count = evaluate(f"""
      (async () => {{
        testDriver.replaceTrails([]);
        stateActions.replaceActiveTrails([]);
        const bytes = Uint8Array.from(atob('{sample_b64}'), c => c.charCodeAt(0));
        const file = {{
          name: 'workbench-sample.kml',
          text: async () => new TextDecoder().decode(bytes),
          arrayBuffer: async () => bytes.buffer,
        }};
        await handleFiles([file]);
        document.getElementById('add-trail-modal')?.classList.remove('open');
        resetView();
        return DATA.trails.length;
      }})()
    """)
    if not trail_count:
        raise RuntimeError("Sample KML did not produce a trail")
    time.sleep(1)

    viewports = [
        (1440, 900),
        (1024, 768),
        (768, 1024),
        (430, 932),
        (390, 844),
        (360, 800),
        (320, 568),
        (844, 390),
    ]
    report = []
    for width, height in viewports:
        mobile_workbench = width <= 760 or height <= 520
        cdp("Emulation.setDeviceMetricsOverride", {
            "width": width,
            "height": height,
            "deviceScaleFactor": 1,
            "mobile": mobile_workbench,
        })
        cdp("Emulation.setTouchEmulationEnabled", {
            "enabled": mobile_workbench,
            "maxTouchPoints": 5 if mobile_workbench else 1,
        })
        evaluate(f"""
          (() => {{
            document.getElementById('elev-bar')?.classList.remove('collapsed');
            if({str(mobile_workbench).lower()}) {{
              toggleSidebar(true);
              resetView();
            }} else toggleSidebar(true);
            window.dispatchEvent(new Event('resize'));
          }})()
        """)
        time.sleep(0.5)
        drag_feedback = evaluate("""
          (() => {
            const mini = document.getElementById('primary-mini');
            if(!matchMedia('(pointer:coarse)').matches || !mini || getComputedStyle(mini).display === 'none') {
              return true;
            }
            const rect = mini.getBoundingClientRect();
            const event = (type, x, y) => mini.dispatchEvent(new PointerEvent(type, {
              bubbles:true, cancelable:true, pointerId:41, pointerType:'touch',
              clientX:x, clientY:y, button:0,
            }));
            event('pointerdown', rect.left + 20, rect.top + 20);
            event('pointermove', rect.left + 32, rect.top + 30);
            const active = mini.getAttribute('aria-grabbed') === 'true'
              && mini.classList.contains('dragging');
            event('pointerup', rect.left + 32, rect.top + 30);
            return active
              && mini.getAttribute('aria-grabbed') === 'false'
              && !mini.classList.contains('dragging');
          })()
        """)
        metrics = evaluate("""
          (() => {
            const rect = id => {
              const node = document.getElementById(id);
              if(!node) return null;
              const r = node.getBoundingClientRect();
              return {left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height};
            };
            const buttons = [...document.querySelectorAll('#map-toolbar .tb-btn')];
            const toolbar = rect('map-toolbar');
            const zoomNode = document.querySelector('.leaflet-control-zoom');
            const zoomRect = zoomNode?.getBoundingClientRect();
            const zoom = zoomRect ? {left:zoomRect.left, top:zoomRect.top, right:zoomRect.right, bottom:zoomRect.bottom, width:zoomRect.width, height:zoomRect.height} : null;
            const elevation = rect('elev-bar');
            const map = rect('map');
            const mapStage = document.querySelector('.studio-map-stage')?.getBoundingClientRect();
            const activityRail = document.querySelector('.studio-activity-rail')?.getBoundingClientRect();
            const bottomDock = document.querySelector('.studio-bottom-dock')?.getBoundingClientRect();
            const primaryMini = rect('primary-mini');
            const mobileWorkbench = innerWidth <= 760
              || (matchMedia('(pointer:coarse)').matches && innerHeight <= 520);
            const overlaps = (a, b) => !!a && !!b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            const inside = (inner, outer) => !!inner && !!outer
              && inner.left >= outer.left && inner.right <= outer.right
              && inner.top >= outer.top && inner.bottom <= outer.bottom;
            const visibleTouchTargets = [...document.querySelectorAll(
              '.studio-activity-button,.studio-mode-button,.leaflet-control-zoom a,#elev-toggle,#map-toolbar button'
            )].filter(node => {
              const style = getComputedStyle(node);
              const rect = node.getBoundingClientRect();
              return style.display !== 'none' && style.visibility !== 'hidden'
                && rect.width > 0 && rect.height > 0;
            });
            const modeButtons = [...document.querySelectorAll('.studio-mode-button')];
            const modeRects = modeButtons.map(button => button.getBoundingClientRect());
            const modeButtonsNoOverlap = modeRects.every((candidate, index) => (
              modeRects.every((other, otherIndex) => index === otherIndex || !overlaps(candidate, other))
            ));
            const modeLabelsVisible = modeButtons.every(button => {
              const label = button.querySelector('.studio-mode-label');
              const labelRect = label?.getBoundingClientRect();
              const style = label && getComputedStyle(label);
              return !!labelRect && !!style && label.textContent.trim().length > 0
                && style.display !== 'none' && style.visibility !== 'hidden'
                && labelRect.width > 0 && labelRect.height > 0;
            });
            const addTrail = document.getElementById('add-trail-btn');
            const addTrailStyle = addTrail && getComputedStyle(addTrail);
            const addTrailNextStyle = addTrail?.nextElementSibling && getComputedStyle(addTrail.nextElementSibling);
            return {
              viewport:{width:innerWidth,height:innerHeight},
              toolbar, zoom, sidebar:rect('sidebar'), elevation, primaryMini,
              mapStage:mapStage ? {left:mapStage.left,top:mapStage.top,right:mapStage.right,bottom:mapStage.bottom,width:mapStage.width,height:mapStage.height} : null,
              activityRail:activityRail ? {left:activityRail.left,top:activityRail.top,right:activityRail.right,bottom:activityRail.bottom,width:activityRail.width,height:activityRail.height} : null,
              bottomDock:bottomDock ? {left:bottomDock.left,top:bottomDock.top,right:bottomDock.right,bottom:bottomDock.bottom,width:bottomDock.width,height:bottomDock.height} : null,
              toolbarElevationOverlap:overlaps(toolbar, elevation),
              toolbarZoomOverlap:overlaps(toolbar, zoom),
              toolbarOutOfViewport:!toolbar || toolbar.left < 0 || toolbar.right > innerWidth || toolbar.top < 0 || toolbar.bottom > innerHeight,
              elevationOutOfViewport:!elevation || elevation.left < 0 || elevation.right > innerWidth || elevation.top < 0 || elevation.bottom > innerHeight,
              bodyOverflowX:document.documentElement.scrollWidth > innerWidth,
              buttonOverflow:buttons.some(button => button.scrollWidth > button.clientWidth || button.scrollHeight > button.clientHeight),
              appRuntime:!!HTM_APP,
              mobileResetClosesSidebar:!mobileWorkbench || document.getElementById('sidebar')?.classList.contains('collapsed'),
              primaryMiniCompact:!mobileWorkbench || (!!primaryMini && primaryMini.width <= 224 && primaryMini.height <= 90),
              primaryMiniInsideMap:!mobileWorkbench || inside(primaryMini, map),
              mobileBottomNavValid:!mobileWorkbench || (
                !!activityRail && !!mapStage
                && activityRail.top >= mapStage.bottom - .5
                && activityRail.bottom <= innerHeight + .5
              ),
              mapDockSeparated:!!map && !!bottomDock && map.bottom <= bottomDock.top + .5,
              modeButtonsNoOverlap,
              modeLabelsVisible,
              addTrailSeparatorsClean:!!addTrailStyle
                && parseFloat(addTrailStyle.borderLeftWidth) === 0
                && parseFloat(addTrailStyle.borderRightWidth) === 0
                && (!addTrailNextStyle || parseFloat(addTrailNextStyle.borderLeftWidth) === 0),
              touchTargetsValid:!mobileWorkbench || visibleTouchTargets.every(node => {
                const target = node.getBoundingClientRect();
                return target.width >= 44 && target.height >= 44;
              }),
              touchTargetFailures:visibleTouchTargets
                .map(node => {
                  const target = node.getBoundingClientRect();
                  return {id:node.id || node.className, width:target.width, height:target.height};
                })
                .filter(target => target.width < 44 || target.height < 44),
              touchTargetCount:visibleTouchTargets.length,
            };
          })()
        """)
        metrics["dragFeedbackValid"] = bool(drag_feedback)
        metrics["name"] = f"{width}x{height}"
        report.append(metrics)
        hide_transient_ui()
        wait_for_map_tiles()
        screenshot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
        (OUTPUT / f"workbench-{width}x{height}.png").write_bytes(base64.b64decode(screenshot["result"]["data"]))

    cdp("Emulation.setDeviceMetricsOverride", {"width": 1280, "height": 800, "deviceScaleFactor": 1, "mobile": False})
    waterway_visual_state = evaluate("""
      (async () => {
        const originalFetch = window.fetch;
        const trail = DATA.trails[0];
        const points = trail?.track || [];
        if(points.length < 3) return {valid:false, reason:'missing trail points'};
        const at = ratio => points[Math.min(points.length - 1, Math.floor((points.length - 1) * ratio))];
        const start = at(.15), middle = at(.5), end = at(.82);
        try {
          window.fetch = async (input, init) => {
            if(!String(input).includes('overpass')) return originalFetch(input, init);
            return new Response(JSON.stringify({elements:[
              {type:'way',id:901,tags:{waterway:'river',name:'Visual River'},geometry:[{lat:start[0],lon:start[1]},{lat:middle[0],lon:middle[1]}]},
              {type:'way',id:902,tags:{waterway:'stream',name:'North Creek'},geometry:[{lat:middle[0],lon:middle[1]},{lat:end[0],lon:end[1]}]},
              {type:'way',id:903,tags:{waterway:'stream',name:'Seasonal Creek',intermittent:'yes'},geometry:[{lat:start[0]+.01,lon:start[1]},{lat:middle[0],lon:middle[1]+.01}]},
            ]}), {status:200, headers:{'content-type':'application/json'}});
          };
          document.getElementById('waterways-load')?.click();
          for(let index=0; index<100 && document.getElementById('waterways-load')?.disabled; index += 1) {
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          if(map.getZoom() < 14) {
            map.setZoom(14, {animate:false});
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          const panel = document.querySelector('.waterways-control');
          panel.open = true;
          const rect = panel.getBoundingClientRect();
          return {
            valid:document.getElementById('waterways-status')?.dataset.tone === 'success'
              && document.querySelectorAll('.leaflet-waterways-pane .waterway-line').length >= 2
              && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
            lines:document.querySelectorAll('.leaflet-waterways-pane .waterway-line').length,
            labels:document.querySelectorAll('.waterways-name').length,
            status:document.getElementById('waterways-status')?.textContent,
          };
        } finally {
          window.fetch = originalFetch;
        }
      })()
    """)
    time.sleep(0.3)
    hide_transient_ui()
    waterway_desktop_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-waterways.png").write_bytes(base64.b64decode(waterway_desktop_shot["result"]["data"]))
    cdp("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True})
    evaluate("toggleSidebar(false); window.dispatchEvent(new Event('resize')); map.invalidateSize({pan:false, animate:false})")
    time.sleep(0.3)
    waterway_mobile_state = evaluate("""
      (() => {
        const panel = document.querySelector('.waterways-control');
        panel.open = true;
        const rect = panel.getBoundingClientRect();
        const card = document.getElementById('primary-mini');
        const cardRect = card?.getBoundingClientRect();
        const geometricOverlap = !!cardRect?.width
          && rect.left < cardRect.right && rect.right > cardRect.left
          && rect.top < cardRect.bottom && rect.bottom > cardRect.top;
        const overlapResolved = !geometricOverlap
          || (getComputedStyle(card).opacity === '0' && getComputedStyle(card).pointerEvents === 'none');
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
          && panel.scrollWidth <= panel.clientWidth && overlapResolved;
      })()
    """)
    waterway_mobile_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-waterways-mobile.png").write_bytes(base64.b64decode(waterway_mobile_shot["result"]["data"]))
    evaluate("document.querySelector('.waterways-control').open = false; document.getElementById('waterways-toggle')?.click(); toggleSidebar(true)")

    cdp("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
    time.sleep(0.25)
    evaluate("""
      (async () => {
        const trail = DATA.trails[0];
        if(!trail) return false;
        window.__visualOriginalTrailName = trail.name;
        trailController.renameTrail(
          trail.id,
          '这是一条用于验证侧栏固定宽度与自动省略效果的超长轨迹名称VeryLongTrailNameWithoutSpaces',
        );
        toggleSidebar(true);
        window.dispatchEvent(new Event('resize'));
        map.invalidateSize({pan:false, animate:false});
        await resetView();
        return true;
      })()
    """)
    time.sleep(0.3)
    long_name_state = evaluate("""
      (() => {
        const sidebar = document.getElementById('sidebar');
        const cardName = document.querySelector('#trail-list .trail-name');
        const primaryName = document.getElementById('pc-name');
        const ellipsized = node => !!node
          && getComputedStyle(node).textOverflow === 'ellipsis'
          && getComputedStyle(node).whiteSpace === 'nowrap'
          && node.scrollWidth > node.clientWidth;
        return {
          valid:(sidebar?.getBoundingClientRect().width || 0) >= 300
            && (sidebar?.getBoundingClientRect().width || 0) <= 320
            && ellipsized(cardName) && ellipsized(primaryName),
          sidebarWidth:sidebar?.getBoundingClientRect().width || 0,
          cardEllipsized:ellipsized(cardName),
          primaryEllipsized:ellipsized(primaryName),
        };
      })()
    """)
    time.sleep(0.3)
    hide_transient_ui()
    long_name_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-long-trail-name.png").write_bytes(base64.b64decode(long_name_shot["result"]["data"]))
    evaluate("trailController.renameTrail(DATA.trails[0].id, window.__visualOriginalTrailName)")
    time.sleep(0.2)

    evaluate("document.getElementById('add-trail-btn')?.click()")
    time.sleep(0.2)
    import_dialog_state = evaluate("""
      (() => {
        const modal = document.getElementById('add-trail-modal');
        const card = modal?.querySelector('.modal-card');
        const description = modal?.querySelector('.modal-description')?.textContent.trim() || '';
        const primary = modal?.querySelector('[data-i18n="add.dropPrimary"]')?.textContent.trim() || '';
        const secondary = modal?.querySelector('[data-i18n="add.dropSecondary"]')?.textContent.trim() || '';
        const copy = [description, primary, secondary];
        const copyValid = [
          ['导入轨迹、水系，或恢复项目备份。', '选择或拖入 KML / ZIP', '可一次选择多个文件'],
          ['Import trails, waterways, or restore a project backup.', 'Choose or drop KML / ZIP', 'Select multiple files at once'],
        ].some(expected => expected.every((value, index) => value === copy[index]));
        return !!modal?.classList.contains('open') && !!card
          && card.scrollWidth <= card.clientWidth
          && copyValid;
      })()
    """)
    import_dialog_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-import.png").write_bytes(base64.b64decode(import_dialog_shot["result"]["data"]))
    evaluate("document.getElementById('add-cancel')?.click()")
    time.sleep(0.1)

    cdp("Emulation.setDeviceMetricsOverride", {"width": 1280, "height": 800, "deviceScaleFactor": 1, "mobile": False})
    elevation_collapse_state = evaluate("""
      (() => {
        toggleSidebar(true);
        const toggle = document.getElementById('elev-toggle');
        const panel = document.getElementById('elev-bar');
        if(panel?.classList.contains('collapsed')) toggle?.click();
        const expandedMapHeight = document.getElementById('map')?.getBoundingClientRect().height || 0;
        toggle?.click();
        window.dispatchEvent(new Event('resize'));
        const mapHeight = document.getElementById('map')?.getBoundingClientRect().height || 0;
        const dockHeight = document.querySelector('.studio-bottom-dock')?.getBoundingClientRect().height || 0;
        return {
          collapsed:panel?.classList.contains('collapsed') || false,
          expanded:toggle?.getAttribute('aria-expanded'),
          buttonVisible:!!toggle && getComputedStyle(toggle).display !== 'none',
          compact:dockHeight <= 45,
          mapExpanded:mapHeight > expandedMapHeight + 100,
        };
      })()
    """)
    time.sleep(0.4)
    hide_transient_ui()
    wait_for_map_tiles()
    elevation_collapsed_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-elevation-collapsed.png").write_bytes(base64.b64decode(elevation_collapsed_shot["result"]["data"]))
    evaluate("document.getElementById('elev-toggle')?.click()")
    time.sleep(0.2)

    evaluate("""
      (() => {
        toggleSidebar(true);
        document.getElementById('workbench-activity-groups')?.click();
        window.dispatchEvent(new Event('resize'));
      })()
    """)
    time.sleep(0.4)
    group_state = evaluate("""
      document.getElementById('tab-groups')?.classList.contains('active')
        && document.getElementById('workbench-activity-groups')?.classList.contains('is-active')
        && getComputedStyle(document.getElementById('primary-card')).display === 'none'
        && document.querySelectorAll('#trail-group-list .group-tab').length > 0
    """)
    hide_transient_ui()
    wait_for_map_tiles()
    group_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-trail-groups.png").write_bytes(base64.b64decode(group_shot["result"]["data"]))

    evaluate("""
      (() => {
        measureState.active && measureExit();
        segmentState.active && segmentExit();
        toggleSidebar(true);
        document.querySelector('.tab[data-tab="days"]')?.click();
        window.dispatchEvent(new Event('resize'));
      })()
    """)
    time.sleep(0.5)
    day_state = evaluate("document.querySelectorAll('#tab-days .day-block').length")
    hide_transient_ui()
    wait_for_map_tiles()
    day_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-day-cards.png").write_bytes(base64.b64decode(day_shot["result"]["data"]))

    evaluate("""
      (() => {
        toggleSidebar(false);
        measureEnter();
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        measureState.ptA = pointFromTrackIndex(main.track, Math.floor(main.track.length * 0.18));
        measureState.ptB = pointFromTrackIndex(main.track, Math.floor(main.track.length * 0.72));
        measureCompute();
      })()
    """)
    time.sleep(0.6)
    measure_state = evaluate("""
      (() => {
        const panel = document.getElementById('measure-panel');
        const buttons = [...(panel?.querySelectorAll('button') || [])];
        const visible = node => {
          const rect = node.getBoundingClientRect();
          const style = getComputedStyle(node);
          return style.display !== 'none' && style.visibility !== 'hidden'
            && rect.width > 0 && rect.height > 0
            && rect.left >= 0 && rect.top >= 0
            && rect.right <= innerWidth && rect.bottom <= innerHeight;
        };
        const panelRect = panel?.getBoundingClientRect();
        const center = panelRect && document.elementFromPoint(
          panelRect.left + panelRect.width / 2,
          panelRect.top + panelRect.height / 2,
        );
        const topControl = center?.closest('button,.panel-actions');
        return {
          active:measureState.active && !!measureState.ptA && !!measureState.ptB,
          visible:!!panel && visible(panel),
          buttonCount:buttons.length,
          buttonsVisible:buttons.every(visible),
          rect:panelRect ? {left:panelRect.left, top:panelRect.top, right:panelRect.right, bottom:panelRect.bottom, width:panelRect.width, height:panelRect.height} : null,
          opacity:panel ? getComputedStyle(panel).opacity : null,
          topElement:topControl ? `${topControl.tagName.toLowerCase()}#${topControl.id}.${topControl.className}` : null,
        };
      })()
    """)
    hide_transient_ui()
    wait_for_map_tiles()
    measure_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-measure.png").write_bytes(base64.b64decode(measure_shot["result"]["data"]))

    evaluate("""
      (() => {
        measureExit();
        segmentEnter();
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        segmentState.points = HTM_CORE.segmentIndexesToPoints(
          main.track,
          [0, Math.floor(main.track.length * 0.46), main.track.length - 1],
        );
        updateSegmentUI();
      })()
    """)
    time.sleep(0.6)
    segment_state = evaluate("segmentState.active && segmentState.points.length === 3 && document.querySelectorAll('#segment-list .segment-day-card').length === 2")
    hide_transient_ui()
    wait_for_map_tiles()
    segment_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-segment.png").write_bytes(base64.b64decode(segment_shot["result"]["data"]))

    evaluate("""
      (() => {
        segmentExit();
        addEscapeEnter();
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        const pointA = main.track[Math.floor(main.track.length * 0.22)];
        const pointB = main.track[Math.floor(main.track.length * 0.64)];
        dispatchRuntimeInteraction('escape', {type:'tap', latlng:{lat:pointA[0], lng:pointA[1]}});
        dispatchRuntimeInteraction('escape', {type:'tap', latlng:{lat:pointB[0], lng:pointB[1]}});
      })()
    """)
    time.sleep(0.6)
    escape_state = evaluate("""
      (() => {
        const panel = document.getElementById('addescape-panel');
        const rect = panel?.getBoundingClientRect();
        const result = document.getElementById('addescape-result');
        const buttons = [...(panel?.querySelectorAll('.escape-actions button') || [])];
        return !!addEscapeState.active && !!addEscapeState._pending
          && !!panel && getComputedStyle(panel).display !== 'none'
          && !!result && getComputedStyle(result).display !== 'none'
          && panel.scrollHeight <= panel.clientHeight + 1
          && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight
          && buttons.length === 3;
      })()
    """)
    hide_transient_ui()
    wait_for_map_tiles()
    escape_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-escape-plan.png").write_bytes(base64.b64decode(escape_shot["result"]["data"]))
    evaluate("interactionManager.cancel('visual-regression')")

    evaluate("""
      (() => {
        enterAddWaypointMode({announce:false});
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        const point = main.track[Math.floor(main.track.length * 0.35)];
        dispatchRuntimeInteraction('waypoint', {
          type:'tap', source:'visual-regression', latlng:{lat:point[0], lng:point[1]}, requireNear:true,
        });
      })()
    """)
    time.sleep(0.3)
    waypoint_dialog_state = evaluate("""
      (() => {
        const dialog = document.querySelector('dialog.workbench-dialog[open]');
        const surface = dialog?.querySelector('.workbench-dialog__surface');
        const select = dialog?.querySelector('#manual-waypoint-tag');
        const preview = dialog?.querySelector('.waypoint-type-select-preview');
        if(select) {
          select.value = 'fork';
          select.dispatchEvent(new Event('change', {bubbles:true}));
        }
        const symbol = preview?.querySelector('svg.waypoint-symbol');
        const previewRect = preview?.getBoundingClientRect();
        const symbolRect = symbol?.getBoundingClientRect();
        const rect = surface?.getBoundingClientRect();
        return !!dialog && !!surface && select instanceof HTMLSelectElement
          && select.options.length === 13
          && ['fork','warn','other'].every(tag => [...select.options].some(option => option.value === tag))
          && symbol?.getAttribute('data-lucide') === 'git-fork'
          && Math.abs(symbolRect.width - 16) < .5
          && Math.abs(symbolRect.height - 16) < .5
          && Math.abs((symbolRect.left + symbolRect.width / 2) - (previewRect.left + previewRect.width / 2)) < .5
          && Math.abs((symbolRect.top + symbolRect.height / 2) - (previewRect.top + previewRect.height / 2)) < .5
          && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight
          && surface.scrollWidth <= surface.clientWidth;
      })()
    """)
    waypoint_dialog_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-waypoint-types.png").write_bytes(base64.b64decode(waypoint_dialog_shot["result"]["data"]))
    evaluate("document.querySelector('dialog.workbench-dialog[open] .workbench-dialog__actions .workbench-dialog__button:not([type=\"submit\"])')?.click()")
    time.sleep(0.1)

    waypoint_card_state = evaluate("""
      (async () => {
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        const waypoint = main?.waypoints?.find(item => item.tag !== 'camp') || main?.waypoints?.[0];
        if(!waypoint) return false;
        stateActions.setDisplay('showLabel', true);
        stateActions.setVisibleTag(waypoint.tag || 'other', true);
        setMapMode('waypoint');
        drawWaypoints();
        for(let attempt=0; attempt<20 && !wpMarkers[`${main.id}#${waypoint.id}`]; attempt++) {
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
        const marker = waypoint ? wpMarkers[`${main.id}#${waypoint.id}`] : null;
        if(!marker) return false;
        marker.fire('click', {
          originalEvent:{clientX:innerWidth * .58, clientY:innerHeight * .34, stopPropagation(){}},
        });
        const card = document.getElementById('wp-photo-tip');
        const rect = card?.getBoundingClientRect();
        return !!card && !!rect
          && getComputedStyle(card).display !== 'none'
          && !!card.querySelector('.waypoint-card__close')
          && !!card.querySelector('.waypoint-card__title')
          && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight;
      })()
    """)
    wait_for_map_tiles()
    waypoint_card_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-waypoint-card.png").write_bytes(base64.b64decode(waypoint_card_shot["result"]["data"]))
    evaluate("document.querySelector('#wp-photo-tip .waypoint-card__close')?.click()")
    time.sleep(0.1)

    camp_weather_started = evaluate("""
      (() => {
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        const camp = main?.waypoints?.find(item => item.tag === 'camp');
        const marker = camp ? wpMarkers[`${main.id}#${camp.id}`] : null;
        if(!marker) return false;
        window.__visualOriginalFetch = window.fetch;
        window.fetch = async input => {
          if(!String(input).startsWith('https://api.open-meteo.com/v1/forecast')) {
            return window.__visualOriginalFetch(input);
          }
          return {
            ok:true,
            status:200,
            json:async () => ({
              elevation:Math.round(camp.elev || 4300),
              timezone:'Asia/Shanghai',
              timezone_abbreviation:'GMT+8',
              current:{time:'2026-09-04T12:00',temperature_2m:3.4,apparent_temperature:-1.2,weather_code:71,wind_speed_10m:19,wind_gusts_10m:34},
              hourly:{
                time:Array.from({length:169}, (_, i) => new Date(Date.UTC(2026,8,4,i)).toISOString().slice(0,16)),
                temperature_2m:Array.from({length:169}, (_, i) => Math.round(4 * Math.sin(i / 4))),
                weather_code:Array(169).fill(61),
                precipitation_probability:Array.from({length:169}, (_, i) => i % 24 >= 13 && i % 24 <= 17 ? 90 : 10),
                precipitation:Array.from({length:169}, (_, i) => i % 24 === 14 ? 3 : 0),
                rain:Array.from({length:169}, (_, i) => i % 24 === 14 ? 2.3 : 0),
                showers:Array.from({length:169}, (_, i) => i % 24 === 14 ? 0.7 : 0),
                snowfall:Array.from({length:169}, (_, i) => i % 24 === 15 ? 0.2 : 0),
                wind_speed_10m:Array.from({length:169}, (_, i) => i % 24 === 14 ? 50 : 10 + i % 12),
                wind_gusts_10m:Array.from({length:169}, (_, i) => i % 24 === 14 ? 70 : 20 + i % 12),
              },
              daily:{
                time:['2026-09-04','2026-09-05','2026-09-06','2026-09-07','2026-09-08','2026-09-09','2026-09-10'],
                weather_code:[71,2,61,3,0,80,95],
                temperature_2m_max:[6,8,7,9,10,8,5],
                temperature_2m_min:[-2,-1,0,1,2,0,-3],
                precipitation_probability_max:[80,20,65,15,5,75,90],
                precipitation_sum:[6,0,4,0,0,8,12],
                snowfall_sum:[3,0,0,0,0,0,5],
                wind_speed_10m_max:[31,20,24,18,16,28,40],
                wind_gusts_10m_max:[52,36,44,30,28,48,68],
              },
            }),
          };
        };
        marker.fire('click', {
          originalEvent:{clientX:innerWidth * .64, clientY:innerHeight * .34, stopPropagation(){}},
        });
        document.querySelector('#wp-photo-tip .camp-weather__load')?.click();
        return true;
      })()
    """)
    time.sleep(0.35)
    camp_weather_state = evaluate("""
      (() => {
        const inspect = () => {
          const card = document.getElementById('wp-photo-tip');
          const weather = card?.querySelector('.camp-weather[data-state="ready"]');
          const rect = card?.getBoundingClientRect();
          const links = [...(weather?.querySelectorAll('.camp-weather__sources a') || [])];
          const rows = [...(weather?.querySelectorAll('.camp-weather-day') || [])];
          const overlaps = (left, right) => {
            const a = left.getBoundingClientRect();
            const b = right.getBoundingClientRect();
            return a.left < b.right - .5 && a.right > b.left + .5
              && a.top < b.bottom - .5 && a.bottom > b.top + .5;
          };
          const separate = nodes => nodes.every((node, index) =>
            nodes.slice(index + 1).every(other => !overlaps(node, other))
          );
          const currentReadings = [...(weather?.querySelectorAll('.camp-weather-current__detail > .camp-weather-reading') || [])];
          const hourlyRows = [...(weather?.querySelectorAll('.camp-weather-hour') || [])];
          const hourlyNoOverlap = hourlyRows.length > 0 && hourlyRows.every(row => {
            const metrics = [...row.querySelectorAll('.camp-weather-reading')];
            const overview = [...row.querySelector('.camp-weather-hour__overview').children];
            return metrics.length === 3 && separate(metrics) && separate(overview)
              && metrics.every(metric => separate([...metric.children]));
          });
          const noOverlap = currentReadings.length === 3
            && separate(currentReadings)
            && rows.every(row => {
              const overview = [
                row.querySelector('.camp-weather-day__date'),
                row.querySelector('.camp-weather-day__summary'),
                row.querySelector('.camp-weather-day__temperature'),
              ].filter(Boolean);
              const readings = [...row.querySelectorAll('.camp-weather-day__metrics > .camp-weather-reading')];
              return overview.length === 3 && readings.length === 4
                && separate(overview) && separate(readings);
            });
          const overflowNodes = [
            weather,
            weather?.querySelector('.camp-weather-current__detail'),
            ...rows,
            ...rows.map(row => row.querySelector('.camp-weather-day__metrics')),
            ...hourlyRows,
            ...hourlyRows.flatMap(row => [...row.querySelectorAll('.camp-weather-hour__metrics, .camp-weather-reading')]),
          ].filter(Boolean);
          const noHorizontalOverflow = overflowNodes.every(node => node.scrollWidth <= node.clientWidth + 1);
          const valid = !!weather && !!rect
            && rows.length === 7
            && weather.textContent.includes('Open-Meteo')
            && links.some(link => link.href.includes('windy.com'))
            && links.some(link => link.href.includes('meteoblue.com'))
            && rect.left >= 0 && rect.top >= 0
            && rect.right <= innerWidth && rect.bottom <= innerHeight
            && card.scrollWidth <= card.clientWidth
            && noOverlap && noHorizontalOverflow && hourlyNoOverlap;
          return {valid, noOverlap, noHorizontalOverflow, hourlyNoOverlap, rowCount:rows.length, hourlyRows:hourlyRows.length};
        };
        window.__visualInspectCampWeather = inspect;
        return inspect();
      })()
    """)
    camp_weather_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-camp-weather.png").write_bytes(base64.b64decode(camp_weather_shot["result"]["data"]))
    evaluate("""
      (() => {
        document.querySelector('#wp-photo-tip .waypoint-card__close')?.click();
        if(window.__visualOriginalFetch) window.fetch = window.__visualOriginalFetch;
        delete window.__visualOriginalFetch;
      })()
    """)
    time.sleep(0.1)

    cdp("Emulation.setDeviceMetricsOverride", {"width": 360, "height": 800, "deviceScaleFactor": 1, "mobile": True})
    cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
    evaluate("""
      (() => {
        toggleSidebar(false);
        const elevation = document.getElementById('elev-bar');
        if(elevation && !elevation.classList.contains('collapsed')) document.getElementById('elev-toggle')?.click();
        window.dispatchEvent(new Event('resize'));
        map.invalidateSize({pan:false, animate:false});
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        const camp = main?.waypoints?.find(item => item.tag === 'camp');
        const marker = camp ? wpMarkers[`${main.id}#${camp.id}`] : null;
        marker?.fire('click', {
          originalEvent:{clientX:innerWidth * .55, clientY:innerHeight * .3, stopPropagation(){}},
        });
        document.querySelector('#wp-photo-tip .camp-weather__load')?.click();
      })()
    """)
    time.sleep(0.35)
    evaluate("""
      (() => {
        const card = document.getElementById('wp-photo-tip');
        const toolbar = card?.querySelector('.camp-weather-hourly__toolbar');
        if(card && toolbar) card.scrollTop += toolbar.getBoundingClientRect().top - card.getBoundingClientRect().top - 12;
      })()
    """)
    mobile_camp_weather_state = evaluate("window.__visualInspectCampWeather?.()")
    mobile_camp_weather_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-camp-weather-mobile.png").write_bytes(base64.b64decode(mobile_camp_weather_shot["result"]["data"]))
    evaluate("document.querySelector('#wp-photo-tip .waypoint-card__close')?.click()")
    cdp("Emulation.setDeviceMetricsOverride", {"width": 1280, "height": 800, "deviceScaleFactor": 1, "mobile": False})
    cdp("Emulation.setTouchEmulationEnabled", {"enabled": False, "maxTouchPoints": 1})
    evaluate("""
      (() => {
        const elevation = document.getElementById('elev-bar');
        if(elevation?.classList.contains('collapsed')) document.getElementById('elev-toggle')?.click();
        window.dispatchEvent(new Event('resize'));
        map.invalidateSize({pan:false, animate:false});
        delete window.__visualInspectCampWeather;
      })()
    """)
    time.sleep(0.2)

    evaluate("""
      (() => {
        window.__visualDialogPromise = window.__OUTDOOR_ROUTE_STUDIO__?.dialogs.prompt({
          title:'Rename trail',
          message:'Update the route name used across the workspace.',
          inputLabel:'Trail name',
          value:'Genie Ranch + V Route',
          required:true,
          selectOnOpen:true,
          confirmLabel:'Save',
          cancelLabel:'Cancel',
        });
        return true;
      })()
    """)
    time.sleep(0.3)
    dialog_state = evaluate("""
      (() => {
        const dialog = document.querySelector('dialog.workbench-dialog[open]');
        const surface = dialog?.querySelector('.workbench-dialog__surface');
        const input = dialog?.querySelector('input');
        const rect = surface?.getBoundingClientRect();
        return !!dialog && !!surface && !!input
          && document.activeElement === input
          && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight
          && surface.scrollWidth <= surface.clientWidth;
      })()
    """)
    dialog_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-dialog.png").write_bytes(base64.b64decode(dialog_shot["result"]["data"]))
    evaluate("document.querySelector('dialog.workbench-dialog[open] .workbench-dialog__button--secondary')?.click()")
    time.sleep(0.1)

    evaluate("""
      (() => {
        const archive = HTM_CORE.createProjectArchive({
          project:DATA,
          state,
          appVersion:APP_VERSION,
          exportedAt:'2026-08-10T00:00:00.000Z',
        });
        const model = HTM_APP.buildProjectRestorePreview(archive, {
          language:'zh', archiveBytes:16_252_928, migratedFrom:1,
        });
        window.__visualRestoreDialogPromise = window.__OUTDOOR_ROUTE_STUDIO__?.dialogs.content(model);
        return true;
      })()
    """)
    time.sleep(0.3)
    restore_dialog_state = evaluate("""
      (() => {
        const dialog = document.querySelector('dialog.workbench-dialog[open]');
        const surface = dialog?.querySelector('.workbench-dialog__surface');
        const rows = [...(dialog?.querySelectorAll('.workbench-dialog__metrics') || [])];
        const rect = surface?.getBoundingClientRect();
        return !!dialog && !!surface && rows.length === 2
          && dialog.textContent.includes('轨迹 / 轨迹点')
          && dialog.textContent.includes('schema 1 → 2')
          && !!dialog.querySelector('.workbench-dialog__button--danger')
          && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight
          && surface.scrollWidth <= surface.clientWidth;
      })()
    """)
    restore_dialog_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-project-restore.png").write_bytes(base64.b64decode(restore_dialog_shot["result"]["data"]))
    evaluate("document.querySelector('dialog.workbench-dialog[open] .workbench-dialog__button--secondary')?.click()")
    time.sleep(0.1)

    evaluate("""
      (() => {
        const source = DATA.trails[0];
        const fixture = JSON.parse(JSON.stringify(source));
        fixture.id = 'visual-stitch-fixture';
        fixture.name = 'Stitch range fixture';
        fixture.track.reverse();
        fixture.waypoints = [];
        testDriver.addTrail(fixture);
        window.__visualStitchPromise = window.__OUTDOOR_ROUTE_STUDIO__.commands.dispatch('trail.stitch');
        return true;
      })()
    """)
    time.sleep(0.3)
    stitch_dialog_state = evaluate("""
      (() => {
        const dialog = document.querySelector('dialog.workbench-dialog[open]');
        const surface = dialog?.querySelector('.workbench-dialog__surface');
        const body = dialog?.querySelector('.workbench-dialog__body');
        const rows = [...(dialog?.querySelectorAll('.stitch-trail-row') || [])];
        const rect = surface?.getBoundingClientRect();
        return !!dialog && !!surface && rows.length === 2
          && rows.every(row => row.querySelector('.stitch-trail-check'))
          && rows.every(row => !row.querySelector('.stitch-trail-check').checked)
          && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight
          && surface.scrollWidth <= surface.clientWidth
          && body.scrollWidth <= body.clientWidth;
      })()
    """)
    stitch_dialog_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-stitch-sources.png").write_bytes(base64.b64decode(stitch_dialog_shot["result"]["data"]))
    evaluate("""
      (async () => {
        document.querySelectorAll('dialog.workbench-dialog[open] .stitch-trail-check').forEach(input => { input.checked = true; });
        document.querySelector('dialog.workbench-dialog[open] .workbench-dialog__button--primary')?.click();
        await window.__visualStitchPromise;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const endpointLabels = stitchLayer.getLayers()
          .filter(layer => layer._stitchRole === 'endpoint')
          .map(layer => layer._icon?.textContent?.trim());
        const endpointOffsets = new Set(stitchLayer.getLayers()
          .filter(layer => layer._stitchRole === 'endpoint')
          .map(layer => {
            const icon = layer._icon?.querySelector('.stitch-endpoint-marker');
            return `${icon?.style.getPropertyValue('--stitch-offset-x')}:${icon?.style.getPropertyValue('--stitch-offset-y')}`;
          }));
        const selectedId = stitchState.selectedPartId;
        const activeLine = stitchLayer.getLayers().find(layer =>
          layer._stitchRole === 'selection' && layer._stitchPartId === selectedId);
        window.__visualStitchWorkbenchValid = document.getElementById('stitch-panel')?.classList.contains('is-open')
          && document.querySelectorAll('.stitch-part-card').length === 2
          && ['1A','1B','2A','2B'].every(label => endpointLabels.includes(label))
          && endpointOffsets.size > 1
          && activeLine?.options?.weight >= 8
          && activeLine?.options?.opacity === 1;
      })()
    """)
    time.sleep(0.4)
    wait_for_map_tiles()
    stitch_editor_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-stitch-editor.png").write_bytes(base64.b64decode(stitch_editor_shot["result"]["data"]))
    evaluate("""
      (async () => {
        await requestStitchExit(true);
        testDriver.removeTrail('visual-stitch-fixture');
      })()
    """)
    time.sleep(0.1)
    stitch_dialog_state = bool(stitch_dialog_state and evaluate("!!window.__visualStitchWorkbenchValid"))

    evaluate("""
      (() => {
        const existing = document.getElementById('toast');
        existing?.style.removeProperty('display');
        showToast('轨迹已保存，提示文字清晰可读', 'info', 5000);
      })()
    """)
    time.sleep(0.3)
    toast_state = evaluate("""
      (() => {
        const toast = document.getElementById('toast');
        const dock = document.querySelector('.studio-bottom-dock');
        const rect = toast?.getBoundingClientRect();
        const dockRect = dock?.getBoundingClientRect();
        const style = toast ? getComputedStyle(toast) : null;
        const rgb = value => (value?.match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
        const luminance = value => {
          const channels = rgb(value).map(channel => {
            const normalized = channel / 255;
            return normalized <= .03928
              ? normalized / 12.92
              : ((normalized + .055) / 1.055) ** 2.4;
          });
          return channels.length === 3
            ? .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]
            : 0;
        };
        const foreground = luminance(style?.color);
        const background = luminance(style?.backgroundColor);
        const contrast = (Math.max(foreground, background) + .05)
          / (Math.min(foreground, background) + .05);
        return {
          visible:!!toast && toast.classList.contains('is-visible') && style.visibility === 'visible',
          readable:parseFloat(style?.fontSize || '0') >= 13
            && contrast >= 4.5,
          clearsDock:!!rect && !!dockRect && rect.bottom <= dockRect.top - 8,
          inViewport:!!rect && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0,
          semantic:toast?.getAttribute('role') === 'status' && toast?.getAttribute('aria-live') === 'polite',
        };
      })()
    """)
    toast_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-toast.png").write_bytes(base64.b64decode(toast_shot["result"]["data"]))
    hide_transient_ui()

    cdp("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True})
    cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
    evaluate("toggleSidebar(true)")
    time.sleep(0.4)
    sheet_state = evaluate("""
      (() => {
        const sidebar = document.getElementById('sidebar')?.getBoundingClientRect();
        const rail = document.querySelector('.studio-activity-rail')?.getBoundingClientRect();
        const heading = document.querySelector('#sidebar .sidebar-heading')?.getBoundingClientRect();
        const close = document.getElementById('sidebar-close')?.getBoundingClientRect();
        return !!sidebar && !!rail && !!heading && !!close
          && sidebar.left >= 0 && sidebar.right <= innerWidth
          && sidebar.bottom <= rail.top + .5
          && heading.top >= sidebar.top && heading.bottom <= sidebar.bottom
          && close.width >= 44 && close.height >= 44;
      })()
    """)
    hide_transient_ui()
    wait_for_map_tiles()
    sheet = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-390x844-sheet.png").write_bytes(base64.b64decode(sheet["result"]["data"]))
    evaluate("toggleSidebar(false)")
    time.sleep(0.35)
    mobile_overlay_state = evaluate("""
      (() => {
        const mapRect = document.getElementById('map')?.getBoundingClientRect();
        const marker = Object.values(wpMarkers)[0];
        if(!mapRect || !marker) return {valid:false, reason:'missing-map-or-marker'};
        marker.fire('click', {
          originalEvent:{clientX:innerWidth - 2, clientY:mapRect.bottom - 2, stopPropagation(){}},
        });
        const card = document.getElementById('wp-photo-tip');
        const cardRect = card?.getBoundingClientRect();
        const closeRect = card?.querySelector('.waypoint-card__close')?.getBoundingClientRect();
        const cardValid = !!cardRect && !!closeRect
          && cardRect.left >= mapRect.left && cardRect.right <= mapRect.right
          && cardRect.top >= mapRect.top && cardRect.bottom <= mapRect.bottom
          && closeRect.width >= 44 && closeRect.height >= 44
          && card.scrollWidth <= card.clientWidth;
        card?.querySelector('.waypoint-card__close')?.click();

        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        const index = Math.floor(main.track.length * .5);
        showTooltip(
          {originalEvent:{clientX:2, clientY:mapRect.bottom - 2}},
          main.track[index],
          main.track[Math.min(main.track.length - 1, index + 1)],
          main,
        );
        const tooltip = document.getElementById('tooltip');
        const tooltipRect = tooltip?.getBoundingClientRect();
        const tooltipValid = !!tooltipRect
          && tooltipRect.left >= mapRect.left && tooltipRect.right <= mapRect.right
          && tooltipRect.top >= mapRect.top && tooltipRect.bottom <= mapRect.bottom
          && tooltip.scrollWidth <= tooltip.clientWidth;
        return {valid:cardValid && tooltipValid, cardValid, tooltipValid};
      })()
    """)
    mobile_overlay_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-map-overlays-mobile.png").write_bytes(base64.b64decode(mobile_overlay_shot["result"]["data"]))
    evaluate("hideTooltip()")
    evaluate("""
      (() => {
        toggleSidebar(false);
        segmentEnter();
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        segmentState.points = HTM_CORE.segmentIndexesToPoints(
          main.track,
          [0, Math.floor(main.track.length * 0.46), main.track.length - 1],
        );
        updateSegmentUI();
        return true;
      })()
    """)
    time.sleep(0.4)
    mobile_segment_state = evaluate("""
      (() => {
        const panel = document.getElementById('segment-panel');
        const dock = document.querySelector('.studio-bottom-dock');
        const rect = panel?.getBoundingClientRect();
        const dockRect = dock?.getBoundingClientRect();
        const buttons = [...(panel?.querySelectorAll('.panel-actions button') || [])];
        return {
          active:!!segmentState.active,
          inViewport:!!rect && rect.left >= 0 && rect.top >= 0
            && rect.right <= innerWidth && rect.bottom <= innerHeight,
          clearsDock:!!rect && !!dockRect && rect.bottom <= dockRect.top - 8,
          noOverflow:!!panel && panel.scrollWidth <= panel.clientWidth,
          scrollWidth:panel?.scrollWidth ?? null,
          clientWidth:panel?.clientWidth ?? null,
          buttonCount:buttons.length,
          buttonHeights:buttons.map(button => button.getBoundingClientRect().height),
          rect:rect ? {left:rect.left, top:rect.top, right:rect.right, bottom:rect.bottom} : null,
          dockTop:dockRect?.top ?? null,
        };
      })()
    """)
    mobile_segment_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-segment-mobile.png").write_bytes(base64.b64decode(mobile_segment_shot["result"]["data"]))
    evaluate("""
      (() => {
        segmentExit();
        toggleSidebar(false);
        addEscapeEnter();
        const main = DATA.trails.find(trail => trail.id === state.primaryTrailId);
        const pointA = main.track[Math.floor(main.track.length * 0.22)];
        const pointB = main.track[Math.floor(main.track.length * 0.64)];
        dispatchRuntimeInteraction('escape', {type:'tap', latlng:{lat:pointA[0], lng:pointA[1]}});
        dispatchRuntimeInteraction('escape', {type:'tap', latlng:{lat:pointB[0], lng:pointB[1]}});
        return true;
      })()
    """)
    time.sleep(0.4)
    mobile_escape_state = evaluate("""
      (() => {
        const panel = document.getElementById('addescape-panel');
        const rect = panel?.getBoundingClientRect();
        const buttons = [...(panel?.querySelectorAll('.escape-actions button') || [])];
        return !!addEscapeState.active && !!addEscapeState._pending && !!rect
          && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight
          && panel.scrollWidth <= panel.clientWidth
          && buttons.length === 3
          && buttons.every(button => {
            const target = button.getBoundingClientRect();
            return target.height >= 44 && button.scrollWidth <= button.clientWidth;
          });
      })()
    """)
    mobile_escape_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-escape-plan-mobile.png").write_bytes(base64.b64decode(mobile_escape_shot["result"]["data"]))
    evaluate("interactionManager.cancel('visual-regression')")
    time.sleep(0.1)
    evaluate("""
      (() => {
        window.__visualMobileDialogPromise = window.__OUTDOOR_ROUTE_STUDIO__?.dialogs.confirm({
          title:'Clear project?',
          message:'This removes every trail, waypoint, and itinerary from the current workspace.',
          confirmLabel:'Clear project',
          cancelLabel:'Keep project',
          tone:'danger',
        });
        return true;
      })()
    """)
    time.sleep(0.3)
    mobile_dialog_state = evaluate("""
      (() => {
        const dialog = document.querySelector('dialog.workbench-dialog[open]');
        const surface = dialog?.querySelector('.workbench-dialog__surface');
        const actions = dialog?.querySelector('.workbench-dialog__actions');
        const buttons = [...(dialog?.querySelectorAll('.workbench-dialog__button') || [])];
        const rect = surface?.getBoundingClientRect();
        return !!dialog && !!surface && !!actions && buttons.length === 2
          && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight
          && surface.scrollWidth <= surface.clientWidth
          && actions.scrollWidth <= actions.clientWidth
          && buttons.every(button => button.scrollWidth <= button.clientWidth);
      })()
    """)
    mobile_dialog_shot = cdp("Page.captureScreenshot", {"format": "png", "fromSurface": True})
    (OUTPUT / "workbench-dialog-mobile.png").write_bytes(base64.b64decode(mobile_dialog_shot["result"]["data"]))
    evaluate("document.querySelector('dialog.workbench-dialog[open] .workbench-dialog__button--secondary')?.click()")
    time.sleep(0.1)
    (OUTPUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    invalid = [item["name"] for item in report if item["bodyOverflowX"] or item["buttonOverflow"] or item["toolbarElevationOverlap"] or item["toolbarZoomOverlap"] or item["toolbarOutOfViewport"] or item["elevationOutOfViewport"] or not item["appRuntime"] or not item["mobileResetClosesSidebar"] or not item["primaryMiniCompact"] or not item["primaryMiniInsideMap"] or not item["mobileBottomNavValid"] or not item["mapDockSeparated"] or not item["modeButtonsNoOverlap"] or not item["modeLabelsVisible"] or not item["addTrailSeparatorsClean"] or not item["touchTargetsValid"] or not item["dragFeedbackValid"]]
    elevation_collapse_valid = all([
        elevation_collapse_state.get("collapsed"),
        elevation_collapse_state.get("expanded") == "false",
        elevation_collapse_state.get("buttonVisible"),
        elevation_collapse_state.get("compact"),
        elevation_collapse_state.get("mapExpanded"),
    ])
    measure_state_valid = all([
        measure_state.get("active"),
        measure_state.get("visible"),
        measure_state.get("buttonCount") == 3,
        measure_state.get("buttonsVisible"),
        measure_state.get("opacity") != "0",
        measure_state.get("topElement", "").startswith(("button#measure-", "div#.panel-actions")),
    ])
    mobile_segment_valid = all([
        mobile_segment_state.get("active"),
        mobile_segment_state.get("inViewport"),
        mobile_segment_state.get("clearsDock"),
        mobile_segment_state.get("noOverflow"),
        mobile_segment_state.get("buttonCount") == 3,
        all(height >= 44 for height in mobile_segment_state.get("buttonHeights", [])),
    ])
    toast_state_valid = all(toast_state.values())
    if not waterway_visual_state.get("valid") or not waterway_mobile_state or not long_name_state.get("valid") or not import_dialog_state or not group_state or not day_state or not measure_state_valid or not segment_state or not mobile_segment_valid or not escape_state or not mobile_escape_state or not waypoint_dialog_state or not waypoint_card_state or not camp_weather_started or not (camp_weather_state and camp_weather_state.get("valid")) or not (mobile_camp_weather_state and mobile_camp_weather_state.get("valid")) or not mobile_overlay_state.get("valid") or not dialog_state or not restore_dialog_state or not stitch_dialog_state or not toast_state_valid or not mobile_dialog_state or not elevation_collapse_valid or not sheet_state:
        invalid.append("interaction-states")
    if invalid:
        print(json.dumps({
            "longName":long_name_state,
            "waterways":waterway_visual_state,
            "waterwaysMobile":bool(waterway_mobile_state),
            "importDialog":bool(import_dialog_state),
            "group":bool(group_state),
            "day":bool(day_state),
            "measure":measure_state,
            "segment":bool(segment_state),
            "mobileSegment":mobile_segment_state,
            "escape":bool(escape_state),
            "mobileEscape":bool(mobile_escape_state),
            "waypointDialog":bool(waypoint_dialog_state),
            "waypointCard":bool(waypoint_card_state),
            "campWeather":camp_weather_state,
            "mobileCampWeather":mobile_camp_weather_state,
            "mobileOverlay":mobile_overlay_state,
            "dialog":bool(dialog_state),
            "restoreDialog":bool(restore_dialog_state),
            "stitchDialog":bool(stitch_dialog_state),
            "toast":toast_state,
            "mobileDialog":bool(mobile_dialog_state),
            "mobileSheet":bool(sheet_state),
            "elevationCollapse":elevation_collapse_valid,
        }, ensure_ascii=False))
        raise RuntimeError(f"Visual layout contract failed: {', '.join(invalid)}")
    ws.close()
    print(OUTPUT)
    print(json.dumps({"measure":measure_state}, ensure_ascii=False))
    print(json.dumps(report, ensure_ascii=False))
finally:
    process.terminate()
    try:
        process.wait(timeout=3)
    except subprocess.TimeoutExpired:
        process.kill()
    shutil.rmtree(profile, ignore_errors=True)
