import {accumulatorAscent, accumulatorDescent, computeSegmentedTrackMetrics, enrichWaypoints, smoothElev} from '../../core/index.ts';
import type {KmlParseModel, KmlTrackPoint, TrackTuple} from '../../core/types.ts';

export function processKmlTrack(points: KmlTrackPoint[], trackBreaks: number[] = []): TrackTuple[] {
  const smoothedElevation = smoothElev(points.map(point => point.elev), 7);
  const dates = points.map(point => point.t?.match(/(\d{4}-\d{2}-\d{2})/)?.[1] || '');
  const uniqueDates = [...new Set(dates.filter(Boolean))].sort();
  const dayByDate = Object.fromEntries(uniqueDates.map((date, index) => [date, index + 1]));
  const track: TrackTuple[] = points.map((point, index) => [
    +point.lat.toFixed(6), +point.lng.toFixed(6), Math.round(smoothedElevation[index]), 0, 0, dayByDate[dates[index]] || 1,
  ]);
  const metrics = computeSegmentedTrackMetrics(track, trackBreaks, 10);
  track.forEach((point, index) => {
    point[3] = +(metrics.cumulativeDistanceM[index] / 1000).toFixed(2);
    point[4] = Math.round(metrics.cumulativeAscentM[index]);
  });
  return track;
}

type DayWaypoint = {gps_idx:number; tag?:string; label?:string};
export function buildKmlDayMeta(trackPoints: KmlTrackPoint[], track: TrackTuple[], waypoints: DayWaypoint[], cumulativeDistance: number[]) {
  const days: Record<number, number[]> = {};
  trackPoints.forEach((_, index) => (days[track[index][5] || 1] ||= []).push(index));
  return Object.keys(days).map(Number).sort((left, right) => left - right).map(day => {
    const indexes = days[day];
    const start = indexes[0], end = indexes.at(-1)!;
    const elevations = trackPoints.slice(start, end + 1).map(point => point.elev);
    const dayWaypoints = waypoints.filter(waypoint => waypoint.gps_idx >= start && waypoint.gps_idx <= end);
    const camp = dayWaypoints.filter(waypoint => waypoint.tag === 'camp').at(-1);
    const keyWaypoints = dayWaypoints.filter(waypoint => ['start','camp','pass','village','supply','end'].includes(waypoint.tag || ''));
    let max = -Infinity, min = Infinity;
    for(const elevation of elevations) { max = Math.max(max, elevation); min = Math.min(min, elevation); }
    return {
      d:day, date:'', km:+((cumulativeDistance[end] - cumulativeDistance[start]) / 1000).toFixed(1),
      asc:Math.round(accumulatorAscent(elevations, 10).at(-1) || 0), desc:Math.round(accumulatorDescent(elevations, 10).at(-1) || 0),
      max:Math.round(max), min:Math.round(min), camp:camp?.label || '未标注', camp_elev:Math.round(track[end][2] || 0),
      seg:keyWaypoints.length ? keyWaypoints.slice(0, 5).map(waypoint => waypoint.label).join(' → ') : `D${day}行程`, i_start:start, i_end:end,
    };
  });
}

/** Pure computation shared by the import Worker and the local fallback. */
export function computeKmlProject(model: KmlParseModel) {
  const {title, trackPoints, waypoints, trackBreaks} = model;
  if(!trackPoints.length) return null;
  const track = processKmlTrack(trackPoints, trackBreaks);
  const enrichedWaypoints = enrichWaypoints(waypoints, trackPoints).filter(waypoint => waypoint.name).map(waypoint => {
    const point = track[waypoint.gps_idx] || [];
    return {...waypoint, km:+Number(point[3] || 0).toFixed(1), day:Number(point[5]) || 1};
  });
  const metrics = computeSegmentedTrackMetrics(track, trackBreaks, 10);
  const dayMeta = buildKmlDayMeta(trackPoints, track, enrichedWaypoints, metrics.cumulativeDistanceM);
  return {name:title, days:dayMeta.length, stats:metrics.stats, day_meta:dayMeta, track, track_breaks:trackBreaks,
    _descCum:metrics.cumulativeDescentM, waypoints:enrichedWaypoints};
}
export type KmlComputation = ReturnType<typeof computeKmlProject>;
