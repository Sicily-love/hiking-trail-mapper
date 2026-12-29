import type {LeafletNamespace} from '../app/runtime/types.ts';
import type {Waterway} from '../core/waterways.ts';

import type {WaterwayMapRenderer, WaterwayRenderModel} from '../features/waterways/ports.ts';

export function createLeafletWaterwaysLayer(
  document: Document,
  L: LeafletNamespace,
  map: any,
): WaterwayMapRenderer {
  const pane = map.createPane('waterways');
  pane.style.zIndex = '350';
  pane.style.pointerEvents = 'none';
  const layers = L.layerGroup();
  const attribution = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';
  let attributed = false;

  const setVisible = (visible: boolean): void => {
    if(visible && !map.hasLayer(layers)) {
      layers.addTo(map);
      map.attributionControl.addAttribution(attribution);
      attributed = true;
    } else if(!visible && map.hasLayer(layers)) {
      layers.remove();
      if(attributed) map.attributionControl.removeAttribution(attribution);
      attributed = false;
    }
  };

  return Object.freeze({
    render(options: WaterwayRenderModel) {
      setVisible(options.enabled);
      layers.clearLayers();
      if(!options.enabled) return;
      const names = new Set<string>();
      const zoom = Number(map.getZoom?.() ?? 12);
      const labelLimit = zoom >= 14 ? 24 : zoom >= 12 ? 12 : 6;
      for(const row of options.rows) {
        if(row.kind === 'stream' && zoom < 11.5) continue;
        const line = L.polyline(row.points, {
          pane:'waterways',
          interactive:false,
          className:`waterway-line waterway-line--${row.kind}`,
          color:row.kind === 'river' ? '#28b7ed' : '#74d9f6',
          weight:row.kind === 'river' ? (zoom >= 13 ? 3 : 2.4) : (zoom >= 14 ? 1.8 : 1.3),
          opacity:row.kind === 'river' ? options.opacity : options.opacity * .86,
          dashArray:row.intermittent ? (row.kind === 'river' ? '7 6' : '4 5') : undefined,
          lineCap:'round',
          lineJoin:'round',
          smoothFactor:1.2,
        }).addTo(layers);
        const showStreamName = row.kind === 'river' || zoom >= 13;
        if(options.showNames && showStreamName && row.name && !names.has(row.name) && names.size < labelLimit) {
          const text = document.createElement('span');
          text.textContent = row.name;
          line.bindTooltip(text, {permanent:true, direction:'center', className:'waterways-name', opacity:.9});
          names.add(row.name);
        }
      }
    },
    fit(rows: readonly Waterway[]) {
      if(rows.length) map.fitBounds(L.latLngBounds(rows.flatMap(row => row.points)), {padding:[30, 30], maxZoom:14});
    },
    destroy() {
      layers.remove();
      if(attributed) map.attributionControl.removeAttribution(attribution);
      pane.remove();
    },
  });
}
