<script lang="ts">
  import type {Readable} from 'svelte/store';
  import type {GeoServiceState} from './map-layers-panel.ts';
  import type {WaterwaysSnapshot, WaterwayStatus} from '../features/waterways/controller.ts';
  import {createWorkbenchIcon, type WorkbenchIconName} from './icons.ts';
  let {model}: {model: Readable<{snapshot: WaterwaysSnapshot; english: boolean; service:GeoServiceState}>} = $props();
  const say = (zh: string, en: string) => $model.english ? en : zh;
  const icon = (name: WorkbenchIconName) => (node: Element) => { node.replaceWith(createWorkbenchIcon(node.ownerDocument, name)); };
  let snapshot = $derived($model.snapshot);
  let count = $derived(snapshot.rows.length);
  let status = $derived.by(() => {
    const copies: Record<WaterwayStatus, string> = {
      idle:say('选择分组后，可加载轨迹附近水系', 'Select a group to load waterways near its trails'),
      hidden:say('水系已隐藏', 'Waterways hidden'),
      visible:say(count ? `已显示 ${count} 段水系` : '点击加载当前分组附近水系', count ? `${count} waterway segments visible` : 'Load waterways near the active group'),
      loading:say(`正在查找「${snapshot.statusGroup || ''}」附近水系…`, `Finding waterways near “${snapshot.statusGroup || ''}”…`),
      loaded:say(`已加载 ${count} 段水系`, `${count} waterway segments loaded`),
      empty:say('附近暂无已记录水系', 'No mapped waterways found nearby'),
      'no-group':say('请先选择包含轨迹的分组', 'Select a group containing trails first'),
      'too-wide':say('分组范围过大，请拆分分组后重试', 'This group is too widespread; split it into smaller groups'),
      cooldown:say('请稍等几秒再更新', 'Please wait a few seconds before refreshing'),
      error:say('加载失败，请稍后重试；原水系已保留', 'Loading failed; previous waterways retained'),
      timeout:say('水系服务响应超时，请稍后重试', 'Waterways service timed out; try again later'),
      'rate-limit':say('水系服务请求过于频繁，请稍后重试', 'Waterways service is busy; try again later'),
      unavailable:say('水系服务暂不可用，可使用已缓存或导入的数据', 'Waterways service unavailable; cached or imported data is available'),
      'too-large':say('水系结果过多，请缩小查询范围', 'Too many waterways; reduce the query area'),
      restored:say('已恢复当前分组缓存', 'Active group cache restored'),
      'import-error':say('未找到有效河流水系', 'No valid waterways found'),
    };
    return copies[snapshot.status];
  });
  let tone = $derived(snapshot.loading ? 'loading' : ['error','timeout','rate-limit','unavailable','too-large','import-error','no-group','too-wide'].includes(snapshot.status) ? 'error' : ['loaded','restored'].includes(snapshot.status) ? 'success' : 'neutral');
</script>
<summary class="waterways-summary" title={say('地图图层设置', 'Map layer settings')}>
  <span {@attach icon('layers')}></span><span>{say('地图图层', 'Map layers')}</span>
  <span class="waterways-badge">{snapshot.enabled ? (count || 'ON') : 'OFF'}</span><span {@attach icon('chevron-down')}></span>
</summary>
<div class="waterways-body">
  <strong class="map-layers-section-title">{say('河流水系', 'Waterways')}</strong>
  <label class="waterways-setting"><span>{say('显示水系','Show waterways')}</span><input id="waterways-toggle" type="checkbox" checked={snapshot.enabled}></label>
  <label class="waterways-setting"><span>{say('河流名称','River names')}</span><input id="waterways-names" type="checkbox" checked={snapshot.showNames}></label>
  <label class="waterways-setting"><span>{say('显示强度','Opacity')}</span><input id="waterways-strength" type="range" min="25" max="100" value={Math.round(snapshot.opacity * 100)}></label>
  <label class="waterways-setting"><span>{say('分组自动下载','Auto-load by group')}</span><input id="waterways-auto-load" type="checkbox" checked={snapshot.autoLoad}></label>
  <button type="button" id="waterways-load" class={['waterways-load', { 'is-loading':snapshot.loading }]} disabled={snapshot.loading}>{snapshot.loading ? say('正在加载…','Loading…') : count ? say('更新当前分组水系','Refresh active group') : say('加载当前分组附近','Load near active group')}</button>
  <div id="waterways-status" role="status" data-tone={tone}>{status}</div>
  {#if $model.service !== 'direct'}
    <div class="geo-service-row">
      <span role="status">{({configured:say('增强服务 · 待检测','Geo API · unchecked'),checking:say('正在检测服务…','Checking service…'),ready:say('增强服务可用','Geo API available'),unavailable:say('增强服务暂不可用','Geo API unavailable')})[$model.service]}</span>
      <button type="button" id="geo-service-check" disabled={$model.service === 'checking'}>{say('检测','Check')}</button>
    </div>
  {/if}
  <div class="waterways-legend">
    <span class="waterways-legend-item"><i class="waterways-legend-line"></i><span>{say('河流 / 溪流','River / stream')}</span></span>
    <span class="waterways-legend-item"><i class="waterways-legend-line is-dashed"></i><span>{say('季节性','Intermittent')}</span></span>
    <small class="waterways-source-note">{say('OSM 地理数据 · 非实时水情','OSM geography · not live conditions')}</small>
  </div>
</div>
