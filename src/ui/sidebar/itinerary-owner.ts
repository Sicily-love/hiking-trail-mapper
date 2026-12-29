import type {SidebarComponentViews} from './component-views.ts';
import type {ItinerarySidebarDependencies} from './dependencies.ts';
export type {ItinerarySidebarDependencies} from './dependencies.ts';

/** Owns itinerary previews, day cards, nearby waypoints, and escape-route sections. */
export function createItinerarySidebar(dependencies: ItinerarySidebarDependencies) {
  const {views, DAY_ITINERARY_WAYPOINT_TAGS, HTM_APP, HTM_CORE, L, STUDIO_COMMANDS, beginRuntimeInteraction,
    cancelRuntimeInteraction, clearEscape, dayPalette, document, escapeController, escapeUiText,
    createWorkbenchIcon, dispatchStudioCommand, fitWorkspaceBounds, getCurrentLang, hideMeasureElevReadout, interactionManager, map,
    markTrailRevision, measureMarker, measureState, mountCampWeather, projectActions,
    projectSelectors, recordProjectEdit, refreshElevBar, runtimeContext, sanitizeExternalHttpUrl,
    sanitizeHexColor, saveToStorage, selectors, setMeasureElevHint, showEscape, showToast, studioDialogs, t,
    tagColors, trailGroup, requestSegmentExit, waypointIconMarkup, wpMarkers} = dependencies;
  const campWeatherCleanups = dependencies.campWeatherCleanups as Set<() => void>;
  const disposeCampWeatherPanels = dependencies.disposeCampWeatherPanels as () => void;
  const dayPreviewController = HTM_APP.createDayPreviewController(runtimeContext);
  const dayPreviewState = dayPreviewController.state as {layer: ReturnType<typeof L.layerGroup> | null} & typeof dayPreviewController.state;

  function clearDaySegmentPreview(opts: any = {}) {
    if(!opts.fromManager && cancelRuntimeInteraction('day-preview', opts.reason || 'cancelled')) return;
    if(dayPreviewState.layer) dayPreviewState.layer.clearLayers();
    dayPreviewController.exit();
    document.querySelectorAll('.day-preview-target.active').forEach((el: any) => el.classList.remove('active'));
    if(!measureState.active) hideMeasureElevReadout();
    if(!opts.silent && typeof refreshElevBar === 'function') refreshElevBar();
  }

  function handleDayPreviewInteractionEvent(event: any) {
    if(event.type === 'refresh' && typeof refreshElevBar === 'function') refreshElevBar();
  }

  function showDaySegmentPreview(trail: any, dm: any) {
    if(interactionManager.current.kind === 'segment') {
      void requestSegmentExit('switch-day-preview').then((exited: any) => {
        if(exited) showDaySegmentPreview(trail, dm);
      });
      return;
    }
    const plan = dayPreviewController.prepare(trail.id, dm, 1200);
    if(!plan) { showToast('这一天缺少可定位的轨迹范围', 'error'); return; }
    if(interactionManager.current.kind === 'day-preview'
        && dayPreviewController.isActive(trail.id, dm.d)) {
      clearDaySegmentPreview();
      return;
    }
    const session = beginRuntimeInteraction('day-preview', 'preview', trail, {
      onEvent: handleDayPreviewInteractionEvent,
      onCancel: (opts: any) => clearDaySegmentPreview(opts),
    });
    if(!session) return;
    if(!dayPreviewController.activate(plan)) {
      clearDaySegmentPreview({reason:'owner-invalid'});
      return;
    }
    const model = plan.model;
    if(!dayPreviewState.layer) dayPreviewState.layer = L.layerGroup().addTo(map);
    dayPreviewState.layer.clearLayers();
    L.polyline(model.latLngs, model.lineStyle).addTo(dayPreviewState.layer);
    fitWorkspaceBounds(
      L.latLngBounds(model.latLngs),
      model.fitOptions,
      {source:'day-preview'},
    );
    model.endpoints.forEach((endpoint: any) => {
      measureMarker(endpoint.lat, endpoint.lng, endpoint.label, endpoint.color).addTo(dayPreviewState.layer);
    });
    document.querySelectorAll(`[data-day-preview="${dm.d}"]`).forEach((el: any) => el.classList.add('active'));
    const stats = plan.stats;
    const distEl = document.getElementById('m-dist');
    const distBox = document.getElementById('measure-distance');
    if(distEl && stats) distEl.textContent = Number(stats.km || 0).toFixed(1) + ' km';
    if(distBox) distBox.classList.add('active');
    setMeasureElevHint('');
    if(typeof refreshElevBar === 'function') refreshElevBar();
  }

  function buildDaysTab() {
    const tab = document.getElementById('tab-days');
    if(!tab) return;
    disposeCampWeatherPanels();
    views.clearDays();
    tab.replaceChildren();
    // 只显示主轨迹的行程
    const trail = projectSelectors.trails().find((t: any) => t.id === selectors.primaryTrailId());
    if(!trail) return;
    const trailHdr = document.createElement('div');
    trailHdr.className = 'days-summary';
    const totalDays = trail.day_meta && trail.day_meta.length ? trail.day_meta.length : (trail.days || 0);
    trailHdr.innerHTML = `
      <h3 style="color:${sanitizeHexColor(trail.color)}">★ ${escapeUiText(trail.name)}（主轨迹）</h3>
      <div class="days-summary-meta">
        <span>${totalDays || '-'} 天</span>
        <span>${trail.stats && trail.stats.distance_km != null ? trail.stats.distance_km : '-'} km</span>
        <span>↑ ${trail.stats && trail.stats.ascent_m != null ? trail.stats.ascent_m : '-'} m</span>
        <span>最高 ${trail.stats && trail.stats.max_elev != null ? trail.stats.max_elev : '-'} m</span>
      </div>
    `;
    tab.appendChild(trailHdr);

    const escapeFilters = appendEscapeTools(tab, trail);

    // v1.26.0：若无 day_meta，显示占位提示
    if(!trail.day_meta || trail.day_meta.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:12px;color:var(--text-muted);font-size:11px;line-height:1.6';
      empty.innerHTML = '尚未设置每日行程。<br>点工具栏 <b>📅 分段</b> 在主轨迹上选点标记每天。';
      tab.appendChild(empty);
      appendEscapeRoutesForDay(tab, trail, null, true);
      if(escapeFilters) applyEscapeFilters(tab, escapeFilters);
      return;
    }

    const unassignedRoutes = (trail.escape_routes || []).filter((route: any) => HTM_CORE.escapeRouteDays(route).length === 0);
    if(unassignedRoutes.length) appendEscapeRoutesForDay(tab, trail, null);

    trail.day_meta.forEach((dm: any, dIdx: any) => {
        const range = HTM_CORE.getDayIndexRange(trail, dm);
        const computed = HTM_CORE.computeDayRangeStats(trail, range);
        const dayKm = Number.isFinite(Number(dm.km)) ? Number(dm.km) : (computed?.km || 0);
        const dayAsc = Number.isFinite(Number(dm.asc)) ? Number(dm.asc) : (computed?.asc || 0);
        const dayDesc = Number.isFinite(Number(dm.desc)) ? Number(dm.desc) : (computed?.desc || 0);
        const dayMax = Number.isFinite(Number(dm.max)) ? Number(dm.max) : (computed?.max || 0);
        const dayMin = Number.isFinite(Number(dm.min)) ? Number(dm.min) : (computed?.min || 0);
        const dayWps = trail.waypoints.filter((w: any) => {
          // v1.27.0：优先用 wp.day 字段；否则用 day_meta cumulative km 划分
          if(w.day != null) return w.day === dm.d;
          if(range && w.gps_idx != null) return w.gps_idx >= range.iStart && w.gps_idx <= range.iEnd;
          let prevKm = 0;
          for(let i=0;i<dIdx;i++) prevKm += trail.day_meta![i].km;
          const endKm = prevKm + dm.km;
          return w.km >= prevKm - 0.5 && w.km <= endKm + 0.5;
        });
        const block = document.createElement('div');
        block.className = 'day-block';
        block.dataset.day = String(dm.d);
        const color = dayPalette[dIdx % dayPalette.length];
        const routeText = dm.seg || ((dayKm || '-') + 'km · ↑' + (Math.round(dayAsc) || '-') + ' · ↓' + (Math.round(dayDesc) || '-') + ' · ⛰' + (Math.round(dayMax) || '-'));
        const campName = dm.camp || '未设置扎营点';
        const dayEndPoint = range ? trail.track[range.iEnd] : null;
        const campElevNum = dayEndPoint && Number.isFinite(Number(dayEndPoint[2]))
          ? Number(dayEndPoint[2])
          : ((dm.camp_elev == null || dm.camp_elev === '') ? NaN : Number(dm.camp_elev));
        const campElevText = Number.isFinite(campElevNum) ? Math.round(campElevNum) + ' m' : '-';
        block.style.setProperty('--day-color', color);
        views.daySummary(block, {day:dm.d, route:routeText, km:dayKm, asc:dayAsc, desc:dayDesc,
          max:dayMax, min:dayMin, camp:campName, campElevation:campElevText});
        const campRow = block.querySelector('.day-camp');
        const dayBody = block.querySelector('.day-body');
        if(campRow && dayBody && dayEndPoint
          && Number.isFinite(Number(dayEndPoint[0]))
          && Number.isFinite(Number(dayEndPoint[1]))) {
          const weatherHost = document.createElement('div');
          weatherHost.className = 'day-camp-weather';
          weatherHost.hidden = true;
          const weatherToggle = document.createElement('button');
          weatherToggle.type = 'button';
          weatherToggle.className = 'day-camp__weather-toggle';
          weatherToggle.setAttribute('aria-expanded', 'false');
          weatherToggle.append(createWorkbenchIcon(document, 'cloud-sun', {size:14}));
          const weatherToggleLabel = document.createElement('span');
          weatherToggleLabel.textContent = t('weather.show');
          weatherToggle.append(weatherToggleLabel);
          campRow.append(weatherToggle);
          campRow.after(weatherHost);
          let weatherCleanup:any = null;
          const closeWeather = () => {
            if(weatherCleanup) weatherCleanup();
            weatherCleanup = null;
            weatherHost.replaceChildren();
            weatherHost.hidden = true;
            weatherToggle.setAttribute('aria-expanded', 'false');
            weatherToggleLabel.textContent = t('weather.show');
          };
          campWeatherCleanups.add(closeWeather);
          weatherToggle.addEventListener('click', (event:Event) => {
            event.stopPropagation();
            if(weatherCleanup) {
              closeWeather();
              return;
            }
            weatherHost.hidden = false;
            weatherToggle.setAttribute('aria-expanded', 'true');
            weatherToggleLabel.textContent = t('weather.hide');
            weatherCleanup = mountCampWeather(weatherHost, {
              lat:Number(dayEndPoint[0]),
              lng:Number(dayEndPoint[1]),
              elevationM:Number.isFinite(campElevNum) ? campElevNum : undefined,
              name:campName,
            }, {autoLoad:true});
          });
        }
        tab.appendChild(block);
        block.querySelectorAll('.day-preview-target').forEach((el: any) => {
          el.addEventListener('click', (e: any) => {
            e.stopPropagation();
            showDaySegmentPreview(trail, dm);
          });
        });
        const list = block.querySelector('.wp-list')!;
        // v1.27.0：行程 tab 固定显示这几类关键信息（不受 filter 影响）
        dayWps.forEach((wp: any) => {
          if(!DAY_ITINERARY_WAYPOINT_TAGS.has(wp.tag)) return;
          const item = document.createElement('div');
          item.className = 'wp-item';
          item.dataset.waypointTag = wp.tag;
          item.innerHTML = `
            <div class="wp-icon" style="color:${tagColors[wp.tag] || '#64748b'}">${waypointIconMarkup(wp)}</div>
            <div style="flex:1">
              <div class="wp-name" style="color:${sanitizeHexColor(tagColors[wp.tag])}">${escapeUiText(wp.label)}</div>
              <div class="wp-meta">km ${wp.km} · ${wp.elev}m · ${t('tag.'+wp.tag) || wp.tag}</div>
            </div>
          `;
          item.addEventListener('click', () => {
            clearEscape();
            map.flyTo([wp.lat, wp.lng], 15, {duration:0.7});
            setTimeout(() => {
              const m = wpMarkers[`${trail.id}#${wp.id}`] as {openPopup():void} | undefined;
              m?.openPopup();
            }, 800);
          });
          list.appendChild(item);
        });
        appendNearbyWaypointPicker(block.querySelector('.nearby-waypoint-slot'), trail, dm, range);
        appendEscapeRoutesForDay(block.querySelector('.day-escape-slot'), trail, dm.d);
      });
    if(escapeFilters) applyEscapeFilters(tab, escapeFilters);
  }

  function selectedNearbyWaypointRefs(trail: any, day: any) {
    const stored = trail.itinerary_waypoint_refs;
    if(!stored || typeof stored !== 'object') return new Set();
    return new Set(Array.isArray(stored[String(day)]) ? stored[String(day)] : []);
  }

  function appendNearbyWaypointPicker(container: any, trail: any, dm: any, range: any) {
    if(!container || !range) return;
    const sources = projectSelectors.trails().filter((candidate: any) =>
      candidate.id !== trail.id && trailGroup(candidate) === selectors.activeGroup());
    const candidates = HTM_CORE.collectNearbyItineraryWaypoints(trail.track, range, sources, 200)
      .filter((candidate: any) => DAY_ITINERARY_WAYPOINT_TAGS.has(candidate.waypoint.tag));
    if(!candidates.length) return;
    const selected = selectedNearbyWaypointRefs(trail, dm.d);
    const details = document.createElement('details');
    details.className = 'nearby-waypoint-picker';
    const summary = document.createElement('summary');
    const updateSummary = () => {
      const count = [...details.querySelectorAll('input[type="checkbox"]')].filter((input: any) => input.checked).length;
      summary.textContent = `${getCurrentLang() === 'zh' ? '附近轨迹标注' : 'Nearby trail waypoints'} · ${count}/${candidates.length}`;
    };
    details.append(summary);
    const options = document.createElement('div');
    options.className = 'nearby-waypoint-options';
    candidates.forEach((candidate: any) => {
      const wp = candidate.waypoint;
      const item = document.createElement('label');
      item.className = 'nearby-waypoint-option';
      item.dataset.waypointRef = candidate.ref;
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = selected.has(candidate.ref);
      const icon = document.createElement('span');
      icon.className = 'wp-icon';
      icon.style.color = tagColors[wp.tag] || '#64748b';
      icon.innerHTML = waypointIconMarkup(wp);
      const copy = document.createElement('span');
      copy.className = 'nearby-waypoint-copy';
      const title = document.createElement('b');
      title.textContent = wp.label || wp.name || t('tag.' + (wp.tag || 'other'));
      const meta = document.createElement('small');
      meta.textContent = `${candidate.sourceTrailName} · ${candidate.distanceM} m · ${t('tag.' + (wp.tag || 'other'))}`;
      copy.append(title, meta);
      item.append(checkbox, icon, copy);
      checkbox.addEventListener('change', () => {
        const refs = selectedNearbyWaypointRefs(trail, dm.d);
        if(checkbox.checked) refs.add(candidate.ref);
        else refs.delete(candidate.ref);
        recordProjectEdit('编辑行程标注', 'Edit itinerary waypoints', () => {
          projectActions.mutateTrail(trail.id, 'itinerary.waypoints', (candidate: any) => {
            candidate.itinerary_waypoint_refs = {
              ...(candidate.itinerary_waypoint_refs || {}),
              [String(dm.d)]:[...refs],
            };
          });
          item.classList.toggle('selected', checkbox.checked);
          markTrailRevision(trail);
          saveToStorage();
          updateSummary();
        });
      });
      item.classList.toggle('selected', checkbox.checked);
      options.append(item);
    });
    details.append(options);
    container.append(details);
    updateSummary();
  }

  function appendEscapeTools(container: any, trail: any) {
    const routes = trail.escape_routes || [];
    const tools = document.createElement('section');
    tools.className = 'itinerary-escape-tools';
    const addBtn = document.createElement('button');
    addBtn.className = 'itinerary-escape-add';
    addBtn.textContent = getCurrentLang() === 'zh' ? '＋ 规划下撤路线' : '+ Plan escape route';
    addBtn.dataset.commandId = STUDIO_COMMANDS.ESCAPE_TOGGLE;
    addBtn.addEventListener('click', () => dispatchStudioCommand(STUDIO_COMMANDS.ESCAPE_TOGGLE));
    if(!routes.length) {
      tools.append(addBtn);
      container.append(tools);
      return null;
    }
    const filters = document.createElement('div');
    filters.className = 'escape-filter-bar';
    const nameFilter = document.createElement('input');
    nameFilter.type = 'search';
    nameFilter.className = 'escape-filter-input';
    nameFilter.placeholder = getCurrentLang() === 'zh' ? '筛选下撤方案' : 'Filter escape routes';
    nameFilter.setAttribute('aria-label', nameFilter.placeholder);
    const directionFilter = document.createElement('select');
    const dayFilter = document.createElement('select');
    const referenceFilter = document.createElement('select');
    for(const select of [directionFilter, dayFilter, referenceFilter]) select.className = 'escape-filter-select';
    const addOption = (select: any, value: any, label: any) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.append(option);
    };
    addOption(directionFilter, 'all', getCurrentLang() === 'zh' ? '全部方向' : 'All directions');
    addOption(directionFilter, 'forward', getCurrentLang() === 'zh' ? '正向' : 'Forward');
    addOption(directionFilter, 'reverse', getCurrentLang() === 'zh' ? '反向' : 'Reverse');
    addOption(dayFilter, 'all', getCurrentLang() === 'zh' ? '全部 Day' : 'All days');
    [...new Set(routes.flatMap((route: any) => HTM_CORE.escapeRouteDays(route)))]
      .sort((left: any, right: any) => left - right)
      .forEach((day: any) => addOption(dayFilter, String(day), `D${day}`));
    if(routes.some((route: any) => HTM_CORE.escapeRouteDays(route).length === 0)) {
      addOption(dayFilter, 'none', getCurrentLang() === 'zh' ? '未关联 Day' : 'No day');
    }
    addOption(referenceFilter, 'all', getCurrentLang() === 'zh' ? '全部依据轨迹' : 'All references');
    const references = new Map();
    routes.forEach((route: any) => references.set(route._anchor?.trailId || trail.id, route._anchor?.trailName || trail.name));
    references.forEach((name: any, id: any) => addOption(referenceFilter, id, name));
    const count = document.createElement('span');
    count.className = 'escape-filter-count';
    filters.append(nameFilter, directionFilter, dayFilter, referenceFilter, count);
    tools.append(filters, addBtn);
    container.append(tools);
    for(const control of [nameFilter, directionFilter, dayFilter, referenceFilter]) {
      control.addEventListener(control === nameFilter ? 'input' : 'change', () => applyEscapeFilters(container, {nameFilter, directionFilter, dayFilter, referenceFilter, count}));
    }
    return {nameFilter, directionFilter, dayFilter, referenceFilter, count};
  }

  function applyEscapeFilters(container: any, filters: any) {
    const query = filters.nameFilter.value.trim().toLocaleLowerCase();
    const visibleRouteIds = new Set();
    container.querySelectorAll('.escape-item').forEach((item: any) => {
      const days = (item.dataset.days || '').split(',').filter(Boolean);
      const dayMatches = filters.dayFilter.value === 'all'
        || (filters.dayFilter.value === 'none' ? days.length === 0 : days.includes(filters.dayFilter.value));
      const matches = (!query || (item.dataset.name || '').includes(query))
        && (filters.directionFilter.value === 'all' || item.dataset.direction === filters.directionFilter.value)
        && dayMatches
        && (filters.referenceFilter.value === 'all' || item.dataset.reference === filters.referenceFilter.value);
      item.hidden = !matches;
      if(matches) visibleRouteIds.add(item.dataset.id);
    });
    container.querySelectorAll('.day-escape-section').forEach((section: any) => {
      section.hidden = !section.querySelector('.escape-item:not([hidden])');
    });
    filters.count.textContent = `${visibleRouteIds.size}/${new Set([...container.querySelectorAll('.escape-item')].map((item: any) => item.dataset.id)).size}`;
  }

  function appendEscapeRoutesForDay(container: any, trail: any, day: any, includeAll: any = false) {
    if(!container) return;
    const routes = (trail.escape_routes || []).filter((route: any) => {
      if(includeAll) return true;
      const days = HTM_CORE.escapeRouteDays(route);
      return day == null ? days.length === 0 : days.includes(Number(day));
    });
    if(!routes.length) return;
    const section = document.createElement('section');
    section.className = 'day-escape-section';
    const heading = document.createElement('h4');
    heading.className = 'day-escape-heading';
    heading.textContent = day == null
      ? (getCurrentLang() === 'zh' ? '未关联行程的下撤方案' : 'Unassigned escape routes')
      : `${getCurrentLang() === 'zh' ? '本日下撤方案' : 'Escape routes'} · ${routes.length}`;
    const routeList = document.createElement('div');
    routeList.className = 'escape-route-list';
    routes.forEach((r: any) => {
        const item = document.createElement('div');
        item.className = 'escape-item';
        item.dataset.trail = trail.id;
        item.dataset.id = r.id;
        const direction = HTM_CORE.resolveEscapeRouteDirection(r);
        const referenceId = r._anchor?.trailId || trail.id;
        const routeDays = HTM_CORE.escapeRouteDays(r);
        item.dataset.name = String(r.name || '').toLocaleLowerCase();
        item.dataset.direction = direction;
        item.dataset.reference = referenceId;
        item.setAttribute('data-days', routeDays.join(','));
        views.escapeRoute(item, {route:r, days:routeDays, direction,
          crossTrail:!!r._anchor && r._anchor.trailId !== trail.id, english:getCurrentLang() === 'en'});
        item.addEventListener('click', (e: any) => {
          if(e.target.classList.contains('escape-del-btn')) {
            const delId = e.target.dataset.id;
            const wasActive = selectors.activeEscape() === delId;
            if(recordProjectEdit('删除下撤路线', 'Delete escape route', () => escapeController.deleteRoute(trail.id, delId))) {
              if(wasActive) clearEscape();
              saveToStorage();
              buildDaysTab();
            }
            return;
          }
          if(selectors.activeEscape() === r.id) {
            clearEscape();
          } else {
            document.querySelectorAll('.escape-item').forEach((el: any) => el.classList.remove('active'));
            document.querySelectorAll('.escape-item').forEach((el: any) => {
              if(el.dataset.id === r.id && el.dataset.trail === trail.id) el.classList.add('active');
            });
            showEscape(trail.id, r.id);
          }
        });
        routeList.appendChild(item);
      });
    section.append(heading, routeList);
    container.appendChild(section);
  }
  return Object.freeze({
    dayPreviewController, dayPreviewState, clearDaySegmentPreview, handleDayPreviewInteractionEvent,
    showDaySegmentPreview, buildDaysTab, selectedNearbyWaypointRefs, appendNearbyWaypointPicker,
    appendEscapeTools, applyEscapeFilters, appendEscapeRoutesForDay,
  });
}
