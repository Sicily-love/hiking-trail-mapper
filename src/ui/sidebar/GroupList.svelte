<script lang="ts">
  let {groups, active, english, select}: {groups: {name:string; count:number}[]; active:string|null; english:boolean; select:(group:string|null)=>void} = $props();
</script>
{#each groups as group (group.name)}
  <button type="button" class={['group-tab', {active:group.name === active}]} aria-pressed={group.name === active}
    title={group.name === active ? (english ? `Select again to clear “${group.name}”` : `再次点击取消选中「${group.name}」组`) : (english ? `Switch to “${group.name}”` : `切换到「${group.name}」组`)}
    onclick={() => select(group.name === active ? null : group.name)}>
    <span class="group-tab-name">{group.name}</span>
    <span class="group-tab-meta">{group.count} {english ? 'trails' : '条轨迹'}</span>
  </button>
{/each}
