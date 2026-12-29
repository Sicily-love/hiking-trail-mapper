import {planMapLabelVisibility} from '../core/performance/map-rendering.ts';
import type {MapPointMarker, MapRenderer} from '../features/map/renderer.ts';
import type {TrackLatLng} from '../features/map/render-model.ts';
import type {WaterwayRenderModel} from '../features/waterways/ports.ts';

export interface MapLabel {id:string; position:TrackLatLng; label:string; color:string; priority:number; point?:boolean}
export function visibleMapLabels(renderer:Pick<MapRenderer,'project'>, width:number, height:number, markers:readonly MapPointMarker[], water:WaterwayRenderModel, zoom:number):MapLabel[] {
  const names = new Set<string>();
  const labels:MapLabel[] = markers.filter(marker=>marker.label).map(marker=>({id:marker.id,position:marker.position,label:marker.label,color:marker.color,priority:marker.draggable?100:80,point:true}));
  if(water.enabled && water.showNames) for(const row of water.rows) {
    if(!row.name || names.has(row.name) || (row.kind==='stream' && zoom<13)) continue;
    names.add(row.name);
    labels.push({id:`water:${row.id}`,position:row.points[Math.floor(row.points.length/2)],label:row.name,color:'#9ce6ff',priority:row.kind==='river'?40:10});
  }
  const visible = planMapLabelVisibility(labels.map(label=>{const point=renderer.project(label.position);return {key:label.id,x:point.x,y:point.y,width:Math.min(180,label.label.length*9+12),height:19,offsetX:8,offsetY:-24,priority:label.priority};}),{viewportWidth:width,viewportHeight:height,maxLabels:width<600?18:40,padding:4});
  return labels.filter(label=>visible.has(label.id));
}

export function drawMapLabels(context:CanvasRenderingContext2D, renderer:Pick<MapRenderer,'project'>, markers:readonly MapPointMarker[], labels:readonly MapLabel[]) {
  for(const marker of markers) {
    const {x,y}=renderer.project(marker.position);
    context.beginPath(); context.arc(x,y,marker.draggable?8:5,0,Math.PI*2);context.fillStyle=marker.color;context.fill();context.lineWidth=2;context.strokeStyle='#fff';context.stroke();
  }
  context.font='600 12px system-ui';context.textBaseline='top';
  for(const label of labels) {
    const {x,y}=renderer.project(label.position);
    context.lineWidth=3;context.strokeStyle='#142b32';context.strokeText(label.label,x+8,y-24);context.fillStyle=label.color;context.fillText(label.label,x+8,y-24);
  }
}

export function exportCanvas(canvas:HTMLCanvasElement):Promise<Blob> {
  return new Promise((resolve,reject)=>{try {canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Map image is unavailable')),'image/png');} catch(error) {reject(error);}});
}
