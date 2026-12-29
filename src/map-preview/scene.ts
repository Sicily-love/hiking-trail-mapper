import {buildTrackRenderModel} from '../features/map/render-model.ts';
import {resolveMapRenderPolicy} from '../core/performance/map-rendering.ts';
import {computeSegmentedTrackMetrics,splitTrackByBreaks,trackBreaksInRange} from '../core/track-segments.ts';
import {getDayIndexRange} from '../core/itinerary.ts';
import {computeMeasureStats} from '../core/measure.ts';
import {haversine} from '../core/geo.ts';
import type {Trail} from '../core/project-model.ts';
import type {TrackTuple} from '../core/types.ts';
import type {Waterway} from '../core/waterways.ts';
import type {MapPointMarker,MapOverlayLine} from '../features/map/renderer.ts';
import type {TrackLatLng,TrackRenderModel} from '../features/map/render-model.ts';

const palette=['#f97316','#3b82f6','#10b981','#a855f7','#eab308'];
export function buildPreviewTracks(trails:Trail[],primary:string,mode:'elev'|'day',viewportWidth:number):TrackRenderModel {
  const policy=resolveMapRenderPolicy({viewportWidth},{activeTrailCount:trails.length,totalTrackPoints:trails.reduce((sum,trail)=>sum+trail.track.length,0)});
  return buildTrackRenderModel({trails:trails.map(trail=>({...trail,active:true})),primaryTrailId:primary,mode,showTrack:true,activeEscape:null,dayPalette:palette,elevationBandCount:policy.elevationBandCount,maxPointsPerTrail:policy.maxPointsPerTrail});
}
export function samplePreview(trailCount=2,pointsPerTrail=800):{trails:Trail[];waterways:Waterway[]} {
  const trails=Array.from({length:trailCount},(_,route):Trail=>{
    const track=Array.from({length:pointsPerTrail},(_,i):TrackTuple=>{const x=i/(pointsPerTrail-1);return [29.71+x*.065+Math.sin(x*12+route)*.003,99.60+x*.095+route*.002+Math.sin(x*18+route)*.004,3500+Math.sin(x*7+route)*450+x*300,0,0,x<.5?1:2];});
    const track_breaks:number[]=[];const metrics=computeSegmentedTrackMetrics(track,track_breaks);
    track.forEach((point,i)=>{point[3]=metrics.cumulativeDistanceM[i]/1000;point[4]=metrics.cumulativeAscentM[i];});
    return {id:`sample-${route}`,name:`样例路线 ${route+1}`,group:'地图原型',color:palette[route%palette.length],track,track_breaks,stats:metrics.stats,_descCum:metrics.cumulativeDescentM,waypoints:[{id:'start',lat:track[0][0],lng:track[0][1],label:'起点'},{id:'camp',lat:track[Math.round((track.length-1)*.45)][0],lng:track[Math.round((track.length-1)*.45)][1],label:'营地'},{id:'end',lat:track.at(-1)![0],lng:track.at(-1)![1],label:'终点'}]};
  });
  const waterways:Waterway[]=Array.from({length:5},(_,i)=>({id:i+1,kind:i===0?'river':'stream',name:i===0?'示例河流':`示例溪流 ${i}`,intermittent:i%2===1,points:Array.from({length:80},(_,j)=>{const t=j/79;return [29.695+t*.09,99.622+i*.013+t*.016+Math.sin(t*11+i)*.006];})}));
  return {trails,waterways};
}
export const positionOf = (point:TrackTuple):TrackLatLng=>[point[0],point[1]];
export function nearestPreviewPoint(trail:Trail,position:TrackLatLng):number {
  let best=Infinity,index=0;
  trail.track.forEach((point,i)=>{const d=haversine(position[0],position[1],point[0],point[1]);if(d<best){best=d;index=i;}});
  return index;
}
export function previewMarkers(trail:Trail,a:number,b:number):MapPointMarker[] {
  return [...trail.waypoints.map(waypoint=>({id:`wp:${waypoint.id}`,position:[waypoint.lat,waypoint.lng] as TrackLatLng,label:waypoint.label||waypoint.name||'',color:'#8bd7a6'})),
    {id:'A',position:positionOf(trail.track[a]),label:'A',color:'#f7b955',draggable:true},{id:'B',position:positionOf(trail.track[b]),label:'B',color:'#fa795e',draggable:true}];
}
export function previewRange(trail:Trail,a:number,b:number,day:number|null=null):{overlays:MapOverlayLine[];label:string} {
  const start=Math.min(a,b),end=Math.max(a,b);
  const points=trail.track.slice(start,end+1);const breaks=trackBreaksInRange(trail.track_breaks,start,end);
  const segments=splitTrackByBreaks(points,breaks);
  const stats=computeMeasureStats(trail.track,a,b,trail._descCum);
  const overlays:MapOverlayLine[]=segments.map((segment,i)=>({id:`measure:${i}`,points:segment.map(positionOf),color:'#ffdc78',width:4,dashed:true}));
  if(day!==null){const dayRange=getDayIndexRange(trail,trail.day_meta?.find(meta=>meta.d===day)??{d:day});if(dayRange)splitTrackByBreaks(trail.track.slice(dayRange.iStart,dayRange.iEnd+1),trackBreaksInRange(trail.track_breaks,dayRange.iStart,dayRange.iEnd)).forEach((segment,i)=>overlays.push({id:`day:${i}`,points:segment.map(positionOf),color:'#9ee6a5',width:7}));}
  return {overlays,label:stats?`${stats.distKm.toFixed(2)} km · ↑${stats.asc} m · ↓${stats.desc} m`:'选择两个不同的轨迹点'};
}
