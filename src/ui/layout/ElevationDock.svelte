<script lang="ts"></script>

<section id="elev-bar" class="floating-panel" aria-label="海拔剖面">
    <canvas id="elev-canvas" class="elev-canvas"></canvas>
    <div class="panel-drag-grip" data-panel-drag title="拖动；双击恢复默认位置" aria-hidden="true"></div>
    <div id="elev-crosshair" class="elev-crosshair"></div>
    <div id="elev-tip" class="elev-tip"></div>
    <div id="elev-label" class="elev-label">海拔剖面</div>
    <div id="elev-stats" class="elev-stats">
      <span id="elev-stat-asc" class="elev-stat-asc">↑-</span>
      <span id="elev-stat-desc" class="elev-stat-desc">↓-</span>
    </div>
    <div id="measure-distance" class="measure-distance-readout"><span id="m-dist">-</span></div>
    <div id="measure-hint" class="measure-hint-line">在主轨迹上点击起点，再点击终点。</div>
  </section>

<section id="measure-panel" class="floating-panel">
  <div class="measure-panel-grip" data-panel-drag title="拖动；双击恢复默认位置" aria-hidden="true"></div>
  <div class="panel-actions panel-actions-three" role="group" aria-label="测距操作">
    <button id="measure-reset" class="panel-btn muted" type="button">重新选点</button>
    <button id="measure-reverse" class="panel-btn muted" type="button">反向</button>
    <button id="measure-exit" class="panel-btn ghost" type="button">退出</button>
  </div>
</section>
