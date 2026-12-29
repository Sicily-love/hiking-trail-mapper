import {Map as GLMap, Marker, LngLatBounds, NavigationControl, type GeoJSONSource, type LineLayerSpecification, type StyleSpecification} from 'maplibre-gl';
import type {MapRenderer, MapRendererEvents, MapScene, MapPointMarker} from '../features/map/renderer.ts';
import type {TrackLatLng} from '../features/map/render-model.ts';
import {emptyLines, lngLat, trackFeatures, waterwayFeatures, overlayFeatures} from './geojson.ts';
import {drawMapLabels,exportCanvas,visibleMapLabels} from './labels.ts';

import {SATELLITE_URL} from './satellite.ts';
function lineLayer(id:string,source:string,dashed:boolean,paint:LineLayerSpecification['paint'], minzoom?:number):LineLayerSpecification {
  return {id,type:'line',source,filter:['==',['get','dashed'],dashed],minzoom,layout:{'line-cap':'round','line-join':'round','line-sort-key':['coalesce',['get','order'],0]},paint:{...paint,...(dashed?{'line-dasharray':[2,2]}:{})}};
}
const trackPaint:LineLayerSpecification['paint']={'line-color':['get','color'],'line-width':['get','width'],'line-opacity':['coalesce',['get','opacity'],1]};
const waterPaint:LineLayerSpecification['paint']={'line-color':['match',['get','kind'],'river','#28b7ed','#74d9f6'],'line-width':['interpolate',['linear'],['zoom'],8,1,14,['match',['get','kind'],'river',3,1.8]],'line-opacity':.85};
const style = ():StyleSpecification => ({version:8,sources:{sat:{type:'raster',tiles:[SATELLITE_URL],tileSize:256,maxzoom:18,attribution:'© Esri'},water:{type:'geojson',data:emptyLines(),attribution:'© OpenStreetMap contributors'},tracks:{type:'geojson',data:emptyLines()},overlays:{type:'geojson',data:emptyLines()}},layers:[
  {id:'background',type:'background',paint:{'background-color':'#253b40'}},
  {id:'sat',type:'raster',source:'sat',layout:{visibility:'none'}},
  ...[false,true].flatMap(dashed=>['river','stream'].map(kind=>({...lineLayer(`water-${kind}-${dashed}`,'water',dashed,waterPaint,kind==='river'?8:11.5),filter:['all',['==',['get','kind'],kind],['==',['get','dashed'],dashed]] as LineLayerSpecification['filter']}))),
  ...[false,true].map(dashed=>lineLayer(`tracks-${dashed}`,'tracks',dashed,trackPaint)),
  ...[false,true].map(dashed=>lineLayer(`overlays-${dashed}`,'overlays',dashed,trackPaint)),
]});

export function createMapLibreRenderer(root:HTMLElement, events:MapRendererEvents):MapRenderer {
  const map = new GLMap({container:root,style:style(),center:[99.65,29.74],zoom:11,canvasContextAttributes:{preserveDrawingBuffer:true},attributionControl:{compact:true},dragRotate:false,pitchWithRotate:false,maxPitch:0,renderWorldCopies:false});
  map.addControl(new NavigationControl({showCompass:false}),'top-right');
  map.touchZoomRotate.disableRotation();
  let scene:MapScene|null=null;
  let destroyed=false;
  let initialized=false;
  let waterRows:MapScene['waterways']['rows']|null=null;
  let previous = new Map<string|number,string>();
  let trackModel:MapScene['tracks']|null=null;
  const markers=new Map<string,{marker:Marker;model:MapPointMarker;label:HTMLElement}>();
  const riverLabels=new Map<string,Marker>();
  const readyPromise=new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('MapLibre initialization timed out')),12000);
    map.once('load',()=>{clearTimeout(timer);initialized=true;resolve();});
    map.on('error',event=>events.error(event.error.message));
  });
  const renderer:MapRenderer={
    engine:'maplibre',ready:()=>readyPromise,
    render(next) {
      scene=next;
      if(!initialized || destroyed) return;
      if(trackModel!==next.tracks) {
        const features=trackFeatures(next.tracks);
        const signatures=new Map(features.features.map(feature=>[feature.id!,String(feature.properties?.signature || JSON.stringify(feature.geometry))+':'+feature.properties?.order]));
        const remove=[...previous.keys()].filter(id=>!signatures.has(id)||previous.get(id)!==signatures.get(id));
        const add=features.features.filter(feature=>previous.get(feature.id!)!==signatures.get(feature.id!));
        const source=map.getSource('tracks') as GeoJSONSource;
        if(previous.size && (remove.length||add.length)) source.updateData({remove,add});
        else if(!previous.size) source.setData(features);
        previous=signatures;trackModel=next.tracks;
      }
      if(waterRows!==next.waterways.rows) { (map.getSource('water') as GeoJSONSource).setData(waterwayFeatures(next.waterways.rows)); waterRows=next.waterways.rows; }
      for(const dashed of [false,true]) for(const kind of ['river','stream']) {
        const layer=`water-${kind}-${dashed}`;
        map.setLayoutProperty(layer,'visibility',next.waterways.enabled?'visible':'none');
        map.setPaintProperty(layer,'line-opacity',next.waterways.opacity*(kind==='river'?1:.86));
      }
      (map.getSource('overlays') as GeoJSONSource).setData(overlayFeatures(next.overlays));
      updateMarkers(next.markers); updateLabels();
    },
    fit(points,padding) {if(points.length){const bounds=new LngLatBounds();points.forEach(point=>bounds.extend(lngLat(point)));map.fitBounds(bounds,{padding,maxZoom:15,duration:0});}},
    resize(){map.resize();updateLabels();},
    project(position){const p=map.project(lngLat(position));return {x:p.x,y:p.y};},
    unproject(point){const p=map.unproject([point.x,point.y]);return [p.lat,p.lng];},
    setSatellite(visible){if(map.getLayer('sat'))map.setLayoutProperty('sat','visibility',visible?'visible':'none');},
    async exportImage() {
      await new Promise<void>(resolve=>{map.once('render',()=>resolve());map.triggerRepaint();});
      const source=map.getCanvas();const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;
      const ctx=canvas.getContext('2d')!;ctx.drawImage(source,0,0);ctx.scale(canvas.width/root.clientWidth,canvas.height/root.clientHeight);
      if(scene)drawMapLabels(ctx,renderer,scene.markers,visibleMapLabels(renderer,root.clientWidth,root.clientHeight,scene.markers,scene.waterways,map.getZoom()));
      ctx.font='11px system-ui';ctx.fillStyle='#fff';ctx.fillText('© Esri · © OpenStreetMap contributors',10,root.clientHeight-12);
      return exportCanvas(canvas);
    },
    destroy(){if(destroyed)return;destroyed=true;for(const entry of markers.values())entry.marker.remove();for(const marker of riverLabels.values())marker.remove();map.remove();},
  };
  const updateMarkers=(next:readonly MapPointMarker[])=>{
    const ids=new Set(next.map(model=>model.id));
    for(const [id,entry] of markers)if(!ids.has(id)){entry.marker.remove();markers.delete(id);}
    for(const model of next){
      const existing=markers.get(model.id);
      if(existing){existing.model=model;existing.marker.setLngLat(lngLat(model.position));existing.marker.setDraggable(!!model.draggable);existing.label.textContent=model.label;continue;}
      const el=document.createElement('div');el.className='preview-map-point';el.style.setProperty('--point-color',model.color);el.dataset.markerId=model.id;
      const label=document.createElement('span');label.className='preview-map-label';label.textContent=model.label;el.append(label);
      const marker=new Marker({element:el,draggable:!!model.draggable,anchor:'center'}).setLngLat(lngLat(model.position)).addTo(map);
      const entry={marker,model,label};markers.set(model.id,entry);
      const drag=(committed:boolean)=>{const p=marker.getLngLat();const snapped=events.dragMarker(model.id,[p.lat,p.lng],committed);if(snapped)marker.setLngLat(lngLat(snapped));};
      marker.on('drag',()=>drag(false));marker.on('dragend',()=>drag(true));
    }
  };
  const updateLabels=()=>{
    if(!scene||destroyed)return;
    const visible=visibleMapLabels(renderer,root.clientWidth,root.clientHeight,scene.markers,scene.waterways,map.getZoom());const ids=new Set(visible.map(label=>label.id));
    for(const [id,entry]of markers)entry.label.hidden=!ids.has(id);
    for(const [id,marker]of riverLabels)if(!ids.has(id)){marker.remove();riverLabels.delete(id);}
    for(const label of visible)if(!label.point&&!riverLabels.has(label.id)){const el=document.createElement('div');el.className='preview-map-label preview-river-label';el.textContent=label.label;const marker=new Marker({element:el,anchor:'center'}).setLngLat(lngLat(label.position)).addTo(map);riverLabels.set(label.id,marker);}
  };
  map.on('move',updateLabels);
  map.on('click',event=>{
    const hit=map.queryRenderedFeatures(event.point,{layers:['tracks-false','tracks-true']}).find(item=>item.properties.interactive!==false);
    events.select([event.lngLat.lat,event.lngLat.lng],hit?.properties.trailId);
  });
  return renderer;
}
