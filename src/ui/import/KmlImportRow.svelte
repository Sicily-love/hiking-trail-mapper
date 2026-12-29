<script lang="ts">
  import type {Trail} from '../../core/project-model.ts';
  let {displayLabel, trail, t}: {displayLabel:string; trail:Trail; t:(key:string)=>string} = $props();
</script>

<div style="color:#5cb85c;font-size:11px;margin-bottom:6px">✓ {displayLabel} → <b>{trail.name}</b> ({trail.stats.distance_km}km, ↑{trail.stats.ascent_m}m, {trail.waypoints.length} {t('add.waypoints') || '标注点'})</div>
<div style="display:flex;gap:6px;align-items:center;font-size:11px">
  <span style="color:var(--text-muted);min-width:30px">{t('trail.id')}:</span>
  <input type="text" class="kml-row-id" data-tid={trail.id} value={trail.id} aria-label={t('trail.id')} style="flex:1;background:var(--bg-2);border:1px solid var(--line);color:var(--text);padding:4px 6px;border-radius:3px;font-size:11px;font-family:monospace">
</div>
<div style="display:flex;gap:6px;align-items:center;font-size:11px;margin-top:4px">
  <span style="color:var(--text-muted);min-width:30px">🔗:</span>
  <input type="text" class="kml-row-source" data-tid={trail.id} value={trail.source || ''} placeholder={t('add.urlPlaceholder') || 'None'} aria-label={t('add.urlPlaceholder') || 'Source URL'} style="flex:1;background:var(--bg-2);border:1px solid var(--line);color:var(--text);padding:4px 6px;border-radius:3px;font-size:11px">
</div>
