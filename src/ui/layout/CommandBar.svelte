<script lang="ts">
  import {COMMAND_DEFINITIONS, MENU_DEFINITIONS, TOOLBAR_LAYOUT} from './workbench.ts';
  import {createWorkbenchIcon, type WorkbenchIconName} from '../icons.ts';
  const icon = (name:WorkbenchIconName, size:number, className?:string) => (node:Element) => { node.replaceWith(createWorkbenchIcon(node.ownerDocument, name, {size,className})); };
  const utilityIds = new Set(['reset-btn','help-btn','lang-btn']);
</script>
{#snippet command(id:keyof typeof COMMAND_DEFINITIONS)}
  <button {id} type="button" class="tb-btn">{COMMAND_DEFINITIONS[id].labelZh}</button>
{/snippet}
<header id="header" class="studio-topbar">
  <div id="map-toolbar" class="studio-menubar" aria-label="Trail workspace">
    <div class="brand toolbar-brand studio-brand">
      <span class="brand-icon studio-brand-mark" {@attach icon('mountain',21)}></span>
      <span class="studio-brand-copy">
        <span class="studio-brand-title-row"><h1 id="app-title" data-i18n="app.title">徒步路线地图</h1><span class="studio-edition-badge" aria-label="Workbench version 3">V3</span></span>
        <small id="toolbar-context" class="studio-brand-context">OUTDOOR ROUTE STUDIO</small>
      </span>
    </div>
    <div class="studio-menu-list" role="toolbar" aria-label="工作台操作">
      <div class="studio-command-cluster studio-command-cluster--primary" role="group" aria-label="路线工作">
        {#each TOOLBAR_LAYOUT as item}
          {#if item.kind === 'menu'}
            {@const definition = MENU_DEFINITIONS.find(menu => menu.key === item.key)!}
            <div class="studio-menu-group">
              <button type="button" class="studio-menu-trigger" data-menu={definition.key} aria-haspopup="menu" aria-expanded="false" aria-controls={'workbench-menu-' + definition.key}>
                <span class="studio-menu-icon" {@attach icon(definition.icon,17)}></span><span class="studio-menu-label">{definition.labelZh}</span><span {@attach icon('chevron-down',12,'studio-menu-caret')}></span>
              </button>
              <div class="studio-menu-popup" id={'workbench-menu-' + definition.key} data-menu-panel={definition.key} role="menu" aria-label={definition.labelZh} hidden>
                {#each definition.commandIds as id}{@render command(id)}{/each}
              </div>
            </div>
          {:else if !utilityIds.has(item.id)}{@render command(item.id)}{/if}
        {/each}
      </div>
      <div class="studio-command-cluster studio-command-cluster--utility" role="group" aria-label="全局工具">
        {#each TOOLBAR_LAYOUT as item}{#if item.kind === 'command' && utilityIds.has(item.id)}{@render command(item.id)}{/if}{/each}
      </div>
    </div>
  </div>
</header>
