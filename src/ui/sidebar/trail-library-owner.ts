import type {SidebarComponentViews} from './component-views.ts';
import type {TrailLibraryDependencies} from './dependencies.ts';
export type {TrailLibraryDependencies} from './dependencies.ts';

/** Owns trail groups, trail cards, batch actions, and waypoint filter chips. */
export function createTrailLibrary(dependencies: TrailLibraryDependencies) {
  const {views, applyChange, createWorkbenchIcon, deleteTrail, document, downloadTrailKML, drawWaypoints,
    escapeUiText, getCurrentLang, getGroups, isTrailActive, projectActions, projectSelectors,
    recordProjectEdit, reverseTrail, sanitizeExternalHttpUrl, sanitizeHexColor, selectors, showToast,
    stateActions, studioDialogs, switchGroup, t, tagColors, toggleTrailActive, toggleTrailBatch,
    toggleTrailExpanded, trailController, trailGroup, waypointIconMarkup} = dependencies;
  // 生成轨迹缩略图：左侧轨迹形状（GPS 平面投影 + 类等高线底） + 右侧海拔迷你图
  function buildTrailThumbnail(tr: any) {
    const W = 280, H = 60;
    const pad = 4;
    const track = tr.track || [];
    if(track.length < 2) return '';
    // 左侧 33% 区域：地图轨迹（lat/lng 投影到 box）
    const mapW = Math.floor(W * 0.34) - pad * 2;
    const mapH = H - pad * 2;
    const lats = track.map((p: any) => p[0]);
    const lngs = track.map((p: any) => p[1]);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const latR = maxLat - minLat || 1, lngR = maxLng - minLng || 1;
    // 等比缩放
    const aspectMap = mapW / mapH;
    const aspectGeo = lngR / latR;
    let mw, mh;
    if(aspectGeo > aspectMap) { mw = mapW; mh = mapW / aspectGeo; }
    else { mh = mapH; mw = mapH * aspectGeo; }
    const mox = pad + (mapW - mw) / 2;
    const moy = pad + (mapH - mh) / 2;
    const proj = (lat: any, lng: any) => [
      mox + ((lng - minLng) / lngR) * mw,
      moy + (1 - (lat - minLat) / latR) * mh,
    ];
    // 抽稀：最多 80 个点
    const stride = Math.max(1, Math.floor(track.length / 80));
    const mapPts = [];
    for(let i = 0; i < track.length; i += stride) mapPts.push(proj(track[i][0], track[i][1]));
    if(mapPts[mapPts.length-1][0] !== proj(track[track.length-1][0], track[track.length-1][1])[0])
      mapPts.push(proj(track[track.length-1][0], track[track.length-1][1]));
    const mapPath = 'M ' + mapPts.map((p: any) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' L ');
    // 起终点
    const startPt = mapPts[0], endPt = mapPts[mapPts.length-1];
    // 山顶（最高海拔点）在地图上的位置
    let peakIdxAll = 0, maxAlt = -Infinity;
    for(let i=0; i<track.length; i++) {
      if((track[i][2] || 0) > maxAlt) { maxAlt = track[i][2] || 0; peakIdxAll = i; }
    }
    const peakMapPt = proj(track[peakIdxAll][0], track[peakIdxAll][1]);

    // 右侧 65% 区域：迷你海拔
    const elevX = Math.floor(W * 0.36) + pad;
    const elevW = W - elevX - pad;
    const elevH = H - pad * 2;
    const eY = pad;
    const alts = track.map((p: any) => p[2]);
    const minE = Math.min(...alts), maxE = Math.max(...alts);
    const eR = maxE - minE || 1;
    const eStride = Math.max(1, Math.floor(track.length / 70));
    const ePts = [];
    for(let i = 0; i < track.length; i += eStride) {
      const x = elevX + (i / (track.length - 1)) * elevW;
      const y = eY + elevH * (1 - (alts[i] - minE) / eR);
      ePts.push([x, y]);
    }
    ePts.push([elevX + elevW, eY + elevH * (1 - (alts[alts.length-1] - minE) / eR)]);
    const elevPath = 'M ' + ePts.map((p: any) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' L ');
    const elevFill = elevPath + ` L ${elevX + elevW},${eY + elevH} L ${elevX},${eY + elevH} Z`;
    // 海拔图最高点
    const ePeakX = elevX + (peakIdxAll / (track.length - 1)) * elevW;
    const ePeakY = eY + elevH * (1 - (maxE - minE) / eR);
    // 最低点
    let valleyIdxAll = 0, minAlt = Infinity;
    for(let i=0; i<track.length; i++) {
      if((track[i][2] || 0) < minAlt) { minAlt = track[i][2] || 0; valleyIdxAll = i; }
    }
    const eValleyX = elevX + (valleyIdxAll / (track.length - 1)) * elevW;
    const eValleyY = eY + elevH * (1 - (minE - minE) / eR); // 最低点 y = elevH 底部

    const c = sanitizeHexColor(tr.color, '#3F5238');

    return `
      <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" style="width:100%;height:60px;display:block">
        <!-- 整体米色底 -->
        <rect x="0" y="0" width="${W}" height="${H}" fill="#FAF6EA" rx="3"/>
        <!-- 中间分隔线 -->
        <line x1="${Math.floor(W*0.345)}" y1="${pad}" x2="${Math.floor(W*0.345)}" y2="${H-pad}" stroke="#C8B998" stroke-width="0.5" stroke-dasharray="2,2"/>
        <!-- 左：地图轨迹 -->
        <path d="${mapPath}" fill="none" stroke="${c}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>
        <circle cx="${startPt[0].toFixed(1)}" cy="${startPt[1].toFixed(1)}" r="2" fill="#3F5238" stroke="#fff" stroke-width="0.7"/>
        <circle cx="${endPt[0].toFixed(1)}" cy="${endPt[1].toFixed(1)}" r="2" fill="#A8543C" stroke="#fff" stroke-width="0.7"/>
        <!-- 右：海拔填充 -->
        <path d="${elevFill}" fill="${c}" opacity="0.18"/>
        <path d="${elevPath}" fill="none" stroke="${c}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>
        <!-- 海拔图山顶 -->
        <circle cx="${ePeakX.toFixed(1)}" cy="${ePeakY.toFixed(1)}" r="1.6" fill="#A8543C" stroke="#fff" stroke-width="0.5"/>
        <!-- 海拔 max/min 标签（min 标在最低点附近） -->
        <text x="${ePeakX+4}" y="${ePeakY+3}" font-family="'Source Serif 4',serif" font-size="8" fill="#A8543C" font-style="italic">${Math.round(maxE)}m</text>
        <circle cx="${eValleyX.toFixed(1)}" cy="${eValleyY.toFixed(1)}" r="1.4" fill="#5C7A8C" stroke="#fff" stroke-width="0.4"/>
        <text x="${eValleyX+4}" y="${eValleyY-2}" font-family="'Source Serif 4',serif" font-size="8" fill="#5C7A8C" font-style="italic">${Math.round(minE)}m</text>
      </svg>
    `;
  }

  /* ═════════════════════════════════════════════════════════════════
     Trail 列表渲染（v1.17.0 拆分：主函数 + 4 个辅助）
     ─────────────────────────────────────────────────────────────────
     主函数 buildTrailList() 只负责编排：
       1. renderGroupTabs()        —— 顶部分组切换
       2. renderBatchToolbar()     —— 批量操作工具栏（size>0 才显示）
       3. renderTrailCard(tr)      —— 单张轨迹卡片
       4. attachTrailCardHandlers() —— 卡片事件绑定
     ═════════════════════════════════════════════════════════════════ */

  /** 独立轨迹组页面中的分组选择列表。 */
  function renderGroupTabs() {
    const groups = getGroups();
    const bar = document.createElement('div');
    bar.className = 'group-tab-bar studio-group-list';
    views.groups(bar, {
      groups:groups.map((name: string) => ({name, count:projectSelectors.readonlySnapshot().trails.filter(trail => trailGroup(trail) === name).length})),
      active:selectors.activeGroup(), english:getCurrentLang() === 'en', select:switchGroup,
    });
    return bar;
  }

  /** 批量工具栏（仅在 batchSelected.size > 0 时显示） */
  function renderBatchToolbar(others: any) {
    if(selectors.batchSelected().size === 0) return null;
    const toolbar = document.createElement('div');
    toolbar.className = 'batch-toolbar';

    const info = document.createElement('span');
    info.className = 'info';
    info.textContent = `已选 ${selectors.batchSelected().size} / ${others.length}`;
    toolbar.appendChild(info);

    const btn = (text: any, muted: any, onClick: any) => {
      const b = document.createElement('button');
      if(muted) b.className = 'muted';
      b.textContent = text;
      b.addEventListener('click', onClick);
      return b;
    };
    toolbar.appendChild(btn('全选', false, () => {
      stateActions.replaceBatch(others.map((t: any) => t.id));
      buildTrailList();
    }));
    toolbar.appendChild(btn('反选', false, () => {
      const cur = selectors.batchSelected();
      stateActions.replaceBatch(others.map((t: any) => t.id).filter((id: any) => !cur.has(id)));
      buildTrailList();
    }));

    const moveSel = document.createElement('select');
    const appendMoveOption = (value: any, label: any) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      moveSel.appendChild(option);
    };
    appendMoveOption('', '移到…');
    getGroups().filter((g: any) => g !== selectors.activeGroup()).forEach((g: any) => appendMoveOption(g, g));
    appendMoveOption('__new__', '＋ 新建组…');
    moveSel.addEventListener('change', async (e: any) => {
      let target = e.target.value;
      if(!target) return;
      if(target === '__new__') {
        const name = await studioDialogs.prompt({
          title:getCurrentLang() === 'zh' ? '新建分组' : 'New group',
          inputLabel:getCurrentLang() === 'zh' ? '分组名称' : 'Group name',
          required:true,
          confirmLabel:getCurrentLang() === 'zh' ? '创建' : 'Create',
          cancelLabel:getCurrentLang() === 'zh' ? '取消' : 'Cancel',
        });
        if(!name || !name.trim()) { e.target.value = ''; return; }
        target = name.trim();
      }
      moveBatchToGroup(target);
    });
    toolbar.appendChild(moveSel);

    toolbar.appendChild(btn('清除', true, () => {
      stateActions.replaceBatch([]);
      buildTrailList();
    }));
    return toolbar;
  }

  /** 执行批量移动（供 renderBatchToolbar 调用） */
  function moveBatchToGroup(target: any) {
    return recordProjectEdit('批量移动轨迹', 'Move selected trails', () => {
      const ids = [...selectors.batchSelected()];
      let moved = 0;
      projectSelectors.trails().forEach((t: any) => {
        if(!ids.includes(t.id)) return;
        const oldGroup = trailGroup(t);
        projectActions.mutateTrail(t.id, 'trail.move-group', (trail: any) => { trail.group = target; });
        // v1.21.0：如果被移动的 trail 是 activeGroup 的主轨迹，重新挑一条
        if(t.id === selectors.primaryTrailId()) {
          const remaining = projectSelectors.trails().filter((x: any) => trailGroup(x) === selectors.activeGroup() && x.id !== t.id);
          stateActions.setPrimaryTrail(remaining[0] ? remaining[0].id : null);
        }
        // v1.21.0：如果 trail 是它原来组的主轨迹，清掉原组的记忆（避免"幽灵主轨迹"）
        if(oldGroup !== target && selectors.primaryForGroup(oldGroup) === t.id) {
          const remaining = projectSelectors.trails().filter((x: any) => trailGroup(x) === oldGroup && x.id !== t.id);
          stateActions.setGroupPrimary(oldGroup, remaining[0] ? remaining[0].id : null);
        }
        moved++;
      });
      stateActions.replaceBatch([]);
      applyChange();
      showToast(`✓ 已将 ${moved} 条轨迹移至「${target}」`);
    });
  }

  /** 判断 click 是否来自"要走详情按钮独立 handler"的元素 */
  function isDetailButtonTarget(el: any) {
    return el.closest('.trail-link-btn')
        || el.closest('.trail-rename-btn')
        || el.classList.contains('trail-edit-link-btn')
        || el.classList.contains('trail-edit-id-btn')
        || el.classList.contains('trail-dl-kml-btn')
        || el.classList.contains('trail-reverse-btn')
        || el.classList.contains('trail-delete-btn')
        || el.classList.contains('set-primary-btn')
        || el.classList.contains('trail-group-select');
  }

  /** 卡片主点击 handler（复选框 / 展开箭头 / 其他区域=切换叠加） */
  function handleTrailCardClick(tr: any, e: any) {
    if(e.target.classList.contains('trail-checkbox')) {
      e.preventDefault(); e.stopPropagation();
      toggleTrailBatch(tr.id);
      buildTrailList();
      return true;
    }
    if(e.target.classList.contains('trail-expand-arrow')) {
      e.preventDefault(); e.stopPropagation();
      toggleTrailExpanded(tr.id);
      buildTrailList();
      return true;
    }
    if(isDetailButtonTarget(e.target)) return false; // 让详情按钮 handler 接管
    // 其他区域：切换地图叠加
    toggleTrailActive(tr.id);
    stateActions.setActiveEscape(null);
    document.querySelectorAll('.escape-item').forEach((el: any) => el.classList.remove('active'));
    applyChange();
    return true;
  }

  /** 展开态特有的详情按钮 handler（编辑 ID / 编辑链接 / 删除 / 反向 / 设为主 等） */
  async function editTrailSource(tr: any) {
    const newUrl = await studioDialogs.prompt({
      title:t('trail.editLink'),
      inputLabel:'URL',
      value:tr.source || '',
      selectOnOpen:true,
      confirmLabel:getCurrentLang() === 'zh' ? '保存' : 'Save',
      cancelLabel:getCurrentLang() === 'zh' ? '取消' : 'Cancel',
    });
    if(newUrl === null || !projectSelectors.trails().includes(tr)) return false;
    return recordProjectEdit('编辑轨迹来源', 'Edit trail source', () => {
      projectActions.mutateTrail(tr.id, 'trail.source', (trail: any) => { trail.source = newUrl.trim(); });
      applyChange();
      return true;
    });
  }

  async function editTrailName(tr: any) {
    const newName = await studioDialogs.prompt({
      title:getCurrentLang() === 'zh' ? '重命名轨迹' : 'Rename trail',
      inputLabel:getCurrentLang() === 'zh' ? '轨迹名称' : 'Trail name',
      value:tr.name,
      required:true,
      maxLength:120,
      selectOnOpen:true,
      confirmLabel:getCurrentLang() === 'zh' ? '保存' : 'Save',
      cancelLabel:getCurrentLang() === 'zh' ? '取消' : 'Cancel',
    });
    if(!newName || !projectSelectors.trails().includes(tr)) return false;
    return recordProjectEdit('重命名轨迹', 'Rename trail', () => trailController.renameTrail(tr.id, newName));
  }

  async function editTrailId(tr: any) {
    const newId = await studioDialogs.prompt({
      title:t('trail.editId'),
      inputLabel:'ID',
      value:tr.id,
      required:true,
      selectOnOpen:true,
      confirmLabel:getCurrentLang() === 'zh' ? '保存' : 'Save',
      cancelLabel:getCurrentLang() === 'zh' ? '取消' : 'Cancel',
      validate:(value: any) => {
        const trimmed = value.trim();
        return projectSelectors.trails().some((other: any) => other !== tr && other.id === trimmed)
          ? 'ID 已存在 / ID already exists'
          : null;
      },
    });
    if(!newId || !newId.trim() || newId === tr.id || !projectSelectors.trails().includes(tr)) return false;
    return recordProjectEdit('编辑轨迹 ID', 'Edit trail ID', () => {
      const trimmed = newId.trim();
      const oldId = tr.id;
      projectActions.mutateTrail(oldId, 'trail.rename-id', (trail: any) => { trail.id = trimmed; });
      stateActions.renameTrailId(oldId, trimmed);
      applyChange();
      return true;
    });
  }

  async function confirmDeleteTrail(tr: any) {
    const confirmed = await studioDialogs.confirm({
      title:getCurrentLang() === 'zh' ? '删除轨迹' : 'Delete trail',
      message:getCurrentLang() === 'zh' ? `确定删除「${tr.name}」吗？` : `Delete "${tr.name}"?`,
      danger:true,
      confirmLabel:getCurrentLang() === 'zh' ? '删除' : 'Delete',
      cancelLabel:getCurrentLang() === 'zh' ? '取消' : 'Cancel',
    });
    if(!confirmed || !projectSelectors.trails().includes(tr)) return false;
    deleteTrail(tr.id);
    return true;
  }

  function handleTrailDetailClick(tr: any, e: any) {
    if(e.target.closest('.trail-rename-btn')) {
      e.preventDefault(); e.stopPropagation();
      void editTrailName(tr);
      return true;
    }
    if(e.target.classList.contains('trail-edit-link-btn')) {
      e.preventDefault(); e.stopPropagation();
      void editTrailSource(tr);
      return true;
    }
    if(e.target.classList.contains('trail-edit-id-btn')) {
      e.preventDefault(); e.stopPropagation();
      void editTrailId(tr);
      return true;
    }
    if(e.target.classList.contains('trail-dl-kml-btn')) {
      e.preventDefault(); e.stopPropagation();
      downloadTrailKML(tr.id); return true;
    }
    if(e.target.classList.contains('trail-reverse-btn')) {
      e.preventDefault(); e.stopPropagation();
      reverseTrail(tr.id); return true;
    }
    if(e.target.classList.contains('trail-delete-btn')) {
      e.preventDefault(); e.stopPropagation();
      void confirmDeleteTrail(tr);
      return true;
    }
    if(e.target.classList.contains('set-primary-btn')) {
      e.preventDefault(); e.stopPropagation();
      stateActions.setPrimaryTrail(tr.id);
      stateActions.setTrailActive(tr.id, true);
      stateActions.setActiveEscape(null);
      document.querySelectorAll('.escape-item').forEach((el: any) => el.classList.remove('active'));
      applyChange();
      return true;
    }
    return false;
  }

  /** 分组下拉的 change handler（展开态） */
  async function handleTrailGroupChange(tr: any, newGroup: any, selectEl: any) {
    if(newGroup === '__new__') {
      const name = await studioDialogs.prompt({
        title:getCurrentLang() === 'zh' ? '新建分组' : 'New group',
        inputLabel:getCurrentLang() === 'zh' ? '分组名称' : 'Group name',
        required:true,
        confirmLabel:getCurrentLang() === 'zh' ? '创建' : 'Create',
        cancelLabel:getCurrentLang() === 'zh' ? '取消' : 'Cancel',
      });
      if(!name || !name.trim()) { selectEl.value = trailGroup(tr); return; }
      newGroup = name.trim();
    }
    recordProjectEdit('移动轨迹组', 'Move trail to group', () => {
      const oldGroup = trailGroup(tr);
      projectActions.mutateTrail(tr.id, 'trail.move-group', (trail: any) => { trail.group = newGroup; });
      // v1.21.0：如果被移出的 trail 是原组的主轨迹，清掉原组的记忆
      if(oldGroup !== newGroup && selectors.primaryForGroup(oldGroup) === tr.id) {
        const remaining = projectSelectors.trails().filter((t: any) => trailGroup(t) === oldGroup && t.id !== tr.id);
        stateActions.setGroupPrimary(oldGroup, remaining[0] ? remaining[0].id : null);
      }
      applyChange();
      showToast(`已移至「${newGroup}」组`);
    });
  }

  /** 渲染单张 trail 卡片并绑定所有 handler */
  function renderTrailCard(tr: any) {
    const card = document.createElement('div');
    const isActive = selectors.isTrailActive(tr);
    const isExpanded = selectors.expandedTrails().has(tr.id);
    const isBatchChecked = selectors.batchSelected().has(tr.id);
    const isPrimary = (tr.id === selectors.primaryTrailId());

    card.className = 'trail-card'
      + (isActive ? ' active' : '')
      + (isBatchChecked ? ' batch-checked' : '')
      + (isPrimary ? ' is-primary' : '');
    card.style.setProperty('--card-color', tr.color || '#3F5238');
    if(isBatchChecked) {
      card.style.outline = '2px solid var(--accent)';
      card.style.outlineOffset = '-2px';
    }

    views.trailHeader(card, {id:tr.id, name:tr.name, color:sanitizeHexColor(tr.color), active:isActive,
      expanded:isExpanded, selected:isBatchChecked, english:getCurrentLang() === 'en'});

    const bindCardEvents = () => {
      card.addEventListener('click', (e: any) => {
        if(handleTrailDetailClick(tr, e)) return;
        handleTrailCardClick(tr, e);
      });
    };

    if(!isExpanded) {
      bindCardEvents();
      return card;
    }

    // 展开态：header + 详情
    views.trailDetails(card, {trail:tr, thumbnail:buildTrailThumbnail(tr), sourceUrl:sanitizeExternalHttpUrl(tr.source), groups:getGroups(), group:trailGroup(tr), primary:isPrimary, t});

    // 详情区里的 <a class="trail-link-btn"> 保留浏览器默认行为（打开新标签），阻止 click 冒泡即可
    const linkBtn = card.querySelector('.trail-link-btn');
    if(linkBtn) linkBtn.addEventListener('click', (e: any) => e.stopPropagation());

    bindCardEvents();

    const groupSel = card.querySelector('.trail-group-select');
    if(groupSel) {
      groupSel.addEventListener('change', (e: any) => {
        e.stopPropagation();
        void handleTrailGroupChange(tr, e.target.value, e.target);
      });
    }
    return card;
  }

  function buildTrailList() {
    const list = document.getElementById('trail-list');
    if(!list) return;
    views.clearTrails();
    list.replaceChildren();

    const groupPanel = document.getElementById('trail-group-panel');
    const groupList = document.getElementById('trail-group-list');
    const tabs = renderGroupTabs();
    if(groupList) groupList.replaceChildren(tabs);
    if(groupPanel) groupPanel.hidden = false;

    // v1.20.0：无选中分组时给一个明确提示（而不是"当前组暂无备选轨迹"的误导）
    if(selectors.activeGroup() == null && projectSelectors.trails().length > 0) {
      const hint = document.createElement('div');
      hint.style.cssText = 'font-size:11px;color:var(--text-muted);font-style:italic;padding:10px 4px;letter-spacing:0.04em;text-align:center';
      hint.textContent = t('trail.emptyNoGroup');
      list.appendChild(hint);
      return;
    }

    // v1.21.0：主轨迹不再被剔除，而是保留在列表里（用 is-primary class 视觉标记）
    //          排序：主轨迹在最前，其他按原顺序
    const inGroup = projectSelectors.trails().filter((tr: any) => trailGroup(tr) === selectors.activeGroup());
    const primary = inGroup.find((tr: any) => tr.id === selectors.primaryTrailId());
    const others = primary
      ? [primary, ...inGroup.filter((tr: any) => tr.id !== selectors.primaryTrailId())]
      : inGroup;

    const toolbar = renderBatchToolbar(others);
    if(toolbar) list.appendChild(toolbar);

    if(others.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'font-size:11px;color:var(--text-muted);font-style:italic;padding:10px 4px;letter-spacing:0.04em';
      empty.textContent = '当前组暂无轨迹，点 ＋ 添加或从其他组移入。';
      list.appendChild(empty);
      return;
    }
    others.forEach((tr: any) => list.appendChild(renderTrailCard(tr)));
  }

  function buildFilterGrid() {
    const grid = document.getElementById('filter-grid');
    if(!grid) return;
    grid.innerHTML = '';
    // 统计各tag数量（active trails）
    const counts:Record<string, number> = {};
    projectSelectors.trails().forEach((t: any) => {
      if(!isTrailActive(t)) return;
      t.waypoints.forEach((w: any) => counts[w.tag] = (counts[w.tag]||0) + 1);
    });

    const tagOrder = ['camp','pass','supply','water','fork','warn','shelter','village','bridge','river','other','start','end'];

    tagOrder.forEach((tag: any) => {
      if(!counts[tag]) return;
      const chip = document.createElement('div');
      chip.className = 'filter-chip' + (selectors.visibleTags().has(tag) ? ' on' : '');
      chip.dataset.waypointTag = tag;
      chip.innerHTML = `<span class="ic waypoint-filter-icon" aria-hidden="true" style="color:${tagColors[tag] || '#64748b'}">${waypointIconMarkup(tag)}</span><span class="filter-chip-label">${t('tag.'+tag)}</span><span class="cnt">${counts[tag]}</span>`;
      chip.addEventListener('click', () => {
        stateActions.setVisibleTag(tag, !selectors.visibleTags().has(tag));
        buildFilterGrid();
        drawWaypoints();
      });
      grid.appendChild(chip);
    });
  }
  return Object.freeze({
    buildTrailThumbnail, renderGroupTabs, renderBatchToolbar, moveBatchToGroup,
    isDetailButtonTarget, handleTrailCardClick,
    editTrailSource, editTrailName, editTrailId, confirmDeleteTrail, handleTrailDetailClick,
    handleTrailGroupChange, renderTrailCard, buildTrailList, buildFilterGrid,
  });
}
