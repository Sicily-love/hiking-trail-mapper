import type {SidebarComponentViews} from './component-views.ts';
import {createTrailLibrary} from './trail-library-owner.ts';
import {createItinerarySidebar} from './itinerary-owner.ts';
import type {SidebarRuntimeDependencies} from './dependencies.ts';
export type {SidebarRuntimeDependencies} from './dependencies.ts';

/** Owns sidebar, itinerary, filter, and map-mode DOM orchestration. */
export function createSidebarRuntime(dependencies: SidebarRuntimeDependencies) {
  const document:any = dependencies.document;
  const window:any = dependencies.window;
  const {DAY_ITINERARY_WAYPOINT_TAGS, HTM_APP, HTM_CORE, L, STUDIO_COMMANDS, TAG_RULES_JS,
    applyChange, baseLayers, beginRuntimeInteraction, cancelRuntimeInteraction, clearEscape,
    commandRegistry, createFloatingPanelPositionController, createWorkbenchIcon, getCurrentLang,
    dayPalette, deleteTrail, t, stateActions, dispatchStudioCommand, downloadTrailKML, drawTracks,
    drawWaypoints, escapeController, escapeUiText, fitWorkspaceBounds, getCurrentBase, getGroups,
    hideMeasureElevReadout, interactionManager, isTrailActive, map, markTrailRevision,
    measureMarker, measureState, projectActions, projectSelectors, recordProjectEdit, refreshElevBar, requestSegmentExit,
    reverseTrail, runtimeContext, sanitizeExternalHttpUrl, sanitizeHexColor, saveToStorage,
    setCurrentBase, setMeasureElevHint, showEscape, showToast, selectors, studioDialogs,
    switchGroup, tagColors, toggleSidebar, toggleTrailActive, toggleTrailBatch,
    toggleTrailExpanded, trailController, trailGroup, waypointIconMarkup, wpMarkers,
    mountCampWeather} = dependencies;
  const campWeatherCleanups = new Set<() => void>();
  const disposeCampWeatherPanels = () => {
    campWeatherCleanups.forEach(cleanup => cleanup());
    campWeatherCleanups.clear();
  };
  function renderPrimaryCard() {
    const card = document.getElementById('primary-card');
    const toolbarContext = document.getElementById('toolbar-context');
    if(!card) return;
    const main = selectors.activeGroup() == null ? null : projectSelectors.trails().find((t: any) => t.id === selectors.primaryTrailId());
    const emptyKey = selectors.activeGroup() == null && projectSelectors.trails().length > 0 ? 'pc.emptyGroup' : 'pc.empty';
    dependencies.views.primaryCard(card, {trail:main || null, emptyKey, sourceUrl:sanitizeExternalHttpUrl(main?.source), english:getCurrentLang() === 'en', t});
    if(!main) {
      if(toolbarContext) toolbarContext.textContent = t(projectSelectors.trails().length ? 'toolbar.noGroup' : 'toolbar.noTrail');
      return;
    }
    if(toolbarContext) toolbarContext.textContent = `${main.stats.distance_km} KM · ${main.name}`;
    // 绑定事件
    const renameEl = document.getElementById('pc-name');
    if(renameEl) renameEl.addEventListener('click', () => void editTrailName(main));
    const dlBtn = document.getElementById('pc-dl-kml');
    if(dlBtn) dlBtn.addEventListener('click', (e: any) => {
      e.preventDefault();
      downloadTrailKML(main.id);
    });
    const editLinkBtn = document.getElementById('pc-edit-link');
    if(editLinkBtn) editLinkBtn.addEventListener('click', async (e: any) => {
      e.preventDefault();
      const newLink = await studioDialogs.prompt({
        title:getCurrentLang() === 'zh' ? '编辑来源链接' : 'Edit source link',
        inputLabel:'URL',
        value:main.source || '',
        selectOnOpen:true,
        confirmLabel:getCurrentLang() === 'zh' ? '保存' : 'Save',
        cancelLabel:getCurrentLang() === 'zh' ? '取消' : 'Cancel',
      });
      if(newLink !== null) {
        recordProjectEdit('编辑轨迹来源', 'Edit trail source', () => {
          projectActions.mutateTrail(main.id, 'trail.source', trail => { trail.source = newLink.trim(); });
          saveToStorage(); renderPrimaryCard();
        });
      }
    });
    // 同步小卡（侧栏收起时显示）
    buildPrimaryMini();
  }

  const primaryMiniController = HTM_APP.createPrimaryMiniController({
    element:document.getElementById('primary-mini'),
    mapElement:document.getElementById('map'),
    storage:window.localStorage,
    getTrail:() => selectors.activeGroup() == null ? null : projectSelectors.trails().find((trail: any) => trail.id === selectors.primaryTrailId()) || null,
    translate:t,
    escapeText:escapeUiText,
    dragHint:() => getCurrentLang() === 'zh' ? '拖动可移动' : 'Drag to move',
    openSidebar:() => toggleSidebar(true),
  });
  const PRIMARY_MINI_POS_KEY = primaryMiniController.storageKey;
  function clampPrimaryMiniPosition(_mini: any, left: any, top: any) { return primaryMiniController.clamp(left, top); }
  function applyPrimaryMiniPosition() { primaryMiniController.applyPosition(); }
  function schedulePrimaryMiniPositionApply() { primaryMiniController.schedulePositionApply(); }
  function savePrimaryMiniPosition() { primaryMiniController.savePosition(); }
  function bindPrimaryMiniDrag() { return primaryMiniController; }
  function buildPrimaryMini() { return primaryMiniController.render(); }

  const floatingPanelController = createFloatingPanelPositionController({
    document,
    viewport:window,
    storage:window.localStorage,
    disablePropagation:(element: any) => {
      L.DomEvent?.disableClickPropagation(element);
      L.DomEvent?.disableScrollPropagation(element);
    },
  });

  function initFloatingPanelPositions() {
    floatingPanelController.bind(document.getElementById('elev-bar'), {
      storageKey: 'hiking_elev_bar_pos',
      mode: 'map',
      handleSelector: '[data-panel-drag]',
      defaultStyle: { left:'14px', right:'auto', top:'auto', bottom:'28px', transform:'' },
    });
    floatingPanelController.bind(document.getElementById('measure-panel'), {
      storageKey: 'hiking_measure_panel_pos',
      mode: 'measure-dock',
      handleSelector: '[data-panel-drag]',
      defaultStyle: { left:'auto', right:'10px', top:'auto', bottom:'8px', transform:'none' },
    });
  }

  // 更新当前模式 · 标注点 标题
  function updateModeTagTitle() {
    const el = document.getElementById('mode-tag-title');
    if(!el) return;
    const key = 'mode.tagTitle.' + selectors.mode();
    el.textContent = t(key);
  }

  const trailLibrary = createTrailLibrary({
    views:dependencies.views,
    applyChange, createWorkbenchIcon, deleteTrail, document, downloadTrailKML, drawWaypoints,
    escapeUiText, getCurrentLang, getGroups, isTrailActive, projectActions, projectSelectors,
    recordProjectEdit, reverseTrail, sanitizeExternalHttpUrl, sanitizeHexColor, selectors, showToast,
    stateActions, studioDialogs, switchGroup, t, tagColors, toggleTrailActive, toggleTrailBatch,
    toggleTrailExpanded, trailController, trailGroup, waypointIconMarkup,
  });
  const {
    buildTrailThumbnail, renderGroupTabs, renderBatchToolbar, moveBatchToGroup,
    isDetailButtonTarget, handleTrailCardClick,
    editTrailSource, editTrailName, editTrailId, confirmDeleteTrail, handleTrailDetailClick,
    handleTrailGroupChange, renderTrailCard, buildTrailList, buildFilterGrid,
  } = trailLibrary;
  const itinerarySidebar = createItinerarySidebar({
    views:dependencies.views,
    DAY_ITINERARY_WAYPOINT_TAGS, HTM_APP, HTM_CORE, L, STUDIO_COMMANDS, beginRuntimeInteraction,
    cancelRuntimeInteraction, campWeatherCleanups, clearEscape, dayPalette, document,
    createWorkbenchIcon, dispatchStudioCommand, disposeCampWeatherPanels, escapeController, escapeUiText, fitWorkspaceBounds, getCurrentLang,
    hideMeasureElevReadout, interactionManager, map, markTrailRevision, measureMarker, measureState,
    mountCampWeather, projectActions, projectSelectors, recordProjectEdit, refreshElevBar, runtimeContext,
    sanitizeExternalHttpUrl, sanitizeHexColor, saveToStorage, selectors, setMeasureElevHint, showEscape, showToast,
    studioDialogs, t, tagColors, trailGroup, requestSegmentExit, waypointIconMarkup, wpMarkers,
  });
  const {
    dayPreviewController, dayPreviewState, clearDaySegmentPreview, handleDayPreviewInteractionEvent,
    showDaySegmentPreview, buildDaysTab, selectedNearbyWaypointRefs, appendNearbyWaypointPicker,
    appendEscapeTools, applyEscapeFilters, appendEscapeRoutesForDay,
  } = itinerarySidebar;

  function buildLegend() {
    const lg = document.getElementById('legend');
    if(selectors.mode() === 'day') {
      if(projectSelectors.trails().length === 1) {
        lg.innerHTML = `
          <h4>按天分色</h4>
          ${dayPalette.map((c: any,i: any)=>`<div class="lg-row"><div class="swatch" style="background:${c}"></div>D${i+1}</div>`).join('')}
        `;
      } else {
        lg.innerHTML = `<h4><span data-i18n="legend.title">多轨迹（主轨迹高亮）</span></h4>` + projectSelectors.trails().filter((t: any)=>isTrailActive(t))
          .map((t: any)=>{
            const isP = t.id === selectors.primaryTrailId();
            return `<div class="lg-row" style="opacity:${isP?1:0.6}"><div class="swatch" style="background:${sanitizeHexColor(t.color)};height:${isP?5:3}px"></div>${isP?'★ ':''}${escapeUiText(t.name)}</div>`;
          }).join('');
      }
    } else if(selectors.mode() === 'elev') {
      let legendMinElevation = Infinity;
      let legendMaxElevation = -Infinity;
      for(const trail of projectSelectors.trails()) {
        if(!isTrailActive(trail)) continue;
        for(const point of trail.track || []) {
          const elevation = Number(point[2]);
          if(!Number.isFinite(elevation)) continue;
          if(elevation < legendMinElevation) legendMinElevation = elevation;
          if(elevation > legendMaxElevation) legendMaxElevation = elevation;
        }
      }
      const minLabel = Number.isFinite(legendMinElevation) ? `${Math.round(legendMinElevation)}m` : '-';
      const maxLabel = Number.isFinite(legendMaxElevation) ? `${Math.round(legendMaxElevation)}m` : '-';
      lg.innerHTML = `
        <h4>海拔渐变</h4>
        <div class="lg-row"><div class="swatch elev-grad" style="width:140px"></div></div>
        <div class="lg-row" style="justify-content:space-between"><span>${minLabel}</span><span>${maxLabel}</span></div>
      `;
    }
  }
  /* ============ Wire up controls ============ */
  // tabs
  let lastNonDayMode = selectors.mode() === 'day' ? 'elev' : selectors.mode();
  const sidebarTabCommands:Record<string, any> = {
    groups:STUDIO_COMMANDS.WORKSPACE_GROUPS,
    trails:STUDIO_COMMANDS.WORKSPACE_TRAILS,
    days:STUDIO_COMMANDS.WORKSPACE_ITINERARY,
  };

  function activateSidebarTab(tabName: any) {
    const tab = document.querySelector(`.tab[data-tab="${tabName}"]`);
    const pane = document.getElementById('tab-' + tabName);
    if(!tab || !pane) return false;
    document.querySelectorAll('.tab').forEach((item: any) => item.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach((item: any) => item.classList.remove('active'));
    tab.classList.add('active');
    pane.classList.add('active');
    if(tabName === 'days') {
      if(selectors.mode() !== 'day') lastNonDayMode = selectors.mode();
      buildDaysTab();
      setMapMode('day');
    } else if(selectors.mode() === 'day') {
      if(typeof clearDaySegmentPreview === 'function') clearDaySegmentPreview({silent:true});
      setMapMode(lastNonDayMode || 'elev');
      if(typeof refreshElevBar === 'function') refreshElevBar();
    }
    return true;
  }

  document.querySelectorAll('.tab').forEach((t: any) => {
    const commandId = sidebarTabCommands[t.dataset.tab];
    if(commandId) t.dataset.commandId = commandId;
    t.addEventListener('click', () => {
      if(commandId) dispatchStudioCommand(commandId);
    });
  });

  // day collapse
  document.addEventListener('click', (e: any) => {
    if(e.target.closest('[data-toggle]')) {
      e.target.closest('[data-toggle]').nextElementSibling.classList.toggle('open');
    }
  });

  function setMapMode(mode: any, opts: any = {}) {
    document.querySelectorAll('[data-mode]').forEach((x: any) => {
      const active = x.dataset.mode === mode;
      x.classList.toggle('on', active);
      x.setAttribute('aria-pressed', String(active));
    });
    stateActions.setMode(mode);
    if(mode !== 'day') lastNonDayMode = mode;
    // 标注点模式下显示 tag 选择面板，并确保已渲染按钮
    const wpModePanel = document.getElementById('waypoint-mode-tags');
    if(wpModePanel) {
      wpModePanel.style.display = selectors.mode() === 'waypoint' ? 'block' : 'none';
      if(selectors.mode() === 'waypoint') {
        // 防御性重渲染（避免在某些时序下 grid 为空）
        try { buildWaypointModeTagGrid(); } catch(e) {}
      }
    }
    // 切换模式后更新模式·标注点 标题 + 重建 filter-grid（visibleTags 现在是该模式独立 Set）
    if(typeof updateModeTagTitle === 'function') updateModeTagTitle();
    if(typeof buildFilterGrid === 'function') buildFilterGrid();
    drawTracks(); drawWaypoints(); buildLegend();
    if(opts.toast) showToast(opts.toast, 'info');
    commandRegistry.notifyChanged();
  }

  function enterInteractionRenderMode(toolName: any) {
    if(selectors.mode() !== 'waypoint') {
      setMapMode('waypoint', { toast: `${toolName}已切换到标注点模式以提升拖动流畅度` });
    }
  }

  // mode buttons
  document.querySelectorAll('[data-mode]').forEach((b: any) => {
    const commandId = b.dataset.mode === 'waypoint'
      ? STUDIO_COMMANDS.MODE_WAYPOINT
      : STUDIO_COMMANDS.MODE_ELEVATION;
    b.dataset.commandId = commandId;
    b.addEventListener('click', () => dispatchStudioCommand(commandId));
  });

  // 标注点模式：tag 选择按钮
  function buildWaypointModeTagGrid() {
    const grid = document.getElementById('wpmode-tag-grid');
    if(!grid) return;
    grid.innerHTML = '';
    if(typeof TAG_RULES_JS === 'undefined') return;  // 还没定义，等后面再调
    TAG_RULES_JS.forEach(([tag, kws, icon, color]: any) => {
      const btn = document.createElement('button');
      const on = selectors.waypointModeTags().has(tag);
      btn.className = 'btn-mini waypoint-mode-tag' + (on ? ' on' : '');
      btn.innerHTML = `<span class="waypoint-filter-icon" aria-hidden="true" style="color:${color}">${waypointIconMarkup(tag)}</span><span>${t('tag.'+tag)}</span>`;
      btn.addEventListener('click', () => {
        stateActions.setWaypointTag(tag, !selectors.waypointModeTags().has(tag));
        buildWaypointModeTagGrid();
        if(selectors.mode() === 'waypoint') drawWaypoints();
      });
      grid.appendChild(btn);
    });
  }
  // 不在这里立即调，TAG_RULES_JS 还未定义；放到 Boot 里调

  // base layer
  document.querySelectorAll('[data-base]').forEach((b: any) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('[data-base]').forEach((x: any)=>x.classList.remove('on'));
      b.classList.add('on');
      map.removeLayer(getCurrentBase());
      setCurrentBase(baseLayers[b.dataset.base].addTo(map));
    });
  });

  // show track checkbox
  const _showTrackEl = document.getElementById('showTrack');
  if(_showTrackEl) _showTrackEl.addEventListener('change', (e: any) => {
    stateActions.setDisplay('showTrack', e.target.checked);
    drawTracks();
  });
  const _showLabelEl = document.getElementById('showLabel');
  if(_showLabelEl) _showLabelEl.addEventListener('change', (e: any) => {
    stateActions.setDisplay('showLabel', e.target.checked);
    drawWaypoints();
  });
  const _showHighPointEl = document.getElementById('showHighPoint');
  if(_showHighPointEl) _showHighPointEl.addEventListener('change', (e: any) => {
    stateActions.setDisplay('showHighPoint', e.target.checked);
    drawWaypoints();
  });

  function syncDisplayControls() {
    const display = selectors.display();
    if(_showTrackEl) _showTrackEl.checked = display.showTrack;
    if(_showLabelEl) _showLabelEl.checked = display.showLabel;
    if(_showHighPointEl) _showHighPointEl.checked = display.showHighPoint;
  }

  // filter all/none
  document.getElementById('filterAll').addEventListener('click', () => {
    stateActions.replaceVisibleTags(['start','end','camp','pass','water','supply','fork','warn','shelter','village','bridge','river','other']);
    buildFilterGrid(); drawWaypoints();
  });
  document.getElementById('filterNone').addEventListener('click', () => {
    stateActions.replaceVisibleTags([]);
    buildFilterGrid(); drawWaypoints();
  });

  // click empty to clear escape
  map.on('click', (e: any) => {
    if(selectors.activeEscape()) {
      const target = e.originalEvent.target;
      if(!target.closest('.leaflet-marker-icon, .leaflet-interactive')) clearEscape();
    }
  });


  return Object.freeze({
    renderPrimaryCard, primaryMiniController, clampPrimaryMiniPosition, applyPrimaryMiniPosition,
    schedulePrimaryMiniPositionApply, savePrimaryMiniPosition, bindPrimaryMiniDrag, buildPrimaryMini,
    floatingPanelController, initFloatingPanelPositions, updateModeTagTitle, buildTrailThumbnail,
    renderGroupTabs, renderBatchToolbar, moveBatchToGroup,
    isDetailButtonTarget, handleTrailCardClick, editTrailSource,
    editTrailName, editTrailId, confirmDeleteTrail, handleTrailDetailClick,
    handleTrailGroupChange, renderTrailCard, buildTrailList, buildFilterGrid,
    dayPreviewController, dayPreviewState, clearDaySegmentPreview,
    handleDayPreviewInteractionEvent, showDaySegmentPreview, buildDaysTab,
    selectedNearbyWaypointRefs, appendNearbyWaypointPicker, appendEscapeTools,
    applyEscapeFilters, appendEscapeRoutesForDay, buildLegend, activateSidebarTab,
    setMapMode, enterInteractionRenderMode, buildWaypointModeTagGrid, syncDisplayControls,
    dispose:() => { disposeCampWeatherPanels(); dependencies.views.dispose(); },
  });
}
