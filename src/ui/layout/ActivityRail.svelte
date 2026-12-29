<script lang="ts">
  import {ACTIVITY_DEFINITIONS, MAP_MODE_DEFINITIONS} from './workbench.ts';
  import {createWorkbenchIcon, type WorkbenchIconName} from '../icons.ts';
  const icon = (name:WorkbenchIconName, size:number) => (node:Element) => { node.replaceWith(createWorkbenchIcon(node.ownerDocument, name, {size})); };
</script>
<nav class="studio-activity-rail" aria-label="Workbench activity">
  <div id="map-mode-controls" class="studio-mode-switcher" role="group" aria-label="地图显示模式">
    {#each MAP_MODE_DEFINITIONS as definition}
      <button type="button" class={['studio-mode-button', {on:definition.mode === 'elev'}]} data-mode={definition.mode} aria-pressed={definition.mode === 'elev'}>
        <span {@attach icon(definition.icon,20)}></span><span class="studio-mode-label" data-i18n={'mode.'+definition.mode}>{definition.shortLabelZh}</span>
      </button>
    {/each}
  </div>
  {#each ACTIVITY_DEFINITIONS as definition}
    <button type="button" class="studio-activity-button" id={'workbench-activity-'+definition.key} data-activity={definition.key} data-command-id={definition.commandId} aria-controls="sidebar" aria-pressed="false" tabindex="-1">
      <span {@attach icon(definition.icon,21)}></span><span class="studio-activity-label">{definition.labelZh}</span>
    </button>
  {/each}
</nav>
