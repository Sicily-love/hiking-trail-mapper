<script lang="ts">
  import type {Trail} from '../../core/project-model.ts';
  let {trail, sourceUrl, english, emptyKey, t}: {trail:Trail|null; sourceUrl:string|null; english:boolean; emptyKey:string; t:(key:string)=>string} = $props();
</script>
{#if trail}
  <div class="pc-eyebrow">{t('pc.eyebrow')}</div>
  <div class="pc-name" id="pc-name" title={english ? 'Click to rename' : '点击重命名'} style="cursor:pointer">{trail.name}</div>
  <div class="pc-stats">
    <div class="pc-stat"><b>{trail.stats.distance_km}</b><span>{t('pc.distance')}</span></div>
    <div class="pc-stat"><b>{trail.days || '-'}</b><span>{(trail.days || 1)>1 ? t('pc.daysUnit') : t('pc.dayUnit')}</span></div>
    <div class="pc-stat"><b>{trail.stats.ascent_m}</b><span>{t('pc.ascent')}</span></div>
    <div class="pc-stat"><b>{trail.stats.descent_m || 0}</b><span>{t('pc.descent')}</span></div>
    <div class="pc-stat"><b>{trail.stats.max_elev}</b><span>{t('pc.maxElev')}</span></div>
    <div class="pc-stat"><b>{trail.stats.min_elev || '-'}</b><span>{t('pc.minElev')}</span></div>
  </div>
  <div class="pc-actions">
    <a href="#sidebar" class="pc-dl-kml" id="pc-dl-kml" title="下载 KML">{t('pc.dlKml')}</a>
    {#if sourceUrl}<a href={sourceUrl} target="_blank" rel="noopener noreferrer" class="pc-link" title={sourceUrl}>{t('pc.source')}</a>{/if}
    <a href="#sidebar" class="pc-edit-link" id="pc-edit-link" title="编辑链接">{t('pc.editLink')}</a>
  </div>
{:else}
  <div style="font-size:11px;color:var(--text-muted);font-style:italic;text-align:center;padding:20px 4px">{t(emptyKey)}</div>
{/if}
