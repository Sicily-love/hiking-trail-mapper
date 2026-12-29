import type {MapRenderer, MapRendererEvents, MapScene, MapPointMarker} from '../features/map/renderer.ts';
import type {LeafletNamespace} from '../app/runtime/types.ts';
import {createLeafletTrackRenderer} from '../adapters/leaflet.ts';
import {createLeafletWaterwaysLayer} from '../adapters/leaflet-waterways.ts';
import type {TrackLatLng} from '../features/map/render-model.ts';
import {drawMapLabels,exportCanvas,visibleMapLabels} from './labels.ts';
import {SATELLITE_URL} from './satellite.ts';

export function createLeafletPreviewRenderer(root:HTMLElement,L:LeafletNamespace,events:MapRendererEvents):MapRenderer {
  const map=L.map(root,{preferCanvas:true,zoomControl:true,attributionControl:true}).setView([29.74,99.65],11);
  const tile=L.tileLayer(SATELLITE_URL,{attribution:'© Esri',maxZoom:18,crossOrigin:true});
  const tracks=L.layerGroup().addTo(map), network=L.layerGroup().addTo(map), overlays=L.layerGroup().addTo(map);
  const trackRenderer=createLeafletTrackRenderer({leaflet:L,trackLayer:tracks,networkLayer:network,requestFrame:requestAnimationFrame,cancelFrame:cancelAnimationFrame,
    interactionBlocked:()=>false,onHover:()=>{},onHoverEnd:()=>{},onInspectPoint:(event,model)=>{events.select([event.latlng.lat,event.latlng.lng],model.trail.id);},onSelectTrail:()=>{}});
  const water=createLeafletWaterwaysLayer(document,L,map);
  let scene:MapScene|null=null;
  let trackModel:MapScene['tracks']|null=null;
  let waterModel:MapScene['waterways']|null=null;
  const markers=new Map<string,{marker:any;model:MapPointMarker;label:HTMLElement}>();
  const labels=L.layerGroup().addTo(map);
  let satellite=false;
  let destroyed=false;
  const renderer:MapRenderer={engine:'leaflet',ready:()=>Promise.resolve(),render(next){
    scene=next;
    if(trackModel!==next.tracks){trackRenderer.render(next.tracks);trackModel=next.tracks;}
    if(waterModel!==next.waterways){water.render({...next.waterways,showNames:false});waterModel=next.waterways;}
    overlays.clearLayers();for(const line of next.overlays)if(line.points.length>1)L.polyline(line.points,{color:line.color,weight:line.width,dashArray:line.dashed?'6,5':undefined,interactive:false}).addTo(overlays);
    updateMarkers(next.markers);updateLabels();
  },fit(points,padding){if(points.length)map.fitBounds(L.latLngBounds(points),{paddingTopLeft:[padding.left,padding.top],paddingBottomRight:[padding.right,padding.bottom],maxZoom:15,animate:false});},
  resize(){map.invalidateSize({animate:false});updateLabels();},
  project(position){const p=map.latLngToContainerPoint(position);return {x:p.x,y:p.y};},
  unproject(point){const p=map.containerPointToLatLng([point.x,point.y]);return [p.lat,p.lng];},
  setSatellite(visible){satellite=visible;if(visible)tile.addTo(map);else tile.remove();},
  async exportImage(){
    if(!scene)throw new Error('No map scene');
    const canvas=document.createElement('canvas');canvas.width=root.clientWidth;canvas.height=root.clientHeight;
    const ctx=canvas.getContext('2d')!;ctx.fillStyle='#253b40';ctx.fillRect(0,0,canvas.width,canvas.height);
    if(satellite){const rect=root.getBoundingClientRect();for(const img of root.querySelectorAll<HTMLImageElement>('.leaflet-tile-loaded')){if(!img.complete||!img.naturalWidth)continue;const box=img.getBoundingClientRect();ctx.drawImage(img,box.left-rect.left,box.top-rect.top,box.width,box.height);}}
    const draw=(points:readonly TrackLatLng[],color:string,width:number,opacity:number,dashed:boolean)=>{
      if(points.length<2)return;ctx.globalAlpha=opacity;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.setLineDash(dashed?[6,5]:[]);ctx.beginPath();points.forEach((point,i)=>{const p=renderer.project(point);if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);});ctx.stroke();ctx.globalAlpha=1;ctx.setLineDash([]);
    };
    if(scene.waterways.enabled)for(const row of scene.waterways.rows)if(row.kind==='river'||map.getZoom()>=12)draw(row.points,row.kind==='river'?'#28b7ed':'#74d9f6',row.kind==='river'?3:1.5,scene.waterways.opacity,row.intermittent);
    for(const line of scene.tracks.polylines){const paths=Array.isArray(line.latLngs[0]?.[0])?line.latLngs as TrackLatLng[][]:[line.latLngs as TrackLatLng[]];for(const path of paths)draw(path,String(line.lineStyle.color||'#64748b'),Number(line.lineStyle.weight||2),Number(line.lineStyle.opacity??1),!!line.lineStyle.dashArray);}
    for(const line of scene.overlays)draw(line.points,line.color,line.width,1,!!line.dashed);
    drawMapLabels(ctx,renderer,scene.markers,visibleMapLabels(renderer,canvas.width,canvas.height,scene.markers,scene.waterways,map.getZoom()));
    ctx.font='11px system-ui';ctx.fillStyle='#fff';ctx.fillText('© Esri · © OpenStreetMap contributors',10,canvas.height-12);
    return exportCanvas(canvas);
  },destroy(){if(destroyed)return;destroyed=true;trackRenderer.dispose();water.destroy();map.remove();}};
  const updateMarkers=(next:readonly MapPointMarker[])=>{
    const ids=new Set(next.map(model=>model.id));for(const [id,entry]of markers)if(!ids.has(id)){entry.marker.remove();markers.delete(id);}
    for(const model of next){const current=markers.get(model.id);if(current){current.marker.setLatLng(model.position);current.label.textContent=model.label;current.model=model;continue;}
      const el=document.createElement('div');el.className='preview-map-point';el.style.setProperty('--point-color',model.color);el.dataset.markerId=model.id;const label=document.createElement('span');label.className='preview-map-label';label.textContent=model.label;el.append(label);
      const marker=L.marker(model.position,{icon:L.divIcon({html:el,className:'preview-leaflet-point',iconSize:[14,14],iconAnchor:[7,7]}),draggable:!!model.draggable}).addTo(map);
      const drag=(committed:boolean)=>{const p=marker.getLatLng();const snapped=events.dragMarker(model.id,[p.lat,p.lng],committed);if(snapped)marker.setLatLng(snapped);};marker.on('drag',()=>drag(false));marker.on('dragend',()=>drag(true));markers.set(model.id,{marker,model,label});
    }
  };
  const updateLabels=()=>{if(!scene||destroyed)return;const visible=visibleMapLabels(renderer,root.clientWidth,root.clientHeight,scene.markers,scene.waterways,map.getZoom());const ids=new Set(visible.map(label=>label.id));for(const [id,entry]of markers)entry.label.hidden=!ids.has(id);labels.clearLayers();for(const label of visible)if(!label.point){const el=document.createElement('div');el.className='preview-map-label preview-river-label';el.textContent=label.label;L.marker(label.position,{interactive:false,icon:L.divIcon({className:'preview-leaflet-label',html:el,iconSize:[1,1]})}).addTo(labels);}};
  map.on('moveend zoomend',()=>{if(scene){water.render({...scene.waterways,showNames:false});updateLabels();}});
  map.on('click',(event:any)=>events.select([event.latlng.lat,event.latlng.lng]));
  return renderer;
}
