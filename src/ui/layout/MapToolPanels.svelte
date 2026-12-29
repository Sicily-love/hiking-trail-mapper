<script lang="ts"></script>

<section id="segment-panel" class="floating-panel">
  <header class="tool-panel-header">
    <b class="tool-panel-title">行程分段</b>
    <span id="segment-dirty-indicator" class="segment-dirty-indicator" hidden>存在未应用修改</span>
    <button id="segment-close" class="tool-panel-close" type="button">关闭</button>
  </header>
  <div id="segment-hint" class="tool-panel-hint" aria-live="polite">在主轨迹上点击以增加分段边界。</div>
  <div id="segment-list"></div>
  <footer class="tool-panel-footer">
    <div class="panel-actions panel-actions-three" role="group" aria-label="分段操作">
      <button id="segment-restore" class="panel-btn muted" type="button">还原</button>
      <button id="segment-apply" class="panel-btn primary" type="button">应用</button>
      <button id="segment-exit" class="panel-btn ghost" type="button">退出</button>
    </div>
  </footer>
</section>

<section id="addescape-panel" class="floating-panel">
  <header class="tool-panel-header">
    <b class="tool-panel-title">下撤路线</b>
    <button id="addescape-close" class="tool-panel-close">关闭</button>
  </header>
  <div class="form-row escape-reference-row">
    <label id="addescape-trail-label" class="form-label" for="addescape-trail-select">依据轨迹</label>
    <select id="addescape-trail-select" class="form-input"></select>
  </div>
  <div id="addescape-hint" class="tool-panel-hint">在依据轨迹上点击起点 A，再点击终点 B。</div>
  <div id="addescape-result" class="escape-result">
    <div class="escape-result-grid">
      <div>沿迹：<b id="ae-dist" class="escape-value-warn">-</b></div>
      <div>依据轨迹：<b id="ae-trail" class="escape-value-info">-</b></div>
      <div>对应行程：<b id="ae-day" class="escape-value-info">-</b></div>
      <div>爬升：<b id="ae-asc" class="escape-value-up">-</b></div>
      <div>下降：<b id="ae-desc" class="escape-value-down">-</b></div>
      <div>起点：<b id="ae-eA" class="escape-value-neutral">-</b></div>
      <div>终点：<b id="ae-eB" class="escape-value-neutral">-</b></div>
    </div>
    <div class="form-row">
      <label class="form-label" for="addescape-name">路线名称：</label>
      <input id="addescape-name" class="form-input" type="text" placeholder="自动填写，可修改">
    </div>
    <div class="form-row">
      <span class="form-label">对应行程（可多选）：</span>
      <div id="addescape-day-select" class="escape-day-options" role="group" aria-label="对应行程"></div>
    </div>
    <div class="escape-actions">
      <button id="addescape-commit" class="panel-btn danger">保存到下撤方案</button>
      <button id="addescape-reset" class="panel-btn muted">重选</button>
      <button id="addescape-exit" class="panel-btn ghost">退出</button>
    </div>
  </div>
</section>

<section id="stitch-panel" class="floating-panel stitch-workbench" aria-label="轨迹拼接工作台">
  <header class="tool-panel-header">
    <div>
      <small class="stitch-workbench__eyebrow">ROUTE COMPOSER</small>
      <b class="tool-panel-title">拼接轨迹</b>
    </div>
    <button id="stitch-close" class="tool-panel-close" type="button">关闭</button>
  </header>
  <label class="stitch-workbench__name">
    <span>新轨迹名称</span>
    <input id="stitch-name" class="form-input" type="text" maxlength="80" value="拼接轨迹">
  </label>
  <div id="stitch-summary" class="stitch-workbench__summary"></div>
  <div id="stitch-parts" class="stitch-workbench__parts" aria-label="拼接片段顺序"></div>
  <p id="stitch-error" class="stitch-workbench__error" role="alert"></p>
  <footer class="tool-panel-footer">
    <div class="panel-actions panel-actions-two">
      <button id="stitch-cancel" class="panel-btn ghost" type="button">取消</button>
      <button id="stitch-commit" class="panel-btn primary" type="button">生成新轨迹</button>
    </div>
  </footer>
</section>
