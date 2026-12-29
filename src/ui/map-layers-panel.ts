import '../styles/waterways.css';
import {flushSync, mount, unmount} from 'svelte';
import {writable} from 'svelte/store';
import MapLayerControls from './MapLayerControls.svelte';
export type GeoServiceState = 'direct' | 'configured' | 'checking' | 'ready' | 'unavailable';
import type {LeafletNamespace} from '../app/runtime/types.ts';
import type {WaterwaysSnapshot} from '../features/waterways/controller.ts';

export interface MapLayersPanel {
  readonly root: HTMLDetailsElement;
  readonly serviceButton: HTMLButtonElement | null;
  setServiceState(state:GeoServiceState):void;
  readonly importButton: HTMLButtonElement;
  readonly fileInput: HTMLInputElement;
  readonly loadButton: HTMLButtonElement;
  readonly autoLoadToggle: HTMLInputElement;
  readonly namesToggle: HTMLInputElement;
  readonly opacity: HTMLInputElement;
  readonly visibilityToggle: HTMLInputElement;
  render(snapshot: WaterwaysSnapshot): void;
  setImportError(message: string): void;
  closeImport(): void;
  destroy(): void;
}

export function createMapLayersPanel(document: Document, L: LeafletNamespace, map: ReturnType<LeafletNamespace['map']>, enhanced=false): MapLayersPanel {
  const control = L.control({position:'topright'});
  const root = document.createElement('details');
  root.className = 'leaflet-control waterways-control map-layers-control';
  const english = () => document.documentElement.lang.startsWith('en');
  let service:GeoServiceState=enhanced?'configured':'direct';
  const model = writable<{snapshot: WaterwaysSnapshot; english: boolean; service:GeoServiceState}>({
    snapshot:{enabled:false, loading:false, autoLoad:false, opacity:.85, rows:[], showNames:true, status:'idle'},
    english:english(),service,
  });
  const component = flushSync(() => mount(MapLayerControls, {target:root, props:{model}}));
  const summary = root.querySelector('summary')!;
  const visibilityToggle = root.querySelector<HTMLInputElement>('#waterways-toggle')!;
  const namesToggle = root.querySelector<HTMLInputElement>('#waterways-names')!;
  const opacity = root.querySelector<HTMLInputElement>('#waterways-strength')!;
  const autoLoadToggle = root.querySelector<HTMLInputElement>('#waterways-auto-load')!;
  const loadButton = root.querySelector<HTMLButtonElement>('#waterways-load')!;
  const serviceButton = root.querySelector<HTMLButtonElement>('#geo-service-check');

  const importRow = document.createElement('section');
  importRow.className = 'waterways-import-section';
  const importHeader = document.createElement('div'); importHeader.className = 'project-restore-row';
  const importCopy = document.createElement('div');
  const importText = document.createElement('b');
  const importDescription = document.createElement('small');
  importCopy.append(importText, importDescription);
  const importButton = document.createElement('button');
  importButton.type = 'button'; importButton.className = 'btn-mini'; importButton.id = 'waterways-import-button';
  const fileInput = document.createElement('input');
  fileInput.type = 'file'; fileInput.accept = '.json,application/json'; fileInput.id = 'waterways-import'; fileInput.hidden = true;
  importHeader.append(importCopy, importButton, fileInput);
  const importStatus = document.createElement('div'); importStatus.className = 'waterways-import-status'; importStatus.setAttribute('role', 'status');
  const help = document.createElement('details'); help.className = 'waterways-source-help';
  const helpTitle = document.createElement('summary');
  const helpText = document.createElement('p');
  const sourceLink = document.createElement('a');
  sourceLink.href = 'https://overpass-turbo.eu/?Q=' + encodeURIComponent('[out:json][timeout:25];\nway["waterway"~"^(river|stream)$"]({{bbox}});\nout geom;');
  sourceLink.target = '_blank'; sourceLink.rel = 'noopener noreferrer';
  help.append(helpTitle, helpText, sourceLink);
  importRow.append(importHeader, importStatus, help);
  document.getElementById('waterways-import-slot')?.append(importRow);

  control.onAdd = () => root;
  control.addTo(map);
  L.DomEvent.disableClickPropagation(root);
  L.DomEvent.disableScrollPropagation(root);
  const say = (zh: string, en: string) => english() ? en : zh;
  let current: WaterwaysSnapshot | null = null;
  const refreshText = (): void => {
    if(!current) return;
    flushSync(() => model.set({snapshot:current!, english:english(),service}));
    importText.textContent = say('河流水系', 'Waterways');
    importDescription.textContent = say('叠加河流、溪流与名称 · OSM JSON', 'Rivers, streams and names · OSM JSON');
    importButton.textContent = say('选择水系文件', 'Choose waterway file');
    helpTitle.textContent = say('水系数据从哪里获取？', 'Where can I find waterway data?');
    helpText.textContent = say('打开下方工具，将地图移到目标区域并放大，点击“运行”，然后选择“导出 → 原始 OSM 数据”保存 JSON。请勿选择 GeoJSON；单个文件不超过 4 MB。', 'Open the tool below, zoom into your area and Run. Export → raw OSM data to save JSON. Choose raw OSM JSON, not GeoJSON; maximum 4 MB.');
    sourceLink.textContent = say('打开水系查询工具 ↗', 'Open waterway query ↗');

  };
  const onLanguageChanged = () => refreshText();
  document.defaultView?.addEventListener('studio:language-changed', onLanguageChanged);

  return Object.freeze({
    root, serviceButton,
    setServiceState(state:GeoServiceState) { service=state;refreshText(); },
    importButton,
    fileInput,
    loadButton,
    namesToggle, opacity, visibilityToggle, autoLoadToggle,
    render(snapshot: WaterwaysSnapshot) {
      current = snapshot;
      root.classList.toggle('is-loading', snapshot.loading);
      root.classList.toggle('is-active', snapshot.enabled);
      refreshText();
    },
    setImportError(message: string) { importStatus.textContent = message; },
    closeImport() {
      document.getElementById('add-trail-modal')?.classList.remove('open');
      root.open = false;
      summary.focus();
    },
    destroy() {
      document.defaultView?.removeEventListener('studio:language-changed', onLanguageChanged);
      importRow.remove();
      void unmount(component);
      control.remove();
    },
  });
}
