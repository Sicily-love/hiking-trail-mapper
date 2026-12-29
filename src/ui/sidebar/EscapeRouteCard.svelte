<script lang="ts">
  import type {EscapeRoute, EscapeRouteDirection} from '../../core/escape.ts';
  let {route, days, direction, crossTrail, english}: {route:EscapeRoute; days:number[]; direction:EscapeRouteDirection; crossTrail:boolean; english:boolean} = $props();
</script>

<h4>
  {#if route._manual}
    <button class="escape-del-btn" data-id={route.id} type="button" style="float:right;background:transparent;border:none;color:#6b7280;font-size:13px;cursor:pointer;padding:0 2px;line-height:1" title={english ? 'Delete' : '删除'} aria-label={english ? 'Delete escape route' : '删除下撤方案'}>🗑</button>
  {/if}
  ⚡ {route.name}
  {#if days.length}<span class="escape-day-tag">{days.map(day => `D${day}`).join(' · ')}</span>{/if}
  <span class="escape-direction-tag {direction}">{direction === 'reverse' ? (english ? 'Reverse' : '反向') : (english ? 'Forward' : '正向')}</span>
  {#if crossTrail}<span style="background:#1e3a5f;color:#60a5fa;padding:1px 6px;border-radius:3px;font-size:10px;margin-left:4px">跨轨迹</span>{/if}
  {#if route._manual}<span style="background:#1a2e1a;color:#4ade80;padding:1px 6px;border-radius:3px;font-size:10px;margin-left:4px">手动</span>{/if}
</h4>
<p>{route.desc}</p>
<div class="meta">
  <span>📏 沿迹 {route.distance_km} km</span>
  {#if route.straight_km != null}<span>↗直线 {route.straight_km} km</span>{/if}
  <span>{route.drop_m > 0 ? '⬇' : route.drop_m < 0 ? '⬆' : '—'} {Math.abs(route.drop_m)} m</span>
</div>
