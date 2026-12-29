import type * as App from '../../app/index.ts';
import type * as Core from '../../core/index.ts';
import type {RuntimeTrail, LeafletNamespace} from '../../app/runtime/types.ts';
import type {RuntimeContext} from '../../app/runtime/context.ts';
import type {RuntimeInteractionOwner} from '../../app/runtime/interaction-owner.ts';
import type {MeasureRuntime} from '../../features/measure/runtime-owner.ts';
import type {EscapeRuntime} from '../../features/escape/runtime-owner.ts';
import type {KML_WAYPOINT_RULES} from '../../features/files/kml-project-builder.ts';
import type {createFloatingPanelPositionController} from '../floating-panel.ts';
import type {createWorkbenchIcon} from '../icons.ts';
import type {CampWeatherLocation} from '../../core/weather.ts';
import type {SidebarComponentViews} from './component-views.ts';

export interface TrailLibraryDependencies {
  document: Document;
  views: SidebarComponentViews;
  projectSelectors: App.ProjectSelectors<RuntimeTrail>;
  projectActions: App.ProjectActions<RuntimeTrail>;
  selectors: App.AppStateSelectors<RuntimeTrail>;
  stateActions: App.AppStateActions;
  studioDialogs: App.DialogController;
  trailController: App.TrailController;
  recordProjectEdit<T>(zh:string, en:string, operation:()=>T): T;
  createWorkbenchIcon: typeof createWorkbenchIcon;
  applyChange(options?: {fit?:boolean}): void;
  deleteTrail(id:string): unknown;
  downloadTrailKML(id:string): unknown;
  reverseTrail(id:string): unknown;
  drawWaypoints(): void;
  escapeUiText(value:unknown): string;
  getCurrentLang(): 'zh'|'en';
  getGroups(): string[];
  isTrailActive(trail: RuntimeTrail): boolean;
  sanitizeExternalHttpUrl(value:unknown): string | null;
  sanitizeHexColor(value:unknown, fallback?:string): string;
  showToast(message:string, type?:'info'|'error', duration?:number): void;
  switchGroup(group:string|null): void;
  t(key:string): string;
  tagColors: Readonly<Record<string,string>>;
  toggleTrailActive(id:string): void;
  toggleTrailBatch(id:string): void;
  toggleTrailExpanded(id:string): void;
  trailGroup(trail: RuntimeTrail): string;
  waypointIconMarkup(value:unknown, className?:string): string;
}

export interface ItinerarySidebarDependencies extends Pick<TrailLibraryDependencies,
  'document'|'views'|'projectActions'|'projectSelectors'|'selectors'|'studioDialogs'|'recordProjectEdit'|'createWorkbenchIcon'|'escapeUiText'|'getCurrentLang'|'sanitizeExternalHttpUrl'|'sanitizeHexColor'|'showToast'|'t'|'tagColors'|'trailGroup'|'waypointIconMarkup'> {
  DAY_ITINERARY_WAYPOINT_TAGS: ReadonlySet<string>;
  HTM_APP: typeof App;
  HTM_CORE: typeof Core;
  L: LeafletNamespace;
  STUDIO_COMMANDS: typeof App.STUDIO_COMMANDS;
  beginRuntimeInteraction: RuntimeInteractionOwner<RuntimeTrail>['begin'];
  cancelRuntimeInteraction: RuntimeInteractionOwner<RuntimeTrail>['cancel'];
  clearEscape: EscapeRuntime['clearRoute'];
  dayPalette: readonly string[];
  dispatchStudioCommand(commandId:string): unknown;
  escapeController: App.EscapeController;
  fitWorkspaceBounds: App.WorkspaceController['fitBounds'];
  hideMeasureElevReadout(): void;
  interactionManager: RuntimeContext<RuntimeTrail>['interactions'];
  map: ReturnType<LeafletNamespace['map']>;
  markTrailRevision: RuntimeInteractionOwner<RuntimeTrail>['markTrailRevision'];
  measureMarker: MeasureRuntime['marker'];
  measureState: MeasureRuntime['state'];
  mountCampWeather(container:HTMLElement, location:CampWeatherLocation, options?:{autoLoad?:boolean; onLayoutChange?:()=>void}): () => void;
  refreshElevBar(): void;
  runtimeContext: RuntimeContext<RuntimeTrail>;
  saveToStorage(): void;
  setMeasureElevHint(text:string): void;
  showEscape: EscapeRuntime['showRoute'];
  requestSegmentExit(reason?:string): Promise<boolean>;
  wpMarkers: Record<string,unknown>;
  campWeatherCleanups: Set<() => void>;
  disposeCampWeatherPanels(): void;
}

export interface SidebarRuntimeDependencies extends TrailLibraryDependencies, Omit<ItinerarySidebarDependencies,'campWeatherCleanups'|'disposeCampWeatherPanels'> {
  window: Window;
  TAG_RULES_JS: typeof KML_WAYPOINT_RULES;
  baseLayers: Record<string, ReturnType<LeafletNamespace['tileLayer']>>;
  commandRegistry: App.CommandRegistry<void>;
  createFloatingPanelPositionController: typeof createFloatingPanelPositionController;
  drawTracks(): void;
  getCurrentBase(): ReturnType<LeafletNamespace['tileLayer']>;
  setCurrentBase(value: ReturnType<LeafletNamespace['tileLayer']>): void;
  toggleSidebar(open?:boolean): unknown;
}
