import type {Waterway, WaterwayBounds} from '../../core/waterways.ts';

export interface GeoDataProvider {
  queryWaterways(bounds: readonly WaterwayBounds[], signal: AbortSignal, options?: {force?:boolean}): Promise<Waterway[]>;
}

export interface WaterwayCacheEntry {
  key: string;
  rows: Waterway[];
  time: number;
}

export interface WaterwayCacheStore {
  entries(): WaterwayCacheEntry[];
  put(entry: WaterwayCacheEntry): void;
}

export interface WaterwayRenderModel {
  enabled: boolean;
  opacity: number;
  rows: readonly Waterway[];
  showNames: boolean;
}

/** First map-renderer port; other map capabilities can migrate independently. */
export interface WaterwayMapRenderer {
  render(model: WaterwayRenderModel): void;
  fit(rows: readonly Waterway[]): void;
  destroy(): void;
}
