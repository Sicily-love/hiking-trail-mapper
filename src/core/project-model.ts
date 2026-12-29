import type {EscapeRoute} from './escape.ts';
import type {TrackTuple, DayMeta} from './types.ts';

export type RuntimeTrackPoint = TrackTuple;

export interface Waypoint {
  id: string | number;
  lat: number;
  lng: number;
  tag?: string;
  label?: string;
  name?: string;
  elev?: number;
  km?: number;
  gps_idx?: number;
  [name: string]: unknown;
}

export interface Trail {
  id: string;
  name: string;
  group: string;
  track: RuntimeTrackPoint[];
  track_breaks: number[];
  waypoints: Waypoint[];
  stats: {
    distance_km: number;
    ascent_m: number;
    descent_m?: number;
    max_elev: number;
    min_elev?: number;
    [name: string]: number | undefined;
  };
  source?: string;
  day_meta?: DayMeta[];
  escape_routes?: EscapeRoute[];
  _descCum?: number[];
  color?: string;
  days?: number;
  reversed?: boolean;
  [name: string]: unknown;
}
