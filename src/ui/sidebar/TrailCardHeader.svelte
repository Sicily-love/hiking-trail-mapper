<script lang="ts">
  import {createWorkbenchIcon} from '../icons.ts';
  let {id, name, color, active, expanded, selected, english}: {id:string; name:string; color:string; active:boolean; expanded:boolean; selected:boolean; english:boolean} = $props();
  const pencil = (node: Element) => { node.append(createWorkbenchIcon(node.ownerDocument, 'pencil', {size:13})); };
</script>
<div class="trail-card-hdr">
  <div class={['trail-checkbox', {checked:selected}]} data-action="batch-toggle" title={selected ? '已选（点击取消）' : '选中此轨迹'}>{selected ? '☑' : '☐'}</div>
  <div class={['trail-expand-arrow', {expanded}]} data-action="toggle-expand" title={expanded ? '收起详情' : '展开详情'}>{expanded ? '▾' : '▸'}</div>
  <div class="trail-color-dot" style:background={color}></div>
  <div class="trail-name">{name}</div>
  <button type="button" class="trail-rename-btn" data-tid={id} title={english ? 'Rename trail' : '重命名轨迹'} aria-label={english ? 'Rename trail' : '重命名轨迹'} {@attach pencil}></button>
  <div class="trail-toggle" style={active ? 'color:var(--accent);font-weight:600' : ''}>{active ? '叠加中 ●' : '点击叠加'}</div>
</div>
