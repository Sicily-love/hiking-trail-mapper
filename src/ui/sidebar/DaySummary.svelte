<script lang="ts">
  let {day, route, km, asc, desc, max, min, camp, campElevation}: {day:number; route:string; km:number; asc:number; desc:number; max:number; min:number; camp:string; campElevation:string} = $props();
</script>
<div class="day-hdr" data-toggle>
  <span class="day-tag">D{day}</span>
  <span class="day-head-main"><span class="day-route">{route}</span><span class="day-title">{km.toFixed(1)} km · ↑{Math.round(asc)} m · ↓{Math.round(desc)} m</span></span>
  <span class="day-meta">▾</span>
</div>
<div class="day-body open">
  <div class="day-seg day-preview-target" data-day-preview={day} title="点击高亮当天轨迹"><span class="ic">📍</span><span>{route}</span></div>
  <div class="day-stats day-preview-target" data-day-preview={day} title="点击高亮当天轨迹">
    <span class="lab">距离</span><span class="val">{km.toFixed(1)} km</span>
    <span class="lab">当日爬升</span><span class="val">{Math.round(asc)} m</span>
    <span class="lab">当日下降</span><span class="val">{Math.round(desc)} m</span>
    <span class="lab">最高海拔</span><span class="val">{Math.round(max)} m</span>
    <span class="lab">最低海拔</span><span class="val">{Math.round(min)} m</span>
  </div>
  <div class="day-camp"><span>🏕</span><span>扎营点</span><b>{camp}</b><em>{campElevation}</em></div>
  <div class="wp-list"></div><div class="nearby-waypoint-slot"></div><div class="day-escape-slot"></div>
</div>
