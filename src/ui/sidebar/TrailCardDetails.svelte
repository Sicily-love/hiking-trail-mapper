<script lang="ts">
  import type {Trail} from '../../core/project-model.ts';
  let {trail, thumbnail, sourceUrl, groups, group, primary, t}: {trail:Trail; thumbnail:string; sourceUrl:string|null; groups:string[]; group:string; primary:boolean; t:(key:string)=>string} = $props();
</script>
<div class="trail-thumb">{@html thumbnail}</div>
<div class="trail-info" style="align-items:center;gap:8px;flex-wrap:wrap">
  <span><b>{trail.stats.distance_km}</b>{t('header.km')}</span>
  <span>↑<b>{trail.stats.ascent_m}</b>m</span><span>↓<b>{trail.stats.descent_m || 0}</b>m</span>
  <span><b>{trail.days}</b>{t('trail.days')}</span>
  <span style="margin-left:auto;display:inline-flex;align-items:center;gap:4px;font-family:monospace;font-size:10px;color:var(--text-muted);user-select:all">{t('trail.id')}: <span class="trail-id-text" data-tid={trail.id}>{trail.id}</span><a href="#sidebar" class="trail-edit-id-btn" data-tid={trail.id} title={t('trail.editId')} style="color:var(--accent);font-size:10px;text-decoration:none">✎</a></span>
</div>
<div class="trail-info" style="margin-top:4px;align-items:center;gap:10px">
  {#if primary}<span style="color:#C6912D;font-size:10px;font-weight:600;letter-spacing:0.02em">★ {t('trail.isPrimary') || '主轨迹'}</span>
  {:else}<a href="#sidebar" class="set-primary-btn" data-tid={trail.id} style="color:var(--accent);font-size:10px;text-decoration:none;font-weight:600;letter-spacing:0.02em">{t('trail.setPrimary')}</a>{/if}
  {#if sourceUrl}<a href={sourceUrl} target="_blank" rel="noopener noreferrer" class="trail-link-btn" title={sourceUrl} style="color:var(--accent);font-size:10px;text-decoration:none;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🔗 {trail.name}</a>{/if}
  <a href="#sidebar" class="trail-edit-link-btn" data-tid={trail.id} title={t('trail.editLink')} style="color:var(--text-muted);font-size:10px;text-decoration:none">{sourceUrl ? '✎' : '🔗 ' + (t('trail.addLink') || '添加链接') + ' ✎'}</a>
  <a href="#sidebar" class="trail-dl-kml-btn" data-tid={trail.id} title="下载 KML" style="color:var(--accent);font-size:10px;text-decoration:none">⬇ KML</a>
  <a href="#sidebar" class="trail-delete-btn" data-tid={trail.id} title={t('trail.delete')} style="margin-left:auto;color:var(--accent-2);font-size:10px;text-decoration:none">{t('trail.delete')}</a>
</div>
<div class="trail-info" style="margin-top:4px;align-items:center;gap:6px">
  <span style="font-size:10px;color:var(--text-muted)">分组：</span>
  <select class="trail-group-select" data-tid={trail.id} value={group} style="font-size:10px;padding:2px 6px;border:1px solid var(--line);border-radius:3px;background:var(--bg-0);color:var(--text);cursor:pointer;max-width:120px" aria-label="分组">
    {#each groups as name}<option value={name}>{name}</option>{/each}<option value="__new__">＋ 新建组…</option>
  </select>
</div>
