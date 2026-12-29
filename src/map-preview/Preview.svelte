<script lang="ts">
  import {onMount} from 'svelte';
  import type {MapRenderer, MapRendererEvents} from '../features/map/renderer.ts';
  import type {TrackLatLng, TrackRenderModel} from '../features/map/render-model.ts';
  import type {Trail} from '../core/project-model.ts';
  import {parseWaterways,type Waterway} from '../core/waterways.ts';
  import {parseProjectArchive} from '../core/project-archive.ts';
  import {rebuildProjectDerivedData} from '../core/project-derivations.ts';
  import {createKmlProjectBuilder} from '../features/files/kml-project-builder.ts';
  import {createMapLibreRenderer} from './maplibre.ts';
  import {createLeafletPreviewRenderer} from './leaflet.ts';
  import type {LeafletNamespace} from '../app/runtime/types.ts';
  import {buildPreviewTracks, samplePreview,previewMarkers,previewRange,nearestPreviewPoint,positionOf} from './scene.ts';

  const sample=samplePreview();
  let trails=$state.raw<Trail[]>(sample.trails);
  let waterways=$state.raw<Waterway[]>(sample.waterways);
  let primary=$state(sample.trails[0].id);
  let current=$derived(trails.find(trail=>trail.id===primary) || trails[0]);
  let requested=$state<'maplibre'|'leaflet'>('maplibre');
  let engine=$state<'maplibre'|'leaflet'>('maplibre');
  let mode=$state<'elev'|'day'>('elev');
  let previewDay=$state<number|null>(null);
  let showEscape=$state(false);
  let availableDays=$derived([...new Set(current.track.map(point=>Number(point[5])||1))].sort((a,b)=>a-b));
  let waterEnabled=$state(true), names=$state(true), opacity=$state(.85), satellite=$state(false);
  let a=$state(80),b=$state(600);
  let viewport:HTMLElement;
  let trackFile:HTMLInputElement,waterFile:HTMLInputElement;
  let status=$state('正在初始化地图…');
  let busy=$state(true);
  let imported=$state(false);
  let waterImported=$state(false);
  let trackModel:TrackRenderModel|null=null;
  let renderer:MapRenderer|null=null;
  let generation=0;
  let destroyed=false;
  let count=$derived(trails.reduce((sum,trail)=>sum+trail.track.length,0));
  let range=$derived(previewRange(current,a,b));
  let width=$state(1000);
  let lastBuild=$state(0);
  let startMs=$state(0);
  const url=new URL(location.href);
  if(url.searchParams.get('engine')==='leaflet') requested='leaflet';
  const testMode=url.searchParams.has('preview-test');
  const mapEvents:MapRendererEvents={
    select(position,trailId){
      if(trailId && trailId!==primary){selectTrail(trailId);return;}
      const nearest=nearestPreviewPoint(current,position); b=nearest; render();
      status=`B · ${current.track[nearest][0].toFixed(5)}, ${current.track[nearest][1].toFixed(5)}`;
    },
    dragMarker(id,position,committed){
      const nearest=nearestPreviewPoint(current,position);
      if(id==='A')a=nearest;else if(id==='B')b=nearest;
      if(committed)status='测距端点已吸附至轨迹';
      render();return positionOf(current.track[nearest]);
    },
    error(message){if(satellite)status='地图资源暂不可用';else if(busy)console.warn('Map preview:',message);},
  };
  function render(rebuild=false){
    if(!renderer)return;
    if(rebuild || !trackModel){const start=performance.now();trackModel=buildPreviewTracks(trails,primary,mode,width);lastBuild=performance.now()-start;}
    const measured=previewRange(current,a,b,previewDay);
    if(showEscape)for(const route of current.escape_routes||[])if(route.line.length>1)measured.overlays.push({id:`escape:${route.id}`,points:route.line,color:'#f29c97',width:4,dashed:true});
    renderer.render({tracks:trackModel,waterways:{enabled:waterEnabled,rows:waterways,showNames:names,opacity},markers:previewMarkers(current,a,b),overlays:measured.overlays});
  }
  function fit(){renderer?.fit(trails.flatMap(trail=>trail.track.map(positionOf)),{left:34,right:34,top:44,bottom:40});}
  async function switchEngine(next:'maplibre'|'leaflet'){
    const epoch=++generation;
    busy=true;status='正在初始化地图…';requested=next;
    renderer?.destroy();renderer=null;viewport.replaceChildren();trackModel=null;
    const start=performance.now();
    let candidate:MapRenderer|null=null;
    try {
      candidate=next==='maplibre'?createMapLibreRenderer(viewport,mapEvents):createLeafletPreviewRenderer(viewport,(window as unknown as {L:LeafletNamespace}).L,mapEvents);
      renderer=candidate;await candidate.ready();
      if(destroyed || epoch!==generation){candidate.destroy();return;}
      engine=next;renderer.setSatellite(satellite); render(true);fit();startMs=performance.now()-start;status=next==='maplibre'?'MapLibre WebGL 已就绪':'Leaflet 已就绪';
    }catch(error){
      candidate?.destroy();if(destroyed||epoch!==generation)return;renderer=null;viewport.replaceChildren();
      if(next==='maplibre'){await switchEngine('leaflet');status='WebGL 初始化失败，已切换 Leaflet';return;}
      status=error instanceof Error?error.message:'地图初始化失败';
    }finally{if(epoch===generation)busy=false;}
  }
  function selectTrail(id:string){primary=id;previewDay=null;const trail=trails.find(item=>item.id===id)!;a=0;b=trail.track.length-1;render(true);}
  function replaceTrails(next:Trail[],isImported:boolean){
    if(!next.length)throw new Error('文件中没有可用轨迹');
    trails=next;primary=next[0].id;previewDay=null;a=Math.floor((next[0].track.length-1)*.15);b=Math.floor((next[0].track.length-1)*.75);imported=isImported;render(true);fit();
  }
  async function loadTrack(){
    const file=trackFile.files?.[0]; if(!file)return;
    try{
      if(file.size>128*1024*1024)throw new Error('文件过大');
      const text=await file.text();
      if(file.name.toLowerCase().endsWith('.kml')){
        const builder=createKmlProjectBuilder({readTrails:()=>[],readAutoGenerateEscape:()=>false});const parsed=builder.parseAndProcessKml(text,file.name) as Trail|null;
        if(!parsed||parsed.track.length<2)throw new Error('KML 中没有可用轨迹');replaceTrails([{...parsed,group:'导入'}],true);
      }else{
        const result=parseProjectArchive(text);if(!result.ok)throw new Error(result.message);
        const restored=rebuildProjectDerivedData(result.archive.project);replaceTrails(restored.trails.filter(trail=>trail.track.length>1) as unknown as Trail[],true);
      }
      if(!waterImported){waterways=[];render();}
      status=`已读取 ${file.name}`;
    }catch(error){status=error instanceof Error?error.message:'导入失败';}finally{trackFile.value='';}
  }
  async function loadWater(){
    const file=waterFile.files?.[0];if(!file)return;
    try{if(file.size>4_000_000)throw new Error('水系文件超过 4 MB');const rows=parseWaterways(JSON.parse(await file.text()));if(rows.length>3000)throw new Error('水系数据过多');waterways=rows;waterImported=true;render();status=`已读取 ${rows.length} 段水系`;}
    catch(error){status=error instanceof Error?error.message:'水系导入失败';}finally{waterFile.value='';}
  }
  async function download(){
    try{if(!renderer)return;const blob=await renderer.exportImage();const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`ors-map-${engine}.png`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status='地图 PNG 已生成';}catch(error){status=`导出失败 · ${error instanceof Error?error.message:''}`;}
  }
  function resetSample(large=false){const data=large?samplePreview(12,18000):samplePreview();waterways=data.waterways;waterImported=false;replaceTrails(data.trails,false);status=large?'已载入 216,000 点性能样本':'已载入地图样例';}
  onMount(()=>{
    const observer=new ResizeObserver(()=>{const newWidth=viewport.clientWidth;const changed=(width<600)!==(newWidth<600);width=newWidth;renderer?.resize();if(changed)render(true);});observer.observe(viewport);
    void switchEngine(requested);
    if(testMode)Object.assign(window,{__ORS_MAP_PREVIEW_TEST__:{
      loadLarge:()=>resetSample(true), setEngine:switchEngine, setMode:(next:'elev'|'day')=>{mode=next;render(true);},fit,
      stats:()=>({engine,ready:!!renderer&&!busy,points:count,rendered:trackModel?.renderedPoints,lines:trackModel?.polylines.length,buildMs:lastBuild,startMs,range:range.label,markers:viewport.querySelectorAll('[data-marker-id]').length,labels:[...viewport.querySelectorAll<HTMLElement>('.preview-map-label')].filter(el=>!el.hidden).length}),
      project:(point:TrackLatLng)=>renderer?.project(point),unproject:(point:{x:number;y:number})=>renderer?.unproject(point),
      export:async()=>{const blob=await renderer?.exportImage();return {size:blob?.size,type:blob?.type};},
      marker:()=>positionOf(current.track[b]),sample:()=>({point:positionOf(current.track[Math.floor(current.track.length/2)]),a,b}),
    }});
    return ()=>{destroyed=true;generation++;observer.disconnect();renderer?.destroy();};
  });
</script>

<div class="preview-shell">
  <header class="preview-top"><div><a href={location.protocol==='file:' ? '../hiking-trail-mapper.html' : './index.html'} class="preview-back">‹ Outdoor Route Studio</a><h1>地图引擎验证</h1></div><span class="preview-engine-pill">{engine === 'maplibre' ? 'MapLibre · WebGL' : 'Leaflet'}</span></header>
  <div class="preview-workspace">
    <aside class="preview-sidebar">
      <section><h2>地图引擎</h2><div class="preview-segmented"><button type="button" aria-pressed={engine==='maplibre'} disabled={busy} onclick={()=>switchEngine('maplibre')}>MapLibre</button><button type="button" aria-pressed={engine==='leaflet'} disabled={busy} onclick={()=>switchEngine('leaflet')}>Leaflet</button></div></section>
      <section><h2>数据</h2><div class="preview-data"><b>{trails.length} 条轨迹</b><span>{count.toLocaleString()} 个点</span><small>{imported?'导入数据 · 仅本页': '合成测试样本'}</small></div><div class="preview-actions"><button type="button" onclick={()=>trackFile.click()} disabled={busy}>导入 KML / 项目</button><button type="button" onclick={()=>waterFile.click()} disabled={busy}>导入水系 JSON</button><button type="button" onclick={()=>resetSample()} disabled={busy}>恢复样例</button><button type="button" onclick={()=>resetSample(true)} disabled={busy}>21.6 万点</button></div><input bind:this={trackFile} type="file" accept=".kml,.json" onchange={loadTrack} hidden><input bind:this={waterFile} type="file" accept=".json" onchange={loadWater} hidden></section>
      <section><h2>图层</h2><label><span>卫星底图 · Esri</span><input type="checkbox" bind:checked={satellite} onchange={()=>renderer?.setSatellite(satellite)}></label><label><span>河流水系</span><input type="checkbox" bind:checked={waterEnabled} onchange={()=>render()}></label><label><span>河流名称</span><input type="checkbox" bind:checked={names} onchange={()=>render()}></label><label><span>水系强度</span><input type="range" min=".25" max="1" step=".05" bind:value={opacity} oninput={()=>render()}></label><div class="preview-segmented"><button type="button" aria-pressed={mode==='elev'} onclick={()=>{mode='elev';render(true);}}>海拔</button><button type="button" aria-pressed={mode==='day'} onclick={()=>{mode='day';render(true);}}>Day</button></div></section>
      <section><h2>轨迹测距</h2><label class="preview-select"><span>主轨迹</span><select value={primary} onchange={event=>selectTrail(event.currentTarget.value)}>{#each trails as trail}<option value={trail.id}>{trail.name}</option>{/each}</select></label><label class="preview-select"><span>Day 预览</span><select value={previewDay ?? ''} onchange={event=>{previewDay=event.currentTarget.value ? Number(event.currentTarget.value):null;render();}}><option value="">全部</option>{#each availableDays as day}<option value={day}>D{day}</option>{/each}</select></label>{#if current.escape_routes?.length}<label><span>显示下撤方案</span><input type="checkbox" bind:checked={showEscape} onchange={()=>render()}></label>{/if}<strong class="preview-range">{range.label}</strong><small>拖动 A / B 或点击轨迹选择端点</small></section>
      <div class="preview-actions"><button type="button" onclick={fit} disabled={busy}>复位视角</button><button type="button" class="preview-primary" onclick={download} disabled={busy}>导出 PNG</button></div>
      <p class="preview-status" role="status">{status}</p>
    </aside>
    <main class="preview-main"><div class="preview-map" bind:this={viewport}></div><div class="preview-map-info"><span>{imported?'用户轨迹':'测试样本 · 非真实路线'}</span><span>{Math.round(lastBuild)} ms 模型构建</span></div></main>
  </div>
</div>
