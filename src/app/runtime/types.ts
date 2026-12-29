export type {RuntimeTrackPoint, Waypoint as RuntimeWaypoint, Trail as RuntimeTrail} from '../../core/project-model.ts';

/** Leaflet and its optional plugins remain a browser adapter, not domain state. */
export interface LeafletNamespace {
  map(...args: any[]): any;
  layerGroup(...args: any[]): any;
  tileLayer(...args: any[]): any;
  latLngBounds(...args: any[]): any;
  polyline(...args: any[]): any;
  divIcon(...args: any[]): any;
  marker(...args: any[]): any;
  circleMarker(...args: any[]): any;
  DomEvent: Record<string, (...args: any[]) => any>;
  [name: string]: any;
}

export interface StudioBrowserWindow extends Window {
  L: LeafletNamespace;
  fflate: any;
  showSaveFilePicker?: (options?: unknown) => Promise<any>;
  [name: string]: any;
}
