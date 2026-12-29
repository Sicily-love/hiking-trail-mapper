<script lang="ts">
  import CommandBar from './CommandBar.svelte';
  import ActivityRail from './ActivityRail.svelte';
  import SidebarShell from './SidebarShell.svelte';
  import ImportDialog from './ImportDialog.svelte';
  import ElevationDock from './ElevationDock.svelte';
  import MapToolPanels from './MapToolPanels.svelte';
</script>
<div id="main">
  <CommandBar />
  <div class="studio-workspace">
    <ActivityRail />
    <button type="button" class="studio-sidebar-scrim" aria-label="关闭路线资料库" tabindex="-1"></button>
    <SidebarShell />
    <main class="studio-map-stage" aria-label="Trail map workspace">
      <div id="map">
        <div id="legend" hidden></div>
        <div id="primary-mini" style="display:none" title="点击展开侧栏，拖动可移动"></div>
      </div>
      <section class="studio-bottom-dock studio-bottom-dock--fixed" aria-label="海拔分析">
        <div class="studio-bottom-content">
          <div class="studio-bottom-pane" id="workbench-elevation-analysis" data-analysis-panel="elevation" role="region" aria-label="海拔剖面">
            <ElevationDock />
          </div>
        </div>
      </section>
      <MapToolPanels />
    </main>
  </div>
</div>
<div id="tooltip"></div>
<div id="wp-photo-tip" class="waypoint-photo-card"></div>

<ImportDialog />

<div id="lightbox" class="image-lightbox">
  <img id="lightbox-img" alt="">
  <button class="image-lightbox-close" type="button" aria-label="关闭">×</button>
  <div id="lightbox-caption"></div>
</div>
