import type {TrackRenderModel, TrackLatLng} from './render-model.ts';
import type {WaterwayRenderModel} from '../waterways/ports.ts';

export interface TrackMapRenderer {
  render(model:TrackRenderModel):void;
  dispose():void;
}

export interface MapPointMarker {
  id:string;
  position:TrackLatLng;
  label:string;
  color:string;
  draggable?:boolean;
}
export interface MapOverlayLine {
  id:string;
  points:TrackLatLng[];
  color:string;
  width:number;
  dashed?:boolean;
}
export interface MapScene {
  tracks:TrackRenderModel;
  waterways:WaterwayRenderModel;
  markers:readonly MapPointMarker[];
  overlays:readonly MapOverlayLine[];
}
export interface MapPadding {top:number; right:number; bottom:number; left:number}
export interface MapRenderer {
  readonly engine:'leaflet'|'maplibre';
  ready():Promise<void>;
  render(scene:MapScene):void;
  fit(points:readonly TrackLatLng[], padding:MapPadding):void;
  resize():void;
  project(position:TrackLatLng):{x:number;y:number};
  unproject(point:{x:number;y:number}):TrackLatLng;
  setSatellite(visible:boolean):void;
  exportImage():Promise<Blob>;
  destroy():void;
}
export interface MapRendererEvents {
  select(position:TrackLatLng, trailId?:string):void;
  dragMarker(id:string, position:TrackLatLng, committed:boolean):TrackLatLng | void;
  error(message:string):void;
}
