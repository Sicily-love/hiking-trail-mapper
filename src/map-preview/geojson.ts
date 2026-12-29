import type {Feature, FeatureCollection, LineString, MultiLineString} from 'geojson';
import type {TrackLatLng, TrackPolylineRenderModel, TrackRenderModel} from '../features/map/render-model.ts';
import type {MapOverlayLine} from '../features/map/renderer.ts';
import type {Waterway} from '../core/waterways.ts';

export type LineFeature = Feature<LineString | MultiLineString>;
export const lngLat = ([lat,lng]:TrackLatLng):[number,number] => [lng,lat];
const pathsFor = (line:TrackPolylineRenderModel):TrackLatLng[][] => Array.isArray(line.latLngs[0]?.[0]) ? line.latLngs as TrackLatLng[][] : [line.latLngs as TrackLatLng[]];
const collection = (features:LineFeature[]):FeatureCollection<LineString|MultiLineString> => ({type:'FeatureCollection',features});
export const emptyLines = () => collection([]);

export function trackFeatures(model:TrackRenderModel) {
  const features = model.polylines.flatMap((line,index):LineFeature[] => {
    const paths = pathsFor(line).filter(path=>path.length>=2).map(path=>path.map(lngLat));
    if(!paths.length) return [];
    return [{type:'Feature',id:line.key,properties:{trailId:line.trail.id,order:index,color:String(line.lineStyle.color || '#64748b'),width:Number(line.lineStyle.weight || 2),opacity:Number(line.lineStyle.opacity ?? 1),dashed:!!line.lineStyle.dashArray,interactive:line.lineStyle.interactive !== false,signature:line.signature || ''},geometry:{type:'MultiLineString',coordinates:paths}}];
  });
  return collection(features);
}
export function waterwayFeatures(rows:readonly Waterway[]) {
  return collection(rows.map(row=>({type:'Feature',id:row.id,properties:{kind:row.kind,name:row.name,dashed:row.intermittent},geometry:{type:'LineString',coordinates:row.points.map(lngLat)}})));
}
export function overlayFeatures(lines:readonly MapOverlayLine[]) {
  return collection(lines.filter(line=>line.points.length>=2).map(line=>({type:'Feature',id:line.id,properties:{color:line.color,width:line.width,dashed:!!line.dashed},geometry:{type:'LineString',coordinates:line.points.map(lngLat)}})));
}
