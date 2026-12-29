import {createIndexedDbWaterwayCache} from '../../adapters/indexeddb-waterway-cache.ts';
import type {LeafletNamespace, RuntimeTrackPoint} from '../../app/runtime/types.ts';
import {createLeafletWaterwaysLayer} from '../../adapters/leaflet-waterways.ts';
import {createOverpassWaterwayClient} from '../../adapters/overpass-waterways.ts';
import {createMapLayersPanel} from '../../ui/map-layers-panel.ts';
import type {GeoDataProvider} from './ports.ts';
import {createWaterwaysController} from './controller.ts';

export interface WaterwaysRuntimeOptions {
  provider?: GeoDataProvider;
  serviceCheck?: (signal:AbortSignal)=>Promise<{waterways:boolean;weather:boolean}>;
  subscribeGroupChange(listener: () => void): () => void;
  activeGroupName(): string | null;
  activeGroupTracks(): readonly (readonly RuntimeTrackPoint[])[];
}

export function createWaterwaysRuntime(
  document: Document,
  L: LeafletNamespace,
  map: any,
  options: WaterwaysRuntimeOptions,
): () => void {
  const view = document.defaultView;
  if(!view) return () => {};
  const panel = createMapLayersPanel(document, L, map, !!options.serviceCheck);
  const layer = createLeafletWaterwaysLayer(document, L, map);
  let storage: Storage | null = null;
  try { storage = view.localStorage; } catch {}
  const cache = createIndexedDbWaterwayCache(view.indexedDB, storage, error => console.warn('Waterway cache unavailable', error));
  const controller = createWaterwaysController({
    activeGroupName:options.activeGroupName,
    activeGroupTracks:options.activeGroupTracks,
    cache:cache.cache,
    client:options.provider ?? createOverpassWaterwayClient((input, init) => view.fetch(input, init)),
    setTimeout:view.setTimeout.bind(view),
    clearTimeout:view.clearTimeout.bind(view),
  });
  const unsubscribeGroup = options.subscribeGroupChange(() => controller.syncActiveGroup());
  controller.syncActiveGroup();
  void cache.ready.then(() => controller.restoreCachedGroup());
  let snapshot = controller.snapshot();
  const render = (): void => layer.render(snapshot);
  const unsubscribe = controller.subscribe(next => {
    snapshot = next;
    panel.render(next);
    render();
  });

  const onVisibility = () => controller.setEnabled(panel.visibilityToggle.checked);
  const onNames = () => controller.setShowNames(panel.namesToggle.checked);
  const onOpacity = () => controller.setOpacity(Number(panel.opacity.value) / 100);
  const onAutoLoad = () => {
    controller.setAutoLoad(panel.autoLoadToggle.checked);
    try { storage?.setItem('ors-waterways-auto-load', String(panel.autoLoadToggle.checked)); } catch {}
  };
  try { controller.setAutoLoad(storage?.getItem('ors-waterways-auto-load') === 'true'); } catch {}
  const onLoad = () => void controller.loadActiveGroup();
  const onChooseFile = () => panel.fileInput.click();
  const onImport = async (): Promise<void> => {
    const file = panel.fileInput.files?.[0];
    panel.setImportError('');
    if(!file) return;
    try {
      if(file.size > 4_000_000) throw new Error('File too large');
      const accepted = controller.importValue(JSON.parse(await file.text()));
      if(!accepted) throw new Error('No waterways');
      panel.closeImport();
      layer.fit(controller.snapshot().rows);
    } catch {
      const english = document.documentElement.lang.startsWith('en');
      panel.setImportError(english
        ? 'No valid waterways. Choose raw OSM waterways JSON under 4 MB. Existing data is unchanged.'
        : '未找到有效河流，请选择小于 4 MB 的原始 OSM 水系 JSON。原水系保持不变。');
    } finally {
      panel.fileInput.value = '';
    }
  };
  let serviceRequest:AbortController|null = null;
  const checkService = async () => {
    if(!options.serviceCheck || serviceRequest) return;
    const request = new AbortController();
    serviceRequest = request;
    panel.setServiceState('checking');
    try {
      const capabilities = await options.serviceCheck(request.signal);
      if(!request.signal.aborted) panel.setServiceState(capabilities.waterways && capabilities.weather ? 'ready' : 'unavailable');
    } catch { if(!request.signal.aborted) panel.setServiceState('unavailable'); }
    finally { if(serviceRequest === request) serviceRequest = null; }
  };
  const onZoom = () => render();
  panel.visibilityToggle.addEventListener('change', onVisibility);
  panel.namesToggle.addEventListener('change', onNames);
  panel.opacity.addEventListener('input', onOpacity);
  panel.autoLoadToggle.addEventListener('change', onAutoLoad);
  panel.loadButton.addEventListener('click', onLoad);
  panel.serviceButton?.addEventListener('click', checkService);
  panel.importButton.addEventListener('click', onChooseFile);
  panel.fileInput.addEventListener('change', onImport);
  map.on('zoomend', onZoom);

  return () => {
    map.off('zoomend', onZoom);
    panel.visibilityToggle.removeEventListener('change', onVisibility);
    panel.namesToggle.removeEventListener('change', onNames);
    panel.opacity.removeEventListener('input', onOpacity);
    panel.autoLoadToggle.removeEventListener('change', onAutoLoad);
    panel.loadButton.removeEventListener('click', onLoad);
    panel.serviceButton?.removeEventListener('click', checkService);
    serviceRequest?.abort();
    panel.importButton.removeEventListener('click', onChooseFile);
    panel.fileInput.removeEventListener('change', onImport);
    unsubscribeGroup();
    unsubscribe();
    controller.destroy();
    cache.dispose();
    layer.destroy();
    panel.destroy();
  };
}
